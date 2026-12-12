import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockSelectQueue } = vi.hoisted(() => ({
	mockSelectQueue: [] as unknown[][]
}));

function makeSelectChain() {
	const result = mockSelectQueue.shift() ?? [];
	const chain = {
		from: vi.fn(() => chain),
		leftJoin: vi.fn(() => chain),
		where: vi.fn(() => chain),
		orderBy: vi.fn(() => chain),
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

import { load } from '../+page.server';

function makeEvent(options: { hasDb?: boolean; search?: string } = {}) {
	const { hasDb = true, search = '' } = options;
	return {
		platform: hasDb ? { env: { DB: {} } } : { env: {} },
		url: new URL(`https://brickwork.dialogdev.net/dashboard${search}`),
		parent: vi.fn().mockResolvedValue({
			activeCompany: { id: 'c1', name: 'Personal' },
			user: { id: 'u1', monthStartDay: 1 },
			categories: [
				{ id: 'cat1', name: 'Groceries', colorHex: '#10b981', monthlyTargetCents: 500000 }
			]
		})
	} as unknown as Parameters<typeof load>[0];
}

describe('(app)/dashboard/+page.server.ts (TEST-US-013)', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockSelectQueue.length = 0;
	});

	it('throws 503 fail-closed when DB binding is missing', async () => {
		await expect(load(makeEvent({ hasDb: false }))).rejects.toMatchObject({ status: 503 });
	});

	it('computes integer ZAR cent totals and category budgets for custom date filter', async () => {
		mockSelectQueue.push(
			[
				{ id: 'e1', categoryId: 'cat1', amountCents: 150000 },
				{ id: 'e2', categoryId: 'cat1', amountCents: 200000 }
			],
			[{ id: 'e2', vendorName: 'Woolworths', amountCents: 200000, transactionDate: '2026-12-10' }]
		);

		const res = (await load(makeEvent({ search: '?from=2026-12-01&to=2026-12-31' }))) as Exclude<
			Awaited<ReturnType<typeof load>>,
			void
		>;

		expect(res.isFiltered).toBe(true);
		expect(res.cycleWindow).toEqual({ startDate: '2026-12-01', endDate: '2026-12-31' });
		expect(res.metrics.totalSpentCents).toBe(350000);
		expect(res.metrics.totalTargetCents).toBe(500000);
		expect(res.metrics.remainingCents).toBe(150000);
		expect(res.categoryBudgets[0].percentage).toBe(70);
		expect(res.recentExpenses).toHaveLength(1);
	});

	it('falls back to default billing cycle when from > to', async () => {
		mockSelectQueue.push([], []);
		const res = (await load(makeEvent({ search: '?from=2026-12-31&to=2026-12-01' }))) as Exclude<
			Awaited<ReturnType<typeof load>>,
			void
		>;

		expect(res.isFiltered).toBe(false);
		expect(res.metrics.totalSpentCents).toBe(0);
	});
});
