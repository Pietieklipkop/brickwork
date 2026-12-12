import { betterAuth } from 'better-auth/minimal';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { twoFactor } from 'better-auth/plugins';
import { sveltekitCookies } from 'better-auth/svelte-kit';
import { getRequestEvent } from '$app/server';
import { getDb, schema } from '$lib/server/db';
import { isLocalOrigin } from '$lib/server/turnstile';

export const createAuth = (
	d1: D1Database,
	appUrl?: string,
	secret?: string,
	canonicalAppUrl?: string
) => {
	const resolvedUrl = appUrl || canonicalAppUrl || 'http://localhost:5173';
	const isLocalDev = isLocalOrigin(resolvedUrl);
	const resolvedSecret = secret || (isLocalDev ? 'brickwork-local-dev-secret-min-32-chars!!' : '');

	if (!resolvedSecret) {
		throw new Error('BETTER_AUTH_SECRET environment secret is required in non-local environments.');
	}

	const trustedOrigins = Array.from(
		new Set([
			resolvedUrl,
			...(canonicalAppUrl ? [canonicalAppUrl] : []),
			...(isLocalDev
				? [
						'http://localhost:5173',
						'http://localhost:4173',
						'http://127.0.0.1:5173',
						'http://127.0.0.1:4173'
					]
				: ['https://*.stefanvandyk3.workers.dev'])
		])
	);

	return betterAuth({
		appName: 'Brickwork',
		baseURL: resolvedUrl,
		secret: resolvedSecret,
		trustedOrigins,
		advanced: {
			useSecureCookies: !isLocalDev
		},
		emailAndPassword: {
			enabled: true,
			requireEmailVerification: false
		},
		database: drizzleAdapter(getDb(d1), {
			provider: 'sqlite',
			schema: {
				user: schema.user,
				session: schema.session,
				account: schema.account,
				verification: schema.verification,
				twoFactor: schema.twoFactor
			}
		}),
		user: {
			additionalFields: {
				role: {
					type: 'string',
					required: false,
					defaultValue: 'main_member',
					input: false
				},
				defaultCompanyId: {
					type: 'string',
					required: false,
					input: false
				},
				monthStartDay: {
					type: 'number',
					required: false,
					defaultValue: 1,
					input: false
				},
				twoFactorEnabled: {
					type: 'boolean',
					required: false,
					defaultValue: false,
					input: false
				}
			}
		},
		plugins: [
			twoFactor({
				issuer: 'Brickwork',
				skipVerificationOnEnable: false
			}),
			sveltekitCookies(getRequestEvent) // must be last plugin
		]
	});
};

export type AppAuth = ReturnType<typeof createAuth>;
