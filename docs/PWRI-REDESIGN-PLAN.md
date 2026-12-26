# PWRI Monitoring | Redesign and reliability plan

**Decision draft** · Branch `test` at `937bdf6a` · [Interactive concept with sample data](PWRI-CONCEPT.html)

Start with a report an operator can hand to a supervisor. Then make that same plant, date, equipment and person recognizable from entry through review and export. The app should answer three questions quickly. What needs doing? What happened? What needs my decision?

## 1 · Critique of the December draft

The supplied plan references `c83d8c7b`, 18 commits behind the local checkout. It is a useful workflow proposal. It defers navigation to rollout, leaves several major screens visually untouched and omits the export failures. Those choices conflict with the requested whole-app redesign.

| Keep | Change before implementation |
| --- | --- |
| Hourly RO and pretreatment, daily meters, events on demand | Keep hourly as the default. Respect configured quality and train-power frequencies. Keep PM and compliance schedules. Never require a backwash just to complete an hour. |
| Use established forms and source records | Extend [Shift](../frontend/src/features/shift/hooks/useMyShiftSummary.ts), [Activities](../frontend/src/features/shift/pages/ActivitiesPage.tsx) and [History](../frontend/src/features/shift/pages/HistoryPage.tsx). No second logger or duplicate feed. |
| Fast, plant-specific review | Separate a supervisor's question from a numeric correction. A flag alone should not silently recalculate NRW, production or a KPI. |
| One feed across sources | Start with a read model over source records. A trigger on every write increases the chance a feed problem blocks logging. Add durable tables only for genuinely new work and review decisions. |
| Pilot, reconcile schema, test offline replay | First verify production assumptions read-only against an approved schema snapshot. A test site sharing PWRI's database is unsuitable for destructive tests. |
| Optional evidence | Incident types already include photo_url and GPS fields. This does not establish that private uploads or lifecycle rules exist. Inventory first. Leave storage, location collection and deletion disabled until approved. |

This review used local code, generated types, migrations, prior sample previews and UI/UX Pro Max. It did not inspect a live schema, collect operator research, download real files or verify deployed behavior. The following defects are code findings or risks to reproduce on fixtures.

## 2 · First release — trustworthy reports

**Why first.** [Exports](../frontend/src/pages/Exports/engine.ts) selects every column and sends raw rows to CSV. [ExportButton](../frontend/src/components/ExportButton.tsx) repeats this path with a different limit. Changing only one leaves UUIDs visible elsewhere. The central catalog contains 26 datasets. Existing [RO reports](../frontend/src/features/ro-trains/lib/roPlantLogsExport.ts), downtime, maintenance and incident exports already offer useful name-handling examples.

| Finding | Planned fix and test |
| --- | --- |
| [Catalog](../frontend/src/pages/Exports/constants.ts) uses sampled_at, executed_at and computed_at, absent from checked-in row types | Confirm schema. Use residual tested_at, checklist execution_date for the operating day and regression created_at for report creation. Offer completed_at only when explicitly filtering by completion. Test each dataset against fixtures. |
| Tariffs and regression bypass plant filtering despite having plant_id | Apply selected plant. Define treatment of shared tariffs explicitly. Chemical prices are shared. For normalizations derive scope through the authorized source or disable that selection with an explanation. Never silently broaden a filter. |
| CIP and dosing shortcuts pass only the table | Carry plant, equipment, visible filters and dates into the same report builder. Verify totals against the full filtered list across pages. |
| Unordered requests capped at 50,000 or 10,000, potentially lower at the server | Stable sort by business time and unique key. Page against a consistent boundary. Count expected rows, detect missing pages and duplicates, and report incomplete results. Use a bounded background job only if measured volume requires it. |
| End time 23:59:59 and implicit timezone | Timestamp ranges use Manila midnight inclusive to next Manila midnight exclusive. DATE columns use calendar dates. Test fractions of a second, month-end and devices set to UTC. |
| [Bulk export](../frontend/src/pages/Exports/hooks.ts) reports a generic completion after failures | Show each dataset, scope, rows and outcome. Distinguish empty, restricted, failed and ready. Retry failed reports only. Offer one package for multiple files to avoid blocked downloads. |

