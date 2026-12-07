# AGENTS.md — Brickwork Engineering & Design Workflow Rules

You are working on **Brickwork**, a mobile-first Progressive Web Application (PWA) designed for real-time point-of-purchase expense tracking, multi-entity tax budgeting, and automated Cloudflare AI receipt extraction.

---

## 1. Governing Specifications (Living Sources of Truth)

Before proposing or executing any code, architecture, or design changes, you **MUST** consult [`docs/README.md`](./docs/README.md) for the canonical reading order, [`docs/DECISION-REGISTER.md`](./docs/DECISION-REGISTER.md) for confirmed/deferred decisions, and trace all work to `EP-XXX`, `UJ-XXX`, `US-XXX`, and `TEST-US-XXX` IDs:

| Step / Role               | File Path                                                                                                                                                                                                                                                                                                                                                                                                                     | Scope & Authority                                                                                    |
| :------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------- |
| **Spec Index**            | [docs/README.md](./docs/README.md)                                                                                                                                                                                                                                                                                                                                                                                            | Canonical reading order & verification status tracker                                                |
| **Decision Register**     | [docs/DECISION-REGISTER.md](./docs/DECISION-REGISTER.md)                                                                                                                                                                                                                                                                                                                                                                      | Confirmed v2.0 decisions (`DEC-001`–`DEC-007`) & deferred items (`DEF-001`–`DEF-006`)                |
| **1. Vision**             | [docs/vision-and-validation.md](./docs/vision-and-validation.md)                                                                                                                                                                                                                                                                                                                                                              | Problem statement, personas, edge risk matrix, anti-goals, KPIs                                      |
| **2. PRD**                | [docs/prd.md](./docs/prd.md)                                                                                                                                                                                                                                                                                                                                                                                                  | RBAC matrix, entity state machines, Epics (`EP-001`–`EP-008`), NFRs & compliance                     |
| **3. Journeys & Stories** | [docs/user-stories-and-journeys.md](./docs/user-stories-and-journeys.md)                                                                                                                                                                                                                                                                                                                                                      | End-to-end journeys (`UJ-001`–`UJ-008`), stories (`US-001`–`US-028`), `TEST-US-XXX` matrix           |
| **4. UI/UX Design**       | [docs/ui-ux-design.md](./docs/ui-ux-design.md)                                                                                                                                                                                                                                                                                                                                                                                | Route tree, wireframes, UI attribute roster, Svelte 5 `$props()` inventory                           |
| **5. Tech Spec & Schema** | [docs/tech-spec-and-schema.md](./docs/tech-spec-and-schema.md)                                                                                                                                                                                                                                                                                                                                                                | `wrangler.jsonc` bindings, Drizzle D1 schema, R2 streaming (`FixedLengthStream` + `DigestStream`)    |
| **6. API & Security**     | [docs/api-and-security.md](./docs/api-and-security.md)                                                                                                                                                                                                                                                                                                                                                                        | Better Auth + Mandatory TOTP 2FA, Valibot schemas, Turnstile, Rate Limiting, ISMS `audit_log`        |
| **7. Roadmap**            | [docs/roadmap.md](./docs/roadmap.md)                                                                                                                                                                                                                                                                                                                                                                                          | Phased remediation & delivery (`rev-it` Slices 1–9), `TEST-US-XXX` gates, launch checklist           |
| **8. Scaffolding Guide**  | [docs/scaffolding-guide.md](./docs/scaffolding-guide.md)                                                                                                                                                                                                                                                                                                                                                                      | `pnpm` setup, local/remote D1 migrations, Turnstile/secrets, CI/CD verification                      |
| **Linked Reference Docs** | [ENTERPRISE_SYSTEM_SPECIFICATION.md](./docs/ENTERPRISE_SYSTEM_SPECIFICATION.md), [DESIGN_PRINCIPLES.md](./docs/DESIGN_PRINCIPLES.md), [DESIGN_TOKENS.md](./docs/DESIGN_TOKENS.md), [COMPONENT_SPECS.md](./docs/COMPONENT_SPECS.md), [LAYOUT_AND_ELEVATION.md](./docs/LAYOUT_AND_ELEVATION.md), [COMPONENT_DOC_TEMPLATE.md](./docs/templates/COMPONENT_DOC_TEMPLATE.md), [RELEASE_GUIDELINES.md](./docs/RELEASE_GUIDELINES.md) | Statutory compliance (POPIA/SARS/ISO), visual tokens, component contracts, and release/deploy policy |

---

## 2. Mandatory Change Alignment & Approval Protocol

Every time a feature, modification, refactoring, or UI adjustment is requested, the agent **MUST** follow this strict protocol:

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                          AGENT CHANGE MANAGEMENT PROTOCOL                              │
├────────────────────────────────────────────────────────────────────────────────────────┤
│ 1. EVALUATE: Cross-reference requested change against all specifications in docs/      │
│ 2. DETECT: Identify any deviation, architectural discrepancy, or missing standard     │
│ 3. INFORM: If not aligned, immediately inform the user with exact conflict details     │
│ 4. SUGGEST: Propose the recommended specification amendment and design update          │
│ 5. SEEK APPROVAL: Explicitly await user sign-off BEFORE changing application design   │
│ 6. APPLY TO SPEC: Update relevant docs/ markdown files upon user approval             │
│ 7. IMPLEMENT CODE: Write production code in strict conformity with updated spec        │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

### Detailed Protocol Rules:

1. **Continuous Spec-First Alignment Check:**
   - Before writing any code or modifying existing files, verify whether the change aligns with all standards in `docs/` (Architecture, Database Schema, Design Tokens, UX Specs, APIs, and Compliance).
