import type { Handle } from '@sveltejs/kit';
import { building } from '$app/environment';
import { redirect } from '@sveltejs/kit';
import { createAuth } from '$lib/server/auth';
import { svelteKitHandler } from 'better-auth/svelte-kit';

export const handle: Handle = async ({ event, resolve }) => {
	// If building or running in pure node test without platform, bypass platform auth
	if (building || !event.platform?.env?.DB) {
		return resolve(event);
	}

	const { DB } = event.platform.env;
	const envRecord = event.platform.env as unknown as Record<string, string | undefined>;
	const authSecret = envRecord.BETTER_AUTH_SECRET;
	const auth = createAuth(DB, event.url.origin, authSecret);
	event.locals.auth = auth;

	try {
		const sessionData = await auth.api.getSession({
			headers: event.request.headers
		});

		if (sessionData) {
			event.locals.session = sessionData.session;
			event.locals.user = sessionData.user as any;
		} else {
			event.locals.session = null;
			event.locals.user = null;
		}
	} catch (err) {
		console.error('Failed to resolve auth session:', err);
		event.locals.session = null;
		event.locals.user = null;
	}

	const { pathname } = event.url;

	const isPublicRoute =
		pathname === '/' ||
		pathname === '/login' ||
		pathname.startsWith('/login/') ||
		pathname === '/register' ||
		pathname.startsWith('/register/') ||
		pathname === '/forgot-password' ||
		pathname.startsWith('/forgot-password/') ||
		pathname === '/reset-password' ||
		pathname.startsWith('/reset-password/') ||
		pathname.startsWith('/api/auth/');

	// If unauthenticated and accessing a protected route, redirect to /login
	if (!event.locals.user && !isPublicRoute) {
		if (pathname.startsWith('/api/')) {
			return new Response(JSON.stringify({ error: 'Unauthorized' }), {
				status: 401,
				headers: { 'Content-Type': 'application/json' }
			});
		}
		throw redirect(303, `/login?redirectTo=${encodeURIComponent(pathname)}`);
	}

	// If authenticated and visiting /login or /register, redirect to /dashboard
	if (event.locals.user && (pathname === '/login' || pathname === '/register')) {
		throw redirect(303, '/dashboard');
	}

	return svelteKitHandler({ event, resolve, auth, building });
};
