import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { and, eq, isNull } from 'drizzle-orm';
import * as v from 'valibot';
import { getDb, user, passwordResetToken } from '$lib/server/db';
import { sendPasswordResetEmail } from '$lib/server/email';
import { sha256Hex } from '$lib/server/authz';
import { ForgotPasswordSchema } from '$lib/validation/schemas';
import { resolveTurnstileSiteKey, verifyTurnstileToken } from '$lib/server/turnstile';
import { enforceAuthRateLimit, getClientIp } from '$lib/server/rate-limit';

export const load: PageServerLoad = async ({ url, platform }) => {
	return {
		turnstileSiteKey: resolveTurnstileSiteKey(platform?.env, url.origin)
	};
};

export const actions: Actions = {
	default: async ({ request, platform, url, getClientAddress }) => {
		const clientIp = getClientIp(request, getClientAddress);
		const rate = await enforceAuthRateLimit(platform?.env, clientIp, url.pathname);
		if (!rate.allowed) {
			return fail(429, { error: 'Too many requests. Please try again in a minute.' });
		}

		const data = await request.formData();
		const emailRaw = String(data.get('email') || '');

		const parsed = v.safeParse(ForgotPasswordSchema, {
			email: emailRaw,
			turnstileToken: String(data.get('cf-turnstile-response') || '')
		});

		if (!parsed.success) {
			return fail(400, {
				error: parsed.issues[0]?.message || 'Please provide a valid email address.'
			});
		}

		const turnstile = await verifyTurnstileToken({
			token: parsed.output.turnstileToken,
			expectedAction: 'forgot-password',
			clientIp,
			requestOrigin: url.origin,
			secretKey: platform?.env?.TURNSTILE_SECRET_KEY
		});

		if (!turnstile.success) {
			return fail(400, {
				error: turnstile.error || 'Bot verification failed. Please retry.'
			});
		}

		if (!platform?.env?.DB) {
			return fail(503, { error: 'Database service is unavailable.' });
		}

		const db = getDb(platform.env.DB);
		const existingUser = await db.query.user.findFirst({
			where: eq(user.email, parsed.output.email)
		});

		if (existingUser) {
			const tokenBytes = new Uint8Array(32);
			crypto.getRandomValues(tokenBytes);
			const token = Array.from(tokenBytes, (b) => b.toString(16).padStart(2, '0')).join('');
			const tokenHash = await sha256Hex(token);

			const now = new Date();
			const expiresAt = new Date(now.getTime() + 60 * 60 * 1000);

			// Invalidate prior unused reset tokens for this user before issuing a new one
			await db.batch([
				db
					.update(passwordResetToken)
					.set({ usedAt: now })
					.where(
						and(eq(passwordResetToken.userId, existingUser.id), isNull(passwordResetToken.usedAt))
					),
				db.insert(passwordResetToken).values({
					id: crypto.randomUUID(),
					userId: existingUser.id,
					tokenHash,
					expiresAt
				})
			]);

			const canonicalOrigin = platform.env.APP_URL || url.origin;
			const resetUrl = `${canonicalOrigin.replace(/\/$/, '')}/reset-password?token=${token}`;

			await sendPasswordResetEmail({
				to: existingUser.email,
				recipientName: existingUser.name,
				resetUrl,
				platformEnv: platform.env
			});
		}

		// Always return success to prevent user email enumeration
		return {
			success: true,
			message: 'If an account exists for that email, a password reset link has been dispatched.'
		};
	}
};
