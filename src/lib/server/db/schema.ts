import { relations, sql } from 'drizzle-orm';
import { integer, sqliteTable, text, index, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { user } from './auth.schema';

// Re-export all authentication tables and relations
export * from './auth.schema';

/**
 * Company / Entity Table
 * Supports multiple entities per account, including personal expense profiles.
 * Authority: docs/DATABASE_SCHEMA.md Section 2 & docs/SPECIFICATION.md Section 3.3
 */
export const company = sqliteTable(
	'company',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		ownerUserId: text('owner_user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		isPersonal: integer('is_personal', { mode: 'boolean' }).notNull().default(false),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.$onUpdate(() => new Date())
			.notNull()
	},
	(table) => [index('company_owner_idx').on(table.ownerUserId)]
);

/**
 * Company Member / Collaborator Table
 * Allows company owners to add registered members to their company.
 * Members can view and add expenses; canManageCategories controls category & target editing rights.
 */
export const companyMember = sqliteTable(
	'company_member',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		companyId: text('company_id')
			.notNull()
			.references(() => company.id, { onDelete: 'cascade' }),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		role: text('role').notNull().default('member'),
		canManageCategories: integer('can_manage_categories', { mode: 'boolean' })
			.notNull()
			.default(false),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.$onUpdate(() => new Date())
			.notNull()
	},
	(table) => [
		uniqueIndex('company_member_unique_idx').on(table.companyId, table.userId),
		index('company_member_user_idx').on(table.userId),
		index('company_member_company_idx').on(table.companyId)
	]
);

/**
 * Spend Category Table
 * Configurable per company with monthly spend target in integer ZAR cents.
 */
export const category = sqliteTable(
	'category',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		companyId: text('company_id')
			.notNull()
			.references(() => company.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		monthlyTargetCents: integer('monthly_target_cents').notNull().default(0),
		colorHex: text('color_hex').notNull().default('#0B2240'),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.$onUpdate(() => new Date())
			.notNull()
	},
	(table) => [index('category_company_idx').on(table.companyId)]
);

/**
 * Payment Account Table
 * Payment methods (e.g. "Business Card", "Petty Cash") per company with default flag.
 */
export const paymentAccount = sqliteTable(
	'payment_account',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		companyId: text('company_id')
			.notNull()
			.references(() => company.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		cardNumber: text('card_number'), // Optional card digits/number for OCR detection & auto-matching
		isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.$onUpdate(() => new Date())
			.notNull()
	},
	(table) => [index('payment_account_company_idx').on(table.companyId)]
);

/**
 * Expense Records Table
 * Core financial ledger storing receipts and expenses in integer ZAR cents.
 * Dates are strictly YYYY-MM-DD in South African Standard Time (SAST, UTC+2).
 */
export const expense = sqliteTable(
	'expense',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'restrict' }),
		companyId: text('company_id')
			.notNull()
			.references(() => company.id, { onDelete: 'cascade' }),
		categoryId: text('category_id')
			.notNull()
			.references(() => category.id, { onDelete: 'restrict' }),
		accountId: text('account_id').references(() => paymentAccount.id, { onDelete: 'set null' }),
		vendorName: text('vendor_name').notNull(),
		amountCents: integer('amount_cents').notNull(), // Integer ZAR cents (e.g. 45280 = R 452.80)
		transactionDate: text('transaction_date').notNull(), // ISO YYYY-MM-DD in SAST
		receiptImageKey: text('receipt_image_key'), // Cloudflare R2 Object Key (Original photo)
		receiptSha256: text('receipt_sha256'), // SARS s29-32 integrity digest (DEC-001)
		ocrImageKey: text('ocr_image_key'), // Cloudflare R2 Object Key (Filtered/Enhanced OCR image)
		ocrSha256: text('ocr_sha256'), // SARS s29-32 integrity digest (DEC-001)
		rawAiExtraction: text('raw_ai_extraction'), // JSON snapshot of Workers AI OCR output
		notes: text('notes'),
		isReimbursable: integer('is_reimbursable', { mode: 'boolean' }).notNull().default(false),
		reimbursableCompanyId: text('reimbursable_company_id').references(() => company.id, {
			onDelete: 'set null'
		}),
		reimbursementStatus: text('reimbursement_status').notNull().default('none'), // 'none' | 'pending' | 'approved' | 'rejected' | 'settled'
		reimbursementReviewedBy: text('reimbursement_reviewed_by').references(() => user.id, {
			onDelete: 'set null'
		}),
		reimbursementReviewedAt: integer('reimbursement_reviewed_at', { mode: 'timestamp_ms' }),
		reimbursementNotes: text('reimbursement_notes'),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.$onUpdate(() => new Date())
			.notNull()
	},
	(table) => [
		index('idx_expense_company_date').on(table.companyId, table.transactionDate),
		index('idx_expense_category_date').on(table.categoryId, table.transactionDate),
		index('idx_expense_user_date').on(table.userId, table.transactionDate),
		index('idx_expense_account_id').on(table.accountId),
		index('idx_expense_reimbursable_company').on(
			table.reimbursableCompanyId,
			table.reimbursementStatus
		),
		index('idx_expense_reviewed_by').on(table.reimbursementReviewedBy)
	]
);

/**
 * Password Reset Token Table
 * Cryptographically secured 1-hour expiration tokens for password recovery.
 */
