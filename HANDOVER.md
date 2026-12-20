# PWRI Plant Monitoring — Engineering Handover

**Architecture:** Vercel-hosted React 18 + Vite 6 SPA backed directly by **Supabase** (Postgres, Auth, Row-Level Security, Realtime, and 3 Edge Functions). There is **no application server** — the retired FastAPI backend lives only as reference under `docs/archive/backend-retired-2026-08-03/`.

This handover reflects the overhaul continuing from commit `e0311fff` (Dec 21, 2026), including the **Hourly vs. Log-When-Necessary** separation on `/ro-trains` modeled after `bpwi-app` (`PaviaPlantHeaderBar` + `PaviaShiftHistory`).

---

## 1. Current Release State & Deployment Action Items

### Database Migrations (`supabase/migrations/`)
Single consolidated baseline (`20260911044610_baseline_schema.sql`) plus incremental migrations. **No new SQL migrations are required** for the on-demand RO activity overhaul — standalone backwash and filter-replacement logs persist into `ro_pretreatment_readings` with `incomplete_reason` prefixed by `Event:` (excluded from the 1-per-hour operational guard and offline merger).

| Latest Migration Files | Purpose |
|---|---|
| `20260911044610_baseline_schema.sql` | Squashed baseline schema (verified 1:1 against production) |
| `20261004000001_latest_views_lateral.sql` | Lateral `*_readings_latest` views for plant-scoped freshness |
| `20261004000002_security_hardening_costs_and_rpcs.sql` | Costs & RPC security hardening |
| `20261004000003_advisor_followups.sql` | Supabase advisor follow-ups |
| `20261004000004_admin_mfa_enforcement.sql` | Admin MFA enforcement |
| `20261004000005_roles_visible_to_plant_colleagues.sql` | Role visibility within assigned plants |
| `20261015000001_manager_plant_scoped_review.sql` | Manager plant-scoped correction review |
| `20261015000002_scope_manager_cross_plant_access.sql` | Cross-plant access scoping for Managers |
| `20261017000001_fix_dashboard_rpcs_and_inbox_index.sql` | Dashboard RPC fixes & corrections inbox index |
| `20261221000001_push_notify_direct_problem_link.sql` | Web Push train-offline trigger routes straight to train log modal |

- **Drift guard:** `.github/workflows/migration-drift-check.yml` runs `supabase db diff --linked` daily. Never apply out-of-band schema changes in production.
- **Edge Functions** (`supabase/functions/`, deploy via `supabase functions deploy <name>` so `_shared/webpush.ts` bundles properly):
  - `admin-update-user-email` (requires caller JWT + Admin role)
  - `notify-train-offline` (Resend email trigger on `train_status_log` `'Offline'` inserts)
  - `send-push-notification` (Web Push VAPID trigger)

### Environment Variables (`frontend/.env.example`)
All frontend variables are **Vite build-time** (`VITE_*`); changing one requires a rebuild.

| Scope | Variable | Required | Purpose |
|---|---|---|---|
| Frontend | `VITE_SUPABASE_URL` | Yes | Supabase project URL |
| Frontend | `VITE_SUPABASE_PUBLISHABLE_KEY` | Yes | Supabase anon key |
| Frontend | `VITE_SUPABASE_PROJECT_ID` | Optional | Dashboard deep-links & `types:gen` |
| Frontend | `VITE_VAPID_PUBLIC_KEY` | For push | Web Push public key matching server private key |
| Frontend | `VITE_SENTRY_DSN` / `VITE_SENTRY_ENV` | Optional | Error monitoring |
| Frontend | `VITE_LOG_LEVEL` / `VITE_AUDIT_LOG_ENDPOINT` | Optional | Client verbosity / remote audit sink |
| CI / Build | `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN` | Optional | Sourcemap upload in production builds |
| Edge Fn | `RESEND_API_KEY`, `NOTIFY_FROM_EMAIL`, `APP_BASE_URL` | Optional | Train-offline email alerts (`APP_BASE_URL` adds direct `"Open Train Log →"` link) |
| Edge Fn | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Optional | Server-side Web Push delivery |
| DB Settings | `app.supabase_url`, `app.supabase_service_role_key` | For alerts | Postgres settings used by `pg_net` triggers |

