/**
 * frontend/src/pages/ro-trains/hooks/useTrainLogActions.ts
 *
 * Encapsulates all action handlers, computed values, and helper utilities
 * previously defined inside TrainLogModal.tsx. The parent component owns
 * raw state/queries and passes them in; this hook returns everything the
 * rendered sub-components need.
 */
import { useMemo, useEffect, useState, type Ref } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { downloadCSVMatrix } from '@/shared/csv';
import { friendlyError } from '@/lib/supabaseErrors';
import { supabase } from '@/integrations/supabase/client';
import { canEditEntry, recalculateTrainDeltas, logReadingEdit } from '../helpers';
import {
  buildStatusTimeline,
  nonRunningSegmentsInRange,
  mergeSegmentsForDisplay,
  formatSegmentDuration,
  reconcileOngoingSegmentWithReadings,
  dropBogusOpenAutoFlag,
  flagConflictingClosedSegments,
  collapseNegligibleSegments,
  type StatusSegment,
  type TrainStatusRow,
} from '@/lib/trainStatusTimeline';
import {
  buildTrainDowntimeRecords,
  expandRecordsToHourly,
  downloadDowntimeCSV,
  type DowntimeExportGranularity,
  type GapReasonExportInput,
  type OfflineReadingExportInput,
} from '../lib/downtimeExport';
import {
  detectHourlyGaps,
  mergeGapsForDisplay,
  type FlaggedGap,
  type GapReason,
} from '@/lib/hourlyGapDetection';
import {
  groupLogItemsWithOfflineSpans,
  formatSpanDuration,
  isOfflineReadingRow,
  type OfflineSpan,
} from '@/lib/downtimeRowMerger';
import { reasonCategoryLabel } from '@/lib/reasonCodes';
import { format } from 'date-fns';

const PAGE_SIZE = 20;

export interface TrainLogActionsOptions {
  trainId: string;
  plantId: string;
  plantName: string;
  qc: ReturnType<typeof useQueryClient>;
  isManager: boolean;
  activeOperator: { id?: string; first_name?: string | null; last_name?: string | null; username?: string | null } | null;
  hasFullAccess: boolean;
  trainLabel: string;
  logs: any[];
  preLogs: any[];
  statusLogRows: any[];
  gapReasonRows: any[];
  dateFrom: string | null;
  dateTo: string | null;
  untilNextDay: string | null;
  gapDialogTarget: { gap: FlaggedGap; sourceTable: 'ro_train_readings' | 'ro_pretreatment_readings' } | null;
  setGapDialogTarget: (v: any) => void;
  gapDialogBusy: boolean;
  setGapDialogBusy: (v: boolean) => void;
  togglingId: string | null;
  setTogglingId: (v: string | null) => void;
  replaceReadingId: string | null;
  setReplaceReadingId: (v: string | null) => void;
  editingRoRow: any;
  setEditingRoRow: (v: any) => void;
  editingPretreatRow: any;
  setEditingPretreatRow: (v: any) => void;
  pendingDelete: { type: 'ro' | 'pretreat'; row: any } | null;
  setPendingDelete: (v: any) => void;
  deletingId: string | null;
  setDeletingId: (v: string | null) => void;
  page: number;
  setPage: (v: number | ((prev: number) => number)) => void;
  expandedSpanIds: Set<string>;
  setExpandedSpanIds: (updater: (prev: Set<string>) => Set<string>) => void;
  toggleSpanExpand: (id: string) => void;
  highlightId?: string;
  highlightGapStartAt: string | null;
  highlightRowRef: React.RefObject<HTMLTableRowElement>;
  highlightJumped: boolean;
  setHighlightJumped: (v: boolean) => void;
  logTab: 'ro' | 'pretreat';
  queryKey: any[];
  preQueryKey: any[];
}

export interface TrainLogActionsReturn {
  actorLabel: () => string | null;
  submitGapReason: (category: string, detail: string) => Promise<void>;
  toggleMeterReplacement: (r: any) => Promise<void>;
  doDeleteReading: () => Promise<void>;
  exportCSV: () => void;
  exportDowntimeCSV: (granularity: DowntimeExportGranularity) => Promise<void>;
  exportingDowntime: boolean;
  logsWithMeterFlow: any[];
  roItemsWithBanners: any[];
  preItemsWithBanners: any[];
  roItemsWithGaps: any[];
  preItemsWithGaps: any[];
  roItems: any[];
  preItems: any[];
  pageRoItems: any[];
  pagePreItems: any[];
  activeTotal: number;
  totalPages: number;
  fmtVal: (v: any, unit?: string) => React.ReactNode;
}

