/**
 * Personal Profile & Company Starter Seed Engine
 * Bootstraps initial personal profile, default categories, and default payment account atomically via db.batch().
 */

import { eq } from 'drizzle-orm';
import type { AppDatabase } from './index';
import { buildAuditLogInsert } from './audit';
import { company, category, paymentAccount, user } from './schema';

export interface StarterCategoryPreset {
	name: string;
	monthlyTargetCents: number;
	colorHex: string;
}

export const DEFAULT_STARTER_CATEGORIES: StarterCategoryPreset[] = [
	{ name: 'Groceries', monthlyTargetCents: 600_000, colorHex: '#10B981' }, // R 6,000
	{ name: 'Fuel & Transport', monthlyTargetCents: 350_000, colorHex: '#0284C7' }, // R 3,500
	{ name: 'Dining & Entertainment', monthlyTargetCents: 250_000, colorHex: '#F59E0B' }, // R 2,500
	{ name: 'Utilities & Home', monthlyTargetCents: 400_000, colorHex: '#8B5CF6' }, // R 4,000
	{ name: 'General / Ad Hoc', monthlyTargetCents: 150_000, colorHex: '#64748B' } // R 1,500
];

export const BUSINESS_STARTER_CATEGORIES: StarterCategoryPreset[] = [
	{ name: 'Office Supplies & Tech', monthlyTargetCents: 500_000, colorHex: '#0B2240' },
	{ name: 'Travel & Accommodation', monthlyTargetCents: 800_000, colorHex: '#0284C7' },
	{ name: 'Client Meals & Entertainment', monthlyTargetCents: 400_000, colorHex: '#F59E0B' },
	{ name: 'Software & Cloud Services', monthlyTargetCents: 600_000, colorHex: '#8B5CF6' },
	{ name: 'Professional Services & Legal', monthlyTargetCents: 750_000, colorHex: '#10B981' },
	{ name: 'General Business Expenses', monthlyTargetCents: 250_000, colorHex: '#64748B' }
];

function clampMonthStartDay(monthStartDay: number): number {
	return Number.isFinite(monthStartDay) ? Math.min(Math.max(Math.trunc(monthStartDay), 1), 28) : 1;
}

/**
 * Bootstraps a new user's default Personal Profile atomically with default categories,
 * default payment account, and ISMS audit_log entry.
 */
export async function seedPersonalProfile(
	db: AppDatabase,
	userId: string,
	monthStartDay: number = 1
): Promise<{ companyId: string }> {
	const personalCompanyId = crypto.randomUUID();
	const safeStartDay = clampMonthStartDay(monthStartDay);

	await db.batch([
		db.insert(company).values({
			id: personalCompanyId,
			ownerUserId: userId,
			name: 'Personal',
			isPersonal: true
		}),
		db.insert(category).values(
			DEFAULT_STARTER_CATEGORIES.map((cat) => ({
				id: crypto.randomUUID(),
				companyId: personalCompanyId,
				name: cat.name,
				monthlyTargetCents: cat.monthlyTargetCents,
				colorHex: cat.colorHex
			}))
		),
		db.insert(paymentAccount).values({
			id: crypto.randomUUID(),
			companyId: personalCompanyId,
			name: 'Default Card',
			isDefault: true
		}),
		db
			.update(user)
			.set({
				defaultCompanyId: personalCompanyId,
				monthStartDay: safeStartDay
			})
			.where(eq(user.id, userId)),
		buildAuditLogInsert(db, {
			actorUserId: userId,
			companyId: personalCompanyId,
			action: 'COMPANY_CREATED',
			targetType: 'company',
			targetId: personalCompanyId,
			metadata: { isPersonal: true, monthStartDay: safeStartDay }
		})
	]);

	return { companyId: personalCompanyId };
}

/**
 * Bootstraps a new registered Business entity atomically with standard business categories,
 * default payment account, and ISMS audit_log entry.
 */
export async function seedBusinessCompany(
	db: AppDatabase,
	userId: string,
	companyName: string
): Promise<{ companyId: string }> {
	const newCompanyId = crypto.randomUUID();

	await db.batch([
		db.insert(company).values({
			id: newCompanyId,
			ownerUserId: userId,
			name: companyName,
			isPersonal: false
		}),
		db.insert(category).values(
			BUSINESS_STARTER_CATEGORIES.map((cat) => ({
				id: crypto.randomUUID(),
				companyId: newCompanyId,
				name: cat.name,
				monthlyTargetCents: cat.monthlyTargetCents,
				colorHex: cat.colorHex
			}))
		),
		db.insert(paymentAccount).values({
			id: crypto.randomUUID(),
			companyId: newCompanyId,
			name: 'Business Account',
			isDefault: true
		}),
		buildAuditLogInsert(db, {
			actorUserId: userId,
			companyId: newCompanyId,
			action: 'COMPANY_CREATED',
			targetType: 'company',
			targetId: newCompanyId,
			metadata: { isPersonal: false, name: companyName }
		})
	]);

	return { companyId: newCompanyId };
}
