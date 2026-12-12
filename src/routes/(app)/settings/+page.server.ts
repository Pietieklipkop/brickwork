import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import * as v from 'valibot';
import { getDb } from '$lib/server/db';
import {
	user as userTable,
	company as companyTable,
	category as categoryTable,
	expense as expenseTable,
	companyMember as companyMemberTable,
	paymentAccount as paymentAccountTable,
	ocrAccuracyLog as ocrAccuracyLogTable
} from '$lib/server/db/schema';
import { buildAuditLogInsert } from '$lib/server/db/audit';
import { seedBusinessCompany } from '$lib/server/db/seed';
import { deleteCompanyReceiptsFromR2 } from '$lib/server/storage';
import { hasCompanyAccess, isCompanyOwner } from '$lib/server/authz';
import {
	CreateCardSchema,
	CreateCategorySchema,
	CreateCompanySchema,
	CycleDaySchema,
	DefaultCompanySchema,
	DeleteCardSchema,
	DeleteCategorySchema,
	DeleteCompanySchema,
	InviteMemberSchema,
	OcrAuditFilterSchema,
	RemoveMemberSchema,
	SetDefaultCardSchema,
	UpdateCardSchema,
	UpdateCategorySchema,
	UpdateCompanySchema,
	UpdateMemberSchema
} from '$lib/validation/schemas';
import { and, asc, desc, eq, sql } from 'drizzle-orm';

const OCR_PAGE_SIZE = 20;

async function checkCanManageCategories(
	db: ReturnType<typeof getDb>,
	companyId: string,
	userId: string
): Promise<boolean> {
	if (await isCompanyOwner(db, userId, companyId)) {
		return true;
	}
	const [membership] = await db
		.select({ id: companyMemberTable.id })
		.from(companyMemberTable)
		.where(
			and(
				eq(companyMemberTable.companyId, companyId),
				eq(companyMemberTable.userId, userId),
				eq(companyMemberTable.canManageCategories, true)
			)
		)
		.limit(1);
	return Boolean(membership);
}

function requireAuthedDb(locals: App.Locals, platform: App.Platform | undefined) {
	if (!locals.user) {
		throw redirect(303, '/login');
	}
	if (locals.user.twoFactorEnabled !== true) {
		throw redirect(303, '/2fa/setup');
	}
	if (!platform?.env?.DB) {
		return {
			error: fail(503, { error: 'Database service unavailable.' }) as ReturnType<typeof fail>
		};
	}
	return { user: locals.user, db: getDb(platform.env.DB) };
}

async function parseForm(request: Request) {
	try {
		return { data: await request.formData() };
	} catch {
		return { error: fail(400, { error: 'Invalid form submission.' }) };
	}
}

