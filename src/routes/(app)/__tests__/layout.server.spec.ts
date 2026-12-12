import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockSelectQueue, mockSeedPersonalProfile } = vi.hoisted(() => ({
	mockSelectQueue: [] as unknown[][],
	mockSeedPersonalProfile: vi.fn()
}));

function makeSelectChain() {
	const result = mockSelectQueue.shift() ?? [];
	const chain = {
		from: vi.fn(() => chain),
		innerJoin: vi.fn(() => chain),
		where: vi.fn(() => chain),
		limit: vi.fn(() => Promise.resolve(result)),
		then: (onFulfilled: (val: unknown) => unknown, onRejected?: (err: unknown) => unknown) =>
			Promise.resolve(result).then(onFulfilled, onRejected)
	};
	return chain;
}

vi.mock('$lib/server/db', () => ({
	getDb: vi.fn(() => ({
		select: vi.fn(() => makeSelectChain())
	}))
}));

vi.mock('$lib/server/db/seed', () => ({
	seedPersonalProfile: mockSeedPersonalProfile
}));

import { load } from '../+layout.server';

function makeLoadEvent(options: {
	user?: { id: string; name: string; twoFactorEnabled?: boolean } | null;
	hasDb?: boolean;
	cookieCompanyId?: string;
	origin?: string;
}) {
	const {
		user = { id: 'u1', name: 'Test User', twoFactorEnabled: true },
		hasDb = true,
		cookieCompanyId,
		origin = 'https://brickwork.dialogdev.net'
	} = options;
	const cookiesSet = vi.fn();
	const url = new URL(`${origin}/dashboard`);
	return {
		event: {
			locals: { user },
			platform: hasDb ? { env: { DB: {} } } : { env: {} },
			cookies: {
				get: vi.fn(() => cookieCompanyId),
				set: cookiesSet
			},
			url
		} as unknown as Parameters<typeof load>[0],
		cookiesSet
	};
}

describe('(app)/+layout.server.ts', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockSelectQueue.length = 0;
	});

	it('redirects to /login when unauthenticated and /2fa/setup when 2FA is disabled', async () => {
		await expect(load(makeLoadEvent({ user: null }).event)).rejects.toMatchObject({
			status: 303,
			location: '/login'
		});

		await expect(
			load(
				makeLoadEvent({
					user: { id: 'u1', name: 'Test User', twoFactorEnabled: false }
				}).event
			)
		).rejects.toMatchObject({
			status: 303,
			location: '/2fa/setup'
		});
	});

	it('throws 503 fail-closed when DB binding is missing', async () => {
		await expect(load(makeLoadEvent({ hasDb: false }).event)).rejects.toMatchObject({
			status: 503
		});
	});

	it('auto-seeds when owned companies are empty and sets HttpOnly active company cookie', async () => {
		const seededCompany = {
			id: 'c-personal',
			name: 'Personal',
			isPersonal: true,
			ownerUserId: 'u1'
		};
		mockSelectQueue.push(
			[{ id: 'u1', name: 'Test User', monthStartDay: 1, defaultCompanyId: null }], // user
			[], // initial ownedCompanies
			[seededCompany], // ownedCompanies after seed
			[], // memberCompanies
			[], // categories
			[] // paymentAccounts
		);

		const { event, cookiesSet } = makeLoadEvent({});
		const result = (await load(event)) as Exclude<Awaited<ReturnType<typeof load>>, void>;

		expect(mockSeedPersonalProfile).toHaveBeenCalledTimes(1);
		expect(result.activeCompany.id).toBe('c-personal');
		expect(cookiesSet).toHaveBeenCalledWith(
			'brickwork_active_company',
			'c-personal',
			expect.objectContaining({
				httpOnly: true,
				sameSite: 'lax',
				secure: true
			})
		);
	});

	it('falls back to defaultCompanyId when cookie is invalid or missing', async () => {
		const c1 = { id: 'c1', name: 'Personal', isPersonal: true, ownerUserId: 'u1' };
		const c2 = { id: 'c2', name: 'Acme Pty', isPersonal: false, ownerUserId: 'u1' };
		mockSelectQueue.push(
			[{ id: 'u1', name: 'Test User', monthStartDay: 1, defaultCompanyId: 'c2' }],
			[c1, c2],
			[],
			[],
			[]
		);

		const { event, cookiesSet } = makeLoadEvent({ cookieCompanyId: 'tampered-id' });
		const result = (await load(event)) as Exclude<Awaited<ReturnType<typeof load>>, void>;

		expect(result.activeCompany.id).toBe('c2');
		expect(cookiesSet).toHaveBeenCalledWith(
			'brickwork_active_company',
			'c2',
			expect.objectContaining({ httpOnly: true })
		);
	});
});
