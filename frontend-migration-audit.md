# Frontend Migration Audit — Client / Account / Créance Flows

> Scope: audit the existing frontend implementation of the debt-recovery CRM, document what is actually built today, and classify each artifact for the proposed `/clients/[id]`, `/accounts/[id]`, `/creances/[id]` + URL-synced drawer architecture.
>
> Important finding: the target entity-route architecture is already largely implemented. The remaining work is mostly cleanup, standardisation, and removing dead accordion code. This report reflects the code as it exists in `frontend/src/`.

---

## 1. Codebase Map

### 1.1 Framework & tooling

| Layer | Technology |
|-------|------------|
| Framework | Next.js 16.3.0 App Router (`src/app`) |
| React | 19.2.8 |
| Language | TypeScript 5 |
| Styling | Tailwind CSS v4 (`frontend-agent-rules.md` §8) |
| UI primitives | shadcn/ui + Radix (`@radix-ui` monorepo import) |
| Server state | TanStack Query v5 (`@tanstack/react-query`) |
| Tables | `@tanstack/react-table` is in `package.json` but **only used by the unused `useColumnPrefs` hook**; current tables are hand-rolled CSS grids |
| Forms | react-hook-form + zod (installed, used in some dialogs) |
| Toast | sonner |
| Icons | lucide-react |
| i18n | Custom context/store (`lib/i18n/*`) with `t()` helpers and `MessageKey` types |

### 1.2 State management summary

* **Server state**: TanStack Query only. All axios calls live in `lib/api/*` and are consumed via `useQuery`/`useMutation` in components (`frontend-agent-rules.md` §5).
* **Auth/session**: `SessionContext` (`lib/auth/session-context.tsx`) caches `{id, username, role}` in `localStorage`; 401 responses clear it and redirect to `/login`.
* **RBAC**: `can(role, action)` from `lib/auth/permissions.ts` gates UI affordances.
* **Local UI state**: React `useState` for filters, selection, dialog open state, and (in dead code) accordion expansion.
* **Persistence**: `sessionStorage` for scroll-position restoration on list pages; `localStorage` for page size and (unused) column prefs.
* **Drawer state**: **already URL-synced** on `/accounts/[id]?drawer=<reference>`.
* **Filter state**: **not URL-synced** on any list page.

### 1.3 Route inventory

| Route | Page component | What it shows | Fetches | Notes |
|-------|----------------|---------------|---------|-------|
| `/` | `src/app/page.tsx` | Redirect only | `useSession` | Redirects to `/clients` or `/login`. |
| `/login` | `src/app/login/page.tsx` | Login form | `session-context` | — |
| `/dashboard` | `src/app/(app)/dashboard/page.tsx` | KPIs, charts, today's actions, promises, recent activity | `listUsers` (admin filter only); rest is `DASHBOARD_*` mock data | Entirely mock data today. |
| `/clients` | `src/app/(app)/clients/page.tsx` | Paginated client portfolio | `listClients` | Custom grid table, not TanStack Table. |
| `/clients/[id]` | `src/app/(app)/clients/[id]/page.tsx` | Client detail | `getClient(id)`, `getCreanceAssignmentSummary()` | Renders `ClientRecoveryPage`. |
| `/accounts/[id]` | `src/app/(app)/accounts/[id]/page.tsx` | Account/agent workspace | `getAccount(id)`, `getClient(...)` (if client id known), `getCreanceAssignmentSummary()`, `updateAccountStatus` mutation | Renders `AccountRecoveryPage`; has URL-synced drawer. |
| `/creances` | `src/app/(app)/creances/page.tsx` | All receivables list | `listCreances`, `listAllUsers` (admin), `getCreanceAssignmentSummary()`, `bulkAssignCreances`, `exportCreances` | Renders `CreancesRecoveryPage`. |
| `/creances/[id]` | `src/app/(app)/creances/[id]/page.tsx` | Full receivable dossier | `getCreance(id)`, `getAccount(...)`, `getClient(...)`, `getCreanceAssignmentSummary()` | Renders `CreanceRecoveryPage`. |
| `/admin/audit-logs` | `src/app/(app)/admin/audit-logs/page.tsx` | Audit logs | — | Not audited in detail. |
| `/admin/operations` | `src/app/(app)/admin/operations/page.tsx` | Operations/billing import | — | Not audited in detail. |
| `/admin/users` | `src/app/(app)/admin/users/page.tsx` | User management | — | Not audited in detail. |
| `/notifications` | `src/app/(app)/notifications/page.tsx` | Notifications | — | Not audited in detail. |

