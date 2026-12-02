import { describe, expect, it, vi } from 'vitest';
import type { AppDatabase } from '../index';
import { seedBusinessCompany, seedPersonalProfile } from '../seed';

function createMockDb() {
	const batch = vi.fn().mockResolvedValue([]);
	const where = vi.fn().mockReturnValue({ type: 'update-where' });
	const set = vi.fn().mockReturnValue({ where });
	const update = vi.fn().mockReturnValue({ set });
	const values = vi.fn().mockImplementation((payload) => ({ type: 'insert-values', payload }));
	const insert = vi.fn().mockReturnValue({ values });

	const db = { batch, insert, update } as unknown as AppDatabase;
	return { db, batch, insert, values, update, set };
}

describe('Atomic D1 Seed Engine (seedPersonalProfile & seedBusinessCompany)', () => {
	it('bootstraps Personal profile atomically via db.batch() with audit_log and clamped monthStartDay', async () => {
		const { db, batch, set } = createMockDb();

		const res = await seedPersonalProfile(db, 'user-1', Number.NaN);
		expect(res.companyId).toMatch(/^[0-9a-f-]{36}$/);
		expect(batch).toHaveBeenCalledTimes(1);
		expect(batch.mock.calls[0][0]).toHaveLength(5); // company, categories, paymentAccount, user update, audit_log
		expect(set).toHaveBeenCalledWith({
			defaultCompanyId: res.companyId,
			monthStartDay: 1
		});
	});

	it('clamps monthStartDay to 1..28 boundaries', async () => {
		const { db, set } = createMockDb();
		await seedPersonalProfile(db, 'user-2', 31);
		expect(set).toHaveBeenCalledWith(expect.objectContaining({ monthStartDay: 28 }));

		await seedPersonalProfile(db, 'user-3', 0);
		expect(set).toHaveBeenCalledWith(expect.objectContaining({ monthStartDay: 1 }));
	});

	it('bootstraps Business company atomically via db.batch() with audit_log', async () => {
		const { db, batch } = createMockDb();
		const res = await seedBusinessCompany(db, 'user-1', 'Acme Pty Ltd');
		expect(res.companyId).toMatch(/^[0-9a-f-]{36}$/);
		expect(batch).toHaveBeenCalledTimes(1);
		expect(batch.mock.calls[0][0]).toHaveLength(4); // company, categories, paymentAccount, audit_log
	});
});