### Deployment Targets
- **Vercel (Primary):** Root Directory `frontend`, Framework Preset `Vite`. `frontend/vercel.json` handles SPA rewrites.
- **Vercel Test (`pwri-plantmonitoring-test`):** Tracks `test` branch with Root Directory `frontend`. **Uses the live PWRI database** — keep checks read-only unless real data changes are intended.
- **GitHub Pages (Secondary):** `.github/workflows/jekyll-gh-pages.yml` builds on push to `main`. Vite `base` and PWA manifest are relative so one bundle serves both `/` and `/pwri-plantmonitoring/`.

---

## 2. Core Product Surfaces & Recent Architecture

### Route Map (`frontend/src/App.tsx`)
| Route | Surface | Notes |
|---|---|---|
| `/` | `Dashboard` | Plant Pulse hero, operator shortcuts, TrainReadings, domain clusters |
| `/ro-trains` | `ROTrains` | Default tab `Hourly` (`pretreat-ro`), plus `Shift log`, `Overview`, `CIP`, `Dosing` |
| `/operations` | `Operations` | Daily & shift meter totals (`locator`, `well`, `product`, `blending`, `power`) |
| `/plants`, `/plants/:id`, `/plants/:id/wells/:wellId` | `Plants` | Plant/train/well/locator configuration & asset detail |
| `/hydraulics` | `Hydraulics` | Hydraulic analysis & network views |
| `/topology` | `PlantTopology` | Process topology diagram |
| `/compliance` | `Compliance` | Thresholds & compliance tracking |
| `/alerts` | `Alerts` | Live alerts & acknowledgements |
| `/incidents` | `Incidents` | Open & historical plant incidents |
| `/maintenance` | `Maintenance` | PM schedule & calendar |
| `/costs` | `Costs` | Power, chemical, filter costs & unit economics |
| `/data-corrections` | `DataCorrections` | Manager review queue, inbox, audit history, operator stats |
| `/my-corrections` | `MyCorrections` | Operator-submitted correction requests |
| `/data-analysis` | `DataAnalysis` | Regression correction, gap detection, normalization audit |
| `/manager-scorecard` (`/scorecard`) | `ManagerScorecard` | Manager & KPI scorecard |
| `/exports` | `Exports` | CSV exports including downloadable RO train downtime logs |
| `/import` | `Import` | Smart CSV import hub |
| `/employees` | `Employees` | Operator roster & KPI tab |
| `/admin` | `Admin` | Users, approvals, roles, plants, migrations, audit |
| `/profile`, `/help` | `Profile`, `Help` | Account/privacy/push settings & Operations Manual |
| `/auth`, `/onboarding`, `/pending-approval` | Auth flows | Sign-in, sign-up, approval gating |
| `/privacy`, `/terms` | Legal | RA 10173 privacy notice & terms of use |

### Recent Overhaul Architecture
1. **Hourly vs. Log-When-Necessary Separation (`/ro-trains`, `bpwi-app` pattern):**
   - **Hourly Round (`PretreatmentAndROLog.tsx`):** Streamlined to truly hourly readings (RO water meters/flows, pressures, TDS, hourly pretreatment AFM/MMF ΔP, boosters, HPP, filter housing ΔP). Inline backwash forms and the buried filter-replacement `<details>` block were removed from the hourly round. Shift quality (`pH`, `Temp`, `Turbidity`) and daily power (`kWh`) are collapsed as optional blocks unless the plant is explicitly configured as `hourly`.
   - **Quick-Log Bar (`activities/QuickLogBar.tsx`):** One-tap strip above the tabs for non-hourly tasks: `+ Backwash`, `+ Filter change`, `+ Shift quality` (shows `Due` or logged time), `+ Power meter` (shows `Due` or `Today`), `+ CIP`, and `+ Dosing`.
   - **Last Logged Board (`activities/TrainActivityHistory.tsx`):** Rendered inside the `Shift log` tab (`RoundLedger.tsx`), showing cross-shift recency for AFM/MMF backwash (expandable per-unit meter end & volume), filter replacements, shift water quality, daily power meter, CIP, and chemical dosing — each with an inline `+ Log` button.
   - **On-Demand `ResponsiveDialog` Modals (`activities/dialogs/`):**
     - `BackwashLogDialog.tsx` — inserts `ro_pretreatment_readings` with `incomplete_reason: 'Event: Backwash'`; respects synchronized vs. per-unit backwash mode and pre-fills `previousBackwashEnds`.
     - `FilterChangeDialog.tsx` — inserts `ro_pretreatment_readings` with `incomplete_reason: 'Event: Filter replacement'`; fires `trg_pretreatment_sync_filter_cost`.
     - `ShiftQualityDialog.tsx` — updates only `{ feed_ph, permeate_ph, reject_ph, temperature_c, turbidity_ntu }` on the shift's latest active `ro_train_readings` row (leaves meters untouched), or routes to the Hourly form if no active reading exists yet.
     - `TrainPowerDialog.tsx` — updates only power columns on today's latest active `ro_train_readings` row with live `Δ kWh`, `Avg kW`, and `SEC` via `powerInterval()`.
