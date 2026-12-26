import { Button } from '@/components/ui/button';
import { fmtNum } from '@/lib/calculations';
import { DeleteEntityMenu } from '@/components/DeleteEntityMenu';
import { describeFreshness } from '@/shared/freshness';
import { useNow } from '@/hooks/useNow';

function plantHealthScore(
  wells: { active: number; total: number },
  locators: { active: number; total: number },
  trains: { active: number; total: number },
) {
  const scores: number[] = [];
  if (wells.total > 0) scores.push(Math.round((wells.active / wells.total) * 100));
  if (locators.total > 0) scores.push(Math.round((locators.active / locators.total) * 100));
  if (trains.total > 0) scores.push(Math.round((trains.active / trains.total) * 100));
  if (scores.length === 0) return 0;
  return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
}

export type PlantCardProps = {
  plant: any;
  summaryCounts: any;
  lastReadingAt?: Date | null;
  index: number;
  onNavigate: (path: string) => void;
  onInspect: (plant: any) => void;
  isManager: boolean;
};

export function PlantCard({
  plant,
  summaryCounts,
  lastReadingAt,
  onNavigate,
  onInspect,
  isManager,
}: PlantCardProps) {
  const now = useNow(30_000);
  const freshness = describeFreshness(lastReadingAt, now.getTime());
  const wells = summaryCounts?.wells?.[plant.id] ?? { active: 0, total: 0 };
  const locators = summaryCounts?.locators?.[plant.id] ?? { active: 0, total: 0 };
  const trains = summaryCounts?.trains?.[plant.id] ?? { active: 0, total: 0 };
  const isActive = plant.status === 'Active';
  const score = plantHealthScore(wells, locators, trains);

  const entries = [
    ['Wells', wells],
    ['Locators', locators],
    ['RO trains', trains],
  ] as const;
  return (
    <article
      data-testid={`plant-card-${plant.id}`}
      className="grid min-w-0 items-center gap-4 border-b bg-card p-4 last:border-b-0 xl:grid-cols-[minmax(12rem,1fr)_minmax(22rem,1.2fr)_auto]"
    >
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <button
          type="button"
          onClick={() => onNavigate('/plants/' + plant.id)}
          className="min-h-11 w-full text-left text-base font-semibold text-primary hover:underline"
        >
          {plant.name}
        </button>
        {plant.address && <p className="text-sm text-muted-foreground">{plant.address}</p>}
        <p className="mt-1 text-xs text-muted-foreground">
          {plant.status} ·{' '}
          {plant.design_capacity_m3 != null
            ? fmtNum(plant.design_capacity_m3) + ' MLD'
            : 'Capacity unavailable'}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">{freshness.tone !== 'unknown' && 'Latest reading · '}{freshness.label}</p>
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {entries.map(([name, counts]) => (
          <div key={name}>
            <dt className="text-xs text-muted-foreground">{name}</dt>
            <dd className="mt-1 font-medium tabular-nums">
              {summaryCounts ? counts.active + ' / ' + counts.total : '—'}
            </dd>
          </div>
        ))}
        <div>
          <dt className="text-xs text-muted-foreground">Health</dt>
          <dd className="mt-1 font-medium tabular-nums">
            {summaryCounts && entries.some(([, c]) => c.total) ? score + '%' : '—'}
          </dd>
        </div>
      </dl>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          className="min-h-11"
          variant="outline"
          aria-label={'Inspect ' + plant.name}
          onClick={() => onInspect(plant)}
        >
          Inspect
        </Button>
        {isManager && (
          <DeleteEntityMenu
            kind="plant"
            id={plant.id}
            label={plant.name}
            canSoftDelete={isActive}
            canHardDelete
            invalidateKeys={[['plants']]}
            compact
          />
        )}
      </div>
    </article>
  );
}
