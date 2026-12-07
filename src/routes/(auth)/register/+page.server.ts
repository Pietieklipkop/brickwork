import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { eq } from 'drizzle-orm';
import * as v from 'valibot';
import { getDb, user as userTable } from '$lib/server/db';
import { seedPersonalProfile } from '$lib/server/db/seed';
import { RegisterSchema } from '$lib/validation/schemas';
import { resolveTurnstileSiteKey, verifyTurnstileToken } from '$lib/server/turnstile';
import { enforceAuthRateLimit, getClientIp } from '$lib/server/rate-limit';

export const load: PageServerLoad = async ({ url, platform }) => {
	return {
		turnstileSiteKey: resolveTurnstileSiteKey(platform?.env, url.origin)
	};
};

export const actions: Actions = {
	default: async ({ request, locals, platform, url, getClientAddress }) => {
		const clientIp = getClientIp(request, getClientAddress);
		const rate = await enforceAuthRateLimit(platform?.env, clientIp, url.pathname);
		if (!rate.allowed) {
			return fail(429, { error: 'Too many registration attempts. Please try again shortly.' });
		}

		const data = await request.formData();
		const nameRaw = String(data.get('name') || '');
		const emailRaw = String(data.get('email') || '');
		const monthStartDayRaw = Number(data.get('monthStartDay') ?? 25);

		const parsed = v.safeParse(RegisterSchema, {
			name: nameRaw,
			email: emailRaw,
			password: String(data.get('password') || ''),
			monthStartDay: monthStartDayRaw,
			turnstileToken: String(data.get('cf-turnstile-response') || '')
		});

		if (!parsed.success) {
			return fail(400, {
				error: parsed.issues[0]?.message || 'Please check your registration details.',
				name: nameRaw.trim(),
				email: emailRaw.trim().toLowerCase(),
				monthStartDay: Number.isInteger(monthStartDayRaw) ? monthStartDayRaw : 25
			});
		}

		const turnstile = await verifyTurnstileToken({
			token: parsed.output.turnstileToken,
			expectedAction: 'register',
			clientIp,
			requestOrigin: url.origin,
			secretKey: platform?.env?.TURNSTILE_SECRET_KEY
		});

		if (!turnstile.success) {
			return fail(400, {
				error: turnstile.error || 'Bot verification failed. Please retry.',
				name: parsed.output.name,
				email: parsed.output.email,
				monthStartDay: parsed.output.monthStartDay
			});
		}

		if (!platform?.env?.DB || !locals.auth) {
			return fail(503, {
				error: 'Database service is unavailable.',
				name: parsed.output.name,
				email: parsed.output.email,
				monthStartDay: parsed.output.monthStartDay
			});
		}

		let createdUserId: string | null = null;
		const db = getDb(platform.env.DB);

		try {
			const res = await locals.auth.api.signUpEmail({
				body: {
					name: parsed.output.name,
					email: parsed.output.email,
					password: parsed.output.password
				},
				headers: request.headers
			});

			if (!res || !res.user) {
				return fail(400, {
					error: 'Registration failed. Please try again.',
					name: parsed.output.name,
					email: parsed.output.email,
					monthStartDay: parsed.output.monthStartDay
				});
			}

			createdUserId = res.user.id;
			await seedPersonalProfile(db, res.user.id, parsed.output.monthStartDay);
		} catch (err: unknown) {
			if (createdUserId) {
				await Promise.allSettled([
					db.delete(userTable).where(eq(userTable.id, createdUserId)),
					locals.auth.api.signOut({ headers: request.headers })
				]);
			}
			const msg = err instanceof Error ? err.message : '';
			if (msg.includes('already exists') || msg.includes('UNIQUE constraint failed')) {
				return fail(400, {
					error: 'An account with this email address already exists.',
					name: parsed.output.name,
					email: parsed.output.email,
					monthStartDay: parsed.output.monthStartDay
				});
			}
			return fail(500, {
				error: 'An unexpected error occurred during registration.',
				name: parsed.output.name,
				email: parsed.output.email,
				monthStartDay: parsed.output.monthStartDay
			});
		}

		throw redirect(303, '/2fa/setup');
	}
};
