## Description of Changes

<!-- Summarize what changed, why it was needed, and any architectural/spec updates. -->

- **TodoKeeper / Spec Reference:** <!-- e.g., Stage 3 Slice X / EP-XXX / UJ-XXX / US-XXX -->

## Concise One-Liner Release Note

<!-- Single-line changelog entry suitable for docs/RELEASE_GUIDELINES.md -->

## Acceptance Criteria

- [ ] <!-- Criterion 1 (link AC-XX / US-XXX / UJ-XXX) -->
- [ ] <!-- Criterion 2 -->

## Comprehensive Testing Checklist

### Automated CI & Quality Gates

- [ ] `pnpm check` passes (`wrangler types --check`, `svelte-kit sync`, `svelte-check` with 0 errors)
- [ ] `pnpm lint` passes (`prettier --check .` and `eslint .`)
- [ ] `pnpm db:migrate:local` applies cleanly on an empty local D1 database
- [ ] `pnpm test:unit --run` passes all Vitest unit & component tests
- [ ] `pnpm test:e2e` passes all Playwright end-to-end & accessibility tests
- [ ] `pnpm build` produces the Cloudflare Workers bundle cleanly

### Brickwork Domain & Architecture Invariants

- [ ] Svelte 5 Runes only (`$state`, `$derived`, `$props`, `$effect`) — no legacy stores or `$:`
- [ ] All monetary math uses integer ZAR cents (`100 cents = R 1.00`) — no floating-point currency math
- [ ] All billing cycle & transaction dates evaluated in SAST (`Africa/Johannesburg`, UTC+2)
- [ ] Private R2 receipt assets & atomic D1 + R2 deletion preserved (no orphaned objects)
- [ ] Valibot validation applied to all Form Actions, query params, and API payloads (where touched)
- [ ] WCAG 2.1 AA contrast & `>= 48x48px` mobile touch targets verified (where UI touched)
