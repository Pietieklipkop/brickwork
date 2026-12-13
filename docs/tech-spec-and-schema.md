# Brickwork — Technical Specification & Database Schema

**Version:** 2.0.0  
**Status:** Drafted (Gate 2 Remediation Applied)  
**Upstream:** [prd.md](./prd.md), [user-stories-and-journeys.md](./user-stories-and-journeys.md), [ui-ux-design.md](./ui-ux-design.md)

---

## 1. Request Lifecycle Architecture

```mermaid
flowchart TD
    Client["Mobile PWA (Svelte 5 + Service Worker)"] -->|"HTTPS / TLS 1.3"| Edge["Cloudflare Worker (SvelteKit 2)"]
    Edge -->|"Static Assets"| Assets["ASSETS Binding"]
    Edge -->|"Auth / API Rate Check"| RL["Workers Rate Limiting (RATE_LIMITER_AUTH / OCR)"]
    Edge -->|"Session + TOTP 2FA"| Auth["Better Auth + twoFactor (D1)"]
    Edge -->|"DB.batch() / Queries"| D1[("Cloudflare D1 (SQLite)")]
    Edge -->|"Stream Upload / Download / Purge"| R2[("Cloudflare R2 (Private RECEIPTS_BUCKET)")]
    Edge -->|"Vision OCR (Base64 <= 2 MB, 15s timeout)"| AI["Workers AI (@cf/meta/llama-4-scout-17b-16e-instruct)"]
    Edge -->|"Password Reset"| Email["Cloudflare Email Send (EMAIL)"]
```

---

## 2. Cloudflare Bindings & Runtime Contract (`wrangler.jsonc`)

```jsonc
{
	"$schema": "./node_modules/wrangler/config-schema.json",
	"name": "brickwork",
	"compatibility_date": "2026-09-16",
	"compatibility_flags": ["nodejs_compat"],
	"main": ".svelte-kit/cloudflare/_worker.js",
	"assets": {
		"binding": "ASSETS",
		"directory": ".svelte-kit/cloudflare"
	},
	"observability": {
		"enabled": true
	},
	"workers_dev": false,
	"preview_urls": false,
	"routes": [
		{
			"pattern": "brickwork.dialogdev.net",
			"custom_domain": true
		}
	],
	"d1_databases": [
		{
			"binding": "DB",
			"database_name": "brickwork-db",
			"database_id": "e45e4c35-4001-4892-a31c-1a21d73acf54",
			"migrations_dir": "drizzle"
		}
	],
	"r2_buckets": [
		{
			"binding": "RECEIPTS_BUCKET",
			"bucket_name": "brickwork-receipts"
		}
	],
	"ai": {
		"binding": "AI"
	},
	"send_email": [
		{
			"name": "EMAIL",
			"remote": true
		}
	],
	"ratelimits": [
		{
			"name": "RATE_LIMITER_AUTH",
			"namespace_id": "1001",
			"simple": { "limit": 20, "period": 60 }
		},
		{
			"name": "RATE_LIMITER_OCR",
			"namespace_id": "1002",
			"simple": { "limit": 30, "period": 60 }
		}
	],
	"vars": {
		"APP_URL": "https://brickwork.dialogdev.net",
		"TIMEZONE": "Africa/Johannesburg",
		"PUBLIC_TURNSTILE_SITE_KEY": "0x4AAAAAAGr77JzWUnPxBIr-"
	}
}
```

### Workers Runtime Contract

