# Brickwork — Documentation & Specification Index

This directory is the canonical specification suite for **Brickwork**, a mobile-first Progressive Web Application (PWA) for real-time point-of-purchase expense tracking, multi-entity ZAR budgeting, and Cloudflare Workers AI receipt extraction running on Cloudflare Workers, D1, R2, and Email Send.

---

## Canonical Specification Reading Order

Follow these documents in order when designing, implementing, or reviewing changes:

| Step  | Document                                                       | Purpose                                                                                                   | Status     |
| :---- | :------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------- | :--------- |
| **1** | [vision-and-validation.md](./vision-and-validation.md)         | Problem statement, personas, value proposition, edge risk matrix, anti-goals, KPIs                        | `Verified` |
| **2** | [prd.md](./prd.md)                                             | RBAC matrix, entity state machines, Epics (`EP-001`–`EP-008`), NFRs & compliance                          | `Verified` |
| **3** | [user-stories-and-journeys.md](./user-stories-and-journeys.md) | End-to-end journeys (`UJ-001`–`UJ-008`), stories (`US-001`–`US-028`), `TEST-US-XXX` matrix                | `Verified` |
| **4** | [ui-ux-design.md](./ui-ux-design.md)                           | Route tree, screen flows, wireframes, UI attribute roster, Svelte 5 component inventory                   | `Verified` |
| **5** | [tech-spec-and-schema.md](./tech-spec-and-schema.md)           | Cloudflare topology, `wrangler.jsonc` bindings, Drizzle D1 schema, R2 streaming & SHA-256                 | `Verified` |
| **6** | [api-and-security.md](./api-and-security.md)                   | Better Auth + Mandatory TOTP 2FA, Valibot schemas, server contracts, Turnstile, Rate Limiting, ISMS audit | `Verified` |
| **7** | [roadmap.md](./roadmap.md)                                     | Phased remediation & v2.0 delivery (`rev-it` Slices 1–9), `TEST-US-XXX` gates, launch checklist           | `Verified` |
| **8** | [scaffolding-guide.md](./scaffolding-guide.md)                 | `pnpm` setup, local/remote D1 migrations, Turnstile/secrets, CI/CD verification                           | `Verified` |

---

## Governance, Decisions & Linked Reference Docs

| Document                                                                     | Scope & Authority                                                                                                     |
| :--------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------- |
| [DECISION-REGISTER.md](./DECISION-REGISTER.md)                               | Confirmed v2.0 decisions (`DEC-001`–`DEC-007`) and deferred items (`DEF-001`–`DEF-006`) with safe working assumptions |
| [AGENTS.md](../AGENTS.md) ([Backup](./AGENTS.backup.md))                     | Mandatory AI engineering rules, change protocol, Svelte 5 Runes, ZAR cents, SAST, and CI/PR release workflow          |
| [ENTERPRISE_SYSTEM_SPECIFICATION.md](./ENTERPRISE_SYSTEM_SPECIFICATION.md)   | Statutory compliance baseline (POPIA, GDPR, SARS s29–32, ISO 27001/25010, WCAG 2.1 AA)                                |
| [DESIGN_PRINCIPLES.md](./DESIGN_PRINCIPLES.md)                               | Core UX pillars: Point-of-Purchase Velocity, Unambiguous Glanceability, Respectful Control                            |
| [DESIGN_TOKENS.md](./DESIGN_TOKENS.md)                                       | Semantic light/dark color tokens, tabular numeral typography, 8pt/4pt spacing scale                                   |
| [COMPONENT_SPECS.md](./COMPONENT_SPECS.md)                                   | Detailed anatomy & interactive states for `PrimaryActionButton`, `CurrencyInputField`, `CategoryBudgetCard`           |
| [LAYOUT_AND_ELEVATION.md](./LAYOUT_AND_ELEVATION.md)                         | Responsive viewport grids and 4-tier elevation shadow tokens                                                          |
| [templates/COMPONENT_DOC_TEMPLATE.md](./templates/COMPONENT_DOC_TEMPLATE.md) | Required template for documenting new UI components                                                                   |
| [RELEASE_GUIDELINES.md](./RELEASE_GUIDELINES.md)                             | Branch conventions, PR + CI gates, deploy-from-`main` approval gate, and Release Log                                  |
