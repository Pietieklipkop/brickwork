# Brickwork — User Stories & End-to-End Journeys

**Version:** 2.0.0  
**Status:** Drafted (Gate 1 Remediation Applied)  
**Upstream:** [vision-and-validation.md](./vision-and-validation.md), [prd.md](./prd.md), [DECISION-REGISTER.md](./DECISION-REGISTER.md)

---

## 1. End-to-End User Journeys (`UJ-001`–`UJ-008`)

### `UJ-001`: Registration, Mandatory TOTP 2FA Enrollment & Login (`EP-001`)

- **Personas & RBAC:** Main Member / Business Owner, Invited Collaborator (unauthenticated -> authenticated).
- **Entry Trigger:** Unauthenticated user visits `/register` or `/login`.
- **Preconditions:** Valid email address, authenticator app (for TOTP), Turnstile widget loaded.
- **Cross-Channel Touchpoints:** Web UI (`/register`, `/login`, `/2fa/setup`, `/2fa/verify`), Cloudflare Turnstile widget + `siteverify`, Workers `RATE_LIMITER_AUTH`, Better Auth D1 tables.
- **Happy Path:**
  1. User completes `/register` (name, email, password, cycle start day `1–28`, Turnstile token).
  2. Better Auth creates `user`, `account`, and `session`; `(app)` layout detects `twoFactorEnabled === false` and redirects to `/2fa/setup`.
  3. User enters password to generate TOTP URI + backup codes, scans QR in authenticator app, enters 6-digit TOTP code -> `twoFactorEnabled` becomes `true`, Personal profile seeded, user lands on `/dashboard`.
  4. On subsequent logins from an untrusted device, `/login` redirects to `/2fa/verify` where user submits TOTP (or backup code) to complete authentication.
- **Unhappy / Edge Paths:** Invalid Turnstile token (`400`), rate limit exceeded (`429`), weak password (`< 8` chars), duplicate email, invalid TOTP code, or account lockout after repeated failed TOTP attempts (`429 ACCOUNT_TEMPORARILY_LOCKED`).
- **Recovery Path:** Clear inline error banner with Turnstile reset; `/2fa/verify` offers backup-code fallback tab; lockout displays cooldown guidance.

```mermaid
sequenceDiagram
    actor User
    participant UI as Auth / 2FA UI
    participant RL as Rate Limiter + Turnstile
    participant BA as Better Auth (D1)
    User->>UI: Submit /register or /login + Turnstile token
    UI->>RL: Check IP rate limit & siteverify
    RL-->>UI: Allowed
    UI->>BA: Create session
    alt twoFactorEnabled == false
        BA-->>UI: Redirect /2fa/setup
        User->>UI: Enable TOTP & verify 6-digit code
        UI-->>User: Save backup codes -> /dashboard
    else Untrusted device
        BA-->>UI: Redirect /2fa/verify
        User->>UI: Verify TOTP or backup code
        UI-->>User: /dashboard
    end
```

### `UJ-002`: Password Reset via Cloudflare Email Send (`EP-001`)

- **Personas & RBAC:** Any registered user (unauthenticated).
- **Entry Trigger:** User clicks "Forgot password?" on `/login`.
- **Preconditions:** Registered account email; Cloudflare `EMAIL` binding active.
- **Cross-Channel Touchpoints:** Web UI (`/forgot-password`, `/reset-password`), Turnstile, `RATE_LIMITER_AUTH`, Cloudflare `EMAIL` binding, D1 `password_reset_token` + `session`.
- **Happy Path:** User submits email + Turnstile token -> generic confirmation shown (prevents email enumeration) -> email dispatched with 1-hour token -> user opens `/reset-password?token=...`, sets new password -> token atomically marked `usedAt`, all active sessions revoked in `db.batch`, redirected to `/login?reset=success`.
- **Unhappy / Edge Paths:** Expired (>1h), already-used, or tampered token; Turnstile failure (`400`); rate limit exceeded (`429`); transient `EMAIL` binding error (`500`, token not stranded without retry guidance).
- **Recovery Path:** `/reset-password` displays specific expiration/invalidity message with a direct link to `/forgot-password` to request a fresh link; transient email failures surface a retryable error banner without leaking account existence.

```mermaid
sequenceDiagram
    actor User
    participant UI as /forgot-password & /reset-password
    participant CF as Turnstile & RATE_LIMITER_AUTH
    participant DB as D1 (token & session)
    participant EM as Cloudflare EMAIL
    User->>UI: Submit email + Turnstile
    UI->>CF: Verify rate limit & Turnstile
    UI->>DB: Store SHA-256 token (1h expiry)
    UI->>EM: Send reset link email
    UI-->>User: Generic confirmation (no enumeration)
    User->>UI: Open /reset-password?token=... + new password
    UI->>DB: Atomic consume token + update password + delete sessions
    UI-->>User: Redirect /login?reset=success
```

### `UJ-003`: Point-of-Purchase Camera Capture, Homography Dewarp & AI OCR (`EP-003`, `EP-004`)

- **Personas & RBAC:** Personal Owner, Business Owner, Invited Member.
- **Entry Trigger:** User taps center Camera button (`📷`) in `BottomTabBar` -> `/capture`.
- **Preconditions:** Authenticated session with `twoFactorEnabled === true`; active entity selected.
- **Cross-Channel Touchpoints:** `CameraViewfinder.svelte` (`MediaDevices` + torch + `3:4`/`1:2.2` aspect), Canvas 2D CV pipeline (`document-scanner.ts`, `image-filters.ts`), `POST /api/extract` (Workers AI + `RATE_LIMITER_OCR`), `PreSaveBottomSheet.svelte`, `POST /capture` Form Action -> R2 (`RECEIPTS_BUCKET`) + D1 (`expense`, `ocr_accuracy_log`, `audit_log`).
- **Happy Path:**
  1. Viewfinder detects 4 receipt corners, locks stability, auto-snaps (or user taps shutter), pauses video synchronously, and captures single immutable canvas frame.
  2. Homography dewarps angled slip (or falls back to reticle crop); EXIF stripped; dual-stream generates natural-color `.webp` and enhanced `-ocr.jpg`.
  3. `POST /api/extract` invokes Llama-3.2 Vision with company categories & card digits; `aria-live="polite"` announces extraction.
  4. `PreSaveBottomSheet` opens with extracted vendor, ZAR amount, SAST date, suggested category, and auto-matched card; user reviews and taps **Save Expense**.
  5. Server validates via Valibot, checks RBAC, computes SHA-256 digests (`receipt_sha256`, `ocr_sha256`), uploads both streams to R2, inserts `expense` + `ocr_accuracy_log` + `audit_log` in D1, and redirects to `/dashboard`.