### 1.4 Key component inventory

#### Reusable UI primitives (`src/components/ui/`)

| Component | Used by | Notes |
|-----------|---------|-------|
| `sheet.tsx` | `account-recovery-page.tsx` | Radix-based right-side drawer; already exists and works. |
| `dialog.tsx` | `creance-workflow.tsx`, `creances-recovery-page.tsx`, `clients/import-excel-dialog.tsx`, `payment/payment-import-dialog.tsx`, `users/create-user-dialog.tsx` | Modal primitive. |
| `table.tsx` | `client-recovery-page.tsx`, `account-recovery-page.tsx` | shadcn Table/TableHead/TableRow/etc. |
| `button.tsx`, `input.tsx`, `select.tsx`, `textarea.tsx`, `badge.tsx`, `card.tsx`, `dropdown-menu.tsx`, `tooltip.tsx`, `popover.tsx`, `alert.tsx`, `skeleton.tsx`, `tabs.tsx`, `switch.tsx`, `checkbox.tsx`, `separator.tsx`, `scroll-area.tsx`, `sonner.tsx`, `empty-state.tsx`, `file-upload.tsx`, `loading-states.tsx` | Various | Standard shadcn primitives. |

#### Domain components

| Component | Location | Purpose |
|-----------|----------|---------|
| `ClientRecoveryPage` | `src/components/recovery/client-recovery-page.tsx` | `/clients/[id]` page body. |
| `AccountRecoveryPage` | `src/components/recovery/account-recovery-page.tsx` | `/accounts/[id]` page body + `ReceivableDrawer`. |
| `CreanceRecoveryPage` | `src/components/recovery/creance-recovery-page.tsx` | `/creances/[id]` full dossier. |
| `CreancesRecoveryPage` | `src/components/recovery/creances-recovery-page.tsx` | `/creances` list + bulk assign. |
| `recovery-shared.tsx` | `src/components/recovery/recovery-shared.tsx` | Shared `Card`, `Metric`, `Info`, `StatusPill`, `AccountStatusPill`, `Timeline`, `BillingReferences`, `PaginationControls`, plus **dead accordion components** `CreanceRows`, `ClientAccountRow`, `NestedCreanceDetails`. |
| `creance-workflow.tsx` | `src/components/recovery/creance-workflow.tsx` | `CreanceActions`, `CreanceRowActions`, `InteractionsPanel`, and all status/assignment/step dialogs. |
| `CreanceCard` | `src/components/creance/creance-card.tsx` | **Unused** old accordion card with tabs. |
| `CreanceDocuments` | `src/components/creance/creance-documents.tsx` | Upload + list for receivable documents. |
| `CreanceEditForm` | `src/components/creance/creance-edit-form.tsx` | **Unused** standalone status/blacklist edit form (functionality superseded by dialogs in `creance-workflow.tsx`). |
| `AccountPayments` | `src/components/payment/account-payments.tsx` | Payment history for an account. |
| `AppShell` / `Sidebar` / `Topbar` | `src/components/layout/*` | App chrome. |

---

## 2. Current UX Documentation (as-built)

### 2.1 Critical finding: the accordion architecture is already gone

The premise of the migration request was "nested accordions (Client → Account → Receivable) on a single page." In the current codebase, **that accordion code is no longer rendered anywhere**. It survives only as dead exports in `recovery-shared.tsx` and the unused `CreanceCard`. The live UX is already entity-route based.

### 2.2 Screen-by-screen behaviour

#### `/clients` — portfolio list

* **What the user sees**: A single-page list of clients with search, wilaya/type/min-debt filters, page size, and previous/next pagination.
* **Interaction**: Clicking a row navigates to `/clients/[id]`. Scroll position is captured in `sessionStorage` before navigation and restored on return.
* **State**: Filters live in `useState` only; **not reflected in URL**. No accordion state exists here.
* **Loading/empty/error**: Skeleton list while loading; inline `Alert` for error; plain text cell for no results.
* **Fields shown**: see table below.

