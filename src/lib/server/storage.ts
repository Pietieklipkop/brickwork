/**
 * Brickwork Cloudflare R2 Storage Management
 * Handles magic-byte verification, SAST-partitioned keys, SARS SHA-256 digests,
 * zero-memory streaming uploads, and chunked lifecycle deletion.
 */

import { formatSastIsoDate } from '$lib/domain/billing';

export type VerifiedImageMime = 'image/png' | 'image/jpeg' | 'image/webp';

export const MAX_ORIGINAL_RECEIPT_BYTES = 5 * 1024 * 1024; // 5 MB post-compression cap
export const MAX_OCR_RECEIPT_BYTES = 2 * 1024 * 1024; // 2 MB OCR cap

export interface UploadReceiptParams {
	r2Bucket: R2Bucket;
	companyId: string;
	expenseId: string;
	imageBytes: ArrayBuffer | Uint8Array;
	variant?: 'original' | 'ocr';
	now?: Date;
}

export interface UploadReceiptStreamParams {
	r2Bucket: R2Bucket;
	companyId: string;
	expenseId: string;
	file: File;
	variant?: 'original' | 'ocr';
	now?: Date;
}

export interface UploadReceiptResult {
	key: string;
	sha256: string;
	mimeType: VerifiedImageMime;
}

/**
 * Verifies leading image magic bytes (PNG, JPEG, WebP) so spoofed HTML/SVG/JS payloads are rejected.
 */
export function verifyImageMagicBytes(bytes: Uint8Array): VerifiedImageMime | null {
	if (bytes.length < 12) return null;

	// PNG: 89 50 4E 47
	if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
		return 'image/png';
	}

	// JPEG: FF D8 FF
	if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
		return 'image/jpeg';
	}

	// WebP: RIFF....WEBP
	if (
		bytes[0] === 0x52 &&
		bytes[1] === 0x49 &&
		bytes[2] === 0x46 &&
		bytes[3] === 0x46 &&
		bytes[8] === 0x57 &&
		bytes[9] === 0x45 &&
		bytes[10] === 0x42 &&
		bytes[11] === 0x50
	) {
		return 'image/webp';
	}

	return null;
}

/**
 * Builds the canonical SAST-partitioned private R2 key:
 * receipts/{companyId}/{sastYYYY}/{sastMM}/{expenseId}(-ocr)?.{ext}
 */
export function buildReceiptR2Key(
	companyId: string,
	expenseId: string,
	mimeType: VerifiedImageMime,
	variant: 'original' | 'ocr' = 'original',
	now: Date = new Date()
): string {
	const sastDate = formatSastIsoDate(now); // YYYY-MM-DD in Africa/Johannesburg
	const [year, month] = sastDate.split('-');
	const extension = mimeType === 'image/png' ? 'png' : mimeType === 'image/jpeg' ? 'jpg' : 'webp';
	const suffix = variant === 'ocr' ? '-ocr' : '';
	return `receipts/${companyId}/${year}/${month}/${expenseId}${suffix}.${extension}`;
}

function digestToHex(buffer: ArrayBuffer): string {
	return Array.from(new Uint8Array(buffer))
		.map((b) => b.toString(16).padStart(2, '0'))
		.join('');
}

function assertReceiptSize(byteLength: number, variant: 'original' | 'ocr'): void {
	const maxBytes = variant === 'ocr' ? MAX_OCR_RECEIPT_BYTES : MAX_ORIGINAL_RECEIPT_BYTES;
	if (byteLength <= 0 || byteLength > maxBytes) {
		throw new Error(
			`Receipt ${variant} image size (${byteLength} bytes) must be between 1 byte and ${maxBytes} bytes.`
		);
	}
}

/**
 * Uploads an already-buffered receipt (e.g. from unit tests or in-memory buffers)
 * with magic-byte verification, SAST key partitioning, and SHA-256 digest.
 */