export const load: PageServerLoad = async ({ parent, platform, url }) => {
	if (!platform?.env?.DB) {
		throw error(503, 'Database service unavailable');
	}

	const { user, companies, activeCompany } = await parent();
	const parsedOcr = v.safeParse(OcrAuditFilterSchema, {
		ocrStatus: url.searchParams.get('ocrStatus') ?? 'all',
		ocrPage: url.searchParams.get('ocrPage') ?? 1
	});

	const ocrStatus = parsedOcr.success ? parsedOcr.output.ocrStatus : 'all';
	const requestedOcrPage = parsedOcr.success ? parsedOcr.output.ocrPage : 1;

	const db = getDb(platform.env.DB);
	const ocrWhereClause =
		ocrStatus === 'all'
			? eq(ocrAccuracyLogTable.companyId, activeCompany.id)
			: and(
					eq(ocrAccuracyLogTable.companyId, activeCompany.id),
					eq(ocrAccuracyLogTable.status, ocrStatus)
				);

	const [categories, memberRows, paymentAccounts, statsRows, ocrCountRows] = await Promise.all([
		db
			.select()
			.from(categoryTable)
			.where(eq(categoryTable.companyId, activeCompany.id))
			.orderBy(asc(categoryTable.name)),
		activeCompany.isPersonal
			? Promise.resolve([])
			: db
					.select({
						id: companyMemberTable.id,
						userId: companyMemberTable.userId,
						role: companyMemberTable.role,
						canManageCategories: companyMemberTable.canManageCategories,
						userName: userTable.name,
						userEmail: userTable.email
					})
					.from(companyMemberTable)
					.innerJoin(userTable, eq(companyMemberTable.userId, userTable.id))
					.where(eq(companyMemberTable.companyId, activeCompany.id)),
		db
			.select()
			.from(paymentAccountTable)
			.where(eq(paymentAccountTable.companyId, activeCompany.id))
			.orderBy(desc(paymentAccountTable.isDefault), asc(paymentAccountTable.createdAt)),
		db
			.select({
				totalScans: sql<number>`count(*)`,
				fullSuccessCount: sql<number>`coalesce(sum(case when ${ocrAccuracyLogTable.status} = 'full_success' then 1 else 0 end), 0)`,
				partialFailCount: sql<number>`coalesce(sum(case when ${ocrAccuracyLogTable.status} = 'partial_fail' then 1 else 0 end), 0)`,
				totalFailCount: sql<number>`coalesce(sum(case when ${ocrAccuracyLogTable.status} = 'total_fail' then 1 else 0 end), 0)`,
				vendorCorrect: sql<number>`coalesce(sum(case when ${ocrAccuracyLogTable.vendorChanged} = 0 then 1 else 0 end), 0)`,
				amountCorrect: sql<number>`coalesce(sum(case when ${ocrAccuracyLogTable.amountChanged} = 0 then 1 else 0 end), 0)`,
				dateCorrect: sql<number>`coalesce(sum(case when ${ocrAccuracyLogTable.dateChanged} = 0 then 1 else 0 end), 0)`,
				categoryCorrect: sql<number>`coalesce(sum(case when ${ocrAccuracyLogTable.categoryChanged} = 0 then 1 else 0 end), 0)`
			})
			.from(ocrAccuracyLogTable)
			.where(eq(ocrAccuracyLogTable.companyId, activeCompany.id)),
		db
			.select({ count: sql<number>`count(*)` })
			.from(ocrAccuracyLogTable)
			.where(ocrWhereClause)
	]);

	const members = memberRows.map((m) => ({
		...m,
		canManageCategories: Boolean(m.canManageCategories)
	}));

	const statsRow = statsRows[0];
	const totalScans = Number(statsRow?.totalScans ?? 0);
	const fullSuccessCount = Number(statsRow?.fullSuccessCount ?? 0);
	const partialFailCount = Number(statsRow?.partialFailCount ?? 0);
	const totalFailCount = Number(statsRow?.totalFailCount ?? 0);
	const pct = (n: number) => (totalScans > 0 ? Math.round((n / totalScans) * 100) : 0);

	const ocrStats = {
		totalScans,
		fullSuccessCount,
		fullSuccessRate: pct(fullSuccessCount),
		partialFailCount,
		partialFailRate: pct(partialFailCount),
		totalFailCount,
		totalFailRate: pct(totalFailCount),
		vendorAccuracyRate: pct(Number(statsRow?.vendorCorrect ?? 0)),
		amountAccuracyRate: pct(Number(statsRow?.amountCorrect ?? 0)),
		dateAccuracyRate: pct(Number(statsRow?.dateCorrect ?? 0)),
		categoryAccuracyRate: pct(Number(statsRow?.categoryCorrect ?? 0))
	};

	const ocrTotalCount = Number(ocrCountRows[0]?.count ?? 0);
	const ocrTotalPages = Math.max(1, Math.ceil(ocrTotalCount / OCR_PAGE_SIZE));
	const effectiveOcrPage = Math.min(requestedOcrPage, ocrTotalPages);

	const ocrLogsRaw =
		ocrTotalCount === 0
			? []
			: await db
					.select()
					.from(ocrAccuracyLogTable)
					.where(ocrWhereClause)
					.orderBy(desc(ocrAccuracyLogTable.createdAt))
					.limit(OCR_PAGE_SIZE)
					.offset((effectiveOcrPage - 1) * OCR_PAGE_SIZE);

	const categoryMap = new Map(categories.map((c) => [c.id, c.name]));

	const ocrLogs = ocrLogsRaw.map((log) => {
		let categoryExtractedName = 'None';
		if (log.categoryExtractedId) {
			categoryExtractedName = categoryMap.get(log.categoryExtractedId) || 'Unknown Category';
		} else if (log.rawOcrPayload) {
			try {
				const parsed = JSON.parse(log.rawOcrPayload) as { suggestedCategory?: unknown };
				if (typeof parsed.suggestedCategory === 'string') {
					categoryExtractedName = parsed.suggestedCategory;
				}
			} catch {
				// Ignore non-JSON payloads
			}
		}

		return {
			...log,
			categoryExtractedName,
			categoryFinalName: categoryMap.get(log.categoryFinalId) || 'Unknown Category'
		};
	});

	return {
		user,
		companies,
		activeCompany,
		categories,
		members,
		paymentAccounts,
		ocrLogs,
		ocrStats,
		ocrPagination: {
			page: effectiveOcrPage,
			pageSize: OCR_PAGE_SIZE,
			totalCount: ocrTotalCount,
			totalPages: ocrTotalPages,
			status: ocrStatus
		}
	};
};