- **Bindings & Secrets:** All runtime bindings (`DB`, `RECEIPTS_BUCKET`, `AI`, `EMAIL`, `RATE_LIMITER_AUTH`, `RATE_LIMITER_OCR`), `vars` (`APP_URL`, `TIMEZONE`), and Wrangler secrets (`BETTER_AUTH_SECRET`, `TURNSTILE_SECRET_KEY`) **MUST** be accessed via `event.platform.env.<BINDING>` (never `process.env`).
- **Node.js API Ban in App Code:** `wrangler.jsonc` sets `"compatibility_flags": ["nodejs_compat"]` because `better-auth` depends on `node:crypto` (scrypt hashing) and `AsyncLocalStorage`, while Brickwork application code (`src/`) **MUST** use pure Web Standards (`fetch`, `crypto.subtle`, `DigestStream`, `ReadableStream`) and never import Node.js built-ins directly.
- **Per-PoP Rate Limiting Caveat:** Cloudflare Workers `ratelimits` enforce thresholds per Cloudflare PoP location; therefore `RATE_LIMITER_AUTH` is paired with Cloudflare Turnstile and Better Auth's D1-backed 2FA account lockout for global abuse protection.

---

## 3. Drizzle ORM Database Schema (`src/lib/server/db/`)

### 3.1 Auth Schema (`src/lib/server/db/auth.schema.ts` — Better Auth + `twoFactor`)

```ts
import { relations, sql } from 'drizzle-orm';
import { integer, sqliteTable, text, index } from 'drizzle-orm/sqlite-core';

export const user = sqliteTable('user', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	email: text('email').notNull().unique(),
	emailVerified: integer('email_verified', { mode: 'boolean' }).default(false).notNull(),
	image: text('image'),
	role: text('role').default('main_member').notNull(),
	defaultCompanyId: text('default_company_id'),
	monthStartDay: integer('month_start_day').default(1).notNull(),
	twoFactorEnabled: integer('two_factor_enabled', { mode: 'boolean' }).default(false).notNull(),
	createdAt: integer('created_at', { mode: 'timestamp_ms' })
		.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
		.notNull(),
	updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
		.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
		.$onUpdate(() => new Date())
		.notNull()
});

export const session = sqliteTable(
	'session',
	{
		id: text('id').primaryKey(),
		expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
		token: text('token').notNull().unique(),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
			.$onUpdate(() => new Date())
			.notNull(),
		ipAddress: text('ip_address'),
		userAgent: text('user_agent'),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' })
	},
	(table) => [index('session_userId_idx').on(table.userId)]
);

export const account = sqliteTable(
	'account',
	{
		id: text('id').primaryKey(),
		accountId: text('account_id').notNull(),
		providerId: text('provider_id').notNull(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		accessToken: text('access_token'),
		refreshToken: text('refresh_token'),
		idToken: text('id_token'),
		accessTokenExpiresAt: integer('access_token_expires_at', { mode: 'timestamp_ms' }),
		refreshTokenExpiresAt: integer('refresh_token_expires_at', { mode: 'timestamp_ms' }),
		scope: text('scope'),
		password: text('password'),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
			.$onUpdate(() => new Date())
			.notNull()
	},
	(table) => [index('account_userId_idx').on(table.userId)]
);

export const verification = sqliteTable(
	'verification',
	{
		id: text('id').primaryKey(),
		identifier: text('identifier').notNull(),
		value: text('value').notNull(),
		expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
			.notNull(),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
			.$onUpdate(() => new Date())
			.notNull()
	},
	(table) => [index('verification_identifier_idx').on(table.identifier)]
);

export const twoFactor = sqliteTable(
	'two_factor',
	{
		id: text('id').primaryKey(),
		secret: text('secret').notNull(),
		backupCodes: text('backup_codes').notNull(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		verified: integer('verified', { mode: 'boolean' }).default(true).notNull(),
		failedVerificationCount: integer('failed_verification_count').default(0).notNull(),
		lockedUntil: integer('locked_until', { mode: 'timestamp_ms' })
	},
	(table) => [index('two_factor_userId_idx').on(table.userId)]
);

export const userRelations = relations(user, ({ many }) => ({
	sessions: many(session),
	accounts: many(account),
	twoFactors: many(twoFactor)
}));

export const twoFactorRelations = relations(twoFactor, ({ one }) => ({
	user: one(user, { fields: [twoFactor.userId], references: [user.id] })
}));
```

### 3.2 Application Schema (`src/lib/server/db/schema.ts`)

