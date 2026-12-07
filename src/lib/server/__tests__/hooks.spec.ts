import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetSession = vi.fn();

vi.mock('$app/environment', () => ({ building: false }));
vi.mock('$app/server', () => ({ getRequestEvent: vi.fn() }));
vi.mock('$lib/server/auth', () => ({
	createAuth: vi.fn(() => ({
		api: {
			getSession: mockGetSession
		}
	}))
}));
vi.mock('better-auth/svelte-kit', () => ({
	svelteKitHandler: vi.fn(async ({ event, resolve }) => resolve(event))
}));

import { handle } from '../../../hooks.server';

function makeEvent(
	pathname: string,
	options: {
		method?: string;
		hasDb?: boolean;
		cookies?: Array<{ name: string; value: string }>;
	} = {}
) {
	const { method = 'GET', hasDb = true, cookies = [] } = options;
	const url = new URL(`http://localhost:4173${pathname}`);
	return {
		url,
		request: new Request(url.toString(), { method }),
		platform: hasDb ? { env: { DB: {}, BETTER_AUTH_SECRET: 'test-secret' } } : undefined,
		locals: {},
		cookies: {
			getAll: () => cookies
		},
		getClientAddress: () => '127.0.0.1'
	} as unknown as Parameters<typeof handle>[0]['event'];
}

const okResolve = vi.fn(async () => new Response('ok', { status: 200 }));

describe('Fail-Closed Hooks & Mandatory 2FA Gate (TEST-US-002, TEST-US-003)', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockGetSession.mockResolvedValue(null);
	});

	it('returns 503 fail-closed when DB binding is missing', async () => {
		const res = await handle({
			event: makeEvent('/dashboard', { hasDb: false }),
			resolve: okResolve
		});
		expect(res.status).toBe(503);
	});

	it('blocks direct unguarded Better Auth endpoints and two-factor disablement', async () => {
		for (const path of [
			'/api/auth/two-factor/disable',
			'/api/auth/sign-in/email',
			'/api/auth/sign-up/email',
			'/api/auth/forget-password'
		]) {
			const res = await handle({
				event: makeEvent(path, { method: 'POST' }),
				resolve: okResolve
			});
			expect(res.status).toBe(403);
		}
	});

	it('blocks unauthenticated /api/* with 401 and redirects unauthenticated pages to /login', async () => {
		const apiRes = await handle({ event: makeEvent('/api/extract'), resolve: okResolve });
		expect(apiRes.status).toBe(401);

		await expect(
			handle({ event: makeEvent('/dashboard'), resolve: okResolve })
		).rejects.toMatchObject({
			status: 303,
			location: '/login?redirectTo=%2Fdashboard'
		});
	});

	it('gates /2fa/verify on pending two_factor cookie', async () => {
		await expect(
			handle({ event: makeEvent('/2fa/verify'), resolve: okResolve })
		).rejects.toMatchObject({
			status: 303,
			location: '/login'
		});

		const allowed = await handle({
			event: makeEvent('/2fa/verify', {
				cookies: [{ name: 'better-auth.two_factor', value: 'pending-token' }]
			}),
			resolve: okResolve
		});
		expect(allowed.status).toBe(200);
	});

	it('enforces mandatory 2FA setup before accessing app or API', async () => {
		mockGetSession.mockResolvedValue({
			session: { id: 's1', userId: 'u1', expiresAt: new Date(Date.now() + 60_000) },
			user: { id: 'u1', email: 'a@b.co.za', name: 'A', twoFactorEnabled: false }
		});

		await expect(
			handle({ event: makeEvent('/dashboard'), resolve: okResolve })
		).rejects.toMatchObject({
			status: 303,
			location: '/2fa/setup'
		});

		const apiRes = await handle({ event: makeEvent('/api/extract'), resolve: okResolve });
		expect(apiRes.status).toBe(403);

		const setupRes = await handle({ event: makeEvent('/2fa/setup'), resolve: okResolve });
		expect(setupRes.status).toBe(200);
		expect(setupRes.headers.get('X-Frame-Options')).toBe('DENY');
		expect(setupRes.headers.get('X-Content-Type-Options')).toBe('nosniff');
		expect(setupRes.headers.get('Content-Security-Policy')).toContain("default-src 'self'");
	});

	it('redirects 2FA-enabled users away from /login and /2fa/setup to /dashboard', async () => {
		mockGetSession.mockResolvedValue({
			session: { id: 's1', userId: 'u1', expiresAt: new Date(Date.now() + 60_000) },
			user: { id: 'u1', email: 'a@b.co.za', name: 'A', twoFactorEnabled: true }
		});

		await expect(handle({ event: makeEvent('/login'), resolve: okResolve })).rejects.toMatchObject({
			status: 303,
			location: '/dashboard'
		});

		const appRes = await handle({ event: makeEvent('/dashboard'), resolve: okResolve });
		expect(appRes.status).toBe(200);
	});
});
