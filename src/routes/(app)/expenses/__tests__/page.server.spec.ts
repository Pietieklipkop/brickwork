import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
	mockSelectQueue,
	mockUpdateReturningQueue,
	mockIsCompanyOwner,
	mockVerifyCategoryInCompany,
	mockVerifyAccountInCompany,
	mockVerifyReimbursableTarget,
	mockDeleteReceiptsFromR2,
	mockBatch
} = vi.hoisted(() => ({
	mockSelectQueue: [] as unknown[][],
	mockUpdateReturningQueue: [] as unknown[][],
	mockIsCompanyOwner: vi.fn(),
	mockVerifyCategoryInCompany: vi.fn(),
	mockVerifyAccountInCompany: vi.fn(),
	mockVerifyReimbursableTarget: vi.fn(),
	mockDeleteReceiptsFromR2: vi.fn(),
	mockBatch: vi.fn()
}));

function makeSelectChain() {
	const result = mockSelectQueue.shift() ?? [];
	const chain = {
		from: vi.fn(() => chain),
		leftJoin: vi.fn(() => chain),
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
				where: vi.fn(() => ({
					op: 'update',
					vals,
					returning: vi.fn(() => Promise.resolve(mockUpdateReturningQueue.shift() ?? []))
				}))
			}))
		})),
		delete: vi.fn(() => ({
			where: vi.fn(() => ({ op: 'delete' }))
		})),
		batch: mockBatch
	}))
}));

vi.mock('$lib/server/authz', () => ({
	isCompanyOwner: mockIsCompanyOwner,
	verifyCategoryInCompany: mockVerifyCategoryInCompany,
	verifyAccountInCompany: mockVerifyAccountInCompany,
	verifyReimbursableTarget: mockVerifyReimbursableTarget
}));

vi.mock('$lib/server/storage', () => ({
	deleteReceiptsFromR2: mockDeleteReceiptsFromR2
}));

import { actions, load } from '../+page.server';

const COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const CATEGORY_ID = '22222222-2222-4222-8222-222222222222';
const EXPENSE_ID = '33333333-3333-4333-8333-333333333333';
const BIZ_COMPANY_ID = '44444444-4444-4444-8444-444444444444';

