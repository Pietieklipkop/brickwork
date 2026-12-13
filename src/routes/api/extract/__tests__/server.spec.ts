import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
	mockHasCompanyAccess,
	mockEnforceOcrRateLimit,
	mockAiRun,
	mockCategoryFindMany,
	mockAccountWhere
} = vi.hoisted(() => ({
	mockHasCompanyAccess: vi.fn(),
	mockEnforceOcrRateLimit: vi.fn(),
	mockAiRun: vi.fn(),
	mockCategoryFindMany: vi.fn(),
	mockAccountWhere: vi.fn()
}));

vi.mock('$lib/server/db', () => ({
	category: { companyId: 'company_id' },
	paymentAccount: { companyId: 'company_id' },
	getDb: vi.fn(() => ({
		query: {
			category: {
				findMany: mockCategoryFindMany
			}
		},
		select: vi.fn(() => ({
			from: vi.fn(() => ({
				where: mockAccountWhere
			}))
		}))
	}))
}));

vi.mock('$lib/server/authz', () => ({
	hasCompanyAccess: mockHasCompanyAccess
}));

vi.mock('$lib/server/rate-limit', () => ({
	enforceOcrRateLimit: mockEnforceOcrRateLimit
}));

import { POST } from '../+server';

const VALID_COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const VALID_CAT_ID = '22222222-2222-4222-8222-222222222222';
const PNG_BYTES = new Uint8Array([
	0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52
]);

function makeExtractEvent(options: {
	user?: { id: string; twoFactorEnabled?: boolean; defaultCompanyId?: string } | null;
	hasDb?: boolean;
	hasAi?: boolean;
	companyId?: string;
	file?: File | null;
}) {
	const {
		user = { id: 'u1', twoFactorEnabled: true, defaultCompanyId: VALID_COMPANY_ID },
		hasDb = true,
		hasAi = true,
		companyId = VALID_COMPANY_ID,
		file = new File([PNG_BYTES], 'receipt.png', { type: 'image/png' })
	} = options;

	const formData = new FormData();
	if (companyId !== undefined) formData.append('companyId', companyId);
	if (file) formData.append('image', file);

	return {
		locals: { user },
		platform: {
			env: {
				...(hasDb ? { DB: {} } : {}),
				...(hasAi ? { AI: { run: mockAiRun } } : {})
			}
		},
		request: new Request('https://brickwork.dialogdev.net/api/extract', {
			method: 'POST',
			body: formData
		})
	} as unknown as Parameters<typeof POST>[0];
}