- **Unhappy / Edge Paths:** Camera permission denied / iOS Safari (`DEF-001`); AI timeout (>2.5s) or rate-limit (`429`); R2 upload failure (`500`); future SAST date or `amountCents <= 0` (`400`).
- **Recovery Path:** Camera denial offers "Retry Camera", **Upload File** dropzone, or **Enter Manually** (opening `PreSaveBottomSheet` directly with `fallback_review` and no image); if auto-crop or auto-dewarp misses a slip edge, the user can optionally tap **Adjust Corners** in `PreSaveBottomSheet` (non-blocking; zero extra taps on happy path) to drag/nudge the 4 corners and re-dewarp/re-extract; AI failure returns `{ fallback: true }` opening `PreSaveBottomSheet` with blank editable fields + captured image; R2 upload failure returns `500` without creating an orphaned D1 row and **preserves all edited fields and captured image blobs in `PreSaveBottomSheet`** for immediate retry.

```mermaid
flowchart TD
    A["/capture (Camera / Upload / Manual)"] -->|"Camera or Upload"| B["Single-Frame Snapshot + EXIF Strip"]
    A -->|"Enter Manually (No Image)"| I["PreSaveBottomSheet (Manual Entry)"]
    B --> C{"4 Corners Detected?"}
    C -- Yes --> D["Homography Dewarp"]
    C -- No --> E["Reticle Guide Crop"]
    D --> F["Dual-Stream: Original .webp + Enhanced -ocr.jpg"]
    E --> F
    F --> G["POST /api/extract (Workers AI)"]
    G -- Success --> H["PreSaveBottomSheet (Pre-filled + Card Match)"]
    G -- Timeout / Error --> I
    H --> J["Save -> R2 Put + SHA-256 + D1 Insert"]
    I --> J
    J -- "R2 Error (500)" --> K["Keep Form State + Retry Save"]
```

### `UJ-004`: Digital / Email Receipt File Upload (`EP-003`, `EP-004`)

- **Personas & RBAC:** All authenticated entity members/owners (including iOS Safari users per `DEF-001`).
- **Entry Trigger:** User selects **Upload File** tab in `/capture`.
- **Preconditions:** Authenticated session with `twoFactorEnabled === true`; receipt image file (`<= 10 MB`).
- **Cross-Channel Touchpoints:** Dropzone (`image/png`, `image/jpeg`, `image/webp`), filter pipeline, `POST /api/extract`, `PreSaveBottomSheet`, R2 + D1.
- **Happy Path:** User drops/picks receipt image -> EXIF stripped -> enhanced OCR copy sent to `/api/extract` -> user reviews in `PreSaveBottomSheet` -> saves both original and OCR streams to R2 with SHA-256 digests.
- **Unhappy / Edge Paths:** File `> 10 MB` or unsupported MIME type (`400`); AI timeout/failure or `429` rate limit.
- **Recovery Path:** Client + server Valibot validation rejects oversized/invalid files with clear size/format guidance and keeps the dropzone active; AI failure falls back to `PreSaveBottomSheet` (`fallback_review`) with the uploaded image preserved.

```mermaid
flowchart TD
    A["/capture -> Upload File Tab"] --> B["Drop or Pick Image File"]
    B --> C{"Valid MIME & <= 10 MB?"}
    C -- No --> D["Inline Error Banner (Dropzone Stays Active)"]
    C -- Yes --> E["EXIF Strip + Dual-Stream Filter"]
    E --> F["POST /api/extract"]
    F -- Success --> G["PreSaveBottomSheet (Pre-filled)"]
    F -- "Timeout / 429" --> H["PreSaveBottomSheet (Manual Fallback + Image)"]
    G --> I["Save -> R2 Put + SHA-256 + D1 Insert"]
    H --> I
```

### `UJ-005`: Dashboard Glanceability & Cycle Filtering (`EP-006`)

- **Personas & RBAC:** Personal Owner, Business Owner, Invited Member.
- **Entry Trigger:** User opens `/dashboard` or switches active entity via `CompanyDropdown`.
- **Preconditions:** Authenticated session with `twoFactorEnabled === true`; at least 1 owned/joined entity.
- **Cross-Channel Touchpoints:** `(app)/+layout.server.ts` (`brickwork_active_company` `httpOnly` cookie), `BudgetDonutChart.svelte`, `CategoryBudgetCard.svelte`.
- **Happy Path:** Dashboard loads active entity's SAST billing cycle window, computes integer ZAR cent totals, renders SVG Donut Chart + color-coded category progress bars (`<80%` green, `80–99%` amber, `>=100%` red) and 5 recent expenses. User can apply custom `from`/`to` dates (button turns amber warning style) and reset to default cycle.
- **Unhappy / Edge Paths:** Invalid date range (`from > to`), unauthorized company cookie, or empty entity (0 categories / 0 expenses).
- **Recovery Path:** Unauthorized company cookie falls back to user's `defaultCompanyId` or Personal profile; invalid date query params fall back to current SAST cycle with validation notice; 0-category/0-expense entities render an empty-state CTA linking to `/settings` and `/capture`.

```mermaid
flowchart TD
    A["Open /dashboard or Switch Entity"] --> B{"Valid Authorized Entity Cookie?"}
    B -- No --> C["Fallback to defaultCompanyId / Personal"]
    B -- Yes --> D["Resolve SAST Cycle or Custom from/to"]
    C --> D
    D --> E{"Invalid from > to?"}
    E -- Yes --> F["Reset to Default SAST Cycle + Notice"]
    E -- No --> G["Compute Integer ZAR Totals & Status"]
    F --> G
    G --> H{"Categories == 0?"}
    H -- Yes --> I["Render Empty-State CTA -> /settings & /capture"]
    H -- No --> J["Render Donut Chart, Progress Bars & 5 Recent"]
```

### `UJ-006`: Expense Ledger Filtering, Owner/Creator Edit & Atomic Delete (`EP-004`, `EP-005`)

