import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import * as v from 'valibot';
import { Verify2FASchema, sanitizeRedirectTo } from '$lib/validation/schemas';
import { enforceAuthRateLimit, getClientIp } from '$lib/server/rate-limit';

export const load: PageServerLoad = async ({ url }) => {
	return {
		redirectTo: sanitizeRedirectTo(url.searchParams.get('redirectTo'))
	};
};

export const actions: Actions = {
	default: async ({ request, locals, platform, url, getClientAddress }) => {
		if (!locals.auth) {
			return fail(503, { error: 'Authentication service is temporarily unavailable.' });
		}

		const clientIp = getClientIp(request, getClientAddress);
		const rate = await enforceAuthRateLimit(platform?.env, clientIp, url.pathname);
		if (!rate.allowed) {
			return fail(429, { error: 'Too many verification attempts. Please wait a minute.' });
		}

		const data = await request.formData();
		const redirectTo = sanitizeRedirectTo(String(data.get('redirectTo') || ''));

		const parsed = v.safeParse(Verify2FASchema, {
			method: String(data.get('method') || 'totp'),
			code: String(data.get('code') || ''),
			trustDevice: data.get('trustDevice') === 'on'
		});

		if (!parsed.success) {
			return fail(400, {
				error: parsed.issues[0]?.message || 'Please enter a valid verification code.',
				method: String(data.get('method') || 'totp')
			});
		}

		try {
			if (parsed.output.method === 'backup') {
				await locals.auth.api.verifyBackupCode({
					body: {
						code: parsed.output.code,
						trustDevice: parsed.output.trustDevice
					},
					headers: request.headers
				});
			} else {
				await locals.auth.api.verifyTOTP({
					body: {
						code: parsed.output.code,
						trustDevice: parsed.output.trustDevice
					},
					headers: request.headers
				});
			}
		} catch (err: unknown) {
			const status =
				typeof err === 'object' && err !== null && 'statusCode' in err
					? Number((err as { statusCode?: number }).statusCode)
					: 401;
			if (status === 429) {
				return fail(429, {
					error: 'Too many failed verification attempts. Please try again later.',
					method: parsed.output.method
				});
			}
			const message =
				err instanceof Error && err.message
					? err.message
					: 'Invalid verification code. Please try again.';
			return fail(401, {
				error: message,
				method: parsed.output.method
			});
		}

		throw redirect(303, redirectTo);
	}
};
