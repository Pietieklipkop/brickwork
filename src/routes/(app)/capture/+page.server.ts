import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import * as v from 'valibot';
import { getDb } from '$lib/server/db';
import {
	expense as expenseTable,
	user as userTable,
	company as companyTable,
	ocrAccuracyLog as ocrAccuracyLogTable
} from '$lib/server/db/schema';
import { buildAuditLogInsert } from '$lib/server/db/audit';
import {
	MAX_OCR_RECEIPT_BYTES,
	MAX_ORIGINAL_RECEIPT_BYTES,
	deleteReceiptsFromR2,
	uploadReceiptStreamToR2
} from '$lib/server/storage';
import {
	hasCompanyAccess,
	verifyAccountInCompany,
	verifyCategoryInCompany,
	verifyReimbursableTarget
} from '$lib/server/authz';
import { CreateExpenseSchema, IsoDateSchema } from '$lib/validation/schemas';
import { compareOcrExtraction } from '$lib/domain/ocr-metrics';
import { eq } from 'drizzle-orm';

const RawAiExtractionSchema = v.object({
	vendorName: v.optional(v.string()),
	amountCents: v.optional(v.pipe(v.number(), v.safeInteger(), v.minValue(0))),
	transactionDate: v.optional(IsoDateSchema),
	suggestedCategoryId: v.optional(v.nullable(v.string()))
});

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
		if (locals.user.twoFactorEnabled !== true) {
			throw redirect(303, '/2fa/setup');
		}

		if (!platform?.env?.DB) {
			return fail(503, { error: 'Database service unavailable.' });
		}

		let formData: FormData;
		try {
			formData = await request.formData();
		} catch {
			return fail(400, { error: 'Invalid form submission.' });
		}

		const isReimbursableRaw = formData.get('isReimbursable');
		const isReimbursable = isReimbursableRaw === 'true' || isReimbursableRaw === 'on';
		const rawAccountId = formData.get('accountId');
		const rawNotes = formData.get('notes');
		const rawAiExtraction = formData.get('rawAiExtraction');
		const rawReimbursableCompanyId = formData.get('reimbursableCompanyId');

		const parsed = v.safeParse(CreateExpenseSchema, {
			vendorName: String(formData.get('vendorName') ?? ''),
			amountCents: formData.get('amountCents'),
			transactionDate: String(formData.get('transactionDate') ?? '').trim(),
			categoryId: String(formData.get('categoryId') ?? '').trim(),
			accountId:
				typeof rawAccountId === 'string' && rawAccountId.trim().length > 0
					? rawAccountId.trim()
					: null,
			notes: typeof rawNotes === 'string' && rawNotes.trim().length > 0 ? rawNotes.trim() : null,
			isReimbursable,
			reimbursableCompanyId:
				isReimbursable &&
				typeof rawReimbursableCompanyId === 'string' &&
				rawReimbursableCompanyId.trim().length > 0
					? rawReimbursableCompanyId.trim()
					: null,
			rawAiExtraction:
				typeof rawAiExtraction === 'string' && rawAiExtraction.trim().length > 0
					? rawAiExtraction.trim()
					: null
		});

		if (!parsed.success) {
			return fail(400, { error: parsed.issues[0]?.message ?? 'Invalid expense details.' });
		}

		const {
			vendorName,
			amountCents,
			transactionDate,
			categoryId,
			accountId,
			notes,
			isReimbursable: validatedReimbursable,
			reimbursableCompanyId,
			rawAiExtraction: validatedRawAiExtraction
		} = parsed.output;

		const rawImage = formData.get('image');
		const rawOcrImage = formData.get('ocrImage');
		const imageFile = rawImage instanceof File && rawImage.size > 0 ? rawImage : null;
		const ocrImageFile = rawOcrImage instanceof File && rawOcrImage.size > 0 ? rawOcrImage : null;

		if (imageFile && imageFile.size > MAX_ORIGINAL_RECEIPT_BYTES) {
			return fail(400, { error: 'Receipt image exceeds 5MB limit.' });
		}
		if (ocrImageFile && ocrImageFile.size > MAX_OCR_RECEIPT_BYTES) {
			return fail(400, { error: 'OCR receipt image exceeds 2MB limit.' });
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
			validatedReimbursable &&
			reimbursableCompanyId &&
			!(await verifyReimbursableTarget(db, locals.user.id, activeCompanyId, reimbursableCompanyId))
		) {
			return fail(403, { error: 'Unauthorized reimbursable company selected.' });
		}

		if ((imageFile || ocrImageFile) && !platform.env.RECEIPTS_BUCKET) {
			return fail(503, { error: 'Receipt storage service unavailable.' });
		}

		const expenseId = crypto.randomUUID();
		const uploadedKeys: string[] = [];
		let receiptImageKey: string | null = null;
		let receiptSha256: string | null = null;
		let ocrImageKey: string | null = null;
		let ocrSha256: string | null = null;

		try {
			if (imageFile && platform.env.RECEIPTS_BUCKET) {
				const uploaded = await uploadReceiptStreamToR2({
					r2Bucket: platform.env.RECEIPTS_BUCKET,
					companyId: activeCompanyId,
					expenseId,
					file: imageFile,
					variant: 'original'
				});
				receiptImageKey = uploaded.key;
				receiptSha256 = uploaded.sha256;
				uploadedKeys.push(uploaded.key);
			}

			if (ocrImageFile && platform.env.RECEIPTS_BUCKET) {
				const uploadedOcr = await uploadReceiptStreamToR2({
					r2Bucket: platform.env.RECEIPTS_BUCKET,
					companyId: activeCompanyId,
					expenseId,
					file: ocrImageFile,
					variant: 'ocr'
				});
				ocrImageKey = uploadedOcr.key;
				ocrSha256 = uploadedOcr.sha256;
				uploadedKeys.push(uploadedOcr.key);
			}

			const expenseInsert = db.insert(expenseTable).values({
				id: expenseId,
				userId: locals.user.id,
				companyId: activeCompanyId,
				categoryId,
				accountId,
				vendorName,
				amountCents,
				transactionDate,
				receiptImageKey,
				receiptSha256,
				ocrImageKey,
				ocrSha256,
				rawAiExtraction: validatedRawAiExtraction,
				notes,
				isReimbursable: validatedReimbursable,
				reimbursableCompanyId,
				reimbursementStatus: validatedReimbursable ? 'pending' : 'none'
			});

			const auditInsert = buildAuditLogInsert(db, {
				actorUserId: locals.user.id,
				companyId: activeCompanyId,
				action: 'EXPENSE_CREATED',
				targetType: 'expense',
				targetId: expenseId,
				metadata: {
					amountCents,
					categoryId,
					isReimbursable: validatedReimbursable
				}
			});

			let ocrLogInsert: ReturnType<typeof db.insert> | null = null;
			if (validatedRawAiExtraction) {
				try {
					const rawJson = JSON.parse(validatedRawAiExtraction) as unknown;
					const parsedAi = v.safeParse(RawAiExtractionSchema, rawJson);
					if (parsedAi.success) {
						const extracted = parsedAi.output;
						const comparison = compareOcrExtraction(extracted, {
							vendorName,
							amountCents,
							transactionDate,
							categoryId
						});

						ocrLogInsert = db.insert(ocrAccuracyLogTable).values({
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
							amountFinalCents: amountCents,
							amountChanged: comparison.amountChanged,
							dateExtracted: extracted.transactionDate || null,
							dateFinal: transactionDate,
							dateChanged: comparison.dateChanged,
							categoryExtractedId: extracted.suggestedCategoryId || null,
							categoryFinalId: categoryId,
							categoryChanged: comparison.categoryChanged,
							rawOcrPayload: validatedRawAiExtraction
						}) as unknown as ReturnType<typeof db.insert>;
					}
				} catch (logErr) {
					console.warn('Ignoring invalid rawAiExtraction JSON for OCR accuracy log:', logErr);
				}
			}

			if (ocrLogInsert) {
				await db.batch([expenseInsert, ocrLogInsert as never, auditInsert]);
			} else {
				await db.batch([expenseInsert, auditInsert]);
			}
		} catch (err) {
			if (uploadedKeys.length > 0 && platform.env.RECEIPTS_BUCKET) {
				await deleteReceiptsFromR2(platform.env.RECEIPTS_BUCKET, uploadedKeys).catch((cleanupErr) =>
					console.error('Compensating R2 delete failed:', cleanupErr)
				);
			}
			const message = err instanceof Error ? err.message : 'Failed to save expense.';
			if (message.includes('Invalid receipt image format')) {
				return fail(400, { error: message });
			}
			console.error('Failed to persist captured expense:', err);
			return fail(500, { error: 'Failed to save expense. Please try again.' });
		}

		throw redirect(303, '/dashboard');
	}
};