- **Personas & RBAC:** Personal Owner, Business Owner (`DEC-004` — all company expenses), Invited Member (own expenses only), Accountant / Tax Auditor (via Business Owner).
- **Entry Trigger:** User navigates to `/expenses`.
- **Preconditions:** Authenticated session with `twoFactorEnabled === true`.
- **Cross-Channel Touchpoints:** `/expenses` URL search params, `/api/receipts/[...key]` R2 streaming proxy, `deleteExpense` / `updateExpense` Form Actions, `audit_log`.
- **Happy Path:** User filters by company, date range, vendor, category, and/or reimbursement status -> views dual-image comparison modal (`Original` / `Filtered OCR` / `Side-by-Side`) streamed privately from R2 -> edits fields or deletes expense (atomically deleting D1 row + both R2 keys + writing `audit_log`).
- **Unhappy / Edge Paths:** Member attempts to edit/delete another member's expense (`403`); unauthorized company filter (`403`); future SAST date (`400`); missing R2 object (`404`).
- **Recovery Path:** UI hides edit/delete controls for non-owned member expenses; server enforces RBAC and returns actionable `fail(403)` message; missing R2 object (`404`) displays an inline "Receipt image unavailable" placeholder in the modal without crashing the ledger.

```mermaid
sequenceDiagram
    actor User
    participant UI as /expenses Ledger
    participant API as /api/receipts/[...key]
    participant DB as D1 & R2
    User->>UI: Apply filters (company, date, vendor, category, status)
    UI->>DB: Bounded SQL query scoped to authorized entities
    DB-->>UI: Paginated expenses
    User->>UI: Open receipt modal
    UI->>API: GET /api/receipts/...
    API->>DB: Verify tenant RBAC -> R2 get(key)
    alt R2 object exists
        API-->>UI: 200 Stream image (private, immutable)
    else Missing in R2
        API-->>UI: 404 -> Modal shows placeholder
    end
    User->>UI: Edit or Delete expense
    UI->>DB: Verify Owner or Creator -> Update/Delete D1 + R2 + audit_log
```

### `UJ-007`: Personal Reimbursable Expense & Company Owner Approval (`EP-005`)

- **Personas & RBAC:** Submitter (Personal Owner) -> Reviewer (Target Business Company Owner).
- **Entry Trigger:** User logs a Personal expense and toggles `Reimbursable`, selecting a target Business company.
- **Preconditions:** Authenticated + 2FA verified; user owns Personal profile and is owner or member of target Business entity (`isPersonal === false`).
- **Cross-Channel Touchpoints:** `/capture`, `/expenses` (`pending` / `approved` / `rejected` / `settled` badges + reviewer actions), `audit_log`.
- **Happy Path:**
  1. Submitter saves Personal expense with `isReimbursable = true`, `reimbursableCompanyId = <BizId>`, `reimbursementStatus = 'pending'`.
  2. Business Owner views incoming reimbursable claims in `/expenses` (or filtered by `pending`), clicks **Approve** (`pending -> approved`), and later **Mark Settled** (`approved -> settled`).
- **Unhappy / Edge Paths:** Non-owner attempts to approve/reject/settle (`403`); owner rejects without a reason (`400`); owner rejects with reason (`pending -> rejected`); target Business entity deleted (`ON DELETE SET NULL` sets `reimbursableCompanyId = NULL`, preserving personal expense record).
- **Recovery Path:** Submitter sees `Rejected: <reason>` badge in Personal `/expenses`, edits expense, and clicks **Resubmit** (`rejected -> pending`), or unflags `isReimbursable` (`pending -> none`) if submitted in error.

```mermaid
sequenceDiagram
    actor Submitter as Personal Owner
    actor Owner as Business Company Owner
    participant UI as /capture & /expenses
    participant DB as D1 (expense & audit_log)
    Submitter->>UI: Save Personal expense (isReimbursable=true, target Biz)
    UI->>DB: Insert status='pending' + audit_log
    Owner->>UI: Filter incoming claims -> Click Approve or Reject
    alt Approve
        UI->>DB: Update status='approved' + reviewer + audit_log
        Owner->>UI: Click Mark Settled
        UI->>DB: Update status='settled' + audit_log
    else Reject (reason required)
        UI->>DB: Update status='rejected' + notes + audit_log
        Submitter->>UI: Edit expense & Resubmit
        UI->>DB: Update status='pending' + audit_log
    end
```

### `UJ-008`: Multi-Entity, Collaborator, Card & OCR Audit Management (`EP-002`, `EP-007`, `EP-008`)

- **Personas & RBAC:** Business Owner, Permitted Member (`canManageCategories = true`), Accountant / Tax Auditor (via Business Owner).
- **Entry Trigger:** User navigates to `/settings`.
- **Preconditions:** Authenticated session with `twoFactorEnabled === true`.
- **Cross-Channel Touchpoints:** Modular `/settings` sections (Cycle Start Day, Business Entities, Collaborators, Categories, Payment Cards, OCR Accuracy Audit), R2 batch purge on entity delete, `audit_log`.
- **Happy Path:** Owner configures SAST cycle start day (`1–28`), creates Business entity, invites registered user by email with `canManageCategories` toggle (or updates/removes collaborator), adds categories with ZAR targets, configures multiple payment cards (with optional card digits for OCR auto-matching), and inspects OCR accuracy KPIs/audit table.
- **Unhappy / Edge Paths:** Inviting unregistered email (`404`); deleting last Personal entity (`400`); deleting a Category still referenced by expenses (`409` / `400`); non-permitted member attempting category/card/entity mutation (`403`).
- **Recovery Path:** Clear inline validation message per settings module; category deletion blocked with expense count and guidance to reassign expenses first; category/card/entity UI switches to read-only mode when user lacks permission.

```mermaid
flowchart TD
    A["/settings Hub"] --> B["Cycle Day (1-28)"]
    A --> C["Business Entities CRUD"]
    A --> D["Collaborators (Invite / Toggle / Remove)"]
    A --> E["Categories & ZAR Targets"]
    A --> F["Payment Cards CRUD"]
    A --> G["OCR Accuracy Audit"]
    D -- "Unregistered Email" --> H["404 Inline Guidance"]
    E -- "Referenced by Expenses" --> I["409 Block: Reassign Expenses First"]
    E -- "!isOwner && !canManageCategories" --> J["Read-Only UI + Server 403"]
    C -- "Delete Personal Entity" --> K["400 Block: Cannot Delete Personal"]
```

---

## 2. Granular User Stories (`US-001`–`US-028`)

