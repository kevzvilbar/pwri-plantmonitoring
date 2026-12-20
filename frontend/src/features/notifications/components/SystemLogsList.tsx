import { Card } from '@/components/ui/card';
import { Activity, FileText } from 'lucide-react';
import { Signal } from '@/components/ui/Signal';
import { sevTier, type Notification } from '../lib/constants';
import { resolveProblemLink } from '../lib/notificationNavigation';

interface SystemLogsListProps {
  filteredLogs: Notification[];
  onNavigate: (path: string) => void;
  onRead?: (id: string) => void;
  onDelete: (id: string) => void;
}

export function SystemLogsList({ filteredLogs, onNavigate, onRead, onDelete }: SystemLogsListProps) {
  if (filteredLogs.length > 0) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {filteredLogs.map((n) => {
          const tier = sevTier(n.severity);
          const resolvedLink = resolveProblemLink({
            linkPath: n.link_path,
            plantId: n.plant_id,
            alertType: n.alert_type,
          });
          return (
            <Signal
              key={n.id}
              variant="card"
              tone={tier}
              title={n.title}
              description={n.message ?? undefined}
              icon={Activity}
              timestamp={n.created_at}
              linkPath={resolvedLink ?? undefined}
              onNavigate={(path) => {
                if (!n.read) onRead?.(n.id);
                onNavigate(path);
              }}
              onDismiss={() => onDelete(n.id)}
            />
          );
        })}
      </div>
    );
  }

  return (
    <Card className="py-14 text-center space-y-3 rounded-2xl border-dashed">
      <div className="h-12 w-12 rounded-full bg-muted text-muted-foreground flex items-center justify-center mx-auto">
        <FileText className="h-6 w-6" />
      </div>
      <div className="space-y-1">
        <h4 className="text-sm font-bold text-foreground">No system logs found</h4>
        <p className="text-xs text-muted-foreground max-w-sm mx-auto">
          No historical workflow notifications match your filter query.
        </p>
      </div>
    </Card>
  );
}
