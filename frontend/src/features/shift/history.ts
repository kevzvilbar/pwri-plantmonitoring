import { shiftFields } from '@/features/ro-trains/pretreatment/roundSchedule';
import { addDays, parseISO } from 'date-fns';
import type { Tables } from '@/integrations/supabase/types';
import type { CorrectionTarget } from '@/components/CorrectionRequestDialog';

const meterFields = {
  current_reading: 'Reading · m³',
  daily_volume: 'Daily volume · m³',
  previous_reading: 'Previous · m³',
};
const train = 'asset:ro_trains(name,train_number)';
const meter = 'norm_status,locked_at,is_estimated';
type SourceTable =
  | 'ro_train_readings'
  | 'ro_pretreatment_readings'
  | 'cip_logs'
  | 'chemical_dosing_logs'
  | 'train_status_log'
  | 'well_readings'
  | 'product_meter_readings'
  | 'locator_readings'
  | 'blending_events'
  | 'power_readings'
  | 'incidents';

function source<T extends SourceTable>(
  table: T,
  label: string,
  module: 'operations' | 'ro_trains' | 'incidents',
  fields: Partial<Record<keyof Tables<T>, string>>,
  extra = '',
  at: keyof Tables<T> & string = 'reading_datetime' as keyof Tables<T> & string,
  actor: (keyof Tables<T> & string) | '' = 'recorded_by' as keyof Tables<T> & string,
) {
  return {
    table,
    label,
    module,
    fields: fields as Record<string, string>,
    at,
    actor,
    columns: ['id', at, actor, ...Object.keys(fields), extra].filter(Boolean).join(','),
  };
}

export const sources = [
  source(
    'ro_train_readings',
    'RO monitoring',
    'ro_trains',
    {
      permeate_flow: 'Permeate · m³/h',
      recovery_pct: 'Recovery · %',
      permeate_tds: 'Permeate TDS · ppm',
      feed_flow: 'Feed · m³/h',
      reject_flow: 'Reject · m³/h',
      dp_psi: 'Differential pressure · psi',
      feed_tds: 'Feed TDS · ppm',
      reject_tds: 'Reject TDS · ppm',
      feed_ph: 'Feed pH',
      permeate_ph: 'Permeate pH',
      reject_ph: 'Reject pH',
      temperature_c: 'Temperature · °C',
      turbidity_ntu: 'Turbidity · NTU',
      power_meter_reading_kwh: 'Power · kWh',
      power_delta_kwh: 'Energy used · kWh',
      chlorine_residual_mg_l: 'Residual chlorine · mg/L',
      suction_pressure_psi: 'Suction pressure · psi',
      feed_pressure_psi: 'Feed pressure · psi',
      reject_pressure_psi: 'Reject pressure · psi',
      rejection_pct: 'Rejection · %',
      specific_energy_kwh_m3: 'Specific energy · kWh/m³',
      feed_meter: 'Feed meter · m³',
      permeate_meter: 'Permeate meter · m³',
      reject_meter: 'Reject meter · m³',
      permeate_meter_delta: 'Production · m³',
      incomplete_reason: 'Reason',
      remarks: 'Remarks',
    },
    'train_id,norm_status,is_estimated,' + train,
  ),
  source(
    'ro_pretreatment_readings',
    'Pretreatment',
    'ro_trains',
    {
      backwash_start: 'Backwash start',
      backwash_end: 'Backwash end',
      cartridges_changed: 'Cartridges changed',
      bag_filters_changed: 'Bags changed',
      hpp_target_pressure_psi: 'Target pressure · psi',
      remarks: 'Remarks',
      incomplete_reason: 'Reason',
    },
    'train_id,' + train,
  ),
  source(
    'train_status_log',
    'Train status',
    'ro_trains',
    { status: 'Status', reason: 'Reason' },
    'train_id,' + train,
    'confirmed_at',
    'confirmed_by',
  ),
  source(
    'cip_logs',
    'Clean in place',
    'ro_trains',
    {
      caustic_soda_kg: 'Caustic soda · kg',
      hcl_l: 'HCl · L',
      sls_g: 'SLS · g',
      end_datetime: 'Ended',
      remarks: 'Remarks',
    },
    'train_id,' + train,
    'start_datetime',
    'conducted_by',
  ),
  source(
    'chemical_dosing_logs',
    'Chemical dosing',
    'ro_trains',
    {
      product_water_free_cl_ppm: 'Free chlorine · ppm',
      anti_scalant_l: 'Antiscalant · L',
      chlorine_kg: 'Chlorine · kg',
      smbs_kg: 'SMBS · kg',
      soda_ash_kg: 'Soda ash · kg',
    },
    'items:chemical_dosing_items(chemical_name,qty,unit)',
    'log_datetime',
  ),
  source(
    'well_readings',
    'Well',
    'operations',
    {
      ...meterFields,
      pressure_psi: 'Pressure · psi',
      tds_ppm: 'TDS · ppm',
      turbidity_ntu: 'Turbidity · NTU',
    },
    meter + ',asset:wells(name)',
  ),
  source('locator_readings', 'Locator', 'operations', meterFields, meter + ',asset:locators(name)'),
  source(
    'product_meter_readings',
    'Product meter',
    'operations',
    { ...meterFields, production_volume: 'Production · m³' },
    meter + ',asset:product_meters(name)',
  ),
  source(
    'blending_events',
    'Blending',
    'operations',
    { volume_m3: 'Volume · m³', raw_meter_reading: 'Reading · m³', previous_reading: 'Previous · m³' },
    'well_name,reading_datetime,is_estimated,is_meter_replacement',
    'event_date',
    '',
  ),
  source('power_readings', 'Plant power', 'operations', {
    meter_reading_kwh: 'Meter · kWh',
    daily_consumption_kwh: 'Consumption · kWh',
    solar_meter_reading: 'Solar meter · kWh',
    daily_grid_kwh: 'Grid · kWh',
    daily_solar_kwh: 'Solar · kWh',
  }),
  source(
    'incidents',
    'Incident',
    'incidents',
    {
      incident_ref: 'Reference',
      severity: 'Severity',
      status: 'Status',
      incident_type: 'Type',
      where_location: 'Location',
      what_description: 'Description',
      immediate_action: 'Immediate action',
      corrective_action: 'Corrective action',
    },
    '',
    'when_datetime',
    'who_reporter',
  ),
];
export type Source = (typeof sources)[number];
export type HistoryRow = Record<string, unknown> & {
  id: string;
  asset?: { name: string | null; train_number?: number } | null;
  items?: { chemical_name: string; qty: number; unit: string }[];
};

