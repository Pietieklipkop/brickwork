import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
	mockHasCompanyAccess,
	mockVerifyCategoryInCompany,
	mockVerifyAccountInCompany,
	mockVerifyReimbursableTarget,
	mockUploadReceiptStreamToR2,
	mockDeleteReceiptsFromR2,
	mockBatch,
	mockInsertValues,
	mockSelectQueue
} = vi.hoisted(() => ({
	mockHasCompanyAccess: vi.fn(),
	mockVerifyCategoryInCompany: vi.fn(),
	mockVerifyAccountInCompany: vi.fn(),
	mockVerifyReimbursableTarget: vi.fn(),
	mockUploadReceiptStreamToR2: vi.fn(),
	mockDeleteReceiptsFromR2: vi.fn(),
	mockBatch: vi.fn(),
	mockInsertValues: vi.fn(),
	mockSelectQueue: [] as unknown[][]
}));

function makeSelectChain() {
	const result = mockSelectQueue.shift() ?? [];
	const chain = {
		from: vi.fn(() => chain),
		where: vi.fn(() => chain),
		limit: vi.fn(() => Promise.resolve(result))
	};
	return chain;
}

vi.mock('$lib/server/db', () => ({
	getDb: vi.fn(() => ({
		select: vi.fn(() => makeSelectChain()),
		insert: vi.fn(() => ({
			values: mockInsertValues.mockImplementation((vals) => ({ vals }))
		})),
		batch: mockBatch
	}))
}));

vi.mock('$lib/server/authz', () => ({
	hasCompanyAccess: mockHasCompanyAccess,
	verifyCategoryInCompany: mockVerifyCategoryInCompany,
	verifyAccountInCompany: mockVerifyAccountInCompany,
	verifyReimbursableTarget: mockVerifyReimbursableTarget
}));

vi.mock('$lib/server/storage', async (importOriginal) => {
	const orig = await importOriginal<typeof import('$lib/server/storage')>();
	return {
		...orig,
		uploadReceiptStreamToR2: mockUploadReceiptStreamToR2,
		deleteReceiptsFromR2: mockDeleteReceiptsFromR2
	};
});

import { actions } from '../+page.server';

const COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const CATEGORY_ID = '22222222-2222-4222-8222-222222222222';
const REIMBURSE_CO_ID = '33333333-3333-4333-8333-333333333333';
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);

function makeActionEvent(
	fields: Record<string, string | File>,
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
		platform: {
			env: {
				...(hasDb ? { DB: {} } : {}),
				...(hasR2 ? { RECEIPTS_BUCKET: {} } : {})
			}
		},
		cookies: {
			get: vi.fn(() => cookieCompanyId)
		},
		request: new Request('https://brickwork.dialogdev.net/capture', {
			method: 'POST',
			body: formData
		})
	} as unknown as Parameters<typeof actions.default>[0];
}

const VALID_FIELDS = {
	vendorName: 'Checkers',
	amountCents: '12500',
	transactionDate: '2026-12-12',
	categoryId: CATEGORY_ID
};