### Epic `EP-001`: Authentication, Mandatory TOTP 2FA & Edge Bot Defense

- **`US-001` — Public Self-Registration with Turnstile & Rate Limiting** (`UJ-001`)
  - _As a_ prospective Main Member, _I want_ to register with name, email, password, and cycle start day protected by Turnstile, _so that_ I can securely create my Brickwork account.
  - _Priority:_ Must | _State Transition:_ `[*] -> enrolled_pending` | _INVEST:_ Verified.
  - _Given_ valid registration fields (`monthStartDay` `1–28`, password `>= 8` chars) and a valid Turnstile token, _When_ submitted under rate limit, _Then_ Better Auth creates the user/session and redirects to `/2fa/setup`.
  - _Given_ an invalid Turnstile token, duplicate email, or `> limit` attempts, _When_ submitted, _Then_ the server rejects with `400`/`429` without creating a user.

- **`US-002` — Mandatory TOTP 2FA Enrollment & Backup Codes** (`UJ-001`)
  - _As a_ newly registered user, _I want_ to enroll my authenticator app via TOTP and save backup codes, _so that_ my financial vouchers are protected by mandatory 2FA (`DEC-002`).
  - _Priority:_ Must | _State Transition:_ `enrolled_pending -> verified` | _INVEST:_ Verified.
  - _Given_ an authenticated user with `twoFactorEnabled === false`, _When_ visiting `(app)` routes, _Then_ the app redirects to `/2fa/setup`; _When_ calling `/api/*` app endpoints, _Then_ the server returns `403 TWO_FACTOR_SETUP_REQUIRED`.
  - _Given_ a valid password and 6-digit TOTP code on `/2fa/setup`, _When_ verified, _Then_ `twoFactorEnabled` becomes `true`, backup codes are displayed, `audit_log` records `TOTP_ENROLLED`, and the user proceeds to `/dashboard`.
  - _Given_ an invalid 6-digit TOTP code or incorrect password on `/2fa/setup`, _When_ submitted, _Then_ enrollment fails with `400` and `twoFactorEnabled` remains `false`.

- **`US-003` — Login & TOTP / Backup-Code Challenge** (`UJ-001`)
  - _As a_ returning user, _I want_ to sign in with email/password and verify my TOTP or backup code, _so that_ unauthorized logins are blocked.
  - _Priority:_ Must | _State Transition:_ `verified -> challenge_required -> verified` | _INVEST:_ Verified.
  - _Given_ valid credentials on `/login` with Turnstile pass, _When_ submitted on an untrusted device, _Then_ user is redirected to `/2fa/verify` and granted access only after valid TOTP/backup verification.
  - _Given_ repeated invalid TOTP/backup codes, _When_ threshold is exceeded, _Then_ Better Auth locks challenges (`429 ACCOUNT_TEMPORARILY_LOCKED`).

- **`US-004` — Turnstile-Protected Password Reset with Session Revocation** (`UJ-002`)
  - _As a_ locked-out user, _I want_ a 1-hour password reset link via Email Send that revokes all old sessions on completion, _so that_ I can recover my account safely.
  - _Priority:_ Must | _State Transition:_ `password_reset_token(unused) -> used` | _INVEST:_ Verified.
  - _Given_ any email + valid Turnstile on `/forgot-password`, _When_ submitted, _Then_ the response is always generic success (no enumeration) and existing users receive a 1-hour SHA-256-hashed token email.
  - _Given_ an expired or reused token on `/reset-password`, _When_ submitted, _Then_ password update fails (`400`) and sessions remain untouched; _Given_ a valid token, _When_ submitted, _Then_ token `usedAt` is set, password updated, and all `session` rows deleted atomically.

### Epic `EP-002`: Multi-Entity Management, Collaborator RBAC & SAST Cycles

- **`US-005` — Multi-Entity Creation, Rename & Atomic Delete** (`UJ-008`)
  - _As a_ Business Owner, _I want_ to create, rename, and delete Business entities alongside my Personal profile, _so that_ each company's budgets and receipts stay isolated.
  - _Priority:_ Must | _State Transition:_ `N/A` | _INVEST:_ Verified.
  - _Given_ an authenticated owner, _When_ creating a Business entity (`name >= 2` chars), _Then_ default categories and default payment account are seeded and `audit_log` records `COMPANY_CREATED`.
  - _Given_ a Personal entity (`isPersonal = true`) or a non-owner actor, _When_ deletion/rename is attempted, _Then_ the server rejects with `400`/`403`; deleting a Business entity purges associated R2 receipt keys.

- **`US-006` — Collaborator Invite, Permission Update & Removal** (`UJ-008`)
  - _As a_ Business Owner, _I want_ to invite registered users by email, toggle `canManageCategories`, and remove collaborators, _so that_ team access stays accurate.
  - _Priority:_ Must | _State Transition:_ `N/A` | _INVEST:_ Verified.
  - _Given_ a registered user's email and `canManageCategories` boolean, _When_ the owner submits, _Then_ a `company_member` row is created and `audit_log` records `MEMBER_ADDED`.
  - _Given_ an unregistered email (`404`), duplicate member (`400`), or non-owner actor (`403`), _When_ inviting/updating/removing a member, _Then_ the server rejects without mutating `company_member`.

- **`US-007` — SAST Billing Cycle Window Configuration (Days 1–28)** (`UJ-005`, `UJ-008`)
  - _As a_ user, _I want_ to configure my monthly cycle start day (1–28) in SAST, _so that_ budget targets reset on my exact payday/tax cycle.
  - _Priority:_ Must | _State Transition:_ `N/A` | _INVEST:_ Verified.
  - _Given_ `monthStartDay` in `1..28`, _When_ saved, _Then_ `calculateCycleWindow()` computes `[startDate, endDate]` in `Africa/Johannesburg` (`UTC+2`); values `< 1` or `> 28` return `400`.

### Epic `EP-003`: Receipt Capture, CV Scanner & Workers AI Extraction

- **`US-008` — Live Viewfinder with Torch, Aspect Toggle & Stability Auto-Snap** (`UJ-003`)
  - _As a_ mobile user at checkout or in a dark car, _I want_ a live viewfinder with torch control, `3:4`/`1:2.2` framing, and stability auto-snap, _so that_ I capture sharp till slips one-handed.
  - _Priority:_ Must | _State Transition:_ `idle -> scanning -> captured | fallback_review` | _INVEST:_ Verified.
  - _Given_ camera permission granted on Android Chrome, _When_ the 4 corners stabilize and sharpness exceeds threshold, _Then_ `videoEl.pause()` fires synchronously on a single immutable frame.
  - _Given_ denied camera permission, _When_ `/capture` mounts, _Then_ a non-blocking fallback exposes Retry, Upload File, and Enter Manually (`idle -> fallback_review`).

