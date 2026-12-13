# Brickwork — UI/UX Design & Prototyping

**Version:** 2.0.0  
**Status:** Drafted (Pending Gate 2 Review)  
**Upstream:** [vision-and-validation.md](./vision-and-validation.md), [prd.md](./prd.md), [user-stories-and-journeys.md](./user-stories-and-journeys.md)  
**Linked Reference Design System:** [DESIGN_PRINCIPLES.md](./DESIGN_PRINCIPLES.md) | [DESIGN_TOKENS.md](./DESIGN_TOKENS.md) | [COMPONENT_SPECS.md](./COMPONENT_SPECS.md) | [LAYOUT_AND_ELEVATION.md](./LAYOUT_AND_ELEVATION.md) | [COMPONENT_DOC_TEMPLATE.md](./templates/COMPONENT_DOC_TEMPLATE.md)

---

## 1. Route Tree & Layout Hierarchy (`src/routes/**`)

```text
src/routes/
├── +layout.svelte / +layout.server.ts        # Global shell, PWA SW controllerchange reload (US-023)
├── +page.svelte / +page.server.ts            # Root redirect (/dashboard or /login)
├── (auth)/
│   ├── +layout.svelte                        # Centered auth card shell (US-028)
│   ├── login/+page.svelte                    # Email/password + Turnstile (US-003)
│   ├── register/+page.svelte / .server.ts    # Self-registration + cycle day 1–28 + Turnstile (US-001)
│   ├── forgot-password/+page.*               # Reset request + Turnstile (US-004)
│   ├── reset-password/+page.*                # 1h token password reset (US-004)
│   └── logout/+server.ts                     # Session sign-out (US-003)
├── 2fa/
│   ├── setup/+page.svelte / .server.ts       # Mandatory TOTP QR + backup codes (US-002)
│   └── verify/+page.svelte / .server.ts      # TOTP / backup code login challenge (US-003)
├── (app)/
│   ├── +layout.svelte / +layout.server.ts    # Enforces 2FA verified, resolves activeCompany, TopBar + BottomTabBar (US-002, US-018)
│   ├── dashboard/+page.svelte / .server.ts   # BudgetDonutChart, CategoryBudgetCard, custom date filter, 5 recent (US-018, US-019)
│   ├── capture/+page.svelte / .server.ts     # CameraViewfinder, Upload Dropzone, Manual, PreSaveBottomSheet (US-008..US-012, US-025, US-027)
│   ├── expenses/+page.svelte / .server.ts    # Combinable filters, dual-image modal, owner/creator edit/delete, reimbursement actions (US-013..US-017, US-026)
│   └── settings/+page.svelte / .server.ts    # Modular Settings: Cycle, Entities, Members, Categories, Cards, OCR Audit (US-005..US-007, US-020..US-022)
└── api/
    ├── extract/+server.ts                    # Workers AI Llama-3.2 receipt extraction + RATE_LIMITER_OCR (US-010)
    └── receipts/[...key]/+server.ts          # Authenticated private R2 receipt image streaming (US-013)
```

---

## 2. Screen-Level User Flows

```mermaid
flowchart LR
    L["/login or /register"] -->|"Needs 2FA Setup"| S2["/2fa/setup"]
    L -->|"Untrusted Device"| V2["/2fa/verify"]
    L <--> FP["/forgot-password -> /reset-password"]
    S2 --> D["/dashboard"]
    V2 --> D
    D <--> C["/capture (Camera / Upload / Manual)"]
    D <--> E["/expenses (Filters / Modal / Reimbursements)"]
    D <--> ST["/settings (Cycle / Entities / Members / Cards / Audit)"]
    C -->|"Save Expense"| D
```

---

## 3. Core Screen Wireframes (Annotated with `US-XXX`)

### 3.1 Dashboard (`/dashboard` — `US-018`, `US-019`)

```text
┌────────────────────────────────────────────────────────┐
│ [🧱 Brickwork]              [🏢 Acme Ltd ▼]  (US-018) │
├────────────────────────────────────────────────────────┤
│ [🔍 Filter Dates / ⚠ Custom]  Cycle: 15 Nov - 14 Dec  │
│      ╭─────────╮   Spent:     R 14,250.00   (US-019)  │
│      │   65%   │   Target:    R 22,000.00              │
│      ╰─────────╯   Remaining: R  7,750.00              │
├────────────────────────────────────────────────────────┤
│ Categories                                             │
│  Groceries & Supplies   R 4,800 / R 5,000  [96% Amber] │
│  [█████████████████████████░]                          │
│  Fuel & Travel          R 2,100 / R 4,000  [52% Green] │
│  [█████████████░░░░░░░░░░░░░]                          │
├────────────────────────────────────────────────────────┤
│ Recent Transactions (5)                                │
│  Pick n Pay Hyper  [🧾]       R 452.80   14 Nov        │
├────────────────────────────────────────────────────────┤
│ [🏠 Home]  [🧾 Expenses]  ( 📷 )  [⚙️ Settings]         │
└────────────────────────────────────────────────────────┘
```

