# Brickwork — Product Requirements Document (PRD)

**Version:** 2.0.0  
**Status:** Drafted (Pending Spec Audit Verification)  
**Upstream:** [vision-and-validation.md](./vision-and-validation.md) | **Decisions:** [DECISION-REGISTER.md](./DECISION-REGISTER.md)

---

## 1. User Roles & Granular RBAC Matrix

Brickwork enforces multi-tenant isolation per `company` entity. Every user automatically owns a Personal profile (`isPersonal = true`) and may own or collaborate on Business entities (`isPersonal = false`).

| Capability                                            | Personal Owner | Business Owner (`company.ownerUserId === user.id`) | Invited Member (`canManageCategories = false`) | Invited Member (`canManageCategories = true`) |        Unauthenticated         |
| :---------------------------------------------------- | :------------: | :------------------------------------------------: | :--------------------------------------------: | :-------------------------------------------: | :----------------------------: |
| Register / Login / Reset Password                     |      N/A       |                        N/A                         |                      N/A                       |                      N/A                      | Yes (Turnstile + Rate Limited) |
| Enroll / Verify Mandatory TOTP 2FA                    |      Yes       |                        Yes                         |                      Yes                       |                      Yes                      |     Verify challenge only      |
| View Dashboard & Cycle Metrics                        |  Own Personal  |                   Owned Business                   |                Joined Business                 |                Joined Business                |               No               |
| Capture / Upload Receipt & Save Expense               |  Own Personal  |                   Owned Business                   |                Joined Business                 |                Joined Business                |               No               |
| Edit / Delete Own Expenses + R2 Purge                 |      Yes       |                        Yes                         |                      Yes                       |                      Yes                      |               No               |
| Edit / Delete **Any Member's** Expense (`DEC-004`)    |      N/A       |                      **Yes**                       |                       No                       |                      No                       |               No               |
| Flag Personal Expense as Reimbursable                 |      Yes       |                        N/A                         |                      N/A                       |                      N/A                      |               No               |
| Approve / Reject / Settle Reimbursements (`DEC-005`)  |      N/A       |           **Yes (Target Company Owner)**           |                       No                       |                      No                       |               No               |
| Create / Rename / Delete Business Entities            |      Yes       |                     Yes (Own)                      |                       No                       |                      No                       |               No               |
| Manage Company Members & `canManageCategories`        |      N/A       |                        Yes                         |                       No                       |                      No                       |               No               |
| Create / Edit / Delete Categories & ZAR Targets       |      Yes       |                        Yes                         |                 No (Read-only)                 |                    **Yes**                    |               No               |
| Manage Payment Cards / Accounts & Default Card        |      Yes       |                        Yes                         |                       No                       |                      No                       |               No               |
| View OCR Accuracy Audit Logs (`/settings`)            |      Yes       |                        Yes                         |              Yes (Company-scoped)              |             Yes (Company-scoped)              |               No               |
| Stream Private Receipt Vouchers (`/api/receipts/...`) |  Own Personal  |                   Owned Business                   |                Joined Business                 |                Joined Business                |               No               |

---

## 2. Entity State Machines & Lifecycle Models

### 2.1 Reimbursement Lifecycle (`expense.reimbursementStatus` — `DEC-005`)

```mermaid
stateDiagram-v2
    [*] --> none: Non-reimbursable expense
    [*] --> pending: Personal expense flagged isReimbursable=true
    pending --> approved: Target company owner approves
    pending --> rejected: Target company owner rejects (notes required)
    pending --> none: Submitter cancels pending claim
    rejected --> pending: Submitter edits & resubmits
    approved --> settled: Target company owner marks settled
```

- **Transition Guards:**
  - `[*] -> pending`: Allowed only when active entity `isPersonal === true`, `reimbursableCompanyId` is a valid business entity the user has access to (`hasCompanyAccess`), and `reimbursableCompany.isPersonal === false`.
  - `pending -> approved` / `pending -> rejected` / `approved -> settled`: Allowed **only** if `actor.id === targetCompany.ownerUserId`. Rejection requires non-empty `reimbursementNotes`.
  - `rejected -> pending`: Allowed **only** by the expense creator (`expense.userId === actor.id`) when editing/resubmitting.
  - Every transition writes an append-only `audit_log` entry (`REIMBURSEMENT_STATUS_CHANGED`).

### 2.2 Receipt Capture & OCR Pipeline Lifecycle

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> scanning: Camera stream active or file dropped
    idle --> fallback_review: User taps Enter Manually (no image)
    scanning --> captured: Auto-snap stability lock, manual shutter, or file upload
    captured --> dewarped: 4-point homography dewarp (or reticle crop fallback)
    dewarped --> extracting: Dual-stream Canvas filters + POST /api/extract
    extracting --> review: AI extraction succeeded
    extracting --> fallback_review: AI timeout (>2.5s) / failure (blank manual fields)
    review --> saved: User confirms Save -> R2 put + SHA-256 + D1 insert + OCR log
    fallback_review --> saved: User enters fields + Save -> R2 put + SHA-256 + D1 insert
    saved --> [*]
```

- **Guard:** No D1 `expense` row or R2 object is persisted prior to the explicit `Save` Form Action (`AC-02`). If R2 upload fails, the Form Action must fail cleanly (`500`) without writing an orphaned partial expense without its receipt key when an image was provided.

### 2.3 Mandatory TOTP 2FA Lifecycle (`DEC-002`)

```mermaid
stateDiagram-v2
    [*] --> enrolled_pending: User registers (email + password)
    enrolled_pending --> verified: User scans TOTP URI, verifies 6-digit code, saves backup codes
    verified --> challenge_required: New login session on untrusted device
    challenge_required --> verified: Valid TOTP or backup code (lockout on repeated fails)
