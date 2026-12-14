/**
 * lib/trainStatusTimeline.ts
 *
 * Reconstructs an RO train's Running / Offline / Maintenance timeline from
 * ordered train_status_log rows, and merges the non-Running stretches into a
 * reading list as banner rows for TrainLogModal.tsx.
 *
 * Written as three small pure functions rather than one — each stage
 * (segment reconstruction, range filtering, list merge) is independently
 * unit-testable without a DB or a component, matching hourlyReadingGuard.ts
 * / gapDetection.ts's split in this same codebase.
 *
 * train_status_log only ever gets a new row on an actual transition (see the
 * guards in PretreatmentAndROLog.tsx and TrainsList.tsx), so between two
 * consecutive rows the train's status holds at the earlier row's value —
 * that's the whole reconstruction: each row opens a segment that the next
 * row closes.
 */

export type TrainRunStatus = 'Running' | 'Offline' | 'Maintenance';

/**
 * Decides what train_status_log.reason should become when usePretreatmentActions
 * updates an existing Offline row — either re-confirming it while still Offline,
 * or closing it out when the operator flips back to Running.
 *
 * If the operator supplies a real reason, that's an informed correction and
 * always wins, even over an existing auto-flag — they know why it was down.
 *
 * If they leave it blank, this preserves an existing "Auto-flagged: ..."
 * reason instead of overwriting it with null. Before this, the ordinary
 * "log a reading + flip back online" flow — the single most common way an
 * auto-flag gets resolved, far more common than the dedicated "Report
 * Running" attestation — silently erased the Auto-flagged marker the moment
 * the operator submitted, so by the time anyone could open a closed segment
 * and attest to it, the `reason?.startsWith('Auto-flagged')` check that
 * TrainStatusBannerRow.canReportRunning depends on had nothing left to match.
 */
export function preserveAutoFlagReason(
  existingReason: string | null | undefined,
  operatorReason: string | null,
): string | null {
  if (operatorReason) return operatorReason;
  if (existingReason?.startsWith('Auto-flagged')) return existingReason;
  return operatorReason; // null — unchanged behavior for non-auto-flag rows
}

/**
 * Auto-offline threshold — imported from lib/autoOfflineThreshold.ts, the
 * single source of truth this constant used to drift away from when it was
 * hand-copied here and in hooks/useTrainAutoOffline.ts / pages/ro-trains/
 * helpers.tsx (1h vs 2h, fixed 2026-09-12). Re-exported for compatibility
 * with existing importers.
 */
export { AUTO_OFFLINE_THRESHOLD_HOURS } from '@/lib/autoOfflineThreshold';
import { AUTO_OFFLINE_THRESHOLD_HOURS } from '@/lib/autoOfflineThreshold';


export interface TrainStatusRow {
  status: string;
  confirmed_at: string;
  reason: string | null;
  confirmed_by?: string | null;
}

export interface StatusSegment {
  status: TrainRunStatus;
  /** ISO timestamp this segment started. */
  startAt: string;
  /** ISO timestamp the next row supersedes this one, or null if it's the train's current status (no later row). */
  endAt: string | null;
  reason: string | null;
  confirmedBy?: string | null;
  /**
   * True when endAt was inferred from a later reading rather than a real
   * train_status_log row — see reconcileOngoingSegmentWithReadings below.
   * Absent (undefined) for every segment buildStatusTimeline produces
   * directly; only the reconcile step ever sets this.
   */
  inferredEnd?: boolean;
  /**
   * True when reading rows exist strictly inside [startAt, endAt) despite
   * this segment having a real, confirmed close event. Set by
   * flagConflictingClosedSegments — see that function's doc comment for why
   * this is an annotation rather than reconcileOngoingSegmentWithReadings-
   * style clipping.
   */
  hasConflictingReadings?: boolean;
}

/**
 * rows need not be pre-sorted — sorted here so callers can pass a raw
 * Supabase result straight through. Unrecognized status strings fall back
 * to 'Running' rather than being dropped, so a bad/legacy row can't hide a
 * later Offline/Maintenance segment that closes it.
 */
