# Brickwork — Roadmap, Remediation Plan & Production Hardening

**Version:** 2.0.0  
**Status:** Drafted (Pending Verification)  
**Upstream:** [vision-and-validation.md](./vision-and-validation.md) through [api-and-security.md](./api-and-security.md), [DECISION-REGISTER.md](./DECISION-REGISTER.md)

---

## 1. Phased Delivery & Codebase Remediation Plan (Stage 3 `rev-it` Slices 1–9)

Every slice below runs on its own PR branch through the full **`rev-it`** review loop (`Subagent Panel -> Senior Adjudication -> Fix + Valibot + Tests -> Re-Review SHIP -> CI-verified PR`):

| Slice / Phase                                       | Scope & Target Modules                                                                                                                                                                                                                                                                                                                        | Linked Epics / Stories                                                                    | Completion Gate (`TEST-US-XXX`)                                                           |
| :-------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------- |
| **Slice 1: Edge Config, Schema, Migrations & R2**   | `wrangler.jsonc` (`no_nodejs_compat`, `no_nodejs_compat_v2`, `nodejs_als`, `observability`, `ratelimits`, `send_email.remote`), `schema.ts`, `auth.schema.ts`, `0005_*.sql` (`two_factor`, SARS SHA-256, reimbursement status, `audit_log`, FK indexes), `storage.ts` (SAST keys, `FixedLengthStream` + `DigestStream`, chunked entity purge) | `EP-002`, `EP-004`, `EP-008` (`US-012`, `US-014`, `US-024`)                               | `pnpm db:migrate:local` clean; `pnpm db:generate` zero drift; `TEST-US-012`, `014`, `024` |
| **Slice 2: Auth, Mandatory 2FA, Turnstile & Hooks** | `src/hooks.server.ts` (fail-closed `503` on missing `DB`, `/2fa/*` gate, block `/api/auth/two-factor/disable` & direct auth bypasses, global security headers), `auth.ts` (`twoFactor`, `useSecureCookies`, `hashPassword`), `turnstile.ts`, `RATE_LIMITER_AUTH`, `(auth)/*` + `/2fa/*` + Valibot schemas                                     | `EP-001` (`US-001`–`US-004`)                                                              | `TEST-US-001`–`004` passing; 0 unguarded auth endpoints                                   |
| **Slice 3: Financial, Billing & OCR Domain**        | `src/lib/domain/{currency,billing,extraction,ocr-metrics}.ts` + Valibot shared schemas                                                                                                                                                                                                                                                        | `EP-002`, `EP-003`, `EP-006`, `EP-007` (`US-007`, `US-010`, `US-019`, `US-022`, `US-027`) | 100% Vitest pass (`TEST-US-007`, `010`, `019`, `022`, `027`)                              |
| **Slice 4: CV Scanner & Client Filter Pipeline**    | `src/lib/domain/{document-scanner,image-filters}.ts` (CPU/memory bounds, EXIF strip, homography fallback)                                                                                                                                                                                                                                     | `EP-003` (`US-008`, `US-009`)                                                             | 100% Vitest pass (`TEST-US-008`, `009`)                                                   |
| **Slice 5: App Shell, PWA & Shared UI System**      | `+layout*`, `service-worker.ts`, `httpOnly`/`secure` `brickwork_active_company` cookie, shared components (`@lucide/svelte`, Svelte 5 Runes, `DESIGN_TOKENS.md`, `>=48x48px` targets)                                                                                                                                                         | `EP-006`, `EP-008` (`US-018`, `US-023`, `US-028`)                                         | `TEST-US-018`, `023`, `028` passing                                                       |
| **Slice 6: Receipt Capture & AI Extraction**        | Decompose `CameraViewfinder.svelte`, `PreSaveBottomSheet.svelte`, `/capture`, `POST /api/extract` (`<=2MB` cap, base64 URI, `2500ms` timeout, `RATE_LIMITER_OCR`, magic-byte check, `FixedLengthStream` + `DigestStream`, `DB.batch`, compensating R2 delete)                                                                                 | `EP-003`, `EP-004` (`US-008`–`US-012`, `US-025`, `US-027`)                                | `TEST-US-008`–`012`, `025`, `027` passing                                                 |
| **Slice 7: Dashboard, Ledger & Receipt Proxy**      | `/dashboard`, `/expenses` (decompose 852-line UI, pagination, owner+creator RBAC `DEC-004`, reimbursement state machine `DEC-005`), `/api/receipts/[...key]` (reviewer access + streaming)                                                                                                                                                    | `EP-004`, `EP-005`, `EP-006` (`US-013`–`US-019`, `US-026`)                                | `TEST-US-013`–`019`, `026` passing                                                        |
| **Slice 8: Settings Monolith Decomposition**        | Split `settings/+page.{svelte,server.ts}` into 6 modular section components, per-action Valibot schemas, category `409` delete guard, 4-digit `cardNumber`, paginated OCR audit                                                                                                                                                               | `EP-002`, `EP-007` (`US-005`–`US-007`, `US-020`–`US-022`)                                 | `TEST-US-005`–`007`, `020`–`022` passing                                                  |
| **Slice 9: Full Authenticated E2E & A11y Suite**    | `e2e/**` covering all `TEST-US-001`–`TEST-US-028`, mocked AI extraction, RBAC negative tests, and authenticated `axe-core` WCAG 2.1 AA audits                                                                                                                                                                                                 | All `EP-001`–`EP-008` (`US-001`–`US-028`)                                                 | 100% Playwright + Vitest pass                                                             |
| **Stage 4: Final Hardening & Release Gate**         | Remove temporary Stage 1 `'warn'` block from `eslint.config.js`, verify `< 85 kB` client bundle budget, verify D1 Time Travel, deploy from `main` on explicit user command                                                                                                                                                                    | All                                                                                       | Zero errors/warnings across all 6 CI gates                                                |