2. **Mandatory User Advisory on Misalignment:**
   - If the change conflicts with existing standards, breaches performance SLAs, introduces non-tokenized colors/spacing, alters schema boundaries, or introduces unvetted design patterns:
     - **Do NOT proceed directly to implementation.**
     - **Inform the user immediately**, detailing the exact document and section where the conflict occurs.
     - **Suggest a clear, concrete change/solution** (e.g., how the spec can be updated or an alternative architectural approach that maintains compliance).
3. **Strict Gate: Seek Approval Before Application Design Changes:**
   - **You must seek explicit user approval before making any changes to the application design or specification.**
   - Once the user explicitly approves the proposed design/specification update, update the corresponding markdown document(s) in `docs/` first, and then execute the code implementation.

---

## 3. Core Architectural Non-Negotiables

When building or modifying any part of Brickwork, the following engineering rules are mandatory:

1. **Svelte 5 Runes Architecture:**
   - Legacy Svelte 3/4 stores (`writable`, `readable`, `derived`) and reactive declarations (`$:`) are strictly prohibited.
   - Use native Svelte 5 runes only: `$state()`, `$derived()`, `$derived.by()`, `$effect()`, `$props()`, and `$bindable()`.
2. **Integer ZAR Cent Financial Mathematics:**
   - Never use floating-point numbers for currency calculations.
   - All monetary values must be stored, manipulated, and transferred as **integer ZAR cents** ($100\text{ cents} = \text{R } 1.00$).
3. **Canonical SAST Timezone (UTC+2):**
   - All billing cycle boundaries, month-to-date rollover checks, and financial timestamps must be evaluated in **South African Standard Time (SAST)**.
4. **Touch Ergonomics & Accessibility (WCAG 2.1 AA):**
   - Minimum touch target: **$48 \times 48\text{ px}$** with at least **$8\text{ px}$** spacing.
   - Contrast ratio: minimum **4.5:1** for body text and **3:1** for large text/interactive borders.
   - Optical Character Recognition (OCR) status transitions must be announced via `aria-live="polite"`.
5. **Private R2 Media & Atomic Purge:**
   - The receipt bucket is private; images must never be exposed publicly.
   - Deleting an expense record must atomically delete both the D1 database row and the R2 image asset.
6. **Zero Arbitrary Tokens:**
   - Never hardcode arbitrary hex colors, shadows, or margins. Use the design tokens defined in [`docs/DESIGN_TOKENS.md`](./docs/DESIGN_TOKENS.md) and DaisyUI themes, and `@lucide/svelte` for icons.
7. **`pnpm`, Valibot & Cloudflare Edge Discipline:**
   - Use `pnpm` exclusively (never `npm`, `npx`, or `yarn`).
   - Validate all Form Actions, query params, and API payloads with **Valibot** (`v.safeParse`), access all runtime bindings/secrets via `event.platform.env`, and use `["nodejs_compat"]` in `wrangler.jsonc` (for `better-auth` `node:crypto`; ban direct Node built-ins in `src/`).
8. **Mandatory TOTP 2FA, Turnstile, Rate Limiting & SARS/ISMS Integrity:**
   - Enforce Mandatory TOTP 2FA (`twoFactor`), Turnstile + `RATE_LIMITER_AUTH`/`RATE_LIMITER_OCR` on public auth & `/api/extract`, `DB.batch()` atomicity, `FixedLengthStream` + `DigestStream('SHA-256')` receipt digests, and append-only ISMS `audit_log` entries.
9. **End-to-End Traceability:**
   - Trace every code change and test to `EP-XXX`, `UJ-XXX`, `US-XXX`, and `TEST-US-XXX` in [`docs/user-stories-and-journeys.md`](./docs/user-stories-and-journeys.md).

---

## 4. Mandatory Feature Release & Deployment Workflow

Every release of a new feature, improvement, or bug fix must strictly adhere to [`docs/RELEASE_GUIDELINES.md`](./docs/RELEASE_GUIDELINES.md):

1. **Specification First:** Update all relevant documentation files in `docs/` before writing code. Obtain explicit user confirmation.
2. **Branch Creation:** Create an isolated branch named `feat/v<Version>-<feature-slug>`, `fix/v<Version>-<issue-slug>`, `chore/v<Version>-<slug>`, or `docs/v<Version>-<slug>`. Never push directly to protected `main`.
3. **Quality Gate Verification:** Run and pass all local verification checks prior to opening a PR:
   - `pnpm check`
   - `pnpm lint`
   - `pnpm db:migrate:local`
   - `pnpm test:unit --run`
   - `pnpm test:e2e`
   - `pnpm build`
4. **Pull Request & CI Gate:** Commit with a conventional commit message, push the branch, and open a PR to `main` using [`.github/PULL_REQUEST_TEMPLATE.md`](./.github/PULL_REQUEST_TEMPLATE.md). All GitHub Actions CI checks (`lint-and-typecheck`, `db-migration-smoke`, `unit-tests`, `build-and-e2e`) must pass.
5. **Manual Merge Authority:** The user reviews and manually merges the PR into `main` on GitHub. The agent must never merge into `main` during feature release cycles.
6. **User Deployment Request Gate (Strict Hold):** Production deployments happen **from `main` after PR merge** and **only** after the user's explicit command to deploy. Do NOT run `wrangler deploy` without user authorization.
7. **Cloudflare Deployment (From `main`):** When authorized by the user, check out `main`, pull latest, build, and deploy to Cloudflare Workers (`pnpm exec wrangler deploy`), then verify `https://brickwork.stefanvandyk3.workers.dev`.
8. **Release Log:** Update the Release Log in [`docs/RELEASE_GUIDELINES.md`](./docs/RELEASE_GUIDELINES.md) with the version, commit hash, date, and description.
