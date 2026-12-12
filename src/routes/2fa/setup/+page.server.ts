import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import * as v from 'valibot';
import { renderSVG } from 'uqr';
import { getDb } from '$lib/server/db';
import { buildAuditLogInsert } from '$lib/server/db/audit';
import { Enable2FAPasswordSchema, Verify2FACodeSchema } from '$lib/validation/schemas';
import { enforceAuthRateLimit, getClientIp } from '$lib/server/rate-limit';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) {
		throw redirect(303, '/login');
	}
	if (locals.user.twoFactorEnabled === true) {
		throw redirect(303, '/dashboard');
	}
	return {
		email: locals.user.email
	};
};

function extractTotpSecret(totpURI: string): string {
	try {
		return new URL(totpURI).searchParams.get('secret') || '';
	} catch {
		return '';
	}
}

export const actions: Actions = {
	enable: async ({ request, locals, platform, url, getClientAddress }) => {
		if (!locals.user || !locals.auth) {
			return fail(401, { error: 'Please sign in first.' });
		}

		const clientIp = getClientIp(request, getClientAddress);
		const rate = await enforceAuthRateLimit(platform?.env, clientIp, url.pathname);
		if (!rate.allowed) {
			return fail(429, { error: 'Too many attempts. Please wait a minute and try again.' });
		}

		const data = await request.formData();
		const parsed = v.safeParse(Enable2FAPasswordSchema, {
			password: String(data.get('password') || '')
		});

		if (!parsed.success) {
			return fail(400, {
				error: parsed.issues[0]?.message || 'Please enter your current password.'
			});
		}

		try {
			const res = await locals.auth.api.enableTwoFactor({
				body: { password: parsed.output.password },
				headers: request.headers
			});

			if (!res || !('totpURI' in res) || !res.totpURI) {
				return fail(400, { error: 'Unable to initialize 2FA setup. Please try again.' });
			}

			return {
				step: 'verify' as const,
				totpSvg: renderSVG(res.totpURI, { border: 2 }),
				manualSecret: extractTotpSecret(res.totpURI),
				backupCodes: res.backupCodes ?? []
			};
		} catch (err: unknown) {
			const message =
				err instanceof Error && err.message ? err.message : 'Incorrect password. Please try again.';
			return fail(400, { error: message });
		}
	},

	verify: async ({ request, locals, platform, url, getClientAddress }) => {
		if (!locals.user || !locals.auth || !platform?.env?.DB) {
			return fail(401, { error: 'Session expired. Please sign in again.' });
		}

		const clientIp = getClientIp(request, getClientAddress);
		const rate = await enforceAuthRateLimit(platform?.env, clientIp, url.pathname);
		if (!rate.allowed) {
			return fail(429, { error: 'Too many verification attempts. Please wait a minute.' });
		}

		const data = await request.formData();
		const parsed = v.safeParse(Verify2FACodeSchema, {
			code: String(data.get('code') || '')
		});

		if (!parsed.success) {
			return fail(400, {
				step: 'verify' as const,
				error: parsed.issues[0]?.message || 'Enter a valid 6-digit code.'
			});
		}

		try {
			await locals.auth.api.verifyTOTP({
				body: { code: parsed.output.code },
				headers: request.headers
			});

			const db = getDb(platform.env.DB);
			await buildAuditLogInsert(db, {
				actorUserId: locals.user.id,
				action: 'TOTP_ENROLLED',
				targetType: 'user',
				targetId: locals.user.id
			});
		} catch (err: unknown) {
			const message =
				err instanceof Error && err.message
					? err.message
					: 'Invalid verification code. Please check your authenticator app.';
			return fail(400, { step: 'verify' as const, error: message });
		}

		throw redirect(303, '/dashboard');
	}
};