### Human-readable output contract

Create one typed report definition per dataset with allowed fields, headers, units, scope, time semantics and name resolvers. Use the same definitions for preview and download. Keep the existing CSV formula protection and quoting. Never use a global UUID search-and-replace. Preserve original keys for joins internally. Keep import templates and machine integrations separate.

| Stored field | Default report |
| --- | --- |
| plant_id | Plant name, plus existing site code if needed |
| train_id, well_id, locator_id, meter_id | Equipment name within the plant. Use configured train number if unnamed. Product meter and well identifiers use separate lookups. |
| recorded_by, conducted_by, tested_by, completed_by, confirmed_by, logged_by and other actor keys | Role-specific header and authorized display name. Keep recorder and verifier separate. Preserve the actual operator on shared devices. |
| catalog_id, reagent_catalog_id, template_id | Chemical, reagent or checklist equipment name |
| source_id, dosing_log_id, row id, nested metadata | Human reference such as equipment, date and activity. Omit technical keys and raw JSON. Use incident reference or approved business number where available. |

Prefer authorized historical labels when available. Otherwise use current names and document that choice. Batch lookups within plant and viewer permissions. Do not elevate access. Disambiguate duplicate names with approved codes. Show “Name unavailable” for unresolved references and “Unassigned” for genuinely empty assignments. Never fall back to UUID fragments, email or an invented name. Preserve valid zeroes and negative readings. Display a warning count before download.

Sample CSV display, fictional records

| Plant | Reading time (PHT) | Train | Recorded by | Permeate (m³/h) | Recovery (%) |
| --- | --- | --- | --- | ---: | ---: |
| North Plant | 2026-12-21 09:05 | RO 02 | Mara Cruz | 42.50 | 74.1 |

**Release gate** · Test all 26 definitions, generic shortcuts and specialized files with long names, ñ, commas, duplicate names, deleted assets, denied profiles, typed dates, malicious formula strings and more than one server page. Parse output cells. No raw database identifiers in projected fields, headers, filenames or generated notes. Flag UUID-like free text for explicit handling without silently altering operator notes. Check row counts, totals and confidentiality with two plants and restricted roles.

## 3 · Navigation before visual polish

Use one permission-filtered destination registry for the [desktop navigation](../frontend/src/navConfig.ts), [mobile bar](../frontend/src/components/mobile/MobileBottomNav.tsx), page titles and breadcrumbs. Current manager mobile “Pulse” and “Logbook” hide the distinction between overview, entry and history. Keep stable routes and legacy deep links.

| User | Start and mobile order | Secondary desktop groups or More |
| --- | --- | --- |
| Operator | Shift · Log · History · Alerts · More | My corrections, incidents, maintenance, permitted references, account and sync |
| Supervisor / manager | Overview · Review · History · Alerts · More | Log when authorized, Reports, costs, compliance, maintenance, plants and performance |
| Administrator | Same starting view as manager if authorized, otherwise first permitted destination | People, roles, plants, equipment, imports, audit and settings. Keep setup outside daily work. |

