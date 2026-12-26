import { supabase } from '@/integrations/supabase/client';
import { generateCSVString } from '@/shared/csv';
import { reports } from './fields';
import type { ExportTable } from './constants';

type Row = Record<string, unknown>;
type Cell = string | number | boolean | null;
export type Report = {
  label: string;
  file: string;
  headers: string[];
  rows: Cell[][];
  unresolved: number;
  withheld: number;
};
const targets = {
  plant_id: 'plants',
  train_id: 'ro_trains',
  well_id: 'wells',
  locator_id: 'locators',
  meter_id: 'product_meters',
  template_id: 'checklist_templates',
  catalog_id: 'chemical_catalog',
  reagent_catalog_id: 'chemical_catalog',
} as const;
function target(key: string) {
  if (key.endsWith('_by')) return 'user_profiles';
  return targets[key as keyof typeof targets];
}
const labels: Record<string, string> = {
  plant_id: 'Plant',
  train_id: 'Train',
  well_id: 'Well',
  locator_id: 'Locator',
  meter_id: 'Product meter',
  template_id: 'Equipment',
  catalog_id: 'Catalog chemical',
  reagent_catalog_id: 'Reagent',
  recorded_by: 'Recorded by',
  norm_status: 'Review status',
  permeate_flow: 'Permeate flow (m³/h)',
  feed_flow: 'Feed flow (m³/h)',
  reject_flow: 'Reject flow (m³/h)',
  daily_power_kwh: 'Daily power (kWh)',
  is_estimated: 'Estimated',
  is_meter_replacement: 'Meter replaced',
  is_meter_rollover: 'Meter rollover',
  daily_volume: 'Daily volume (m³)',
  production_volume: 'Production (m³)',
  dp_psi: 'Differential pressure (psi)',
  feed_tds: 'Feed TDS (ppm)',
  permeate_tds: 'Permeate TDS (ppm)',
  reject_tds: 'Reject TDS (ppm)',
  temperature_c: 'Temperature (°C)',
  specific_energy_kwh_m3: 'Specific energy (kWh/m³)',
  reading_datetime: 'Reading time',
};
const timeField = (key: string) => key.endsWith('_at') || key.endsWith('_datetime');
export function heading(key: string) {
  const text =
    labels[key] ??
    key
      .replace(/_/g, ' ')
      .replace(/^./, (x) => x.toUpperCase())
      .replace(/\bph\b/g, 'pH')
      .replace(/\bkwh\b/g, 'kWh')
      .replace(/\bm3\b/g, 'm³')
      .replace(/\bpct\b/g, '(%)');
  return text + (timeField(key) ? ' (PHT)' : '');
}
export function bounds(from: string, to: string, column: string) {
  const valid = (day: string) =>
    /^\d{4}-\d\d-\d\d$/.test(day) &&
    Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().slice(0, 10) === day;
  if ((from && !valid(from)) || (to && !valid(to)) || (from && to && from > to))
    throw new Error('Choose a valid date range.');
  const next = to ? new Date(Date.parse(to) + 86400000).toISOString().slice(0, 10) : '';
  const edge = (day: string) => (day && timeField(column) ? day + 'T00:00:00+08:00' : day);
  return [edge(from), edge(next)];
}
const uuid = /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/i;
const manila = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Manila',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});
function readable(value: unknown): string {
  if (Array.isArray(value)) return value.map((v, i) => i + 1 + '. ' + readable(v)).join(' | ');
  if (value && typeof value === 'object')
    return Object.entries(value)
      .filter(([k]) => k !== 'id' && !k.endsWith('_id') && !k.endsWith('_by') && !uuid.test(k))
      .map(([k, v]) => heading(k) + ': ' + readable(v))
      .join(', ');
  return String(value ?? '');
}
type Names = Map<string, string>;
export function project(table: ExportTable, data: Row[], names: Names, file: string): Report {
  const fields = reports[table.id].columns;
  let unresolved = 0,
    withheld = 0;
  const rows = data.map((row) =>
    fields.map((key): Cell => {
      const original = row[key];
      const ref = target(key);
      if (ref) {
        if (original == null || original === '') return key === 'plant_id' ? 'Shared' : 'Unassigned';
        const name = names.get(ref + ':' + original);
        if (name && !uuid.test(name)) return name;
        unresolved++;
        return 'Name unavailable';
      }
      if (original == null) return null;
      if (typeof original === 'number' || typeof original === 'boolean') return original;
      const value = readable(original);
      if (uuid.test(value)) {
        withheld++;
        return 'Identifier withheld';
      }
      if (timeField(key) && value && Number.isFinite(Date.parse(value)))
        return manila.format(new Date(value));
      return value;
    }),
  );
  return { label: table.label, headers: fields.map(heading), rows, file, unresolved, withheld };
}

