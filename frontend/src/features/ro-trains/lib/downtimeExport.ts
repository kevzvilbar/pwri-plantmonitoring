/**
 * downtimeExport.ts
 *
 * Pure transformation and CSV export helpers for RO Train & Pre-Treatment
 * downtime logs:
 *  - Confirmed Offline / Maintenance status windows (train_status_log)
 *  - Orange (1 hr) & Offline (2+ hrs) missing-hour flags (detectHourlyGaps + ro_train_data_gaps)
 *  - Uncovered Offline check-in readings (ro_train_readings / ro_pretreatment_readings)
 *
 * Supports both Per-Event summary windows and Hour-by-Hour breakdowns.
 */

import { plantTimestamp } from './plantTimestamp';
import { downloadCSVMatrix } from '@/shared/csv';
import { reasonCategoryLabel } from '@/shared/reasonCodes';
import { isOfflineReadingRow } from './downtimeRowMerger';
import { detectHourlyGaps, type FlaggedGap } from './hourlyGapDetection';
import {
  buildStatusTimeline,
  collapseNegligibleSegments,
  dropBogusOpenAutoFlag,
  flagConflictingClosedSegments,
  nonRunningSegmentsInRange,
  reconcileOngoingSegmentWithReadings,
  type StatusSegment,
  type TrainStatusRow,
} from './trainStatusTimeline';

export type DowntimeExportGranularity = 'event' | 'hourly';

export type DowntimeEventType =
  | 'Offline'
  | 'Maintenance'
  | 'Orange Flag (Missing Hr)'
  | 'Offline Flag (Unlogged)'
  | 'Offline Check-in';

export type DowntimeRecordStatus =
  | 'Logged'
  | 'Unlogged'
  | 'Auto-flagged'
  | 'Ongoing'
  | 'Inferred End';

export interface DowntimeExportRecord {
  plantName: string;
  trainLabel: string;
  startAt: string;
  endAt: string | null;
  durationHours: number;
  eventType: DowntimeEventType;
  reasonCategory: string;
  reasonDetail: string;
  status: DowntimeRecordStatus;
  loggedBy: string;
}

export interface GapReasonExportInput {
  gap_start_at: string;
  reason_category: string;
  reason_detail: string | null;
  logged_by?: string | null;
  source_table?: string | null;
}

export interface OfflineReadingExportInput {
  id?: string;
  reading_datetime?: string | null;
  recorded_by?: string | null;
  incomplete_reason?: string | null;
  _operatorName?: string | null;
  [key: string]: unknown;
}

export interface BuildTrainDowntimeRecordsParams {
  plantName: string;
  trainLabel: string;
  statusLogRows: TrainStatusRow[];
  readingTimestamps: (string | null | undefined)[];
  offlineCandidateRows?: OfflineReadingExportInput[];
  gapReasonRows: GapReasonExportInput[];
  rangeStart: Date;
  rangeEnd: Date;
  operatorNames?: Record<string, string>;
  sourceTable?: 'ro_train_readings' | 'ro_pretreatment_readings';
  now?: Date;
}

const OFFLINE_COVERAGE_BUFFER_MS = 15 * 60_000;
const OFFLINE_GROUP_GAP_MS = 90 * 60_000;

function cleanOfflineReason(rawReason: string | null | undefined): string {
  const raw = (rawReason ?? '').trim();
  const cleaned = raw.replace(/^offline[:\s-]*/i, '').trim();
  return cleaned || raw || 'Shutdown / No flow';
}

function resolveOperatorName(
  userId: string | null | undefined,
  operatorNames?: Record<string, string>,
  fallbackName?: string | null,
): string {
  if (fallbackName && fallbackName.trim() && fallbackName !== 'Unknown') {
    return fallbackName.trim();
  }
  if (!userId) return '';
  return operatorNames?.[userId] ?? '';
}

