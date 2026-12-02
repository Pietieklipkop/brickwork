# Brickwork — Specification & Architecture Decision Register

This register tracks confirmed v2.0 architectural decisions (`DEC-XXX`) and deferred stakeholder/product questions (`DEF-XXX`) with safe working assumptions, risk assessments, and migration paths.

---

## 1. Confirmed v2.0 Decisions (`DEC-XXX`)

| ID          | Topic                                 | Confirmed Decision                                                                                                                                                                                                                                                                                                                                         | Impacted Docs                                                                                                 |
| :---------- | :------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------ |
| **DEC-001** | **SARS & ISMS Compliance**            | Implement SARS s29–32 SHA-256 receipt digests (`receipt_sha256`, `ocr_sha256`) persisted in D1 and append-only ISMS `audit_log` records, alongside POPIA EXIF stripping, private R2 streaming, and atomic D1+R2 deletion.                                                                                                                                  | `prd.md`, `tech-spec-and-schema.md`, `api-and-security.md`                                                    |
| **DEC-002** | **Mandatory TOTP 2FA**                | Enforce mandatory TOTP 2FA for all user accounts via Better Auth `twoFactor` plugin (with backup codes and account lockout). Users without `twoFactorEnabled` are gated to `/2fa/setup` before accessing `(app)` routes.                                                                                                                                   | `prd.md`, `user-stories-and-journeys.md`, `ui-ux-design.md`, `tech-spec-and-schema.md`, `api-and-security.md` |
| **DEC-003** | **Turnstile & Workers Rate Limiting** | Enforce Cloudflare Turnstile (`siteverify`) on public auth forms (`/login`, `/register`, `/forgot-password`, `/reset-password`) and Cloudflare Workers Rate Limiting bindings (`RATE_LIMITER_AUTH`, `RATE_LIMITER_OCR`) on auth endpoints and `/api/extract`.                                                                                              | `prd.md`, `tech-spec-and-schema.md`, `api-and-security.md`                                                    |
| **DEC-004** | **Company Owner Expense RBAC**        | Company owners (`company.ownerUserId === user.id`) can edit and delete any expense in their owned companies. Invited members can view all company expenses, create expenses, edit/delete their own expenses, and manage categories/targets only when `canManageCategories === true`.                                                                       | `prd.md`, `user-stories-and-journeys.md`, `api-and-security.md`                                               |
| **DEC-005** | **Reimbursement State Machine**       | Reimbursable personal expenses follow a deterministic lifecycle: `none` (non-reimbursable) or `pending` -> `approved` -> `settled`, with `pending` -> `rejected` -> `pending` (resubmission). Only the target business company's owner can approve, reject, or settle.                                                                                     | `prd.md`, `user-stories-and-journeys.md`, `ui-ux-design.md`, `tech-spec-and-schema.md`, `api-and-security.md` |
| **DEC-006** | **Linked Design & Compliance Docs**   | Retain `DESIGN_PRINCIPLES.md`, `DESIGN_TOKENS.md`, `COMPONENT_SPECS.md`, `LAYOUT_AND_ELEVATION.md`, `ENTERPRISE_SYSTEM_SPECIFICATION.md`, `RELEASE_GUIDELINES.md`, and `templates/COMPONENT_DOC_TEMPLATE.md` as linked reference documents indexed in `docs/README.md`, while folding `TEST_PLAN.md` into `user-stories-and-journeys.md` and `roadmap.md`. | `README.md`, `ui-ux-design.md`, `roadmap.md`                                                                  |
| **DEC-007** | **Schema Validation & Tooling**       | Enforce `valibot` schemas across all Form Actions, query params, and API endpoints; enforce `pnpm` exclusively across all scripts, CI, and documentation.                                                                                                                                                                                                  | `api-and-security.md`, `scaffolding-guide.md`, `AGENTS.md`                                                    |

---

## 2. Deferred Questions & Safe Working Assumptions (`DEF-XXX`)

### `DEF-001` — iOS Safari PWA Live Camera Support