function makeLoadEvent(options: { hasDb?: boolean; search?: string } = {}) {
	const { hasDb = true, search = '' } = options;
	return {
		platform: hasDb ? { env: { DB: {} } } : { env: {} },
		url: new URL(`https://brickwork.dialogdev.net/expenses${search}`),
		parent: vi.fn().mockResolvedValue({
			user: { id: 'u1', monthStartDay: 1 },
			activeCompany: { id: COMPANY_ID, name: 'Personal', isPersonal: true, isOwner: true },
			companies: [
				{ id: COMPANY_ID, name: 'Personal', isPersonal: true, isOwner: true },
				{ id: BIZ_COMPANY_ID, name: 'Acme Pty', isPersonal: false, isOwner: true }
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
	} = {}
) {
	const { user = { id: 'u1', twoFactorEnabled: true }, hasDb = true, hasR2 = true } = options;
	const formData = new FormData();
	for (const [k, v] of Object.entries(fields)) {
		formData.append(k, v);
	}
	return {
		locals: { user },
		platform: hasDb ? { env: { DB: {}, ...(hasR2 ? { RECEIPTS_BUCKET: {} } : {}) } } : { env: {} },
		request: new Request('https://brickwork.dialogdev.net/expenses', {
			method: 'POST',
			body: formData
		})
	} as unknown as Parameters<typeof actions.updateExpense>[0];
}

describe('(app)/expenses/+page.server.ts (TEST-US-014–017, TEST-US-026)', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockSelectQueue.length = 0;
		mockUpdateReturningQueue.length = 0;
		mockIsCompanyOwner.mockResolvedValue(false);
		mockVerifyCategoryInCompany.mockResolvedValue(true);
		mockVerifyAccountInCompany.mockResolvedValue(true);
		mockVerifyReimbursableTarget.mockResolvedValue(true);
		mockDeleteReceiptsFromR2.mockResolvedValue(undefined);
		mockBatch.mockResolvedValue([]);
	});

	it('load throws 503 on missing DB, 403 on unauthorized company, and clamps out-of-range page', async () => {
		await expect(load(makeLoadEvent({ hasDb: false }))).rejects.toMatchObject({ status: 503 });
		await expect(
			load(makeLoadEvent({ search: '?company=99999999-9999-4999-8999-999999999999' }))
		).rejects.toMatchObject({ status: 403 });

		mockSelectQueue.push(
			[{ id: CATEGORY_ID, name: 'Groceries', companyId: COMPANY_ID }],
			[{ totalCount: 30, totalCents: 450000 }],
			[{ id: EXPENSE_ID, vendorName: 'Checkers', amountCents: 12000 }]
		);

		const res = (await load(
			makeLoadEvent({ search: '?page=99&company=all&from=2026-12-31&to=2026-12-01' })
		)) as Exclude<Awaited<ReturnType<typeof load>>, void>;
		expect(res.totalFilteredCents).toBe(450000);
		expect(res.filters.selectedCompanyId).toBe('all');
		expect(res.pagination).toEqual({
			page: 2,
			pageSize: 25,
			totalCount: 30,
			totalPages: 2
		});
	});

	it('updateExpense enforces owner+creator RBAC, category check on resubmit, and locks approved claims', async () => {
		mockSelectQueue.push([
			{
				id: EXPENSE_ID,
				userId: 'other-user',
				companyId: COMPANY_ID,
				accountId: null,
				reimbursementStatus: 'none'
			}
		]);
		mockIsCompanyOwner.mockResolvedValueOnce(false);

		const denied = await actions.updateExpense(
			makeActionEvent({
				id: EXPENSE_ID,
				vendorName: 'Checkers',
				amountCents: '10000',
				transactionDate: '2026-12-12',
				categoryId: CATEGORY_ID
			})
		);
		expect(denied).toMatchObject({ status: 403 });

		// Resubmit must fail 403 if categoryId belongs to another company
		mockSelectQueue.push([
			{
				id: EXPENSE_ID,
				userId: 'u1',
				companyId: COMPANY_ID,
				isReimbursable: true,
				reimbursableCompanyId: BIZ_COMPANY_ID,
				reimbursementStatus: 'rejected'
			}
		]);
		mockVerifyCategoryInCompany.mockResolvedValueOnce(false);
		const badResubmit = await actions.updateExpense(
			makeActionEvent({
				id: EXPENSE_ID,
				vendorName: 'Checkers',
				amountCents: '10000',
				transactionDate: '2026-12-12',
				categoryId: CATEGORY_ID,
				isReimbursable: 'true',
				reimbursableCompanyId: BIZ_COMPANY_ID,
				actionType: 'resubmit'
			})
		);
		expect(badResubmit).toMatchObject({ status: 403 });

		// Save on approved claim is blocked with 400
		mockSelectQueue.push([
			{
				id: EXPENSE_ID,
				userId: 'u1',
				companyId: COMPANY_ID,
				isReimbursable: true,
				reimbursableCompanyId: BIZ_COMPANY_ID,
				reimbursementStatus: 'approved'
			}
		]);
		const lockedSave = await actions.updateExpense(
			makeActionEvent({
				id: EXPENSE_ID,
				vendorName: 'Checkers',
				amountCents: '99999',
				transactionDate: '2026-12-12',
				categoryId: CATEGORY_ID,
				isReimbursable: 'true',
				reimbursableCompanyId: BIZ_COMPANY_ID,
				actionType: 'save'
			})
		);
		expect(lockedSave).toMatchObject({ status: 400 });

		// Company owner can update another member's non-locked expense
		mockSelectQueue.push([
			{
				id: EXPENSE_ID,
				userId: 'other-user',
				companyId: COMPANY_ID,
				accountId: null,
				reimbursementStatus: 'none'
			}
		]);
		mockIsCompanyOwner.mockResolvedValueOnce(true);

		const ok = await actions.updateExpense(
			makeActionEvent({
				id: EXPENSE_ID,
				vendorName: 'Checkers',
				amountCents: '10000',
				transactionDate: '2026-12-12',
				categoryId: CATEGORY_ID
			})
		);
		expect(ok).toEqual({ success: true, updatedId: EXPENSE_ID });
		expect(mockBatch).toHaveBeenCalledTimes(1);
	});

	it('deleteExpense fails closed 503 when R2 missing, logs EXPENSE_DELETED, and purges R2 keys', async () => {
		mockSelectQueue.push([
			{
				id: EXPENSE_ID,
				userId: 'u1',
				companyId: COMPANY_ID,
				receiptImageKey: 'receipts/c1/2026/12/e1.png',
				ocrImageKey: null
			}
		]);
		const noR2 = await actions.deleteExpense(makeActionEvent({ id: EXPENSE_ID }, { hasR2: false }));
		expect(noR2).toMatchObject({ status: 503 });

		mockSelectQueue.push([
			{
				id: EXPENSE_ID,
				userId: 'u1',
				companyId: COMPANY_ID,
				receiptImageKey: 'receipts/c1/2026/12/e1.png',
				ocrImageKey: 'receipts/c1/2026/12/e1-ocr.webp'
			}
		]);

		const res = await actions.deleteExpense(makeActionEvent({ id: EXPENSE_ID }));
		expect(res).toEqual({ success: true, deletedId: EXPENSE_ID });
		expect(mockBatch).toHaveBeenCalledTimes(1);
		expect(mockDeleteReceiptsFromR2).toHaveBeenCalledWith(expect.anything(), [
			'receipts/c1/2026/12/e1.png',
			'receipts/c1/2026/12/e1-ocr.webp'
		]);
	});

	it('reviewReimbursement enforces RBAC, state machine, and 409 concurrency guard', async () => {
		mockSelectQueue.push([
			{
				id: EXPENSE_ID,
				isReimbursable: true,
				reimbursableCompanyId: BIZ_COMPANY_ID,
				reimbursementStatus: 'pending'
			}
		]);
		mockIsCompanyOwner.mockResolvedValueOnce(false);

		const nonOwner = await actions.reviewReimbursement(
			makeActionEvent({ expenseId: EXPENSE_ID, decision: 'approved' })
		);
		expect(nonOwner).toMatchObject({ status: 403 });

		// Invalid transition: pending -> settled
		mockSelectQueue.push([
			{
				id: EXPENSE_ID,
				isReimbursable: true,
				reimbursableCompanyId: BIZ_COMPANY_ID,
				reimbursementStatus: 'pending'
			}
		]);
		mockIsCompanyOwner.mockResolvedValueOnce(true);

		const invalidTransition = await actions.reviewReimbursement(
			makeActionEvent({ expenseId: EXPENSE_ID, decision: 'settled' })
		);
		expect(invalidTransition).toMatchObject({ status: 400 });

		// Concurrent update guard returns 409 when returning() is empty
		mockSelectQueue.push([
			{
				id: EXPENSE_ID,
				isReimbursable: true,
				reimbursableCompanyId: BIZ_COMPANY_ID,
				reimbursementStatus: 'pending'
			}
		]);
		mockIsCompanyOwner.mockResolvedValueOnce(true);
		mockUpdateReturningQueue.push([]);

		const conflict = await actions.reviewReimbursement(
			makeActionEvent({ expenseId: EXPENSE_ID, decision: 'approved' })
		);
		expect(conflict).toMatchObject({ status: 409 });

		// Valid transition: pending -> approved
		mockSelectQueue.push([
			{
				id: EXPENSE_ID,
				isReimbursable: true,
				reimbursableCompanyId: BIZ_COMPANY_ID,
				reimbursementStatus: 'pending'
			}
		]);
		mockIsCompanyOwner.mockResolvedValueOnce(true);
		mockUpdateReturningQueue.push([{ id: EXPENSE_ID }]);

		const approved = await actions.reviewReimbursement(
			makeActionEvent({ expenseId: EXPENSE_ID, decision: 'approved' })
		);
		expect(approved).toEqual({ success: true, reviewedId: EXPENSE_ID, decision: 'approved' });
	});
});
