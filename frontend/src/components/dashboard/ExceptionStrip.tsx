import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AlertOctagon, AlertTriangle, ArrowRight, CheckCircle2, ClipboardCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAlertStore, type PlantAlert } from '@/store/alertStore';
import { selectAttentionAlerts } from '@/hooks/useAlertBadge';
import { usePlants } from '@/hooks/usePlants';
import { resolveProblemLink } from '@/features/notifications/lib/notificationNavigation';

export interface ExceptionStripProps {
  /** Authoritative D5 plant scope. Empty array renders nothing. */
  plantIds: string[];
  /** Open incident count for the current plant scope. */
  openIncidentCount?: number;
  /** Called with a resolved deep-link route when an operator taps an alert card. */
  onNavigateProblem?: (path: string) => void;
}

const MAX_CARDS = 4;

export function ExceptionStrip({
  plantIds,
  openIncidentCount = 0,
  onNavigateProblem,
}: ExceptionStripProps) {
  const { data: plants } = usePlants();
  const plantAlerts = useAlertStore((s) => s.plantAlerts);
  const alertsReady = useAlertStore((s) => s.alertsReady);
  const snoozeMap = useAlertStore((s) => s.snoozeMap);
  const serverStatusByKey = useAlertStore((s) => s.serverStatusByKey);

  const plantNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of plants ?? []) {
      map.set(p.id, p.name);
    }
    return map;
  }, [plants]);

  const scopedAlerts = useMemo<PlantAlert[]>(() => {
    if (!plantIds.length) return [];
    const allowed = new Set(plantIds);
    const attention = selectAttentionAlerts(plantAlerts, snoozeMap, serverStatusByKey);
    return attention
      .filter((a) => !a.plantId || allowed.has(a.plantId))
      .sort((a, b) => {
        const rankA = a.severity === 'critical' ? 0 : 1;
        const rankB = b.severity === 'critical' ? 0 : 1;
        if (rankA !== rankB) return rankA - rankB;
        return b.timestamp - a.timestamp;
      });
  }, [plantIds, plantAlerts, snoozeMap, serverStatusByKey]);

  // Strict D5 & readiness gates: never show "nominal" before initial check or without plants.
  if (!plantIds.length || !alertsReady) return null;

  if (scopedAlerts.length === 0 && openIncidentCount === 0) {
    return (
      <div
        role="status"
        data-testid="exception-strip-nominal"
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5 text-xs"
      >
        <div className="flex items-center gap-2 min-w-0">
          <CheckCircle2 className="h-4 w-4 text-ok-text shrink-0" aria-hidden="true" />
          <span className="font-semibold text-foreground">All assigned systems nominal</span>
          <span className="text-muted-foreground tabular-nums">
            · {plantIds.length} {plantIds.length === 1 ? 'plant' : 'plants'} monitored
          </span>
        </div>
        <Link
          to="/alerts"
          className="inline-flex min-h-8 items-center gap-1 font-medium text-primary hover:underline shrink-0"
        >
          <span>Alert log</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    );
  }

  const criticalCount = scopedAlerts.filter((a) => a.severity === 'critical').length;
  const warningCount = scopedAlerts.filter((a) => a.severity === 'warning').length;
  const topAlerts = scopedAlerts.slice(0, MAX_CARDS);
  const remaining = Math.max(0, scopedAlerts.length - topAlerts.length);
  const hasCritical = criticalCount > 0;

  return (
    <section
      aria-label="Active exceptions and alarms"
      data-testid="exception-strip-active"
      className={cn(
        'rounded-lg border p-3 space-y-2.5',
        hasCritical
          ? 'border-danger/50 bg-danger-soft/20'
          : 'border-warn/50 bg-warn-soft/20',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {hasCritical ? (
            <AlertOctagon className="h-4 w-4 text-danger-text shrink-0" aria-hidden="true" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-warn-text shrink-0" aria-hidden="true" />
          )}
          <span className="font-semibold text-foreground">Needs attention</span>
          {criticalCount > 0 && (
            <span className="inline-flex items-center rounded border border-danger/40 bg-background px-1.5 py-0.5 text-xs font-semibold text-danger-text tabular-nums">
              {criticalCount} critical
            </span>
          )}
          {warningCount > 0 && (
            <span className="inline-flex items-center rounded border border-warn/40 bg-background px-1.5 py-0.5 text-xs font-semibold text-warn-text tabular-nums">
              {warningCount} warning
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
          {openIncidentCount > 0 && (
            <Link
              to="/incidents"
              className="inline-flex min-h-8 items-center gap-1 text-foreground hover:text-primary hover:underline tabular-nums"
            >
              <ClipboardCheck className="h-3.5 w-3.5 text-warn-text shrink-0" aria-hidden="true" />
              <span>
                {openIncidentCount} open {openIncidentCount === 1 ? 'incident' : 'incidents'}
              </span>
            </Link>
          )}
          <Link
            to="/alerts"
            className="inline-flex min-h-8 items-center gap-1 text-primary hover:underline shrink-0 tabular-nums"
          >
            <span>
              {remaining > 0 ? `View all ${scopedAlerts.length}` : 'Open alerts'}
            </span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {topAlerts.length > 0 && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {topAlerts.map((alert) => {
            const isCritical = alert.severity === 'critical';
            const target =
              resolveProblemLink({
                linkPath: alert.linkPath,
                plantId: alert.plantId || null,
                source: alert.source,
              }) ?? '/alerts';
            const plantLabel = alert.plantId ? plantNameById.get(alert.plantId) : undefined;

            return (
              <button
                key={alert.id}
                type="button"
                onClick={() => onNavigateProblem?.(target)}
                className={cn(
                  'group flex min-h-10 w-full flex-col justify-between gap-1.5 rounded-md border bg-card p-2.5 text-left transition-colors cursor-pointer',
                  isCritical
                    ? 'border-danger/40 hover:border-danger'
                    : 'border-warn/40 hover:border-warn',
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 text-xs font-semibold leading-tight',
                      isCritical ? 'text-danger-text' : 'text-warn-text',
                    )}
                  >
                    {isCritical ? (
                      <AlertOctagon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span className="line-clamp-1">{alert.title}</span>
                  </span>
                  <ArrowRight
                    className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                    aria-hidden="true"
                  />
                </div>
                <p className="line-clamp-1 text-xs text-muted-foreground">
                  {alert.description}
                </p>
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="truncate font-medium">
                    {plantLabel ?? alert.source}
                  </span>
                  <span className="shrink-0 font-medium text-primary">Fix →</span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