export function buildStatusTimeline(rows: TrainStatusRow[]): StatusSegment[] {
  const sorted = [...rows].sort(
    (a, b) => new Date(a.confirmed_at).getTime() - new Date(b.confirmed_at).getTime(),
  );
  return sorted.map((row, i) => ({
    status: (row.status === 'Offline' || row.status === 'Maintenance') ? row.status : 'Running',
    startAt: row.confirmed_at,
    endAt: sorted[i + 1]?.confirmed_at ?? null,
    reason: row.reason ?? null,
    ...(row.confirmed_by !== undefined ? { confirmedBy: row.confirmed_by } : {}),
  }));
}

/**
 * Non-Running segments overlapping [rangeStart, rangeEnd) — the set that
 * should render as banners for a given visible date range. An ongoing
 * segment (endAt === null) is treated as extending to "now" for the overlap
 * check, since the train really is still Offline/Maintenance right now.
 */
export function nonRunningSegmentsInRange(
  segments: StatusSegment[],
  rangeStart: string,
  rangeEnd: string,
): StatusSegment[] {
  const startMs = new Date(rangeStart).getTime();
  const endMs = new Date(rangeEnd).getTime();
  return segments.filter((s) => {
    if (s.status === 'Running') return false;
    const segStartMs = new Date(s.startAt).getTime();
    const segEndMs = s.endAt ? new Date(s.endAt).getTime() : Date.now();
    return segStartMs < endMs && segEndMs > startMs;
  });
}

/**
 * Segments at or under NEGLIGIBLE_SEGMENT_MS (including zero or — from clock
 * skew — negative duration) carry no downtime anyone can act on, but every
 * train_status_log row renders as a full-width banner. Two writers landing on
 * (or effectively on) the same confirmed_at produced the Train 7 · RO7
 *   "Offline Aug 19, 08:13 → Aug 19, 08:13 · 0m · back Online At"
 * banner (RO_TRAIN_ALERT_SYSTEM_RECONCILIATION.md §2 layer 1). The writer and
 * DB-level fixes stop new duplicates from landing; this is the display-side
 * cleanup for what's already in the table and for any future slip-through.
 *
 * A negligible closed segment is merged into an adjacent segment of the SAME
 * status when one directly abuts it (the usual duplicate case: the previous
 * Offline row is closed by the duplicate's timestamp), and dropped outright
 * otherwise — absorbing it into a differently-statused neighbor would
 * misstate which state covered the time. Ongoing (endAt === null) segments
 * are never touched: they have no measured duration to be negligible.
 */
export const NEGLIGIBLE_SEGMENT_MS = 60_000;

export function collapseNegligibleSegments(
  segments: StatusSegment[],
  maxDurationMs: number = NEGLIGIBLE_SEGMENT_MS,
): StatusSegment[] {
  const out: StatusSegment[] = [];
  for (const seg of segments) {
    if (seg.endAt === null) {
      out.push(seg);
      continue;
    }
    const durationMs = new Date(seg.endAt).getTime() - new Date(seg.startAt).getTime();
    if (durationMs > maxDurationMs) {
      out.push(seg);
      continue;
    }
    const prev = out[out.length - 1];
    if (
      prev
      && prev.endAt !== null
      && prev.status === seg.status
      && new Date(prev.endAt).getTime() === new Date(seg.startAt).getTime()
    ) {
      // Absorb into the abutting same-status neighbor; keep the neighbor's
      // reason unless it's blank and the dropped segment carried one.
      out[out.length - 1] = { ...prev, endAt: seg.endAt, reason: prev.reason ?? seg.reason };
      continue;
    }
    // No abutting same-status neighbor to merge into — drop the segment.
  }
  return out;
}