#### `/clients/[id]` — client detail

* **What the user sees**: Sticky client header with name, type badge, total due, account count, receivable count; a read-only info card (type, contact, wilaya, address, registry/ID fiscal, created on); a flat **Accounts** table; a flat **All Receivables** table with account/status/search filters.
* **Interaction**: Account custcode links to `/accounts/[id]`; receivable reference links to `/creances/[id]` (opens in new tab via the actions column).
* **State**: Local `useState` for search, account filter, status filter. Not URL-synced.
* **Loading/empty/error**: Full-page `<Loading />` (page skeleton) while loading; `<ErrorState>` on error.
* **Depth**: flat; no nested expansion.

#### `/accounts/[id]` — account workspace

* **What the user sees**: Breadcrumbs (`Clients › Client › custcode`), account header, total-due metric, receivable count, status dropdown (if permitted), info card, receivables table, payment history, billing references.
* **Interaction**:
  * Clicking a receivable row on **desktop** opens a right slide-over drawer at `/accounts/[id]?drawer=<reference>`.
  * On **mobile** (`window.innerWidth < 1024`) it navigates to `/creances/[item.id]#account-receivables` instead.
  * The drawer lets the agent log a call, add notes, optionally record a payment promise (amount + date), and open the full dossier.
  * Drawer close checks for unsaved draft and prompts with `window.confirm("Discard unsaved changes?")`.
* **State**: Drawer reference is **URL-synced** via `?drawer=`. Account status mutation invalidates relevant queries.
* **Loading/empty/error**: Full-page skeleton/error; drawer re-fetches full creance details on open.

#### `/creances` — all receivables list

* **What the user sees**: Paginated list of all receivables with many pill filters (wilaya, type, agent, min amount, status, unassigned toggle, final-step toggle), CSV/XLSX export, and (for admins) bulk selection + assignment dialog.
* **Interaction**: Row clicks navigate to `/creances/[id]`. Each row has a `CreanceRowActions` dropdown for quick status/assign edits.
* **State**: Filters in `useState`; selection in `useState`; not URL-synced.
* **Loading/empty/error**: Full-page skeleton; custom ORA-00904 diagnostics when `atFinalStep` filter errors; empty-state component for no matches.

#### `/creances/[id]` — full receivable dossier

* **What the user sees**: Breadcrumbs (`Clients › Client › Account › Reference`), client name, status, assigned agent, relance track badge, action buttons (assign, edit status, recovery step), financial metrics, recovery timeline, interactions panel, documents panel, plus sidebar cards for file info, client info, account info, assignment.
* **Interaction**: Actions open dialogs defined in `creance-workflow.tsx`; documents can be uploaded/downloaded; interactions can be added/edited.
* **State**: Local dialog open state; hash `#actions` and `#account-receivables` are used to auto-scroll and trigger the "add interaction" input.
* **Loading/empty/error**: Full-page skeleton/error; client/account detail cards show inline loading/error states.

### 2.3 Field visibility matrix

| Field | `/clients` | `/clients/[id]` | `/accounts/[id]` | `/creances` | `/creances/[id]` |
|-------|:----------:|:---------------:|:----------------:|:-----------:|:----------------:|
| Client display name | Row | Header, info | Breadcrumb | Row | Header |
| Client type | Row | Info | — | — | Client info card |
| Contact name | — | Info | Info (from client fetch) | — | Client info card |
| Wilaya | Row | Info | Info | Filter | Client info card |
| Address | — | Info | — | — | Client info card |
| Registry / ID fiscal | — | Info | — | — | Client info card |
| Created date | Row | Info | Info | — | File info card |
| Total due | Row | Metric | Metric | — | — |
| Account count | Row | Metric | — | — | — |
| Receivable count | Row | Metric | Metric | — | — |
| Account custcode | — | Table | Header | Row | Breadcrumb, info card |
| Account status | — | — | Status pill/dropdown | — | — |
| Commercial code | — | — | — | — | Account info card |
| Account group (csGroup) | — | — | — | — | Account info card |
| Activation date | — | — | — | — | Account info card |
| Paid invoices | — | — | — | — | Account info card |
| Receivable reference (`cardNum` or `id`) | — | Table | Table | Row | Header |
| Receivable amount | — | Table | Table | Row | Metric |
| Receivable status | — | Table | Table | Row | Header |
| Assigned agent | — | Table | Table | Row | Header, assignment card |
| Relance track/step | — | — | Table | Row | Header, timeline |
| Due date / synced date | — | Table | Table | Row | Metric |
| Original total | — | — | — | — | Metric |
| Confirmed/paid amount | — | — | — | — | Metric |
| Remaining amount | — | — | Drawer | — | Metric |
| Unpaid invoice count | — | — | — | — | Metric |
| Payment method/date | — | — | Payment table | — | — |
| Documents | — | — | — | — | Documents panel |
| Interactions | — | — | Drawer (last 3) | — | Interactions panel |