export async function uploadReceiptToR2({
	r2Bucket,
	companyId,
	expenseId,
	imageBytes,
	variant = 'original',
	now = new Date()
}: UploadReceiptParams): Promise<UploadReceiptResult> {
	const bytes = imageBytes instanceof Uint8Array ? imageBytes : new Uint8Array(imageBytes);
	assertReceiptSize(bytes.byteLength, variant);

	const verifiedMime = verifyImageMagicBytes(bytes);
	if (!verifiedMime) {
		throw new Error('Invalid receipt image format. Only PNG, JPEG, and WebP are allowed.');
	}

	const key = buildReceiptR2Key(companyId, expenseId, verifiedMime, variant, now);
	const digestBuffer = await crypto.subtle.digest(
		'SHA-256',
		bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
	);
	const sha256 = digestToHex(digestBuffer);

	await r2Bucket.put(key, bytes, {
		httpMetadata: {
			contentType: verifiedMime,
			cacheControl: 'private, max-age=31536000, immutable'
		}
	});

	return { key, sha256, mimeType: verifiedMime };
}

/**
 * Zero-memory streaming upload for File payloads using FixedLengthStream + crypto.DigestStream('SHA-256').
 */
export async function uploadReceiptStreamToR2({
	r2Bucket,
	companyId,
	expenseId,
	file,
	variant = 'original',
	now = new Date()
}: UploadReceiptStreamParams): Promise<UploadReceiptResult> {
	assertReceiptSize(file.size, variant);

	const headerBytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
	const verifiedMime = verifyImageMagicBytes(headerBytes);
	if (!verifiedMime) {
		throw new Error('Invalid receipt image format. Only PNG, JPEG, and WebP are allowed.');
	}

	const key = buildReceiptR2Key(companyId, expenseId, verifiedMime, variant, now);
	const fixedStream = new FixedLengthStream(file.size);
	const DigestStreamCtor = (crypto as unknown as { DigestStream: typeof DigestStream })
		.DigestStream;
	const digestStream = new DigestStreamCtor('SHA-256');

	const putPromise = r2Bucket.put(key, fixedStream.readable, {
		httpMetadata: {
			contentType: verifiedMime,
			cacheControl: 'private, max-age=31536000, immutable'
		}
	});

	const reader = file.stream().getReader();
	const fixedWriter = fixedStream.writable.getWriter();
	const digestWriter = digestStream.getWriter();

	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			await Promise.all([fixedWriter.write(value), digestWriter.write(value)]);
		}
		await Promise.all([fixedWriter.close(), digestWriter.close()]);
	} catch (err) {
		await Promise.allSettled([
			reader.cancel(err),
			fixedWriter.abort(err),
			digestWriter.abort(err),
			putPromise,
			digestStream.digest
		]);
		throw err;
	} finally {
		reader.releaseLock();
	}

	const [, digestBuffer] = await Promise.all([putPromise, digestStream.digest]);

	return {
		key,
		sha256: digestToHex(digestBuffer),
		mimeType: verifiedMime
	};
}

/**
 * Deletes a single receipt image from Cloudflare R2.
 */
export async function deleteReceiptFromR2(
	r2Bucket: R2Bucket,
	receiptKey: string | null | undefined
): Promise<void> {
	if (!receiptKey) return;
	await r2Bucket.delete(receiptKey);
}

/**
 * Deletes a batch of receipt keys from Cloudflare R2 (chunked to <= 1,000 keys per call).
 */
export async function deleteReceiptsFromR2(
	r2Bucket: R2Bucket,
	receiptKeys: Array<string | null | undefined>
): Promise<void> {
	const cleanKeys = receiptKeys.filter((k): k is string => Boolean(k));
	for (let i = 0; i < cleanKeys.length; i += 1000) {
		await r2Bucket.delete(cleanKeys.slice(i, i + 1000));
	}
}

/**
 * Paginated R2 purge for all receipt objects under a company's prefix when deleting a Business entity.
 */
export async function deleteCompanyReceiptsFromR2(
	r2Bucket: R2Bucket,
	companyId: string
): Promise<number> {
	if (!companyId) return 0;

	let cursor: string | undefined;
	let deletedCount = 0;

	do {
		const listed = await r2Bucket.list({
			prefix: `receipts/${companyId}/`,
			cursor
		});

		if (listed.objects.length > 0) {
			const keys = listed.objects.map((obj) => obj.key);
			await deleteReceiptsFromR2(r2Bucket, keys);
			deletedCount += keys.length;
		}

		cursor = listed.truncated ? listed.cursor : undefined;
	} while (cursor);

	return deletedCount;
}
