import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download } from 'lucide-react';
import { useUrlTab } from '@/hooks/useUrlTab';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { CanLink } from '@/components/CanLink';
import { AppLoading } from '@/components/AppLoading';
import { useAppStore } from '@/store/appStore';
import { usePlants } from '@/hooks/usePlants';
import { useROTrainsForPlant } from '@/hooks/useROTrains';
import { usePlantMeterConfig } from '@/features/plants/shared';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { deriveTrainStatus, ROTrainHero } from './index';
import { loadThresholds } from '@/features/compliance';
import { calc } from '@/lib/calculations';

import './rounds.css';
import { RoundLedger } from './RoundLedger';
import { Overview } from './Overview';
import { ExportROPlantLogsDialog } from './components/ExportROPlantLogsDialog';
import { LogbookModeBar, type LogbookCadence } from '@/components/logbook/LogbookModeBar';
import { QuickLogBar } from './activities/QuickLogBar';
import { TrainActivityHistory } from './activities/TrainActivityHistory';
import { useROActivityHistory } from './activities/useROActivityHistory';
import type {
  ActivityTrainRef,
  ROActivityKind,
  ROActivityModalKind,
} from './activities/activitySummary';
import { BackwashLogDialog } from './activities/dialogs/BackwashLogDialog';
import { FilterChangeDialog } from './activities/dialogs/FilterChangeDialog';
import { ShiftQualityDialog } from './activities/dialogs/ShiftQualityDialog';
import { TrainPowerDialog } from './activities/dialogs/TrainPowerDialog';

const PretreatmentAndROLog = lazy(() =>
  import('./pretreatment/PretreatmentAndROLog').then((m) => ({ default: m.PretreatmentAndROLog }))
);
const CIPLog = lazy(() =>
  import('./cip/CIPLog').then((m) => ({ default: m.CIPLog }))
);
const ChemicalDosing = lazy(() =>
  import('./dosing/ChemicalDosing').then((m) => ({ default: m.ChemicalDosing }))
);

const TabFallback = () => (
  <AppLoading className="h-[40vh] w-full text-xs text-muted-foreground" />
);

// Mirrors the ?tab= pattern already used by operations/index.tsx, so alerts
// (Dashboard.tsx) and notifications can deep-link straight to a tab instead
// of always landing on Overview.
const RO_TRAIN_TABS = ['pretreat-ro', 'activities', 'shift', 'overview', 'cip', 'chemical-dosing'] as const;

