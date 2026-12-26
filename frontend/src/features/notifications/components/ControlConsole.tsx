import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
interface ControlConsoleProps {
  activeView: 'active' | 'logs';
  setActiveView: (view: 'active' | 'logs') => void;
  tierFilter: string;
  setTierFilter: (tier: 'all' | 'critical' | 'warning' | 'info') => void;
  /** P3-3: Active / Acknowledged / Snoozed / Resolved. */
  statusFilter: string;
  setStatusFilter: (status: 'all' | 'active' | 'acknowledged' | 'snoozed' | 'resolved') => void;
  targetCount: number;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  plantAlertsLength: number;
  criticalCount: number;
  warningCount: number;
  infoCount: number;
  unreadLogsCount: number;
  notifsLength: number;
  /** P3-5: how many alerts a bulk snooze would actually touch. */
  snoozableCount: number;
  onSnoozeAll: () => void;
  onAcknowledgeAll: () => void;
  onResolveAll: () => void;
  onMarkAllRead: () => void;
}

export function ControlConsole(p: ControlConsoleProps) {
  const alerts = p.activeView === 'active';
  const control = 'min-h-11 min-w-0 rounded-md border bg-background px-3 text-sm';
  return (
    <section aria-label="Filter and manage alerts" className="rounded-lg border bg-card text-sm">
      <div className="flex flex-wrap gap-x-5 border-b px-4">
        {(['active', 'logs'] as const).map((view) => (
          <button
            key={view}
            type="button"
            aria-pressed={view === p.activeView}
            className="min-h-11 border-b-2 border-transparent font-medium aria-pressed:border-primary aria-pressed:text-primary"
            onClick={() => {
              p.setActiveView(view);
              p.setTierFilter('all');
              p.setSearchQuery('');
            }}
          >
            {view === 'active'
              ? `Plant alerts · ${p.plantAlertsLength} active`
              : `Activity log · ${p.notifsLength}`}
          </button>
        ))}
      </div>
      <div className="grid gap-2 p-3 sm:grid-cols-[1fr_auto_auto]">
        <Input
          type="search"
          aria-label="Search alerts and logs"
          placeholder={alerts ? 'Search plant, equipment or alert' : 'Search activity log'}
          className="h-11"
          value={p.searchQuery}
          onChange={(e) => p.setSearchQuery(e.target.value)}
        />
        <select
          className={control}
          aria-label="Severity"
          value={p.tierFilter}
          onChange={(e) => p.setTierFilter(e.target.value as Parameters<typeof p.setTierFilter>[0])}
        >
          <option value="all">All severities</option>
          <option value="critical">Critical</option>
          <option value="warning">Warning</option>
          <option value="info">Information</option>
        </select>
        {alerts && (
          <select
            className={control}
            aria-label="Alert status"
            value={p.statusFilter}
            onChange={(e) => p.setStatusFilter(e.target.value as Parameters<typeof p.setStatusFilter>[0])}
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="acknowledged">Acknowledged</option>
            <option value="snoozed">Snoozed</option>
            <option value="resolved">Resolved</option>
          </select>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-4 py-2">
        {alerts ? (
          <>
            <span className="mr-auto text-muted-foreground tabular-nums">
              Active in selection · {p.criticalCount} critical · {p.warningCount} warning · {p.infoCount} info
            </span>
            {p.targetCount > 0 && (
              <details className="basis-full">
                <summary className="cursor-pointer py-3 font-medium text-primary">
                  Manage {p.targetCount} matching active {p.targetCount === 1 ? 'alert' : 'alerts'}
                </summary>
                <div className="flex flex-wrap gap-2 pb-2">
                  <Button variant="outline" className="min-h-11" onClick={p.onAcknowledgeAll}>
                    Acknowledge ({p.targetCount})
                  </Button>
                  <Button
                    variant="outline"
                    className="min-h-11"
                    disabled={!p.snoozableCount}
                    onClick={p.onSnoozeAll}
                  >
                    Snooze 1 hour ({p.snoozableCount})
                  </Button>
                  <Button variant="outline" className="min-h-11" onClick={p.onResolveAll}>
                    Resolve ({p.targetCount})
                  </Button>
                </div>
              </details>
            )}
          </>
        ) : (
          <Button
            variant="ghost"
            className="min-h-11"
            disabled={!p.unreadLogsCount}
            onClick={p.onMarkAllRead}
          >
            Mark matching logs read ({p.unreadLogsCount})
          </Button>
        )}
      </div>
    </section>
  );
}