- **Question:** Should live `MediaDevices` camera capture support iOS Safari in v2.0?
- **Decision:** **Deferred** (Android Chrome remains primary target for live viewfinder).
- **Safe Working Assumption:** `/capture` renders a dedicated drag-and-drop / file picker fallback (`<input type="file" accept="image/*">` without forced `capture="environment"`) so iOS Safari users can upload receipt photos/screenshots cleanly through the same homography, filter, and Workers AI pipeline.
- **Risk:** Low — iOS users tap 1 extra native photo-picker step instead of live auto-snap.
- **Migration Path:** Add iOS Safari `playsinline` / WebRTC constraint capability detection in `CameraViewfinder.svelte` when iOS QA devices are targeted.

### `DEF-002` — External Accounting Platform Integrations (Xero / QuickBooks)

- **Question:** Should Brickwork sync expenses directly to Xero or QuickBooks?
- **Decision:** **Deferred** to post-v2.0.
- **Safe Working Assumption:** All expenses are stored in D1 with canonical integer ZAR cents (`amount_cents`), SAST `YYYY-MM-DD` dates, category mappings, and private R2 voucher keys + SHA-256 hashes, making future OAuth/webhook adapters cleanly additive without schema rewrites.
- **Risk:** Low — zero coupling to external accounting APIs.
- **Migration Path:** Add an `integration_sync_log` table and Cloudflare Queue consumer for async export.

### `DEF-003` — Bulk Data Export (CSV / PDF / Excel)

- **Question:** Should users be able to export filtered expense ledgers and zipped vouchers?
- **Decision:** **Deferred** to post-v2.0.
- **Safe Working Assumption:** `/expenses` filter state (`company`, `from`, `to`, `vendor`, `category`, `reimbursementStatus`) is URL-parameterized and validated via Valibot, so a future `/api/expenses/export` endpoint can reuse the exact same query builder.
- **Risk:** Low.
- **Migration Path:** Stream CSV/ZIP responses using `ReadableStream` within Worker CPU/memory limits.

### `DEF-004` — Multi-Currency & Multi-Timezone Support

- **Question:** Should Brickwork support currencies other than ZAR or timezones other than SAST (`Africa/Johannesburg`, UTC+2)?
- **Decision:** **Deferred** to post-v2.0.
- **Safe Working Assumption:** All money columns use integer `*_cents` (ZAR) and all cycle/date math uses SAST (`UTC+2`). No floating-point currency values are persisted.
- **Risk:** Medium if internationalized later; mitigated by keeping currency/date helpers isolated in `src/lib/domain/`.
- **Migration Path:** Add `currency_code` (`CHAR(3)` default `'ZAR'`) and `iana_timezone` (`TEXT` default `'Africa/Johannesburg'`) columns when internationalizing.

### `DEF-005` — Push / Email Budget Threshold Notifications

- **Question:** Should users receive automated alerts when a category reaches 80% (`warning`) or 100% (`over`)?
- **Decision:** **Deferred** to post-v2.0.
- **Safe Working Assumption:** Thresholds (`<80%` normal, `80–99%` warning, `>=100%` over) are computed deterministically in `src/lib/domain/currency.ts` and displayed visually on `/dashboard`.
- **Risk:** Low.
- **Migration Path:** Trigger a Cloudflare Queue message or Email Send dispatch on expense creation when threshold state crosses `warning` or `over`.

### `DEF-006` — Read-Only `viewer` Collaborator Role

- **Question:** Should company owners be able to invite read-only `viewer` members (e.g. external bookkeepers)?
- **Decision:** **Deferred** to post-v2.0.
- **Safe Working Assumption:** `company_member.role` stores `'member'` with explicit capability flags (`can_manage_categories`), allowing `'viewer'` to be added as a role enum value later without altering table structure.
- **Risk:** Low.
- **Migration Path:** Add `'viewer'` to the `company_member.role` Valibot enum and guard `/capture` + mutation actions against `viewer`.
