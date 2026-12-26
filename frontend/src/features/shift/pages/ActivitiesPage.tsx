import { dailyCounts } from '../plantDay';
import { FocusedRound } from '@/components/OdometerRollerInput/MeterRound';
import { useIsMobile } from '@/hooks/use-mobile';
import { lazy, Suspense, useEffect } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useActivePlant, type ActivePlant } from '@/hooks/useActivePlant';
import { useCan } from '@/hooks/usePermission';
import { useROTrains } from '@/hooks/useROTrains';
import { usePlantMeterConfig } from '@/features/plants/shared';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { NoPlantsAssigned } from '@/components/NoPlantsAssigned';
import { getTrainLabel } from '@/features/ro-trains/activities/activitySummary';
import { useMyShiftSummary } from '../hooks/useMyShiftSummary';
import '@/features/ro-trains/rounds.css';

const Hourly = lazy(() =>
  import('@/features/ro-trains/pretreatment/PretreatmentAndROLog').then((m) => ({
    default: m.PretreatmentAndROLog,
  })),
);
const HistoryPage = lazy(() => import('./HistoryPage'));
const Quality = lazy(() =>
  import('@/features/ro-trains/activities/dialogs/ShiftQualityDialog').then((m) => ({
    default: m.ShiftQualityDialog,
  })),
);
const TrainPower = lazy(() =>
  import('@/features/ro-trains/activities/dialogs/TrainPowerDialog').then((m) => ({
    default: m.TrainPowerDialog,
  })),
);
const Backwash = lazy(() =>
  import('@/features/ro-trains/activities/dialogs/BackwashLogDialog').then((m) => ({
    default: m.BackwashLogDialog,
  })),
);
const Filters = lazy(() =>
  import('@/features/ro-trains/activities/dialogs/FilterChangeDialog').then((m) => ({
    default: m.FilterChangeDialog,
  })),
);
const Cip = lazy(() => import('@/features/ro-trains/cip/CIPLog').then((m) => ({ default: m.CIPLog })));
const Dosing = lazy(() =>
  import('@/features/ro-trains/dosing/ChemDosingForm').then((m) => ({ default: m.ChemDosingForm })),
);
const meters = {
  well: {
    label: 'Wells',
    Form: lazy(() =>
      import('@/features/wells/components/WellSection').then((m) => ({ default: m.WellReadingForm })),
    ),
  },
  locator: {
    label: 'Locators',
    Form: lazy(() =>
      import('@/features/operations/components/locators/LocatorSection').then((m) => ({
        default: m.LocatorReadingForm,
      })),
    ),
  },
  product: {
    label: 'Product meters',
    Form: lazy(() =>
      import('@/features/operations/components/product/ProductSection').then((m) => ({
        default: m.ProductForm,
      })),
    ),
  },
  power: {
    label: 'Plant power',
    Form: lazy(() =>
      import('@/features/operations/components/power/PowerSection').then((m) => ({ default: m.PowerForm })),
    ),
  },
  blending: {
    label: 'Blending',
    Form: lazy(() =>
      import('@/features/operations/components/blending/BlendingSection').then((m) => ({
        default: m.BlendingForm,
      })),
    ),
  },
};

function Loading() {
  return <Skeleton className="h-40 w-full" role="status" aria-label="Loading activity" />;
}

