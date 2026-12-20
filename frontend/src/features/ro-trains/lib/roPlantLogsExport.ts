/**
 * Plant-wide RO Logs & RO Downtime Logs extractor.
 *
 * Pure formatting helpers are exported separately for unit testing; all CSV
 * downloads flow through `downloadCSV` (`@/lib/csv`) or `downloadDowntimeCSV`
 * (`./downtimeExport`) so every cell is CWE-1236 formula-safe.
 */
import { supabase } from '@/integrations/supabase/client';
import { downloadCSV } from '@/lib/csv';
import {
  buildTrainDowntimeRecords,
  downloadDowntimeCSV,
  expandRecordsToHourly,
  type DowntimeExportGranularity,
  type DowntimeExportRecord,
  type GapReasonExportInput,
  type OfflineReadingExportInput,
} from './downtimeExport';
import type { TrainStatusRow } from './trainStatusTimeline';

export type ROPlantExportDataset =
  | 'ro_train_logs'
  | 'pretreatment_logs'
  | 'downtime_logs'
  | 'cip_logs';

export type DowntimeSourceScope =
  | 'both'
  | 'ro_train_readings'
  | 'ro_pretreatment_readings';

export interface ROPlantExportTrainOption {
  id: string;
  train_number: number | string;
  name?: string | null;
}

export interface ROTrainReadingExportRow extends OfflineReadingExportInput {
  train_id: string;
  feed_meter?: number | null;
  feed_meter_delta?: number | null;
  permeate_meter?: number | null;
  permeate_meter_delta?: number | null;
  reject_meter?: number | null;
  reject_meter_delta?: number | null;
  suction_pressure_psi?: number | null;
  reject_tds?: number | null;
  dp_psi?: number | null;
  recovery_pct?: number | null;
  rejection_pct?: number | null;
  feed_ph?: number | null;
  permeate_ph?: number | null;
  reject_ph?: number | null;
  temperature_c?: number | null;
  turbidity_ntu?: number | null;
  chlorine_residual_mg_l?: number | null;
  power_meter_reading_kwh?: number | null;
  power_delta_kwh?: number | null;
  power_avg_kw?: number | null;
  specific_energy_kwh_m3?: number | null;
  norm_status?: string | null;
}

export interface PretreatmentExportRow extends OfflineReadingExportInput {
  train_id: string;
  backwash_start?: string | null;
  backwash_end?: string | null;
  remarks?: string | null;
}

export interface CipLogExportRow {
  id: string;
  train_id: string;
  start_datetime: string | null;
  end_datetime: string | null;
  sls_g: number | null;
  hcl_l: number | null;
  caustic_soda_kg: number | null;
  conducted_by: string | null;
  remarks: string | null;
}

interface StatusLogQueryRow extends TrainStatusRow {
  train_id: string;
}

interface GapReasonQueryRow extends GapReasonExportInput {
  train_id: string;
}

export interface FormatRowContext {
  plantName: string;
  trainLabel: string;
  operatorName: string;
}

const PAGE_SIZE = 1000;
const MAX_PAGES = 50;

const RO_TRAIN_SELECT = [
  'id',
  'train_id',
  'reading_datetime',
  'recorded_by',
  'incomplete_reason',
  'feed_meter',
  'feed_meter_delta',
  'permeate_meter',
  'permeate_meter_delta',
  'reject_meter',
  'reject_meter_delta',
  'feed_flow',
  'permeate_flow',
  'reject_flow',
  'suction_pressure_psi',
  'feed_pressure_psi',
  'reject_pressure_psi',
  'dp_psi',
  'recovery_pct',
  'feed_tds',
  'permeate_tds',
  'reject_tds',
  'rejection_pct',
  'feed_ph',
  'permeate_ph',
  'reject_ph',
  'temperature_c',
  'turbidity_ntu',
  'chlorine_residual_mg_l',
  'power_meter_reading_kwh',
  'power_delta_kwh',
  'power_avg_kw',
  'specific_energy_kwh_m3',
  'norm_status',
  'is_meter_replacement',
].join(',');