---

## 3. Problems Found

### 3.1 Structural debt

| # | Issue | Evidence | Impact |
|---|-------|----------|--------|
| 1 | **Dead accordion tree still shipped** — `ClientAccountRow`, `CreanceRows`, and `NestedCreanceDetails` are exported from `recovery-shared.tsx` but imported nowhere. | `grep` found these symbols only in their own definition file: `src/components/recovery/recovery-shared.tsx` lines 207, 285, 377, 454; no `<ClientAccountRow` or `<CreanceRows` usage anywhere. | Bundle bloat, confusion for new developers, risk of re-introducing the old pattern. |
| 2 | **Unused old receivable card** — `CreanceCard` is exported but never imported. | `src/components/creance/creance-card.tsx` lines 19, 27; no imports found. | Dead code; it also duplicates drawer/tabs UX already present elsewhere. |
| 3 | **Unused edit form** — `CreanceEditForm` re-implements status/blacklist editing that is now in `creance-workflow.tsx` dialogs. | `src/components/creance/creance-edit-form.tsx` entire file; not imported anywhere. | Maintenance hazard if status options diverge. |
| 4 | **Orphan column-preference hook** — `useColumnPrefs` is built for TanStack Table but no table uses it. | `src/hooks/use-column-prefs.ts` imports `ColumnVisibilityState` from `@tanstack/react-table`; no other file imports `useColumnPrefs`. | Unused abstraction. |
| 5 | **No TanStack Table usage despite being the project standard** — `frontend-agent-rules.md` §7 says `/clients` is the reference TanStack Table implementation, yet every list is a hand-rolled CSS grid. | `src/app/(app)/clients/page.tsx` lines 112-134; `src/components/recovery/creances-recovery-page.tsx` lines 427-479; `src/components/recovery/account-recovery-page.tsx` lines 153-169. | Inconsistent with project rules; no column reorder/visibility/pinning; repetitive responsive grid classes. |
| 6 | **Duplicate fetch logic for assigned-agent display** — `getCreanceAssignmentSummary()` is called independently in `ClientRecoveryPage`, `AccountRecoveryPage`, `CreanceRecoveryPage`, and `recovery-shared.tsx` helpers. | `client-recovery-page.tsx` line 26; `account-recovery-page.tsx` line 120; `creance-recovery-page.tsx` lines 37-40; `recovery-shared.tsx` line 287. | Cache is shared via TanStack Query key, but the pattern is scattered; any change to "unassigned" fallback must be edited in four places. |
| 7 | **Drawer identifier is fragile** — `ReceivableDrawer` matches by `item.cardNum ?? item.id`, but `cardNum` may not be unique or stable across account contexts. | `src/components/recovery/account-recovery-page.tsx` lines 121-123. | Two receivables with the same `cardNum` could open the wrong drawer or cause the `selectedItem` lookup to fail. |
| 8 | **No deep-linkable filters** — list filters on `/clients`, `/creances`, and `/clients/[id]` are `useState` only. | `src/app/(app)/clients/page.tsx` lines 25-29; `src/components/recovery/creances-recovery-page.tsx` lines 34-42; `src/components/recovery/client-recovery-page.tsx` lines 22-24. | Refresh loses filters; users cannot share filtered views. |

### 3.2 UX friction

