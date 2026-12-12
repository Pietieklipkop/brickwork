import { describe, expect, it } from 'vitest';
import * as v from 'valibot';
import {
	CreateCardSchema,
	CreateCategorySchema,
	CreateExpenseSchema,
	DashboardFilterSchema,
	ExpenseFilterSchema,
	OcrAuditFilterSchema,
	ReimbursementReviewSchema
} from '../schemas';
import { formatSastIsoDate } from '$lib/domain/billing';

const UUID_A = '11111111-1111-4111-8111-111111111111';
const UUID_B = '22222222-2222-4222-8222-222222222222';

describe('Shared Domain Valibot Schemas (TEST-US-011..022)', () => {
	it('validates CreateExpenseSchema and rejects future SAST dates or reimbursable without target company', () => {
		const today = formatSastIsoDate();
		const valid = v.safeParse(CreateExpenseSchema, {
			vendorName: 'Woolworths',
			amountCents: '34950',
			transactionDate: today,
			categoryId: UUID_A,
			isReimbursable: true,
			reimbursableCompanyId: UUID_B
		});
		expect(valid.success).toBe(true);

		const missingTarget = v.safeParse(CreateExpenseSchema, {
			vendorName: 'Woolworths',
			amountCents: 34950,
			transactionDate: today,
			categoryId: UUID_A,
			isReimbursable: true,
			reimbursableCompanyId: null
		});
		expect(missingTarget.success).toBe(false);

		const future = v.safeParse(CreateExpenseSchema, {
			vendorName: 'Woolworths',
			amountCents: 34950,
			transactionDate: '2099-01-01',
			categoryId: UUID_A
		});
		expect(future.success).toBe(false);
	});

	it('requires non-empty notes when rejecting a reimbursement', () => {
		const rejectedWithoutNotes = v.safeParse(ReimbursementReviewSchema, {
			expenseId: UUID_A,
			decision: 'rejected',
			reimbursementNotes: '   '
		});
		expect(rejectedWithoutNotes.success).toBe(false);

		const rejectedWithNotes = v.safeParse(ReimbursementReviewSchema, {
			expenseId: UUID_A,
			decision: 'rejected',
			reimbursementNotes: 'Missing VAT slip'
		});
		expect(rejectedWithNotes.success).toBe(true);
	});

	it('validates DashboardFilterSchema & ExpenseFilterSchema date ordering', () => {
		expect(
			v.safeParse(DashboardFilterSchema, { from: '2026-12-10', to: '2026-12-01' }).success
		).toBe(false);
		expect(
			v.safeParse(DashboardFilterSchema, { from: '2026-12-01', to: '2026-12-10' }).success
		).toBe(true);

		const filterOk = v.safeParse(ExpenseFilterSchema, {
			company: 'all',
			dateFilter: 'custom',
			from: '2026-12-01',
			to: '2026-12-10',
			reimbursementStatus: 'pending',
			page: '2'
		});
		expect(filterOk.success).toBe(true);
		if (filterOk.success) {
			expect(filterOk.output.page).toBe(2);
		}
	});

	it('enforces 4-digit cardNumber, hex color on categories, and OcrAuditFilterSchema', () => {
		expect(
			v.safeParse(CreateCardSchema, {
				companyId: UUID_A,
				name: 'FNB Cheque',
				cardNumber: '0855'
			}).success
		).toBe(true);
		expect(
			v.safeParse(CreateCardSchema, {
				companyId: UUID_A,
				name: 'FNB Cheque',
				cardNumber: '4111111111110855'
			}).success
		).toBe(false);

		expect(
			v.safeParse(CreateCategorySchema, {
				companyId: UUID_A,
				name: 'Groceries',
				monthlyTargetCents: 500000,
				colorHex: '#10B981'
			}).success
		).toBe(true);
		expect(
			v.safeParse(CreateCategorySchema, {
				companyId: UUID_A,
				name: 'Groceries',
				monthlyTargetCents: 500000,
				colorHex: 'green'
			}).success
		).toBe(false);

		expect(
			v.safeParse(OcrAuditFilterSchema, { ocrStatus: 'partial_fail', ocrPage: '3' }).success
		).toBe(true);
	});

	it('rejects empty/boolean numeric coercions and accepts blank optional date query params', () => {
		expect(
			v.safeParse(CreateCategorySchema, {
				companyId: UUID_A,
				name: 'Groceries',
				monthlyTargetCents: '',
				colorHex: '#10B981'
			}).success
		).toBe(false);

		expect(
			v.safeParse(CreateExpenseSchema, {
				vendorName: 'Woolworths',
				amountCents: true,
				transactionDate: formatSastIsoDate(),
				categoryId: UUID_A
			}).success
		).toBe(false);

		expect(v.safeParse(DashboardFilterSchema, { from: '', to: '' }).success).toBe(true);
	});
});