describe('(app)/capture/+page.server.ts (TEST-US-011, TEST-US-012)', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockSelectQueue.length = 0;
		mockHasCompanyAccess.mockResolvedValue(true);
		mockVerifyCategoryInCompany.mockResolvedValue(true);
		mockVerifyAccountInCompany.mockResolvedValue(true);
		mockVerifyReimbursableTarget.mockResolvedValue(true);
		mockUploadReceiptStreamToR2.mockResolvedValue({
			key: 'receipts/c1/e1/original.png',
			sha256: 'abc123'
		});
		mockDeleteReceiptsFromR2.mockResolvedValue(undefined);
		mockBatch.mockResolvedValue([]);
	});

	it('redirects unauthenticated users to /login and non-2FA users to /2fa/setup', async () => {
		await expect(
			actions.default(makeActionEvent(VALID_FIELDS, { user: null }))
		).rejects.toMatchObject({ status: 303, location: '/login' });

		await expect(
			actions.default(
				makeActionEvent(VALID_FIELDS, { user: { id: 'u1', twoFactorEnabled: false } })
			)
		).rejects.toMatchObject({ status: 303, location: '/2fa/setup' });
	});

	it('returns 503 when DB is missing and 400 on Valibot validation errors', async () => {
		const noDb = await actions.default(makeActionEvent(VALID_FIELDS, { hasDb: false }));
		expect(noDb).toMatchObject({ status: 503 });

		const zeroAmount = await actions.default(
			makeActionEvent({ ...VALID_FIELDS, amountCents: '0' })
		);
		expect(zeroAmount).toMatchObject({ status: 400 });

		const futureDate = await actions.default(
			makeActionEvent({ ...VALID_FIELDS, transactionDate: '2099-01-01' })
		);
		expect(futureDate).toMatchObject({ status: 400 });

		const missingReimburseTarget = await actions.default(
			makeActionEvent({ ...VALID_FIELDS, isReimbursable: 'true' })
		);
		expect(missingReimburseTarget).toMatchObject({ status: 400 });
	});

	it('returns 400 on malformed formData and >5MB / >2MB file limits', async () => {
		const badFormEvent = {
			locals: { user: { id: 'u1', twoFactorEnabled: true } },
			platform: { env: { DB: {}, RECEIPTS_BUCKET: {} } },
			cookies: { get: vi.fn(() => COMPANY_ID) },
			request: new Request('https://brickwork.dialogdev.net/capture', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: '{}'
			})
		} as unknown as Parameters<typeof actions.default>[0];
		expect(await actions.default(badFormEvent)).toMatchObject({ status: 400 });

		const tooBigOrig = await actions.default(
			makeActionEvent({
				...VALID_FIELDS,
				image: new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'orig.png', {
					type: 'image/png'
				})
			})
		);
		expect(tooBigOrig).toMatchObject({ status: 400 });

		const tooBigOcr = await actions.default(
			makeActionEvent({
				...VALID_FIELDS,
				ocrImage: new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'ocr.png', {
					type: 'image/png'
				})
			})
		);
		expect(tooBigOcr).toMatchObject({ status: 400 });
	});

	it('returns 403 when category or reimbursable target is unauthorized', async () => {
		mockVerifyCategoryInCompany.mockResolvedValueOnce(false);
		const res = await actions.default(makeActionEvent(VALID_FIELDS));
		expect(res).toMatchObject({ status: 403 });

		mockVerifyReimbursableTarget.mockResolvedValueOnce(false);
		const badTarget = await actions.default(
			makeActionEvent({
				...VALID_FIELDS,
				isReimbursable: 'true',
				reimbursableCompanyId: REIMBURSE_CO_ID
			})
		);
		expect(badTarget).toMatchObject({ status: 403 });
	});

	it('returns 503 when receipt image is attached but RECEIPTS_BUCKET is missing', async () => {
		const res = await actions.default(
			makeActionEvent(
				{
					...VALID_FIELDS,
					image: new File([PNG_BYTES], 'receipt.png', { type: 'image/png' })
				},
				{ hasR2: false }
			)
		);
		expect(res).toMatchObject({ status: 503 });
	});

	it('persists expense, reimbursementStatus, and audit_log atomically via db.batch', async () => {
		await expect(
			actions.default(
				makeActionEvent({
					...VALID_FIELDS,
					isReimbursable: 'true',
					reimbursableCompanyId: REIMBURSE_CO_ID,
					image: new File([PNG_BYTES], 'receipt.png', { type: 'image/png' })
				})
			)
		).rejects.toMatchObject({ status: 303, location: '/dashboard' });

		expect(mockUploadReceiptStreamToR2).toHaveBeenCalledTimes(1);
		expect(mockBatch).toHaveBeenCalledTimes(1);
		const batchArg = mockBatch.mock.calls[0][0] as Array<{ vals: Record<string, unknown> }>;
		expect(batchArg).toHaveLength(2);
		expect(batchArg[0].vals).toMatchObject({
			vendorName: 'Checkers',
			amountCents: 12500,
			isReimbursable: true,
			reimbursableCompanyId: REIMBURSE_CO_ID,
			reimbursementStatus: 'pending',
			receiptImageKey: 'receipts/c1/e1/original.png',
			receiptSha256: 'abc123'
		});
		expect(batchArg[1].vals).toMatchObject({
			action: 'EXPENSE_CREATED',
			targetType: 'expense',
			actorUserId: 'u1'
		});
	});

	it('logs OCR accuracy when rawAiExtraction is valid JSON and ignores invalid rawAiExtraction', async () => {
		await expect(
			actions.default(
				makeActionEvent({
					...VALID_FIELDS,
					rawAiExtraction: JSON.stringify({
						vendorName: 'Checkers',
						amountCents: 12500,
						transactionDate: '2026-12-12',
						suggestedCategoryId: CATEGORY_ID
					})
				})
			)
		).rejects.toMatchObject({ status: 303, location: '/dashboard' });

		expect(mockBatch.mock.calls[0][0]).toHaveLength(3);

		mockBatch.mockClear();
		await expect(
			actions.default(
				makeActionEvent({
					...VALID_FIELDS,
					rawAiExtraction: '{not-valid-json'
				})
			)
		).rejects.toMatchObject({ status: 303, location: '/dashboard' });

		expect(mockBatch.mock.calls[0][0]).toHaveLength(2);
	});

	it('runs compensating R2 delete if ocrImage upload or db.batch fails after image upload', async () => {
		mockUploadReceiptStreamToR2
			.mockResolvedValueOnce({ key: 'receipts/c1/e1/original.png', sha256: 'abc123' })
			.mockRejectedValueOnce(new Error('Invalid receipt image format'));

		const ocrFailRes = await actions.default(
			makeActionEvent({
				...VALID_FIELDS,
				image: new File([PNG_BYTES], 'receipt.png', { type: 'image/png' }),
				ocrImage: new File([PNG_BYTES], 'ocr.png', { type: 'image/png' })
			})
		);
		expect(ocrFailRes).toMatchObject({ status: 400 });
		expect(mockDeleteReceiptsFromR2).toHaveBeenCalledWith(expect.anything(), [
			'receipts/c1/e1/original.png'
		]);

		mockDeleteReceiptsFromR2.mockClear();
		mockUploadReceiptStreamToR2.mockResolvedValueOnce({
			key: 'receipts/c1/e1/original.png',
			sha256: 'abc123'
		});
		mockBatch.mockRejectedValueOnce(new Error('D1 write error'));

		const res = await actions.default(
			makeActionEvent({
				...VALID_FIELDS,
				image: new File([PNG_BYTES], 'receipt.png', { type: 'image/png' })
			})
		);

		expect(res).toMatchObject({ status: 500 });
		expect(mockDeleteReceiptsFromR2).toHaveBeenCalledWith(expect.anything(), [
			'receipts/c1/e1/original.png'
		]);
	});
});
