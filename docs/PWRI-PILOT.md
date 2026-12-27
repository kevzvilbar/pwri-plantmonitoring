# PWRI Phase F pilot

**Local rehearsal only.** No plant is enrolled. No route has been retired. No live evidence is collected.

## Reproduce locally

From `frontend` with project dependencies and Playwright Chromium installed, run

```sh
npm run test:pilot
npm test -- pilotReconciliation roPlantLogsExport downtimeExport MyShiftPage OperationsPage
```

The pilot command builds into `node_modules/.pwri-pilot`, serves on loopback and closes the preview when finished. It uses a fictional operator and one train. Chromium blocks external traffic, service workers and live sockets. Only the intercepted preview HTML permits the fixture API origin. Other API datasets default to empty. This deliberately excludes real login, authorization policies, offline sync and writes. Do not deploy this bundle.

The browser uses a UTC device at 390 × 844, with 120 ms network latency and 500,000 bytes/s download. At 07:00, 15:00 and 23:00 PHT a completed round becomes due for the incoming hour. Each link must target the same plant and train. The last transition opens the hourly form, checks both timestamps, returns to Shift and separately opens the meter picker. Browser timings include simulated loading and local processing. Request counts include assets, mocks, blocked requests and clock jumps.

The reconciliation test independently checks a 24-hour target with one missed hour. The expected team RO coverage is 23/24 (95.83%). The 23 report rows total 184 m³. Two readings just outside the Manila date must be excluded. The operator name is supplied to the formatter. This is a fixture check, not an audit of deployed reports.

## Local observations

| Measure | Initial rehearsal | Repeat |
| --- | ---: | ---: |
| Shift ready | 3.227 s | 2.146 s |
| Requests through shift ready | 77 | 77 |
| RO form ready | 2.054 s | 1.932 s |
| Total intercepted requests | 325 | 325 |
| Pilot JavaScript assets | 4,585,608 bytes | 4,585,608 bytes |
| Uncaught page errors | 0 | 0 |

These two runs used the same local scenario. Concurrent build and test loads varied. Treat timings as a baseline only. The regular production precache moved from 5,028.62 KiB in Phase E to 5,026.39 KiB in Phase F.

## Live pilot gate

Keep the current app available. Before starting, agree on a single plant, dates, shift leads, rollback owner, evidence retention and explicit publication approval. Prepare the candidate on a separate approved deployment. Restrict access to the pilot cohort and verify plant authorization server-side. A hidden menu or plant URL is insufficient. Rehearse switching the cohort back to the previous deployment before enrolling anyone. This switch has not been provisioned.

For seven days, observe the three handovers. Compare the same plant, time window and approved records in both views. Enter each reading once. Check hourly RO separately from meters, quality and power. Reconcile daily report rows, volumes, operator names, corrections and KPI denominators. Record elapsed time and errors only under the agreed retention policy.

| PHT date and shift | Activity | Elapsed time | Expected / observed | Error or discrepancy | Owner and resolution |
| --- | --- | --- | --- | --- | --- |

Stop for unauthorized access, duplicate or missing records, incorrect attribution, unresolved totals or a blocked handover. Pause entry, account for unsynced drafts and verify queued writes before switching back. Preserve records and avoid re-entry until the queue and saved readings reconcile. Expand only after issues are resolved, the results are reviewed and rollout is approved.

