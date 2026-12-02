import { describe, expect, it, vi } from 'vitest';
import {
	buildReceiptR2Key,
	deleteCompanyReceiptsFromR2,
	deleteReceiptsFromR2,
	MAX_OCR_RECEIPT_BYTES,
	uploadReceiptToR2,
	verifyImageMagicBytes
} from '../storage';

const PNG_HEADER = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1]);
const JPEG_HEADER = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const WEBP_HEADER = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);

describe('R2 Storage Hardening (TEST-US-012, TEST-US-014)', () => {
	it('verifies PNG, JPEG, and WebP magic bytes and rejects SVG/HTML/truncated payloads', () => {
		expect(verifyImageMagicBytes(PNG_HEADER)).toBe('image/png');
		expect(verifyImageMagicBytes(JPEG_HEADER)).toBe('image/jpeg');
		expect(verifyImageMagicBytes(WEBP_HEADER)).toBe('image/webp');

		const svgBytes = new TextEncoder().encode('<svg onload=alert(1)></svg>');
		expect(verifyImageMagicBytes(svgBytes)).toBeNull();
		expect(verifyImageMagicBytes(new Uint8Array([0x89, 0x50]))).toBeNull();
	});

	it('partitions R2 keys in SAST (UTC+2) across month-end boundaries', () => {
		// 2026-01-31T22:30:00Z is 2026-02-01 00:30:00 in SAST (UTC+2)
		const utcMonthEnd = new Date('2026-01-31T22:30:00.000Z');
		const key = buildReceiptR2Key('comp-1', 'exp-1', 'image/webp', 'original', utcMonthEnd);
		expect(key).toBe('receipts/comp-1/2026/02/exp-1.webp');

		const ocrKey = buildReceiptR2Key('comp-1', 'exp-1', 'image/jpeg', 'ocr', utcMonthEnd);
		expect(ocrKey).toBe('receipts/comp-1/2026/02/exp-1-ocr.jpg');
	});

	it('uploads valid image with SHA-256 digest and rejects invalid magic bytes or oversized OCR files', async () => {
		const put = vi.fn().mockResolvedValue(undefined);
		const mockBucket = { put } as unknown as R2Bucket;

		const result = await uploadReceiptToR2({
			r2Bucket: mockBucket,
			companyId: 'comp-1',
			expenseId: 'exp-1',
			imageBytes: JPEG_HEADER,
			variant: 'ocr',
			now: new Date('2026-03-15T10:00:00.000Z')
		});

		expect(result.key).toBe('receipts/comp-1/2026/03/exp-1-ocr.jpg');
		expect(result.mimeType).toBe('image/jpeg');
		expect(result.sha256).toMatch(/^[0-9a-f]{64}$/);
		expect(put).toHaveBeenCalledTimes(1);

		const htmlBytes = new TextEncoder().encode('<html><body>not an image</body></html>');
		await expect(
			uploadReceiptToR2({
				r2Bucket: mockBucket,
				companyId: 'comp-1',
				expenseId: 'exp-2',
				imageBytes: htmlBytes
			})
		).rejects.toThrow(/Invalid receipt image format/);

		const oversizedOcr = new Uint8Array(MAX_OCR_RECEIPT_BYTES + 1);
		oversizedOcr.set(JPEG_HEADER, 0);
		await expect(
			uploadReceiptToR2({
				r2Bucket: mockBucket,
				companyId: 'comp-1',
				expenseId: 'exp-3',
				imageBytes: oversizedOcr,
				variant: 'ocr'
			})
		).rejects.toThrow(/size/);
	});

	it('chunks batch deletes to <= 1,000 keys and paginates company R2 purge', async () => {
		const del = vi.fn().mockResolvedValue(undefined);
		const list = vi
			.fn()
			.mockResolvedValueOnce({
				objects: Array.from({ length: 1005 }, (_, i) => ({
					key: `receipts/c1/2026/01/e${i}.webp`
				})),
				truncated: true,
				cursor: 'cursor-1'
			})
			.mockResolvedValueOnce({
				objects: [{ key: 'receipts/c1/2026/01/last.webp' }],
				truncated: false
			});

		const mockBucket = { list, delete: del } as unknown as R2Bucket;

		const totalDeleted = await deleteCompanyReceiptsFromR2(mockBucket, 'c1');
		expect(totalDeleted).toBe(1006);
		expect(list).toHaveBeenCalledTimes(2);
		expect(del).toHaveBeenCalledTimes(3); // 1000 + 5 + 1
		expect(del.mock.calls[0][0]).toHaveLength(1000);
		expect(del.mock.calls[1][0]).toHaveLength(5);
		expect(del.mock.calls[2][0]).toHaveLength(1);

		await deleteReceiptsFromR2(mockBucket, [null, undefined, '']);
		expect(del).toHaveBeenCalledTimes(3);
	});
});