/**
 * One-click "fix timings" plan for the conflicting-readings warning
 * (RO_TRAIN_ALERT_SYSTEM_RECONCILIATION.md §3 item 3): the most common cause
 * of a reading sitting strictly inside a *confirmed* Offline window is a
 * mistimed entry — the reading happened right after the restart but was
 * stamped before it. The fix moves those stray readings out of the window,
 * leaving train_status_log (the authoritative record of what was confirmed)
 * untouched.
 *
 * The plan shifts the whole block of strays by ONE shared offset so the
 * earliest lands just past the segment's close — every stray ends up outside
 * the window while keeping its spacing to its siblings (they were logged in
 * sequence; only their stamps were wrong). Any target that would collide
 * with another (non-moved) reading is bumped in 1-minute steps, and targets
 * are kept strictly ordered.
 *
 * `otherReadingTimestamps` must be the timestamps of all readings NOT being
 * moved (both tables); the strays' own current slots don't block their new
 * ones. Pure and unit-testable — the caller applies the returned shifts,
 * then recalculates meter deltas (inter-reading durations change).
 */
export interface StrayReadingRef {
  id: string;
  source_table: 'ro_train_readings' | 'ro_pretreatment_readings';
  reading_datetime: string;
}

export interface StrayReadingShift {
  id: string;
  source_table: 'ro_train_readings' | 'ro_pretreatment_readings';
  from: string;
  to: string;
}

export function planStrayReadingShift(
  strays: StrayReadingRef[],
  segmentEndAt: string,
  otherReadingTimestamps: (string | null | undefined)[],
): StrayReadingShift[] {
  const STEP_MS = 60_000;
  const endMs = new Date(segmentEndAt).getTime();
  if (Number.isNaN(endMs)) return [];

  const movable = strays
    .map((s) => ({ ...s, ms: new Date(s.reading_datetime).getTime() }))
    .filter((s) => !Number.isNaN(s.ms))
    .sort((a, b) => a.ms - b.ms);
  if (!movable.length) return [];

  const occupied = new Set<number>(
    otherReadingTimestamps
      .filter((t): t is string => !!t)
      .map((t) => new Date(t).getTime())
      .filter((ms) => !Number.isNaN(ms)),
  );

  const baseMs = endMs + STEP_MS;
  const offset = baseMs - movable[0].ms;

  const shifts: StrayReadingShift[] = [];
  let prevAssigned = endMs;
  for (const s of movable) {
    let target = s.ms + offset;
    if (target <= prevAssigned) target = prevAssigned + STEP_MS;
    while (occupied.has(target)) target += STEP_MS;
    occupied.add(target);
    prevAssigned = target;
    shifts.push({
      id: s.id,
      source_table: s.source_table,
      from: s.reading_datetime,
      to: new Date(target).toISOString().replace('.000Z', 'Z'),
    });
  }
  return shifts;
}



/**
 * If the timeline's ongoing segment (endAt=null, i.e. no train_status_log
 * row has closed it yet) is non-Running, but a reading exists after it
 * started, that reading is real evidence the train wasn't actually offline
 * the whole time — a "still Offline" banner sitting next to hours of full
 * readings is actively misleading, not just incomplete.
 *
 * The most common cause: CSV-imported historical readings
 * (ImportROReadingsDialog / submitROReadings.ts) never touch
 * train_status_log at all — by design, that path only ever writes
 * ro_train_readings/ro_pretreatment_readings rows — so an auto-flagged or
 * manually-declared Offline period a backfill happens to cover never gets
 * a closing row. It can equally happen if the operator toggle simply never
 * got a "Back Online At" submission for some other reason.
 *
 * Only ever touches the *last* segment: buildStatusTimeline only ever
 * leaves the last row's segment open-ended (every earlier row is already
 * closed by the one after it), so there's at most one ongoing segment to
 * reconcile, and it's always the most recent one.
 *
 * Deliberately just clips the display end rather than fabricating a real
 * closing event — inferredEnd:true marks it so the caller can render it
 * distinctly (e.g. "~08:42 (last reading)") instead of implying a
 * train_status_log row actually exists.
 */