| # | Issue | Evidence | Impact |
|---|-------|----------|--------|
| 9 | **Drawer does not expose all promised quick fields** — target spec asks for reference, amount, status, due date, custcode, agent; the drawer today shows reference, status, amount, remaining, relance, last sync, and agent is only visible as text in the table row. | `src/components/recovery/account-recovery-page.tsx` `ReceivableDrawer` lines 72-107. | Drawer does not match the requested "quick fields" contract; due date is not shown (`—`). |
| 10 | **Inconsistent row interactions across pages** — on `/accounts/[id]` a row click opens the drawer; on `/clients/[id]` a row click navigates to `/creances/[id]`; on `/creances` a row click navigates; on `/clients` a row click navigates. | `account-recovery-page.tsx` lines 141-144 and 157; `client-recovery-page.tsx` line 158; `creances-recovery-page.tsx` line 462. | Users learn different behaviours for the same entity. |
| 11 | **Mobile downgrade is a full navigation** — on small screens the drawer is replaced by navigating to `/creances/[id]#account-receivables`, losing the account workspace context. | `src/components/recovery/account-recovery-page.tsx` lines 141-143. | Agents on tablets/phones lose the account context while logging a call. |
| 12 | **Mixed-language copy** — the UI is mostly French but the drawer discard prompt is hardcoded English, and many table headers are hardcoded French strings instead of `t()` keys. | `account-recovery-page.tsx` line 67 (`"Discard unsaved changes?"`); `client-recovery-page.tsx` lines 96, 139; `account-recovery-page.tsx` lines 156, 168. | Inconsistent localisation. |
| 13 | **Billing references hidden behind native `<details>`** — collapsible billing breakdown uses a non-Radix `<details>`/`<summary>` without keyboard/screen-reader polish. | `src/components/recovery/recovery-shared.tsx` lines 467-483. | Inconsistent interaction pattern; focus/announcement behaviour differs from other drawers/modals. |
| 14 | **Payment history expandable row content is cramped** — extra payment metadata (`numSerie`, `codCaisse`, `numDoc`) is hidden in an expandable row section with no label hint that it is expandable. | `src/components/payment/account-payments.tsx` lines 124-164. | Discoverability low; the three fields may be too dense for auditors. |
| 15 | **Dashboard is entirely mock data** — no real connection to the recovery entities audited here. | `src/app/(app)/dashboard/page.tsx` imports `DASHBOARD_*` from `src/lib/mock-dashboard-data.ts`. | Out of scope for this migration, but noted because it is the landing page after login. |
| 16 | **Scroll-position restoration is brittle** — uses `requestAnimationFrame` + `setTimeout` and assumes the `main` scroll container exists. | `src/app/(app)/clients/page.tsx` lines 41-67; `src/components/recovery/creances-recovery-page.tsx` lines 71-95. | Race conditions possible if page size changes between navigation and return. |

### 3.3 Dead weight / duplication

