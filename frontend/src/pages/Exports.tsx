import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { usePlants } from '@/hooks/usePlants';
import { useAppStore } from '@/store/appStore';
import { usePermission } from '@/hooks/usePermission';
import { useAuth } from '@/hooks/useAuth';
import { ALL_TABLES, EXPORT_CATEGORIES, PRESETS, type ExportTable } from './Exports/constants';
import { prepare, type Report } from './Exports/engine';
import { ReportPreview } from './Exports/ReportPreview';
import { ExportROPlantLogsDialog } from '@/features/ro-trains/components/ExportROPlantLogsDialog';
import { friendlyError } from '@/lib/supabaseErrors';

const control = 'min-h-11 w-full min-w-0 rounded-md border bg-card px-3 text-base font-normal sm:text-sm';
const packages: Record<string, string[]> = {
  Operations: [
    'daily_plant_summary',
    'locator_readings',
    'well_readings',
    'product_meter_readings',
    'blending_events',
  ],
  'RO trains': [
    'ro_train_readings',
    'ro_pretreatment_readings',
    'pump_readings',
    'afm_readings',
    'cip_logs',
    'train_status_log',
    'ro_train_data_gaps',
  ],
  Chemicals: [
    'chemical_dosing_logs',
    'chemical_deliveries',
    'chemical_inventory',
    'chemical_residual_samples',
  ],
  Power: ['power_readings', 'electric_bills', 'power_tariffs', 'production_costs'],
};
const day = (offset = 0) => new Date(Date.now() + 8 * 3600000 - offset * 86400000).toISOString().slice(0, 10);
type Failure = { table: ExportTable; message: string };

export default function Exports() {
  const canView = usePermission('data_exports', 'view');
  const { user, activeOperator } = useAuth();
  const { selectedPlantId } = useAppStore();
  if (!canView)
    return (
      <p role="alert" data-testid="exports-access-denied">
        You do not have access to reports.
      </p>
    );
  return (
    <ReportBuilder
      key={[user?.id, activeOperator?.id, selectedPlantId].join(':')}
      plant={selectedPlantId || 'all'}
    />
  );
}