---

## 2. Decision Register Checkpoints

- **`DEC-001`–`DEC-007`:** Confirmed and locked for v2.0 implementation across Slices 1–9.
- **`DEF-001`–`DEF-006`:** Tracked in [DECISION-REGISTER.md](./DECISION-REGISTER.md); revisit post-v2.0 only after Stage 4 production release.

---

## 3. Mandatory Phase Completion Gates

Every slice PR must pass all 6 CI gates before merge:

1. `pnpm check` (`0` errors, `0` warnings)
2. `pnpm lint` (`prettier --check .` + `eslint .`; `0` errors; `0` warnings after Stage 4)
3. `pnpm db:migrate:local` (clean empty D1 apply)
4. `pnpm test:unit --run` (100% Vitest pass)
5. `pnpm test:e2e` (100% Playwright + `axe-core` pass)
6. `pnpm build` (clean Cloudflare Workers bundle)

---

## 4. Production Launch & Observability Checklist

- [x] `observability: { enabled: true }` active in `wrangler.jsonc`
- [x] D1 automated backups / Time Travel verified via `pnpm exec wrangler d1 time-travel info brickwork-db` (bookmark `0000008e-00000000-00005140-0cbb436b66a4fbae842e118c662c5d47`)
- [x] Remote `d1_migrations` reconciled before applying `0005_*.sql` (`pnpm exec wrangler d1 migrations apply DB --remote`)
- [x] Secrets provisioned (`BETTER_AUTH_SECRET`, `TURNSTILE_SECRET_KEY`)
- [ ] Explicit user deployment authorization received before `pnpm exec wrangler deploy` from `main` (final `v2.0.0` GA after Stage 4 PR merge)
- [x] Post-deploy health check verified at `https://brickwork.dialogdev.net` (`v2.0.0-rc2` deployed from `2a20757`, Version ID `54f4ca21-73fa-4a46-8e23-8932e7129b24`) and logged in [RELEASE_GUIDELINES.md](./RELEASE_GUIDELINES.md)