| # | Issue | Evidence | Recommendation |
|---|-------|----------|----------------|
| 17 | **Dead accordion components** (same as #1) | `recovery-shared.tsx` `CreanceRows`, `ClientAccountRow`, `NestedCreanceDetails` | Delete. |
| 18 | **Dead `CreanceCard`** | `src/components/creance/creance-card.tsx` | Delete; its tabs/overview/documents/edit content is now in `/creances/[id]` and the drawer. |
| 19 | **Dead `CreanceEditForm`** | `src/components/creance/creance-edit-form.tsx` | Delete; `EditStatusDialog` in `creance-workflow.tsx` is the live implementation. |
| 20 | **Unused `useColumnPrefs`** | `src/hooks/use-column-prefs.ts` | Either adopt TanStack Table and wire it up, or delete until needed. |
| 21 | **`StatusPill` aliased as `AccountStatusPill`** | `src/components/recovery/client-recovery-page.tsx` line 13 imports `StatusPill as AccountStatusPill`; the real `AccountStatusPill` already exists in `recovery-shared.tsx`. | Remove alias; use the proper `AccountStatusPill` export. |
| 22 | **Two near-identical user-list selection UIs** — bulk-assign dialog and assign dialog both render the same user-card list. | `src/components/recovery/creances-recovery-page.tsx` lines 388-413; `src/components/recovery/creance-workflow.tsx` `AssignDialog` lines 151-181. | Extract a reusable `UserPicker` component. |

### 3.4 Accessibility / performance

| # | Issue | Evidence | Impact |
|---|-------|----------|--------|
| 23 | **Accordion/dead code uses non-standard expandable rows** — `CreanceRows`/`ClientAccountRow` rely on `onClick` on `<div>` with `tabIndex={0}` but no `button` role or aria-controls. | `recovery-shared.tsx` lines 319-335 and 415-430. | Even though unused, it is a liability if re-enabled. |
| 24 | **Drawer traps focus but blocks outside pointer/escape with a confirm** — `onEscapeKeyDown` and `onPointerDownOutside` both call `event.preventDefault()` then run a synchronous `window.confirm`. | `account-recovery-page.tsx` lines 76-78. | Blocking sheet dismissal without a proper unsaved-changes dialog is jarring; also the confirm string is not localised. |
| 25 | **Filter pill buttons are real `<button>` elements without `aria-pressed`** — the unassigned/final-step toggles use plain buttons with dynamic classes. | `creances-recovery-page.tsx` lines 342-355. | Screen readers won't know these are toggles. |
| 26 | **Potential re-render of drawer when account query updates** — `selectedItem` recomputes on every `query.data` change; drawer key is `selectedItem.id`. | `account-recovery-page.tsx` lines 122-123, 172. | If the account refetches, the drawer remounts and loses draft state (though draft state lives inside the drawer, so a remount would reset it — data loss risk). |
| 27 | **Full-page skeleton for `/clients/[id]` and `/creances/[id]`** — all data is blocked behind a single `isLoading` check, even though client info and account/receivable tables could stream independently. | `client-recovery-page.tsx` line 40; `creance-recovery-page.tsx` line 77. | Perceived performance is lower than necessary. |

---

## 4. Migration Fit Table

For each existing artifact, classify as **Reuse** (keep as-is), **Refactor** (modify to fit target), or **Delete** (remove outright).

| File / Component | Verdict | Reason |
|------------------|---------|--------|
| `src/app/(app)/clients/page.tsx` | Refactor | Already a portfolio list, but needs TanStack Table, URL filters, and better empty/error states to match `frontend-agent-rules.md` §7/§10. |
| `src/components/recovery/client-recovery-page.tsx` | Refactor | Already the `/clients/[id]` view; remove dead accordion imports, convert tables to TanStack Table, persist filters in URL. |
| `src/components/recovery/account-recovery-page.tsx` | Refactor | Already the target `/accounts/[id]` + URL-synced drawer; extract `ReceivableDrawer` into a reusable component and align quick fields with the spec. |
| `src/app/(app)/accounts/[id]/page.tsx` | Reuse | Thin wrapper; keep. |
| `src/components/recovery/creance-recovery-page.tsx` | Refactor | Already the full `/creances/[id]` dossier; inline loading for client/account side cards is good, but main page could stream. |
| `src/app/(app)/creances/[id]/page.tsx` | Reuse | Thin wrapper; keep. |
| `src/components/recovery/creances-recovery-page.tsx` | Refactor | Already the global receivables list; convert to TanStack Table, add URL filters, keep bulk assign/export. |
| `src/app/(app)/creances/page.tsx` | Reuse | Thin wrapper; keep. |
| `src/components/recovery/recovery-shared.tsx` — `Card`, `Metric`, `Info`, `StatusPill`, `AccountStatusPill`, `Timeline`, `BillingReferences`, `PaginationControls` | Reuse | Core presentational primitives; widely used and aligned with brand. |
| `src/components/recovery/recovery-shared.tsx` — `CreanceRows`, `ClientAccountRow`, `NestedCreanceDetails` | Delete | Dead code; no page imports them. |
| `src/components/creance/creance-card.tsx` (`CreanceCard`) | Delete | Unused old accordion-style card. |
| `src/components/creance/creance-edit-form.tsx` (`CreanceEditForm`) | Delete | Superseded by `EditStatusDialog` in `creance-workflow.tsx`. |
| `src/components/creance/creance-documents.tsx` (`CreanceDocuments`) | Reuse | Used on `/creances/[id]`; handles upload, list, download, empty states well. |
| `src/components/recovery/creance-workflow.tsx` — `CreanceActions`, `CreanceRowActions`, `InteractionsPanel`, `EditStatusDialog`, `AssignDialog`, `RecoveryStepDialog`, `EditInteractionDialog` | Reuse / minor Refactor | Core action/dialog set; extract a shared `UserPicker` from the duplicated user list. |
| `src/components/ui/sheet.tsx` | Reuse | Already the target drawer primitive. |
| `src/components/ui/dialog.tsx` | Reuse | Already used for all modal dialogs. |
| `src/components/ui/table.tsx` | Reuse | shadcn Table primitives; use more consistently or switch fully to TanStack Table. |
| `src/components/payment/account-payments.tsx` | Refactor | Works, but expandable payment-row details are cramped and undiscoverable; redesign or remove expansion. |
| `src/hooks/use-column-prefs.ts` | Delete (or adopt) | Currently unused; keep only if TanStack Table is adopted. |
| `src/hooks/use-table-page-size.ts` | Reuse | Already used by all list pages; persists page size in `localStorage`. |
| `src/lib/api/*` | Reuse | Clean resource-based API layer; no changes needed for this migration. |
| `src/types/*` | Reuse | Mirrors backend entities; no changes needed. |
| `src/app/(app)/dashboard/page.tsx` | Out of scope | Fully mock; not part of the Client/Account/Créance route migration. |

---

## 5. Open Questions (need human decision)

1. **Is the accordion code intentionally retained as a fallback?** `CreanceRows`/`ClientAccountRow` are exported but never rendered. Should they be deleted, or is there a planned view that needs them?
2. **Drawer identifier contract**: The drawer matches by `cardNum ?? id`. Should the URL param be the stable `creanceId` instead of `cardNum`? Using `cardNum` risks collisions and makes deep-linking fragile.
3. **Mobile drawer behaviour**: The current mobile behaviour navigates away from the account page to `/creances/[id]`. Do you want a bottom-sheet drawer on mobile instead so the agent stays in the account workspace?
4. **Quick-action drawer scope**: The target spec says the drawer should show `reference, amount, status, due date, custcode, agent` plus `log call` / `payment promise`. Today it does not show due date (always `—`) and agent is only in the table, not the drawer header. Which fields are required, and should editing status/assignment also be possible from the drawer?
5. **Filter persistence**: Should filters on `/clients`, `/clients/[id]` receivables table, and `/creances` be serialised to the URL? This is required for shareable/agent bookmarks.
6. **TanStack Table adoption**: `frontend-agent-rules.md` mandates TanStack Table with column preferences, but the current lists ignore this. Is adopting TanStack Table in scope for this migration, or should the audit just note the deviation?
7. **What happens to `CreanceEditForm` and `CreanceCard`?** They are unused but may have been kept for a future "embedded receivable edit" feature. Confirm deletion.
8. **Billing references `<details>` pattern**: Should this stay as a lightweight native disclosure or be replaced with a Radix Accordion/Collapsible for consistency?
9. **Scroll restoration strategy**: The current `sessionStorage` + `requestAnimationFrame` approach is fragile. Should the project switch to Next.js App Router native scroll restoration once stable, or keep the custom implementation?
10. **Dashboard mock data**: The `/dashboard` route is the post-login destination but is entirely mocked. Is that acceptable until the entity-route migration is complete, or should real data be wired before/during this work?

---

## 6. Bottom-line recommendation

The target architecture is **already ~80 % implemented**. The highest-value next steps are:

1. **Delete dead accordion code** (`CreanceRows`, `ClientAccountRow`, `NestedCreanceDetails`, `CreanceCard`, `CreanceEditForm`, and `useColumnPrefs` if not adopted).
2. **Extract and harden `ReceivableDrawer`** from `account-recovery-page.tsx` as the canonical quick-action drawer, fix its identifier, add the missing quick fields, and consider a mobile sheet variant.
3. **Standardise tables** on TanStack Table with URL-persisted filters and column prefs, per the project's own rules.
4. **Remove duplicated user-list UI** by creating a shared `UserPicker`.
5. **Align localisation**: move hardcoded French/English table headers and the discard prompt into the i18n message files.
