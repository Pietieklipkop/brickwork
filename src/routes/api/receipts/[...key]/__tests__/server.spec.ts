import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockHasCompanyAccess, mockIsCompanyOwner, mockExpenseFindFirst, mockR2Get } = vi.hoisted(
	() => ({
		mockHasCompanyAccess: vi.fn(),
		mockIsCompanyOwner: vi.fn(),
		mockExpenseFindFirst: vi.fn(),
		mockR2Get: vi.fn()
	})
);

vi.mock('$lib/server/db', () => ({
	expense: { receiptImageKey: 'receipt_image_key', ocrImageKey: 'ocr_image_key' },
	getDb: vi.fn(() => ({
		query: {
			expense: {
				findFirst: mockExpenseFindFirst
			}
		}
	}))
}));

vi.mock('$lib/server/authz', () => ({
	hasCompanyAccess: mockHasCompanyAccess,
	isCompanyOwner: mockIsCompanyOwner
}));

import { GET } from '../+server';

const COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const EXPENSE_ID = '22222222-2222-4222-8222-222222222222';
const REIMBURSE_CO_ID = '33333333-3333-4333-8333-333333333333';
const VALID_KEY = `receipts/${COMPANY_ID}/2026/12/${EXPENSE_ID}.png`;

function makeEvent(options: {
	user?: { id: string; twoFactorEnabled?: boolean } | null;
	key?: string;
	hasDb?: boolean;
	hasR2?: boolean;
	ifNoneMatch?: string;
}) {
	const {
		user = { id: 'u1', twoFactorEnabled: true },
		key = VALID_KEY,
		hasDb = true,
		hasR2 = true,
		ifNoneMatch
	} = options;

	return {
		params: { key },
		locals: { user },
		platform: {
			env: {
				...(hasDb ? { DB: {} } : {}),
				...(hasR2 ? { RECEIPTS_BUCKET: { get: mockR2Get } } : {})
			}
		},
		request: new Request(`https://brickwork.dialogdev.net/api/receipts/${key}`, {
			headers: ifNoneMatch ? { 'If-None-Match': ifNoneMatch } : undefined
		})
	} as unknown as Parameters<typeof GET>[0];
}

describe('GET /api/receipts/[...key] (TEST-US-014, TEST-US-026)', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockHasCompanyAccess.mockResolvedValue(true);
		mockIsCompanyOwner.mockResolvedValue(false);
		mockExpenseFindFirst.mockResolvedValue(null);
		const cancelSpy = vi.fn().mockResolvedValue(undefined);
		mockR2Get.mockResolvedValue({
			httpEtag: '"etag-1"',
			body: { cancel: cancelSpy },
			writeHttpMetadata: (headers: Headers) => headers.set('content-type', 'image/png')
		});
	});

	it('throws 401 unauthenticated, 403 without 2FA, 400 on invalid key, and 503 when R2/DB missing', async () => {
		await expect(GET(makeEvent({ user: null }))).rejects.toMatchObject({ status: 401 });
		await expect(
			GET(makeEvent({ user: { id: 'u1', twoFactorEnabled: false } }))
		).rejects.toMatchObject({ status: 403 });
		await expect(GET(makeEvent({ key: '../secret.png' }))).rejects.toMatchObject({ status: 400 });
		await expect(GET(makeEvent({ hasR2: false }))).rejects.toMatchObject({ status: 503 });
		await expect(GET(makeEvent({ hasDb: false }))).rejects.toMatchObject({ status: 503 });
	});

	it('throws 403 when user has no company access, is not creator, and is not reimbursement reviewer', async () => {
		mockHasCompanyAccess.mockResolvedValueOnce(false);
		mockExpenseFindFirst.mockResolvedValueOnce(null);
		await expect(GET(makeEvent({}))).rejects.toMatchObject({ status: 403 });
	});

	it('allows reimbursement target company owner to inspect claimant receipt', async () => {
		mockHasCompanyAccess.mockResolvedValueOnce(false);
		mockExpenseFindFirst.mockResolvedValueOnce({
			userId: 'other-user',
			isReimbursable: true,
			reimbursableCompanyId: REIMBURSE_CO_ID
		});
		mockIsCompanyOwner.mockResolvedValueOnce(true);

		const res = await GET(makeEvent({}));
		expect(res.status).toBe(200);
		expect(mockIsCompanyOwner).toHaveBeenCalledWith(expect.anything(), 'u1', REIMBURSE_CO_ID);
		expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
		expect(res.headers.get('Content-Disposition')).toBe('inline');
	});

	it('allows expense creator to access -ocr variant even if company access is false', async () => {
		mockHasCompanyAccess.mockResolvedValueOnce(false);
		mockExpenseFindFirst.mockResolvedValueOnce({
			userId: 'u1',
			isReimbursable: false,
			reimbursableCompanyId: null
		});
		const ocrKey = `receipts/${COMPANY_ID}/2026/12/${EXPENSE_ID}-ocr.webp`;
		const res = await GET(makeEvent({ key: ocrKey }));
		expect(res.status).toBe(200);
	});

	it('returns 304 when If-None-Match matches ETag and 404 when R2 object missing', async () => {
		const res304 = await GET(makeEvent({ ifNoneMatch: '"etag-1"' }));
		expect(res304.status).toBe(304);

		mockR2Get.mockResolvedValueOnce(null);
		await expect(GET(makeEvent({}))).rejects.toMatchObject({ status: 404 });
	});
});