- Shift → /shift. One next action, hourly progress by running train, daily progress by named asset, scheduled work and unresolved handover. Critical exceptions above routine tasks. When nothing is due show the next scheduled time.
- Log → /activities. Show recent activities and grouped choices for RO, meters, water and chemicals, maintenance and incidents. Selecting one opens only that form. Selecting an item already scoped to a train opens it directly. Avoid a second selection screen when only one asset qualifies.
- History → /history. Newest first, plant and date visible, operator and equipment search, activity and status filters. Detail panel on desktop, full page on mobile. Show values, units, operator, recorded time, changes and permitted actions. Keep the shift ledger accessible.
- Overview → /. Exceptions, last update, production, recovery, specific energy and downtime. Show uptime only after defining a trustworthy denominator. Due trains first, 24-hour trends and drill-down. Keep Quality, Costs and Health available. Move view-mode preferences out of the main task bar.
- Review → /data-corrections initially. Clearly label existing correction requests. Add verification as a separate queue only after policy approval. Show changes side by side with original values and reasons.
- Reports → /exports. Choose report → scope → preview → download. Use business names such as “Daily water balance” and “Hourly RO readings.” Keep individual datasets searchable. Show units, PHT, row counts and any exclusions.
- Keep /operations and /ro-trains for specialist inspection, ledger and deep links. Map old entry links to the focused form while retaining allowed plant, asset, date and return destination.

**Interaction contract** · The plant switcher lives in one place and displays the full name. “All plants” is read-only for entry until one site is selected. Changing plants resets incompatible filters and protects drafts. Back restores filters, scroll and focus. Deep links validate access. Closing an unsaved edit offers Resume, Save draft where supported, or Discard. Switching operators never reveals another user's drafts. No empty navigation groups or unauthorized badges.

## 4 · Whole-app visual direction

UI/UX Pro Max recommended a sidebar, filterable table and detail panel with minimal styling, low motion and medium-high density. Apply that hierarchy to management. Give operators a simpler single column. Retain IBM Plex Sans and tabular numbers from the existing workspace. Use mono sparingly for times and identifiers. Skip decorative animation and new font downloads.

| Element | Specification |
| --- | --- |
| Shell | Desktop sidebar around 224 px. One contextual header with plant, date and sync. Below 768 px use a bottom bar and labeled More. Tablet uses a collapsible rail. Never stack sticky bars over inputs. |
| Hierarchy | One 24–28 px title, 16–18 px sections, 16 px entry controls, 14 px desktop tables, 12–13 px secondary labels. Align values by decimal precision and units. |
| Surfaces | Neutral canvas, white work surface, ink text, restrained teal action, crisp 1 px separators, 6–8 px corners, 8 px spacing rhythm. Use equivalent semantic tokens in dark mode. No nested card grids or gradient banners. |
| Icons | Remove decorative droplets, lightning bolts, arrows beside text, repeated status dots and category illustrations. Keep only functional controls such as reveal password, close, calendar and disclosure with accessible names. Keep navigation labels visible. |
| Status | Use text plus color. Distinguish Due now, Due today, Missed, Explained, Saved on device, Synced, Needs correction, Verified and Unavailable. Never infer “online” from a saved reading. |
| Entry | One primary action, previous reading and time beside the current value, units always visible, decimal keyboard, calculated preview, inline error and jump to first invalid field. Keep Save reachable above the keyboard and safe area. |
| Feedback | Acknowledge only what persisted. Show queued work with retry and last sync. Disable duplicate submissions. Preserve input after failure and clearly label stale data. |
| Accessibility | 44 px targets, 8 px separation where possible, visible focus, 4.5:1 body text contrast, keyboard operation, reduced motion, zoom and screen reader labels. Charts include text summaries and an accessible table. |

Apply the same patterns to login and plant selection, alerts and incidents, PM and compliance, costs and analysis, scorecards, employees, imports, settings and audit. Use lists and detail panels for records. Keep topology and hydraulics as full-width canvases with a collapsible inspector and a list alternative. Retain domain-specific calculations. Remove promotional copy such as “Enterprise telemetry and operational database export hub.” Use “Choose a report and date range.”

## 5 · Operational rules and data safety

