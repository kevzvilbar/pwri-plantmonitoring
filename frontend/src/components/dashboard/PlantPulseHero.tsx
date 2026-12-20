import { useMemo } from 'react';
import { TrendBadge } from './StatCard';
import { fmtNum } from '@/lib/calculations';
import { usePlants } from '@/hooks/usePlants';
import { useFleetStatus } from '@/hooks/useFleetStatus';
import { useNow } from '@/hooks/useNow';
import { describeFreshness } from '@/shared/freshness';
import { format } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Lamp } from '@/components/ui/Lamp';
import { Readout } from '@/components/ui/Readout';

interface PlantPulseHeroProps {
  plantIds: string[];
  selectedPlantName: string;
  openIncidentCount?: number;
  /** Timestamp of the latest known reading. Pass `null` when unknown. */
  lastReadingAt?: Date | null;
  production: number | null;
  dProduction: number | null;
  rawWaterVol?: number | null;
  recovery?: number | null;
  specificPower?: number | null;
  chartData?: any[];
  onOpenDowntime: () => void;
  onSelectPlant?: (plantId: string) => void;
  onViewIncidents?: () => void;
}

export function PlantPulseHero({
  plantIds,
  selectedPlantName,
  openIncidentCount = 0,
  lastReadingAt,
  production,
  dProduction,
  rawWaterVol,
  recovery,
  specificPower,
  chartData,
  onOpenDowntime,
  onSelectPlant,
  onViewIncidents,
}: PlantPulseHeroProps) {
  const { data: plants } = usePlants();
  const now = useNow(30_000);
  const freshness = describeFreshness(lastReadingAt ?? null, now.getTime());
  // Filtered plant list (kept for onSelectPlant drill-down below).
  // Memoized so the fleet hook receives a referentially stable id array
  // (its TanStack key is derived from the joined ids).
  // `plantIds` is authoritative (D5): an empty list means no plants, not "all"
  // — otherwise a user with no visible plants would see every plant's status.
  const activePlants = useMemo(
    () => (plants ?? []).filter((p) => plantIds.includes(p.id)),
    [plants, plantIds],
  );

  const heroPlantIds = useMemo(
    () => (activePlants.length ? activePlants.map((p) => p.id) : plantIds),
    [activePlants, plantIds],
  );

  // Single shared fleet snapshot (wells ∪ locators) — same data the
  // PlantHealthStrip chips render, so hero lamps can never disagree.
  const { counts: fleetCounts } = useFleetStatus(heroPlantIds);

  const metrics = [
    ['Production today', production == null ? '—' : fmtNum(production), 'm³'],
    ['Raw water', rawWaterVol == null ? '—' : fmtNum(rawWaterVol), 'm³'],
    ['RO recovery', recovery == null ? '—' : recovery.toFixed(1), '%'],
    ['Specific energy', specificPower == null ? '—' : specificPower.toFixed(2), 'kWh/m³'],
  ];
  return (
    <section aria-label="Plant overview">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h1>Plant overview</h1>
          <p className="text-sm text-muted-foreground mt-1">{selectedPlantName} · {format(now, 'EEE, d MMM yyyy')}</p>
        </div>
        <div className="flex items-center gap-4">
          {openIncidentCount > 0 && <button type="button" className="text-sm font-medium text-danger-text underline"
            onClick={onViewIncidents}>{openIncidentCount} open incident{openIncidentCount > 1 ? 's' : ''}</button>}
          <Button variant="outline" onClick={onOpenDowntime}>Downtime log</Button>
        </div>
      </div>
      <div className="relative overflow-hidden rounded-lg border bg-card hero-arrival">
        <dl className="metric-band">
          {metrics.map(([name, value, unit], i) => <div key={name}>
            <dt className="flex flex-wrap gap-2 items-center">{name}
              {i === 0 && dProduction != null && <TrendBadge delta={dProduction} />}
            </dt>
            <dd>
              <Readout value={value} unit={unit} size="lg" tick />
            </dd>
          </div>)}
        </dl>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t px-5 py-3 text-xs text-muted-foreground">
          <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span>Wells and locators</span>
            <span className="inline-flex items-center gap-1 tabular-nums"><Lamp tone="good" size={6} />{fleetCounts.online} online</span>
            <span className="inline-flex items-center gap-1 tabular-nums"><Lamp tone="warn" size={6} />{fleetCounts.stale} stale</span>
            <span className="inline-flex items-center gap-1 tabular-nums"><Lamp tone="muted" size={6} />{fleetCounts.offline} offline</span>
          </span>
          <span className={freshness.tone === 'stale' ? 'text-danger-text font-medium' : ''}>Latest reading · {freshness.label}</span>
        </div>
      </div>
    </section>
  );
}