export const actions: Actions = {
	updateCycleStartDay: async ({ request, locals, platform }) => {
		const authCtx = requireAuthedDb(locals, platform);
		if (authCtx.error) return authCtx.error;
		const formRes = await parseForm(request);
		if (formRes.error) return formRes.error;

		const parsed = v.safeParse(CycleDaySchema, {
			monthStartDay: formRes.data.get('monthStartDay')
		});
		if (!parsed.success) {
			return fail(400, { error: parsed.issues[0]?.message ?? 'Invalid billing cycle day.' });
		}

		await authCtx.db
			.update(userTable)
			.set({ monthStartDay: parsed.output.monthStartDay, updatedAt: new Date() })
			.where(eq(userTable.id, authCtx.user.id));

		return { success: true, monthStartDay: parsed.output.monthStartDay };
	},

	setDefaultCompany: async ({ request, locals, platform }) => {
		const authCtx = requireAuthedDb(locals, platform);
		if (authCtx.error) return authCtx.error;
		const formRes = await parseForm(request);
		if (formRes.error) return formRes.error;

		const parsed = v.safeParse(DefaultCompanySchema, {
			companyId: String(formRes.data.get('companyId') ?? '').trim()
		});
		if (!parsed.success) {
			return fail(400, { error: 'Valid company ID is required.' });
		}

		const { companyId } = parsed.output;
		if (!(await hasCompanyAccess(authCtx.db, authCtx.user.id, companyId))) {
			return fail(403, { error: 'You do not have access to this company.' });
		}

		await authCtx.db
			.update(userTable)
			.set({ defaultCompanyId: companyId, updatedAt: new Date() })
			.where(eq(userTable.id, authCtx.user.id));

		return { success: true, defaultCompanyId: companyId };
	},

	createCompany: async ({ request, locals, platform }) => {
		const authCtx = requireAuthedDb(locals, platform);
		if (authCtx.error) return authCtx.error;
		const formRes = await parseForm(request);
		if (formRes.error) return formRes.error;

		const parsed = v.safeParse(CreateCompanySchema, {
			name: String(formRes.data.get('name') ?? '')
		});
		if (!parsed.success) {
			return fail(400, { error: parsed.issues[0]?.message ?? 'Invalid company name.' });
		}

		const { companyId } = await seedBusinessCompany(
			authCtx.db,
			authCtx.user.id,
			parsed.output.name
		);

		return { success: true, companyId };
	},

	updateCompany: async ({ request, locals, platform }) => {
		const authCtx = requireAuthedDb(locals, platform);
		if (authCtx.error) return authCtx.error;
		const formRes = await parseForm(request);
		if (formRes.error) return formRes.error;

		const parsed = v.safeParse(UpdateCompanySchema, {
			id: String(formRes.data.get('id') ?? '').trim(),
			name: String(formRes.data.get('name') ?? '')
		});
		if (!parsed.success) {
			return fail(400, { error: parsed.issues[0]?.message ?? 'Invalid company details.' });
		}

		const { id: companyId, name } = parsed.output;
		if (!(await isCompanyOwner(authCtx.db, authCtx.user.id, companyId))) {
			return fail(403, { error: 'Only the company owner can rename this profile.' });
		}

		await authCtx.db.batch([
			authCtx.db
				.update(companyTable)
				.set({ name, updatedAt: new Date() })
				.where(eq(companyTable.id, companyId)),
			buildAuditLogInsert(authCtx.db, {
				actorUserId: authCtx.user.id,
				companyId,
				action: 'COMPANY_RENAMED',
				targetType: 'company',
				targetId: companyId,
				metadata: { name }
			})
		]);

		return { success: true };
	},

	deleteCompany: async ({ request, locals, platform, cookies }) => {
		const authCtx = requireAuthedDb(locals, platform);
		if (authCtx.error) return authCtx.error;
		const formRes = await parseForm(request);
		if (formRes.error) return formRes.error;

		const parsed = v.safeParse(DeleteCompanySchema, {
			id: String(formRes.data.get('id') ?? '').trim()
		});
		if (!parsed.success) {
			return fail(400, { error: 'Valid company ID is required.' });
		}

		const companyId = parsed.output.id;
		const [targetCompany] = await authCtx.db
			.select()
			.from(companyTable)
			.where(eq(companyTable.id, companyId))
			.limit(1);

		if (!targetCompany) {
			return fail(404, { error: 'Company profile not found.' });
		}
		if (targetCompany.ownerUserId !== authCtx.user.id) {
			return fail(403, { error: 'Only the company owner can delete this profile.' });
		}
		if (targetCompany.isPersonal) {
			return fail(400, { error: 'Cannot delete your primary Personal profile.' });
		}

		if (!platform?.env?.RECEIPTS_BUCKET) {
			return fail(503, { error: 'Receipt storage service unavailable.' });
		}

		await authCtx.db.batch([
			authCtx.db
				.update(userTable)
				.set({ defaultCompanyId: null, updatedAt: new Date() })
				.where(eq(userTable.defaultCompanyId, companyId)),
			authCtx.db.delete(companyTable).where(eq(companyTable.id, companyId)),
			buildAuditLogInsert(authCtx.db, {
				actorUserId: authCtx.user.id,
				companyId: null,
				action: 'COMPANY_DELETED',
				targetType: 'company',
				targetId: companyId,
				metadata: { name: targetCompany.name }
			})
		]);

		await deleteCompanyReceiptsFromR2(platform.env.RECEIPTS_BUCKET, companyId).catch((err) =>
			console.error('R2 purge after company deletion failed:', err)
		);

		if (cookies.get('brickwork_active_company') === companyId) {
			cookies.delete('brickwork_active_company', { path: '/' });
		}

		return { success: true, deletedCompanyId: companyId };
	},

	addMember: async ({ request, locals, platform }) => {
		const authCtx = requireAuthedDb(locals, platform);
		if (authCtx.error) return authCtx.error;
		const formRes = await parseForm(request);
		if (formRes.error) return formRes.error;

		const canManageRaw = formRes.data.get('canManageCategories');
		const parsed = v.safeParse(InviteMemberSchema, {
			companyId: String(formRes.data.get('companyId') ?? '').trim(),
			email: String(formRes.data.get('email') ?? ''),
			canManageCategories: canManageRaw === 'true' || canManageRaw === 'on'
		});
		if (!parsed.success) {
			return fail(400, { error: parsed.issues[0]?.message ?? 'Invalid member details.' });
		}

		const { companyId, email, canManageCategories } = parsed.output;
		const [targetCompany] = await authCtx.db
			.select()
			.from(companyTable)
			.where(eq(companyTable.id, companyId))
			.limit(1);

		if (!targetCompany || targetCompany.ownerUserId !== authCtx.user.id) {
			return fail(403, { error: 'Only the company owner can invite members.' });
		}
		if (targetCompany.isPersonal) {
			return fail(400, { error: 'Personal profiles cannot have team members.' });
		}

		const [invitedUser] = await authCtx.db
			.select({ id: userTable.id, email: userTable.email })
			.from(userTable)
			.where(eq(userTable.email, email))
			.limit(1);

		if (!invitedUser) {
			return fail(404, { error: 'No registered Brickwork account found with that email.' });
		}
		if (invitedUser.id === authCtx.user.id) {
			return fail(400, { error: 'You are already the owner of this company.' });
		}

		const [existingMember] = await authCtx.db
			.select({ id: companyMemberTable.id })
			.from(companyMemberTable)
			.where(
				and(
					eq(companyMemberTable.companyId, companyId),
					eq(companyMemberTable.userId, invitedUser.id)
				)
			)
			.limit(1);

		if (existingMember) {
			return fail(409, { error: 'This user is already a member of this company.' });
		}

		const memberId = crypto.randomUUID();
		await authCtx.db.batch([
			authCtx.db.insert(companyMemberTable).values({
				id: memberId,
				companyId,
				userId: invitedUser.id,
				role: 'member',
				canManageCategories
			}),
			buildAuditLogInsert(authCtx.db, {
				actorUserId: authCtx.user.id,
				companyId,
				action: 'MEMBER_ADDED',
				targetType: 'company_member',
				targetId: memberId,
				metadata: { canManageCategories }
			})
		]);

		return { success: true };
	},

	toggleMemberCategoryPermission: async ({ request, locals, platform }) => {
		const authCtx = requireAuthedDb(locals, platform);
		if (authCtx.error) return authCtx.error;
		const formRes = await parseForm(request);
		if (formRes.error) return formRes.error;

		const canManageRaw = formRes.data.get('canManageCategories');
		const parsed = v.safeParse(UpdateMemberSchema, {
			companyId: String(formRes.data.get('companyId') ?? '').trim(),
			memberId: String(formRes.data.get('memberId') ?? '').trim(),
			canManageCategories: canManageRaw === 'true' || canManageRaw === 'on'
		});
		if (!parsed.success) {
			return fail(400, { error: 'Invalid member permission request.' });
		}

		const { companyId, memberId, canManageCategories } = parsed.output;
		if (!(await isCompanyOwner(authCtx.db, authCtx.user.id, companyId))) {
			return fail(403, { error: 'Only the company owner can update member permissions.' });
		}

		const [memberRow] = await authCtx.db
			.select({ id: companyMemberTable.id })
			.from(companyMemberTable)
			.where(and(eq(companyMemberTable.id, memberId), eq(companyMemberTable.companyId, companyId)))
			.limit(1);

		if (!memberRow) {
			return fail(404, { error: 'Company member not found.' });
		}

		await authCtx.db.batch([
			authCtx.db
				.update(companyMemberTable)
				.set({ canManageCategories })
				.where(eq(companyMemberTable.id, memberId)),
			buildAuditLogInsert(authCtx.db, {
				actorUserId: authCtx.user.id,
				companyId,
				action: 'MEMBER_UPDATED',
				targetType: 'company_member',
				targetId: memberId,
				metadata: { canManageCategories }
			})
		]);

		return { success: true };
	},

	removeMember: async ({ request, locals, platform }) => {
		const authCtx = requireAuthedDb(locals, platform);
		if (authCtx.error) return authCtx.error;
		const formRes = await parseForm(request);
		if (formRes.error) return formRes.error;

		const parsed = v.safeParse(RemoveMemberSchema, {
			companyId: String(formRes.data.get('companyId') ?? '').trim(),
			memberId: String(formRes.data.get('memberId') ?? '').trim()
		});
		if (!parsed.success) {
			return fail(400, { error: 'Valid company and member IDs are required.' });
		}

		const { companyId, memberId } = parsed.output;
		if (!(await isCompanyOwner(authCtx.db, authCtx.user.id, companyId))) {
			return fail(403, { error: 'Only the company owner can remove members.' });
		}

		const [memberRow] = await authCtx.db
			.select({ id: companyMemberTable.id })
			.from(companyMemberTable)
			.where(and(eq(companyMemberTable.id, memberId), eq(companyMemberTable.companyId, companyId)))
			.limit(1);

		if (!memberRow) {
			return fail(404, { error: 'Company member not found.' });
		}

		await authCtx.db.batch([
			authCtx.db.delete(companyMemberTable).where(eq(companyMemberTable.id, memberId)),
			buildAuditLogInsert(authCtx.db, {
				actorUserId: authCtx.user.id,
				companyId,
				action: 'MEMBER_REMOVED',
				targetType: 'company_member',
				targetId: memberId
			})
		]);

		return { success: true };
	},

	createCategory: async ({ request, locals, platform }) => {
		const authCtx = requireAuthedDb(locals, platform);
		if (authCtx.error) return authCtx.error;
		const formRes = await parseForm(request);
		if (formRes.error) return formRes.error;

		const parsed = v.safeParse(CreateCategorySchema, {
			companyId: String(formRes.data.get('companyId') ?? '').trim(),
			name: String(formRes.data.get('name') ?? ''),
			monthlyTargetCents: formRes.data.get('monthlyTargetCents'),
			colorHex: String(formRes.data.get('colorHex') ?? '#0B2240').trim()
		});
		if (!parsed.success) {
			return fail(400, { error: parsed.issues[0]?.message ?? 'Invalid category details.' });
		}

		const { companyId, name, monthlyTargetCents, colorHex } = parsed.output;
		if (!(await checkCanManageCategories(authCtx.db, companyId, authCtx.user.id))) {
			return fail(403, { error: 'You do not have permission to manage categories.' });
		}

		const categoryId = crypto.randomUUID();
		await authCtx.db.batch([
			authCtx.db.insert(categoryTable).values({
				id: categoryId,
				companyId,
				name,
				monthlyTargetCents,
				colorHex
			}),
			buildAuditLogInsert(authCtx.db, {
				actorUserId: authCtx.user.id,
				companyId,
				action: 'CATEGORY_CREATED',
				targetType: 'category',
				targetId: categoryId,
				metadata: { name, monthlyTargetCents }
			})
		]);

		return { success: true, categoryId };
	},

	updateCategory: async ({ request, locals, platform }) => {
		const authCtx = requireAuthedDb(locals, platform);
		if (authCtx.error) return authCtx.error;
		const formRes = await parseForm(request);
		if (formRes.error) return formRes.error;

		const parsed = v.safeParse(UpdateCategorySchema, {
			id: String(formRes.data.get('id') ?? '').trim(),
			companyId: String(formRes.data.get('companyId') ?? '').trim(),
			name: String(formRes.data.get('name') ?? ''),
			monthlyTargetCents: formRes.data.get('monthlyTargetCents'),
			colorHex: String(formRes.data.get('colorHex') ?? '#0B2240').trim()
		});
		if (!parsed.success) {
			return fail(400, { error: parsed.issues[0]?.message ?? 'Invalid category details.' });
		}

		const { id: categoryId, companyId, name, monthlyTargetCents, colorHex } = parsed.output;
		if (!(await checkCanManageCategories(authCtx.db, companyId, authCtx.user.id))) {
			return fail(403, { error: 'You do not have permission to manage categories.' });
		}

		const [existing] = await authCtx.db
			.select({ id: categoryTable.id })
			.from(categoryTable)
			.where(and(eq(categoryTable.id, categoryId), eq(categoryTable.companyId, companyId)))
			.limit(1);

		if (!existing) {
			return fail(404, { error: 'Category not found for this company.' });
		}

		await authCtx.db.batch([
			authCtx.db
				.update(categoryTable)
				.set({ name, monthlyTargetCents, colorHex, updatedAt: new Date() })
				.where(eq(categoryTable.id, categoryId)),
			buildAuditLogInsert(authCtx.db, {
				actorUserId: authCtx.user.id,
				companyId,
				action: 'CATEGORY_UPDATED',
				targetType: 'category',
				targetId: categoryId,
				metadata: { name, monthlyTargetCents }
			})
		]);

		return { success: true };
	},

	deleteCategory: async ({ request, locals, platform }) => {
		const authCtx = requireAuthedDb(locals, platform);
		if (authCtx.error) return authCtx.error;
		const formRes = await parseForm(request);
		if (formRes.error) return formRes.error;

		const parsed = v.safeParse(DeleteCategorySchema, {
			id: String(formRes.data.get('id') ?? '').trim(),
			companyId: String(formRes.data.get('companyId') ?? '').trim()
		});
		if (!parsed.success) {
			return fail(400, { error: 'Valid category and company IDs are required.' });
		}

		const { id: categoryId, companyId } = parsed.output;
		if (!(await checkCanManageCategories(authCtx.db, companyId, authCtx.user.id))) {
			return fail(403, { error: 'You do not have permission to delete categories.' });
		}

		const [existing] = await authCtx.db
			.select({ id: categoryTable.id, name: categoryTable.name })
			.from(categoryTable)
			.where(and(eq(categoryTable.id, categoryId), eq(categoryTable.companyId, companyId)))
			.limit(1);

		if (!existing) {
			return fail(404, { error: 'Category not found for this company.' });
		}

		const [usageRow] = await authCtx.db
			.select({ count: sql<number>`count(*)` })
			.from(expenseTable)
			.where(eq(expenseTable.categoryId, categoryId));

		if (Number(usageRow?.count ?? 0) > 0) {
			return fail(409, {
				error: 'Cannot delete a category that has recorded expenses. Reassign them first.'
			});
		}

		try {
			await authCtx.db.batch([
				authCtx.db.delete(categoryTable).where(eq(categoryTable.id, categoryId)),
				buildAuditLogInsert(authCtx.db, {
					actorUserId: authCtx.user.id,
					companyId,
					action: 'CATEGORY_DELETED',
					targetType: 'category',
					targetId: categoryId,
					metadata: { name: existing.name }
				})
			]);
		} catch (err) {
			const message = err instanceof Error ? err.message : '';
			if (/FOREIGN KEY|constraint/i.test(message)) {
				return fail(409, {
					error: 'Cannot delete a category that has recorded expenses. Reassign them first.'
				});
			}
			throw err;
		}

		return { success: true };
	},

	createPaymentAccount: async ({ request, locals, platform }) => {
		const authCtx = requireAuthedDb(locals, platform);
		if (authCtx.error) return authCtx.error;
		const formRes = await parseForm(request);
		if (formRes.error) return formRes.error;

		const isDefaultRaw = formRes.data.get('isDefault');
		const parsed = v.safeParse(CreateCardSchema, {
			companyId: String(formRes.data.get('companyId') ?? '').trim(),
			name: String(formRes.data.get('name') ?? ''),
			cardNumber: formRes.data.get('cardNumber'),
			isDefault: isDefaultRaw === 'true' || isDefaultRaw === 'on'
		});
		if (!parsed.success) {
			return fail(400, { error: parsed.issues[0]?.message ?? 'Invalid payment account details.' });
		}

		const { companyId, name, cardNumber, isDefault } = parsed.output;
		if (!(await hasCompanyAccess(authCtx.db, authCtx.user.id, companyId))) {
			return fail(403, { error: 'You do not have access to this company.' });
		}

		const accountId = crypto.randomUUID();
		const insertOp = authCtx.db.insert(paymentAccountTable).values({
			id: accountId,
			companyId,
			name,
			cardNumber,
			isDefault
		});

		if (isDefault) {
			await authCtx.db.batch([
				authCtx.db
					.update(paymentAccountTable)
					.set({ isDefault: false, updatedAt: new Date() })
					.where(eq(paymentAccountTable.companyId, companyId)),
				insertOp
			]);
		} else {
			await insertOp;
		}

		return { success: true, accountId };
	},

	updatePaymentAccount: async ({ request, locals, platform }) => {
		const authCtx = requireAuthedDb(locals, platform);
		if (authCtx.error) return authCtx.error;
		const formRes = await parseForm(request);
		if (formRes.error) return formRes.error;

		const isDefaultRaw = formRes.data.get('isDefault');
		const parsed = v.safeParse(UpdateCardSchema, {
			id: String(formRes.data.get('id') ?? '').trim(),
			companyId: String(formRes.data.get('companyId') ?? '').trim(),
			name: String(formRes.data.get('name') ?? ''),
			cardNumber: formRes.data.get('cardNumber'),
			isDefault: isDefaultRaw === 'true' || isDefaultRaw === 'on'
		});
		if (!parsed.success) {
			return fail(400, { error: parsed.issues[0]?.message ?? 'Invalid payment account details.' });
		}

		const { id: accountId, companyId, name, cardNumber, isDefault } = parsed.output;
		if (!(await hasCompanyAccess(authCtx.db, authCtx.user.id, companyId))) {
			return fail(403, { error: 'You do not have access to this company.' });
		}

		const [existing] = await authCtx.db
			.select({ id: paymentAccountTable.id })
			.from(paymentAccountTable)
			.where(
				and(eq(paymentAccountTable.id, accountId), eq(paymentAccountTable.companyId, companyId))
			)
			.limit(1);

		if (!existing) {
			return fail(404, { error: 'Payment account not found for this company.' });
		}

		const updateOp = authCtx.db
			.update(paymentAccountTable)
			.set({ name, cardNumber, isDefault, updatedAt: new Date() })
			.where(eq(paymentAccountTable.id, accountId));

		if (isDefault) {
			await authCtx.db.batch([
				authCtx.db
					.update(paymentAccountTable)
					.set({ isDefault: false, updatedAt: new Date() })
					.where(eq(paymentAccountTable.companyId, companyId)),
				updateOp
			]);
		} else {
			await updateOp;
		}

		return { success: true };
	},

	setDefaultPaymentAccount: async ({ request, locals, platform }) => {
		const authCtx = requireAuthedDb(locals, platform);
		if (authCtx.error) return authCtx.error;
		const formRes = await parseForm(request);
		if (formRes.error) return formRes.error;

		const parsed = v.safeParse(SetDefaultCardSchema, {
			id: String(formRes.data.get('id') ?? '').trim(),
			companyId: String(formRes.data.get('companyId') ?? '').trim()
		});
		if (!parsed.success) {
			return fail(400, { error: 'Valid account and company IDs are required.' });
		}

		const { id: accountId, companyId } = parsed.output;
		if (!(await hasCompanyAccess(authCtx.db, authCtx.user.id, companyId))) {
			return fail(403, { error: 'You do not have access to this company.' });
		}

		const [existing] = await authCtx.db
			.select({ id: paymentAccountTable.id })
			.from(paymentAccountTable)
			.where(
				and(eq(paymentAccountTable.id, accountId), eq(paymentAccountTable.companyId, companyId))
			)
			.limit(1);

		if (!existing) {
			return fail(404, { error: 'Payment account not found for this company.' });
		}

		await authCtx.db.batch([
			authCtx.db
				.update(paymentAccountTable)
				.set({ isDefault: false, updatedAt: new Date() })
				.where(eq(paymentAccountTable.companyId, companyId)),
			authCtx.db
				.update(paymentAccountTable)
				.set({ isDefault: true, updatedAt: new Date() })
				.where(eq(paymentAccountTable.id, accountId))
		]);

		return { success: true };
	},

	deletePaymentAccount: async ({ request, locals, platform }) => {
		const authCtx = requireAuthedDb(locals, platform);
		if (authCtx.error) return authCtx.error;
		const formRes = await parseForm(request);
		if (formRes.error) return formRes.error;

		const parsed = v.safeParse(DeleteCardSchema, {
			id: String(formRes.data.get('id') ?? '').trim(),
			companyId: String(formRes.data.get('companyId') ?? '').trim()
		});
		if (!parsed.success) {
			return fail(400, { error: 'Valid account and company IDs are required.' });
		}

		const { id: accountId, companyId } = parsed.output;
		if (!(await hasCompanyAccess(authCtx.db, authCtx.user.id, companyId))) {
			return fail(403, { error: 'You do not have access to this company.' });
		}

		const [existing] = await authCtx.db
			.select({ id: paymentAccountTable.id })
			.from(paymentAccountTable)
			.where(
				and(eq(paymentAccountTable.id, accountId), eq(paymentAccountTable.companyId, companyId))
			)
			.limit(1);

		if (!existing) {
			return fail(404, { error: 'Payment account not found for this company.' });
		}

		await authCtx.db.delete(paymentAccountTable).where(eq(paymentAccountTable.id, accountId));
		return { success: true };
	}
};