export default function ActivitiesPage({ history = false }: { history?: boolean }) {
  const active = useActivePlant();
  const [params, setParams] = useSearchParams();
  const requested = params.get('plant');
  const location = useLocation();
  const target = active.plants.find((p) => p.id === requested);
  const can = useCan();
  useEffect(() => {
    if (!target) return;
    if (target.id !== active.plantId) {
      active.select(target.id);
      return;
    }
    const next = new URLSearchParams(params);
    next.delete('plant');
    setParams(next, { replace: true, state: location.state });
  }, [active, target, params, setParams, location.state]);

  if (!can('ro_trains') && !can('operations')) return <p>You do not have access to this logbook.</p>;
  if (active.isLoading || (target && target.id !== active.plantId)) return <Loading />;
  if (active.needsAssignment) return <NoPlantsAssigned />;
  if (!active.plantId || (requested && !target && requested !== active.plantId)) {
    const next = new URLSearchParams(params);
    next.delete('plant');
    next.delete('train');
    next.delete('asset');
    return (
      <section className="mx-auto max-w-2xl space-y-4">
        <h1>Select a plant</h1>
        {active.plants.map((p) => (
          <Link
            key={p.id}
            className="shift-row rounded-lg border bg-card px-4"
            to={history ? '/history' : '/activities?' + next}
            replace
            onClick={() => active.select(p.id)}
          >
            {p.name}
          </Link>
        ))}
        {!active.plants.length && <p>Plant list unavailable. Check your connection and try again.</p>}
      </section>
    );
  }
  if (history)
    return (
      <Suspense fallback={<Loading />}>
        <HistoryPage key={active.plantId} active={active} />
      </Suspense>
    );
  return <PlantActivities key={active.plantId} active={active} />;
}

