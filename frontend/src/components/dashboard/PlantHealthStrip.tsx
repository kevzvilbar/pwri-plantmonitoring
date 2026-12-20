import { useMemo } from 'react';
import { usePlants } from '@/hooks/usePlants';
import { formatDistanceToNow } from 'date-fns';
import { cn } from '@/lib/utils';
import { Activity, AlertTriangle } from 'lucide-react';

import { Lamp, type LampTone } from '@/components/ui/Lamp';
import { useFleetStatus, type FleetStatus } from '@/hooks/useFleetStatus';
import { useAlertStore } from '@/store/alertStore';
import { selectAttentionAlerts } from '@/hooks/useAlertBadge';

function statusToLampTone(status: FleetStatus): LampTone {
  switch (status) {
    case 'online':  return 'good';
    case 'stale':   return 'warn';
    case 'offline': return 'muted';
  }
}

interface Props {
  /**
   * Plant IDs to show: what the user may see (D5), narrowed by the global
   * picker. Authoritative — an empty list shows nothing, never "all plants".
   */
  plantIds: string[];
  onSelectPlant?: (plantId: string) => void;
}

export function PlantHealthStrip({ plantIds, onSelectPlant }: Props) {
  const { data: plants } = usePlants();
  // Shared snapshot with the Hero lamps: wells ∪ locators, one query key.
  const { lastByPlant, statusOf } = useFleetStatus(plantIds);

  const plantAlerts = useAlertStore((s) => s.plantAlerts);
  const snoozeMap = useAlertStore((s) => s.snoozeMap);
  const serverStatusByKey = useAlertStore((s) => s.serverStatusByKey);

  const alertCountsByPlant = useMemo(() => {
    const counts = new Map<string, { total: number; critical: number }>();
    const attention = selectAttentionAlerts(plantAlerts, snoozeMap, serverStatusByKey);
    for (const a of attention) {
      if (!a.plantId) continue;
      const cur = counts.get(a.plantId) ?? { total: 0, critical: 0 };
      cur.total += 1;
      if (a.severity === 'critical') cur.critical += 1;
      counts.set(a.plantId, cur);
    }
    return counts;
  }, [plantAlerts, snoozeMap, serverStatusByKey]);

  const visiblePlants = useMemo(
    () => (plants ?? []).filter((p) => plantIds.includes(p.id)),
    [plants, plantIds],
  );

  if (!visiblePlants.length) return null;

  return (
    <section
      className="space-y-1.5"
      aria-label="Per-plant status strip"
    >
      <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
        <Activity className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
        <span>Fleet Matrix</span>
        <span className="font-normal normal-case tracking-normal tabular-nums">
          ({visiblePlants.length})
        </span>
      </div>

      <div className="flex items-stretch gap-2 overflow-x-auto pb-1 sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible sm:pb-0">
        {visiblePlants.map((plant) => {
          const lastDt = lastByPlant[plant.id] ?? null;
          const status = statusOf(plant.id);
          const shortName = plant.name.split(' ')[0];
          const alertInfo = alertCountsByPlant.get(plant.id);
          const alertTotal = alertInfo?.total ?? 0;
          const hasCritical = (alertInfo?.critical ?? 0) > 0;

          return (
            <button
              key={plant.id}
              type="button"
              onClick={() => onSelectPlant?.(plant.id)}
              className={cn(
                'flex min-h-10 min-w-[168px] sm:min-w-0 items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors cursor-pointer shrink-0',
                status === 'online' && 'bg-card border-border text-foreground hover:border-primary/60',
                status === 'stale' && 'bg-warn-soft/20 border-warn/50 text-foreground hover:border-warn',
                status === 'offline' && 'bg-muted/40 border-border text-muted-foreground hover:border-border',
              )}
              title={`${plant.name} · Last reading: ${lastDt ? new Date(lastDt).toLocaleString() : 'none'}`}
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2 font-semibold text-foreground">
                  <Lamp tone={statusToLampTone(status)} pulse={false} size={7} />
                  <span className="truncate">{shortName}</span>
                </div>
                <div className="truncate text-xs tabular-nums text-muted-foreground">
                  {lastDt
                    ? `${formatDistanceToNow(new Date(lastDt), { addSuffix: false })} ago`
                    : 'Offline'}
                </div>
              </div>

              {alertTotal > 0 ? (
                <span
                  className={cn(
                    'inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-xs font-semibold tabular-nums',
                    hasCritical
                      ? 'border-danger/40 bg-danger-soft/40 text-danger-text'
                      : 'border-warn/40 bg-warn-soft/40 text-warn-text',
                  )}
                  aria-label={`${alertTotal} open ${alertTotal === 1 ? 'alert' : 'alerts'}`}
                >
                  <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>{alertTotal}</span>
                </span>
              ) : (
                <span
                  className={cn(
                    'shrink-0 text-xs font-medium',
                    status === 'online'
                      ? 'text-ok-text'
                      : status === 'stale'
                        ? 'text-warn-text'
                        : 'text-muted-foreground',
                  )}
                >
                  {status === 'online' ? 'Live' : status === 'stale' ? 'Stale' : 'Idle'}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
