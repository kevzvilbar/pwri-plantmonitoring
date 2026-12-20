import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock,
  RefreshCw,
  SquarePen,
  WifiOff,
  Wrench,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useVisiblePlants } from '@/hooks/useVisiblePlants';
import { usePlantStore } from '@/store/plantStore';
import { useAlertStore } from '@/store/alertStore';
import { selectAttentionAlerts } from '@/hooks/useAlertBadge';
import { resolveProblemLink, extractPlantIdFromPath } from '@/features/notifications/lib/notificationNavigation';
import { formatOperatorName } from '@/features/identity/operatorIdentity';
import { useIdentityGuardStore } from '@/features/identity/identityGuardStore';
import { getCurrentShift } from '@/lib/shifts';
import { Lamp } from '@/components/ui/Lamp';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { NoPlantsAssigned } from '@/components/NoPlantsAssigned';
import { cn } from '@/lib/utils';
import { useMyShiftSummary } from '../hooks/useMyShiftSummary';

function ShiftProgressRing({ pct }: { pct: number }) {
  const clamped = Math.max(0, Math.min(100, pct));
  const r = 34;
  const circumference = 2 * Math.PI * r;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <svg
      viewBox="0 0 80 80"
      className="h-20 w-20 shrink-0 -rotate-90"
      role="img"
      aria-label={`${clamped}% of shift tasks logged`}
    >
      <circle
        cx="40"
        cy="40"
        r={r}
        fill="none"
        stroke="hsl(var(--muted))"
        strokeWidth="7"
      />
      <circle
        cx="40"
        cy="40"
        r={r}
        fill="none"
        stroke={clamped === 100 ? 'hsl(var(--ok))' : 'hsl(var(--primary))'}
        strokeWidth="7"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        className="transition-[stroke-dashoffset] duration-300"
      />
    </svg>
  );
}

