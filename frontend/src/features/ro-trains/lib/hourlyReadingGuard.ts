/**
 * hourlyReadingGuard.ts
 *
 * "One reading per clock hour" rule for RO Train and Pre-Treatment logging.
 *
 * PretreatmentAndROLog.tsx previously had a 1-hour-per-train duplicate rule
 * that was deliberately removed ("operators may log multiple readings per
 * hour"). Per plant policy this restores it, but bucketed rather than
 * rolling: exactly one reading is allowed per train per calendar hour — one
 * entry somewhere in 6:00–6:59, another in 7:00–7:59, and so on — no matter
 * what minute within the hour it's actually keyed in at. A rolling
 * "must be 60+ minutes since the last one" rule would let an operator drift
 * (6:55, then 7:54, then 8:53, …) until two readings land in the same clock
 * hour anyway; fixed buckets don't drift.
 *
 * Pure bucket math lives here so it's unit-testable without a DB. The actual
 * existence check is left to the caller (PretreatmentAndROLog.tsx) since it
 * needs a live Supabase client and runs against two different tables
 * (ro_train_readings, ro_pretreatment_readings).
 */

export interface HourBucket {
  /** Inclusive lower bound, UTC ISO string — pass to .gte(). */
  startISO: string;
  /** Exclusive upper bound, UTC ISO string — pass to .lt(). */
  endISO: string;
  /** Human label for error messages, e.g. "6:00–6:59". */
  label: string;
}

/**
 * Computes the [start, end) hour window containing `localDt`.
 *
 * `localDt` is expected in `datetime-local` input format
 * ("yyyy-MM-ddTHH:mm", no seconds or timezone offset) — exactly the string
 * PretreatmentAndROLog.tsx's `dt` state holds and later feeds through
 * `new Date(dt).toISOString()` when it writes reading_datetime. Bucketing
 * from that same local string (rather than from an already-UTC-converted
 * value) keeps the window aligned with the wall-clock hour the operator
 * actually sees on screen, and stays consistent with how the reading itself
 * gets saved.
 */
export function getHourBucket(localDt: string): HourBucket {
  const hourStart = new Date(`${localDt.slice(0, 13)}:00`);
  const hourEnd = new Date(hourStart.getTime() + 60 * 60 * 1000);
  const parsedHour = parseInt(localDt.slice(11, 13), 10);
  const h = isNaN(parsedHour) ? hourStart.getHours() : parsedHour;
  return {
    startISO: hourStart.toISOString(),
    endISO: hourEnd.toISOString(),
    label: `${h}:00–${h}:59`,
  };
}

/**
 * Checks if a reading record represents an offline placeholder rather than an active operational reading.
 * Offline entries (e.g. "Offline: off reserve", "Offline: Operator Shutdown") or records with no flow
 * metrics are exempt from the one-per-hour limit so operators can log offline events and then log
 * the resumed operational reading when the train comes back online within the same hour.
 */
export function isOfflineRORecord(row?: {
  incomplete_reason?: string | null;
  feed_flow?: number | null;
  permeate_flow?: number | null;
} | null): boolean {
  if (!row) return false;
  if (row.incomplete_reason?.trim().toLowerCase().startsWith('offline')) return true;
  if (row.feed_flow == null && row.permeate_flow == null) return true;
  return false;
}

/** Prefix marking on-demand pretreatment activity logs (e.g. standalone
 *  backwash or filter replacement) so they never block or collide with the
 *  one-operational-reading-per-clock-hour rule. */
export const PRETREAT_EVENT_PREFIX = 'Event:';

/** True for standalone on-demand pretreatment event rows written via quick-log
 *  actions (e.g. `"Event: Backwash"`, `"Event: Filter replacement"`). */
export function isPretreatEventRecord(row?: {
  incomplete_reason?: string | null;
} | null): boolean {
  if (!row?.incomplete_reason) return false;
  return row.incomplete_reason.trim().startsWith(PRETREAT_EVENT_PREFIX);
}

/** True when a `ro_pretreatment_readings` row represents a scheduled hourly
 *  operational reading (as opposed to an offline placeholder or standalone
 *  `Event:` quick-log entry). */
export function isHourlyPretreatRecord(row?: {
  incomplete_reason?: string | null;
  hpp_target_pressure_psi?: number | null;
  bag_filters_changed?: number | null;
} | null): boolean {
  if (!row) return false;
  if (isPretreatEventRecord(row)) return false;
  return row.hpp_target_pressure_psi != null || row.bag_filters_changed != null;
}

/** Whether a reading row from `ro_train_readings` or `ro_pretreatment_readings`
 * represents an offline placeholder — used by the "fix timings" handler so the
 * plan only moves real readings and skips offline marker rows. */
export function isOfflineReadingRow(row: any): boolean {
  if (!row || !row.source_table) return false;
  const t = row.source_table;
  if (t === 'ro_train_readings') {
    if (row.incomplete_reason && String(row.incomplete_reason).trim().toLowerCase().startsWith('offline')) return true;
    if (row.feed_flow == null && row.permeate_flow == null) return true;
  }
  if (t === 'ro_pretreatment_readings') {
    if (isPretreatEventRecord(row)) return false;
    if (row.incomplete_reason && String(row.incomplete_reason).trim().toLowerCase().startsWith('offline')) return true;
  }
  return false;
}