2. **Calm Industrial Styling (`workspace.css`, `rounds.css`):**
   - Unified flat bordered cards, high-contrast semantic tokens (`ok-text`, `warn-text`, `danger-text`), `tabular-nums`, `inputMode="decimal"` on numeric inputs, and 44px coarse-pointer touch targets across Dashboard, `/ro-trains`, and `/operations` (`OperationsPage.tsx`).
3. **Reliability & Release Polish:**
   - Serialized Supabase Auth Web Lock queue (`supabase/client.ts`) preventing tab lock-stealing toasts.
   - PWA `version.json` update probe so clients accurately detect new deployments.
   - Downloadable RO train downtime logs (per-event & hour-by-hour CSV export).
   - Shared query keys (`['ro-last-all', trainIdsKey]`) and realtime invalidation minimizing free-plan Supabase egress.
4. **Plant-Wide RO Logs & Downtime Extractor (`roPlantLogsExport.ts`, `ExportROPlantLogsDialog.tsx`):**
   - Managers/Analysts/Admins can extract all **RO Train Logs**, **Pre-Treatment Logs**, **RO Downtime Logs** (per-event or hour-by-hour, combined or single-source with status-log dedupe), and optional **CIP Logs** for any plant and date range in paginated 1,000-row batches (zero PostgREST truncation, CWE-1236 safe CSV).
   - Available from `/ro-trains` header (`Export RO Logs`), `/ro-trains?tab=overview` (`Export RO & Downtime Logs`), and `/exports` (featured card).
5. **Direct-to-Problem Notification Deep-Links (`notificationNavigation.ts`):**
   - In-app alerts (`useDashboardAlerts.ts`) and DB notifications (`AlertPanel.tsx`, `AlertsPage.tsx`, `SystemLogsList.tsx`) resolve directly to the offending train log modal/highlight (`log=1&logTab=ro|pretreat&highlight=<id>`), hourly offline banner, or plant-scoped Operations tab (`?tab=...&plant=...&highlight=...`), auto-syncing the global plant picker and marking DB notifications read on click.
   - Web Push clicks (`public/sw-push.js` + `AppShell.tsx` message listener + `20261221000001_push_notify_direct_problem_link.sql`) navigate straight to the affected train log without losing SPA state.
   - Offline email alerts (`notify-train-offline`) include a direct `"Open Train Log →"` button when `APP_BASE_URL` is configured.
6. **Phase 1 Navigation & Shell Consolidation:**
   - Reorganized `navConfig.ts` from 6 database-shaped groups into **4 workflow pillars**: **Pulse** (`Dashboard`, `Alerts`, `Incidents`, `Compliance`), **Logbook** (`Hourly RO Monitoring`, `Daily Readings`, `PM Schedule`, `My Corrections`), **Review & Reports** (`Data Corrections`, `Data Analysis & Review`, `Manager Scorecard`, `Costs & Tariffs`, `Data Exports`, `Smart Import`), and **Assets & Setup** (`Plants`, `Hydraulics`, `Network Topology`, `Employees`, `Admin Console`). Non-breaking aliases added in `App.tsx`: `/pulse`, `/logbook`, `/review`, `/assets`.
   - `AppSidebar.tsx` upgraded with higher-contrast labels, icons in expanded mode, and larger collapsed hit targets.
   - `TopBar/index.tsx` now serves as a persistent **Plant + Live Shift Context Bar** with a semantic `Ctrl K` search pill on desktop.
   - `MobileBottomNav.tsx` replaces the protruding center FAB with a flat **role-tailored 5-slot bar** (Operator: `Hourly · Daily · Pulse · Alerts · More`; Manager/Admin: `Pulse · Logbook · Review · Alerts · More`) and an auto-closing `More` sheet.
