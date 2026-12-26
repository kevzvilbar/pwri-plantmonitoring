import { Card } from '@/components/ui/card';
import { Signal } from '@/components/ui/Signal';
import { getAlertIcon, sevTier } from '../lib/constants';
import { alertStatusLine } from '../lib/alertStatusLine';
import { resolveProblemLink } from '../lib/notificationNavigation';

interface ActiveAlertsListProps {
  filteredPlantAlerts: any[];
  plantNameById: Map<string, string>;
  /** user id → display name, for the "Acknowledged by X · 14:02" line (P3-3). */
  actorNames: Map<string, string>;
  onNavigate: (path: string) => void;
  onSnooze: (id: string, ms: number) => void;
  onAcknowledge: (id: string) => void;
  onResolve: (id: string) => void;
}

export function ActiveAlertsList({
  filteredPlantAlerts, plantNameById, actorNames, onNavigate, onSnooze, onAcknowledge, onResolve,
}: ActiveAlertsListProps) {
  if (filteredPlantAlerts.length > 0) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {filteredPlantAlerts.map((alert) => {
          const Icon = getAlertIcon(alert);
          const plantName = plantNameById.get(alert.plantId);
          const tier = sevTier(alert.severity);
          const resolvedLink = resolveProblemLink({
            linkPath: alert.linkPath,
            plantId: alert.plantId,
            source: alert.source,
          });

          return (
            <Signal
              key={alert.id}
              variant="card"
              tone={tier}
              title={alert.title}
              description={alert.description}
              icon={Icon}
              plantName={plantName}
              source={alert.source}
              timestamp={alert.timestamp}
              // P3-3: who handled it and when. Renders nothing while active.
              statusLine={alertStatusLine(alert, actorNames) ?? undefined}
              linkPath={resolvedLink ?? undefined}
              onNavigate={(path) => onNavigate(path)}
              onSnooze={(ms) => onSnooze(alert.id, ms)}
              onAcknowledge={() => onAcknowledge(alert.id)}
              onResolve={() => onResolve(alert.id)}
              // P3-6: no onDismiss. "Dismiss" was a silent 5-minute snooze
              // under a name that read like a delete; acknowledge/resolve are
              // the honest vocabulary now.
            />
          );
        })}
      </div>
    );
  }

  return (
    <Card className="rounded-lg px-4 py-10 text-center" role="status">
      <h4 className="text-sm font-medium">No alerts match these filters</h4>
      <p className="mt-1 text-sm text-muted-foreground">Try another status, severity or search term.</p>
    </Card>
  );
}