function ReportBuilder({ plant }: { plant: string }) {
  const { data: plants, isLoading, isError } = usePlants();
  const { setSelectedPlantId } = useAppStore();
  const [from, setFrom] = useState(() => day(29));
  const [to, setTo] = useState(() => day());
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const output = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState('');
  const [results, setResults] = useState<Report[]>([]);
  const [failed, setFailed] = useState<Failure[]>([]);
  const [extract, setExtract] = useState(false);
  const scope = plant === 'all' ? 'All permitted plants' : plants?.find((p) => p.id === plant)?.name;
  const valid = !!from && !!to && from <= to && !!scope && !isLoading && !isError;
  const disabled = (t: ExportTable) => plant !== 'all' && t.id === 'reading_normalizations';
  const groups = EXPORT_CATEGORIES.map((g) => ({
    ...g,
    tables: g.tables.filter((t) =>
      [g.label, t.label, t.description, t.id].join(' ').toLowerCase().includes(search.trim().toLowerCase()),
    ),
  })).filter((g) => g.tables.length);
  function reset() {
    setResults([]);
    setFailed([]);
  }
  function choose(ids: string[]) {
    reset();
    setSelected(ids);
  }
  async function run(tables: ExportTable[], retry = false) {
    const ready = retry ? [...results] : [];
    const errors: Failure[] = [];
    reset();
    output.current?.scrollIntoView?.({ block: 'start' });
    for (const t of tables) {
      setBusy(t.label);
      try {
        ready.push(await prepare(t, { plant, from, to }));
      } catch (error) {
        errors.push({ table: t, message: error instanceof Error ? error.message : friendlyError(error) });
      }
    }
    setResults(ready);
    setFailed(errors);
    setBusy('');
  }
  return (
    <div className="mx-auto w-full min-w-0 max-w-5xl space-y-4 pb-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1>Reports</h1>
        <Button
          variant="outline"
          className="h-11"
          disabled={!valid || !!busy}
          onClick={() => setExtract(true)}
        >
          Extract RO logs
        </Button>
      </header>
      <fieldset disabled={!!busy} className="min-w-0 space-y-3">
        <div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-[2fr_1fr_1fr] sm:gap-4">
          <label className="col-span-2 grid min-w-0 gap-1 text-sm font-medium sm:col-span-1">
            Plant
            <select
              className={control}
              value={plant}
              onChange={(e) => setSelectedPlantId(e.target.value === 'all' ? null : e.target.value)}
            >
              <option value="all">All permitted plants</option>
              {plants?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid min-w-0 gap-1 text-sm font-medium">
            From (PHT)
            <input
              className={control + ' px-1 sm:px-3'}
              type="date"
              value={from}
              onChange={(e) => {
                reset();
                setFrom(e.target.value);
              }}
            />
          </label>
          <label className="grid min-w-0 gap-1 text-sm font-medium">
            Through (PHT)
            <input
              className={control + ' px-1 sm:px-3'}
              type="date"
              value={to}
              onChange={(e) => {
                reset();
                setTo(e.target.value);
              }}
            />
          </label>
        </div>
        <div className="grid grid-cols-4 gap-1 text-sm sm:flex sm:items-center sm:gap-2">
          <span className="hidden text-muted-foreground sm:inline">Last</span>
          {PRESETS.map((p) => (
            <Button
              key={p.days}
              variant={from === day(p.days - 1) && to === day() ? 'secondary' : 'ghost'}
              className="h-11 px-1 text-xs sm:px-3 sm:text-sm"
              aria-label={'Last ' + p.days + ' days'}
              onClick={() => {
                reset();
                setFrom(day(p.days - 1));
                setTo(day());
              }}
            >
              {p.days === 365 ? '365 days' : p.days + ' days'}
            </Button>
          ))}
        </div>
        {!valid && (
          <p role="alert">
            {isLoading
              ? 'Loading plants…'
              : isError || !scope
                ? 'Plant unavailable. Check your selection.'
                : 'Choose a valid date range.'}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          {Object.entries(packages).map(([name, ids]) => (
            <Button
              key={name}
              aria-pressed={selected.length === ids.length && ids.every((id) => selected.includes(id))}
              className="h-11 aria-pressed:border-primary aria-pressed:text-primary"
              variant="outline"
              onClick={() => {
                choose(ids);
                setSearch('');
              }}
            >
              {name}
            </Button>
          ))}
        </div>
        <input
          type="search"
          className={control}
          placeholder="Find a report"
          aria-label="Find a report"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </fieldset>
      <div className="sticky top-14 z-10 flex flex-wrap items-center gap-2 border-y bg-background py-2">
        <Button
          className="min-h-11 px-3 sm:px-4"
          disabled={!valid || !selected.length || !!busy}
          onClick={() => run(ALL_TABLES.filter((t) => selected.includes(t.id)))}
        >
          {busy ? 'Preparing…' : 'Preview (' + selected.length + ')'}
        </Button>
        <Button
          variant="ghost"
          disabled={!!busy}
          className="h-11 px-2"
          onClick={() => choose(groups.flatMap((g) => g.tables.filter((t) => !disabled(t)).map((t) => t.id)))}
        >
          {search ? 'Select matches' : 'Select all'}
        </Button>
        {!!selected.length && (
          <Button variant="ghost" className="h-11 px-2" disabled={!!busy} onClick={() => choose([])}>
            Clear
          </Button>
        )}
      </div>
      <div ref={output} className="min-w-0 space-y-3 scroll-mt-48">
        {busy && <p role="status">Preparing {busy}…</p>}
        {!!failed.length && (
          <div role="alert" className="space-y-2 text-sm text-danger-text">
            {failed.map((f) => (
              <p key={f.table.id}>
                {f.table.label} · {f.message}
              </p>
            ))}
            <Button
              variant="outline"
              onClick={() =>
                run(
                  failed.map((f) => f.table),
                  true,
                )
              }
            >
              Retry failed reports
            </Button>
          </div>
        )}
        {!!results.length && (
          <section className="space-y-3" aria-label="Report preview">
            <h2 className="font-semibold">
              {scope} · {from} to {to}
            </h2>
            <p role="status" className="text-sm text-muted-foreground">
              Showing up to five rows. Downloads include all matching rows from ready reports.
            </p>
            <ReportPreview reports={results} />
          </section>
        )}
      </div>
      {!groups.length && <p>No matching reports. Try another search.</p>}
      {groups.map((g) => (
        <section key={g.label} className="space-y-2">
          <h2 className="font-semibold">{g.label}</h2>
          <div className="divide-y rounded-lg border bg-card">
            {g.tables.map((t) => (
              <label
                key={t.id}
                className="flex cursor-pointer items-center gap-4 px-4 py-3 hover:bg-muted has-[:checked]:bg-primary/5"
              >
                <input
                  type="checkbox"
                  className="size-5 shrink-0 accent-primary"
                  checked={selected.includes(t.id)}
                  disabled={!!busy || disabled(t)}
                  onChange={(e) =>
                    choose(e.target.checked ? [...selected, t.id] : selected.filter((id) => id !== t.id))
                  }
                />
                <span className="text-sm font-medium">
                  {t.label}
                  <span className="block text-sm font-normal text-muted-foreground">
                    {disabled(t) ? 'Available only across all permitted plants.' : t.description}
                    {t.id === 'chemical_prices'
                      ? ' · Shared across plants'
                      : t.id === 'chemical_inventory'
                        ? ' · Current snapshot, independent of dates'
                        : ''}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </section>
      ))}
      <ExportROPlantLogsDialog
        open={extract}
        onOpenChange={setExtract}
        defaultPlantId={plant === 'all' ? null : plant}
        defaultDateFrom={from}
        defaultDateTo={to}
      />
    </div>
  );
}
