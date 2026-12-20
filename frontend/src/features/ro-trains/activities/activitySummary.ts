/**
 * Pure types and aggregation helpers for non-hourly ("log when necessary")
 * RO train activities — modeled on bpwi-app's PaviaShiftHistory pattern.
 *
 * Kept framework-free (.ts) so it stays unit-testable and never triggers
 * react-refresh/only-export-components warnings.
 */
import { format, isSameDay } from 'date-fns';

export type ROActivityKind =
  | 'backwash'
  | 'filter_change'
  | 'shift_quality'
  | 'power_reading'
  | 'cip'
  | 'dosing';

export type ROActivityModalKind = Exclude<ROActivityKind, 'cip' | 'dosing'>;

export interface ActivityTrainRef {
  id: string;
  name?: string | null;
  train_number?: number | null;
  status?: string | null;
  num_afm?: number | null;
  num_cartridge_filters?: number | null;
  num_filter_housings?: number | null;
  shared_power_meter_group?: string | null;
}

export interface MmfReadingEntry {
  unit?: number | null;
  meter_start?: number | null;
  meter_end?: number | null;
}

export interface AfmUnitEntry {
  unit?: number | null;
  backwash_start?: string | null;
  backwash_end?: string | null;
  in_psi?: number | null;
  out_psi?: number | null;
  dp_psi?: number | null;
}

export interface PretreatHistoryRow {
  id: string;
  train_id: string;
  reading_datetime: string;
  backwash_start: string | null;
  backwash_end: string | null;
  mmf_readings: unknown;
  afm_units: unknown;
  bag_filters_changed: number | null;
  remarks: string | null;
}

export interface LastBackwashUnit {
  unit: number;
  recordedAt: string;
  backwashStart: string | null;
  backwashEnd: string | null;
  meterStart: number | null;
  meterEnd: number | null;
  volume: number | null;
}

export interface LastFilterChangeSummary {
  recordedAt: string;
  quantity: number;
  remarks: string | null;
}

export interface ShiftQualitySummary {
  recordedAt: string;
  feed_ph: number;
  permeate_ph: number;
  reject_ph: number;
  temperature_c: number;
  turbidity_ntu: number;
}

export interface DailyPowerSummary {
  recordedAt: string;
  readingKwh: number;
  deltaKwh: number | null;
  secEnergy: number | null;
  recordedToday: boolean;
}

export interface TrainActivitySnapshot {
  lastBackwashAt: string | null;
  backwashUnits: LastBackwashUnit[];
  lastFilterChange: LastFilterChangeSummary | null;
  shiftQuality: ShiftQualitySummary | null;
  dailyPower: DailyPowerSummary | null;
  lastCipAt: string | null;
  lastDosingAt: string | null;
}

function asFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function asIsoString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

/**
 * Extracts the latest backwash timestamp overall and per AFM/MMF unit from
 * newest-first `ro_pretreatment_readings` rows.
 */
export function extractBackwashSummary(rows: readonly PretreatHistoryRow[]): {
  lastBackwashAt: string | null;
  backwashUnits: LastBackwashUnit[];
} {
  let lastBackwashAt: string | null = null;
  const byUnit = new Map<number, LastBackwashUnit>();

  for (const row of rows) {
    const mmfList: MmfReadingEntry[] = Array.isArray(row.mmf_readings)
      ? (row.mmf_readings as MmfReadingEntry[])
      : [];
    const afmList: AfmUnitEntry[] = Array.isArray(row.afm_units)
      ? (row.afm_units as AfmUnitEntry[])
      : [];

    const rowHasWindow = Boolean(row.backwash_start || row.backwash_end);
    const unitTimes = new Map<number, { start: string | null; end: string | null }>();

    for (const entry of afmList) {
      if (!entry || !Number.isInteger(entry.unit) || (entry.unit ?? 0) < 1) continue;
      const start = asIsoString(entry.backwash_start);
      const end = asIsoString(entry.backwash_end);
      if (start || end) {
        unitTimes.set(entry.unit as number, { start, end });
      }
    }

    const mmfByUnit = new Map<number, { start: number | null; end: number | null }>();
    for (const entry of mmfList) {
      if (!entry || !Number.isInteger(entry.unit) || (entry.unit ?? 0) < 1) continue;
      const start = asFiniteNumber(entry.meter_start);
      const end = asFiniteNumber(entry.meter_end);
      if (start !== null || end !== null) {
        mmfByUnit.set(entry.unit as number, { start, end });
      }
    }

    const rowUnitNumbers = new Set<number>([...unitTimes.keys(), ...mmfByUnit.keys()]);

    for (const unit of rowUnitNumbers) {
      const times = unitTimes.get(unit);
      const meters = mmfByUnit.get(unit);
      const unitTimestamp =
        times?.end ?? times?.start ?? row.backwash_end ?? row.backwash_start ?? row.reading_datetime;
      lastBackwashAt ??= unitTimestamp;
      if (byUnit.has(unit)) continue;
      const meterStart = meters?.start ?? null;
      const meterEnd = meters?.end ?? null;
      const volume =
        meterStart !== null && meterEnd !== null && meterEnd >= meterStart
          ? +(meterEnd - meterStart).toFixed(2)
          : null;

      byUnit.set(unit, {
        unit,
        recordedAt: unitTimestamp,
        backwashStart: times?.start ?? row.backwash_start,
        backwashEnd: times?.end ?? row.backwash_end,
        meterStart,
        meterEnd,
        volume,
      });
    }

    if (rowHasWindow) {
      lastBackwashAt ??= row.backwash_end ?? row.backwash_start ?? row.reading_datetime;
    }
  }

  return {
    lastBackwashAt,
    backwashUnits: Array.from(byUnit.values()).sort((a, b) => a.unit - b.unit),
  };
}

/**
 * Extracts the most recent filter/cartridge replacement event from newest-first
 * `ro_pretreatment_readings` rows.
 */
export function extractLastFilterChange(
  rows: readonly PretreatHistoryRow[],
): LastFilterChangeSummary | null {
  for (const row of rows) {
    const qty = asFiniteNumber(row.bag_filters_changed);
    if (qty !== null && qty > 0) {
      return {
        recordedAt: row.reading_datetime,
        quantity: qty,
        remarks: row.remarks?.trim() || null,
      };
    }
  }
  return null;
}

/**
 * Compact human-readable age label for the "Last logged" summary rows.
 */
export function formatRelativeAge(iso: string | null, now: Date = new Date()): string {
  if (!iso) return 'Never logged';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Never logged';

  const diffMin = Math.round((now.getTime() - date.getTime()) / 60_000);
  if (diffMin < 0) return format(date, 'd MMM, HH:mm');
  if (diffMin < 2) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  if (isSameDay(date, now)) return `Today ${format(date, 'HH:mm')}`;

  const diffHours = Math.round(diffMin / 60);
  if (diffHours < 48) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays <= 30) return `${diffDays}d ago`;
  return format(date, 'd MMM yyyy');
}

export function getTrainLabel(train: ActivityTrainRef): string {
  const name = train.name?.trim();
  if (name) return name;
  return train.train_number != null ? `Train ${train.train_number}` : 'RO Train';
}