1. Use one Manila calendar and schedule service for Shift, History, alerts, dashboard, exports and KPIs. Shift currently computes device midnight and several queries only apply a lower bound. History uses local date parsing. Test the midnight and overnight shift boundaries independently.
2. Compute expected asset IDs from effective configuration, then intersect with eligible records. Do not compare unrelated counts. Test inactive, newly commissioned, shared and replaced equipment, repeat logging and late sync. Verify how many power meters the schema actually represents before enforcing per-meter coverage.
3. Default proposal from the draft is one eligible reading per active daily asset, with permitted repeats. Keep existing cooldowns where enforced. Distinguish missing, explained, estimated and recorded. Preserve the existing estimate schedule and blending checklist until policy is signed off. Label multi-day deltas. Never retroactively change KPI history without approval.
4. Keep hourly records distinct from event markers. Embedded quality and power fields remain searchable without creating extra hourly entries. Pair pretreatment and RO only when an actual common round can be established. Keep source records accessible.
5. [History](../frontend/src/features/shift/useHistory.ts) currently fans out per source and pages the entire day before displaying the first slice. Measure first. Move to a permission-aware, paged read query with a stable time/source/key cursor if needed. Model new general work separately. Preserve incomplete-source warnings, idempotent offline retries, actor identity and edit history.
6. If verification is approved, bind every decision to a source revision. Enforce plant membership, role, no self-review and concurrency checks on the server. Reopen changed records, audit reversals and require reasons. Start with individual review. Test partial bulk failures before enabling bulk decisions. Keep supervisor review separate from the calculation eligibility flag and existing corrections. Hourly readings remain exception-based.
7. Verify migrations against an approved snapshot. Reconcile multipliers, KPI functions, correction chains and normalizations with test fixtures before changing calculations. Keep evidence optional and defer GPS, photo limits and retention to an explicit policy decision.

## 6 · Delivery sequence and acceptance

| Phase | Deliverable | Must pass before advancing |
| --- | --- | --- |
| A · Baseline and exports | Reproduce the three date mismatches, scope errors, UUIDs and incomplete downloads. Build typed reports and preview. | All dataset contracts and role tests pass. Compare sample CSV with visible filtered rows. |
| B · Shell and navigation | Shared destinations, tokens, responsive layout, sign-in and plant context. | Operator can reach a specific due form in one tap from Shift. Manager reaches Reports in one desktop action or two mobile taps. Old links, keyboard and Back work. |
| C · Operator work | Shift, Log, meter and RO entry, History, offline states and handover. | Same expected assets across surfaces. No unnecessary hourly fields. Offline replay produces one record. Unsaved work survives errors. |
| D · Supervision | Overview, incidents, alerts, corrections and optional verification. | Drill-down preserves site/time. No cross-plant access or self-verification. No unapproved effect on totals. |
| E · Remaining modules | Costs, compliance, assets, topology, administration, manuals and legacy cleanup. | Every route has loading, empty, denied and recovery states. Check light/dark at 360, 390, 768, 1024 and 1440 px, keyboard, zoom and long labels. |
| F · Pilot | Local fixtures first. After separate approval, one plant behind a reversible switch for a week. | Observe day/night handovers, compare reports and KPI totals, record time and errors, and resolve blockers before expansion. Retain old routes until the pilot passes. |

For each phase run type checking, lint, relevant tests, production build and browser journeys. Run the full suite at release boundaries. Baseline slow-network timings, request counts and bundle sizes. Compare after changes. Roll back UI via the feature switch, preserve all records and use backward-compatible migrations. No production changes are authorized by this document.

### Decisions to confirm before dependent changes

- Which assets require daily coverage, particularly blending and shared power meters? Keep current settings in the meantime.
- Should automatic estimates continue? The repository schedules four sweeps. Confirm actual runtime and downstream billing, coverage and KPI effects first.
- Who verifies and what changes totals? Recommend assigned supervisors with explicit permission, no self-review and no automatic numeric effect from a question.
- Are any CSV files machine inputs? Preserve those contracts separately. Human reports should contain names by default.
- Which plant will pilot and what evidence retention is authorized? Defer rollout and evidence collection until selected.

