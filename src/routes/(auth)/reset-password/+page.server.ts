import { fail, redirect } from '@sveltejs/kit';
import type { PageServerLoad, Actions } from './$types';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { hashPassword } from 'better-auth/crypto';
import * as v from 'valibot';
import { getDb, passwordResetToken, account, session } from '$lib/server/db';
import { buildAuditLogInsert } from '$lib/server/db/audit';
import { sha256Hex } from '$lib/server/authz';
import { ResetPasswordSchema } from '$lib/validation/schemas';
import { resolveTurnstileSiteKey, verifyTurnstileToken } from '$lib/server/turnstile';
import { enforceAuthRateLimit, getClientIp } from '$lib/server/rate-limit';

export const load: PageServerLoad = async ({ url, platform }) => {
	const turnstileSiteKey = resolveTurnstileSiteKey(platform?.env, url.origin);
	const token = url.searchParams.get('token');

	if (!token) {
		return { valid: false, error: 'No password reset token provided.', turnstileSiteKey };
	}

	if (!platform?.env?.DB) {
		return { valid: false, error: 'Database service unavailable.', turnstileSiteKey };
	}

	const db = getDb(platform.env.DB);
	const tokenHash = await sha256Hex(token);
	const record = await db.query.passwordResetToken.findFirst({
		where: eq(passwordResetToken.tokenHash, tokenHash)
	});

	if (!record) {
		return { valid: false, error: 'Invalid password reset token.', turnstileSiteKey };
	}

	if (record.usedAt) {
		return {
			valid: false,
			error: 'This password reset token has already been used.',
			turnstileSiteKey
		};
	}

	if (record.expiresAt.getTime() < Date.now()) {
		return {
			valid: false,
			error: 'This password reset link has expired (1 hour expiration).',
			turnstileSiteKey
		};
	}

	return { valid: true, token, turnstileSiteKey };
};

export const actions: Actions = {
	default: async ({ request, platform, url, getClientAddress }) => {
		const clientIp = getClientIp(request, getClientAddress);
		const rate = await enforceAuthRateLimit(platform?.env, clientIp, url.pathname);
		if (!rate.allowed) {
			return fail(429, { error: 'Too many requests. Please try again shortly.' });
		}

		const data = await request.formData();
		const parsed = v.safeParse(ResetPasswordSchema, {
			token: String(data.get('token') || ''),
			password: String(data.get('password') || ''),
			confirmPassword: String(data.get('confirmPassword') || ''),
			turnstileToken: String(data.get('cf-turnstile-response') || '')
		});

		if (!parsed.success) {
			return fail(400, {
				error: parsed.issues[0]?.message || 'Please check your password reset inputs.'
			});
		}

		const turnstile = await verifyTurnstileToken({
			token: parsed.output.turnstileToken,
			expectedAction: 'reset-password',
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
		const tokenHash = await sha256Hex(parsed.output.token);
		const now = new Date();

		// Atomically consume the reset token to prevent concurrent reuse
		const [consumed] = await db
			.update(passwordResetToken)
			.set({ usedAt: now })
			.where(
				and(
					eq(passwordResetToken.tokenHash, tokenHash),
					isNull(passwordResetToken.usedAt),
					gt(passwordResetToken.expiresAt, now)
				)
			)
			.returning({ userId: passwordResetToken.userId });

		if (!consumed) {
			return fail(400, { error: 'Reset token is invalid or has expired.' });
		}

		const hashedPassword = await hashPassword(parsed.output.password);

		// Update credential password, revoke active sessions, and record ISMS audit log atomically
		await db.batch([
			db
				.update(account)
				.set({
					password: hashedPassword,
					updatedAt: now
				})
				.where(and(eq(account.userId, consumed.userId), eq(account.providerId, 'credential'))),
			db.delete(session).where(eq(session.userId, consumed.userId)),
			buildAuditLogInsert(db, {
				actorUserId: consumed.userId,
				action: 'PASSWORD_RESET',
				targetType: 'user',
				targetId: consumed.userId
			})
		]);

		throw redirect(303, '/login?reset=success');
	}
};