export default function ROTrains() {
  // A tab picked by hand should not keep the ?train= deep link of an earlier
  // alert click: confusing once the operator has moved on to another train.
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, handleTabChange] = useUrlTab(
    'tab',
    RO_TRAIN_TABS,
    searchParams.get('log') === '1' ? 'overview' : 'pretreat-ro',
    {
      clearOnChange: ['train', 'log', 'action'],
      aliases: { 'when-necessary': 'activities', hourly: 'pretreat-ro', ledger: 'shift' },
    },
  );

  const logbookMode: LogbookCadence =
    tab === 'activities' || tab === 'cip' || tab === 'chemical-dosing'
      ? 'activities'
      : tab === 'shift'
        ? 'shift'
        : 'hourly';

  const { selectedPlantId, setSelectedPlantId } = useAppStore();
  const deepPlant = searchParams.get('plant');
  useEffect(() => {
    if (deepPlant && deepPlant !== selectedPlantId) {
      setSelectedPlantId(deepPlant);
    }
  }, [deepPlant, selectedPlantId, setSelectedPlantId]);

  const plantId = deepPlant || selectedPlantId || '';
  const { data: plants } = usePlants();
  const currentPlant = plants?.find((p) => p.id === plantId);
  const { config: meterCfg } = usePlantMeterConfig(plantId);
  const showPowerMeter = meterCfg.ro_has_per_train_electricity ?? true;
  const isSynchronized =
    (currentPlant as { backwash_mode?: string } | undefined)?.backwash_mode === 'synchronized';
  const filterHousingType: 'Cartridge Filter' | 'Bag Filter' =
    (currentPlant as { filter_housing_type?: 'Cartridge Filter' | 'Bag Filter' } | undefined)
      ?.filter_housing_type ?? 'Cartridge Filter';

  const [activeActivityModal, setActiveActivityModal] = useState<ROActivityModalKind | null>(null);
  const [expandOptional, setExpandOptional] = useState<'quality' | 'power' | null>(null);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);

  const { data: thresholds } = useQuery({
    queryKey: ['thresholds', plantId || 'global'],
    queryFn: () => loadThresholds(plantId || 'global'),
    staleTime: 60_000,
  });

  const { data: trains } = useROTrainsForPlant(plantId || undefined);
  const activityTrains = (trains ?? []) as unknown as ActivityTrainRef[];
  const defaultTrainId = searchParams.get('train') || (() => {
    try {
      const saved = sessionStorage.getItem('pretreat:trainId');
      return saved && activityTrains.some((t) => t.id === saved) ? saved : (activityTrains[0]?.id ?? null);
    } catch {
      return activityTrains[0]?.id ?? null;
    }
  })();

  const activityHistory = useROActivityHistory(plantId, defaultTrainId);

  const handleOpenActivity = useCallback(
    (kind: ROActivityKind) => {
      if (kind === 'cip') {
        handleTabChange('cip');
        return;
      }
      if (kind === 'dosing') {
        handleTabChange('chemical-dosing');
        return;
      }
      setActiveActivityModal(kind);
    },
    [handleTabChange],
  );

  const handleOpenInHourlyForm = useCallback(
    (targetTrainId: string, section: 'quality' | 'power') => {
      setExpandOptional(section);
      try {
        sessionStorage.setItem('pretreat:trainId', targetTrainId);
      } catch {
        /* ignore */
      }
      const next = new URLSearchParams(searchParams);
      next.set('tab', 'pretreat-ro');
      if (plantId) next.set('plant', plantId);
      next.set('train', targetTrainId);
      setSearchParams(next, { replace: true });
    },
    [plantId, searchParams, setSearchParams],
  );

  const trainIds = (trains ?? []).map((t: any) => t.id);
  const trainIdsKey = trainIds.join(',');

  // EGRESS: shares ['ro-last-all', trainIdsKey] with Overview.tsx so React
  // Query dedupes the two into a single request/cache entry.
  const { data: lastReadings } = useQuery({
    queryKey: ['ro-last-all', trainIdsKey],
    queryFn: async () => {
      if (!trainIds.length) return {};
      const { data } = await supabase
        .from('ro_train_readings_latest' as unknown as 'ro_train_readings')
        .select(
          'id, train_id, reading_datetime, permeate_flow, feed_flow, recovery_pct, permeate_tds, feed_tds, dp_psi, feed_pressure_psi, reject_pressure_psi, rejection_pct',
        )
        .in('train_id', trainIds)
        .returns<any[]>();
      const map: Record<string, any> = {};
      for (const r of data ?? []) {
        map[r.train_id] = r;
      }
      return map;
    },
    enabled: trainIds.length > 0,
    staleTime: 5 * 60_000,
  });

  const activeTrains = (trains ?? []).filter(
    (t: any) => deriveTrainStatus(t, lastReadings?.[t.id]) === 'Running',
  );
  const activeReadings = activeTrains
    .map((t: any) => lastReadings?.[t.id])
    .filter(Boolean);

  const onlineCount = activeTrains.length;
  const maintCount = (trains ?? []).filter(
    (t: any) => deriveTrainStatus(t, lastReadings?.[t.id]) === 'Maintenance',
  ).length;
  const offlineCount = (trains ?? []).filter(
    (t: any) => deriveTrainStatus(t, lastReadings?.[t.id]) === 'Offline',
  ).length;

  const totalPermFlow = activeReadings.reduce((s: number, r: any) => s + (r.permeate_flow ?? 0), 0);
  const hasPermFlow = activeReadings.some((r: any) => r.permeate_flow != null && r.permeate_flow > 0);

  const totalFeedFlow = activeReadings.reduce((s: number, r: any) => s + (r.feed_flow ?? 0), 0);
  const hasFeedFlow = activeReadings.some((r: any) => r.feed_flow != null && r.feed_flow > 0);

  const fleetRecovery =
    totalFeedFlow > 0 && totalPermFlow > 0
      ? (totalPermFlow / totalFeedFlow) * 100
      : activeReadings.filter((r: any) => r.recovery_pct != null).length
      ? activeReadings.reduce((s: number, r: any) => s + (r.recovery_pct ?? 0), 0) /
        activeReadings.filter((r: any) => r.recovery_pct != null).length
      : null;

  const tdsReadings = activeReadings.filter((r: any) => r.permeate_tds != null);
  const avgPermTDS = tdsReadings.length
    ? tdsReadings.reduce((s: number, r: any) => s + (r.permeate_tds ?? 0), 0) / tdsReadings.length
    : null;

  const dpReadings = activeReadings
    .map((r: any) => {
      if (r.dp_psi != null) return r.dp_psi;
      if (r.feed_pressure_psi != null && r.reject_pressure_psi != null) {
        return r.feed_pressure_psi - r.reject_pressure_psi;
      }
      return null;
    })
    .filter((v: any) => v != null);
  const avgDp = dpReadings.length
    ? dpReadings.reduce((s: number, v: number) => s + v, 0) / dpReadings.length
    : null;

  const rejReadings = activeReadings
    .map((r: any) => r.rejection_pct ?? calc.rejection(r.permeate_tds, r.feed_tds))
    .filter((v: any) => v != null);
  const avgRejection = rejReadings.length
    ? rejReadings.reduce((s: number, v: number) => s + v, 0) / rejReadings.length
    : null;

  return (
    <div className="ro-workspace mx-auto max-w-6xl space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Logbook · RO Monitoring</h1>
          <p className="text-xs text-muted-foreground">
            Hourly rounds kept separate from on-demand maintenance &amp; shift checks
          </p>
        </div>
        <div className="flex items-center gap-2">
          {currentPlant && <p className="text-sm text-muted-foreground">{currentPlant.name}</p>}
          <CanLink module="data_exports">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-9 gap-1.5 text-xs"
              onClick={() => setExportDialogOpen(true)}
            >
              <Download className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>Export RO Logs</span>
            </Button>
          </CanLink>
        </div>
      </header>

      <LogbookModeBar activeMode={logbookMode} plantId={plantId} />

      <Tabs value={tab} onValueChange={handleTabChange} className="space-y-3">
        <TabsList className="round-tabs">
          <TabsTrigger value="pretreat-ro">Hourly</TabsTrigger>
          <TabsTrigger value="activities">When Necessary</TabsTrigger>
          <TabsTrigger value="shift">Shift Ledger</TabsTrigger>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="cip">CIP</TabsTrigger>
          <TabsTrigger value="chemical-dosing">Dosing</TabsTrigger>
        </TabsList>
        <TabsContent value="activities" className="space-y-4">
          {!plantId ? (
            <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
              Select a plant to log non-hourly activities.
            </p>
          ) : (
            <>
              <QuickLogBar
                disabled={!activityTrains.length}
                showPowerMeter={showPowerMeter}
                snapshot={activityHistory.data}
                onSelect={handleOpenActivity}
              />
              <TrainActivityHistory
                title="Cross-shift activity board"
                showPowerMeter={showPowerMeter}
                snapshot={activityHistory.data}
                isLoading={activityHistory.isLoading}
                isError={activityHistory.isError}
                onRetry={() => void activityHistory.refetch()}
                onLogActivity={handleOpenActivity}
              />
            </>
          )}
        </TabsContent>
        <TabsContent value="shift" className="space-y-4">
          <RoundLedger
            plantId={plantId}
            trains={trains ?? []}
            showPowerMeter={showPowerMeter}
            onLogActivity={handleOpenActivity}
          />
        </TabsContent>
        <TabsContent value="overview" className="space-y-4">
          <ROTrainHero
            plantName={currentPlant?.name}
            totalTrains={trains?.length ?? 0}
            onlineCount={onlineCount}
            maintCount={maintCount}
            offlineCount={offlineCount}
            permeateFlow={hasPermFlow ? totalPermFlow : null}
            feedFlow={hasFeedFlow ? totalFeedFlow : null}
            fleetRecovery={fleetRecovery}
            avgPermTDS={avgPermTDS}
            avgDp={avgDp}
            avgRejection={avgRejection}
            permTdsLimit={thresholds?.permeate_tds_max}
            recoveryMin={thresholds?.recovery_pct_min}
          />
          <Overview />
        </TabsContent>
        <TabsContent value="pretreat-ro" className="mt-2 space-y-3">
          {plantId && (
            <QuickLogBar
              disabled={!activityTrains.length}
              showPowerMeter={showPowerMeter}
              snapshot={activityHistory.data}
              onSelect={handleOpenActivity}
            />
          )}
          <Suspense fallback={<TabFallback />}>
            <PretreatmentAndROLog
              onOpenActivity={handleOpenActivity}
              expandOptional={expandOptional}
            />
          </Suspense>
        </TabsContent>
        <TabsContent value="cip" className="mt-2">
          <Suspense fallback={<TabFallback />}>
            <CIPLog />
          </Suspense>
        </TabsContent>
        <TabsContent value="chemical-dosing" className="mt-2">
          <Suspense fallback={<TabFallback />}>
            <ChemicalDosing />
          </Suspense>
        </TabsContent>
      </Tabs>

      {plantId && (
        <>
          <BackwashLogDialog
            open={activeActivityModal === 'backwash'}
            onOpenChange={(open) => setActiveActivityModal(open ? 'backwash' : null)}
            plantId={plantId}
            trains={activityTrains}
            defaultTrainId={defaultTrainId}
            isSynchronized={isSynchronized}
          />
          <FilterChangeDialog
            open={activeActivityModal === 'filter_change'}
            onOpenChange={(open) => setActiveActivityModal(open ? 'filter_change' : null)}
            plantId={plantId}
            trains={activityTrains}
            defaultTrainId={defaultTrainId}
            filterHousingType={filterHousingType}
          />
          <ShiftQualityDialog
            open={activeActivityModal === 'shift_quality'}
            onOpenChange={(open) => setActiveActivityModal(open ? 'shift_quality' : null)}
            plantId={plantId}
            trains={activityTrains}
            defaultTrainId={defaultTrainId}
            onOpenInHourlyForm={(tid) => handleOpenInHourlyForm(tid, 'quality')}
          />
          <TrainPowerDialog
            open={activeActivityModal === 'power_reading'}
            onOpenChange={(open) => setActiveActivityModal(open ? 'power_reading' : null)}
            plantId={plantId}
            trains={activityTrains}
            defaultTrainId={defaultTrainId}
            onOpenInHourlyForm={(tid) => handleOpenInHourlyForm(tid, 'power')}
          />
        </>
      )}
      <ExportROPlantLogsDialog
        open={exportDialogOpen}
        onOpenChange={setExportDialogOpen}
        defaultPlantId={plantId || null}
      />
    </div>
  );
}