```

- **Guard:** `(app)` layout and `/api/*` app endpoints reject sessions where `user.twoFactorEnabled !== true` (redirecting UI requests to `/2fa/setup` and returning `403` `TWO_FACTOR_SETUP_REQUIRED` on API requests).

---

## 3. Core Epics (`EP-XXX`) & Acceptance Criteria Mapping

| Epic ID    | Title                                                       |  MoSCoW  | Mapped Legacy AC Refs                                | Scope Summary                                                                                                                                                                        |
| :--------- | :---------------------------------------------------------- | :------: | :--------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **EP-001** | Authentication, Mandatory TOTP 2FA & Edge Bot Defense       | **Must** | `AC-10`, `AC-11`                                     | Better Auth email/password, Turnstile + Rate Limiting, 1-hour SHA-256 password reset via Email Send, mandatory TOTP 2FA (`DEC-002`, `DEC-003`).                                      |
| **EP-002** | Multi-Entity Management, Collaborator RBAC & SAST Cycles    | **Must** | `AC-05`, `AC-06`, `AC-15`                            | Personal + multiple Business entities, email member invites with `canManageCategories`, owner full-expense RBAC (`DEC-004`), SAST cycle math (days 1–28).                            |
| **EP-003** | Receipt Capture, CV Scanner & Workers AI Extraction         | **Must** | `AC-01`, `AC-02`, `AC-19`, `AC-21`, `AC-22`, `AC-25` | Live Android Chrome viewfinder, torch, long-slip ratio, 4-point homography dewarp, dual-stream Canvas filters, upload dropzone, Llama-3.2 Vision extraction, pre-save bottom sheet.  |
| **EP-004** | Private Dual-Stream R2 Storage & SARS Integrity             | **Must** | `AC-03`, `AC-04`, `AC-24`                            | Private R2 upload (original `.webp` + enhanced `-ocr.jpg`), EXIF stripping, SARS SHA-256 digests (`DEC-001`), authenticated streaming, atomic D1+R2 deletion.                        |
| **EP-005** | Expense Ledger, Combinable Filters & Reimbursement Workflow | **Must** | `AC-09`, `AC-16`                                     | Combinable filters (company, date range, vendor, category, reimbursement status), owner/creator edit & delete, dual-image comparison modal, reimbursement state machine (`DEC-005`). |
| **EP-006** | Dashboard, Donut Charts & Budget Glanceability              | **Must** | `AC-07`, `AC-08`, `AC-17`, `AC-18`                   | Entity selector + default entity, SVG Donut Chart, category progress bars (`<80%` / `80–99%` / `>=100%`), custom date filter warning state, 5 recent transactions.                   |
| **EP-007** | Payment Cards, Categories & OCR Accuracy Audit              | **Must** | `AC-20`, `AC-22`, `AC-23`                            | Multiple payment cards per entity with default flag & optional card digits for auto-matching; categories & ZAR targets; OCR field-delta audit table.                                 |
| **EP-008** | PWA Ergonomics, WCAG 2.1 AA & ISMS Auditability             | **Must** | `AC-12`, `AC-13`, `AC-14`                            | Installable PWA, `controllerchange` auto-reload, `>= 48x48px` touch targets, `aria-live="polite"` OCR announcements, append-only ISMS `audit_log` (`DEC-001`), <2s SLA.              |

---

## 4. Transactional & Background Workflows

1. **Password Reset Email (`EP-001`):** Generates 32-byte crypto-random token, stores only SHA-256 digest in `password_reset_token` with 1-hour expiry, dispatches email via Cloudflare `EMAIL` binding (`send_email`), atomically consumes token (`usedAt IS NULL AND expiresAt > now`) and revokes all user sessions in `db.batch`.
2. **Dual-Stream R2 + SHA-256 Persistence (`EP-004`):** Computes SHA-256 digests via `crypto.subtle.digest('SHA-256', bytes)` for both original and OCR images before `RECEIPTS_BUCKET.put()`, persisting keys and hashes in `expense`.
3. **Append-Only ISMS Audit Log (`EP-008`):** Mutations to auth/2FA, entity ownership/membership, category targets, expense delete, and reimbursement transitions append an immutable row to `audit_log` (`actorUserId`, `companyId`, `action`, `targetType`, `targetId`, `metadataJson`, `createdAt`).

---

## 5. Non-Functional Requirements (NFRs)

- **Financial Precision:** Strictly integer ZAR cents (`100 cents = R 1.00`); zero floating-point currency arithmetic.
- **Canonical Timezone:** All cycle windows, transaction dates, R2 key year/month partitions, and audit timestamps evaluated in **SAST (`Africa/Johannesburg`, UTC+2)**.
- **Latency & Bundle SLAs:** SSR TTFB <= 150ms (p95), AI OCR <= 2,000ms, LCP <= 1.8s, INP <= 100ms, CLS <= 0.05, initial client JS <= 85 kB (gzipped/brotli).
- **Compliance:** POPIA (client EXIF stripping, tenant isolation, atomic erasure), SARS s29–32 (5-year private R2 retention + SHA-256 digests), ISO 27001/25010, WCAG 2.1 Level AA (`4.5:1` text contrast, `>= 48x48px` touch targets, `prefers-reduced-motion`).

---

## 6. Deferred Requirements & Working Assumptions

Deferred items (`DEF-001`–`DEF-006`) are tracked in [docs/DECISION-REGISTER.md](./DECISION-REGISTER.md).