_Empty State (`US-019`):_ When `categories.length === 0`, displays CTA linking to `/settings` (add categories) and `/capture`.

### 3.2 Receipt Capture & Pre-Save Review (`/capture` — `US-008`..`US-012`, `US-025`, `US-027`)

```text
┌────────────────────────────────────────────────────────┐
│ [📷 Camera]   [📁 Upload File]   [✍ Enter Manually]    │
├────────────────────────────────────────────────────────┤
│  v2.0 AI Scanner   [🔦 Torch]   [3:4 | 1:2.2] (US-008)│
│  ┌──────────────────────────────────────────────────┐  │
│  │  •───────•   🟢 Document Locked (Auto-Snap)      │  │
│  │  │       │   (aria-live="polite" announcer)      │  │
│  │  •───────•                                       │  │
│  └──────────────────────────────────────────────────┘  │
│                   ( ⚪ Shutter )                       │
├════════════════════════════════════════════════════════┤
│ PreSaveBottomSheet (Slide-up Drawer — US-011)          │
│  [Thumb 🔍] [📐 Dewarped] [✂ Adjust Corners]           │
│  Vendor: [Woolworths    ]  Amount (R): [349.50     ]   │
│  SAST Date: [2026-12-01 ]  Category:   [Groceries ▼]   │
│  Card: [FNB *0855 ▼] (Auto)                            │
│  [ ] Reimbursable to: [Acme Ltd ▼] (Personal only)     │
│  [ ❌ Discard ]            [ ✅ Save Expense (48px+) ] │
└────────────────────────────────────────────────────────┘
```

_Error / Recovery:_ R2 `500` or Valibot `400` keeps `PreSaveBottomSheet` open with all inputs & image blobs intact for retry (`US-012`).

### 3.3 Expense Ledger & Reimbursement Controls (`/expenses` — `US-013`..`US-017`, `US-026`)

```text
┌────────────────────────────────────────────────────────┐
│ Filters: [Company ▼] [Date ▼] [Vendor] [Cat ▼] [Reimb▼]│
│ Total Filtered: R 4,820.00                             │
├────────────────────────────────────────────────────────┤
│ Woolworths Rosebank                 R 349.50   01 Dec  │
│ [Groceries] [FNB *0855] [Reimbursable: Pending ⏳]      │
│ [Original] [OCR Scan] [Side-by-Side] [Edit] [Delete]   │
│ (Owner of target Biz sees: [Approve] [Reject] [Settle])│
└────────────────────────────────────────────────────────┘
```

### 3.4 Mandatory TOTP 2FA Setup & Challenge (`/2fa/setup`, `/2fa/verify` — `US-002`, `US-003`)

```text
┌────────────────────────────────────────────────────────┐
│ Secure Your Brickwork Account (Mandatory 2FA)          │
│  1. Enter current password -> [Generate TOTP QR]       │
│  2. [ QR Code ]  Secret: JBSWY3DPEHPK3PXP              │
│  3. Enter 6-digit code: [ 1 2 3 4 5 6 ]  [Verify]      │
│  Backup Codes (save once): XXXX-XXXX, YYYY-YYYY ...    │
└────────────────────────────────────────────────────────┘
```

### 3.5 Modular Settings Hub (`/settings` — `US-005`..`US-007`, `US-020`..`US-022`)

Decomposed into dedicated Svelte 5 section components:

- `CycleSettingsSection.svelte` (`monthStartDay` `1–28`)
- `EntityManagementSection.svelte` (Create/Rename/Delete Business entities + "Set as Default Entity" `user.defaultCompanyId` toggle)
- `CollaboratorsSection.svelte` (Invite by email, `canManageCategories` toggle, Remove)
- `CategoriesSection.svelte` (CRUD + monthly ZAR targets; read-only if `!isOwner && !canManageCategories`)
- `PaymentCardsSection.svelte` (CRUD + `cardNumber` + `isDefault`; Owner only)
- `OcrAuditSection.svelte` (KPI summary + filterable `ocr_accuracy_log` table)

---

## 4. Entity & UI Attribute Roster (Schema Input)

