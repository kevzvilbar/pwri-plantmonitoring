import { format } from 'date-fns';
import { useNow } from '@/hooks/useNow';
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

  const now = useNow();
  const shiftInfo = getCurrentShift(now);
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
  const hourly = '/activities?task=ro&origin=shift' + plantQuery;
  const daily = '/activities?task=meters&origin=shift' + plantQuery;
  const logNowRoute = next?.route ?? '/activities';
  const samples = summary.trains.filter(t => t.qualityRecorded !== undefined);
  const currentHour = format(now, 'HH:00') + ' – ' + format(now, 'HH:59');
  const dueLabel = next?.kind === 'hourly' ? currentHour : next?.kind === 'quality' ? 'This shift'
    : next?.kind === 'daily' ? 'Today' : 'Follow-up';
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
    <div className="shift-home mx-auto max-w-4xl space-y-5 pb-6" data-testid="my-shift-page">
      <header className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h1 className="break-words font-semibold">{plantTitle}</h1>
          <p className="text-sm tabular-nums text-muted-foreground">{format(now, 'EEE, d MMM')} · {shiftInfo.name} · {shiftInfo.timeRange}</p>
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
          <div className="shift-next">
            <div>
              <p className="mb-2 text-sm font-medium tabular-nums">
                {next ? 'Next task · ' + dueLabel : 'Readings'}
              </p>
              <h2 className="text-2xl font-semibold tracking-tight">
                {next?.label ?? (summary.progress.total ? 'Current checks complete' : 'No checks scheduled')}
              </h2>
            </div>
            <Button asChild className="min-h-12 px-6 text-base">
              <Link to={logNowRoute} data-testid="my-shift-log-now">
                {!next ? 'All activities' : next.kind === 'gap' ? 'Review gap' : next.kind === 'daily' ? 'Open daily check'
                  : next.kind === 'quality' ? 'Record sample' : 'Start reading'}
              </Link>
            </Button>
          </div>
          <div className="divide-y px-4 sm:px-6">
            <CheckCount label="Hourly RO" period="This hour" to={hourly} done={summary.trains.length - dueTrains.length} total={summary.trains.length}>
              {summary.trains.map(t => (
                <Link key={t.id} className="shift-row" to={(t.loggedThisHour ? '/ro-trains?tab=overview&log=1' : '/activities?task=ro&origin=shift') +
                  '&plant=' + encodeURIComponent(t.plantId) + '&train=' + encodeURIComponent(t.id)}>
                  <span>{t.label}{visiblePlants.length > 1 && <small className="block text-muted-foreground">{visiblePlants.find(p => p.id === t.plantId)?.name}</small>}</span>
                  <span>{t.loggedThisHour ? 'Recorded' : 'Due'}</span>
                </Link>
              ))}
            </CheckCount>
            {samples.length > 0 && <CheckCount label="Water quality" period="This shift"
              to={'/activities?task=shift_quality&origin=shift' + plantQuery} done={samples.filter(t => t.qualityRecorded).length} total={samples.length}>
              {samples.map(t => <Link key={t.id} className="shift-row" to={t.qualityRecorded ? '/history'
                : '/activities?task=shift_quality&origin=shift&train=' + encodeURIComponent(t.id) + plantQuery}>
                <span>{t.label}</span><span>{t.qualityRecorded ? 'Recorded' : 'Due'}</span>
              </Link>)}
            </CheckCount>}
            <CheckCount label="Daily checks" period="Today" to={daily} done={dailyDone} total={summary.dailySteps.length}>
              {summary.dailySteps.map(step => (
                <Link key={step.key} className="shift-row" to={'/activities?origin=shift&task=' + step.key + plantQuery}>
                  <span>{step.label}</span><span>{step.detail}</span>
                </Link>
              ))}
            </CheckCount>
            {!summary.scopedDailyPlantId && <p className="py-3 text-sm text-muted-foreground">Select a plant for shift and daily checks.</p>}
          </div>
          <nav aria-label="Other logbook activities" className="flex flex-wrap gap-x-6 border-t px-4 text-sm font-medium text-primary sm:px-5">
            <Link className="py-3 hover:underline" to="/activities">All activities</Link>
            <Link className="py-3 hover:underline" to="/history">History</Link>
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

function CheckCount({ label, period, to, done, total, children }: {
  label: string; period: string; to: string; done: number; total: number; children: React.ReactNode;
}) {
  return (
    <details className="shift-progress">
      <summary>
        <span className="flex items-baseline justify-between gap-2">
          <span className="font-medium">{label} <small className="ml-1 text-muted-foreground">{period}</small></span>
          <span className="font-semibold tabular-nums">{total ? done + ' / ' + total : '—'}</span>
        </span>
        {total > 0 && <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-muted">
          <span className="block h-full rounded-full bg-primary" style={{ width: (100 * done / total) + '%' }} />
        </span>}
      </summary>
      {children}
      <Link className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline" to={to}>Open {label.toLowerCase()}</Link>
    </details>
  );
}