export function reconcileOngoingSegmentWithReadings(
  segments: StatusSegment[],
  latestReadingAt: string | null,
): StatusSegment[] {
  if (!segments.length || !latestReadingAt) return segments;
  const last = segments[segments.length - 1];
  if (last.endAt !== null || last.status === 'Running') return segments;
  if (new Date(latestReadingAt).getTime() <= new Date(last.startAt).getTime()) return segments;
  return [
    ...segments.slice(0, -1),
    { ...last, endAt: latestReadingAt, inferredEnd: true },
  ];
}

/**
 * Drops a still-open (endAt=null) non-Running segment that was written by the
 * auto-offline hook when a production reading existed within the auto-offline
 * threshold BEFORE the flag's start.
 *
 * reconcileOngoingSegmentWithReadings above can only help when a reading lands
 * AFTER the flag started. It cannot help against the failure mode seen on
 * Train 7 / RO7 on 2026-09-12: a device with a drifted clock wrote
 * "Auto-flagged: no reading for >24h" only 59 minutes after a real production
 * reading — so the flag's start (14:03) sits after the last reading (13:04),
 * reconcile's "reading after start" precondition never fires, and the bogus
 * banner sits at the top of the Operator Log forever (no close row ever gets
 * written while readings keep flowing, because the patched hook no longer
 * re-flags).
 *
 * Rule applied: an auto-flag is only legitimate if the train genuinely had no
 * production reading for the full AUTO_OFFLINE_THRESHOLD_HOURS leading up to
 * it. If the newest production reading before the flag start is more recent
 * than that threshold, the flag contradicts its own rule — drop it from the
 * display. (The DB row itself is cleaned up by migration
 * 20260912000001_train_last_readings_rpc.sql; this is the display-side
 * defense-in-depth so the UI is correct even before that migration runs.)
 *
 * Only ever drops the *last* segment when it is open — closed segments are
 * flagConflictingClosedSegments' territory and are left alone.
 */
export function dropBogusOpenAutoFlag(
  segments: StatusSegment[],
  readingTimestamps: (string | null | undefined)[],
  thresholdHours = AUTO_OFFLINE_THRESHOLD_HOURS,
): StatusSegment[] {
  if (!segments.length) return segments;
  const last = segments[segments.length - 1];
  if (last.endAt !== null || last.status === 'Running') return segments;
  if (!last.reason?.startsWith('Auto-flagged')) return segments;

  const startMs = new Date(last.startAt).getTime();
  const thresholdMs = thresholdHours * 3_600_000;
  const newestProductionBeforeStart = readingTimestamps
    .filter((t): t is string => !!t)
    .map((t) => new Date(t).getTime())
    .filter((ms) => !Number.isNaN(ms) && ms <= startMs)
    .sort((a, b) => b - a)[0];

  if (newestProductionBeforeStart === undefined) return segments;
  if (startMs - newestProductionBeforeStart < thresholdMs) {
    return segments.slice(0, -1); // flag violated its own 2h rule → bogus
  }
  return segments;
}

/**
 * Flags — but does not clip — a *closed* non-Running segment when reading
 * rows exist strictly inside its [startAt, endAt) window.
 *
 * reconcileOngoingSegmentWithReadings above only ever touches the timeline's
 * one still-open segment. It deliberately leaves every already-closed
 * segment alone, on the reasoning that a real train_status_log close event
 * is authoritative and shouldn't be second-guessed by a reading's
 * timestamp — the right call when the close event itself is correct.
 *
 * But a *closed* segment's boundaries can still be wrong: train_status_log
 * gets written from three independent places (the 2h auto-offline hook in
 * useTrainAutoOffline.ts, the operator's own Offline/Online toggle in
 * PretreatmentAndROLog.tsx, and a manager's manual override in
 * TrainsList.tsx — the last of which inserts unconditionally with no check
 * against the train's current status at all) that don't coordinate with
 * each other. A stray extra Offline row with no Running row between it and
 * the next real one, or a close event logged at the wrong timestamp, both
 * produce a segment that *looks* confirmed but isn't trustworthy. Silently
 * clipping it the way reconcileOngoingSegmentWithReadings does for an open
 * segment would hide that problem instead of surfacing it — so this only
 * annotates the segment for the caller to render a "this looks off, go
 * check the log" affordance. The banner's displayed range is untouched.
 */
