import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useVisiblePlants } from '@/hooks/useVisiblePlants';
import { usePlantStore } from '@/store/plantStore';
import { useAlertStore } from '@/store/alertStore';
import { selectAttentionAlerts } from '@/hooks/useAlertBadge';
import { resolveProblemLink, extractPlantIdFromPath } from '@/features/notifications/lib/notificationNavigation';
import { formatOperatorName } from '@/features/identity/operatorIdentity';
import { useIdentityGuardStore } from '@/features/identity/identityGuardStore';
import { getCurrentShift } from '@/lib/shifts';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { NoPlantsAssigned } from '@/components/NoPlantsAssigned';
import { cn } from '@/lib/utils';
import { useMyShiftSummary } from '../hooks/useMyShiftSummary';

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

  const next = summary.progress.nextDue;
  const dailyDone = summary.dailySteps.filter(step => step.done).length;
  const plantQuery = summary.scopedDailyPlantId ? '&plant=' + encodeURIComponent(summary.scopedDailyPlantId) : '';
  const hourly = '/ro-trains?tab=pretreat-ro' + plantQuery;
  const daily = summary.scopedDailyPlantId ? '/operations?plant=' + encodeURIComponent(summary.scopedDailyPlantId) : '/operations';
  const alerts = (
    <button type="button" onClick={handleOpenTopAlert}
      className={cn('flex w-full items-center justify-between gap-4 px-4 py-3 text-left text-sm hover:bg-muted',
        criticalAlerts > 0 && 'rounded-lg border border-destructive/40 bg-destructive/5')}>
      <span className="min-w-0">
        <span className="block font-semibold">
          {scopedAlerts.length ? scopedAlerts.length + (scopedAlerts.length === 1 ? ' active alert' : ' active alerts') : 'No active alerts'}
        </span>
        {topAlert && <span className="block break-words">{topAlert.title}</span>}
      </span>
      <span className={cn('shrink-0 font-medium', criticalAlerts ? 'text-destructive' : 'text-primary')}>
        {criticalAlerts ? criticalAlerts + ' critical' : 'View alerts'}
      </span>
    </button>
  );

  return (
    <div className="mx-auto max-w-4xl space-y-4 pb-6" data-testid="my-shift-page">
      <header className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h1 className="break-words font-semibold">{plantTitle}</h1>
          <p className="text-sm tabular-nums text-muted-foreground">{shiftInfo.name} · {shiftInfo.timeRange}</p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 border-y text-sm">
          <div className="py-2">
            <span className={isOverride ? 'text-warn-text' : 'text-muted-foreground'}>Recording as </span>
            <strong className="font-semibold">{formatOperatorName(currentOp)}</strong>
          </div>
          <button type="button" onClick={openSwitchSheet} className="min-h-11 font-medium text-primary hover:underline">Switch operator</button>
        </div>
      </header>

      {summary.pendingOfflineCount > 0 && (
        <p role="status" className="rounded-md border border-warn/40 bg-warn-soft/30 p-3 text-sm">
          {summary.pendingOfflineCount} pending sync on this phone
        </p>
      )}
      {criticalAlerts > 0 && alerts}

      {summary.isLoading ? (
        <div role="status" aria-label="Loading shift progress" className="space-y-4">
          <Skeleton className="h-28 rounded-lg" />
          <Skeleton className="h-48 rounded-lg" />
        </div>
      ) : summary.isError ? (
        <section role="alert" className="flex items-center justify-between gap-3 rounded-lg border bg-card p-4">
          <div className="text-sm">Could not load shift progress.
            <div className="flex gap-4 text-primary">
              <Link className="py-3" to={hourly}>Hourly RO</Link>
              <Link className="py-3" to={daily}>Daily checks</Link>
            </div>
          </div>
          <Button variant="outline" onClick={() => void summary.refetch()}>Retry</Button>
        </section>
      ) : (
        <section aria-label="Shift progress" className="overflow-hidden rounded-lg border bg-card">
          <div className="flex flex-col gap-4 border-b bg-primary/[.045] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div>
              <p className="text-sm font-medium text-muted-foreground">{next ? 'Next task' : 'Readings'}</p>
              <h2 className="mt-1 text-xl font-semibold tracking-tight">
                {next?.label ?? (summary.progress.total ? 'Current checks complete' : 'No checks scheduled')}
              </h2>
            </div>
            <Button asChild className="min-h-12 px-6 text-base">
              <Link to={logNowRoute} data-testid="my-shift-log-now">
                {!next ? 'Open hourly log' : next.kind === 'gap' ? 'Review gap' : next.kind === 'daily' ? 'Open daily check' : 'Log reading'}
              </Link>
            </Button>
          </div>
          <div className="grid divide-y sm:grid-cols-2 sm:divide-x sm:divide-y-0">
            <div className="p-4 sm:p-5">
              <CheckCount label="Hourly RO" to={hourly} done={summary.trains.length - dueTrains.length} total={summary.trains.length} />
              {summary.trains.map(t => (
                <Link key={t.id} className="shift-row" to={'/ro-trains?tab=' + (t.loggedThisHour ? 'overview&log=1' : 'pretreat-ro') +
                  '&plant=' + encodeURIComponent(t.plantId) + '&train=' + encodeURIComponent(t.id)}>
                  <span>{t.label}{visiblePlants.length > 1 && <small className="block text-muted-foreground">{visiblePlants.find(p => p.id === t.plantId)?.name}</small>}</span>
                  <span className={t.loggedThisHour ? 'text-muted-foreground' : 'font-semibold text-primary'}>{t.loggedThisHour ? 'Recorded' : 'Due'}</span>
                </Link>
              ))}
              {!summary.trains.length && <p className="py-3 text-sm text-muted-foreground">No running trains</p>}
            </div>
            <div className="p-4 sm:p-5">
              <CheckCount label="Daily checks" to={daily} done={dailyDone} total={summary.dailySteps.length} />
              {summary.dailySteps.map(step => (
                <Link key={step.key} className="shift-row" to={step.route + plantQuery}>
                  <span>{step.label}</span>
                  <span className={step.done ? 'text-muted-foreground' : 'font-semibold text-primary'}>{step.detail}</span>
                </Link>
              ))}
              {!summary.dailySteps.length && <p className="py-3 text-sm text-muted-foreground">
                {summary.scopedDailyPlantId ? 'No daily checks' : 'Select a plant to see daily checks.'}
              </p>}
            </div>
          </div>
          <nav aria-label="Other logbook activities" className="flex flex-wrap gap-x-6 border-t px-4 text-sm font-medium text-primary sm:px-5">
            <Link className="py-3 hover:underline" to={'/ro-trains?tab=activities' + plantQuery}>As-needed activities</Link>
            <Link className="py-3 hover:underline" to={'/ro-trains?tab=shift' + plantQuery}>Shift log</Link>
          </nav>
        </section>
      )}

      <section aria-label="Follow-up items" className="divide-y overflow-hidden rounded-lg border bg-card text-sm">
        {!criticalAlerts && alerts}
        {summary.hourlyGaps.length > 0 && (
          <Link className="block px-4 py-3 font-medium text-warn-text hover:bg-muted"
            to={'/ro-trains?tab=overview&log=1&plant=' + encodeURIComponent(summary.hourlyGaps[0].plant_id) + '&train=' + encodeURIComponent(summary.hourlyGaps[0].train_id)}>
            {summary.hourlyGaps.length} unexplained hourly gap{summary.hourlyGaps.length === 1 ? '' : 's'}
          </Link>
        )}
        <Link to="/my-corrections" className="shift-row px-4">
          <span>My corrections</span>
          <span className="text-muted-foreground">{summary.correctionCounts.total === 0 ? 'No requests submitted'
            : summary.correctionCounts.decided + ' decided · ' + summary.correctionCounts.pending + ' pending'}</span>
        </Link>
        <Link to="/maintenance" className="shift-row px-4">
          <span>PM checklists</span>
          <span className="text-muted-foreground">{summary.isLoading ? 'Loading…' : summary.isError ? 'Unavailable'
            : summary.pmTotalCount === 0 ? 'No templates assigned' : summary.pmDueCount === 0
            ? 'All ' + summary.pmTotalCount + ' completed today' : summary.pmDueCount + ' remaining today'}</span>
        </Link>
      </section>
      <Link to="/?view=pulse" className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline">Open plant status</Link>
    </div>
  );
}

function CheckCount({ label, to, done, total }: { label: string; to: string; done: number; total: number }) {
  return (
    <Link to={to} className="group block pb-3">
      <div className="flex min-h-11 items-baseline justify-between gap-2">
        <h3 className="font-semibold group-hover:underline">{label}</h3>
        <span className="text-xl font-semibold tabular-nums tracking-tight">{total ? done + ' / ' + total : '—'}</span>
      </div>
      {total > 0 && <div className="h-1 overflow-hidden rounded-full bg-muted">
        <div className="h-full bg-primary" style={{ width: (100 * done / total) + '%' }} />
      </div>}
    </Link>
  );
}
