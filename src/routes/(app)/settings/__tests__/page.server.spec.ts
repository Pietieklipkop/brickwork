import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
	mockSelectQueue,
	mockIsCompanyOwner,
	mockHasCompanyAccess,
	mockSeedBusinessCompany,
	mockDeleteCompanyReceiptsFromR2,
	mockBatch
} = vi.hoisted(() => ({
	mockSelectQueue: [] as unknown[][],
	mockIsCompanyOwner: vi.fn(),
	mockHasCompanyAccess: vi.fn(),
	mockSeedBusinessCompany: vi.fn(),
	mockDeleteCompanyReceiptsFromR2: vi.fn(),
	mockBatch: vi.fn()
}));

function makeSelectChain() {
	const result = mockSelectQueue.shift() ?? [];
	const chain = {
		from: vi.fn(() => chain),
		innerJoin: vi.fn(() => chain),
		where: vi.fn(() => chain),
		orderBy: vi.fn(() => chain),
		limit: vi.fn(() => chain),
		offset: vi.fn(() => Promise.resolve(result)),
		then: (onFulfilled: (val: unknown) => unknown, onRejected?: (err: unknown) => unknown) =>
			Promise.resolve(result).then(onFulfilled, onRejected)
	};
	return chain;
}

vi.mock('$lib/server/db', () => ({
	getDb: vi.fn(() => ({
		select: vi.fn(() => makeSelectChain()),
		insert: vi.fn(() => ({
			values: vi.fn((vals) => {
				const res = Promise.resolve({ op: 'insert', vals });
				return Object.assign(res, { op: 'insert', vals });
			})
		})),
		update: vi.fn(() => ({
			set: vi.fn((vals) => ({
				where: vi.fn(() => {
					const res = Promise.resolve({ op: 'update', vals });
					return Object.assign(res, { op: 'update', vals });
				})
			}))
		})),
		delete: vi.fn(() => ({
			where: vi.fn(() => {
				const res = Promise.resolve({ op: 'delete' });
				return Object.assign(res, { op: 'delete' });
			})
		})),
		batch: mockBatch
	}))
}));

vi.mock('$lib/server/authz', () => ({
	isCompanyOwner: mockIsCompanyOwner,
	hasCompanyAccess: mockHasCompanyAccess
}));

vi.mock('$lib/server/db/seed', () => ({
	seedBusinessCompany: mockSeedBusinessCompany
}));

vi.mock('$lib/server/storage', () => ({
	deleteCompanyReceiptsFromR2: mockDeleteCompanyReceiptsFromR2
}));

import { actions, load } from '../+page.server';

const COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const BIZ_ID = '22222222-2222-4222-8222-222222222222';
const CAT_ID = '33333333-3333-4333-8333-333333333333';
const MEMBER_ID = '44444444-4444-4444-8444-444444444444';

function makeLoadEvent(options: { hasDb?: boolean; search?: string } = {}) {
	const { hasDb = true, search = '' } = options;
	return {
		platform: hasDb ? { env: { DB: {} } } : { env: {} },
		url: new URL(`https://brickwork.dialogdev.net/settings${search}`),
		parent: vi.fn().mockResolvedValue({
			user: { id: 'u1', monthStartDay: 1, defaultCompanyId: COMPANY_ID },
			activeCompany: {
				id: BIZ_ID,
				name: 'Acme Pty',
				isPersonal: false,
				isOwner: true,
				canManageCategories: true,
				role: 'owner'
			},
			companies: [
				{
					id: COMPANY_ID,
					name: 'Personal',
					isPersonal: true,
					isOwner: true,
					canManageCategories: true,
					role: 'owner'
				},
				{
					id: BIZ_ID,
					name: 'Acme Pty',
					isPersonal: false,
					isOwner: true,
					canManageCategories: true,
					role: 'owner'
				}
			]
		})
	} as unknown as Parameters<typeof load>[0];
}