export const passwordResetToken = sqliteTable(
	'password_reset_token',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		tokenHash: text('token_hash').notNull().unique(),
		expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
		usedAt: integer('used_at', { mode: 'timestamp_ms' }),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.notNull()
	},
	(table) => [index('idx_password_reset_user').on(table.userId)]
);

// Relations Definitions
export const companyRelations = relations(company, ({ one, many }) => ({
	owner: one(user, {
		fields: [company.ownerUserId],
		references: [user.id]
	}),
	categories: many(category),
	paymentAccounts: many(paymentAccount),
	expenses: many(expense),
	members: many(companyMember)
}));

export const companyMemberRelations = relations(companyMember, ({ one }) => ({
	company: one(company, {
		fields: [companyMember.companyId],
		references: [company.id]
	}),
	user: one(user, {
		fields: [companyMember.userId],
		references: [user.id]
	})
}));

export const categoryRelations = relations(category, ({ one, many }) => ({
	company: one(company, {
		fields: [category.companyId],
		references: [company.id]
	}),
	expenses: many(expense)
}));

export const paymentAccountRelations = relations(paymentAccount, ({ one, many }) => ({
	company: one(company, {
		fields: [paymentAccount.companyId],
		references: [company.id]
	}),
	expenses: many(expense)
}));

export const expenseRelations = relations(expense, ({ one }) => ({
	user: one(user, {
		fields: [expense.userId],
		references: [user.id]
	}),
	company: one(company, {
		fields: [expense.companyId],
		references: [company.id]
	}),
	category: one(category, {
		fields: [expense.categoryId],
		references: [category.id]
	}),
	account: one(paymentAccount, {
		fields: [expense.accountId],
		references: [paymentAccount.id]
	}),
	reimbursableCompany: one(company, {
		fields: [expense.reimbursableCompanyId],
		references: [company.id]
	}),
	reviewer: one(user, {
		fields: [expense.reimbursementReviewedBy],
		references: [user.id]
	})
}));

export const passwordResetTokenRelations = relations(passwordResetToken, ({ one }) => ({
	user: one(user, {
		fields: [passwordResetToken.userId],
		references: [user.id]
	})
}));

/**
 * OCR Accuracy Log Table (AC-23)
 * Tracks user modifications to AI-extracted receipt fields for longitudinal accuracy auditing.
 */
export const ocrAccuracyLog = sqliteTable(
	'ocr_accuracy_log',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		expenseId: text('expense_id').references(() => expense.id, { onDelete: 'cascade' }),
		companyId: text('company_id')
			.notNull()
			.references(() => company.id, { onDelete: 'cascade' }),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		status: text('status').notNull(), // 'full_success' | 'partial_fail' | 'total_fail'
		fieldsChangedCount: integer('fields_changed_count').notNull(), // 0 to 4
		vendorExtracted: text('vendor_extracted'),
		vendorFinal: text('vendor_final').notNull(),
		vendorChanged: integer('vendor_changed', { mode: 'boolean' }).notNull(),
		amountExtractedCents: integer('amount_extracted_cents'),
		amountFinalCents: integer('amount_final_cents').notNull(),
		amountChanged: integer('amount_changed', { mode: 'boolean' }).notNull(),
		dateExtracted: text('date_extracted'),
		dateFinal: text('date_final').notNull(),
		dateChanged: integer('date_changed', { mode: 'boolean' }).notNull(),
		categoryExtractedId: text('category_extracted_id'),
		categoryFinalId: text('category_final_id').notNull(),
		categoryChanged: integer('category_changed', { mode: 'boolean' }).notNull(),
		rawOcrPayload: text('raw_ocr_payload'),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.notNull()
	},
	(table) => [
		index('idx_ocr_accuracy_company').on(table.companyId, table.createdAt),
		index('idx_ocr_accuracy_status').on(table.status),
		index('idx_ocr_accuracy_expense').on(table.expenseId),
		index('idx_ocr_accuracy_user').on(table.userId)
	]
);

export const ocrAccuracyLogRelations = relations(ocrAccuracyLog, ({ one }) => ({
	expense: one(expense, {
		fields: [ocrAccuracyLog.expenseId],
		references: [expense.id]
	}),
	company: one(company, {
		fields: [ocrAccuracyLog.companyId],
		references: [company.id]
	}),
	user: one(user, {
		fields: [ocrAccuracyLog.userId],
		references: [user.id]
	}),
	categoryFinal: one(category, {
		fields: [ocrAccuracyLog.categoryFinalId],
		references: [category.id]
	})
}));

/**
 * Append-Only ISMS Audit Log (ISO 27001 A.8 / A.10 — DEC-001)
 */
export const auditLog = sqliteTable(
	'audit_log',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		actorUserId: text('actor_user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'restrict' }),
		companyId: text('company_id').references(() => company.id, { onDelete: 'set null' }),
		action: text('action').notNull(),
		targetType: text('target_type').notNull(),
		targetId: text('target_id').notNull(),
		metadataJson: text('metadata_json'),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.notNull()
	},
	(table) => [
		index('idx_audit_log_company_time').on(table.companyId, table.createdAt),
		index('idx_audit_log_actor_time').on(table.actorUserId, table.createdAt)
	]
);

export const auditLogRelations = relations(auditLog, ({ one }) => ({
	actor: one(user, {
		fields: [auditLog.actorUserId],
		references: [user.id]
	}),
	company: one(company, {
		fields: [auditLog.companyId],
		references: [company.id]
	})
}));
