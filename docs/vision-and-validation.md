# Brickwork — Vision & Validation

**Version:** 2.0.0  
**Status:** Drafted (Pending Spec Audit Verification)  
**Canonical Index:** [docs/README.md](./README.md) | **Decision Register:** [docs/DECISION-REGISTER.md](./DECISION-REGISTER.md)

---

## 1. Problem Statement & Why Existing Solutions Fail

South African sole proprietors, small business owners, and households face a recurring end-of-month scramble: faded thermal till slips, mixed personal and company card purchases, and delayed visibility into category spend thresholds.

Existing tools fail at the **point of purchase**:

- **Accounting suites (Xero, QuickBooks, Sage):** Built for desktop bookkeepers weeks after the transaction; slow mobile capture, heavy sync overhead, and overkill for real-time till-point budget checks.
- **Generic receipt scanners:** Store unencrypted public URLs, lack multi-entity ZAR cycle math (e.g. 15th-to-14th payroll cycles in SAST), and fail on South African retail slip layouts (15% VAT lines, loyalty savings, cash tendered vs. total due).
- **Spreadsheets:** Zero receipt voucher retention for SARS Tax Administration Act (s29–32) audits and no real-time card-selection guidance at checkout.

---

## 2. Target Audience & Personas

| Persona                                    | Profile & Literacy                                                                                  | Usage Context                                                                                             | Primary Pain Points                                                                                                                  |
| :----------------------------------------- | :-------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------- |
| **Main Member / Business Owner**           | Tech-comfortable SME director or freelancer managing 1 personal profile + 1–5 Pty Ltd / CC entities | At retail checkouts, in parked cars (low light), or reviewing monthly budgets on Android Chrome / desktop | Deciding which card to swipe before exceeding a category cap; chasing lost slips for SARS tax audits; reviewing staff reimbursements |
| **Invited Collaborator (Member)**          | Employee or co-founder added to a business entity via email                                         | Capturing fuel, travel, or supply receipts on mobile during the workday                                   | Needs fast capture without accidentally altering company-wide budget targets unless explicitly permitted                             |
| **Accountant / Tax Auditor** _(via Owner)_ | Financial controller or owner auditing vouchers                                                     | Monthly reconciliation & SARS compliance checks                                                           | Needs original + enhanced OCR receipt scans, tamper-evident SHA-256 hashes, and immutable audit trails                               |

---

## 3. Core Value Proposition & Primary "Aha" Hook

- **Point-of-Purchase Velocity (< 2s OCR):** Open the PWA, aim at the till slip (auto-dewarp + shadow removal + Workers AI extraction), verify/tweak in a thumb-zone bottom sheet, and save—seeing updated ZAR category remaining budget immediately.
- **Multi-Entity Isolation + Reimbursements:** Seamlessly switch between Personal and Business profiles, or flag a Personal card purchase as reimbursable to a Business entity with an auditable approval workflow.
- **SARS-Ready Private Vault:** Every receipt voucher (original + enhanced OCR scan) is stored privately in Cloudflare R2 with EXIF stripped client-side and SHA-256 integrity digests recorded in D1.

---

## 4. Assumptions & Edge Risk Matrix

| Risk / Constraint                                  | Impact                                                                                                        | Mitigation in Brickwork v2.0                                                                                                                                                      |
| :------------------------------------------------- | :------------------------------------------------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Cloudflare Workers 128 MB Isolate Memory Limit** | Spreading large binary buffers (`[...uint8Array]`) or buffering R2 streams in memory can OOM-crash the Worker | Stream R2 `object.body` directly; cap extraction uploads (<= 10 MB) and client-downscale/crop before upload; pass compact binary payload to `AI.run` without full-array JS spread |
| **D1 Single-Writer SQLite Concurrency**            | Concurrent writes or unindexed FK cascades can hit lock contention or slow deletes                            | Keep transactions short and atomic (`db.batch` where needed); index all foreign keys; compute cycle aggregations via bounded SQL queries                                          |
| **Workers AI Latency & Markdown Output Drift**     | Vision model may exceed 2s or return conversational Markdown instead of strict JSON                           | Enforce `temperature: 0.1`, `max_tokens: 512`, resilient multi-format parser (`sanitizeExtractedReceipt`), and non-blocking manual-entry fallback                                 |
| **Low-Light / Crumpled Thermal Slips in Vehicles** | Glare, shadows, or angled shots degrade OCR accuracy                                                          | 4-point homography perspective dewarping, adaptive shadow division + unsharp masking, hardware torch toggle, and `1:2.2` long-slip framing                                        |
| **Mobile PWA Stale Service Worker Cache**          | Users on Android Chrome may run outdated scanner JS after deployments                                         | `controllerchange` auto-reload (`hadPreviousController` guard) + network-first HTML navigation                                                                                    |
| **Abuse / Credential Stuffing on Edge Auth & AI**  | Unprotected `/api/extract` or `/forgot-password` can exhaust Workers AI / Email quotas                        | Cloudflare Turnstile on public auth forms + Workers Rate Limiting bindings (`RATE_LIMITER_AUTH`, `RATE_LIMITER_OCR`)                                                              |

---

## 5. Anti-Goals (Strict Out-of-Scope for v2.0)

- **Native iOS / Android binaries** (PWA only; Android Chrome primary for live camera per `DEF-001`)
- **iOS Safari live camera viewfinder** (`DEF-001` — supported via `/capture` file-upload dropzone)
- **External accounting API sync** (Xero, QuickBooks, Sage — `DEF-002`)
- **Bank feed / Open Banking integrations**
- **Bulk CSV / PDF / Excel export** (`DEF-003`)
- **Multi-currency or multi-timezone support** (strictly ZAR integer cents and SAST UTC+2 — `DEF-004`)
- **Push / email budget-threshold alerts** (`DEF-005`)
- **Read-only `viewer` role** (`DEF-006`)

---

## 6. Quantitative Success Metrics (KPIs)

| Metric                            | Target                                              | Measurement Source                               |
| :-------------------------------- | :-------------------------------------------------- | :----------------------------------------------- |
| **AI Receipt Extraction Latency** | <= 2,000 ms (p95 under 4G)                          | `Server-Timing: ai-inference` & client telemetry |
| **OCR Full-Match Accuracy Rate**  | >= 75% (0 of 4 fields edited)                       | `ocr_accuracy_log` table in `/settings`          |
| **Edge SSR TTFB**                 | <= 150 ms (p95)                                     | Cloudflare Workers Observability                 |
| **Core Web Vitals**               | LCP <= 1.8s, INP <= 100ms, CLS <= 0.05              | Lighthouse / Web Vitals                          |
| **Accessibility Compliance**      | 0 WCAG 2.1 AA violations; >= 48x48px touch targets  | Playwright `@axe-core/playwright` E2E suite      |
| **Data Integrity**                | 0 orphaned R2 objects; 100% SHA-256 digest coverage | Atomic delete tests & D1 invariants              |

---

## 7. Deferred Questions & Working Assumptions

See [docs/DECISION-REGISTER.md](./DECISION-REGISTER.md) for full details on `DEF-001` through `DEF-006`.
