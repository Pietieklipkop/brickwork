import { fail, redirect, error } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { getDb } from '$lib/server/db';
import {
	expense as expenseTable,
	category as categoryTable,
	company as companyTable,
	paymentAccount as paymentAccountTable
} from '$lib/server/db/schema';
import { deleteReceiptsFromR2 } from '$lib/server/storage';
import { verifyCategoryInCompany } from '$lib/server/authz';
import { calculateCycleWindow, formatSastIsoDate } from '$lib/domain/billing';
import { and, eq, gte, lte, like, desc, inArray } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';

export const load: PageServerLoad = async ({ parent, url, platform }) => {
	const { user, companies, activeCompany } = await parent();

	const cycleWindow = calculateCycleWindow(user.monthStartDay ?? 1);

	// Parse search/filter query parameters (AC-09) and enforce tenant authorization
	const requestedCompanyId = url.searchParams.get('company') || activeCompany.id;
	if (requestedCompanyId !== 'all' && !companies.some((c) => c.id === requestedCompanyId)) {
		throw error(403, 'Forbidden: You do not have access to this company.');
	}
	const selectedCompanyId = requestedCompanyId;
	const dateFilter = url.searchParams.get('dateFilter') || 'current_cycle';
	let from = url.searchParams.get('from') || '';
	let to = url.searchParams.get('to') || '';
	const vendor = url.searchParams.get('vendor') || '';
	const categoryId = url.searchParams.get('category') || '';

	if (dateFilter === 'current_cycle') {
		from = cycleWindow.startDate;
		to = cycleWindow.endDate;
	}

	if (!platform?.env?.DB) {
		return {
			expenses: [],
			totalFilteredCents: 0,
			filters: { selectedCompanyId, dateFilter, from, to, vendor, categoryId },
			cycleWindow,
			companyCategories: []
		};
	}

	const db = getDb(platform.env.DB);

	// Load categories for the selected company filter
	const companyCategories = await db
		.select()
		.from(categoryTable)
		.where(
			selectedCompanyId === 'all'
				? inArray(
						categoryTable.companyId,
						companies.map((c) => c.id)
					)
				: eq(categoryTable.companyId, selectedCompanyId)
		);

	// Build dynamic SQL query filter conditions
	const conditions = [];

	if (selectedCompanyId === 'all') {
		conditions.push(
			inArray(
				expenseTable.companyId,
				companies.map((c) => c.id)
			)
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
	if (vendor.trim()) {
		conditions.push(like(expenseTable.vendorName, `%${vendor.trim()}%`));
	}
	if (categoryId && categoryId !== 'all') {
		conditions.push(eq(expenseTable.categoryId, categoryId));
	}

	const reimbursableComp = alias(companyTable, 'reimbursable_comp');

	const expenses = await db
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
			reimbursableCompanyName: reimbursableComp.name
		})
		.from(expenseTable)
		.leftJoin(categoryTable, eq(expenseTable.categoryId, categoryTable.id))
		.leftJoin(paymentAccountTable, eq(expenseTable.accountId, paymentAccountTable.id))
		.leftJoin(reimbursableComp, eq(expenseTable.reimbursableCompanyId, reimbursableComp.id))
		.where(and(...conditions))
		.orderBy(desc(expenseTable.transactionDate), desc(expenseTable.createdAt));

	const totalFilteredCents = expenses.reduce((acc, curr) => acc + curr.amountCents, 0);

	return {
		expenses,
		totalFilteredCents,
		filters: { selectedCompanyId, dateFilter, from, to, vendor, categoryId },
		cycleWindow,
		companyCategories
	};
};

export const actions: Actions = {
	updateExpense: async ({ request, locals, platform }) => {
		if (!locals.user) {
			throw redirect(303, '/login');
		}

		const data = await request.formData();
		const expenseId = String(data.get('id') || '');
		const vendorName = String(data.get('vendorName') || '').trim();
		const amountCents = Number(data.get('amountCents') || 0);
		const transactionDate = String(data.get('transactionDate') || '').trim();
		const categoryId = String(data.get('categoryId') || '').trim();
		const notes = String(data.get('notes') || '').trim() || null;

		if (!expenseId || !vendorName) {
			return fail(400, { error: 'Vendor name is required.' });
		}
		if (isNaN(amountCents) || amountCents <= 0) {
			return fail(400, { error: 'Amount must be greater than R 0.00.' });
		}
		if (!transactionDate || !/^\d{4}-\d{2}-\d{2}$/.test(transactionDate)) {
			return fail(400, { error: 'Invalid date format (YYYY-MM-DD).' });
		}

		// Prevent future dates in SAST (AC-11)
		const todaySast = formatSastIsoDate(new Date());
		if (transactionDate > todaySast) {
			return fail(400, { error: 'Transaction date cannot be in the future.' });
		}

		if (!platform?.env?.DB) {
			return fail(500, { error: 'Database service unavailable.' });
		}

		const db = getDb(platform.env.DB);

		// Verify expense ownership
		const [existingExpense] = await db
			.select()
			.from(expenseTable)
			.where(eq(expenseTable.id, expenseId))
			.limit(1);

		if (!existingExpense || existingExpense.userId !== locals.user.id) {
			return fail(403, { error: 'Unauthorized to modify this expense.' });
		}

		if (categoryId && !(await verifyCategoryInCompany(db, categoryId, existingExpense.companyId))) {
			return fail(403, { error: 'Category does not belong to this expense company.' });
		}

		await db
			.update(expenseTable)
			.set({
				vendorName,
				amountCents: Math.round(amountCents),
				transactionDate,
				categoryId,
				notes,
				updatedAt: new Date()
			})
			.where(eq(expenseTable.id, expenseId));

		return { success: true, updatedId: expenseId };
	},

	deleteExpense: async ({ request, locals, platform }) => {
		if (!locals.user) {
			throw redirect(303, '/login');
		}

		const data = await request.formData();
		const expenseId = String(data.get('id') || '');

		if (!expenseId) {
			return fail(400, { error: 'Expense ID required.' });
		}

		if (!platform?.env?.DB) {
			return fail(500, { error: 'Database service unavailable.' });
		}

		const db = getDb(platform.env.DB);

		// Delete D1 record first and return receipt keys for R2 purge (AC-04, AC-24)
		const [deleted] = await db
			.delete(expenseTable)
			.where(and(eq(expenseTable.id, expenseId), eq(expenseTable.userId, locals.user.id)))
			.returning({
				receiptImageKey: expenseTable.receiptImageKey,
				ocrImageKey: expenseTable.ocrImageKey
			});

		if (!deleted) {
			return fail(403, { error: 'Unauthorized to delete this expense.' });
		}

		const keysToDelete = [deleted.receiptImageKey, deleted.ocrImageKey].filter((k): k is string =>
			Boolean(k)
		);
		if (keysToDelete.length > 0 && platform?.env?.RECEIPTS_BUCKET) {
			await deleteReceiptsFromR2(platform.env.RECEIPTS_BUCKET, keysToDelete);
		}

		return { success: true, deletedId: expenseId };
	}
};