```ts
import { relations, sql } from 'drizzle-orm';
import { integer, sqliteTable, text, index, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { user } from './auth.schema';

export * from './auth.schema';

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
		cardNumber: text('card_number'),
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
		amountCents: integer('amount_cents').notNull(), // Integer ZAR cents (100 = R 1.00)
		transactionDate: text('transaction_date').notNull(), // YYYY-MM-DD in SAST (UTC+2)
		receiptImageKey: text('receipt_image_key'),
		receiptSha256: text('receipt_sha256'), // SARS s29-32 integrity digest (DEC-001)
		ocrImageKey: text('ocr_image_key'),
		ocrSha256: text('ocr_sha256'), // SARS s29-32 integrity digest (DEC-001)
		rawAiExtraction: text('raw_ai_extraction'),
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
		fieldsChangedCount: integer('fields_changed_count').notNull(),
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

export const companyRelations = relations(company, ({ one, many }) => ({
	owner: one(user, { fields: [company.ownerUserId], references: [user.id] }),
	categories: many(category),
	paymentAccounts: many(paymentAccount),
	expenses: many(expense),
	members: many(companyMember)
}));

export const companyMemberRelations = relations(companyMember, ({ one }) => ({
	company: one(company, { fields: [companyMember.companyId], references: [company.id] }),
	user: one(user, { fields: [companyMember.userId], references: [user.id] })
}));

export const categoryRelations = relations(category, ({ one, many }) => ({
	company: one(company, { fields: [category.companyId], references: [company.id] }),
	expenses: many(expense)
}));

export const paymentAccountRelations = relations(paymentAccount, ({ one, many }) => ({
	company: one(company, { fields: [paymentAccount.companyId], references: [company.id] }),
	expenses: many(expense)
}));

export const expenseRelations = relations(expense, ({ one }) => ({
	user: one(user, { fields: [expense.userId], references: [user.id] }),
	company: one(company, { fields: [expense.companyId], references: [company.id] }),
	category: one(category, { fields: [expense.categoryId], references: [category.id] }),
	account: one(paymentAccount, { fields: [expense.accountId], references: [paymentAccount.id] }),
	reimbursableCompany: one(company, {
		fields: [expense.reimbursableCompanyId],
		references: [company.id]
	}),
	reviewer: one(user, { fields: [expense.reimbursementReviewedBy], references: [user.id] })
}));

export const passwordResetTokenRelations = relations(passwordResetToken, ({ one }) => ({
	user: one(user, { fields: [passwordResetToken.userId], references: [user.id] })
}));

export const ocrAccuracyLogRelations = relations(ocrAccuracyLog, ({ one }) => ({
	expense: one(expense, { fields: [ocrAccuracyLog.expenseId], references: [expense.id] }),
	company: one(company, { fields: [ocrAccuracyLog.companyId], references: [company.id] }),
	user: one(user, { fields: [ocrAccuracyLog.userId], references: [user.id] }),
	categoryFinal: one(category, {
		fields: [ocrAccuracyLog.categoryFinalId],
		references: [category.id]
	})
}));

export const auditLogRelations = relations(auditLog, ({ one }) => ({
	actor: one(user, { fields: [auditLog.actorUserId], references: [user.id] }),
	company: one(company, { fields: [auditLog.companyId], references: [company.id] })
}));
```

---

## 4. Migrations & SAST Billing Cycle Algorithm

- **Migration Commands (`pnpm` exclusive):**
  - Generate SQL from schema changes: `pnpm db:generate` (`drizzle-kit generate`)
  - Apply to local D1: `pnpm db:migrate:local` (`wrangler d1 migrations apply DB --local`)
  - Seed local demo data: `pnpm db:seed:local` (`wrangler d1 execute DB --local --file=./scripts/seed_demo.sql`)
  - Apply to remote production D1 (only on explicit user authorization): `pnpm exec wrangler d1 migrations apply DB --remote`