export function flagConflictingClosedSegments(
  segments: StatusSegment[],
  readingTimestamps: (string | null | undefined)[],
): StatusSegment[] {
  const sortedMs = readingTimestamps
    .filter((t): t is string => !!t)
    .map((t) => new Date(t).getTime())
    .filter((ms) => !Number.isNaN(ms))
    .sort((a, b) => a - b);
  if (!sortedMs.length) return segments;

  return segments.map((s) => {
    if (s.status === 'Running' || s.endAt === null) return s; // only closed segments
    const startMs = new Date(s.startAt).getTime();
    const endMs = new Date(s.endAt).getTime();
    const hasConflict = sortedMs.some((ms) => ms > startMs && ms < endMs);
    return hasConflict ? { ...s, hasConflictingReadings: true } : s;
  });
}

export type DisplayItem<T> =
  | { kind: 'reading'; row: T }
  | { kind: 'banner'; segment: StatusSegment };

/**
 * Interleaves banner segments into a reading list, both ending up sorted
 * newest-first — matching how TrainLogModal already orders and paginates
 * `logs`/`preLogs`. A banner sorts by its end time (or "now" if still
 * ongoing) so it lands exactly where a reading taken at that moment would:
 * everything above it in the list is newer than the shutdown ended,
 * everything below is older than it started.
 *
 * `readings` is expected pre-sorted descending by `getTimestamp` (as
 * TrainLogModal's queries already return); this only needs to place the
 * (typically far fewer) banners into that existing order.
 */
export function mergeSegmentsForDisplay<T>(
  readings: T[],
  segments: StatusSegment[],
  getTimestamp: (row: T) => string | null | undefined,
): DisplayItem<T>[] {
  // Defensive, not just a convenience: a caller that forgets to run
  // nonRunningSegmentsInRange first would otherwise render a "Running"
  // banner, which makes no sense as a display concept — Running is the
  // absence of a banner, not a kind of one.
  const items: DisplayItem<T>[] = [
    ...segments.filter((s) => s.status !== 'Running').map((segment): DisplayItem<T> => ({ kind: 'banner', segment })),
    ...readings.map((row): DisplayItem<T> => ({ kind: 'reading', row })),
  ];
  return items.sort((a, b) => {
    const aAt = a.kind === 'banner' ? (a.segment.endAt ?? new Date().toISOString()) : getTimestamp(a.row);
    const bAt = b.kind === 'banner' ? (b.segment.endAt ?? new Date().toISOString()) : getTimestamp(b.row);
    const diff = new Date(bAt ?? 0).getTime() - new Date(aAt ?? 0).getTime();
    if (diff !== 0) return diff;

    // Tie-break when timestamps are identical:
    // When a reading has the same timestamp as a banner's endAt (e.g. 20:38),
    // the reading occurred when the train resumed operation — chronologically
    // occurring AFTER the offline period ended. In a descending list (newest first),
    // that restart reading must appear ABOVE the offline banner.
    if (a.kind === 'reading' && b.kind === 'banner') {
      return -1;
    }
    if (a.kind === 'banner' && b.kind === 'reading') {
      return 1;
    }
    return 0;
  });
}

/** "3h 32m" / "3h" / "45m" — for the banner's duration label. Ongoing segments measure against now. */
export function formatSegmentDuration(startAt: string, endAt: string | null): string {
  const startMs = new Date(startAt).getTime();
  const endMs = endAt ? new Date(endAt).getTime() : Date.now();
  const totalMin = Math.max(0, Math.round((endMs - startMs) / 60_000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}