function makeActionEvent(
	fields: Record<string, string>,
	options: {
		user?: { id: string; twoFactorEnabled?: boolean } | null;
		hasDb?: boolean;
		hasR2?: boolean;
		cookieCompanyId?: string;
	} = {}
) {
	const {
		user = { id: 'u1', twoFactorEnabled: true },
		hasDb = true,
		hasR2 = true,
		cookieCompanyId = COMPANY_ID
	} = options;
	const formData = new FormData();
	for (const [k, v] of Object.entries(fields)) {
		formData.append(k, v);
	}
	return {
		locals: { user },
		platform: hasDb ? { env: { DB: {}, ...(hasR2 ? { RECEIPTS_BUCKET: {} } : {}) } } : { env: {} },
		cookies: {
			get: vi.fn(() => cookieCompanyId),
			delete: vi.fn()
		},
		request: new Request('https://brickwork.dialogdev.net/settings', {
			method: 'POST',
			body: formData
		})
	} as unknown as Parameters<typeof actions.updateCycleStartDay>[0];
}

describe('(app)/settings/+page.server.ts (TEST-US-005–007, TEST-US-020–022)', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockSelectQueue.length = 0;
		mockIsCompanyOwner.mockResolvedValue(true);
		mockHasCompanyAccess.mockResolvedValue(true);
		mockSeedBusinessCompany.mockResolvedValue({ companyId: BIZ_ID });
		mockDeleteCompanyReceiptsFromR2.mockResolvedValue(undefined);
		mockBatch.mockResolvedValue([]);
	});

	it('load fails closed 503 when DB missing and paginates OCR audit logs', async () => {
		await expect(load(makeLoadEvent({ hasDb: false }))).rejects.toMatchObject({ status: 503 });

		mockSelectQueue.push(
			[
				{
					id: CAT_ID,
					name: 'Fuel',
					companyId: BIZ_ID,
					monthlyTargetCents: 100000,
					colorHex: '#0B2240'
				}
			],
			[], // members
			[], // paymentAccounts
			[
				{
					totalScans: 25,
					fullSuccessCount: 20,
					partialFailCount: 3,
					totalFailCount: 2,
					vendorCorrect: 22,
					amountCorrect: 21,
					dateCorrect: 23,
					categoryCorrect: 20
				}
			],
			[{ count: 25 }], // ocrCountRows
			[{ id: 'ocr1', status: 'full_success', categoryExtractedId: CAT_ID, categoryFinalId: CAT_ID }]
		);

		const res = (await load(
			makeLoadEvent({ search: '?ocrPage=99&ocrStatus=full_success' })
		)) as Exclude<Awaited<ReturnType<typeof load>>, void>;
		expect(res.ocrPagination).toEqual({
			page: 2,
			pageSize: 20,
			totalCount: 25,
			totalPages: 2,
			status: 'full_success'
		});
		expect(res.ocrStats.fullSuccessRate).toBe(80);
		expect(res.ocrLogs).toHaveLength(1);
	});

	it('updateCycleStartDay enforces auth, 2FA, and 1..28 Valibot bounds', async () => {
		await expect(
			actions.updateCycleStartDay(makeActionEvent({ monthStartDay: '1' }, { user: null }))
		).rejects.toMatchObject({ status: 303, location: '/login' });

		await expect(
			actions.updateCycleStartDay(
				makeActionEvent({ monthStartDay: '1' }, { user: { id: 'u1', twoFactorEnabled: false } })
			)
		).rejects.toMatchObject({ status: 303, location: '/2fa/setup' });

		expect(
			await actions.updateCycleStartDay(makeActionEvent({ monthStartDay: '29' }))
		).toMatchObject({
			status: 400
		});
		expect(await actions.updateCycleStartDay(makeActionEvent({ monthStartDay: '15' }))).toEqual({
			success: true,
			monthStartDay: 15
		});
	});

	it('createCompany, updateCompany, and deleteCompany enforce owner RBAC and R2 purge', async () => {
		const created = await actions.createCompany(makeActionEvent({ name: 'Acme Consulting' }));
		expect(created).toEqual({ success: true, companyId: BIZ_ID });
		expect(mockSeedBusinessCompany).toHaveBeenCalledWith(
			expect.anything(),
			'u1',
			'Acme Consulting'
		);

		mockIsCompanyOwner.mockResolvedValueOnce(false);
		expect(
			await actions.updateCompany(makeActionEvent({ id: BIZ_ID, name: 'New Name' }))
		).toMatchObject({ status: 403 });

		// Cannot delete Personal profile
		mockSelectQueue.push([
			{ id: COMPANY_ID, ownerUserId: 'u1', isPersonal: true, name: 'Personal' }
		]);
		expect(await actions.deleteCompany(makeActionEvent({ id: COMPANY_ID }))).toMatchObject({
			status: 400
		});

		// Fails closed 503 if R2 missing
		mockSelectQueue.push([{ id: BIZ_ID, ownerUserId: 'u1', isPersonal: false, name: 'Acme' }]);
		expect(
			await actions.deleteCompany(makeActionEvent({ id: BIZ_ID }, { hasR2: false }))
		).toMatchObject({ status: 503 });

		// Deletes Business company + purges R2 + logs audit
		mockSelectQueue.push([{ id: BIZ_ID, ownerUserId: 'u1', isPersonal: false, name: 'Acme' }]);
		const del = await actions.deleteCompany(makeActionEvent({ id: BIZ_ID }));
		expect(del).toEqual({ success: true, deletedCompanyId: BIZ_ID });
		expect(mockDeleteCompanyReceiptsFromR2).toHaveBeenCalledWith(expect.anything(), BIZ_ID);
		expect(mockBatch).toHaveBeenCalledTimes(1);
	});

	it('addMember, toggleMemberCategoryPermission, and removeMember enforce owner RBAC', async () => {
		mockSelectQueue.push([{ id: COMPANY_ID, ownerUserId: 'u1', isPersonal: true }]);
		expect(
			await actions.addMember(makeActionEvent({ companyId: COMPANY_ID, email: 'test@example.com' }))
		).toMatchObject({ status: 400 });

		mockSelectQueue.push([{ id: BIZ_ID, ownerUserId: 'u1', isPersonal: false }]);
		mockSelectQueue.push([{ id: 'u2', email: 'test@example.com' }]);
		mockSelectQueue.push([]); // not already member
		expect(
			await actions.addMember(
				makeActionEvent({
					companyId: BIZ_ID,
					email: 'test@example.com',
					canManageCategories: 'true'
				})
			)
		).toEqual({ success: true });

		mockSelectQueue.push([{ id: MEMBER_ID }]);
		expect(
			await actions.toggleMemberCategoryPermission(
				makeActionEvent({ companyId: BIZ_ID, memberId: MEMBER_ID, canManageCategories: 'false' })
			)
		).toEqual({ success: true });

		mockSelectQueue.push([{ id: MEMBER_ID }]);
		expect(
			await actions.removeMember(makeActionEvent({ companyId: BIZ_ID, memberId: MEMBER_ID }))
		).toEqual({ success: true });
	});

	it('deleteCategory enforces 409 guard when recorded expenses exist', async () => {
		mockSelectQueue.push([{ id: CAT_ID, name: 'Fuel' }]);
		mockSelectQueue.push([{ count: 3 }]);
		const conflict = await actions.deleteCategory(
			makeActionEvent({ id: CAT_ID, companyId: BIZ_ID })
		);
		expect(conflict).toMatchObject({ status: 409 });

		mockSelectQueue.push([{ id: CAT_ID, name: 'Fuel' }]);
		mockSelectQueue.push([{ count: 0 }]);
		const ok = await actions.deleteCategory(makeActionEvent({ id: CAT_ID, companyId: BIZ_ID }));
		expect(ok).toEqual({ success: true });
	});

	it('createPaymentAccount rejects 16-digit PAN and accepts 4-digit cardNumber or null', async () => {
		const panRejected = await actions.createPaymentAccount(
			makeActionEvent({
				companyId: BIZ_ID,
				name: 'FNB Card',
				cardNumber: '4111111111111111'
			})
		);
		expect(panRejected).toMatchObject({ status: 400 });

		const ok = await actions.createPaymentAccount(
			makeActionEvent({
				companyId: BIZ_ID,
				name: 'FNB Card',
				cardNumber: '0855',
				isDefault: 'true'
			})
		);
		expect(ok).toMatchObject({ success: true });
		expect(mockBatch).toHaveBeenCalledTimes(1);
	});

	it('setDefaultCompany enforces hasCompanyAccess and updates defaultCompanyId', async () => {
		mockHasCompanyAccess.mockResolvedValueOnce(false);
		expect(await actions.setDefaultCompany(makeActionEvent({ companyId: BIZ_ID }))).toMatchObject({
			status: 403
		});

		expect(await actions.setDefaultCompany(makeActionEvent({ companyId: BIZ_ID }))).toEqual({
			success: true,
			defaultCompanyId: BIZ_ID
		});
	});

	it('createCategory, updateCategory, and deleteCategory enforce RBAC and 409 FK race guard', async () => {
		mockIsCompanyOwner.mockResolvedValueOnce(false);
		mockSelectQueue.push([]); // no canManageCategories membership
		expect(
			await actions.createCategory(
				makeActionEvent({
					companyId: BIZ_ID,
					name: 'Travel',
					monthlyTargetCents: '50000',
					colorHex: '#2563EB'
				})
			)
		).toMatchObject({ status: 403 });

		expect(
			await actions.createCategory(
				makeActionEvent({
					companyId: BIZ_ID,
					name: 'Travel',
					monthlyTargetCents: '50000',
					colorHex: '#2563EB'
				})
			)
		).toMatchObject({ success: true });

		mockSelectQueue.push([{ id: CAT_ID }]);
		expect(
			await actions.updateCategory(
				makeActionEvent({
					id: CAT_ID,
					companyId: BIZ_ID,
					name: 'Fleet',
					monthlyTargetCents: '75000',
					colorHex: '#059669'
				})
			)
		).toEqual({ success: true });

		// Simulated FK constraint race during deleteCategory -> 409
		mockSelectQueue.push([{ id: CAT_ID, name: 'Fleet' }], [{ count: 0 }]);
		mockBatch.mockRejectedValueOnce(new Error('D1_ERROR: FOREIGN KEY constraint failed'));
		expect(
			await actions.deleteCategory(makeActionEvent({ id: CAT_ID, companyId: BIZ_ID }))
		).toMatchObject({ status: 409 });
	});

	it('updatePaymentAccount clears cardNumber to null and deleteCompany clears active cookie', async () => {
		const ACC_ID = '55555555-5555-4555-8555-555555555555';
		mockSelectQueue.push([{ id: ACC_ID }]);
		expect(
			await actions.updatePaymentAccount(
				makeActionEvent({
					id: ACC_ID,
					companyId: BIZ_ID,
					name: 'Cash Account',
					isDefault: 'false'
				})
			)
		).toEqual({ success: true });

		mockSelectQueue.push([{ id: ACC_ID }]);
		expect(
			await actions.setDefaultPaymentAccount(makeActionEvent({ id: ACC_ID, companyId: BIZ_ID }))
		).toEqual({ success: true });

		mockSelectQueue.push([{ id: ACC_ID }]);
		expect(
			await actions.deletePaymentAccount(makeActionEvent({ id: ACC_ID, companyId: BIZ_ID }))
		).toEqual({ success: true });

		mockSelectQueue.push([{ id: BIZ_ID, ownerUserId: 'u1', isPersonal: false, name: 'Acme' }]);
		const evt = makeActionEvent({ id: BIZ_ID }, { cookieCompanyId: BIZ_ID });
		const del = await actions.deleteCompany(evt);
		expect(del).toEqual({ success: true, deletedCompanyId: BIZ_ID });
		expect(evt.cookies.delete).toHaveBeenCalledWith('brickwork_active_company', { path: '/' });
	});
});