- **Canonical SAST Cycle Math (`src/lib/domain/billing.ts`):**
  - Convert current UTC timestamp to SAST (`UTC+2`) via `Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg' })`.
  - Given `monthStartDay` (`1..28`), if `sastDay >= monthStartDay`, cycle starts `{year}-{month}-{monthStartDay}` and ends 1 day before next month's `monthStartDay`; otherwise starts previous month's `monthStartDay` and ends `{year}-{month}-{monthStartDay - 1}`.

---

## 5. R2 Streaming, SARS SHA-256 & Edge Reliability

- **Zero-Memory R2 Download Streaming (`GET /api/receipts/[...key]`):** Stream `object.body` directly into `new Response(object.body, { headers })` without buffering.
- **Zero-Memory R2 Upload + Streaming SHA-256 (`DEC-001`):**
  - Pipe `file.stream()` through `stream.tee()`: branch 1 pipes through `new FixedLengthStream(file.size)` into `RECEIPTS_BUCKET.put(key, fls.readable)` (since R2 `put()` requires a known-length stream), while branch 2 pipes into `new crypto.DigestStream('SHA-256')` to compute lowercase hex digests (`receiptSha256`, `ocrSha256`) without buffering full files in V8 heap.
  - Enforce server-side upload caps (`<= 5 MB` original, `<= 2 MB` OCR scan; client downscales/compresses prior to upload).
- **SAST Key Partitioning (`src/lib/server/storage.ts`):** Compute `{sastYYYY}/{sastMM}` in `Africa/Johannesburg` (`UTC+2`) so month-end 22:00–23:59 UTC transactions partition under the correct SAST tax month:
  `receipts/{companyId}/{sastYYYY}/{sastMM}/{expenseId}.{ext}` (and `-ocr.jpg`).
- **Workers AI `/api/extract` Memory & Timeout Safety:**
  - `Array.from(uint8Array)` and `[...uint8Array]` are **strictly prohibited** (preventing 8x V8 heap expansion / Error 1102).
  - Enforce a strict **`<= 2 MB`** server-side body size cap (reject `> 2 MB` with `413`).
  - Pass image to `@cf/meta/llama-4-scout-17b-16e-instruct` via multimodal `messages` (`content: [{ type: 'text', text }, { type: 'image_url', image_url: { url: dataUri } }]`) with `response_format: { type: 'json_object' }`.
  - Wrap `env.AI.run()` in a **`15000 ms`** `Promise.race` timeout guard so slow AI calls deterministically trigger `{ fallback: true }`.
- **D1 Atomicity, Compensating Rollback & Chunked Entity R2 Purge:**
  - All multi-table writes (`expense` + `ocr_accuracy_log` + `audit_log`; `company` + default `category` + `payment_account` + `audit_log`; `password_reset_token` + `account` + `session`) **MUST** use `env.DB.batch([...])`.
  - If `env.DB.batch([...])` fails after `RECEIPTS_BUCKET.put()`, execute a compensating `RECEIPTS_BUCKET.delete([receiptKey, ocrKey])` in the `catch` block so zero orphaned R2 objects remain.
  - On single expense deletion, execute `db.delete(expense)` `.returning(...)` + `audit_log` insert in `DB.batch()`, then purge `[receiptImageKey, ocrImageKey]` from R2.
  - On Business entity deletion, paginate `RECEIPTS_BUCKET.list({ prefix: \`receipts/${companyId}/\` })`and call`RECEIPTS_BUCKET.delete(chunk)`in batches of`<= 1,000` keys.
  - All list queries (`/expenses`, `/settings` OCR audit) must enforce bounded `LIMIT` pagination and bound `rawOcrPayload` / `rawAiExtraction` sizes to stay well under D1's 10 GB / 50 MB limits.

---

## 6. Deferred Technical Decisions

- **`DEF-002` / `DEF-003`:** No Cloudflare Queue consumer or bulk export stream is provisioned in `wrangler.jsonc` for v2.0; both can be added cleanly later without altering core D1 tables.
