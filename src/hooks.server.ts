import type { Handle } from '@sveltejs/kit';
import { building } from '$app/environment';
import { redirect } from '@sveltejs/kit';
import { createAuth } from '$lib/server/auth';
import { svelteKitHandler } from 'better-auth/svelte-kit';
import { isLocalOrigin } from '$lib/server/turnstile';
import { enforceAuthRateLimit, getClientIp } from '$lib/server/rate-limit';

const BASE_CSP =
	"default-src 'self'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'";

function matchesSegment(pathname: string, base: string): boolean {
	return pathname === base || pathname.startsWith(`${base}/`);
}

function isPublicRoute(pathname: string): boolean {
	return (
		pathname === '/' ||
		matchesSegment(pathname, '/login') ||
		matchesSegment(pathname, '/register') ||
		matchesSegment(pathname, '/forgot-password') ||
		matchesSegment(pathname, '/reset-password') ||
		pathname === '/api/auth/get-session' ||
		pathname === '/api/auth/two-factor/verify-totp' ||
		pathname === '/api/auth/two-factor/verify-backup-code'
	);
}

function hasPendingTwoFactorCookie(cookies: {
	getAll(): Array<{ name: string; value: string }>;
}): boolean {
	return cookies
		.getAll()
		.some(
			(c) =>
				(c.name === 'better-auth.two_factor' || c.name === '__Secure-better-auth.two_factor') &&
				c.value.length > 0
		);
}

export function applySecurityHeaders(response: Response, isLocalDev: boolean): Response {
	const headers = new Headers(response.headers);
	if (!isLocalDev && !headers.has('Strict-Transport-Security')) {
		headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
	}
	if (!headers.has('X-Content-Type-Options')) {
		headers.set('X-Content-Type-Options', 'nosniff');
	}
	if (!headers.has('X-Frame-Options')) {
		headers.set('X-Frame-Options', 'DENY');
	}
	if (!headers.has('Referrer-Policy')) {
		headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
	}
	if (!headers.has('Permissions-Policy')) {
		headers.set('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
	}
	if (!headers.has('Content-Security-Policy')) {
		headers.set('Content-Security-Policy', BASE_CSP);
	}

	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers
	});
}

function jsonResponse(
	body: Record<string, unknown>,
	status: number,
	isLocalDev: boolean
): Response {
	return applySecurityHeaders(
		new Response(JSON.stringify(body), {
			status,
			headers: { 'Content-Type': 'application/json' }
		}),
		isLocalDev
	);
}

export const handle: Handle = async ({ event, resolve }) => {
	// Only skip runtime auth during static build/prerender
	if (building) {
		return resolve(event);
	}

	const isLocalDev = isLocalOrigin(event.url.origin);

	// Fail closed if runtime D1 binding is missing
	if (!event.platform?.env?.DB) {
		return jsonResponse({ error: 'Service temporarily unavailable' }, 503, isLocalDev);
	}

	const { pathname } = event.url;

	// Block direct unguarded Better Auth endpoints and mandatory 2FA disablement before svelteKitHandler
	if (event.request.method === 'POST') {
		if (pathname === '/api/auth/two-factor/disable') {
			return jsonResponse({ error: 'Mandatory 2FA cannot be disabled.' }, 403, isLocalDev);
		}
		if (
			pathname.startsWith('/api/auth/sign-in/') ||
			pathname.startsWith('/api/auth/sign-up/') ||
			pathname === '/api/auth/forget-password' ||
			pathname === '/api/auth/request-password-reset' ||
			pathname === '/api/auth/reset-password'
		) {
			return jsonResponse({ error: 'Direct auth endpoint disabled.' }, 403, isLocalDev);
		}
		if (pathname.startsWith('/api/auth/two-factor/')) {
			const clientIp = getClientIp(event.request, event.getClientAddress);
			const rate = await enforceAuthRateLimit(event.platform.env, clientIp, pathname);
			if (!rate.allowed) {
				return jsonResponse(
					{ error: 'Too many requests. Please try again shortly.' },
					429,
					isLocalDev
				);
			}
		}
	}

	const { DB, BETTER_AUTH_SECRET, APP_URL } = event.platform.env;
	const auth = createAuth(DB, event.url.origin, BETTER_AUTH_SECRET, APP_URL);
	event.locals.auth = auth;

	try {
		const sessionData = await auth.api.getSession({
			headers: event.request.headers
		});

		if (sessionData) {
			event.locals.session = sessionData.session;
			event.locals.user = sessionData.user as App.Locals['user'];
		} else {
			event.locals.session = null;
			event.locals.user = null;
		}
	} catch (err) {
		console.error('Failed to resolve auth session:', err);
		event.locals.session = null;
		event.locals.user = null;
	}

	const is2faVerifyRoute = matchesSegment(pathname, '/2fa/verify');
	const is2faSetupRoute = matchesSegment(pathname, '/2fa/setup');

	if (!event.locals.user) {
		if (is2faVerifyRoute) {
			if (!hasPendingTwoFactorCookie(event.cookies)) {
				throw redirect(303, '/login');
			}
		} else if (!isPublicRoute(pathname)) {
			if (pathname.startsWith('/api/')) {
				return jsonResponse({ error: 'Unauthorized' }, 401, isLocalDev);
			}
			const redirectTarget = `${pathname}${event.url.search}`;
			throw redirect(303, `/login?redirectTo=${encodeURIComponent(redirectTarget)}`);
		}
	} else if (event.locals.user.twoFactorEnabled !== true) {
		const allowedWithout2fa =
			is2faSetupRoute ||
			pathname === '/logout' ||
			pathname === '/api/auth/two-factor/enable' ||
			pathname === '/api/auth/two-factor/verify-totp';

		if (!allowedWithout2fa) {
			if (pathname.startsWith('/api/')) {
				return jsonResponse({ error: 'TWO_FACTOR_SETUP_REQUIRED' }, 403, isLocalDev);
			}
			throw redirect(303, '/2fa/setup');
		}
	} else {
		if (
			matchesSegment(pathname, '/login') ||
			matchesSegment(pathname, '/register') ||
			is2faSetupRoute ||
			is2faVerifyRoute
		) {
			throw redirect(303, '/dashboard');
		}
	}

	const response = await svelteKitHandler({ event, resolve, auth, building });
	return applySecurityHeaders(response, isLocalDev);
};