export function bounds(day: string) {
  const start = parseISO(day);
  return [start.toISOString(), addDays(start, 1).toISOString()];
}

export function toEntry(source: Source, row: HistoryRow) {
  const asset =
    String(row.well_name ?? '') ||
    row.asset?.name ||
    (row.asset?.train_number != null ? 'RO ' + row.asset.train_number : '');
  const reason = String(row.incomplete_reason ?? '').trim();
  const event = source.table === 'ro_pretreatment_readings' && reason.startsWith('Event:');
  const values = (row.items ?? []).map((item) => [item.chemical_name, item.qty + ' ' + item.unit]);
  for (const [key, label] of Object.entries(source.fields)) {
    const value = row[key];
    if (value == null || value === '' || (event && key === 'incomplete_reason')) continue;
    if (row.items?.length && key !== 'product_water_free_cl_ppm') continue;
    values.push([label, key === 'end_datetime' ? new Date(String(value)).toLocaleString() : String(value)]);
  }
  const flags = [
    row.is_meter_replacement && 'Meter replacement',
    row.is_estimated && 'Estimated',
    row.locked_at && 'Locked',
    row.norm_status === 'pending_review' && 'Pending review',
    row.norm_status === 'retracted' && 'Retracted',
    /^offline/i.test(reason) && 'Offline',
  ].filter(Boolean);
  // Quality and power are saved on an hourly row. Filter by either without duplicating the record.
  const label = event ? reason.slice(6).trim() : source.label;
  const activities = [label];
  if (source.table === 'ro_train_readings') {
    if (shiftFields.some((field) => row[field] != null)) activities.push('Water quality');
    if (row.power_meter_reading_kwh != null) activities.push('Train power');
  }
  return {
    source,
    row,
    asset,
    values,
    flag: flags.join(' · '),
    key: source.table + ':' + row.id,
    at: String(row.reading_datetime ?? row[source.at]),
    actor: String(row[source.actor] ?? ''),
    label,
    activities,
  };
}
export type Entry = ReturnType<typeof toEntry>;

export function correction(entry: Entry, plantId: string, now: number): CorrectionTarget | null {
  const {
    row,
    source: { table },
    at,
  } = entry;
  const age = (now - Date.parse(at)) / 60000;
  if (table !== 'well_readings' && table !== 'product_meter_readings' && table !== 'locator_readings')
    return null;
  if (
    !(age > 120 && age < 7 * 1440) ||
    row.locked_at ||
    ['pending_review', 'retracted'].includes(String(row.norm_status)) ||
    typeof row.current_reading !== 'number'
  )
    return null;
  return {
    id: row.id,
    sourceTable: table,
    plantId,
    entityName: entry.asset || entry.label,
    currentReading: row.current_reading,
    previousReading: typeof row.previous_reading === 'number' ? row.previous_reading : null,
    dailyVolume: typeof row.daily_volume === 'number' ? row.daily_volume : null,
    readingDatetime: at,
  };
}