- **`US-009` — 4-Point Homography Dewarping & Dual-Stream Filter Pipeline** (`UJ-003`)
  - _As a_ user photographing an angled or shadowed receipt, _I want_ perspective dewarping, EXIF stripping, and shadow-removal filtering, _so that_ OCR reads faded thermal ink accurately.
  - _Priority:_ Must | _State Transition:_ `captured -> dewarped` | _INVEST:_ Verified.
  - _Given_ 4 detected corners, _When_ processing runs, _Then_ Heckbert homography unwarps the slip, producing a natural `.webp` and high-contrast `-ocr.jpg` with zero EXIF metadata.
  - _Given_ degenerate/undetected corners, _When_ processing runs, _Then_ the pipeline seamlessly falls back to reticle-guide cropping without throwing.
  - _Given_ a captured or uploaded receipt in `PreSaveBottomSheet`, _When_ the user optionally opens **Adjust Corners** (`CornerAdjustModal`), drags or arrow-nudges the 4 corners, and taps **Apply Crop & Re-Scan**, _Then_ `reprocessImageBlobWithQuad` re-dewarps, re-enhances, and re-runs `POST /api/extract` without extra taps on the normal happy path.

- **`US-010` — Workers AI Receipt Extraction & Resilient Fallback** (`UJ-003`, `UJ-004`)
  - _As a_ user, _I want_ `POST /api/extract` to extract vendor, ZAR amount, SAST date, category, and card digits reliably, _so that_ I don't type till-slip data manually.
  - _Priority:_ Must | _State Transition:_ `dewarped -> extracting -> review | fallback_review` | _INVEST:_ Verified.
  - _Given_ an authenticated request within `RATE_LIMITER_OCR` and compressed OCR image `<= 2 MB`, _When_ `@cf/meta/llama-4-scout-17b-16e-instruct` returns JSON or Markdown within `15000 ms`, _Then_ `sanitizeExtractedReceipt` normalizes integer `amountCents`, matches company categories/cards, and `aria-live="polite"` announces results.
  - _Given_ AI failure, `15000 ms` timeout, `> 2 MB` payload (`413`), or rate-limit `429`, _When_ extraction fails, _Then_ `{ fallback: true }` opens `PreSaveBottomSheet` with a visible fallback notice for manual entry without losing the image.

- **`US-011` — Pre-Save Review Bottom Sheet & Save Validation** (`UJ-003`, `UJ-004`)
  - _As a_ user, _I want_ to review/edit extracted fields in `PreSaveBottomSheet` before anything is persisted, _so that_ invalid or accidental expenses are never saved (`AC-02`).
  - _Priority:_ Must | _State Transition:_ `review | fallback_review -> saved` | _INVEST:_ Verified.
  - _Given_ extracted fields in `PreSaveBottomSheet`, _When_ the user has not clicked **Save Expense**, _Then_ zero rows exist in D1 and zero objects exist in R2.
  - _Given_ `amountCents <= 0`, empty vendor, or future SAST `transactionDate`, _When_ **Save Expense** is submitted, _Then_ Valibot returns `400` and preserves user inputs in the sheet.

- **`US-025` — Digital / Email Receipt File Upload Dropzone** (`UJ-004`)
  - _As a_ user with an email invoice or iOS device (`DEF-001`), _I want_ a drag-and-drop file upload option in `/capture`, _so that_ I can submit digital receipts without a live camera.
  - _Priority:_ Must | _State Transition:_ `idle -> captured` | _INVEST:_ Verified.
  - _Given_ a valid `.png`, `.jpg`, `.jpeg`, or `.webp` file `<= 10 MB`, _When_ dropped/selected, _Then_ EXIF is stripped, OCR runs via `/api/extract`, and `PreSaveBottomSheet` opens with the image.
  - _Given_ a file `> 10 MB` or unsupported MIME type, _When_ dropped/selected, _Then_ validation rejects with `400` and keeps the dropzone active.

### Epic `EP-004`: Private Dual-Stream R2 Storage & SARS Integrity

- **`US-012` — Dual-Stream R2 Persistence with SARS SHA-256 Digests** (`UJ-003`, `UJ-004`)
  - _As a_ business owner, _I want_ original and OCR receipt images stored privately in R2 with SHA-256 hashes in D1, _so that_ vouchers are tamper-evident for SARS s29–32 audits (`DEC-001`).
  - _Priority:_ Must | _State Transition:_ `review | fallback_review -> saved` | _INVEST:_ Verified.
  - _Given_ valid expense form submission with image files, _When_ saved, _Then_ server computes SHA-256 digests, writes to `receipts/{companyId}/{sastYYYY}/{sastMM}/{expenseId}.{ext}` (and `-ocr.jpg`), and persists `receiptSha256`/`ocrSha256` in `expense`.
  - _Given_ an R2 write error, _When_ saving, _Then_ the action fails (`500`) without inserting a partial `expense` row and client preserves edited form state for retry.

- **`US-013` — Authenticated Private Receipt Streaming** (`UJ-006`)
  - _As an_ authorized company member/owner, _I want_ to view receipt images via `/api/receipts/[...key]`, _so that_ vouchers are never publicly exposed.
  - _Priority:_ Must | _State Transition:_ `N/A` | _INVEST:_ Verified.
  - _Given_ a valid key belonging to an entity the user accesses, _When_ requested, _Then_ R2 streams `object.body` with `Cache-Control: private, max-age=31536000, immutable`, `X-Content-Type-Options: nosniff`, and `Content-Security-Policy: default-src 'none'; sandbox`.
  - _Given_ an unauthenticated (`401`), unauthorized tenant (`403`), or missing R2 object (`404`), _When_ requested, _Then_ server returns the corresponding status cleanly.