function groupUncoveredOfflineReadings(
  offlineRows: OfflineReadingExportInput[],
  segments: StatusSegment[],
  plantName: string,
  trainLabel: string,
  operatorNames: Record<string, string> | undefined,
  nowMs: number,
): DowntimeExportRecord[] {
  const uncovered = offlineRows
    .filter((row) => {
      if (!row.reading_datetime) return false;
      const ms = new Date(row.reading_datetime).getTime();
      if (Number.isNaN(ms)) return false;
      const covered = segments.some((seg) => {
        if (seg.status === 'Running') return false;
        const segStartMs = new Date(seg.startAt).getTime() - OFFLINE_COVERAGE_BUFFER_MS;
        const segEndMs =
          (seg.endAt ? new Date(seg.endAt).getTime() : nowMs) + OFFLINE_COVERAGE_BUFFER_MS;
        return ms >= segStartMs && ms <= segEndMs;
      });
      return !covered;
    })
    .sort((a, b) => {
      const aMs = new Date(a.reading_datetime ?? 0).getTime();
      const bMs = new Date(b.reading_datetime ?? 0).getTime();
      return aMs - bMs;
    });

  if (uncovered.length === 0) return [];

  const groups: OfflineReadingExportInput[][] = [];
  for (const row of uncovered) {
    const rowMs = new Date(row.reading_datetime ?? 0).getTime();
    const lastGroup = groups[groups.length - 1];
    if (!lastGroup) {
      groups.push([row]);
      continue;
    }
    const lastRowMs = new Date(lastGroup[lastGroup.length - 1].reading_datetime ?? 0).getTime();
    if (rowMs - lastRowMs <= OFFLINE_GROUP_GAP_MS) {
      lastGroup.push(row);
    } else {
      groups.push([row]);
    }
  }

  return groups.map((group) => {
    const startIso = new Date(group[0].reading_datetime ?? 0).toISOString();
    const endIso = new Date(group[group.length - 1].reading_datetime ?? 0).toISOString();
    const startMs = new Date(startIso).getTime();
    const endMs = new Date(endIso).getTime();
    const durationHours = +(Math.max(0, endMs - startMs) / 3_600_000).toFixed(2);

    const distinctReasons: string[] = [];
    const distinctOperators: string[] = [];

    for (const r of group) {
      const reason = cleanOfflineReason(r.incomplete_reason);
      if (reason && !distinctReasons.includes(reason)) {
        distinctReasons.push(reason);
      }
      const opName = resolveOperatorName(r.recorded_by, operatorNames, r._operatorName);
      if (opName && !distinctOperators.includes(opName)) {
        distinctOperators.push(opName);
      }
    }

    const reasonDetail = distinctReasons.join(' → ');
    const hasExplicitReason = group.some((r) => !!(r.incomplete_reason ?? '').trim());

    return {
      plantName,
      trainLabel,
      startAt: startIso,
      endAt: endIso,
      durationHours,
      eventType: 'Offline Check-in',
      reasonCategory: hasExplicitReason ? 'Offline Check-in' : 'Shutdown / No flow',
      reasonDetail,
      status: hasExplicitReason ? 'Logged' : 'Unlogged',
      loggedBy: distinctOperators.join(', '),
    };
  });
}

/**
 * Reconstructs the complete downtime and missing-hour log for a single train
 * over `[rangeStart, rangeEnd)`, matching the UI pipeline in `useTrainLogActions`.
 */