7. **Phase 2 Pulse Command Overhaul (`/`):**
   - `ExceptionStrip.tsx` sits directly under the Pulse Hero: strict D5 & `alertsReady` gated, calm single-line nominal status when clear, or up to 4 prioritized critical-first cards linking 1-click straight to the problem via `resolveProblemLink` (auto-syncing `?plant=`).
   - `PlantHealthStrip.tsx` upgraded into a calm **Fleet Matrix** using native `<button>` cards, semantic tokens, freshness, `tabular-nums`, and per-plant open attention alert counts.
   - `DashboardSectionNav.tsx` upgraded with unified responsive **Domain Tabs** (`Flow · Quality · Cost · Health & Trust · All`) across desktop and mobile while keeping legacy scroll-button mode intact when `onDomainChange` is omitted.
   - `TrainReadings.tsx` polished with `tabular-nums`, semantic status colors (`ok-text`, `warn-text`, `danger-text`), and direct `Log →` links to `/ro-trains?tab=pretreat-ro&plant=<pid>&train=<id>` when due.
   - `Dashboard.tsx` replaces the 4,500px vertical scroll wall & mobile-only switcher with URL/sessionStorage-synced `activeDomain` (`?domain=`), wires `ExceptionStrip`, and adds a `<CanLink module="data_exports">` **Extract RO Logs** shortcut opening `ExportROPlantLogsDialog`. All 4 stat hooks, `PlantPulseHero`, and `PlantHealthStrip` stay mounted unconditionally when `!needsAssignment`.