- **`US-014` — Atomic D1 + Dual-R2 Deletion** (`UJ-006`, `UJ-008`)
  - _As an_ expense creator or company owner, _I want_ deleting an expense to remove the D1 row and both R2 images, _so that_ zero orphaned vouchers remain (`POPIA s24`).
  - _Priority:_ Must | _State Transition:_ `N/A` | _INVEST:_ Verified.
  - _Given_ an authorized delete request, _When_ executed, _Then_ D1 deletes the `expense` row, `RECEIPTS_BUCKET.delete` removes `[receiptImageKey, ocrImageKey]`, and `audit_log` records `EXPENSE_DELETED`.
  - _Given_ an unauthorized actor (`403`) or non-existent expense (`404`), _When_ delete is attempted, _Then_ neither D1 nor R2 is mutated.

### Epic `EP-005`: Expense Ledger, Filters & Reimbursement State Machine

- **`US-015` — Combinable Expense Ledger Filters** (`UJ-006`)
  - _As a_ user, _I want_ to filter expenses by company, date range, vendor, category, and reimbursement status, _so that_ I can audit spending quickly.
  - _Priority:_ Must | _State Transition:_ `N/A` | _INVEST:_ Verified.
  - _Given_ valid Valibot-validated filter query params, _When_ `/expenses` loads, _Then_ results are bounded/paginated and strictly scoped to companies the user can access.
  - _Given_ an unauthorized `company` query param, _When_ `/expenses` loads, _Then_ server throws `403` without leaking records.

- **`US-026` — Dual-Image Receipt Comparison Modal** (`UJ-006`)
  - _As a_ user or auditor, _I want_ to toggle between Original, Filtered OCR, and Side-by-Side receipt views in `/expenses`, _so that_ I can visually verify till-slip accuracy.
  - _Priority:_ Should | _State Transition:_ `N/A` | _INVEST:_ Verified.
  - _Given_ an expense with both `receiptImageKey` and `ocrImageKey`, _When_ opened in the modal, _Then_ all 3 view tabs load via `/api/receipts/[...key]`.
  - _Given_ a missing R2 object (`404`), _When_ opened, _Then_ the modal displays a graceful unavailable placeholder without crashing.

- **`US-016` — Owner & Creator Expense Edit / Delete RBAC** (`UJ-006`)
  - _As a_ Business Owner or Expense Creator, _I want_ to edit or delete expenses within my authorized scope, _so that_ coding mistakes can be corrected (`DEC-004`).
  - _Priority:_ Must | _State Transition:_ `N/A` | _INVEST:_ Verified.
  - _Given_ `company.ownerUserId === actor.id` or `expense.userId === actor.id`, _When_ editing (valid Valibot payload) or deleting an expense, _Then_ the mutation succeeds and writes `audit_log`.
  - _Given_ a non-owner member targeting another user's expense, _When_ mutating, _Then_ server returns `403`.

- **`US-017` — Reimbursable Flagging & Approval State Machine** (`UJ-007`)
  - _As a_ Personal profile user and Business Owner, _I want_ reimbursable claims to move through `pending -> approved -> settled` (or `rejected -> pending`), _so that_ out-of-pocket expenses are tracked cleanly (`DEC-005`).
  - _Priority:_ Must | _State Transition:_ `none|pending|approved|rejected|settled` | _INVEST:_ Verified.
  - _Given_ a `pending` reimbursable expense targeting Business A, _When_ Business A's owner clicks Approve/Reject/Settle, _Then_ `reimbursementStatus`, `reimbursementReviewedBy`, `reimbursementReviewedAt`, and `audit_log` update atomically.
  - _Given_ a non-owner attempting approval (`403`), rejecting without `reimbursementNotes` (`400`), or a submitter canceling a `pending` claim (`pending -> none`), _When_ submitted, _Then_ guards enforce valid transitions only.

### Epic `EP-006`: Dashboard, Donut Charts & Budget Glanceability

- **`US-018` — Entity Selector & Default Entity Resolution** (`UJ-005`)
  - _As a_ user, _I want_ to switch active entities in the top bar and configure my default entity, _so that_ the right budget loads automatically.
  - _Priority:_ Must | _State Transition:_ `N/A` | _INVEST:_ Verified.
  - _Given_ a valid entity switch, _When_ selected, _Then_ `brickwork_active_company` cookie is set (`httpOnly: true`, `sameSite: 'lax'`, `secure` in prod) and dashboard/ledger reload scoped to that entity.
  - _Given_ a tampered or unauthorized `brickwork_active_company` cookie, _When_ `(app)` layout loads, _Then_ server ignores it and falls back safely to `defaultCompanyId` or Personal profile.

- **`US-019` — Budget Donut Chart, Category Progress Bars & Custom Date Filter** (`UJ-005`)
  - _As a_ user at checkout, _I want_ to see remaining ZAR budget via Donut Chart, color-coded category bars, and optional custom date filters, _so that_ I know immediately if I'm within budget.
  - _Priority:_ Must | _State Transition:_ `N/A` | _INVEST:_ Verified.
  - _Given_ cycle expenses in integer ZAR cents, _When_ `/dashboard` renders, _Then_ `<80%` renders green, `80–99%` amber, `>=100%` red, `targetCents === 0` renders `0%` safely without `NaN`, and custom `from`/`to` dates switch the filter button to warning styling.
  - _Given_ invalid `from > to` query params or 0 categories, _When_ `/dashboard` loads, _Then_ it falls back to the current SAST cycle or displays an empty-state setup CTA.

### Epic `EP-007`: Payment Cards, Categories & OCR Accuracy Audit

- **`US-020` — Category & Monthly ZAR Target Management** (`UJ-008`)
  - _As a_ Business Owner or permitted member, _I want_ to create, edit, and delete categories with ZAR targets, _so that_ spend caps stay accurate.
  - _Priority:_ Must | _State Transition:_ `N/A` | _INVEST:_ Verified.
  - _Given_ `isOwner || canManageCategories`, _When_ creating/updating a category with non-negative integer cents, _Then_ D1 updates; non-permitted members receive `403`.
  - _Given_ a category still referenced by existing `expense` rows, _When_ deletion is attempted, _Then_ server rejects with `409` (or `400`) instructing the user to reassign expenses first (no unhandled D1 FK `500`).

- **`US-021` — Payment Cards CRUD & Default Card Selection** (`UJ-008`)
  - _As an_ Entity Owner, _I want_ to create, rename, set default, and delete multiple payment cards with optional card digits, _so that_ team expenses record the exact payment method.
  - _Priority:_ Should | _State Transition:_ `N/A` | _INVEST:_ Verified.
  - _Given_ an Entity Owner, _When_ creating/editing/deleting a card or toggling `isDefault`, _Then_ D1 updates and clears previous defaults atomically (`name >= 1` char validated).
  - _Given_ an Invited Member attempting card CRUD, _When_ submitted, _Then_ server rejects with `403`.

