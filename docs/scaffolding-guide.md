# Brickwork — Setup, Scaffolding & Operations Guide

**Version:** 2.0.0  
**Status:** Drafted (Pending Gate 4 Review)  
**Upstream:** [tech-spec-and-schema.md](./tech-spec-and-schema.md), [api-and-security.md](./api-and-security.md), [roadmap.md](./roadmap.md)

---

## 1. Prerequisites & Package Manager Policy

- **Node.js:** v24+ (matches `@types/node: ^24` in `package.json`)
- **Package Manager:** `pnpm` v12+ exclusively (**never** use `npm`, `npx`, or `yarn`)
- **Protected Agent Files:** Never overwrite root `AGENTS.md`, `docs/`, or `.github/` when running scaffolding utilities.

---

## 2. Local Environment Setup (`pnpm` Exclusive)

1. **Install dependencies:**
   ```bash
   pnpm install --frozen-lockfile
   ```
2. **Install Validation & Auth Dependencies (Slice 1/2):**
   ```bash
   pnpm add valibot
   ```
   _(Icons use `@lucide/svelte`; legacy `lucide-svelte` is prohibited.)_
3. **Configure Local Environment (`.dev.vars` / `.env` — never commit secrets):**
   ```env
   BETTER_AUTH_SECRET="replace-with-32-plus-char-random-secret"
   TURNSTILE_SECRET_KEY="1x0000000000000000000000000000000AA"
   PUBLIC_TURNSTILE_SITE_KEY="1x0000000000000000000000000000000AA"
   ```
4. **Generate Wrangler Types & Sync SvelteKit:**
   ```bash
   pnpm gen
   pnpm check
   ```

---

## 3. Local D1 Database Migrations & Demo Seeding

1. **Generate SQL migration after `schema.ts` / `auth.schema.ts` edits:**
   ```bash
   pnpm db:generate
   ```
2. **Apply migrations to local D1:**
   ```bash
   pnpm db:migrate:local
   ```
3. **Seed local demo data (kept outside `drizzle/` in `scripts/seed_demo.sql`):**
   ```bash
   pnpm db:seed:local
   ```

---

## 4. Cloudflare Remote Provisioning & Secrets (Only When Authorized)

```bash
# Provision secrets on Cloudflare Workers
pnpm exec wrangler secret put BETTER_AUTH_SECRET
pnpm exec wrangler secret put TURNSTILE_SECRET_KEY

# Inspect remote D1 migration state before applying new migrations
pnpm exec wrangler d1 migrations list DB --remote
pnpm exec wrangler d1 migrations apply DB --remote

# Deploy from main (only after explicit user deploy approval)
pnpm build
pnpm exec wrangler deploy
```

---

## 5. Verification & Quality Gate Commands

```bash
pnpm check
pnpm lint
pnpm test:unit --run
pnpm build
pnpm test:e2e
```