8. **Phase 3 Unified Logbook (`/ro-trains` & `/operations`):**
   - `LogbookModeBar.tsx` links both logbook pages under a shared 4-cadence strip (`Hourly · Daily Walk-List · When Necessary · Shift Ledger`) using `<nav>` + `<Link>` (preserving each page's single `role="tablist"`), preserving `?plant=` across switches, and strictly RBAC-gating items with `useCan()`.
   - `ROTrainsPage.tsx` adds a dedicated `When Necessary` tab (`?tab=activities`, aliases `when-necessary`/`hourly`/`ledger`) hosting `QuickLogBar` + `TrainActivityHistory`, scopes `QuickLogBar` to `Hourly` and `When Necessary` only (decluttering `Overview`, `Shift Ledger`, `CIP`, and `Dosing`), and updates `RoundLedger.tsx` + `QuickLogBar.tsx` to WCAG AA semantic tokens, `tabular-nums`, and 12px floor.
   - `OperationsPage.tsx` and `ShiftRoundProgress.tsx` mount `LogbookModeBar` (`daily`), upgrade walk-list styling to flat calm industrial tokens (`bg-ok`, `text-ok-text`, `text-xs tabular-nums`, `min-h-10`), and add a `"Next pending"` jump button.
   - Non-breaking cadence aliases added in `App.tsx` (`/logbook/hourly`, `/logbook/daily`, `/logbook/activities`, `/logbook/shift`) and `operatorAllowedPaths.ts` (`/pulse`, `/logbook`).
9. **Phase 4 Unified Manager Workbench, Plant-First Assets & Calibrated Field Themes:**
   - `ReviewWorkbenchBar.tsx` unites all 6 Pillar 3 pages (`DataCorrectionsPage`, `DataAnalysisPage`, `ManagerScorecard`, `CostsPage`, `Exports`, `ImportPage`) with RBAC-filtered `<nav>` + `<Link>` pills (`aria-current="page"`, zero `tablist` roles), alongside 12px/touch-target polish on `DataCorrectionsPage` and `Exports`.
   - `AssetsWorkbenchBar.tsx` unites all 5 Pillar 4 pages (`PlantsPage` list & detail, `HydraulicsPage`, `PlantTopologyPage`, `EmployeesPage`, `AdminPage`), preserving `?plant=` on Topology links and RBAC-gating `Admin`.
   - `AddPlantDialog` in `PlantsPage.tsx` migrated to `ResponsiveDialog` with `inputMode="decimal"` on Design Capacity and 12px helper text.
   - `ThemeSelector.tsx` rationalized around **3 calibrated field presets** (*Light Precision*, *Dark Control*, *Outdoor Sunlight*) + *Follow system appearance*, while preserving all 12 registered palettes in a collapsible `<details>` drawer (`themeStore.test.ts` length 12 intact).
   - Non-breaking pillar sub-aliases added in `App.tsx`: `/review/analysis`, `/review/scorecard`, `/review/costs`, `/review/exports`, `/assets/hydraulics`, `/assets/topology`.
10. **WS1 Shared-Phone Identity & Trust (Option A):**
    - Unified peer eligibility across `Operator` and `Technician` (`features/identity/operatorIdentity.ts`, `useEligiblePlantPeers.ts`), eliminating the old mismatch where `OperatorSwitcher` excluded Technicians while `ShiftHandoverModal` included them.
    - Persisted freshness fields in `plantStore.ts` (`operatorConfirmedAt`, `operatorConfirmedCycleKey`, `operatorLastActiveAt`) with `confirmOperatorIdentity()` and `touchOperatorActivity()`.
    - Built unified `WhoIsLoggingSheet.tsx` (on `ResponsiveDialog`, with `switch`, `confirm_save`, and `handover` modes + reserved `pinSlot` for future Option C PIN), persistent `OperatorChip.tsx` in `TopBar` (shared-phone roles only), and non-blocking `IdleIdentityBanner.tsx` in `AppShell` (never signs out or clears drafts/offline queue).
    - Refactored `ShiftHandoverModal.tsx` as the single mounted sheet controller and simplified `OperatorSwitcher.tsx` to delegate switching/pair-duty to `WhoIsLoggingSheet`.
    - Wired save-time freshness confirmation (`ensureFreshOperatorIdentity`) into `usePretreatmentActions.ts`, the 4 activity dialogs, `useLocatorReading.ts`, `useWellRowActions.ts`, `ProductMeterRow.tsx`, `usePowerSubmit.ts`, and `usePowerFormActions.ts`; fixed `usePowerSubmit.ts` & `usePowerFormActions.ts` to attribute `recorded_by` to `activeOperator?.id ?? user?.id`.
    - Added offline-switch attribution test in `offlineMutations.test.ts` proving queued entries keep their original `recorded_by` after another operator switches in.
11. **WS2 + WS3 Work-Mode Navigation & My Shift Home (`/shift`):**
    - `isWorkMode(can)` in `navConfig.ts` derives Work mode purely from existing permissions (Operators & Technicians by default; any custom role granting review/admin modules drops back into Review mode).
    - Added `WORK_NAV_GROUPS` (`Shift · Follow-up · Reference`), `useWorkMode()`, and `useNavGroups('auto')` in `AppSidebar.tsx` and `MobileBottomNav.tsx` (Work-mode bottom bar: `Shift · Hourly · Daily · Alerts · More`; Review mode unchanged). Legacy `BottomNav.tsx` keeps default `'review'` mode.
    - Added lazy-loaded `/shift` route (`MyShiftPage.tsx`, `5.05 kB` gz chunk) backed by low-egress `useMyShiftSummary.ts` (reuses shared `ensureROTrains`/`ensureLocators`/`ensureWells` caches, `useTrainHourlyGaps`, `useMyCorrections`, `useAlertStore`, and `useMutationState` offline queue count).
    - `Dashboard.tsx` redirects Work-mode users to `/shift` unless an explicit `?view=`, `?domain=`, or `?plant=` query parameter is present. Updated `operatorAllowedPaths.ts` and `navTelemetry.ts` (`ROUTE_PATTERNS`).
12. **WS4 Mobile Entry Flows, Per-Operator Drafts & Fullscreen-Mobile Dialogs:**
    - Scoped `useDraft` by `activeOperatorId` (`pwri-draft:${activeOperatorId ?? 'self'}:${key}`, opt-out via `{ scopeByOperator: false }`) so shared-phone operators never see or overwrite each other's unfinished drafts; cancels pending debounce timers and re-hydrates cleanly on key/operator switches.
    - Added Android/reduced-motion-safe `frontend/src/lib/haptics.ts` (`canVibrate`, `hapticTick`, `hapticError`).
    - Extended `ResponsiveDialog` with `variant?: 'default' | 'fullscreen-mobile'` (`h-[100dvh] max-h-[100dvh] rounded-none border-0 mt-0` on mobile `DrawerContent`; desktop `Dialog` unchanged) and upgraded all 4 on-demand RO activity dialogs (`BackwashLogDialog`, `FilterChangeDialog`, `ShiftQualityDialog`, `TrainPowerDialog`) to `variant="fullscreen-mobile"` with `hapticTick()` on save.
    - Added non-blocking `HourlyComplianceStrip.tsx` (`role="status"`) inside `PretreatmentAndROLog.tsx` directly above the sticky Save button (live Recovery, Permeate TDS, and Membrane ΔP with deltas vs previous and semantic range badges), reusing the cached `['thresholds', plantId || 'global']` query key and calling `hapticTick()` on save.
    - Closed remaining `inputMode="decimal"` gaps on direct `<Input type="number">` fields across `NonSolarPowerForm.tsx`, `SolarPowerForm.tsx`, and `ProductMeterHistoryDialog.tsx`.
    - Added unit tests: `useDraft.test.ts`, `HourlyComplianceStrip.test.tsx`, and `haptics.test.ts`.
13. **WS5 + WS6 Premium Design Kit & Review-Mode Polish:**
    - Added shared `components/ui/ProgressRing.tsx` (clamped `0..100`, semantic CSS var stroke, accessible `role="img"`) and `components/ui/Readout.tsx` (`font-numeral tabular-nums`, dark-mode-only `dark:readout-glow`, opt-in `animate-value-tick` on updates) with unit tests (`ProgressRing.test.tsx`, `Readout.test.tsx`).
    - Upgraded `MyShiftPage.tsx` primary Shift Progress card to a double-bezel instrument hero using `ProgressRing`, `Readout`, and `hero-arrival`, with semantic left edge-lights (`edge-light-rose`, `edge-light-amber`, `edge-light-emerald`, `edge-light-slate`) across Follow-up rows.
    - Upgraded `ChecklistDialog.tsx` (`PmsCalendar`) to `variant="fullscreen-mobile"` with `hapticTick()` on save.
    - Re-tinted `.dark` shadows in `styles/themes.css` to the anthracite canvas hue (`hsl(210 50% 3% / ...)` + subtle top-edge inner highlight).
    - Replaced raw palette classes and the non-existent `text-success` / `bg-success` tokens with WCAG AA semantic tokens across `dashboard/types.ts`, `InstrumentTile.tsx`, `ui/Signal.tsx`, `StatusPill.tsx`, `StatCard.tsx` (`TrendBadge`), and `ChlorineResidualChart.tsx` (all 15 raw-color sites mapped while preserving series hex colors & test IDs).
    - Polished `PlantPulseHero.tsx` (`hero-arrival`, `Readout`, compact `Lamp` fleet indicators, `text-danger-text`) and `TrendChartWrappers.tsx` (`text-xs` / `min-h-8` mobile chart banner, `Lamp` in `TrendModal`).

---

## 3. Critical Invariants ("Do Not Break")

1. **One Operational Reading per Clock Hour (`hourlyReadingGuard.ts`):**
   - Active RO and pretreatment readings are bucketed by clock hour (`getHourBucket`).
   - Offline rows (`isOfflineRORecord`) and standalone `Event:` pretreatment rows (`isPretreatEventRecord` / `isHourlyPretreatRecord`) are **exempt** from the duplicate-hour block.
   - `downtimeRowMerger.ts:isOfflineReadingRow` returns `false` immediately for `incomplete_reason` starting with `event:` so quick-logged activities are never merged into offline downtime spans.
2. **2-of-3 Water Balance Rule & DB Triggers:**
   - Running RO saves require at least 2 of 3 configured flow streams (Feed, Permeate, Reject) measured (manual totalizer or EM flow > 0).
   - `trg_ro_train_readings_delta`, `trg_guard_permeate_delta`, and `trg_pretreatment_sync_filter_cost` maintain meter chains and filter cost sync automatically — avoid unnecessary updates to meter columns in non-meter dialogs.
3. **Secondary RO Train Double-Counting Guard:**
   - Secondary 2nd-pass trains (`unit_type === 'secondary'`) must never be summed again into headline plant Production or NRW%.
4. **RBAC & Plant Scoping:**
   - `navConfig.ts` is the single source of navigation structure; `navConfig.test.ts` ensures Operator-visible links match `ProtectedRoute.OPERATOR_ALLOWED_PATHS`.
   - Always scope dashboards/lists via `useVisiblePlants` (empty `plantIds` means "no plants assigned", not "all plants").
5. **Single `<AlertsRuntime />` Mount:**
   - Mounted once in `AppShell`. Never re-add `useDashboardAlerts()` inside `Dashboard.tsx` or `useTrainAutoOffline` will write duplicate status-log rows.
6. **Security & CSV Formula Neutralization:**
   - Use `shared/csv.ts` for all CSV exports (CWE-1236 protection).
7. **CI Quality Ratchets:**
   - `frontend/lint-ceiling.json` (`maxWarnings: 2110`, **0 errors**, **0 `react-refresh`**, **0 `jsx-a11y`**, **0 `react-hooks`** warnings). Never raise it casually.
   - `frontend/bundle-size.json` **must be measured with CI placeholder env vars** (`VITE_SUPABASE_URL` + `VITE_SUPABASE_PUBLISHABLE_KEY`); bare local builds tree-shake `<App />` and give misleading numbers.
   - `check-theme-contrast.mjs` enforces WCAG AA across all themes; `check-arbitrary-font-sizes.mjs` forbids undocumented `text-[Npx]`.

---

## 4. Local Development & Verification

```powershell
# PowerShell 5.1 (Windows) — run inside frontend/
npx.cmd tsc --noEmit -p tsconfig.app.json
npm.cmd test
node scripts/check-lint-ceiling.mjs
node scripts/check-theme-contrast.mjs
node scripts/check-arbitrary-font-sizes.mjs

# Production build + bundle ratchet WITH CI placeholder env vars
$env:VITE_SUPABASE_URL='https://placeholder.supabase.co'
$env:VITE_SUPABASE_PUBLISHABLE_KEY='placeholder-anon-key'
npm.cmd run build
node scripts/check-bundle-size.mjs

# From repo root:
node scripts/check-types-sync.mjs
node scripts/security-audit.mjs
```

### Verified Baseline (2026-12-21, WS5 + WS6 Complete)
- **TypeScript (`tsc --noEmit -p tsconfig.app.json`):** 0 errors (exit 0)
- **Vitest (`npm.cmd test`):** 228/228 test files passed, 1,637/1,637 tests passed
- **ESLint (`check-lint-ceiling.mjs`):** 2,110 warnings, 0 errors — exact match to ceiling `2110`
- **Theme Contrast (`check-theme-contrast.mjs`):** Passed — nothing below 4.5:1 across all light & dark themes
- **Arbitrary Font Sizes (`check-arbitrary-font-sizes.mjs`):** Passed — 10 usages, all documented and allowlisted
- **Types Sync (`check-types-sync.mjs`):** Passed — all 100 tables and 51 migration columns present
- **Security Audit (`security-audit.mjs`):** Passed — 6/6 checks (CSP, CWE-1236 CSV across 1,142 files, Edge Function auth guards, RLS migration)
- **Bundle Size (CI-env build, `check-bundle-size.mjs`):** `1280.1 kB` gzipped across 151 JS/CSS assets (`+2.2 kB` gz cumulative across WS4–WS6 vs prior `1277.9 kB` baseline; re-baselined in `bundle-size.json`, main `index` chunk unchanged at `144.4 kB` gz)

---

## 5. Known Tech Debt & Recommended Next Steps

1. **Regenerate Supabase types (`npm run types:gen`)** against a database with all latest migrations applied to remove remaining `@typescript-eslint/no-explicit-any` casts on views/tables (`ro_trains`, `*_readings_latest`, `meter_events`).
2. **Extend `workspace.css` calm overhaul & `ResponsiveDialog` migration** to secondary surfaces (`Costs`, `Maintenance`, `Admin`, `Plants` config dialogs).
3. **Add Playwright E2E coverage** for the `/ro-trains` quick-log flows (Backwash, Filter change, Shift quality, Power meter) and Shift log cross-shift board.
4. **Consolidate remaining duplicated helpers** (`frontend/src/lib/filterUsage.ts` / `filterReplacements.ts` vs `features/costs/lib/`) and continue splitting large legacy chart files (`ChlorineResidualChart`).