export function buildTrainDowntimeRecords(
  params: BuildTrainDowntimeRecordsParams,
): DowntimeExportRecord[] {
  const {
    plantName,
    trainLabel,
    statusLogRows,
    readingTimestamps,
    offlineCandidateRows,
    gapReasonRows,
    rangeStart,
    rangeEnd,
    operatorNames,
    sourceTable,
    now = new Date(),
  } = params;

  const nowMs = now.getTime();
  const timeline = buildStatusTimeline(statusLogRows);
  const inRange = nonRunningSegmentsInRange(
    timeline,
    rangeStart.toISOString(),
    rangeEnd.toISOString(),
  );
  const collapsed = collapseNegligibleSegments(inRange);

  const productionTimestamps: (string | null | undefined)[] = offlineCandidateRows
    ? offlineCandidateRows
        .filter((r) => !isOfflineReadingRow(r))
        .map((r) => r.reading_datetime)
    : readingTimestamps;

  const latestReadingAt = productionTimestamps.reduce<string | null>((latest, at) => {
    if (!at) return latest;
    if (!latest) return at;
    return new Date(at).getTime() > new Date(latest).getTime() ? at : latest;
  }, null);

  const reconciled = reconcileOngoingSegmentWithReadings(collapsed, latestReadingAt);
  const withoutBogusFlag = dropBogusOpenAutoFlag(reconciled, productionTimestamps);
  const finalSegments = flagConflictingClosedSegments(withoutBogusFlag, productionTimestamps);

  const statusRecords: DowntimeExportRecord[] = finalSegments.map((seg) => {
    const startMs = new Date(seg.startAt).getTime();
    const endMs = seg.endAt ? new Date(seg.endAt).getTime() : nowMs;
    const durationHours = +(Math.max(0, endMs - startMs) / 3_600_000).toFixed(2);
    const eventType: DowntimeEventType =
      seg.status === 'Maintenance' ? 'Maintenance' : 'Offline';
    const isAutoFlag = !!seg.reason?.startsWith('Auto-flagged');
    const trimmedReason = seg.reason?.trim() ?? '';

    const status: DowntimeRecordStatus =
      seg.endAt === null
        ? 'Ongoing'
        : seg.inferredEnd
          ? 'Inferred End'
          : isAutoFlag
            ? 'Auto-flagged'
            : trimmedReason
              ? 'Logged'
              : 'Unlogged';

    const reasonCategory = isAutoFlag
      ? 'Auto-flagged'
      : seg.status === 'Maintenance'
        ? 'Maintenance'
        : 'Offline';

    return {
      plantName,
      trainLabel,
      startAt: seg.startAt,
      endAt: seg.endAt,
      durationHours,
      eventType,
      reasonCategory,
      reasonDetail: trimmedReason,
      status,
      loggedBy: resolveOperatorName(seg.confirmedBy, operatorNames),
    };
  });

  // Index gap reasons by both exact string and epoch milliseconds to handle
  // Postgres '+00:00' vs JS '.000Z' timestamp formatting differences.
  const exactReasonMap = new Map<string, GapReasonExportInput>();
  const epochReasonMap = new Map<number, GapReasonExportInput>();
  for (const row of gapReasonRows) {
    if (sourceTable && row.source_table && row.source_table !== sourceTable) continue;
    exactReasonMap.set(row.gap_start_at, row);
    const ms = new Date(row.gap_start_at).getTime();
    if (!Number.isNaN(ms)) {
      epochReasonMap.set(ms, row);
    }
  }

  const allReadingTimestamps = offlineCandidateRows
    ? offlineCandidateRows.map((r) => r.reading_datetime)
    : readingTimestamps;

  const detectedGaps: FlaggedGap[] = detectHourlyGaps({
    readingTimestamps: allReadingTimestamps,
    statusTimeline: timeline,
    rangeStart,
    rangeEnd,
    now,
  });

  const gapRecords: DowntimeExportRecord[] = detectedGaps.map((gap) => {
    const startMs = new Date(gap.gapStartAt).getTime();
    const existing =
      exactReasonMap.get(gap.gapStartAt) ??
      (!Number.isNaN(startMs) ? epochReasonMap.get(startMs) : undefined);

    const isOrange = gap.tier === 'orange' || gap.missedHours === 1;
    const eventType: DowntimeEventType = isOrange
      ? 'Orange Flag (Missing Hr)'
      : 'Offline Flag (Unlogged)';

    return {
      plantName,
      trainLabel,
      startAt: gap.gapStartAt,
      endAt: gap.gapEndAt,
      durationHours: gap.missedHours,
      eventType,
      reasonCategory: existing ? reasonCategoryLabel(existing.reason_category) : 'Unlogged',
      reasonDetail: existing?.reason_detail?.trim() ?? '',
      status: existing ? 'Logged' : 'Unlogged',
      loggedBy: resolveOperatorName(existing?.logged_by, operatorNames),
    };
  });

  const offlineRows = (offlineCandidateRows ?? []).filter((r) => isOfflineReadingRow(r));
  const checkInRecords = groupUncoveredOfflineReadings(
    offlineRows,
    finalSegments,
    plantName,
    trainLabel,
    operatorNames,
    nowMs,
  );

  return [...statusRecords, ...gapRecords, ...checkInRecords].sort(
    (a, b) => new Date(b.startAt).getTime() - new Date(a.startAt).getTime(),
  );
}

/**
 * Expands event-level downtime records into local wall-clock 1-hour slots.
 * Optionally clamps open/long events to `[rangeStart, min(rangeEnd, now))`.
 */
