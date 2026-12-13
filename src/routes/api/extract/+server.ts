import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { eq } from 'drizzle-orm';
import { getDb, category, paymentAccount } from '$lib/server/db';
import { hasCompanyAccess } from '$lib/server/authz';
import { enforceOcrRateLimit } from '$lib/server/rate-limit';
import { verifyImageMagicBytes } from '$lib/server/storage';
import { ExtractReceiptSchema } from '$lib/validation/schemas';
import { sanitizeExtractedReceipt, buildExtractionPrompt } from '$lib/domain/extraction';
import { formatSastIsoDate } from '$lib/domain/billing';

const AI_VISION_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct' as const;
const AI_EXTRACTION_TIMEOUT_MS = 15000;
const BASE64_CHUNK_SIZE = 0x8000;

function uint8ArrayToBase64DataUri(bytes: Uint8Array, mimeType: string): string {
	let binary = '';
	for (let i = 0; i < bytes.length; i += BASE64_CHUNK_SIZE) {
		const chunk = bytes.subarray(i, i + BASE64_CHUNK_SIZE);
		binary += String.fromCharCode(...chunk);
	}
	return `data:${mimeType};base64,${btoa(binary)}`;
}

function buildFallbackPayload(defaultCategoryId: string) {
	return {
		success: false,
		fallback: true,
		data: {
			vendorName: '',
			amountCents: 0,
			transactionDate: formatSastIsoDate(new Date()),
			suggestedCategoryId: defaultCategoryId,
			confidence: 0
		}
	};
}

export const POST: RequestHandler = async ({ request, locals, platform }) => {
	if (!locals.user) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}
	if (locals.user.twoFactorEnabled !== true) {
		return json(
			{
				error: 'Two-factor authentication setup is required.',
				code: 'TWO_FACTOR_SETUP_REQUIRED'
			},
			{ status: 403 }
		);
	}

	const rateLimit = await enforceOcrRateLimit(platform?.env, locals.user.id);
	if (!rateLimit.allowed) {
		return json(
			{ error: 'Too many extraction requests. Please wait a minute and try again.' },
			{ status: 429, headers: { 'Retry-After': '60' } }
		);
	}

	if (!platform?.env?.DB) {
		return json({ error: 'Database service unavailable.' }, { status: 503 });
	}

	let formData: FormData;
	try {
		formData = await request.formData();
	} catch {
		return json({ error: 'Invalid multipart form data.' }, { status: 400 });
	}

	try {
		const rawCompanyId = formData.get('companyId');
		const rawImage = formData.get('image');
		const companyIdInput =
			typeof rawCompanyId === 'string' && rawCompanyId.trim().length > 0
				? rawCompanyId.trim()
				: (locals.user.defaultCompanyId ?? '');

		const parsed = v.safeParse(ExtractReceiptSchema, {
			companyId: companyIdInput,
			image: rawImage
		});

		if (!parsed.success) {
			return json(
				{ error: parsed.issues[0]?.message ?? 'Invalid receipt extraction request.' },
				{ status: 400 }
			);
		}

		const { companyId, image: imageFile } = parsed.output;
		const db = getDb(platform.env.DB);
		const authorized = await hasCompanyAccess(db, locals.user.id, companyId);
		if (!authorized) {
			return json({ error: 'Forbidden: You do not have access to this company.' }, { status: 403 });
		}

		const [cats, accounts] = await Promise.all([
			db.query.category.findMany({
				where: eq(category.companyId, companyId)
			}),
			db.select().from(paymentAccount).where(eq(paymentAccount.companyId, companyId))
		]);

		const availableCategories = cats.map((c) => ({ id: c.id, name: c.name }));
		const availableAccounts = accounts.map((a) => ({
			id: a.id,
			name: a.name,
			cardNumber: a.cardNumber,
			isDefault: Boolean(a.isDefault)
		}));

		const imageBuffer = await imageFile.arrayBuffer();
		const imageBytes = new Uint8Array(imageBuffer);
		const verifiedMime = verifyImageMagicBytes(imageBytes);
		if (!verifiedMime) {
			return json(
				{ error: 'Invalid receipt image format. Only PNG, JPEG, and WebP are allowed.' },
				{ status: 400 }
			);
		}

		const dynamicPrompt = buildExtractionPrompt(availableCategories.map((c) => c.name));
		const dataUri = uint8ArrayToBase64DataUri(imageBytes, verifiedMime);

		let rawOutput: unknown = null;

		if (platform.env.AI && typeof platform.env.AI.run === 'function') {
			let timeoutId: ReturnType<typeof setTimeout> | undefined;
			const startedAt = Date.now();
			try {
				const aiPromise = platform.env.AI.run(AI_VISION_MODEL, {
					messages: [
						{
							role: 'user',
							content: [
								{ type: 'text', text: dynamicPrompt },
								{ type: 'image_url', image_url: { url: dataUri } }
							]
						}
					],
					response_format: { type: 'json_object' },
					max_tokens: 512,
					temperature: 0.1
				});
				// Absorb late rejections if timeoutPromise wins the race
				aiPromise.catch(() => {});

				const timeoutPromise = new Promise<never>((_, reject) => {
					timeoutId = setTimeout(
						() => reject(new Error('AI extraction timed out')),
						AI_EXTRACTION_TIMEOUT_MS
					);
				});

				const response = (await Promise.race([aiPromise, timeoutPromise])) as {
					response?: unknown;
					choices?: Array<{ message?: { content?: unknown } }>;
					vendor_name?: unknown;
					vendor?: unknown;
					amount?: unknown;
					total?: unknown;
				} | null;

				const candidate = response?.response ?? response?.choices?.[0]?.message?.content ?? null;
				if (candidate !== null && candidate !== undefined && candidate !== '') {
					rawOutput = candidate;
				} else if (
					response &&
					typeof response === 'object' &&
					('vendor_name' in response ||
						'vendor' in response ||
						'amount' in response ||
						'total' in response)
				) {
					rawOutput = response;
				}
			} catch (aiErr) {
				const errMsg = aiErr instanceof Error ? aiErr.message : String(aiErr);
				console.warn('Cloudflare Workers AI extraction error, falling back to manual entry:', {
					model: AI_VISION_MODEL,
					durationMs: Date.now() - startedAt,
					error: errMsg
				});
			} finally {
				if (timeoutId !== undefined) {
					clearTimeout(timeoutId);
				}
			}
		}

		if (!rawOutput) {
			return json(buildFallbackPayload(availableCategories[0]?.id ?? ''));
		}

		const sanitized = sanitizeExtractedReceipt(rawOutput, availableCategories, availableAccounts);

		return json({
			success: true,
			data: sanitized
		});
	} catch (err) {
		console.error('Receipt extraction failed:', err);
		return json({ error: 'Failed to process receipt image.' }, { status: 500 });
	}
};