function PlantActivities({ active }: { active: ActivePlant }) {
  const { plant, plantId } = active;
  const can = useCan();
  const { user, activeOperator } = useAuth();
  const ro = can('ro_trains');
  const daily = can('operations');
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const requestedTask = params.get('task') ?? '';
  const origin = params.get('origin');
  const summary = useMyShiftSummary([plantId], plantId);
  const checks = dailyCounts(summary.dailySteps);
  const destination = origin === 'shift' ? '/shift' : origin === 'history' ? '/history' : '/activities';
  // Only pop history for a known in-app entry. Direct links need a safe fallback.
  const close = () => {
    void summary.refresh?.();
    if (location.state?.activitySource === destination) navigate(-1);
    else navigate(destination, { replace: true });
  };
  const entryState = { activitySource: '/activities' };
  const { config, isLoading: configLoading } = usePlantMeterConfig(plantId);
  const trainQuery = useROTrains(ro ? [plantId] : []);
  const trains = trainQuery.data ?? [];
  const selected = trains.find((t) => t.id === params.get('train'));
  const samples = summary.trains.filter((t) => t.qualityRecorded !== undefined);
  const powered = summary.trains.filter((t) => t.powerRecorded !== undefined);
  const power = config.ro_has_per_train_electricity ?? true;
  // An hourly sample belongs to its own hour, never the previous shift's latest record.
  const hourlySection =
    requestedTask === 'shift_quality' && config.ro_quality_frequency === 'hourly'
      ? 'quality'
      : requestedTask === 'power_reading' && power && config.ro_power_frequency === 'hourly'
        ? 'power'
        : null;
  const task = hourlySection ? 'ro' : requestedTask;
  const plantName = plant?.name ?? 'Selected plant';
  const activityUrl = (name: string, train?: string) => {
    const query = new URLSearchParams({ task: name });
    if (origin === 'history') query.set('origin', 'history');
    else if (origin === 'shift') query.set('origin', 'shift');
    if (train) query.set('train', train);
    return '/activities?' + query;
  };
  const singleTrain = trains.length === 1 ? trains[0].id : undefined;
  const trainOrder = (id: string) => {
    const status = summary.trains.find((t) => t.id === id);
    return !status ? 2 : status.loggedThisHour ? 1 : 0;
  };
  const row = (name: string, label: string, detail?: string) => (
    <Link
      key={name}
      className="shift-row px-4 hover:bg-muted"
      to={activityUrl(name, name === 'ro' ? singleTrain : undefined)}
      state={meterPicker ? location.state : entryState}
      replace={meterPicker}
    >
      <span className="font-medium">{label}</span>
      {detail && <span className="text-muted-foreground">{detail}</span>}
    </Link>
  );
  const count = (completed: number, total: number, period: string) =>
    summary.isLoading
      ? 'Loading…'
      : summary.isError || (summary.isPaused && !summary.hasSnapshot)
        ? 'Unavailable'
        : total
          ? completed + ' / ' + total + ' ' + period
          : 'None scheduled';
  const meter =
    daily && Object.prototype.hasOwnProperty.call(meters, task) ? meters[task as keyof typeof meters] : null;
  const trainPicker = ro && task === 'ro' && !selected;
  const meterPicker = daily && task === 'meters';
  const openHourly = (id: string, section: string) =>
    navigate(activityUrl('ro', id) + '&section=' + section, { replace: true });
  const shared = {
    open: true,
    plantId,
    trains,
    defaultTrainId: selected?.id,
    onOpenChange: (open: boolean) => {
      if (!open) close();
    },
  };

  function form() {
    if (!task || trainPicker || meterPicker) return null;
    if (meter)
      return (
        <Entry title={meter.label} plant={plantName} close={close}>
          <FocusedRound.Provider value={params.get('asset') || true}>
            <meter.Form />
          </FocusedRound.Provider>
        </Entry>
      );
    if (!ro) return null;
    if (task === 'cip')
      return (
        <Entry title="Clean in place" plant={plantName} close={close}>
          <Cip initialPlantId={plantId} />
        </Entry>
      );
    if (task === 'dosing')
      return (
        <Entry title="Chemical dosing" plant={plantName} close={close}>
          <Dosing initialPlantId={plantId} />
        </Entry>
      );
    if (configLoading || trainQuery.isLoading) return <Loading />;
    if (!trains.length)
      return (
        <div role="status" className="flex items-center justify-between gap-2 rounded-lg border bg-card p-4">
          {trainQuery.isError ? 'Could not load trains.' : 'No trains configured for this plant.'}
          <Button variant="outline" onClick={close}>
            Back
          </Button>
        </div>
      );
    if (task === 'ro' && selected) {
      const section = hourlySection ?? params.get('section');
      return (
        <Entry title="RO monitoring" plant={plantName} close={close} closeLabel="Close form">
          <Hourly
            initialTrainId={selected.id}
            initialPlantId={plantId}
            onFinish={close}
            expandOptional={section === 'quality' || section === 'power' ? section : null}
          />
        </Entry>
      );
    }
    if (task === 'shift_quality')
      return <Quality {...shared} onOpenInHourlyForm={(id) => openHourly(id, 'quality')} />;
    if (task === 'power_reading' && power)
      return <TrainPower {...shared} onOpenInHourlyForm={(id) => openHourly(id, 'power')} />;
    if (task === 'backwash')
      return <Backwash {...shared} isSynchronized={plant?.backwash_mode === 'synchronized'} />;
    if (task === 'filter_change')
      return (
        <Filters
          {...shared}
          filterHousingType={plant?.filter_housing_type === 'Bag Filter' ? 'Bag Filter' : 'Cartridge Filter'}
        />
      );
    return null;
  }

  return (
    <div className="activity-home mx-auto max-w-4xl space-y-5 pb-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1>{trainPicker ? 'Select an RO train' : meterPicker ? 'Meter reading' : 'Activities'}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{plantName}</p>
        </div>
        {trainPicker || meterPicker ? (
          <Button variant="ghost" onClick={close}>
            Back
          </Button>
        ) : (
          <Link className="py-3 text-sm font-medium text-primary hover:underline" to="/history">
            History
          </Link>
        )}
      </header>
      {summary.isPaused && (
        <p role="status" className="rounded-md border bg-card p-3 text-sm">
          Offline · Progress may be incomplete. Check sync before repeating an entry.
        </p>
      )}
      {summary.isError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border bg-card px-4 text-sm"
        >
          Could not check today's readings.{' '}
          <Button variant="ghost" onClick={() => void summary.refetch()}>
            Retry
          </Button>
        </div>
      )}
      {trainPicker ? (
        <div className="rounded-lg border bg-card">
          {[...trains]
            .sort((a, b) => trainOrder(a.id) - trainOrder(b.id))
            .map((train) => {
              const item = summary.trains.find((t) => t.id === train.id);
              return (
                <Link
                  key={train.id}
                  className="shift-row px-4 hover:bg-muted"
                  to={activityUrl('ro', train.id) + (hourlySection ? '&section=' + hourlySection : '')}
                  state={location.state}
                  replace
                >
                  <span>{getTrainLabel(train)}</span>
                  <span className="text-muted-foreground">
                    {item ? (item.loggedThisHour ? 'Recorded this hour' : 'Due this hour') : train.status}
                  </span>
                </Link>
              );
            })}
          {!trains.length && (
            <p className="p-4">
              {trainQuery.isLoading
                ? 'Loading…'
                : trainQuery.isError
                  ? 'Could not load trains.'
                  : 'No trains configured.'}
            </p>
          )}
        </div>
      ) : meterPicker ? (
        <div className="rounded-lg border bg-card">
          {Object.entries(meters).map(([key, value]) => {
            const step = summary.dailySteps.find((s) => s.key === key);
            return row(
              key,
              value.label,
              step?.detail ??
                (summary.isLoading ? 'Checking…' : summary.isError ? 'Unavailable' : 'No manual checks'),
            );
          })}
        </div>
      ) : (
        <div className="activity-list grid items-start gap-5 md:grid-cols-2">
          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-muted-foreground">Routine checks</h2>
            <div className="rounded-lg border bg-card">
              {ro &&
                row(
                  'ro',
                  'RO monitoring',
                  count(
                    summary.trains.filter((t) => t.loggedThisHour).length,
                    summary.trains.length,
                    'this hour',
                  ),
                )}
              {daily &&
                row(
                  'meters',
                  'Meter reading',
                  count(checks.done,checks.total,'today'),
                )}
              {ro &&
                !configLoading &&
                config.ro_quality_frequency !== 'hourly' &&
                row(
                  'shift_quality',
                  'Water quality',
                  samples.length
                    ? count(samples.filter((t) => t.qualityRecorded).length, samples.length, 'this shift')
                    : 'Per shift',
                )}
              {ro &&
                !configLoading &&
                power &&
                config.ro_power_frequency !== 'hourly' &&
                row(
                  'power_reading',
                  'Train power',
                  powered.length
                    ? count(powered.filter((t) => t.powerRecorded).length, powered.length, 'today')
                    : 'Daily',
                )}
            </div>
          </section>
          {(ro || can('incidents')) && (
            <section className="space-y-2">
              <h2 className="text-sm font-semibold text-muted-foreground">As needed</h2>
              <div className="rounded-lg border bg-card">
                {ro && row('dosing', 'Chemical dosing')}
                {ro && row('backwash', 'Backwash')}
                {ro && row('filter_change', 'Filter maintenance')}
                {ro && row('cip', 'Clean in place (CIP)')}
                {can('incidents') && (
                  <Link className="shift-row px-4 font-medium hover:bg-muted" to="/incidents?action=new">
                    Downtime and incidents
                  </Link>
                )}
              </div>
            </section>
          )}
        </div>
      )}
      {!trainPicker && !meterPicker && ro && (
        <Link
          className="inline-block py-2 text-sm font-medium text-primary hover:underline"
          to="/ro-trains?tab=overview"
        >
          Train overview
        </Link>
      )}
      <Suspense
        key={[user?.id, activeOperator?.id, task, params.get('asset')].join(':')}
        fallback={<Loading />}
      >
        {form()}
      </Suspense>
    </div>
  );
}

function Entry({
  title,
  plant,
  close,
  children,
  closeLabel = 'Done',
}: {
  title: string;
  plant: string;
  close: () => void;
  children: React.ReactNode;
  closeLabel?: string;
}) {
  const mobile = useIsMobile();
  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      variant="fullscreen-mobile"
      title={title}
      description={plant}
      className="md:max-w-4xl"
      headerAction={
        <Button variant="ghost" className="min-h-11 shrink-0 text-primary" onClick={close}>
          {closeLabel}
        </Button>
      }
      footer={
        !mobile && closeLabel === 'Done' ? (
          <Button variant="outline" className="min-h-11" onClick={close}>
            Done
          </Button>
        ) : null
      }
    >
      <div className="activity-entry space-y-3 pb-4">{children}</div>
    </ResponsiveDialog>
  );
}