export default function MyShiftPage() {
  const navigate = useNavigate();
  const { user, profile, activeOperator } = useAuth();
  const selectedPlantId = usePlantStore((s) => s.selectedPlantId);
  const setSelectedPlantId = usePlantStore((s) => s.setSelectedPlantId);
  const activeOperatorId = usePlantStore((s) => s.activeOperatorId);
  const openSwitchSheet = useIdentityGuardStore((s) => s.openSwitchSheet);

  const { plants: allowedPlants, needsAssignment } = useVisiblePlants();
  const visiblePlants = useMemo(
    () =>
      selectedPlantId
        ? allowedPlants.filter((p) => p.id === selectedPlantId)
        : allowedPlants,
    [allowedPlants, selectedPlantId],
  );
  const plantIds = useMemo(() => visiblePlants.map((p) => p.id), [visiblePlants]);

  const shiftInfo = getCurrentShift();
  const currentOp = activeOperator ?? profile;
  const isOverride = Boolean(activeOperatorId && activeOperatorId !== user?.id);
  const plantTitle =
    selectedPlantId
      ? (visiblePlants[0]?.name ?? 'Assigned Plant')
      : visiblePlants.length === 1
        ? visiblePlants[0].name
        : `${visiblePlants.length} Assigned Plants`;

  const plantAlerts = useAlertStore((s) => s.plantAlerts);
  const snoozeMap = useAlertStore((s) => s.snoozeMap);
  const serverStatusByKey = useAlertStore((s) => s.serverStatusByKey);

  const scopedAlerts = useMemo(() => {
    const allowed = new Set(plantIds);
    return selectAttentionAlerts(plantAlerts, snoozeMap, serverStatusByKey)
      .filter((a) => !a.plantId || allowed.has(a.plantId))
      .sort((a, b) => {
        const ra = a.severity === 'critical' ? 0 : 1;
        const rb = b.severity === 'critical' ? 0 : 1;
        if (ra !== rb) return ra - rb;
        return b.timestamp - a.timestamp;
      });
  }, [plantIds, plantAlerts, snoozeMap, serverStatusByKey]);

  const summary = useMyShiftSummary(plantIds, selectedPlantId);

  if (needsAssignment) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <NoPlantsAssigned />
      </div>
    );
  }

  const criticalAlerts = scopedAlerts.filter((a) => a.severity === 'critical').length;
  const topAlert = scopedAlerts[0] ?? null;
  const dueTrains = summary.trains.filter((t) => !t.loggedThisHour);
  const logNowRoute = summary.progress.nextDue?.route ?? (
    summary.scopedDailyPlantId
      ? `/ro-trains?tab=pretreat-ro&plant=${encodeURIComponent(summary.scopedDailyPlantId)}`
      : '/ro-trains?tab=pretreat-ro'
  );

  const handleOpenTopAlert = () => {
    if (!topAlert) {
      navigate('/alerts');
      return;
    }
    const target =
      resolveProblemLink({
        linkPath: topAlert.linkPath,
        plantId: topAlert.plantId || null,
        source: topAlert.source,
      }) ?? '/alerts';
    const pid = extractPlantIdFromPath(target);
    if (pid) setSelectedPlantId(pid);
    navigate(target);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-6 animate-fade-in" data-testid="my-shift-page">
      {/* Identity & Shift Header Strip */}
      <header className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <Lamp tone={isOverride ? 'warn' : 'good'} size={8} />
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold text-foreground leading-tight">
              {formatOperatorName(currentOp)}
            </h1>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{shiftInfo.name}</span>
              <span>·</span>
              <span>{shiftInfo.timeRange}</span>
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={openSwitchSheet}
          className="min-h-10 px-3 text-xs font-medium shrink-0"
        >
          Switch operator
        </Button>
      </header>

      {/* Offline Queue Pill */}
      {summary.pendingOfflineCount > 0 && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-warn/50 bg-warn-soft/25 px-3.5 py-2 text-xs font-medium text-foreground tabular-nums"
        >
          <WifiOff className="h-4 w-4 text-warn-text shrink-0" aria-hidden="true" />
          <span>
            {summary.pendingOfflineCount} reading{summary.pendingOfflineCount === 1 ? '' : 's'} saved on this phone — will sync when online
          </span>
        </div>
      )}

      {/* Primary Shift Progress Hero */}
      {summary.isLoading ? (
        <section className="rounded-lg border border-border bg-card p-5 space-y-4">
          <div className="flex items-center gap-4">
            <Skeleton className="h-20 w-20 rounded-full shrink-0" />
            <div className="space-y-2 flex-1">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-9 w-24" />
              <Skeleton className="h-4 w-44" />
            </div>
          </div>
          <Skeleton className="h-12 w-full rounded-md" />
        </section>
      ) : summary.isError ? (
        <section className="rounded-lg border border-danger/40 bg-card p-5 flex items-center justify-between gap-3">
          <div className="text-sm text-foreground">
            Could not load shift progress. You can still open Hourly or Daily readings directly.
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void summary.refetch()}
            className="min-h-10 gap-1.5 shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry</span>
          </Button>
        </section>
      ) : (
        <section
          aria-label="Shift progress"
          className="rounded-lg border border-border bg-card p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center gap-4">
            <ShiftProgressRing pct={summary.progress.pct} />
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Logged this shift · {plantTitle}
              </p>
              <p className="text-3xl font-bold tracking-tight text-foreground tabular-nums leading-none">
                {summary.progress.completed} / {summary.progress.total}
              </p>
              {summary.progress.nextDue ? (
                <p className="text-sm font-medium text-foreground truncate pt-1">
                  Next due: <span className="text-primary">{summary.progress.nextDue.label}</span>
                </p>
              ) : (
                <p className="inline-flex items-center gap-1.5 text-sm font-medium text-ok-text pt-1">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>All caught up for this shift</span>
                </p>
              )}
            </div>
          </div>

          <Link
            to={logNowRoute}
            data-testid="my-shift-log-now"
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <span>{summary.progress.nextDue ? 'Log now' : 'Open hourly log'}</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Link
              to="/ro-trains?tab=pretreat-ro"
              className="flex min-h-10 items-center justify-center rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground hover:bg-muted"
            >
              Hourly RO
            </Link>
            <Link
              to="/operations"
              className="flex min-h-10 items-center justify-center rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground hover:bg-muted"
            >
              Daily Walk-List
            </Link>
            <Link
              to="/ro-trains?tab=activities"
              className="flex min-h-10 items-center justify-center rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground hover:bg-muted"
            >
              When Necessary
            </Link>
            <Link
              to="/ro-trains?tab=shift"
              className="flex min-h-10 items-center justify-center rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground hover:bg-muted"
            >
              Shift Ledger
            </Link>
          </div>
        </section>
      )}

      {/* Actionable Follow-up Rows */}
      <section aria-label="Follow-up items" className="rounded-lg border border-border bg-card divide-y divide-border">
        <button
          type="button"
          onClick={handleOpenTopAlert}
          className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-muted cursor-pointer"
        >
          <span className="flex items-center gap-3 min-w-0">
            <Lamp
              tone={criticalAlerts > 0 ? 'danger' : scopedAlerts.length > 0 ? 'warn' : 'good'}
              size={8}
            />
            <Bell className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block text-sm font-medium text-foreground truncate">
                {scopedAlerts.length > 0
                  ? `${scopedAlerts.length} active alert${scopedAlerts.length === 1 ? '' : 's'}`
                  : 'No active alerts'}
              </span>
              {topAlert && (
                <span className="block text-xs text-muted-foreground truncate">
                  {topAlert.title}
                </span>
              )}
            </span>
          </span>
          <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
        </button>

        {summary.hourlyGaps.length > 0 && (
          <Link
            to={`/ro-trains?tab=overview&log=1&plant=${encodeURIComponent(summary.hourlyGaps[0].plant_id)}&train=${encodeURIComponent(summary.hourlyGaps[0].train_id)}`}
            className="flex min-h-12 items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted"
          >
            <span className="flex items-center gap-3 min-w-0">
              <Lamp tone="warn" size={8} />
              <AlertTriangle className="h-4 w-4 text-warn-text shrink-0" aria-hidden="true" />
              <span className="text-sm font-medium text-foreground tabular-nums">
                {summary.hourlyGaps.length} unexplained hourly gap{summary.hourlyGaps.length === 1 ? '' : 's'}
              </span>
            </span>
            <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
          </Link>
        )}

        <Link
          to="/my-corrections"
          className="flex min-h-12 items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted"
        >
          <span className="flex items-center gap-3 min-w-0">
            <SquarePen className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block text-sm font-medium text-foreground">
                My Corrections
              </span>
              <span className="block text-xs text-muted-foreground tabular-nums">
                {summary.correctionCounts.total === 0
                  ? 'No requests submitted'
                  : `${summary.correctionCounts.decided} decided · ${summary.correctionCounts.pending} pending`}
              </span>
            </span>
          </span>
          <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
        </Link>

        <Link
          to="/maintenance"
          className="flex min-h-12 items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted"
        >
          <span className="flex items-center gap-3 min-w-0">
            <Wrench className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block text-sm font-medium text-foreground">
                PM Checklists
              </span>
              <span className="block text-xs text-muted-foreground tabular-nums">
                {summary.pmTotalCount === 0
                  ? 'No templates assigned'
                  : summary.pmDueCount === 0
                    ? `All ${summary.pmTotalCount} completed today`
                    : `${summary.pmDueCount} remaining today`}
              </span>
            </span>
          </span>
          <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
        </Link>
      </section>

      {/* Due RO Trains & Daily Walk-List Snapshot */}
      {(dueTrains.length > 0 || summary.dailySteps.length > 0) && (
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {dueTrains.length > 0 && (
            <div className="rounded-lg border border-border bg-card p-3.5 space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                RO trains due this hour ({dueTrains.length})
              </h2>
              <div className="flex flex-wrap gap-2">
                {dueTrains.map((t) => (
                  <Link
                    key={t.id}
                    to={`/ro-trains?tab=pretreat-ro&plant=${encodeURIComponent(t.plantId)}&train=${encodeURIComponent(t.id)}`}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-warn/50 bg-warn-soft/20 px-3 text-xs font-semibold text-foreground hover:bg-warn-soft/40"
                  >
                    <Lamp tone="warn" size={6} />
                    <span>{t.label}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {summary.dailySteps.length > 0 && (
            <div className="rounded-lg border border-border bg-card p-3.5 space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <ClipboardCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Daily walk-list</span>
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {summary.dailySteps.map((step) => (
                  <Link
                    key={step.key}
                    to={
                      summary.scopedDailyPlantId
                        ? `${step.route}&plant=${encodeURIComponent(summary.scopedDailyPlantId)}`
                        : step.route
                    }
                    className={cn(
                      'inline-flex min-h-9 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium tabular-nums transition-colors',
                      step.done
                        ? 'border-border bg-muted/40 text-ok-text'
                        : 'border-border bg-background text-foreground hover:bg-muted',
                    )}
                  >
                    <span>{step.label}</span>
                    <span className="text-muted-foreground">{step.detail}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Calm Reference Link to full telemetry Dashboard */}
      <div className="flex justify-center pt-1">
        <Link
          to="/?view=pulse"
          className="inline-flex min-h-10 items-center gap-1.5 text-xs font-medium text-primary hover:underline"
        >
          <span>Open Plant Status (Dashboard)</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
