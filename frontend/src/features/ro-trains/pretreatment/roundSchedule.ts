import { getCurrentShift } from '@/lib/shifts';
import type { usePretreatmentFormState } from './hooks/usePretreatmentFormState';
import { getUnitReasonText } from './types';

export const shiftFields = ['feed_ph', 'permeate_ph', 'reject_ph', 'temperature_c', 'turbidity_ntu'] as const;
export const isShiftField = (key: string) => shiftFields.some(field => field === key);

export function shiftWindow(at: Date) {
  const shift = getCurrentShift(at);
  const start = new Date(at);
  if (at.getHours() < shift.startHour) start.setDate(start.getDate() - 1);
  start.setHours(shift.startHour, 0, 0, 0);
  const end = new Date(start);
  end.setHours(end.getHours() + 8);
  return { shift, start, end };
}

export function hasQuality(row: Partial<Record<typeof shiftFields[number], number | null>>) {
  return shiftFields.every(key => row[key] != null);
}

interface Equipment {
  num_afm?: number;
  num_booster_pumps?: number;
  num_hp_pumps?: number;
  num_cartridge_filters?: number;
  num_filter_housings?: number;
  hpp_target_pressure_psi?: number | null;
}

export function missingPretreatment(train: Equipment, form: ReturnType<typeof usePretreatmentFormState>, sync: boolean) {
  const missing: string[] = [];
  for (let u = 1; u <= (train.num_afm ?? 0); u++) {
    const row = form.afmmf[u];
    const washing = sync ? form.syncBwOn : row?.bw;
    const complete = washing
      ? (row?.meterStart || (sync && form.syncMeterStart)) && (row?.meterEnd || (sync && form.syncMeterEnd))
      : row?.pressureIn && row?.pressureOut;
    if (!complete && !getUnitReasonText(form.afmUnitReasons[u])) missing.push('AFM/MMF ' + u);
  }
  for (let u = 1; u <= (train.num_booster_pumps ?? 0); u++) {
    const pump = form.boosters[u];
    const setpoint = pump?.psiMode === false ? pump.hz : pump?.target;
    if (!(setpoint && pump?.amp) && !getUnitReasonText(form.boosterUnitReasons[u])) missing.push('Booster ' + u);
  }
  if (train.num_hp_pumps !== 0 && train.hpp_target_pressure_psi == null && !form.hppTarget && !getUnitReasonText(form.hppUnitReason)) missing.push('HPP');
  for (let u = 1; u <= (train.num_cartridge_filters ?? 0); u++) {
    const row = form.cartridgeHousings[u];
    if (!(row?.inP && row.outP) && !getUnitReasonText(form.cartridgeUnitReasons[u])) missing.push('Cartridge ' + u);
  }
  for (let u = 1; u <= (train.num_filter_housings ?? 0); u++) {
    const row = form.housings[u];
    if (!(row?.inP && row.outP) && !getUnitReasonText(form.housingUnitReasons[u])) missing.push('Housing ' + u);
  }
  return missing;
}

export function powerInterval(previous: number | null, value: string, minutes: number | null, volume: number | null) {
  const delta = previous != null && value !== '' && Number.isFinite(+value) && +value >= previous
    ? +(+value - previous).toFixed(3) : null;
  return {
    pwrDelta: delta,
    pwrKw: delta != null && minutes && minutes > 0 ? +(delta * 60 / minutes).toFixed(2) : null,
    secEnergy: delta != null && volume && volume > 0 ? +(delta / volume).toFixed(3) : null,
  };
}

type Boosters = ReturnType<typeof usePretreatmentFormState>['boosters'];

export function resolveBoosters(
  entered: Boosters, count: number, config: { psiMode: boolean; targets: Record<string, number> } | null,
): Boosters {
  if (!config) return entered;
  const { psiMode, targets } = config;
  const rows: Boosters = {};
  for (let unit = 1; unit <= count; unit++) {
    const row = entered[unit];
    rows[unit] = {
      psiMode, amp: row?.amp ?? '',
      target: psiMode ? String(targets[unit] ?? row?.target ?? '') : '',
      hz: psiMode ? '' : String(targets[unit] ?? row?.hz ?? ''),
    };
  }
  return rows;
}

// Each backwash record contains an array of the units washed. Query newest first.
export function previousBackwashEnds(records: { mmf_readings: unknown }[]) {
  const ends: Record<number, number> = {};
  for (const { mmf_readings } of records) {
    if (!Array.isArray(mmf_readings)) continue;
    for (const entry of mmf_readings) {
      if (!Number.isInteger(entry?.unit) || entry.unit < 1 || !Number.isFinite(entry.meter_end)) continue;
      ends[entry.unit] ??= entry.meter_end;
    }
  }
  return ends;
}