- **`US-027` — OCR Payment Card Auto-Matching** (`UJ-003`)
  - _As a_ user capturing a till slip, _I want_ OCR-detected card digits/brand to auto-select the matching entity card in `PreSaveBottomSheet`, _so that_ I save time at checkout.
  - _Priority:_ Should | _State Transition:_ `N/A` | _INVEST:_ Verified.
  - _Given_ an extracted card suffix matching an active entity card's `cardNumber`, _When_ `PreSaveBottomSheet` opens, _Then_ that card is pre-selected with an `Auto-matched from slip` badge; _Given_ no match, _Then_ the entity's default card remains selected.

- **`US-022` — OCR Accuracy Delta Tracking & Audit Table** (`UJ-003`, `UJ-008`)
  - _As a_ Business Owner, _I want_ field-level AI accuracy metrics (`full_success`, `partial_fail`, `total_fail`) in `/settings`, _so that_ I can monitor OCR quality.
  - _Priority:_ Should | _State Transition:_ `N/A` | _INVEST:_ Verified.
  - _Given_ an AI-assisted expense save, _When_ 0/1–3/4 of `{vendor, amount, date, category}` were edited, _Then_ `ocr_accuracy_log` records the exact delta and `/settings` aggregates rates scoped to `activeCompany.id`.
  - _Given_ a manual entry save (`rawAiExtraction === null`), _When_ saved, _Then_ no `ocr_accuracy_log` row is created so manual entries do not skew AI accuracy rates.

### Epic `EP-008`: PWA Ergonomics, WCAG 2.1 AA & ISMS Auditability

- **`US-023` — PWA Installability & Service Worker Auto-Reload** (`UJ-003`, `UJ-005`)
  - _As a_ mobile user, _I want_ an installable PWA that auto-reloads when a new Service Worker activates, _so that_ I always run the latest scanner code.
  - _Priority:_ Must | _State Transition:_ `N/A` | _INVEST:_ Verified.
  - _Given_ a valid `manifest.webmanifest` and icons, _When_ a new Service Worker takes over an existing installation (`hadPreviousController === true` and `!navigator.webdriver`), _Then_ the page reloads cleanly; initial SW install does not trigger a reload loop.

- **`US-028` — WCAG 2.1 AA Accessibility & Touch Ergonomics** (`UJ-001`–`UJ-008`)
  - _As a_ mobile or assistive-technology user, _I want_ `>= 48x48px` touch targets, `4.5:1` contrast, and `aria-live="polite"` OCR announcements, _so that_ Brickwork is accessible everywhere.
  - _Priority:_ Must | _State Transition:_ `N/A` | _INVEST:_ Verified.
  - _Given_ any public or authenticated `(app)` route, _When_ audited with `axe-core`, _Then_ 0 WCAG 2.1 AA violations occur and primary controls measure `>= 48x48px`.

- **`US-024` — Append-Only ISMS Audit Log** (`UJ-001`, `UJ-006`, `UJ-007`, `UJ-008`)
  - _As a_ compliance auditor, _I want_ security-critical mutations recorded in an append-only `audit_log` table, _so that_ Brickwork satisfies ISO 27001 A.8/A.10 (`DEC-001`).
  - _Priority:_ Must | _State Transition:_ `N/A` | _INVEST:_ Verified.
  - _Given_ any 2FA enrollment, entity/member change, expense deletion, or reimbursement state change, _When_ committed, _Then_ an immutable `audit_log` row is inserted (no update/delete endpoints exist for `audit_log`).
  - _Given_ a rejected `400`/`403` mutation, _When_ blocked, _Then_ no false success `audit_log` entry is recorded.

---

## 3. Story-to-State-Machine Traceability Matrix

| State Machine (`prd.md` §2) | Transition                                         | Triggering Story (`US-XXX`)  | Journey (`UJ-XXX`) |
| :-------------------------- | :------------------------------------------------- | :--------------------------- | :----------------- |
| **Reimbursement**           | `[*] -> none`                                      | `US-011`, `US-012`           | `UJ-003`, `UJ-004` |
| **Reimbursement**           | `[*] -> pending`                                   | `US-017`                     | `UJ-007`           |
| **Reimbursement**           | `pending -> none` (cancel claim)                   | `US-017`                     | `UJ-007`           |
| **Reimbursement**           | `pending -> approved`                              | `US-017`                     | `UJ-007`           |
| **Reimbursement**           | `pending -> rejected`                              | `US-017`                     | `UJ-007`           |
| **Reimbursement**           | `rejected -> pending`                              | `US-017`                     | `UJ-007`           |
| **Reimbursement**           | `approved -> settled`                              | `US-017`                     | `UJ-007`           |
| **OCR Capture**             | `idle -> scanning -> captured`                     | `US-008`, `US-025`           | `UJ-003`, `UJ-004` |
| **OCR Capture**             | `idle -> fallback_review` (manual)                 | `US-008`, `US-011`           | `UJ-003`           |
| **OCR Capture**             | `captured -> dewarped -> extracting`               | `US-009`, `US-010`           | `UJ-003`, `UJ-004` |
| **OCR Capture**             | `extracting -> review \| fallback_review -> saved` | `US-010`, `US-011`, `US-012` | `UJ-003`, `UJ-004` |
| **Mandatory 2FA**           | `[*] -> enrolled_pending -> verified`              | `US-001`, `US-002`           | `UJ-001`           |
| **Mandatory 2FA**           | `verified -> challenge_required -> verified`       | `US-003`                     | `UJ-001`           |

---

## 4. Automated Test Specification Matrix (`TEST-US-XXX`)

_(Consolidates and expands legacy `TEST_PLAN.md` from AC-14 to AC-25 + v2.0 compliance.)_

