import { useFleetStatus } from '@/hooks/useFleetStatus';
import { TrendBadge } from './StatCard';
import { fmtNum } from '@/lib/calculations';
import { useNow } from '@/hooks/useNow';
import { describeFreshness } from '@/shared/freshness';
import { fmtDate } from '@/shared/format';
import { Button } from '@/components/ui/button';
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
  const now = useNow(30_000);
  const freshness = describeFreshness(lastReadingAt ?? null, now.getTime());
  const { counts } = useFleetStatus(plantIds);
  const metrics = [
    ['Production today', production == null ? '—' : fmtNum(production), 'm³'],
    ['Raw water', rawWaterVol == null ? '—' : fmtNum(rawWaterVol), 'm³'],
    ['RO recovery', recovery == null ? '—' : recovery.toFixed(1), '%'],
    ['Specific energy', specificPower == null ? '—' : specificPower.toFixed(2), 'kWh/m³'],
  ];
  return (
    <section aria-label="Plant overview">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Plant overview</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {selectedPlantName} · {fmtDate(now)}
          </p>
        </div>
        <div className="flex items-center gap-4">
          {openIncidentCount > 0 && (
            <button
              type="button"
              className="text-sm font-medium text-danger-text underline"
              onClick={onViewIncidents}
            >
              {openIncidentCount} open incident{openIncidentCount > 1 ? 's' : ''}
            </button>
          )}
          <Button variant="outline" onClick={onOpenDowntime}>
            Downtime log
          </Button>
        </div>
      </div>
      <div className="relative overflow-hidden rounded-lg border bg-card">
        <dl className="metric-band">
          {metrics.map(([name, value, unit], i) => (
            <div key={name}>
              <dt className="flex flex-wrap gap-2 items-center">
                {name}
                {i === 0 && dProduction != null && <TrendBadge delta={dProduction} />}
              </dt>
              <dd>
                <Readout
                  value={value}
                  unit={unit}
                  size="lg"
                  unitClassName="block !ml-0 leading-5 sm:inline-block sm:!ml-1 whitespace-nowrap"
                />
              </dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t px-5 py-3 text-xs text-muted-foreground">
          <span>
            {plantIds.length > 1
              ? `${counts.online} of ${plantIds.length} plants with meter readings in the last 2 hours · `
              : ''}
            Manila time
          </span>
          <span className={freshness.tone === 'stale' ? 'text-danger-text font-medium' : ''}>
            Latest reading · {freshness.label}
          </span>
        </div>
      </div>
    </section>
  );
}