describe('POST /api/extract (TEST-US-010, TEST-US-027)', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockEnforceOcrRateLimit.mockResolvedValue({ allowed: true });
		mockHasCompanyAccess.mockResolvedValue(true);
		mockCategoryFindMany.mockResolvedValue([{ id: VALID_CAT_ID, name: 'Groceries' }]);
		mockAccountWhere.mockResolvedValue([]);
	});

	it('returns 401 when unauthenticated and 403 when 2FA is not enrolled', async () => {
		const unauth = await POST(makeExtractEvent({ user: null }));
		expect(unauth.status).toBe(401);

		const no2fa = await POST(makeExtractEvent({ user: { id: 'u1', twoFactorEnabled: false } }));
		expect(no2fa.status).toBe(403);
	});

	it('returns 429 when OCR rate limit is exceeded and 503 when DB is missing', async () => {
		mockEnforceOcrRateLimit.mockResolvedValueOnce({ allowed: false });
		const limited = await POST(makeExtractEvent({}));
		expect(limited.status).toBe(429);
		expect(limited.headers.get('Retry-After')).toBe('60');

		const noDb = await POST(makeExtractEvent({ hasDb: false }));
		expect(noDb.status).toBe(503);
	});

	it('returns 400 for invalid MIME, oversized file (>2MB), or invalid magic bytes', async () => {
		const badMime = await POST(
			makeExtractEvent({
				file: new File([PNG_BYTES], 'receipt.gif', { type: 'image/gif' })
			})
		);
		expect(badMime.status).toBe(400);

		const oversized = await POST(
			makeExtractEvent({
				file: new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'big.png', {
					type: 'image/png'
				})
			})
		);
		expect(oversized.status).toBe(400);

		const badMagic = await POST(
			makeExtractEvent({
				file: new File(
					[
						new Uint8Array([
							0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00
						])
					],
					'fake.png',
					{
						type: 'image/png'
					}
				)
			})
		);
		expect(badMagic.status).toBe(400);
	});

	it('returns 403 when user lacks access to companyId', async () => {
		mockHasCompanyAccess.mockResolvedValueOnce(false);
		const res = await POST(makeExtractEvent({}));
		expect(res.status).toBe(403);
	});

	it('passes base64 data URI to Workers AI and returns sanitized extraction', async () => {
		mockAiRun.mockResolvedValueOnce({
			response: JSON.stringify({
				vendor_name: 'Woolworths',
				amount: 145.5,
				transaction_date: '2026-12-12',
				suggested_category: 'Groceries'
			})
		});

		const res = await POST(makeExtractEvent({}));
		expect(res.status).toBe(200);
		const body = (await res.json()) as {
			success: boolean;
			data: { vendorName: string; amountCents: number; suggestedCategoryId: string };
		};
		expect(body.success).toBe(true);
		expect(body.data.vendorName).toBe('Woolworths');
		expect(body.data.amountCents).toBe(14550);
		expect(body.data.suggestedCategoryId).toBe(VALID_CAT_ID);

		expect(mockAiRun).toHaveBeenCalledWith(
			'@cf/meta/llama-4-scout-17b-16e-instruct',
			expect.objectContaining({
				response_format: { type: 'json_object' },
				messages: [
					expect.objectContaining({
						role: 'user',
						content: expect.arrayContaining([
							expect.objectContaining({ type: 'text', text: expect.any(String) }),
							expect.objectContaining({
								type: 'image_url',
								image_url: {
									url: expect.stringMatching(/^data:image\/png;base64,/)
								}
							})
						])
					})
				]
			})
		);
	});

	it('handles parsed JSON object responses, OpenAI-style choices, and empty object fallback', async () => {
		mockAiRun.mockResolvedValueOnce({
			response: {
				vendor_name: 'Engen Rabie Street',
				amount: 641.35,
				transaction_date: '2026-12-10 19:36',
				card_digits: '9566'
			}
		});
		const objRes = await POST(makeExtractEvent({}));
		expect(objRes.status).toBe(200);
		const objBody = (await objRes.json()) as {
			success: boolean;
			data: { vendorName: string; amountCents: number; transactionDate: string };
		};
		expect(objBody.success).toBe(true);
		expect(objBody.data.vendorName).toBe('Engen Rabie Street');
		expect(objBody.data.amountCents).toBe(64135);
		expect(objBody.data.transactionDate).toBe('2026-12-10');

		mockAiRun.mockResolvedValueOnce({
			choices: [
				{
					message: {
						content: JSON.stringify({
							vendor_name: 'Checkers',
							amount: 99.5,
							transaction_date: '2026-12-11'
						})
					}
				}
			]
		});
		const choicesRes = await POST(makeExtractEvent({}));
		expect(choicesRes.status).toBe(200);
		const choicesBody = (await choicesRes.json()) as {
			success: boolean;
			data: { vendorName: string; amountCents: number };
		};
		expect(choicesBody.success).toBe(true);
		expect(choicesBody.data.vendorName).toBe('Checkers');
		expect(choicesBody.data.amountCents).toBe(9950);

		mockAiRun.mockResolvedValueOnce({});
		const emptyRes = await POST(makeExtractEvent({}));
		expect(emptyRes.status).toBe(200);
		const emptyBody = (await emptyRes.json()) as { success: boolean; fallback: boolean };
		expect(emptyBody.success).toBe(false);
		expect(emptyBody.fallback).toBe(true);
	});

	it('returns 400 on malformed multipart formData and falls back to defaultCompanyId', async () => {
		const badReqEvent = {
			locals: { user: { id: 'u1', twoFactorEnabled: true, defaultCompanyId: VALID_COMPANY_ID } },
			platform: { env: { DB: {}, AI: { run: mockAiRun } } },
			request: new Request('https://brickwork.dialogdev.net/api/extract', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: '{}'
			})
		} as unknown as Parameters<typeof POST>[0];

		const badRes = await POST(badReqEvent);
		expect(badRes.status).toBe(400);

		mockAiRun.mockResolvedValueOnce({
			response: JSON.stringify({
				vendor_name: 'Spar',
				amount: 50,
				transaction_date: '2026-12-12',
				suggested_category: 'Groceries'
			})
		});
		const noCompanyIdForm = new FormData();
		noCompanyIdForm.append('image', new File([PNG_BYTES], 'receipt.png', { type: 'image/png' }));
		const fallbackRes = await POST({
			locals: { user: { id: 'u1', twoFactorEnabled: true, defaultCompanyId: VALID_COMPANY_ID } },
			platform: { env: { DB: {}, AI: { run: mockAiRun } } },
			request: new Request('https://brickwork.dialogdev.net/api/extract', {
				method: 'POST',
				body: noCompanyIdForm
			})
		} as unknown as Parameters<typeof POST>[0]);
		expect(fallbackRes.status).toBe(200);
		expect(mockHasCompanyAccess).toHaveBeenCalledWith(expect.anything(), 'u1', VALID_COMPANY_ID);
	});

	it('returns manual-entry fallback when AI fails, binding is missing, or AI times out', async () => {
		mockAiRun.mockRejectedValueOnce(new Error('Workers AI unavailable'));
		const res = await POST(makeExtractEvent({}));
		expect(res.status).toBe(200);
		const body = (await res.json()) as {
			success: boolean;
			fallback: boolean;
			data: { vendorName: string; amountCents: number; confidence: number };
		};
		expect(body.success).toBe(false);
		expect(body.fallback).toBe(true);
		expect(body.data.vendorName).toBe('');
		expect(body.data.amountCents).toBe(0);
		expect(body.data.confidence).toBe(0);

		const noAiRes = await POST(makeExtractEvent({ hasAi: false }));
		expect(noAiRes.status).toBe(200);
		const noAiBody = (await noAiRes.json()) as { fallback: boolean };
		expect(noAiBody.fallback).toBe(true);

		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		try {
			let aiStarted!: () => void;
			const aiStartedPromise = new Promise<void>((resolve) => {
				aiStarted = resolve;
			});
			mockAiRun.mockImplementationOnce(() => {
				aiStarted();
				return new Promise((_, reject) => {
					setTimeout(() => reject(new Error('Late AI failure')), 20000);
				});
			});
			const timeoutPromise = POST(makeExtractEvent({}));
			await aiStartedPromise;
			await vi.advanceTimersByTimeAsync(15100);
			const timeoutRes = await timeoutPromise;
			expect(timeoutRes.status).toBe(200);
			const timeoutBody = (await timeoutRes.json()) as { fallback: boolean };
			expect(timeoutBody.fallback).toBe(true);
			await vi.advanceTimersByTimeAsync(6000);
		} finally {
			vi.useRealTimers();
		}
	});
});