export function expandRecordsToHourly(
  records: DowntimeExportRecord[],
  opts?: { rangeStart?: Date; rangeEnd?: Date; now?: Date },
): DowntimeExportRecord[] {
  const nowMs = (opts?.now ?? new Date()).getTime();
  const minBoundMs = opts?.rangeStart ? opts.rangeStart.getTime() : -Infinity;
  const maxBoundMs = opts?.rangeEnd ? Math.min(opts.rangeEnd.getTime(), nowMs) : nowMs;

  const expanded: DowntimeExportRecord[] = [];

  for (const rec of records) {
    const rawStartMs = new Date(rec.startAt).getTime();
    const rawEndMs = rec.endAt ? new Date(rec.endAt).getTime() : nowMs;
    if (Number.isNaN(rawStartMs) || Number.isNaN(rawEndMs)) continue;

    const effStartMs = Math.max(rawStartMs, minBoundMs);
    const effEndMs = Math.min(rawEndMs, maxBoundMs);

    // Point-in-time check-in inside range: emit its 1-hour slot as-is
    if (rawEndMs === rawStartMs) {
      if (rawStartMs >= minBoundMs && rawStartMs < maxBoundMs) {
        const d = new Date(rawStartMs);
        const bucketStart = new Date(
          d.getFullYear(),
          d.getMonth(),
          d.getDate(),
          d.getHours(),
          0,
          0,
          0,
        );
        const bucketEnd = new Date(bucketStart.getTime() + 3_600_000);
        expanded.push({
          ...rec,
          startAt: bucketStart.toISOString(),
          endAt: bucketEnd.toISOString(),
        });
      }
      continue;
    }

    if (effEndMs <= effStartMs) continue;

    const first = new Date(effStartMs);
    let cursor = new Date(
      first.getFullYear(),
      first.getMonth(),
      first.getDate(),
      first.getHours(),
      0,
      0,
      0,
    );

    while (cursor.getTime() < effEndMs) {
      const bucketStartMs = cursor.getTime();
      const bucketEndMs = bucketStartMs + 3_600_000;
      const overlapStart = Math.max(effStartMs, bucketStartMs);
      const overlapEnd = Math.min(effEndMs, bucketEndMs);
      const overlapHours = +(Math.max(0, overlapEnd - overlapStart) / 3_600_000).toFixed(2);

      if (overlapHours > 0) {
        expanded.push({
          ...rec,
          startAt: new Date(bucketStartMs).toISOString(),
          endAt: new Date(bucketEndMs).toISOString(),
          durationHours: overlapHours,
        });
      }

      cursor = new Date(bucketEndMs);
    }
  }

  return expanded.sort(
    (a, b) => new Date(b.startAt).getTime() - new Date(a.startAt).getTime(),
  );
}

/**
 * Formats downtime records into CSV headers and string/number matrix rows
 * for either event-level or hour-by-hour download.
 */
export function downtimeRecordsToCsvMatrix(
  records: DowntimeExportRecord[],
  granularity: DowntimeExportGranularity,
): {
  headers: string[];
  rows: (string | number)[][];
} {
  if (granularity === 'hourly') {
    const headers = [
      'Plant',
      'Train',
      'Date',
      'Hour Slot',
      'Overlap (hrs)',
      'Event Type',
      'Reason Category',
      'Reason / Details',
      'Status',
      'Logged By',
    ];
    const rows = records.map((rec) => {
      const startDate = new Date(rec.startAt);
      const hour = plantTimestamp(startDate).slice(11, 13);
      const hourSlot = hour + ':00–' + hour + ':59';
      return [
        rec.plantName,
        rec.trainLabel,
        plantTimestamp(startDate).slice(0, 10),
        hourSlot,
        rec.durationHours,
        rec.eventType,
        rec.reasonCategory,
        rec.reasonDetail,
        rec.status,
        rec.loggedBy,
      ];
    });
    return { headers, rows };
  }

  const headers = [
    'Plant',
    'Train',
    'Date',
    'Start Time',
    'End Time',
    'Duration (hrs)',
    'Event Type',
    'Reason Category',
    'Reason / Details',
    'Status',
    'Logged By',
  ];
  const rows = records.map((rec) => {
    const startDate = new Date(rec.startAt);
    const endFormatted = rec.endAt
      ? plantTimestamp(new Date(rec.endAt))
      : 'Ongoing';
    return [
      rec.plantName,
      rec.trainLabel,
      plantTimestamp(startDate).slice(0, 10),
      plantTimestamp(startDate),
      endFormatted,
      rec.durationHours,
      rec.eventType,
      rec.reasonCategory,
      rec.reasonDetail,
      rec.status,
      rec.loggedBy,
    ];
  });
  return { headers, rows };
}

/**
 * Generates and triggers download of a CWE-1236 protected downtime CSV file.
 */
export function downloadDowntimeCSV(
  filename: string,
  records: DowntimeExportRecord[],
  granularity: DowntimeExportGranularity,
): void {
  const { headers, rows } = downtimeRecordsToCsvMatrix(records, granularity);
  downloadCSVMatrix(filename, headers, rows);
}
