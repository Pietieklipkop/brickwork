import { fail, redirect, error } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import * as v from 'valibot';
import { getDb } from '$lib/server/db';
import {
	expense as expenseTable,
	category as categoryTable,
	company as companyTable,
	paymentAccount as paymentAccountTable
} from '$lib/server/db/schema';
import { buildAuditLogInsert, type AuditAction } from '$lib/server/db/audit';
import { deleteReceiptsFromR2 } from '$lib/server/storage';
import {
	isCompanyOwner,
	verifyAccountInCompany,
	verifyCategoryInCompany,
	verifyReimbursableTarget
} from '$lib/server/authz';
import {
	DeleteExpenseSchema,
	ExpenseFilterSchema,
	ReimbursementReviewSchema,
	UpdateExpenseSchema
} from '$lib/validation/schemas';
import { calculateCycleWindow } from '$lib/domain/billing';
import { and, desc, eq, gte, inArray, like, lte, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';

const PAGE_SIZE = 25;

export const load: PageServerLoad = async ({ parent, url, platform }) => {
	if (!platform?.env?.DB) {
		throw error(503, 'Database service unavailable');
	}

	const { user, companies, activeCompany } = await parent();
	const cycleWindow = calculateCycleWindow(user.monthStartDay ?? 1);

	const rawCompany = url.searchParams.get('company');
	const rawCategory = url.searchParams.get('category');
	const rawFrom = url.searchParams.get('from') ?? undefined;
	const rawTo = url.searchParams.get('to') ?? undefined;
	const swappedInvalidRange = Boolean(rawFrom && rawTo && rawFrom > rawTo);

	const parsedFilters = v.safeParse(ExpenseFilterSchema, {
		company: rawCompany && rawCompany.trim().length > 0 ? rawCompany.trim() : activeCompany.id,
		dateFilter: url.searchParams.get('dateFilter') ?? 'current_cycle',
		from: swappedInvalidRange ? undefined : rawFrom,
		to: swappedInvalidRange ? undefined : rawTo,
		vendor: url.searchParams.get('vendor') ?? '',
		category: rawCategory && rawCategory.trim().length > 0 ? rawCategory.trim() : 'all',
		reimbursementStatus: url.searchParams.get('reimbursementStatus') ?? 'all',
		page: url.searchParams.get('page') ?? 1
	});

	const filterInput = parsedFilters.success
		? parsedFilters.output
		: {
				company: activeCompany.id,
				dateFilter: 'current_cycle' as const,
				from: undefined,
				to: undefined,
				vendor: '',
				category: 'all' as const,
				reimbursementStatus: 'all' as const,
				page: 1
			};

	if (filterInput.company !== 'all' && !companies.some((c) => c.id === filterInput.company)) {
		throw error(403, 'Forbidden: You do not have access to this company.');
	}

	const selectedCompanyId = filterInput.company;
	const selectedCompany = companies.find((c) => c.id === selectedCompanyId);
	const dateFilter = filterInput.dateFilter;
	let from = filterInput.from ?? '';
	let to = filterInput.to ?? '';

	if (dateFilter === 'current_cycle') {
		from = cycleWindow.startDate;
		to = cycleWindow.endDate;
	} else if (dateFilter === 'all') {
		from = '';
		to = '';
	}

	const vendor = filterInput.vendor;
	const categoryId = filterInput.category === 'all' ? '' : filterInput.category;
	const reimbursementStatus = filterInput.reimbursementStatus;

	const db = getDb(platform.env.DB);
	const conditions = [];

	if (selectedCompanyId === 'all') {
		const companyIds = companies.map((c) => c.id);
		const ownedCompanyIds = companies.filter((c) => c.isOwner).map((c) => c.id);
		if (ownedCompanyIds.length > 0) {
			conditions.push(
				or(
					inArray(expenseTable.companyId, companyIds),
					and(
						inArray(expenseTable.reimbursableCompanyId, ownedCompanyIds),
						eq(expenseTable.isReimbursable, true)
					)
				)!
			);
		} else {
			conditions.push(inArray(expenseTable.companyId, companyIds));
		}
	} else if (selectedCompany && !selectedCompany.isPersonal && selectedCompany.isOwner) {
		conditions.push(
			or(
				eq(expenseTable.companyId, selectedCompanyId),
				and(
					eq(expenseTable.reimbursableCompanyId, selectedCompanyId),
					eq(expenseTable.isReimbursable, true)
				)
			)!
		);
	} else {
		conditions.push(eq(expenseTable.companyId, selectedCompanyId));
	}

	if (from) {
		conditions.push(gte(expenseTable.transactionDate, from));
	}
	if (to) {
		conditions.push(lte(expenseTable.transactionDate, to));
	}
	if (vendor) {
		conditions.push(like(expenseTable.vendorName, `%${vendor}%`));
	}
	if (categoryId) {
		conditions.push(eq(expenseTable.categoryId, categoryId));
	}
	if (reimbursementStatus !== 'all') {
		conditions.push(eq(expenseTable.reimbursementStatus, reimbursementStatus));
	}

	const whereClause = and(...conditions);

	const [companyCategories, aggregateRows] = await Promise.all([
		db
			.select({
				id: categoryTable.id,
				name: categoryTable.name,
				colorHex: categoryTable.colorHex,
				companyId: categoryTable.companyId
			})
			.from(categoryTable)
			.where(
				selectedCompanyId === 'all'
					? inArray(
							categoryTable.companyId,
							companies.map((c) => c.id)
						)
					: eq(categoryTable.companyId, selectedCompanyId)
			),
		db
			.select({
				totalCount: sql<number>`count(*)`,
				totalCents: sql<number>`coalesce(sum(${expenseTable.amountCents}), 0)`
			})
			.from(expenseTable)
			.where(whereClause)
	]);

	const totalCount = Number(aggregateRows[0]?.totalCount ?? 0);
	const totalFilteredCents = Number(aggregateRows[0]?.totalCents ?? 0);
	const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
	const currentPage = Math.min(filterInput.page, totalPages);

	const reimbursableComp = alias(companyTable, 'reimbursable_comp');
	const expenses =
		totalCount === 0
			? []
			: await db
					.select({
						id: expenseTable.id,
						userId: expenseTable.userId,
						vendorName: expenseTable.vendorName,
						amountCents: expenseTable.amountCents,
						transactionDate: expenseTable.transactionDate,
						receiptImageKey: expenseTable.receiptImageKey,
						ocrImageKey: expenseTable.ocrImageKey,
						notes: expenseTable.notes,
						categoryId: expenseTable.categoryId,
						categoryName: categoryTable.name,
						categoryColor: categoryTable.colorHex,
						companyId: expenseTable.companyId,
						accountId: expenseTable.accountId,
						accountName: paymentAccountTable.name,
						isReimbursable: expenseTable.isReimbursable,
						reimbursableCompanyId: expenseTable.reimbursableCompanyId,
						reimbursableCompanyName: reimbursableComp.name,
						reimbursementStatus: expenseTable.reimbursementStatus,
						reimbursementNotes: expenseTable.reimbursementNotes
					})
					.from(expenseTable)
					.leftJoin(categoryTable, eq(expenseTable.categoryId, categoryTable.id))
					.leftJoin(paymentAccountTable, eq(expenseTable.accountId, paymentAccountTable.id))
					.leftJoin(reimbursableComp, eq(expenseTable.reimbursableCompanyId, reimbursableComp.id))
					.where(whereClause)
					.orderBy(desc(expenseTable.transactionDate), desc(expenseTable.createdAt))
					.limit(PAGE_SIZE)
					.offset((currentPage - 1) * PAGE_SIZE);

	return {
		expenses,
		totalFilteredCents,
		pagination: {
			page: currentPage,
			pageSize: PAGE_SIZE,
			totalCount,
			totalPages
		},
		filters: {
			selectedCompanyId,
			dateFilter,
			from,
			to,
			vendor,
			categoryId,
			reimbursementStatus
		},
		cycleWindow,
		companyCategories
	};
};

export const actions: Actions = {
	updateExpense: async ({ request, locals, platform }) => {
		if (!locals.user) {
			throw redirect(303, '/login');
		}
		if (locals.user.twoFactorEnabled !== true) {
			throw redirect(303, '/2fa/setup');
		}
		if (!platform?.env?.DB) {
			return fail(503, { error: 'Database service unavailable.' });
		}

		let data: FormData;
		try {
			data = await request.formData();
		} catch {
			return fail(400, { error: 'Invalid form submission.' });
		}

		const isReimbursableRaw = data.get('isReimbursable');
		const isReimbursable = isReimbursableRaw === 'true' || isReimbursableRaw === 'on';
		const rawAccountId = data.get('accountId');
		const rawNotes = data.get('notes');
		const rawReimbursableCompanyId = data.get('reimbursableCompanyId');

		const parsed = v.safeParse(UpdateExpenseSchema, {
			id: String(data.get('id') ?? '').trim(),
			vendorName: String(data.get('vendorName') ?? ''),
			amountCents: data.get('amountCents'),
			transactionDate: String(data.get('transactionDate') ?? '').trim(),
			categoryId: String(data.get('categoryId') ?? '').trim(),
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
			actionType: String(data.get('actionType') ?? 'save').trim()
		});

		if (!parsed.success) {
			return fail(400, { error: parsed.issues[0]?.message ?? 'Invalid expense details.' });
		}

		const {
			id: expenseId,
			vendorName,
			amountCents,
			transactionDate,
			categoryId,
			accountId,
			notes,
			isReimbursable: validatedReimbursable,
			reimbursableCompanyId,
			actionType
		} = parsed.output;

		const db = getDb(platform.env.DB);
		const [existingExpense] = await db
			.select()
			.from(expenseTable)
			.where(eq(expenseTable.id, expenseId))
			.limit(1);

		if (!existingExpense) {
			return fail(404, { error: 'Expense not found.' });
		}

		const isCreator = existingExpense.userId === locals.user.id;
		const isOwner = await isCompanyOwner(db, locals.user.id, existingExpense.companyId);
		if (!isCreator && !isOwner) {
			return fail(403, { error: 'Unauthorized to modify this expense.' });
		}

		if (actionType === 'cancel_reimbursement') {
			if (!isCreator) {
				return fail(403, { error: 'Only the expense creator can cancel a claim.' });
			}
			if (
				existingExpense.reimbursementStatus !== 'pending' &&
				existingExpense.reimbursementStatus !== 'rejected'
			) {
				return fail(400, { error: 'Only pending or rejected claims can be cancelled.' });
			}

			await db.batch([
				db
					.update(expenseTable)
					.set({
						isReimbursable: false,
						reimbursableCompanyId: null,
						reimbursementStatus: 'none',
						updatedAt: new Date()
					})
					.where(eq(expenseTable.id, expenseId)),
				buildAuditLogInsert(db, {
					actorUserId: locals.user.id,
					companyId: existingExpense.companyId,
					action: 'REIMBURSEMENT_CANCELLED',
					targetType: 'expense',
					targetId: expenseId
				})
			]);

			return { success: true, updatedId: expenseId };
		}

		if (!(await verifyCategoryInCompany(db, categoryId, existingExpense.companyId))) {
			return fail(403, { error: 'Category does not belong to this expense company.' });
		}
		if (accountId && !(await verifyAccountInCompany(db, accountId, existingExpense.companyId))) {
			return fail(403, { error: 'Payment account does not belong to this expense company.' });
		}

		if (actionType === 'resubmit') {
			if (!isCreator) {
				return fail(403, { error: 'Only the expense creator can resubmit a claim.' });
			}
			if (!existingExpense.isReimbursable || !existingExpense.reimbursableCompanyId) {
				return fail(400, { error: 'Expense is not a reimbursable claim.' });
			}
			if (existingExpense.reimbursementStatus !== 'rejected') {
				return fail(400, { error: 'Only rejected reimbursements can be resubmitted.' });
			}

			await db.batch([
				db
					.update(expenseTable)
					.set({
						vendorName,
						amountCents,
						transactionDate,
						categoryId,
						notes,
						reimbursementStatus: 'pending',
						updatedAt: new Date()
					})
					.where(eq(expenseTable.id, expenseId)),
				buildAuditLogInsert(db, {
					actorUserId: locals.user.id,
					companyId: existingExpense.companyId,
					action: 'REIMBURSEMENT_RESUBMITTED',
					targetType: 'expense',
					targetId: expenseId,
					metadata: { amountCents }
				})
			]);

			return { success: true, updatedId: expenseId };
		}

		if (
			existingExpense.reimbursementStatus === 'approved' ||
			existingExpense.reimbursementStatus === 'settled'
		) {
			return fail(400, {
				error: 'Approved or settled reimbursement claims cannot be modified.'
			});
		}

		if (existingExpense.reimbursementStatus !== 'none' && !validatedReimbursable) {
			return fail(400, {
				error: 'Use Cancel Reimbursement Claim to withdraw an active claim.'
			});
		}

		if (
			validatedReimbursable &&
			reimbursableCompanyId &&
			!(await verifyReimbursableTarget(
				db,
				locals.user.id,
				existingExpense.companyId,
				reimbursableCompanyId
			))
		) {
			return fail(403, { error: 'Unauthorized reimbursable company selected.' });
		}

		const nextReimbursementStatus = validatedReimbursable
			? existingExpense.reimbursementStatus === 'none'
				? 'pending'
				: existingExpense.reimbursementStatus
			: 'none';

		await db.batch([
			db
				.update(expenseTable)
				.set({
					vendorName,
					amountCents,
					transactionDate,
					categoryId,
					accountId: data.has('accountId') ? accountId : existingExpense.accountId,
					notes,
					isReimbursable: validatedReimbursable,
					reimbursableCompanyId: validatedReimbursable ? reimbursableCompanyId : null,
					reimbursementStatus: nextReimbursementStatus,
					updatedAt: new Date()
				})
				.where(eq(expenseTable.id, expenseId)),
			buildAuditLogInsert(db, {
				actorUserId: locals.user.id,
				companyId: existingExpense.companyId,
				action: 'EXPENSE_UPDATED',
				targetType: 'expense',
				targetId: expenseId,
				metadata: { amountCents, categoryId }
			})
		]);

		return { success: true, updatedId: expenseId };
	},

	deleteExpense: async ({ request, locals, platform }) => {
		if (!locals.user) {
			throw redirect(303, '/login');
		}
		if (locals.user.twoFactorEnabled !== true) {
			throw redirect(303, '/2fa/setup');
		}
		if (!platform?.env?.DB) {
			return fail(503, { error: 'Database service unavailable.' });
		}

		let data: FormData;
		try {
			data = await request.formData();
		} catch {
			return fail(400, { error: 'Invalid form submission.' });
		}

		const parsed = v.safeParse(DeleteExpenseSchema, {
			id: String(data.get('id') ?? '').trim()
		});
		if (!parsed.success) {
			return fail(400, { error: 'Valid expense ID required.' });
		}

		const expenseId = parsed.output.id;
		const db = getDb(platform.env.DB);

		const [existingExpense] = await db
			.select({
				id: expenseTable.id,
				userId: expenseTable.userId,
				companyId: expenseTable.companyId,
				receiptImageKey: expenseTable.receiptImageKey,
				ocrImageKey: expenseTable.ocrImageKey
			})
			.from(expenseTable)
			.where(eq(expenseTable.id, expenseId))
			.limit(1);

		if (!existingExpense) {
			return fail(404, { error: 'Expense not found.' });
		}

		const isCreator = existingExpense.userId === locals.user.id;
		const isOwner = await isCompanyOwner(db, locals.user.id, existingExpense.companyId);
		if (!isCreator && !isOwner) {
			return fail(403, { error: 'Unauthorized to delete this expense.' });
		}

		const keysToDelete = [existingExpense.receiptImageKey, existingExpense.ocrImageKey].filter(
			(k): k is string => Boolean(k)
		);
		if (keysToDelete.length > 0 && !platform.env.RECEIPTS_BUCKET) {
			return fail(503, { error: 'Receipt storage service unavailable.' });
		}

		await db.batch([
			db.delete(expenseTable).where(eq(expenseTable.id, expenseId)),
			buildAuditLogInsert(db, {
				actorUserId: locals.user.id,
				companyId: existingExpense.companyId,
				action: 'EXPENSE_DELETED',
				targetType: 'expense',
				targetId: expenseId
			})
		]);

		if (keysToDelete.length > 0 && platform.env.RECEIPTS_BUCKET) {
			await deleteReceiptsFromR2(platform.env.RECEIPTS_BUCKET, keysToDelete).catch((err) =>
				console.error('R2 purge after expense deletion failed:', err)
			);
		}

		return { success: true, deletedId: expenseId };
	},

	reviewReimbursement: async ({ request, locals, platform }) => {
		if (!locals.user) {
			throw redirect(303, '/login');
		}
		if (locals.user.twoFactorEnabled !== true) {
			throw redirect(303, '/2fa/setup');
		}
		if (!platform?.env?.DB) {
			return fail(503, { error: 'Database service unavailable.' });
		}

		let data: FormData;
		try {
			data = await request.formData();
		} catch {
			return fail(400, { error: 'Invalid form submission.' });
		}

		const parsed = v.safeParse(ReimbursementReviewSchema, {
			expenseId: String(data.get('expenseId') ?? '').trim(),
			decision: String(data.get('decision') ?? '').trim(),
			reimbursementNotes: String(data.get('reimbursementNotes') ?? '')
		});
		if (!parsed.success) {
			return fail(400, { error: parsed.issues[0]?.message ?? 'Invalid review submission.' });
		}

		const { expenseId, decision, reimbursementNotes } = parsed.output;
		const db = getDb(platform.env.DB);

		const [existingExpense] = await db
			.select()
			.from(expenseTable)
			.where(eq(expenseTable.id, expenseId))
			.limit(1);

		if (!existingExpense) {
			return fail(404, { error: 'Expense not found.' });
		}
		if (!existingExpense.isReimbursable || !existingExpense.reimbursableCompanyId) {
			return fail(400, { error: 'Expense is not a reimbursable claim.' });
		}

		const isReviewerOwner = await isCompanyOwner(
			db,
			locals.user.id,
			existingExpense.reimbursableCompanyId
		);
		if (!isReviewerOwner) {
			return fail(403, {
				error: 'Only the target company owner can review this reimbursement claim.'
			});
		}

		const validTransition =
			(decision === 'approved' && existingExpense.reimbursementStatus === 'pending') ||
			(decision === 'rejected' && existingExpense.reimbursementStatus === 'pending') ||
			(decision === 'settled' && existingExpense.reimbursementStatus === 'approved');

		if (!validTransition) {
			return fail(400, {
				error: `Cannot mark reimbursement as ${decision} from ${existingExpense.reimbursementStatus} status.`
			});
		}

		const auditActionMap: Record<'approved' | 'rejected' | 'settled', AuditAction> = {
			approved: 'REIMBURSEMENT_APPROVED',
			rejected: 'REIMBURSEMENT_REJECTED',
			settled: 'REIMBURSEMENT_SETTLED'
		};

		const updated = await db
			.update(expenseTable)
			.set({
				reimbursementStatus: decision,
				reimbursementReviewedBy: locals.user.id,
				reimbursementReviewedAt: new Date(),
				reimbursementNotes: reimbursementNotes || null,
				updatedAt: new Date()
			})
			.where(
				and(
					eq(expenseTable.id, expenseId),
					eq(expenseTable.reimbursementStatus, existingExpense.reimbursementStatus)
				)
			)
			.returning({ id: expenseTable.id });

		if (updated.length === 0) {
			return fail(409, {
				error: 'This reimbursement claim was already updated by another request.'
			});
		}

		await buildAuditLogInsert(db, {
			actorUserId: locals.user.id,
			companyId: existingExpense.reimbursableCompanyId,
			action: auditActionMap[decision],
			targetType: 'expense',
			targetId: expenseId,
			metadata: { decision }
		});

		return { success: true, reviewedId: expenseId, decision };
	}
};