| View / Component                 | Rendered Attributes & Actions                                                                                                                                                                                                                                                                                  | Linked Story                                   |
| :------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------- |
| **Auth / 2FA**                   | `name`, `email`, `password`, `monthStartDay` (`1..28`), `cf-turnstile-response`, `totpUri`, `totpCode`, `backupCode`, `trustDevice`                                                                                                                                                                            | `US-001`–`US-004`                              |
| **TopBar / CompanyDropdown**     | `companies[].id`, `name`, `isPersonal`, `isOwner`, `canManageCategories`, `activeCompany.id`                                                                                                                                                                                                                   | `US-018`                                       |
| **Dashboard**                    | `cycleWindow.{startDate,endDate}`, `isFiltered`, `metrics.{totalSpentCents,totalTargetCents,remainingCents,percentage,status}`, `categoryBudgets[]`, `recentExpenses[]`                                                                                                                                        | `US-019`                                       |
| **Capture / PreSaveBottomSheet** | `vendorName`, `amountCents`, `transactionDate` (SAST), `categoryId`, `accountId`, `notes`, `isReimbursable`, `reimbursableCompanyId`, `image`, `ocrImage`, `rawAiExtraction`, `autoMatchedCard`                                                                                                                | `US-008`–`US-012`, `US-025`, `US-027`          |
| **Expenses Ledger**              | `expenses[].{id,userId,vendorName,amountCents,transactionDate,categoryName,categoryColor,accountName,receiptImageKey,ocrImageKey,notes,isReimbursable,reimbursableCompanyId,reimbursableCompanyName,reimbursementStatus,reimbursementNotes}`, actions: `updateExpense`, `deleteExpense`, `reviewReimbursement` | `US-013`–`US-017`, `US-026`                    |
| **Settings**                     | `user.monthStartDay`, `user.defaultCompanyId`, `company.{id,name,isPersonal}`, `companyMember.{id,userName,userEmail,canManageCategories}`, `category.{id,name,monthlyTargetCents,colorHex}`, `paymentAccount.{id,name,cardNumber,isDefault}`, `ocrStats`, `ocrLogs[]`                                         | `US-005`–`US-007`, `US-018`, `US-020`–`US-022` |

---

## 5. Svelte 5 Component Inventory (`$props()`)

All components strictly use Svelte 5 Runes (`$props()`, `$state()`, `$derived()`, `$effect()`) and `@lucide/svelte` icons:

- `PrimaryActionButton.svelte`: `{ label: string; variant?: 'primary' | 'secondary' | 'danger'; loading?: boolean; disabled?: boolean; onclick?: () => void }` ([COMPONENT_SPECS.md](./COMPONENT_SPECS.md))
- `CurrencyInputField.svelte`: `{ valueCents: number; label: string; name?: string; error?: string; required?: boolean }` ([COMPONENT_SPECS.md](./COMPONENT_SPECS.md))
- `CategoryBudgetCard.svelte`: `{ name: string; colorHex: string; spentCents: number; targetCents: number; percentage: number; status: 'normal' | 'warning' | 'over' }` ([COMPONENT_SPECS.md](./COMPONENT_SPECS.md))
- `BudgetDonutChart.svelte`: `{ totalSpentCents: number; totalTargetCents: number; remainingCents: number; categories: CategoryBudget[] }`
- `CameraViewfinder.svelte` + modular `CameraControls.svelte` / `ScannerOverlay.svelte`: `{ paused: boolean; oncapture: (file: File, previewUrl: string, ocrFile?: File, rawCapture?: { sourceBlob: Blob; initialQuad: Quad }) => void; onfallback: (mode: 'upload' | 'manual') => void }`
- `CornerAdjustModal.svelte`: `{ imageUrl: string; initialQuad: Quad; isApplying?: boolean; onapply: (quad: Quad) => void; oncancel: () => void }` (non-blocking 4-corner pointer-drag & keyboard-arrow crop refiner)
- `PreSaveBottomSheet.svelte`: `{ open: boolean; initialData: ExtractedReceipt; categories: Category[]; paymentAccounts: PaymentAccount[]; businessCompanies: Company[]; isPersonal: boolean; submitting: boolean; extractionFallback?: boolean; canAdjustCorners?: boolean; error?: string; onadjustcorners?: () => void; onclose: () => void }`
- `TopBar.svelte`, `CompanyDropdown.svelte`, `BottomTabBar.svelte`: Navigation shell (`>= 48x48px` touch targets).
- `TurnstileWidget.svelte`: `{ siteKey: string; action: 'login' | 'register' | 'forgot-password' | 'reset-password'; resetKey?: number }` (renders hidden `cf-turnstile-response` input for Form Actions)
- `ReceiptPreviewModal.svelte`: `{ open: boolean; receiptImageKey: string | null; ocrImageKey: string | null; onclose: () => void }`

---

## 6. Design Tokens, Accessibility & Interactive State Standards

- **Tokens & DaisyUI Theme:** Defined in [DESIGN_TOKENS.md](./DESIGN_TOKENS.md) and [LAYOUT_AND_ELEVATION.md](./LAYOUT_AND_ELEVATION.md) (`font-variant-numeric: tabular-nums` for all ZAR figures, `8pt/4pt` spacing, zero hardcoded arbitrary hex colors).
- **Interactive States:**
  - _OCR Progress:_ `aria-live="polite"` status announcer communicates scan -> dewarp -> extract -> ready/fallback (`US-028`).
  - _Loading / Submission:_ `PrimaryActionButton` shows spinner and disables double-submit; form state is preserved on `400`/`500` errors.
  - _Motion:_ `@media (prefers-reduced-motion: reduce)` clamps transitions to `0.01ms`.

---

## 7. Deferred UI Decisions

- **`DEF-001` (iOS Safari Viewfinder):** File-upload tab in `/capture` serves as universal fallback.
- **`DEF-003` (CSV/PDF Export UI):** Export buttons omitted from `/expenses` for v2.0.