export function useTrainLogActions(options: TrainLogActionsOptions): TrainLogActionsReturn {
  const {
    trainId, plantId, plantName, qc, isManager, activeOperator, hasFullAccess, trainLabel,
    logs, preLogs, statusLogRows, gapReasonRows,
    dateFrom, dateTo, untilNextDay,
    gapDialogTarget, setGapDialogTarget, gapDialogBusy, setGapDialogBusy,
    togglingId, setTogglingId, replaceReadingId, setReplaceReadingId,
    editingRoRow, setEditingRoRow, editingPretreatRow, setEditingPretreatRow,
    pendingDelete, setPendingDelete, deletingId, setDeletingId,
    page, setPage, expandedSpanIds, setExpandedSpanIds, toggleSpanExpand,
    highlightId, highlightGapStartAt, highlightRowRef, highlightJumped, setHighlightJumped,
    logTab, queryKey, preQueryKey,
  } = options;

  const actorLabel = () =>
    `${activeOperator?.first_name ?? ''} ${activeOperator?.last_name ?? ''}`.trim()
    || activeOperator?.username || null;

  const exportCSV = () => {
    if (!logs.length) { toast.error('No logs to export'); return; }
    const headers = ['Date/Time','Operator','Repl.','Perm Flow','Feed Flow','Rej Flow','Feed Press','Rej Press','Suction',
      'Feed TDS','Perm TDS','Rej TDS','Temp','Turbidity (NTU)','Feed pH','Perm pH','Cl Residual (mg/L)',
      'Recovery','Feed Meter','Perm Meter','Δ Perm m³','Rej Meter','Δ Rej m³','Remarks'];
    const rows2 = logs.map((r: any) => [
      r.reading_datetime ? format(new Date(r.reading_datetime), 'yyyy-MM-dd HH:mm') : '',
      r._operatorName ?? 'Unknown', r.is_meter_replacement ? 'YES' : '',
      r.permeate_flow ?? '', r.feed_flow ?? '', r.reject_flow ?? '',
      r.feed_pressure_psi ?? '', r.reject_pressure_psi ?? '', r.suction_pressure_psi ?? '',
      r.feed_tds ?? '', r.permeate_tds ?? '', r.reject_tds ?? '',
      r.temperature_c ?? '', r.turbidity_ntu ?? '', r.feed_ph ?? '', r.permeate_ph ?? '',
      r.chlorine_residual_mg_l ?? '', r.recovery_pct ?? '',
      r.feed_meter ?? '', r.permeate_meter ?? '', r._computed_delta ?? r.permeate_meter_delta ?? '',
      r.reject_meter ?? (r._inferred_rej_delta != null ? 'Inferred' : ''),
      r._computed_rej_delta ?? r.reject_meter_delta ?? (r._inferred_rej_delta != null ? `~${r._inferred_rej_delta}` : ''),
      r.remarks ?? '',
    ]);
    downloadCSVMatrix(`${trainLabel.replace(/\s+/g, '_')}_log.csv`, headers, rows2);
    toast.success('Log exported');
  };

  const [exportingDowntime, setExportingDowntime] = useState(false);

  const exportDowntimeCSV = async (granularity: DowntimeExportGranularity) => {
    setExportingDowntime(true);
    try {
      const rangeStart = dateFrom
        ? new Date(`${dateFrom}T00:00:00`)
        : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const rangeEnd = untilNextDay
        ? new Date(`${untilNextDay}T00:00:00`)
        : new Date();

      const sourceTable = logTab === 'pretreat' ? 'ro_pretreatment_readings' : 'ro_train_readings';
      const activeRows = (logTab === 'pretreat' ? preLogs : logs) as OfflineReadingExportInput[];
      const typedStatusRows = statusLogRows as TrainStatusRow[];
      const typedGapRows = gapReasonRows as GapReasonExportInput[];

      const operatorNames: Record<string, string> = {};
      for (const r of activeRows) {
        if (typeof r.recorded_by === 'string' && r.recorded_by && typeof r._operatorName === 'string' && r._operatorName && r._operatorName !== 'Unknown') {
          operatorNames[r.recorded_by] = r._operatorName;
        }
      }

      const missingUids = new Set<string>();
      for (const s of typedStatusRows) {
        if (s.confirmed_by && !operatorNames[s.confirmed_by]) missingUids.add(s.confirmed_by);
      }
      for (const g of typedGapRows) {
        if (g.logged_by && !operatorNames[g.logged_by]) missingUids.add(g.logged_by);
      }

      if (missingUids.size > 0) {
        try {
          const { data: profiles } = await supabase
            .from('user_profiles')
            .select('id, first_name, last_name, username')
            .in('id', Array.from(missingUids));
          for (const p of profiles ?? []) {
            const name = `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() || p.username?.trim() || '';
            if (name) operatorNames[p.id] = name;
          }
        } catch {
          // Non-fatal: proceed without profile lookup if offline
        }
      }

      const eventRecords = buildTrainDowntimeRecords({
        plantName,
        trainLabel,
        statusLogRows: typedStatusRows,
        readingTimestamps: activeRows.map((r) => r.reading_datetime),
        offlineCandidateRows: activeRows,
        gapReasonRows: typedGapRows,
        rangeStart,
        rangeEnd,
        operatorNames,
        sourceTable,
      });

      const finalRecords =
        granularity === 'hourly'
          ? expandRecordsToHourly(eventRecords, { rangeStart, rangeEnd })
          : eventRecords;

      if (!finalRecords.length) {
        toast.info('No downtime events or missing hours in this date range');
        return;
      }

      const safeTrain = trainLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
      const filename = `${safeTrain}_downtime_${granularity}_${dateFrom ?? 'all'}_to_${dateTo ?? 'now'}.csv`;
      downloadDowntimeCSV(filename, finalRecords, granularity);
      toast.success(`Exported ${finalRecords.length} downtime row${finalRecords.length === 1 ? '' : 's'}`);
    } catch (err) {
      toast.error(friendlyError(err) ?? 'Failed to export downtime logs');
    } finally {
      setExportingDowntime(false);
    }
  };

  const submitGapReason = async (category: string, detail: string) => {
    if (!gapDialogTarget) return;
    setGapDialogBusy(true);
    try {
      const row = {
        train_id: trainId,
        plant_id: plantId,
        source_table: gapDialogTarget.sourceTable,
        gap_start_at: gapDialogTarget.gap.gapStartAt,
        gap_end_at: gapDialogTarget.gap.gapEndAt,
        missed_hours: gapDialogTarget.gap.missedHours,
        reason_category: category,
        reason_detail: detail || null,
        logged_by: activeOperator?.id ?? null,
        logged_at: new Date().toISOString(),
      };
      // Preferred: upsert on the unique gap key (migration
      // 20260912000003_ro_train_data_gaps_unique.sql). If the constraint
      // isn't applied yet in this environment, Postgres rejects the ON
      // CONFLICT clause with 42P10 — fall back to a plain insert so logging
      // still works (a duplicate row is possible if the badge is logged
      // twice pre-migration, and the migration's dedupe cleans that up).
      let error: { message: string; code?: string } | null = null;
      try {
        ({ error } = await supabase.from('ro_train_data_gaps').upsert(row, {
          onConflict: 'train_id,source_table,gap_start_at',
        }));
      } catch (upsertThrew: any) {
        error = upsertThrew;
      }
      if (error && (error as any).code === '42P10') {
        ({ error } = await supabase.from('ro_train_data_gaps').insert(row));
      }
      if (error) { toast.error(friendlyError(error)); return; }
      qc.invalidateQueries({ queryKey: ['ro-train-data-gaps', trainId] });
      toast.success('Reason logged');
      setGapDialogTarget(null);
    } finally {
      setGapDialogBusy(false);
    }
  };

  const toggleMeterReplacement = async (r: any) => {
    if (!isManager) return;
    const next = !r.is_meter_replacement;
    if (next) {
      setReplaceReadingId(r.id);
      return;
    }
    setTogglingId(r.id);
    const { error } = await (supabase.from('ro_train_readings' as any) as any)
      .update({
        is_meter_replacement: false,
        is_feed_meter_replacement: false,
        is_permeate_meter_replacement: false,
        is_reject_meter_replacement: false,
      }).eq('id', r.id);
    setTogglingId(null);
    if (error) { toast.error('is_meter_replacement column missing — run migration'); return; }
    await recalculateTrainDeltas(trainId);
    toast.success('Replacement flag removed');
    qc.invalidateQueries({ queryKey });
    qc.invalidateQueries({ queryKey: ['ro-overview'] });
  };

  const doDeleteReading = async () => {
    if (!pendingDelete) return;
    const { type, row } = pendingDelete;
    if (!canEditEntry(row, hasFullAccess, activeOperator?.id, true)) {
      toast.error('You can only delete your own entries.');
      setPendingDelete(null);
      return;
    }
    setDeletingId(row.id);
    const table = type === 'ro' ? 'ro_train_readings' : 'ro_pretreatment_readings';
    try {
      const { data, error } = await (supabase.from(table as any) as any)
        .delete().eq('id', row.id).select('id');
      if (error) { toast.error(friendlyError(error)); return; }
      if (!data || data.length === 0) {
        console.error('[doDeleteReading] delete matched 0 rows', { table, id: row.id });
        toast.error("Delete didn't go through — you may not have permission to remove this entry. No changes were made.");
        return;
      }
      if (type === 'ro') await recalculateTrainDeltas(trainId);
      await logReadingEdit({
        table_name: table,
        record_id: row.id,
        plant_id: row.plant_id ?? plantId ?? null,
        action: 'delete',
        actor_user_id: activeOperator?.id ?? null,
        actor_label: actorLabel(),
      });
      toast.success('Reading deleted');
    } catch (err) {
      console.error('[doDeleteReading] unexpected error', err);
      toast.error('Something went wrong deleting this reading. Please try again.');
    } finally {
      setDeletingId(null);
      setPendingDelete(null);
      qc.invalidateQueries({ queryKey: type === 'ro' ? queryKey : preQueryKey });
      qc.invalidateQueries({ queryKey: ['ro-overview'] });
    }
  };

  const logsWithMeterFlow = useMemo(() => {
    return logs.map((r: any, i: number) => {
      const delta = r._computed_delta ?? r.permeate_meter_delta;
      if (delta == null || r.is_meter_replacement) return { ...r, _perm_flow_meter: null };
      const nextR = logs[i + 1];
      if (!nextR?.reading_datetime || !r.reading_datetime) return { ...r, _perm_flow_meter: null };
      const durHr = (new Date(r.reading_datetime).getTime() - new Date(nextR.reading_datetime).getTime()) / 3_600_000;
      if (durHr <= 0) return { ...r, _perm_flow_meter: null };
      return { ...r, _perm_flow_meter: +(delta / durHr).toFixed(2) };
    });
  }, [logs]);

  const statusTimeline = useMemo(() => buildStatusTimeline(statusLogRows), [statusLogRows]);

  const bannerSegments = useMemo(() => {
    if (!dateFrom || !untilNextDay) return [];
    const inRange = nonRunningSegmentsInRange(statusTimeline, `${dateFrom}T00:00:00`, `${untilNextDay}T00:00:00`);
    // Drop/merge zero- and near-zero-duration segments (duplicate writes from
    // the uncoordinated status writers) BEFORE anything else reads them —
    // the "Offline X → X · 0m" banner has no information to show.
    const collapsed = collapseNegligibleSegments(inRange);
    const allReadings = [...logs, ...preLogs];
    const productionReadingTimestamps = allReadings
      .filter((r: any) => !isOfflineReadingRow(r))
      .map((r: any) => r.reading_datetime);
    const latestReadingAt = productionReadingTimestamps.reduce<string | null>((latest, at) => {
      if (!at) return latest;
      if (!latest) return at;
      return new Date(at).getTime() > new Date(latest).getTime() ? at : latest;
    }, null);
    const reconciled = reconcileOngoingSegmentWithReadings(collapsed, latestReadingAt);
    const withoutBogusFlag = dropBogusOpenAutoFlag(reconciled, productionReadingTimestamps);
    return flagConflictingClosedSegments(withoutBogusFlag, productionReadingTimestamps);
  }, [statusTimeline, dateFrom, untilNextDay, logs, preLogs]);

  const gapReasonsBySourceTable = useMemo(() => {
    const byTable: Record<string, Map<string, GapReason>> = {
      ro_train_readings: new Map(), ro_pretreatment_readings: new Map(),
    };
    for (const row of gapReasonRows) {
      byTable[row.source_table]?.set(row.gap_start_at, {
        reasonCategory: row.reason_category, reasonDetail: row.reason_detail,
      });
    }
    return byTable;
  }, [gapReasonRows]);

  const roGaps = useMemo(() => {
    if (!dateFrom || !untilNextDay) return [];
    return detectHourlyGaps({
      readingTimestamps: logs.map((r: any) => r.reading_datetime),
      statusTimeline,
      rangeStart: new Date(`${dateFrom}T00:00:00`),
      rangeEnd: new Date(`${untilNextDay}T00:00:00`),
    });
  }, [logs, statusTimeline, dateFrom, untilNextDay]);

  const preGaps = useMemo(() => {
    if (!dateFrom || !untilNextDay) return [];
    return detectHourlyGaps({
      readingTimestamps: preLogs.map((r: any) => r.reading_datetime),
      statusTimeline,
      rangeStart: new Date(`${dateFrom}T00:00:00`),
      rangeEnd: new Date(`${untilNextDay}T00:00:00`),
    });
  }, [preLogs, statusTimeline, dateFrom, untilNextDay]);

  const roItemsWithBanners = useMemo(
    () => mergeSegmentsForDisplay(logsWithMeterFlow, bannerSegments, (r: any) => r.reading_datetime),
    [logsWithMeterFlow, bannerSegments],
  );
  const preItemsWithBanners = useMemo(
    () => mergeSegmentsForDisplay(preLogs, bannerSegments, (r: any) => r.reading_datetime),
    [preLogs, bannerSegments],
  );
  const roItemsWithGaps = useMemo(
    () => mergeGapsForDisplay(roItemsWithBanners, roGaps, gapReasonsBySourceTable.ro_train_readings, (r: any) => r.reading_datetime),
    [roItemsWithBanners, roGaps, gapReasonsBySourceTable],
  );
  const preItemsWithGaps = useMemo(
    () => mergeGapsForDisplay(preItemsWithBanners, preGaps, gapReasonsBySourceTable.ro_pretreatment_readings, (r: any) => r.reading_datetime),
    [preItemsWithBanners, preGaps, gapReasonsBySourceTable],
  );

  const roItems = useMemo(
    () => groupLogItemsWithOfflineSpans(roItemsWithGaps as any, 2),
    [roItemsWithGaps],
  );
  const preItems = useMemo(
    () => groupLogItemsWithOfflineSpans(preItemsWithGaps as any, 2),
    [preItemsWithGaps],
  );

  const pageRoItems = roItems.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const pagePreItems = preItems.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  const activeTotal = logTab === 'ro' ? roItems.length : preItems.length;
  const totalPages  = Math.ceil(activeTotal / PAGE_SIZE);

  useEffect(() => {
    if (!highlightId || highlightJumped) return;
    const source = logTab === 'ro' ? roItems : preItems;
    if (!source.length) return;
    const idx = highlightGapStartAt
      ? source.findIndex((item: any) => item.kind === 'gap' && item.gap.gapStartAt === highlightGapStartAt)
      : source.findIndex((item: any) => {
          if (item.kind === 'reading') return (item.row as any).id === highlightId;
          if (item.kind === 'offline-span') return item.span.rows.some((r: any) => r.id === highlightId);
          return false;
        });
    if (idx === -1) { setHighlightJumped(true); return; }
    const targetItem: any = source[idx];
    if (targetItem?.kind === 'offline-span') {
      setExpandedSpanIds((prev) => new Set(prev).add(targetItem.span.id));
    }
    setPage(Math.floor(idx / PAGE_SIZE));
    setHighlightJumped(true);
  }, [highlightId, highlightGapStartAt, highlightJumped, logTab, roItems, preItems, setPage, setHighlightJumped, setExpandedSpanIds]);

  const fmtVal = (v: any, unit = '') =>
    v != null
      ? <span className="font-mono tabular-nums whitespace-nowrap">{Number(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}<span className="text-muted-foreground/60 ml-0.5 text-2xs">{unit}</span></span>
      : <span className="text-muted-foreground/30">—</span>;

  return {
    actorLabel,
    submitGapReason,
    toggleMeterReplacement,
    doDeleteReading,
    exportCSV,
    exportDowntimeCSV,
    exportingDowntime,
    logsWithMeterFlow,
    roItemsWithBanners,
    preItemsWithBanners,
    roItemsWithGaps,
    preItemsWithGaps,
    roItems,
    preItems,
    pageRoItems,
    pagePreItems,
    activeTotal,
    totalPages,
    fmtVal,
  };
}
