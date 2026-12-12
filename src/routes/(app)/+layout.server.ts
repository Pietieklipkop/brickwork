import { error, redirect } from '@sveltejs/kit';
import type { LayoutServerLoad } from './$types';
import { getDb } from '$lib/server/db';
import {
	user as userTable,
	company as companyTable,
	category as categoryTable,
	paymentAccount as paymentAccountTable,
	companyMember as companyMemberTable
} from '$lib/server/db/schema';
import { seedPersonalProfile } from '$lib/server/db/seed';
import { isLocalOrigin } from '$lib/server/turnstile';
import { eq } from 'drizzle-orm';

export const load: LayoutServerLoad = async ({ locals, platform, cookies, url }) => {
	if (!locals.user) {
		throw redirect(303, '/login');
	}
	if (locals.user.twoFactorEnabled !== true) {
		throw redirect(303, '/2fa/setup');
	}

	if (!platform?.env?.DB) {
		throw error(503, 'Database service unavailable');
	}

	const db = getDb(platform.env.DB);

	// Fetch updated user entity
	const [currentUser] = await db
		.select()
		.from(userTable)
		.where(eq(userTable.id, locals.user.id))
		.limit(1);

	// Fetch owned companies
	let ownedCompanies = await db
		.select()
		.from(companyTable)
		.where(eq(companyTable.ownerUserId, locals.user.id));

	// If no companies found, auto-seed default Personal profile
	if (ownedCompanies.length === 0) {
		await seedPersonalProfile(db, locals.user.id, currentUser?.monthStartDay ?? 1);
		ownedCompanies = await db
			.select()
			.from(companyTable)
			.where(eq(companyTable.ownerUserId, locals.user.id));
	}

	// Fetch companies where user is an invited member
	const memberCompanies = await db
		.select({
			company: companyTable,
			role: companyMemberTable.role,
			canManageCategories: companyMemberTable.canManageCategories
		})
		.from(companyMemberTable)
		.innerJoin(companyTable, eq(companyMemberTable.companyId, companyTable.id))
		.where(eq(companyMemberTable.userId, locals.user.id));

	// Merge into all available companies with permission flags, deduplicating by id (owner takes precedence)
	const companyMap = new Map<
		string,
		(typeof ownedCompanies)[number] & {
			isOwner: boolean;
			canManageCategories: boolean;
			role: 'owner' | 'member';
		}
	>();
	for (const c of ownedCompanies) {
		companyMap.set(c.id, {
			...c,
			isOwner: true,
			canManageCategories: true,
			role: 'owner'
		});
	}
	for (const m of memberCompanies) {
		if (!companyMap.has(m.company.id)) {
			companyMap.set(m.company.id, {
				...m.company,
				isOwner: false,
				canManageCategories: Boolean(m.canManageCategories),
				role: m.role === 'owner' ? 'owner' : 'member'
			});
		}
	}
	const allCompanies = Array.from(companyMap.values());

	// Resolve active company from cookie, or fallback to defaultCompanyId or first company
	const cookieCompanyId = cookies.get('brickwork_active_company');
	let activeCompany = allCompanies.find((c) => c.id === cookieCompanyId);

	if (!activeCompany && currentUser?.defaultCompanyId) {
		activeCompany = allCompanies.find((c) => c.id === currentUser.defaultCompanyId);
	}

	if (!activeCompany) {
		activeCompany = allCompanies[0];
	}

	if (!activeCompany) {
		throw error(500, 'Unable to initialize user profile');
	}

	// Ensure HttpOnly cookie reflects active company
	if (cookieCompanyId !== activeCompany.id) {
		cookies.set('brickwork_active_company', activeCompany.id, {
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
			secure: !isLocalOrigin(url.origin),
			maxAge: 60 * 60 * 24 * 365
		});
	}

	// Fetch active company categories and payment accounts in parallel
	const [categories, paymentAccounts] = await Promise.all([
		db.select().from(categoryTable).where(eq(categoryTable.companyId, activeCompany.id)),
		db.select().from(paymentAccountTable).where(eq(paymentAccountTable.companyId, activeCompany.id))
	]);

	return {
		user: currentUser ?? locals.user,
		companies: allCompanies.map((c) => ({
			id: c.id,
			name: c.name,
			isPersonal: c.isPersonal,
			isOwner: c.isOwner,
			canManageCategories: c.canManageCategories,
			role: c.role
		})),
		activeCompany: {
			id: activeCompany.id,
			name: activeCompany.name,
			isPersonal: activeCompany.isPersonal,
			isOwner: activeCompany.isOwner,
			canManageCategories: activeCompany.canManageCategories,
			role: activeCompany.role
		},
		categories,
		paymentAccounts
	};
};