| Test ID           | Linked Story | Runner                                                                                             | Scope & Key Assertions (Positive + Negative)                                                                                                 |
| :---------------- | :----------- | :------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------- |
| `TEST-US-001-A/B` | `US-001`     | Playwright + Vitest                                                                                | Register with Valibot + Turnstile mock; reject `monthStartDay` 0/29, invalid Turnstile, and `429` rate limit.                                |
| `TEST-US-002-A/B` | `US-002`     | Playwright + Vitest                                                                                | Un-enrolled user redirected to `/2fa/setup`; API returns `403 TWO_FACTOR_SETUP_REQUIRED`; invalid TOTP rejected; valid TOTP unlocks `(app)`. |
| `TEST-US-003-A/B` | `US-003`     | Playwright                                                                                         | Login redirects to `/2fa/verify`; valid TOTP/backup code succeeds; repeated invalid codes trigger lockout.                                   |
| `TEST-US-004-A/B` | `US-004`     | Vitest + Playwright                                                                                | Non-enumerating `/forgot-password`, 1h SHA-256 token expiry, atomic consumption, and full session revocation.                                |
| `TEST-US-005-A/B` | `US-005`     | Vitest + Playwright                                                                                | Owner creates/renames/deletes Business entity (purging R2 keys); Personal delete (`400`) & non-owner (`403`) rejected.                       |
| `TEST-US-006-A/B` | `US-006`     | Vitest + Playwright                                                                                | Owner invites/updates/removes collaborator; unregistered email (`404`), duplicate (`400`), non-owner (`403`) rejected.                       |
| `TEST-US-007-A/B` | `US-007`     | Vitest (`billing.spec.ts`)                                                                         | SAST cycle math for days 1, 15, 28, Feb/leap year, Dec->Jan rollover regardless of runner TZ.                                                |
| `TEST-US-008-A/B` | `US-008`     | Vitest + Playwright                                                                                | Stability auto-snap freezes frame; denied camera shows Retry, Upload File, and Enter Manually.                                               |
| `TEST-US-009-A/B` | `US-009`     | Vitest (`document-scanner.spec.ts`, `image-filters.spec.ts`)                                       | Homography dewarp, degenerate quad reticle fallback, shadow division & EXIF-free canvas export.                                              |
| `TEST-US-010-A/B` | `US-010`     | Vitest (`extraction.spec.ts`) + Playwright                                                         | Resilient JSON/Markdown parse, `429` rate-limit & AI failure `{ fallback: true }`.                                                           |
| `TEST-US-011-A/B` | `US-011`     | Vitest (`PreSaveBottomSheet.svelte.spec.ts`) + Playwright                                          | Zero D1/R2 writes before Save; `amountCents <= 0` or future SAST date rejected (`400`) preserving form state.                                |
| `TEST-US-012-A/B` | `US-012`     | Vitest + Playwright                                                                                | Dual-stream R2 upload + SHA-256 digests saved in D1; R2 failure returns `500` without orphaned D1 row.                                       |
| `TEST-US-013-A/B` | `US-013`     | Vitest + Playwright                                                                                | `/api/receipts/...` streams for authorized tenant with `nosniff`/`CSP` headers; `401`/`403`/`404` handled cleanly.                           |
| `TEST-US-014-A/B` | `US-014`     | Vitest + Playwright                                                                                | Expense delete removes D1 row, both R2 keys, and logs `audit_log`; unauthorized (`403`) / missing (`404`) leaves state intact.               |
| `TEST-US-015-A/B` | `US-015`     | Vitest + Playwright                                                                                | Combinable filters (company, date, vendor, category, reimbursement status); unauthorized company filter returns `403`.                       |
| `TEST-US-016-A/B` | `US-016`     | Vitest + Playwright                                                                                | Company owner & creator edit/delete authorized expenses; non-owner peer mutation returns `403`.                                              |
| `TEST-US-017-A/B` | `US-017`     | Vitest + Playwright                                                                                | `pending -> approved -> settled`, `pending -> rejected -> pending`, `pending -> none`; non-owner/empty-reason returns `403`/`400`.           |
| `TEST-US-018-A/B` | `US-018`     | Playwright                                                                                         | Entity switcher sets `httpOnly` cookie and scopes dashboard/ledger; tampered cookie falls back safely.                                       |
| `TEST-US-019-A/B` | `US-019`     | Vitest (`currency.spec.ts`, `budget-calc.spec.ts`, `BudgetDonutChart.svelte.spec.ts`) + Playwright | Integer ZAR cents math, `0` target edge case, `<80%`/`80–99%`/`>=100%`, invalid `from > to` fallback, empty state CTA.                       |
| `TEST-US-020-A/B` | `US-020`     | Vitest + Playwright                                                                                | Owner & permitted member manage categories; unpermitted member gets `403`; deleting referenced category returns `409`.                       |
| `TEST-US-021-A/B` | `US-021`     | Vitest + Playwright                                                                                | Entity owner CRUDs payment cards & toggles default; non-owner returns `403`.                                                                 |
| `TEST-US-022-A/B` | `US-022`     | Vitest (`ocr-metrics.spec.ts`) + Playwright                                                        | `full_success` (0), `partial_fail` (1–3), `total_fail` (4); manual entries excluded from OCR metrics.                                        |
| `TEST-US-023-A/B` | `US-023`     | Playwright (`pwa.spec.ts`)                                                                         | Manifest, icons, SW `controllerchange` reload guarded against initial install & `navigator.webdriver`.                                       |
| `TEST-US-024-A/B` | `US-024`     | Vitest + Playwright                                                                                | Immutable `audit_log` rows written for 2FA, entity/member, delete, and reimbursement transitions; failed mutations not logged.               |
| `TEST-US-025-A/B` | `US-025`     | Playwright                                                                                         | Digital file upload dropzone accepts `<=10MB` images; rejects `>10MB` or invalid MIME (`400`).                                               |
| `TEST-US-026-A/B` | `US-026`     | Playwright                                                                                         | Dual-image modal toggles Original / Filtered OCR / Side-by-Side; `404` R2 key shows graceful placeholder.                                    |
| `TEST-US-027-A/B` | `US-027`     | Vitest (`extraction.spec.ts`) + Playwright                                                         | OCR card digits auto-select matching card in `PreSaveBottomSheet`; falls back to default card if unmatched.                                  |
| `TEST-US-028-A/B` | `US-028`     | Playwright (`accessibility.spec.ts`)                                                               | `axe-core` WCAG 2.1 AA (0 violations on auth + authenticated `(app)` routes), `>= 48px` targets, `aria-live="polite"`.                       |

---

## 5. Deferred Story / Journey Decisions

- **`DEF-001` (iOS Safari Camera):** Covered in `UJ-004` / `US-025` via the `/capture` file-upload dropzone.
- **`DEF-006` (Viewer Role):** `US-006` leaves `company_member.role` extensible for a future read-only `viewer` role.
