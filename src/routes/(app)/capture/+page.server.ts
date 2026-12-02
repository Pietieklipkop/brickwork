import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '$lib/server/db';
import {
	expense as expenseTable,
	user as userTable,
	company as companyTable,
	ocrAccuracyLog as ocrAccuracyLogTable
} from '$lib/server/db/schema';
import {
	MAX_OCR_RECEIPT_BYTES,
	MAX_ORIGINAL_RECEIPT_BYTES,
	uploadReceiptStreamToR2
} from '$lib/server/storage';
import {
	hasCompanyAccess,
	verifyAccountInCompany,
	verifyCategoryInCompany
} from '$lib/server/authz';
import { formatSastIsoDate } from '$lib/domain/billing';
import { compareOcrExtraction } from '$lib/domain/ocr-metrics';
import { eq } from 'drizzle-orm';

export const load: PageServerLoad = async ({ parent }) => {
	const { companies, activeCompany, categories, paymentAccounts } = await parent();
	return {
		companies,
		activeCompany,
		categories,
		paymentAccounts
	};
};

export const actions: Actions = {
	default: async ({ request, locals, platform, cookies }) => {
		if (!locals.user) {
			throw redirect(303, '/login');
		}

		const formData = await request.formData();

		const vendorName = String(formData.get('vendorName') || '').trim();
		const amountCents = Number(formData.get('amountCents') || 0);
		const transactionDate = String(formData.get('transactionDate') || '').trim();
		const categoryId = String(formData.get('categoryId') || '').trim();
		const accountId = String(formData.get('accountId') || '').trim() || null;
		const notes = String(formData.get('notes') || '').trim() || null;
		const rawAiExtraction = String(formData.get('rawAiExtraction') || '').trim() || null;
		const imageFile = formData.get('image') as File | null;
		const ocrImageFile = formData.get('ocrImage') as File | null;
		const isReimbursableRaw = formData.get('isReimbursable');
		const isReimbursable = isReimbursableRaw === 'true' || isReimbursableRaw === 'on';
		const reimbursableCompanyId = isReimbursable
			? String(formData.get('reimbursableCompanyId') || '').trim() || null
			: null;

		// Validation (AC-11)
		if (!vendorName) {
			return fail(400, { error: 'Vendor name is required.' });
		}
		if (isNaN(amountCents) || amountCents <= 0) {
			return fail(400, { error: 'Amount must be greater than R 0.00.' });
		}
		if (!transactionDate || !/^\d{4}-\d{2}-\d{2}$/.test(transactionDate)) {
			return fail(400, { error: 'A valid transaction date is required (YYYY-MM-DD).' });
		}

		// Prevent future dates in SAST
		const todaySast = formatSastIsoDate(new Date());
		if (transactionDate > todaySast) {
			return fail(400, { error: 'Transaction date cannot be in the future.' });
		}

		if (!categoryId) {
			return fail(400, { error: 'Please select a spend category.' });
		}

		if (!platform?.env?.DB) {
			return fail(500, { error: 'Database service unavailable.' });
		}

		const db = getDb(platform.env.DB);

		// Resolve and authorize active company
		let activeCompanyId: string | undefined = cookies.get('brickwork_active_company');
		if (activeCompanyId) {
			const authorized = await hasCompanyAccess(db, locals.user.id, activeCompanyId);
			if (!authorized) {
				activeCompanyId = undefined;
			}
		}
		if (!activeCompanyId) {
			const [u] = await db
				.select()
				.from(userTable)
				.where(eq(userTable.id, locals.user.id))
				.limit(1);
			if (u?.defaultCompanyId && (await hasCompanyAccess(db, locals.user.id, u.defaultCompanyId))) {
				activeCompanyId = u.defaultCompanyId;
			}
		}
		if (!activeCompanyId) {
			const [comp] = await db
				.select()
				.from(companyTable)
				.where(eq(companyTable.ownerUserId, locals.user.id))
				.limit(1);
			activeCompanyId = comp?.id ?? undefined;
		}
		if (!activeCompanyId) {
			return fail(400, { error: 'No company profile found to attach expense to.' });
		}

		// Verify categoryId, accountId, and reimbursableCompanyId belong to authorized scope
		if (!(await verifyCategoryInCompany(db, categoryId, activeCompanyId))) {
			return fail(403, { error: 'Selected spend category does not belong to the active company.' });
		}
		if (accountId && !(await verifyAccountInCompany(db, accountId, activeCompanyId))) {
			return fail(403, {
				error: 'Selected payment account does not belong to the active company.'
			});
		}
		if (
			reimbursableCompanyId &&
			!(await hasCompanyAccess(db, locals.user.id, reimbursableCompanyId))
		) {
			return fail(403, { error: 'Unauthorized reimbursable company selected.' });
		}

		const expenseId = crypto.randomUUID();
		let receiptImageKey: string | null = null;
		let receiptSha256: string | null = null;
		let ocrImageKey: string | null = null;
		let ocrSha256: string | null = null;

		// Upload receipt image to Cloudflare R2 if present (AC-01, AC-03, AC-24)
		if (imageFile && imageFile.size > 0) {
			if (imageFile.size > MAX_ORIGINAL_RECEIPT_BYTES) {
				return fail(400, { error: 'Receipt image exceeds 5MB limit.' });
			}

			if (platform?.env?.RECEIPTS_BUCKET) {
				try {
					const uploaded = await uploadReceiptStreamToR2({
						r2Bucket: platform.env.RECEIPTS_BUCKET,
						companyId: activeCompanyId,
						expenseId,
						file: imageFile,
						variant: 'original'
					});
					receiptImageKey = uploaded.key;
					receiptSha256 = uploaded.sha256;
				} catch (err) {
					console.error('Failed to upload receipt to R2:', err);
					const message = err instanceof Error ? err.message : 'Failed to store receipt image.';
					const status = message.includes('Invalid receipt image format') ? 400 : 500;
					return fail(status, { error: message });
				}
			}
		}

		// Upload preprocessed/filtered OCR image to Cloudflare R2 if present (AC-24)
		if (ocrImageFile && ocrImageFile.size > 0) {
			if (ocrImageFile.size > MAX_OCR_RECEIPT_BYTES) {
				return fail(400, { error: 'OCR receipt image exceeds 2MB limit.' });
			}

			if (platform?.env?.RECEIPTS_BUCKET) {
				try {
					const uploadedOcr = await uploadReceiptStreamToR2({
						r2Bucket: platform.env.RECEIPTS_BUCKET,
						companyId: activeCompanyId,
						expenseId,
						file: ocrImageFile,
						variant: 'ocr'
					});
					ocrImageKey = uploadedOcr.key;
					ocrSha256 = uploadedOcr.sha256;
				} catch (err) {
					console.error('Failed to upload filtered OCR receipt image to R2:', err);
					const message =
						err instanceof Error ? err.message : 'Failed to store filtered OCR receipt image.';
					const status = message.includes('Invalid receipt image format') ? 400 : 500;
					return fail(status, { error: message });
				}
			}
		}

		// Persist expense to Cloudflare D1
		await db.insert(expenseTable).values({
			id: expenseId,
			userId: locals.user.id,
			companyId: activeCompanyId,
			categoryId,
			accountId,
			vendorName,
			amountCents: Math.round(amountCents),
			transactionDate,
			receiptImageKey,
			receiptSha256,
			ocrImageKey,
			ocrSha256,
			rawAiExtraction,
			notes,
			isReimbursable,
			reimbursableCompanyId
		});

		// If an AI extraction payload was passed, log accuracy metrics (AC-23)
		if (rawAiExtraction) {
			try {
				const extracted = JSON.parse(rawAiExtraction);
				const comparison = compareOcrExtraction(extracted, {
					vendorName,
					amountCents: Math.round(amountCents),
					transactionDate,
					categoryId
				});

				await db.insert(ocrAccuracyLogTable).values({
					id: crypto.randomUUID(),
					expenseId,
					companyId: activeCompanyId,
					userId: locals.user.id,
					status: comparison.status,
					fieldsChangedCount: comparison.fieldsChangedCount,
					vendorExtracted: extracted.vendorName || null,
					vendorFinal: vendorName,
					vendorChanged: comparison.vendorChanged,
					amountExtractedCents: extracted.amountCents ?? null,
					amountFinalCents: Math.round(amountCents),
					amountChanged: comparison.amountChanged,
					dateExtracted: extracted.transactionDate || null,
					dateFinal: transactionDate,
					dateChanged: comparison.dateChanged,
					categoryExtractedId: extracted.suggestedCategoryId || null,
					categoryFinalId: categoryId,
					categoryChanged: comparison.categoryChanged,
					rawOcrPayload: rawAiExtraction
				});
			} catch (logErr) {
				console.warn('Failed to record OCR accuracy log:', logErr);
			}
		}

		throw redirect(303, '/dashboard');
	}
};
