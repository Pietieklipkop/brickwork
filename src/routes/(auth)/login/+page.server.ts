import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import * as v from 'valibot';
import { LoginSchema, sanitizeRedirectTo } from '$lib/validation/schemas';
import { resolveTurnstileSiteKey, verifyTurnstileToken } from '$lib/server/turnstile';
import { enforceAuthRateLimit, getClientIp } from '$lib/server/rate-limit';

export const load: PageServerLoad = async ({ url, platform }) => {
	return {
		turnstileSiteKey: resolveTurnstileSiteKey(platform?.env, url.origin),
		redirectTo: sanitizeRedirectTo(url.searchParams.get('redirectTo'))
	};
};

export const actions: Actions = {
	default: async ({ request, locals, platform, url, getClientAddress }) => {
		const clientIp = getClientIp(request, getClientAddress);
		const rate = await enforceAuthRateLimit(platform?.env, clientIp, url.pathname);
		if (!rate.allowed) {
			return fail(429, { error: 'Too many login attempts. Please wait a minute and retry.' });
		}

		const data = await request.formData();
		const emailRaw = String(data.get('email') || '');
		const redirectTo = sanitizeRedirectTo(String(data.get('redirectTo') || ''));

		const parsed = v.safeParse(LoginSchema, {
			email: emailRaw,
			password: String(data.get('password') || ''),
			turnstileToken: String(data.get('cf-turnstile-response') || ''),
			redirectTo
		});

		if (!parsed.success) {
			return fail(400, {
				error: parsed.issues[0]?.message || 'Invalid login credentials.',
				email: emailRaw.trim().toLowerCase()
			});
		}

		const turnstile = await verifyTurnstileToken({
			token: parsed.output.turnstileToken,
			expectedAction: 'login',
			clientIp,
			requestOrigin: url.origin,
			secretKey: platform?.env?.TURNSTILE_SECRET_KEY
		});

		if (!turnstile.success) {
			return fail(400, {
				error: turnstile.error || 'Bot verification failed. Please retry.',
				email: parsed.output.email
			});
		}

		if (!locals.auth) {
			return fail(503, {
				error: 'Authentication service is temporarily unavailable.',
				email: parsed.output.email
			});
		}

		let result: Awaited<ReturnType<typeof locals.auth.api.signInEmail>> & {
			twoFactorRedirect?: boolean;
		};

		try {
			result = (await locals.auth.api.signInEmail({
				body: {
					email: parsed.output.email,
					password: parsed.output.password
				},
				headers: request.headers
			})) as typeof result;
		} catch (err: unknown) {
			const status =
				typeof err === 'object' && err !== null && 'statusCode' in err
					? Number((err as { statusCode?: number }).statusCode)
					: 401;
			const message =
				err instanceof Error && err.message
					? err.message
					: 'Invalid email or password. Please try again.';

			if (status === 429) {
				return fail(429, {
					error: 'Account temporarily locked due to failed attempts. Please try again later.',
					email: parsed.output.email
				});
			}

			return fail(401, {
				error: message,
				email: parsed.output.email
			});
		}

		if (result?.twoFactorRedirect) {
			const query =
				redirectTo !== '/dashboard' ? `?redirectTo=${encodeURIComponent(redirectTo)}` : '';
			throw redirect(303, `/2fa/verify${query}`);
		}

		const signedInUser = result?.user as { twoFactorEnabled?: boolean | null } | undefined;
		if (signedInUser && signedInUser.twoFactorEnabled !== true) {
			throw redirect(303, '/2fa/setup');
		}

		throw redirect(303, redirectTo);
	}
};