const PRETREAT_SELECT = [
  'id',
  'train_id',
  'reading_datetime',
  'recorded_by',
  'incomplete_reason',
  'hpp_target_pressure_psi',
  'backwash_start',
  'backwash_end',
  'bag_filters_changed',
  'afm_units',
  'mmf_readings',
  'booster_pumps',
  'filter_housings',
  'cartridge_filter_housings',
  'remarks',
].join(',');

const CIP_SELECT = [
  'id',
  'train_id',
  'start_datetime',
  'end_datetime',
  'sls_g',
  'hcl_l',
  'caustic_soda_kg',
  'conducted_by',
  'remarks',
].join(',');

function asNumber(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const parsed = Number(v);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

function toEntries(raw: unknown): Record<string, unknown>[] {
  if (Array.isArray(raw)) {
    return raw.map(asRecord).filter((item): item is Record<string, unknown> => item !== null);
  }
  const obj = asRecord(raw);
  if (!obj) return [];
  return Object.entries(obj)
    .map(([key, value]) => {
      const rec = asRecord(value);
      if (!rec) return null;
      return rec.unit != null ? rec : { unit: key, ...rec };
    })
    .filter((item): item is Record<string, unknown> => item !== null);
}

function fmtIso(value?: string | null): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fmtVal(value: unknown): string | number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') return value;
  return '';
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function formatUnitPressures(raw: unknown, prefix: string): string {
  const entries = toEntries(raw);
  if (!entries.length) return '';
  return entries
    .map((u, idx) => {
      const unitNum = u.unit ?? idx + 1;
      const inP = asNumber(u.in_psi ?? u.pressureIn ?? u.inP);
      const outP = asNumber(u.out_psi ?? u.pressureOut ?? u.outP);
      const dp = asNumber(u.dp_psi ?? u.deltaP) ?? (inP != null && outP != null ? +(inP - outP).toFixed(2) : null);
      const parts: string[] = [];
      if (inP != null || outP != null) {
        parts.push(`${inP ?? '—'}/${outP ?? '—'}`);
      }
      if (dp != null) {
        parts.push(`(Δ${dp})`);
      }
      if (typeof u.reason === 'string' && u.reason.trim()) {
        parts.push(`[${u.reason.trim()}]`);
      }
      return parts.length ? `${prefix}${unitNum}: ${parts.join(' ')}` : '';
    })
    .filter(Boolean)
    .join(' | ');
}

function formatBackwashMeters(raw: unknown): string {
  const entries = toEntries(raw);
  if (!entries.length) return '';
  return entries
    .map((m, idx) => {
      const unitNum = m.unit ?? idx + 1;
      const start = asNumber(m.meter_start ?? m.meterStart);
      const end = asNumber(m.meter_end ?? m.meterEnd);
      if (start == null && end == null) return '';
      const delta = start != null && end != null && end >= start ? ` (Δ${+(end - start).toFixed(2)})` : '';
      return `U${unitNum}: ${start ?? '—'}→${end ?? '—'}${delta}`;
    })
    .filter(Boolean)
    .join(' | ');
}

function formatBoosterPumps(raw: unknown): string {
  const entries = toEntries(raw);
  if (!entries.length) return '';
  return entries
    .map((p, idx) => {
      const unitNum = p.unit ?? idx + 1;
      const psi = asNumber(p.target_pressure_psi ?? p.target);
      const hz = asNumber(p.target_hz ?? p.hz);
      const amp = asNumber(p.amperage ?? p.amp);
      const parts: string[] = [];
      if (psi != null) parts.push(`${psi} psi`);
      if (hz != null) parts.push(`${hz} Hz`);
      if (amp != null) parts.push(`${amp} A`);
      if (typeof p.reason === 'string' && p.reason.trim()) parts.push(`[${p.reason.trim()}]`);
      return parts.length ? `P${unitNum}: ${parts.join(', ')}` : '';
    })
    .filter(Boolean)
    .join(' | ');
}

export function formatTrainLabel(train: ROPlantExportTrainOption): string {
  return `Train ${train.train_number}${train.name ? ` · ${train.name}` : ''}`;
}

export function formatROTrainLogRow(
  row: ROTrainReadingExportRow,
  ctx: FormatRowContext,
): Record<string, string | number> {
  return {
    Plant: ctx.plantName,
    Train: ctx.trainLabel,
    'Reading Date/Time': fmtIso(row.reading_datetime),
    Operator: ctx.operatorName,
    'Feed Meter': fmtVal(row.feed_meter),
    'Feed Delta (m³)': fmtVal(row.feed_meter_delta),
    'Permeate Meter': fmtVal(row.permeate_meter),
    'Permeate Delta (m³)': fmtVal(row.permeate_meter_delta),
    'Reject Meter': fmtVal(row.reject_meter),
    'Reject Delta (m³)': fmtVal(row.reject_meter_delta),
    'Feed Flow (m³/hr)': fmtVal(row.feed_flow),
    'Permeate Flow (m³/hr)': fmtVal(row.permeate_flow),
    'Reject Flow (m³/hr)': fmtVal(row.reject_flow),
    'Suction Pressure (psi)': fmtVal(row.suction_pressure_psi),
    'Feed Pressure (psi)': fmtVal(row.feed_pressure_psi),
    'Reject Pressure (psi)': fmtVal(row.reject_pressure_psi),
    'Delta P (psi)': fmtVal(row.dp_psi),
    'Recovery (%)': fmtVal(row.recovery_pct),
    'Feed TDS (ppm)': fmtVal(row.feed_tds),
    'Permeate TDS (ppm)': fmtVal(row.permeate_tds),
    'Reject TDS (ppm)': fmtVal(row.reject_tds),
    'Rejection (%)': fmtVal(row.rejection_pct),
    'Feed pH': fmtVal(row.feed_ph),
    'Permeate pH': fmtVal(row.permeate_ph),
    'Reject pH': fmtVal(row.reject_ph),
    'Temperature (°C)': fmtVal(row.temperature_c),
    'Turbidity (NTU)': fmtVal(row.turbidity_ntu),
    'Chlorine Residual (mg/L)': fmtVal(row.chlorine_residual_mg_l),
    'Power Meter (kWh)': fmtVal(row.power_meter_reading_kwh),
    'Power Delta (kWh)': fmtVal(row.power_delta_kwh),
    'Avg Power (kW)': fmtVal(row.power_avg_kw),
    'SEC (kWh/m³)': fmtVal(row.specific_energy_kwh_m3),
    'Norm Status': asText(row.norm_status),
    'Incomplete / Event Reason': asText(row.incomplete_reason),
  };
}

export function formatPretreatmentLogRow(
  row: PretreatmentExportRow,
  ctx: FormatRowContext,
): Record<string, string | number> {
  return {
    Plant: ctx.plantName,
    Train: ctx.trainLabel,
    'Reading Date/Time': fmtIso(row.reading_datetime),
    Operator: ctx.operatorName,
    'HPP Target (psi)': fmtVal(row.hpp_target_pressure_psi),
    'Backwash Start': fmtIso(row.backwash_start),
    'Backwash End': fmtIso(row.backwash_end),
    'AFM/MMF Units': formatUnitPressures(row.afm_units, 'U'),
    'Backwash Meters': formatBackwashMeters(row.mmf_readings),
    'Booster Pumps': formatBoosterPumps(row.booster_pumps),
    'Cartridge Housings': formatUnitPressures(row.cartridge_filter_housings, 'H'),
    'Filter Housings': formatUnitPressures(row.filter_housings, 'H'),
    'Filters Changed': fmtVal(row.bag_filters_changed),
    Remarks: asText(row.remarks),
    'Incomplete / Event Reason': asText(row.incomplete_reason),
  };
}

export function formatCipLogRow(
  row: CipLogExportRow,
  ctx: FormatRowContext,
): Record<string, string | number> {
  return {
    Plant: ctx.plantName,
    Train: ctx.trainLabel,
    'Start Date/Time': fmtIso(row.start_datetime),
    'End Date/Time': fmtIso(row.end_datetime),
    'Conducted By': ctx.operatorName,
    'SLS (g)': fmtVal(row.sls_g),
    'HCl (L)': fmtVal(row.hcl_l),
    'Caustic Soda (kg)': fmtVal(row.caustic_soda_kg),
    Remarks: row.remarks ?? '',
  };
}

function slugify(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'export';
}

export function buildExportFilename(
  plantName: string,
  scopeLabel: string,
  datasetSlug: string,
  dateFrom: string,
  dateTo: string,
): string {
  return `${slugify(plantName)}_${slugify(scopeLabel)}_${slugify(datasetSlug)}_${dateFrom}_to_${dateTo}.csv`;
}

function nextDayIsoStart(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const next = new Date(y, m - 1, d + 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}T00:00:00`;
}

async function fetchPaginated<T>(
  table: 'ro_train_readings' | 'ro_pretreatment_readings' | 'cip_logs',
  selectCols: string,
  dateCol: 'reading_datetime' | 'start_datetime',
  trainIds: string[],
  startIso: string,
  endIso: string,
): Promise<T[]> {
  if (!trainIds.length) return [];
  const allRows: T[] = [];

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const fromIdx = page * PAGE_SIZE;
    const toIdx = fromIdx + PAGE_SIZE - 1;
    const { data, error } = await supabase
      .from(table)
      .select(selectCols)
      .in('train_id', trainIds)
      .gte(dateCol, startIso)
      .lt(dateCol, endIso)
      .order(dateCol, { ascending: true })
      .range(fromIdx, toIdx)
      .returns<T[]>();
    if (error) throw error;
    const batch = data ?? [];
    allRows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }

  return allRows;
}

export interface ExportROPlantLogsParams {
  plantId: string;
  plantName: string;
  trains: readonly ROPlantExportTrainOption[];
  selectedTrainId: string; // 'all' or specific train UUID
  dateFrom: string;
  dateTo: string;
  datasets: ReadonlySet<ROPlantExportDataset>;
  downtimeGranularity: DowntimeExportGranularity;
  downtimeSourceScope: DowntimeSourceScope;
  onProgress?: (label: string) => void;
}

export interface ExportROPlantLogsResult {
  filesDownloaded: number;
  counts: {
    roLogs: number;
    pretreatLogs: number;
    downtimeRows: number;
    cipLogs: number;
  };
}

export async function exportROPlantLogs({
  plantName,
  trains,
  selectedTrainId,
  dateFrom,
  dateTo,
  datasets,
  downtimeGranularity,
  downtimeSourceScope,
  onProgress,
}: ExportROPlantLogsParams): Promise<ExportROPlantLogsResult> {
  const targetTrains =
    selectedTrainId === 'all'
      ? [...trains].sort((a, b) => (Number(a.train_number) || 0) - (Number(b.train_number) || 0))
      : trains.filter((t) => t.id === selectedTrainId);

  if (!targetTrains.length) {
    return { filesDownloaded: 0, counts: { roLogs: 0, pretreatLogs: 0, downtimeRows: 0, cipLogs: 0 } };
  }

  const targetTrainIds = targetTrains.map((t) => t.id);
  const trainLabelById = new Map<string, string>();
  for (const t of targetTrains) {
    trainLabelById.set(t.id, formatTrainLabel(t));
  }

  const startIso = `${dateFrom}T00:00:00`;
  const endIso = nextDayIsoStart(dateTo);
  const rangeStart = new Date(startIso);
  const rangeEnd = new Date(endIso);
  const scopeLabel = targetTrains.length === 1 ? formatTrainLabel(targetTrains[0]) : 'all_trains';

  const needRoRows =
    datasets.has('ro_train_logs') ||
    (datasets.has('downtime_logs') &&
      (downtimeSourceScope === 'both' || downtimeSourceScope === 'ro_train_readings'));
  const needPretreatRows =
    datasets.has('pretreatment_logs') ||
    (datasets.has('downtime_logs') &&
      (downtimeSourceScope === 'both' || downtimeSourceScope === 'ro_pretreatment_readings'));
  const needDowntimeMeta = datasets.has('downtime_logs');
  const needCipRows = datasets.has('cip_logs');

  onProgress?.('Fetching RO logs…');

  const [roRows, pretreatRows, cipRows, statusRows, gapRows] = await Promise.all([
    needRoRows
      ? fetchPaginated<ROTrainReadingExportRow>(
          'ro_train_readings',
          RO_TRAIN_SELECT,
          'reading_datetime',
          targetTrainIds,
          startIso,
          endIso,
        )
      : Promise.resolve<ROTrainReadingExportRow[]>([]),
    needPretreatRows
      ? fetchPaginated<PretreatmentExportRow>(
          'ro_pretreatment_readings',
          PRETREAT_SELECT,
          'reading_datetime',
          targetTrainIds,
          startIso,
          endIso,
        )
      : Promise.resolve<PretreatmentExportRow[]>([]),
    needCipRows
      ? fetchPaginated<CipLogExportRow>(
          'cip_logs',
          CIP_SELECT,
          'start_datetime',
          targetTrainIds,
          startIso,
          endIso,
        )
      : Promise.resolve<CipLogExportRow[]>([]),
    needDowntimeMeta
      ? supabase
          .from('train_status_log')
          .select('train_id,status,reason,confirmed_at,confirmed_by')
          .in('train_id', targetTrainIds)
          .order('confirmed_at', { ascending: true })
          .returns<StatusLogQueryRow[]>()
          .then((res) => {
            if (res.error) throw res.error;
            return res.data ?? [];
          })
      : Promise.resolve<StatusLogQueryRow[]>([]),
    needDowntimeMeta
      ? supabase
          .from('ro_train_data_gaps')
          .select('train_id,source_table,gap_start_at,reason_category,reason_detail,logged_by')
          .in('train_id', targetTrainIds)
          .returns<GapReasonQueryRow[]>()
          .then((res) => {
            if (res.error) throw res.error;
            return res.data ?? [];
          })
      : Promise.resolve<GapReasonQueryRow[]>([]),
  ]);

  // Resolve all distinct operator names in one profile lookup
  onProgress?.('Resolving operators…');
  const uids = new Set<string>();
  for (const r of roRows) if (r.recorded_by) uids.add(r.recorded_by);
  for (const r of pretreatRows) if (r.recorded_by) uids.add(r.recorded_by);
  for (const r of cipRows) if (r.conducted_by) uids.add(r.conducted_by);
  for (const s of statusRows) if (s.confirmed_by) uids.add(s.confirmed_by);
  for (const g of gapRows) if (g.logged_by) uids.add(g.logged_by);

  const operatorNames: Record<string, string> = {};
  if (uids.size > 0) {
    const { data: profiles } = await supabase
      .from('user_profiles')
      .select('id, first_name, last_name, username')
      .in('id', Array.from(uids));
    for (const p of profiles ?? []) {
      const display = `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() || p.username?.trim() || '';
      if (display) operatorNames[p.id] = display;
    }
  }

  let filesDownloaded = 0;
  let downtimeRowCount = 0;

  // 1. RO Train Readings CSV
  if (datasets.has('ro_train_logs') && roRows.length > 0) {
    onProgress?.('Generating RO train logs CSV…');
    const formatted = roRows.map((row) =>
      formatROTrainLogRow(row, {
        plantName,
        trainLabel: trainLabelById.get(row.train_id) ?? 'RO Train',
        operatorName: row.recorded_by ? (operatorNames[row.recorded_by] ?? '') : '',
      }),
    );
    downloadCSV(
      buildExportFilename(plantName, scopeLabel, 'ro_train_logs', dateFrom, dateTo),
      formatted,
    );
    filesDownloaded += 1;
  }

  // 2. Pre-Treatment Logs CSV
  if (datasets.has('pretreatment_logs') && pretreatRows.length > 0) {
    onProgress?.('Generating pre-treatment logs CSV…');
    const formatted = pretreatRows.map((row) =>
      formatPretreatmentLogRow(row, {
        plantName,
        trainLabel: trainLabelById.get(row.train_id) ?? 'RO Train',
        operatorName: row.recorded_by ? (operatorNames[row.recorded_by] ?? '') : '',
      }),
    );
    downloadCSV(
      buildExportFilename(plantName, scopeLabel, 'pretreatment_logs', dateFrom, dateTo),
      formatted,
    );
    filesDownloaded += 1;
  }

  // 3. RO Downtime Logs CSV
  if (datasets.has('downtime_logs')) {
    onProgress?.('Generating RO downtime logs CSV…');
    const sourcesToBuild: Array<'ro_train_readings' | 'ro_pretreatment_readings'> =
      downtimeSourceScope === 'both'
        ? ['ro_train_readings', 'ro_pretreatment_readings']
        : [downtimeSourceScope];

    const roByTrain = new Map<string, ROTrainReadingExportRow[]>();
    for (const r of roRows) {
      const list = roByTrain.get(r.train_id) ?? [];
      list.push(r);
      roByTrain.set(r.train_id, list);
    }

    const pretreatByTrain = new Map<string, PretreatmentExportRow[]>();
    for (const r of pretreatRows) {
      const list = pretreatByTrain.get(r.train_id) ?? [];
      list.push(r);
      pretreatByTrain.set(r.train_id, list);
    }

    const statusByTrain = new Map<string, StatusLogQueryRow[]>();
    for (const s of statusRows) {
      const list = statusByTrain.get(s.train_id) ?? [];
      list.push(s);
      statusByTrain.set(s.train_id, list);
    }

    const gapsByTrain = new Map<string, GapReasonQueryRow[]>();
    for (const g of gapRows) {
      const list = gapsByTrain.get(g.train_id) ?? [];
      list.push(g);
      gapsByTrain.set(g.train_id, list);
    }

    const seenStatusKeys = new Set<string>();
    const combinedEvents: DowntimeExportRecord[] = [];

    for (const train of targetTrains) {
      const trainLabel = trainLabelById.get(train.id) ?? 'RO Train';
      const trainStatuses = statusByTrain.get(train.id) ?? [];
      const trainGaps = gapsByTrain.get(train.id) ?? [];

      for (const sourceTable of sourcesToBuild) {
        const candidates =
          sourceTable === 'ro_train_readings'
            ? (roByTrain.get(train.id) ?? [])
            : (pretreatByTrain.get(train.id) ?? []);

        const sourceGaps = trainGaps.filter((g) => g.source_table === sourceTable);
        const records = buildTrainDowntimeRecords({
          plantName,
          trainLabel,
          statusLogRows: trainStatuses,
          readingTimestamps: candidates.map((r) => r.reading_datetime),
          offlineCandidateRows: candidates,
          gapReasonRows: sourceGaps,
          rangeStart,
          rangeEnd,
          operatorNames,
          sourceTable,
        });

        for (const rec of records) {
          // Deduplicate confirmed train_status_log segments when exporting both logs together
          if (
            downtimeSourceScope === 'both' &&
            (rec.eventType === 'Offline' || rec.eventType === 'Maintenance')
          ) {
            const key = `${rec.trainLabel}|${rec.eventType}|${rec.startAt}|${rec.endAt ?? ''}`;
            if (seenStatusKeys.has(key)) continue;
            seenStatusKeys.add(key);
          }
          combinedEvents.push(rec);
        }
      }
    }

    const finalRecords = (
      downtimeGranularity === 'hourly'
        ? expandRecordsToHourly(combinedEvents, { rangeStart, rangeEnd })
        : combinedEvents
    ).sort((a, b) => {
      const diff = new Date(b.startAt).getTime() - new Date(a.startAt).getTime();
      if (diff !== 0) return diff;
      return a.trainLabel.localeCompare(b.trainLabel);
    });

    downtimeRowCount = finalRecords.length;
    if (finalRecords.length > 0) {
      downloadDowntimeCSV(
        buildExportFilename(plantName, scopeLabel, `downtime_${downtimeGranularity}`, dateFrom, dateTo),
        finalRecords,
        downtimeGranularity,
      );
      filesDownloaded += 1;
    }
  }

  // 4. CIP Logs CSV
  if (datasets.has('cip_logs') && cipRows.length > 0) {
    onProgress?.('Generating CIP logs CSV…');
    const formatted = cipRows.map((row) =>
      formatCipLogRow(row, {
        plantName,
        trainLabel: trainLabelById.get(row.train_id) ?? 'RO Train',
        operatorName: row.conducted_by ? (operatorNames[row.conducted_by] ?? '') : '',
      }),
    );
    downloadCSV(
      buildExportFilename(plantName, scopeLabel, 'cip_logs', dateFrom, dateTo),
      formatted,
    );
    filesDownloaded += 1;
  }

  return {
    filesDownloaded,
    counts: {
      roLogs: datasets.has('ro_train_logs') ? roRows.length : 0,
      pretreatLogs: datasets.has('pretreatment_logs') ? pretreatRows.length : 0,
      downtimeRows: downtimeRowCount,
      cipLogs: datasets.has('cip_logs') ? cipRows.length : 0,
    },
  };
}