async function resolveNames(rows: Row[], keys: string[]) {
  const names: Names = new Map();
  const batches = new Map<NonNullable<ReturnType<typeof target>>, Set<string>>();
  for (const key of keys) {
    const ref = target(key);
    if (!ref) continue;
    const ids = batches.get(ref) ?? new Set<string>();
    for (const row of rows) if (row[key]) ids.add(String(row[key]));
    batches.set(ref, ids);
  }
  await Promise.all(
    Array.from(batches, async ([ref, ids]) => {
      const columns =
        ref === 'user_profiles'
          ? 'id,first_name,last_name,username'
          : ref === 'checklist_templates'
            ? 'id,equipment_name'
            : ref === 'ro_trains'
              ? 'id,name,train_number'
              : 'id,name';
      const list = [...ids];
      const aliases = new Map<string, string>();
      const counts = new Map<string, number>();
      for (let i = 0; i < list.length; i += 80) {
        const { data, error } = await supabase
          .from(ref)
          .select(columns as string)
          .in('id', list.slice(i, i + 80));
        if (error) throw new Error('Could not load report names. Check your access and retry.');
        for (const item of (data ?? []) as unknown as Row[]) {
          const name =
            ref === 'user_profiles'
              ? [item.first_name, item.last_name].filter(Boolean).join(' ').trim() || item.username
              : item.equipment_name ||
                item.name ||
                (item.train_number != null ? 'RO ' + item.train_number : '');
          if (!name || (ref === 'user_profiles' && String(name).includes('@'))) continue;
          const key = ref + ':' + item.id;
          const label = String(name);
          names.set(key, label);
          counts.set(label, (counts.get(label) ?? 0) + 1);
          const alias =
            ref === 'ro_trains' && item.train_number != null ? 'RO ' + item.train_number : item.username;
          if (alias && !String(alias).includes('@') && !uuid.test(String(alias)) && alias !== label)
            aliases.set(key, String(alias));
        }
      }
      for (const [key, alias] of aliases) {
        const name = names.get(key)!;
        if ((counts.get(name) ?? 0) > 1) names.set(key, name + ' (' + alias + ')');
      }
    }),
  );
  return names;
}
export interface Scope {
  plant: string;
  from?: string;
  to?: string;
  train?: string;
  start?: string;
  end?: string;
}
export async function prepare(table: ExportTable, scope: Scope): Promise<Report> {
  const { plant, from = '', to = '', train, start, end } = scope;
  if (!plant) throw new Error('Select a plant.');
  if (plant !== 'all' && table.id === 'reading_normalizations')
    throw new Error('This audit has no plant field. Choose all permitted plants to include it.');
  const date = table.dateCol;
  const [first, until] = bounds(from, to, date ?? '');
  const fields = reports[table.id].columns;
  const data: Row[] = [];
  const seen = new Set<string>();
  let expected = 0;
  do {
    let query = supabase.from(table.id).select(['id', ...fields].join(','), { count: 'exact' });
    if (!table.noPlantFilter && plant !== 'all') query = query.filter('plant_id', 'eq', plant);
    if (train) query = query.filter('train_id', 'eq', train);
    if (date) {
      if (start || first) query = query.gte(date, start || first);
      if (end) query = query.lte(date, end);
      else if (until) query = query.lt(date, until);
      query = query.order(date);
    }
    const result = await query.order('id').range(data.length, data.length + 499);
    if (result.error) throw result.error;
    if (!data.length) expected = result.count ?? -1;
    if (expected < 0 || expected !== result.count || (!result.data.length && data.length < expected))
      throw new Error('Report changed or incomplete. Retry.');
    for (const row of result.data as unknown as Row[]) {
      const id = String(row.id);
      if (!row.id || seen.has(id)) throw new Error('Duplicate or missing record. Retry the report.');
      seen.add(id);
      data.push(row);
    }
  } while (data.length < expected);
  if (data.length !== expected) throw new Error('Report row count changed. Retry.');
  const names = await resolveNames(data, fields);
  const file = [table.label.replace(/[^a-z0-9]+/gi, '_'), from, to].filter(Boolean).join('_') + '.csv';
  return project(table, data, names, file);
}
export async function downloadReports(results: Report[]) {
  const csv = (r: Report) => '\uFEFF' + generateCSVString(r.headers, r.rows);
  const files = results.filter((r) => r.rows.length);
  if (!files.length) return;
  let blob: Blob;
  if (files.length === 1) blob = new Blob([csv(files[0])], { type: 'text/csv;charset=utf-8;' });
  else {
    const { zip, strToU8 } = await import('fflate');
    const entries = Object.fromEntries(files.map((r) => [r.file, strToU8(csv(r))]));
    blob = await new Promise<Blob>((resolve, reject) =>
      zip(entries, { level: 4 }, (err, out) =>
        err ? reject(err) : resolve(new Blob([new Uint8Array(out)], { type: 'application/zip' })),
      ),
    );
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = files.length === 1 ? files[0].file : 'PWRI_reports.zip';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
