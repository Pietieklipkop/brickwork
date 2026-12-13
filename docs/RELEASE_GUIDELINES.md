# Brickwork — Feature Release & DevOps Guidelines

**Document Status:** Approved & Active  
**Version:** 1.0.0  
**Effective Date:** 2026-09-17  
**Owner:** Senior DevOps Manager / Architecture Team  
**Governing Standard:** [AGENTS.md](../AGENTS.md) | [ENTERPRISE_SYSTEM_SPECIFICATION.md](./ENTERPRISE_SYSTEM_SPECIFICATION.md)

---

## 1. Executive Summary & Policy Overview

This document defines the mandatory engineering and DevOps policy for releasing new features, enhancements, and bug fixes to the **Brickwork** platform. It provides an auditable, repeatable, and low-risk deployment lifecycle spanning specification, branch isolation, automated quality gates, user deployment authorization, Cloudflare edge delivery, and manual upstream merge governance.

### Core Release Mandates

1. **Specification Before Code (Spec-First):** No feature or fix may be coded without first formalizing or updating specifications in the `docs/` directory and obtaining user alignment.
2. **Branch Isolation:** Direct development commits to the `main` branch are strictly prohibited for feature releases. All work must occur on a release-prefixed branch (e.g., `feat/v1.1-...`).
3. **Quality Gate Verification:** No PR may be merged until all static analysis, lint, D1 migration, type checks, unit tests, end-to-end tests, and build steps pass with 0 errors.
4. **Pull Request & Protected `main` Governance:** All changes land via Pull Request using `.github/PULL_REQUEST_TEMPLATE.md` with all GitHub Actions CI checks (`lint-and-typecheck`, `db-migration-smoke`, `unit-tests`, `build-and-e2e`) passing.
5. **User Manual Merge Authority:** The user retains sole authority to merge the remote feature branch into `main` via GitHub. The agent must never force-push or merge into `main`.
6. **Explicit User Deployment Request Gate (From `main`):** The agent must **never** trigger a production deployment automatically. Production deployment to Cloudflare occurs **from `main` after PR merge** and **only** after the user explicitly commands it.
7. **Continuous Release Log Maintenance:** Every release (starting from initial Release v1.0) must be recorded in the [Release Log & Changelog](#6-release-log--changelog) in this document.

---

## 2. End-to-End Release Lifecycle

The release process follows seven sequential, interdependent phases:

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                          BRICKWORK FEATURE RELEASE PIPELINE                            │
├────────────────────────────────────────────────────────────────────────────────────────┤
│                                                                                        │
│  [ Phase 1: Specification ] ───► Update relevant docs/ files; confirm user approval   │
│               │                                                                        │
│  [ Phase 2: Branch Creation ] ─► Create isolated git branch: feat/vX.Y-<name>          │
│               │                                                                        │
│  [ Phase 3: Development & ] ───► Code in Svelte 5 / Run quality gates:                 │
│         Quality Gates            pnpm check + pnpm lint + db:migrate + tests + build   │
│               │                                                                        │
│  [ Phase 4: PR & CI Gate ] ────► Open PR with template; CI checks pass                 │
│               │                                                                        │
│  [ Phase 5: Manual Merge ] ────► User reviews & manually merges PR into main on GH     │
│               │                                                                        │
│  [ Phase 6: User Approval ] ───► AWAIT EXPLICIT DEPLOY REQUEST from user               │
│               │                                                                        │
│  [ Phase 7: Edge Deploy ] ─────► pnpm exec wrangler deploy from main                   │
│                                                                                        │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

---

### Phase 1: Specification & Documentation First

When a new feature, improvement, or bug fix is requested:

1. **Analyze and Cross-Reference:** Compare the request against existing specifications in `docs/`:
   - [prd.md](./prd.md) (RBAC, state machines, Epics `EP-XXX`)
   - [user-stories-and-journeys.md](./user-stories-and-journeys.md) (Journeys `UJ-XXX`, Stories `US-XXX`, `TEST-US-XXX`)
   - [tech-spec-and-schema.md](./tech-spec-and-schema.md) (Cloudflare bindings, D1 schema, migrations, R2 streaming)
   - [ui-ux-design.md](./ui-ux-design.md) (Routes, wireframes, UI attribute roster, Svelte 5 components)
   - [DESIGN_TOKENS.md](./DESIGN_TOKENS.md) (Colors, spacing, typography)
   - [COMPONENT_SPECS.md](./COMPONENT_SPECS.md) (Svelte component contracts)
   - [api-and-security.md](./api-and-security.md) (Valibot schemas, server contracts, Turnstile, ISMS audit)
   - [roadmap.md](./roadmap.md) (Phased delivery & `TEST-US-XXX` completion gates)
2. **Draft Spec Updates:** Write or update the formal specification in the impacted document(s).
3. **Seek User Sign-Off:** If architectural or UI adjustments deviate from established patterns, outline the changes and request explicit user confirmation before touching code.

---

### Phase 2: Feature Branch Creation

Once specifications are confirmed:

1. Ensure the local workspace is based on latest `origin/main`:
   ```bash
   git checkout main
   git pull origin main
   ```
2. Create and check out a dedicated release feature branch following the naming convention:
   ```bash
   # For new features in Release v1.1
   git checkout -b feat/v1.1-<feature-slug>

   # For bug fixes in Release v1.1
   git checkout -b fix/v1.1-<issue-slug>
   ```

#### Branch Naming Standard

| Type              | Pattern                                              | Example                             |
| :---------------- | :--------------------------------------------------- | :---------------------------------- |
| **Feature**       | `feat/v<Major>.<Minor>-<kebab-case-description>`     | `feat/v1.1-recurring-expenses`      |
| **Bug Fix**       | `fix/v<Major>.<Minor>-<kebab-case-description>`      | `fix/v1.1-tax-rate-rounding`        |
| **Refactor**      | `refactor/v<Major>.<Minor>-<kebab-case-description>` | `refactor/v1.1-ocr-pipeline-stream` |
| **Documentation** | `docs/v<Major>.<Minor>-<kebab-case-description>`     | `docs/v1.1-api-reference-update`    |

---

### Phase 3: Development & Quality Gate Verification

During development, all changes must strictly adhere to the updated specifications and architectural non-negotiables (Svelte 5 Runes, Integer ZAR Cents, SAST timezone, private R2 assets).

Before signaling completion, the code must satisfy all 5 mandatory quality gates:

```bash
# 1. Static Type Checking & Svelte Verification
pnpm check

# 2. Financial Math & SAST Cycle Unit Testing
pnpm test:unit --run

# 3. Playwright End-to-End Test Suite (Headless)
pnpm test:e2e

# 4. Lint & Local D1 Migration Smoke
pnpm lint
pnpm db:migrate:local

# 5. Production Cloudflare Workers Bundle Build
pnpm build
```

> [!IMPORTANT]  
> All 4 quality gates must exit with code `0`. Any lint warning, TypeScript failure, unit regression, or bundle size violation must be remediated before proceeding.

---

### Phase 4: Pull Request, CI Gate & Manual Merge into Main

1. Commit changes using Conventional Commits, push the feature branch to GitHub, and open a Pull Request against `main` using `.github/PULL_REQUEST_TEMPLATE.md`.
2. Confirm all GitHub Actions CI checks (`lint-and-typecheck`, `db-migration-smoke`, `unit-tests`, `build-and-e2e`) pass.
3. The user visits GitHub (`https://github.com/Pietieklipkop/brickwork`) to review and manually merge the PR into `main`.

---

### Phase 5: User Deployment Request Gate (Strict Hold)

Once the PR is merged into `main`:

1. **Strict Gate:** The agent **MUST STOP** and await the user's explicit instruction to deploy (e.g., _"Deploy to Cloudflare"_, _"Deploy release v2.0"_).
2. The agent must **NOT** deploy without this explicit authorization.

---

### Phase 6: Cloudflare Edge Deployment (From `main`)

Upon receiving the user's deployment request:

1. Check out `main` and pull latest (`git checkout main && git pull origin main`).
2. Run production deployment via Wrangler:
   ```bash
   pnpm exec wrangler deploy
   ```
3. Confirm the Cloudflare Workers edge deployment finishes successfully.
4. Validate edge endpoints and service health at:  
   `https://brickwork.dialogdev.net`
5. Report the live deployment confirmation and verification summary to the user.

---

### Phase 7: Release Log Update

1. Update the [Release Log & Changelog](#6-release-log--changelog) to reflect the completed deployment status.

---

## 3. Production Environment & Edge Bindings Reference

Deployments target the following production configuration:

| Resource                | Value / Identifier                               | Notes                                          |
| :---------------------- | :----------------------------------------------- | :--------------------------------------------- |
| **Worker Service**      | `brickwork`                                      | SvelteKit Cloudflare Workers runtime           |
| **Cloudflare Account**  | `bdd114ffa4f8ffaaf8b1c9bb4ee1bc85`               | Primary tenant account                         |
| **Production URL**      | `https://brickwork.dialogdev.net`                | Edge CDN custom domain                         |
| **D1 Database Binding** | `DB` (`brickwork-db`)                            | UUID: `e45e4c35-4001-4892-a31c-1a21d73acf54`   |
| **R2 Bucket Binding**   | `RECEIPTS_BUCKET` (`brickwork-receipts`)         | Private asset store with 5-year SARS retention |
| **Workers AI Binding**  | `AI` (`@cf/meta/llama-4-scout-17b-16e-instruct`) | Vision OCR extraction model                    |
| **Compatibility Date**  | `2026-09-16`                                     | `nodejs_als` compatibility flag enabled        |

---

## 4. Release Pre-Flight & Post-Flight Checklist

Before and after every release, verify each item:

### Pre-Flight Checklist (Lead Developer Responsibility)

- [x] Requirements aligned and specifications updated in `docs/`.
- [x] Release branch created and checked out (`feat/v1.4-multiple-payment-cards-per-entity`).
- [x] Code implemented using Svelte 5 runes and integer ZAR cents math.
- [x] `pnpm check` passes (0 errors, 0 warnings).
- [x] `pnpm test:unit --run` passes (all 65 unit & component tests green).
- [x] `npx playwright test` passes (all 17 E2E suites green).
- [x] `pnpm build` creates production bundle in `.svelte-kit/cloudflare/_worker.js`.
- [x] Awaiting explicit user deploy request (Holding at Phase 4 Gate).

### Post-Flight Checklist (DevOps & User Responsibility)

- [x] Changes committed with descriptive conventional commit.
- [x] Feature branch pushed to GitHub `origin <branch-name>`.
- [x] `npx wrangler deploy` executed successfully.
- [x] Live edge URL verified: `https://brickwork.stefanvandyk3.workers.dev`.
- [x] Release log in `docs/RELEASE_GUIDELINES.md` updated with commit hash and timestamp.
- [ ] User notified to perform manual merge into `main` on GitHub.

---

## 5. Rollback & Disaster Recovery Protocol

In the event that an edge deployment exhibits critical regressions:

1. **Instant Cloudflare Rollback:** Use Wrangler to immediately rollback to the previous active deployment:
   ```bash
   npx wrangler rollback
   ```
2. **Database Integrity Check:** Verify D1 migrations have not left orphaned or partially transformed tables. D1 backups/snapshots can be restored via Wrangler if required.
3. **Hotfix Branch Creation:** Branch from the last known good commit on `main`:
   ```bash
   git checkout -b fix/vX.Y-hotfix-<issue> main
   ```
4. Follow standard quality gates and redeploy upon user instruction.

---

## 6. Release Log & Changelog

This log is the permanent record of all production releases for the Brickwork platform.

### Release Summary Table

| Version       | Release Date | Branch / Commit                                                                                                              | Status                | Description                                                                                                                                                       |
| :------------ | :----------- | :--------------------------------------------------------------------------------------------------------------------------- | :-------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **v1.0.0**    | 2026-09-16   | `main` ([`eb0dffd`](https://github.com/Pietieklipkop/brickwork/commit/eb0dffd))                                              | **Released**          | Initial production release: Full Edge PWA (AC-01 - AC-14), D1 SQLite ORM, R2 receipts, Workers AI OCR, Svelte 5 Runes.                                            |
| **v1.1.0**    | 2026-09-17   | [`182be1c`](https://github.com/Pietieklipkop/brickwork/commit/182be1c) (`fix/v1.1-anonymize-registration-placeholders`)      | **Released (Merged)** | Fix: Anonymize registration form placeholders (John Doe, john.doe@example.com).                                                                                   |
| **v1.2.0**    | 2026-09-17   | [`7f7090e`](https://github.com/Pietieklipkop/brickwork/commit/7f7090e) (`feat/v1.2-company-members-and-reimbursements`)      | **Released (Merged)** | Feature: Company collaboration (members & granular RBAC) & Personal reimbursable expense tracking.                                                                |
| **v1.3.0**    | 2026-09-18   | [`0fc80fb`](https://github.com/Pietieklipkop/brickwork/commit/0fc80fb) (`feat/v1.3-dashboard-charts-date-filter-upload`)     | **Released (Merged)** | Feature: Dashboard date range filtering (AC-17), visual budget Donut/Pie charts (AC-18), and dedicated digital/email receipt file upload (AC-19).                 |
| **v1.4.0**    | 2026-09-20   | [`345c4e0`](https://github.com/Pietieklipkop/brickwork/commit/345c4e0) (`feat/v1.4-multiple-payment-cards-per-entity`)       | **Released (Merged)** | Feature: Multiple payment cards/accounts management per entity for Personal and Business profiles (AC-20).                                                        |
| **v1.5.0**    | 2026-09-21   | [`2580cc8`](https://github.com/Pietieklipkop/brickwork/commit/2580cc8) (`feat/v1.5-receipt-ocr-filters-and-auto-crop`)       | **Released (Merged)** | Feature: Receipt OCR Preprocessing, Reticle Auto-Crop, Dual-Stream Storage & AI Prompt Optimization (AC-21).                                                      |
| **v2.0.0-s2** | 2026-12-12   | `main` ([`096d422`](https://github.com/Pietieklipkop/brickwork/commit/096d422))                                              | **Released**          | Security & Infra Hardening (Slices 1–2): D1 migrations `0005`–`0006`, mandatory TOTP 2FA, Turnstile, rate limiting, fail-closed hooks, `brickwork.dialogdev.net`. |
| **v2.1.0**    | 2026-12-13   | `main` ([`23e4912`](https://github.com/Pietieklipkop/brickwork/commit/23e4912)) (`feat/v2.1-quick-capture-corner-detection`) | **Released**          | Quick Capture CV Corner Detection Overhaul (viewport ROI masking, bright-paper isolation, Sobel fallback, anti-glare padding) & interactive `CornerAdjustModal`.  |

---

### Detailed Release Notes

#### Version 1.0.0 — 2026-09-16 (Initial Production Release)

- **Deployment Status:** Live at `https://brickwork.stefanvandyk3.workers.dev`
- **Git Commit:** `eb0dffd`
- **Lead Engineer / Author:** Antigravity AI & Stefan van Dyk
- **Scope & Highlights:**
  - **Full Edge PWA Architecture:** SvelteKit 2 running natively on Cloudflare Workers with `@sveltejs/adapter-cloudflare`.
  - **D1 Database with Drizzle ORM:** Schema definitions, relations, indices, and migrations for `users`, `sessions`, `accounts`, `verifications`, `entities`, `budget_cycles`, `categories`, and `expenses`.
  - **Secure Authentication (Better Auth):** Email/password credentials, password hashing, session cookies, and multi-tenant user scoping.
  - **Private R2 Receipt Ingestion:** Direct streaming upload to Cloudflare R2 bucket `brickwork-receipts` with UUID asset isolation and deletion cascade.
  - **Cloudflare Workers AI OCR:** On-the-fly receipt vision extraction using `@cf/meta/llama-3.2-11b-vision-instruct` extracting merchant, total, date, and suggested category.
  - **Financial Math & SAST Cycle Math:** Strictly integer ZAR cents math, canonical SAST (UTC+2) monthly cycle boundary calculations.
  - **Mobile-First UI/UX:** DaisyUI 5 custom theme, bottom-sheet review modal, 48px touch targets, full offline-ready PWA service worker and manifest.
  - **Quality Gates:** 100% passing Vitest unit tests, Playwright E2E suites verifying all 14 core Acceptance Criteria (AC-01 through AC-14).

---

#### Version 1.1.0 — 2026-09-17 (Feature & Fix Release)

- **Deployment Status:** Deployed to Cloudflare Workers (Version ID: `0b06d804-1d32-4a5b-a147-9af172118627`)
- **Target Branch:** `fix/v1.1-anonymize-registration-placeholders` (Commit: `182be1c`)
- **Merge Status:** Branch pushed to GitHub, awaiting manual user merge into `main`.
- **Scope & Highlights:**
  - **Anonymize Registration Placeholders:** Replaced personal developer name and email address in `/register` view input placeholders with neutral mock identifiers (`"John Doe"` and `"john.doe@example.com"`).
  - **Automated Regression Guard:** Added Playwright E2E test verifying registration placeholder attributes.

---

#### Version 1.2.0 — 2026-09-17 (Feature Release: Company Collaboration & Reimbursements)

- **Deployment Status:** Deployed to Cloudflare Workers (Version ID: `5af4fb23-906a-42c2-9f71-f33fb7c751d0`)
- **Target Branch:** `feat/v1.2-company-members-and-reimbursements` (Commit: `7f7090e`)
- **Merge Status:** Branch pushed to GitHub, awaiting manual user merge into `main`.
- **Scope & Highlights:**
  - **Company Member Collaboration (AC-15):** Enable adding registered users by email to any company, allowing them to switch entities, view all company expenses, and log receipts/expenses.
  - **Granular Category Management Toggle:** When adding/managing members, owner can toggle whether the member can create/edit/delete categories and monthly spend targets. Non-permitted members view categories in read-only mode.
  - **Personal Reimbursable Expense Tracking (AC-16):** Context-aware toggle in `/capture` and `PreSaveBottomSheet` when in Personal profile to flag expenses as reimbursable and associate them with a designated business company.
  - **Ledger Badging:** Display `Reimbursable • [Company Name]` badges in `/expenses`.

---

#### Version 1.3.0 — 2026-09-18 (Feature Release: Dashboard Charts, Date Range Filter & Receipt Upload)

- **Deployment Status:** Deployed to Cloudflare Workers (Version ID: `f28c061e-d84e-4410-ab6d-8484b4d09c43`)
- **Target Branch:** `feat/v1.3-dashboard-charts-date-filter-upload` (Commit: `0fc80fb`)
- **Merge Status:** Branch pushed to GitHub, awaiting manual user merge into `main`.
- **Scope & Highlights:**
  - **Dashboard Date Range Filter (AC-17):** Filter trigger on the Active Cycle card allowing custom from/to date filtering. When active, displays a warning indicator color and updates all dashboard metrics.
  - **Budget Utilization Donut/Pie Chart (AC-18):** Replaces 3 static metric blocks with an SVG Donut/Pie chart visualizing Spend vs Remaining Budget vs Monthly Target with high-density badges, saving screen real estate.
  - **Digital/Email Receipt File Upload (AC-19):** Dedicated file upload dropzone in `/capture` for uploading receipt screenshots and invoices without requiring a live camera feed.

---

#### Version 1.4.0 — 2026-09-20 (Feature Release: Multiple Payment Cards per Entity)

- **Deployment Status:** Deployed to Cloudflare Workers (Version ID: `378b8516-b171-4764-af00-d2b3a99917fb`)
- **Target Branch:** `feat/v1.4-multiple-payment-cards-per-entity` (Commit: `345c4e0`)
- **Merge Status:** Branch pushed to GitHub, awaiting manual user merge into `main`.
- **Scope & Highlights:**
  - **Multiple Payment Cards per Entity (AC-20):** Allows users to add, rename, set default, and delete multiple payment cards/accounts for both Personal profiles and Business entities.
  - **Settings UI Management:** New payment card management section in `/settings` scoped dynamically to the currently active entity (Personal or Business).
  - **Seamless Capture Integration:** In `/capture`, the pre-save bottom sheet dynamically lists all active entity cards with the designated default automatically pre-selected.
  - **Expense Ledger Visibility:** Expenses in `/expenses` display the payment card name used to settle the transaction.

---

#### Version 1.5.0 — 2026-09-21 (Feature Release: Receipt OCR Preprocessing & Reticle Auto-Crop)

- **Deployment Status:** Deployed to Cloudflare Workers (Version ID: `9fda95c5-48e7-45fd-94e5-217730c1292f`)
- **Target Branch:** `feat/v1.5-receipt-ocr-filters-and-auto-crop` (Commit: `2580cc8`)
- **Merge Status:** Branch pushed to GitHub, awaiting manual user merge into `main`.
- **Scope & Highlights:**
  - **Reticle-Locked Viewfinder Auto-Crop (AC-21):** Viewfinder snapshots are mapped and cropped directly to the user-visible reticle alignment frame (accounting for CSS `object-cover` geometry), removing 75% background clutter and boosting optical text resolution by 3x–4x.
  - **Client-Side Document Filter Pipeline:** Lightweight Canvas 2D image processing (< 40ms) applying:
    1. _Grayscale Normalization_: Rec. 601 luma weighting stripping distracting background table colors.
    2. _Adaptive Shadow Division_: Local background illumination division completely removing phone and hand cast shadows across the slip.
    3. _Auto-Levels Contrast_: Stretches 2nd–98th percentile histogram values to `[0, 255]`, turning faint grey thermal print into deep black.
    4. _High-Frequency Unsharp Masking_: 3x3 Laplacian sharpening convolution kernel crispening dot-matrix characters and decimal points.
  - **Dual-Stream Storage Architecture:** Clean natural-color cropped photos are saved to Cloudflare R2 (`RECEIPTS_BUCKET`) for legal accounting records, while high-contrast enhanced images are routed to `/api/extract` for Workers AI parsing.
  - **Dynamic Workers AI Vision Prompting:** Injects company categories dynamically into the system prompt and adds explicit South African retail till slip disambiguation rules (`TOTAL DUE` vs `15% VAT`, `CHANGE`, `CASH TENDERED`, and discounts).
  - **Quality Gates:** 100% passing Vitest unit & component tests (75 tests), Playwright E2E suites (17 tests), and Svelte type-check (0 errors, 0 warnings).

---

#### Version 1.6.0 — 2026-09-26 (Feature Release: Payment Card Detection, Torch Control & Resilient Receipt OCR)

- **Deployment Status:** Ready for deployment to Cloudflare Workers
- **Target Branch:** `feat/v1.6-card-detection-torch-and-robust-ocr`
- **Scope & Highlights:**
  - **Payment Card Detection & Auto-Matching (AC-22):** The receipt OCR engine automatically extracts card digits (e.g. `0855`, `5851`, `1357`) and payment brand (`Visa Credit`, `Mastercard`), and auto-selects the matching company card in `PreSaveBottomSheet`. Displays an `Auto-matched from slip` badge.
  - **Optional Card Number Field in Settings:** Added an optional `cardNumber` input field when creating or editing payment cards in `/settings`. Strictly non-mandatory per user privacy preference.
  - **D1 Migration `0002_add_card_number_to_payment_account.sql`:** Applied to both local and remote Cloudflare D1 databases.
  - **Resilient Multi-Format Extraction Parser:** Fixed critical bug where Llama-3.2-Vision conversational Markdown output (e.g. `**Vendor Name:** Crave and Co`, `**Amount:** 35.00`) caused JSON parsing to fail and default to `Unknown Vendor` and `R0.00`. Added line-by-line fallback key-value extraction and token-based category matching.
  - **Car Ergonomics: Hardware Torch / Flashlight Toggle:** Added an in-viewfinder flashlight toggle button utilizing `MediaStreamTrack.applyConstraints({ advanced: [{ torch: true }] })` to provide illumination in dark car interiors.
  - **Car Ergonomics: Aspect Ratio Toggle:** Added in-viewfinder switcher between `Standard (3:4)` and `Long Slip (1:2.2)` to ensure long till slips (grocery & restaurant receipts) are captured without cutting off totals or card numbers.
  - **Motion Blur & Focus Quantification:** Implemented `calculateSharpnessScore` using Laplacian focus variance to measure edge sharpness.
  - **Optimized Workers AI Inference:** Configured `max_tokens: 512, temperature: 0.1` and explicit year/dot-matrix digit disambiguation prompting.
  - **Quality Gates:** 100% passing Vitest tests (80 unit & component tests), 100% passing Playwright E2E suites (17 tests), and Svelte type-check (0 errors, 0 warnings).

---

#### Version 1.7.0 — 2026-09-28 (Feature Release: AI Receipt OCR Accuracy Tracking & Audit Metrics)

- **Deployment Status:** Ready for deployment to Cloudflare Workers (awaiting user authorization)
- **Target Branch:** `feat/v1.6-card-detection-torch-and-robust-ocr`
- **Scope & Highlights:**
  - **AI OCR Accuracy Tracking Engine (AC-23):** Systematically detects and records whether users modify AI-extracted receipt fields prior to saving across the 4 key financial fields: Vendor Name, Amount, Date, and Category.
  - **Strict Classification Logic:**
    - `total_fail`: All 4 fields changed by user before persisting.
    - `partial_fail`: 1 to 3 fields changed by user.
    - `full_success`: 0 fields changed (all AI-suggested fields kept as-is).
  - **D1 Schema & Migration (`0003_add_ocr_accuracy_log.sql`):** Created and successfully applied to both local and remote Cloudflare D1 databases (`brickwork-db`). Tracks deltas, field counts, before-and-after values, and raw AI extraction snapshots.
  - **Capture Flow Integration:** Automatically computes delta comparisons on receipt submission in `/capture` and records log entries into `ocr_accuracy_log`.
  - **Settings UI Accuracy Dashboard & Audit Table:**
    - Summary KPI cards in `/settings`: Total Scans Analyzed, Full Match % (green), Partial Fail % (amber), Total Fail % (rose), and individual field accuracy rates (Vendor, Amount, Date, Category).
    - Status filter pills (`All`, `Success`, `Partial`, `Fail`) for targeted auditing.
    - Comprehensive Audit Breakdown table with formatted SAST timestamps, status badges, and side-by-side extracted vs final values (with red/amber strike-through on altered fields).
  - **Zero-Downtime Historical Backfill:** On load, safely backfills existing historical expenses with raw AI extraction data so the metrics table is immediately populated with real historical data.
  - **Quality Gates:** 100% passing Vitest unit & component tests (86/86 passing), 100% passing Playwright E2E suites (17/17 passing), and `svelte-check` (0 errors, 0 warnings). Production Cloudflare Workers bundle build validated.

---

#### Version 1.8.0 — 2026-10-05 (Feature Release: Dual-Stream Receipt Image Storage: Original & Enhanced OCR Scans)

- **Deployment Status:** Deployed to Cloudflare Workers (Version ID: `49c24172-d87b-4012-9d51-49f6f9fe44b2`)
- **Target Branch:** `feat/v1.8-save-filtered-ocr-receipt-image` (Commit: `b02141d`)
- **Merge Status:** Branch pushed to GitHub, awaiting manual user merge into `main`.
- **Scope & Highlights:**
  - **Dual-Stream Receipt Storage (AC-24):** Upon receipt capture or file upload, both the natural-color cropped receipt photo and the preprocessed, shadow-removed, high-contrast OCR image are saved to Cloudflare R2 (`RECEIPTS_BUCKET`).
  - **D1 Schema & Migration (`0004_add_ocr_image_key_to_expense.sql`):** Added `ocr_image_key` column to `expense` table and applied migration to both local and remote Cloudflare D1 databases.
  - **Storage Architecture & Key Conventions:**
    - Original photo: `receipts/{companyId}/{year}/{month}/{expenseId}.webp` (stored in `receipt_image_key`)
    - Enhanced OCR scan: `receipts/{companyId}/{year}/{month}/{expenseId}-ocr.jpg` (stored in `ocr_image_key`)
  - **Atomic Deletion:** Deleting an expense automatically removes both the original and filtered OCR images from R2 storage.
  - **Expenses Ledger & Interactive Image Viewer:**
    - Dedicated interactive pill buttons in `/expenses` (`[ Original ]` and `[ OCR Scan ]`) and an eye preview button allow users to immediately view either image variant or open side-by-side.
    - Enhanced image preview modal features a 3-way toggle (`[ Original ]`, `[ Filtered OCR ]`, `[ Side-by-Side ]`).
    - Side-by-side comparison view renders a dual-column layout with synchronized preview and full-resolution links, letting users directly contrast the original photo against the preprocessed OCR scan sent to Workers AI.
  - **Quality Gates:** 100% passing Vitest unit & component tests (86/86 passing across 11 test suites), 100% passing Playwright E2E suites (17/17 passing), and `svelte-check` (0 errors, 0 warnings). Production Cloudflare Workers build verified.

---

#### Version 1.9.0 — 2026-10-07 (Feature Release: Real-Time Document Detection, 4-Point Homography Perspective Dewarping & Auto-Capture)

- **Deployment Status:** Deployed to Cloudflare Workers (Version ID: `9df2bd7e-13b0-4b5d-b9a8-0802f2683d3f`)
- **Target Branch:** `feat/v1.9-document-scanner-and-perspective-dewarp` (Commit: `e7e57c3`)
- **Merge Status:** Branch pushed to GitHub, awaiting manual user merge into `main`.
- **Scope & Highlights:**
  - **Real-Time Quadrilateral Document Detection (AC-25):** Viewfinder runs a lightweight, frame-throttled edge and contour detector on downscaled video frames, computing paper boundaries via Otsu binarization and convex polygon approximation.
  - **Dynamic Viewfinder Boundary Overlay:** Renders an animated SVG quadrilateral boundary overlay with glowing corner nodes that tracks the physical receipt in the camera feed.
  - **Projective Homography Perspective Dewarping:** 4-point projective homography transform (Heckbert inverse quad mapping with bilinear interpolation) unwarps trapezoidal/angled receipt captures into flat, top-down rectangular scans before filter enhancement and storage.
  - **Stability Auto-Capture & Manual Override:** Auto-snaps receipt photo when the 4 corners remain stationary and motion blur is low, with manual shutter button and corner fallback.
  - **Interactive Corner Fine-Tuning UI:** Allows users to adjust the 4 corner points with touch-friendly magnifying loupes if manual crop refinement is desired.

---

#### Version 1.9.1 — 2026-10-08 (Enhancement Release: Resilient Hull Detection, Sweeping Laser HUD, PWA Auto-Reload)

- **Deployment Status:** Deployed to Cloudflare Workers (Version ID: `0fd43d66-42f3-4d3e-bec8-a98470b9145e`)
- **Target Branch:** `feat/v1.9-document-scanner-and-perspective-dewarp` (Commit: `c8319fe`)
- **Merge Status:** Branch pushed to GitHub, awaiting manual user merge into `main`.
- **Scope & Highlights:**
  - **Camera DOM Binding Lifecycle Fix:** Removed conditional `{#if cameraActive}` wrapping around the `<video>` element, ensuring `bind:this={videoEl}` is bound immediately upon component mount rather than being unmounted, resolving the mobile "Camera Unavailable" fallback when camera hardware stream was already active. Added starting spinner state and "Retry Camera" button.
  - **PWA Stale Cache Auto-Update (`controllerchange`):** Automatically reloads the application when a new Service Worker takes over an existing installation (`hadPreviousController`), ensuring mobile users immediately receive newly deployed scanner code without manual cache clearing. Guarded against initial installation and automated test runners (`navigator.webdriver`).
  - **Combinatorial Convex Hull Maximal-Area Quad Detection (`findMaxAreaQuadFromHull`):** Replaces rigid RDP 4-vertex polygon approximation with combinatorial maximal-area quad selection from convex hull points, reliably detecting crumpled, folded, or curved retail receipts even when fingers or edges break simple polygon approximations.
  - **Multi-Threshold Adaptive Binarization:** Multi-pass Otsu threshold search (`[otsu, otsu - 20, otsu + 20]`) allowing document detection across dim car cabins, shadows, and reflective glare.
  - **Sweeping Laser Scanning Beam & Live HUD:** Viewfinder features an animated emerald laser beam scanning across the frame, active `🔍 Scanning for receipt...` indicator transitioning to `🟢 Document Locked` with animated stability progress bar, `v1.9 AI Scanner` header badge, and `⚡ Auto-Snap` toggle button.
  - **Perspective Dewarping Badge:** Pre-save review bottom sheet indicates `📐 Perspective Dewarped` alongside OCR confidence.
  - **Quality Gates:** 100% passing Vitest unit & component tests (103/103 tests across 12 test suites), 100% passing Playwright E2E tests (17/17 tests), and `svelte-check` (0 errors, 0 warnings). Production Cloudflare Workers build verified.

---

#### Version 1.9.2 — 2026-10-14 (Fix Release: Viewfinder Freeze on Capture & Image Synchronization)

- **Deployment Status:** Deployed to Cloudflare Workers (Version ID: `d4c8fdb2-6dd2-44f2-9231-b7172896a3dd`)
- **Target Branch:** `feat/v1.9-document-scanner-and-perspective-dewarp` (Commit: `0bbd976`)
- **Merge Status:** Branch pushed to GitHub, awaiting manual user merge into `main`.
- **Scope & Highlights:**
  - **Instant Viewfinder Freeze on Capture:** When a picture is taken (via auto-snap or manual shutter button), `videoEl.pause()` and `stopDetectionLoop()` are invoked synchronously. Live tracking polygons, corner nodes, laser scan beam, and shutter controls are immediately hidden. The viewfinder freezes on the exact captured frame with a dedicated "Receipt Captured • Dewarping & extracting details..." visual badge.
  - **Immutable Single-Source Frame Snapshot:** Captures the video frame synchronously into an off-screen `HTMLCanvasElement` at the moment of shutter trigger. Both the natural-color original image saved to Cloudflare R2 and the high-contrast enhanced image sent to Workers AI OCR are derived from this single immutable canvas, guaranteeing zero temporal discrepancy between the saved voucher and the extracted financial fields.
  - **Capture Concurrency Token & Background Suppression:** Added `paused={showReview || isProcessing}` prop to `CameraViewfinder` and an `activeCaptureId` concurrency token in `/capture`, guaranteeing that background camera loops or duplicate auto-snaps cannot trigger while the pre-save review sheet is open, eliminating race conditions where subsequent frames overwrote the saved receipt image.
  - **Interactive Receipt Lightbox Zoom:** Added a tap-to-enlarge zoom feature in `PreSaveBottomSheet` on the receipt thumbnail, allowing users to tap and visually inspect the full dewarped receipt image before persisting.
  - **Quality Gates:** 100% passing Vitest unit & component tests (103/103 tests across 12 test suites), 100% passing Playwright E2E tests (17/17 tests), and `svelte-check` (0 errors, 0 warnings). Production Cloudflare Workers build verified.

---

#### Version 2.0.0-rc1 — 2026-12-12 (Stage 3 Hardening & Stabilization: Slices 1–8)

- **Deployment Status:** Deployed to Cloudflare Workers from `main` (Commit: `af842b8`, Version ID: `e0f4bfee-b4bd-46e3-893e-4f837e7965b2`, URL: `https://brickwork.dialogdev.net`)
- **Merged PRs:** `#2`–`#13`
- **Scope & Highlights:**
  - **Edge, Schema & R2 Streaming (Slice 1):** Updated `wrangler.jsonc` (`nodejs_compat`, `observability`, `RATE_LIMITER_AUTH`, `RATE_LIMITER_OCR`, `EMAIL`), applied `0005_*.sql` (`two_factor`, SARS SHA-256 digests, reimbursement status, `audit_log`, FK indexes), and hardened R2 streaming (`FixedLengthStream` + `DigestStream('SHA-256')`, chunked entity purge).
  - **Auth, Mandatory TOTP 2FA & Turnstile (Slice 2):** Enforced mandatory TOTP 2FA (`twoFactor`), Turnstile siteverify (`PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY`), rate limiting, fail-closed `hooks.server.ts`, and security headers.
  - **Domain & CV Pipelines (Slices 3–4):** Hardened integer ZAR cents, SAST billing cycles, extraction parser, OCR accuracy metrics, shared Valibot `schemas.ts`, and bounded homography/filter CV pipeline.
  - **App Shell, Capture, Ledger & Settings (Slices 5–8):** Hardened `HttpOnly` `brickwork_active_company` cookie, PWA service worker, WCAG 2.1 AA design tokens, `POST /api/extract` + atomic D1+R2 `/capture`, `/dashboard`, paginated `/expenses` (Owner+Creator RBAC & reimbursement state machine), `/api/receipts/[...key]`, and decomposed `/settings` into 6 modular section components with `409` category delete guard and paginated OCR audit.

---

#### Version 2.0.0-rc2 — 2026-12-13 (Stage 3 Slice 9: Authenticated E2E & A11y Suite + Production Runtime Fixes)

- **Deployment Status:** Deployed to Cloudflare Workers from `main` (Commit: `2a20757`, Version ID: `54f4ca21-73fa-4a46-8e23-8932e7129b24`, URL: `https://brickwork.dialogdev.net`)
- **Merged PR:** `#14`
- **Scope & Highlights:**
  - **Authenticated E2E & WCAG 2.1 AA Suite (`e2e/`):** Added RFC 6238 TOTP helper (`e2e/helpers/auth.ts`), authenticated auth/2FA/backup-code/forgot-password tests, mocked `/api/extract` + fallback + invalid MIME + ledger/R2/entity-switcher tests, two-context RBAC (`403`/`409`/`401`) + reimbursement state machine tests, and authenticated `axe-core` WCAG 2.1 AA audits across `/2fa/setup`, `/dashboard`, `/expenses`, `/capture`, and `/settings`.
  - **Production Fixes Uncovered by E2E:** Fixed Svelte 5 `{6}`/`{4}` interpolation in `pattern` attributes (`src/routes/2fa/setup/+page.svelte`, `src/lib/components/settings/PaymentAccountsSection.svelte`) and fixed `workerd` `Inter-TransformStream ReadableStream.pipeTo()` error in `uploadReceiptStreamToR2` (`src/lib/server/storage.ts`).

---

#### Version 2.0.0 — 2026-12-13 (General Availability: Stage 4 Final Hardening & Production Release)

- **Deployment Status:** Deployed to Cloudflare Workers from `main` (Commit: `1a5c1f3`, Version ID: `9395974c-100c-461e-a7aa-9a7c9f520169`, URL: `https://brickwork.dialogdev.net`)
- **Merged PR:** `#15`
- **Scope & Highlights:**
  - **Strict ESLint & 0-Warning Hardening:** Removed temporary Stage 1 `'warn'` block from `eslint.config.js` and resolved all 49 pre-existing warnings (`0` errors, `0` warnings across `pnpm check` and `pnpm lint`), including `resolve()` from `$app/paths`, writable `$derived`, `SvelteURLSearchParams`, and strict `unknown` error narrowing.
  - **Release Verification:** Verified `< 85 kB` gzip client bundle budget (largest JS chunk `21,041 B` gzip, shared CSS `23,444 B` gzip), D1 Time Travel bookmark (`0000008e-00000000-00005140-0cbb436b66a4fbae842e118c662c5d47`), and production security headers on `https://brickwork.dialogdev.net`.

---

#### Version 2.1.0 — 2026-12-13 (Quick Capture CV Corner Detection Overhaul & Interactive Adjust Corners)

- **Deployment Status:** Deployed to Cloudflare Workers from `main` (Commit: `23e4912`, Version ID: `2c5c2b20-9f3d-46c3-87dd-1f0f840096d4`, URL: `https://brickwork.dialogdev.net`)
- **Merged PR:** `#17`
- **Scope & Highlights:**
  - **CV Pipeline Overhaul (`document-scanner.ts`, `image-filters.ts`):** Added visible-viewport `roi` masking (`calculateVisibleVideoRoi`), `boxBlur3x3`, `computeSobelMagnitude`, bright-paper connected-component isolation (`extractTopConnectedComponents`), Sobel edge-guided fallback for light-on-light surfaces, `scoreCandidateQuad` rejection of textured-desk false positives, and `padQuad(detectedQuad, 0.02)`.
  - **Interactive `CornerAdjustModal.svelte`:** Non-blocking 4-corner pointer-drag and Arrow-key crop refiner accessible from `PreSaveBottomSheet.svelte` (`Adjust Corners`) using `reprocessImageBlobWithQuad` with zero extra taps on the happy path.
