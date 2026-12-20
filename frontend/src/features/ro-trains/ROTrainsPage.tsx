import { lazy, Suspense } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useUrlTab } from '@/hooks/useUrlTab';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AppLoading } from '@/components/AppLoading';
import { useAppStore } from '@/store/appStore';
import { usePlants } from '@/hooks/usePlants';
import { useROTrainsForPlant } from '@/hooks/useROTrains';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { deriveTrainStatus, ROTrainHero } from './index';
import { loadThresholds } from '@/features/compliance';
import { calc } from '@/lib/calculations';

import './rounds.css';
import { RoundLedger } from './RoundLedger';
import { Overview } from './Overview';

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
const RO_TRAIN_TABS = ['pretreat-ro', 'shift', 'overview', 'cip', 'chemical-dosing'] as const;

export default function ROTrains() {
  // A tab picked by hand should not keep the ?train= deep link of an earlier
  // alert click: confusing once the operator has moved on to another train.
  const [searchParams] = useSearchParams();
  const [tab, handleTabChange] = useUrlTab('tab', RO_TRAIN_TABS,
    searchParams.get('log') === '1' ? 'overview' : 'pretreat-ro', { clearOnChange: ['train', 'log', 'action'] });

  const { selectedPlantId } = useAppStore();
  const { data: plants } = usePlants();
  const currentPlant = plants?.find(p => p.id === selectedPlantId);

  const { data: thresholds } = useQuery({
    queryKey: ['thresholds', selectedPlantId || 'global'],
    queryFn: () => loadThresholds(selectedPlantId || 'global'),
    staleTime: 60_000,
  });

  const { data: trains } = useROTrainsForPlant(selectedPlantId || undefined);

  const trainIds = (trains ?? []).map((t: any) => t.id);
  const trainIdsKey = trainIds.join(',');

  // EGRESS: this used to be its own ['ro-hero-last-all', ...] query — an
  // exact duplicate of Overview.tsx's ['ro-last-all', ...] query below (same
  // table, same columns, same trainIds), fetched a second time under a
  // different cache key purely because this page mounts <Overview> as its
  // default tab at the same time. Sharing the key lets react-query dedupe
  // the two into one request/cache entry instead of two independent ones.
  //
  // No refetchInterval here (and none in Overview.tsx either): this query
  // key is in useTrainDataRealtime's invalidation list, so real writes to
  // ro_train_readings/ro_pretreatment_readings/train_status_log already
  // trigger a refetch within moments via realtime — polling every 3 minutes
  // on top of that was pure duplicate egress, not added freshness. The 5-min
  // useBackgroundSync sweep remains the safety net for when realtime isn't
  // available (see useTrainDataRealtime.ts's own documented rationale).
  const { data: lastReadings } = useQuery({
    queryKey: ['ro-last-all', trainIdsKey],
    queryFn: async () => {
      if (!trainIds.length) return {};
      const { data } = await supabase.from('ro_train_readings_latest' as unknown as 'ro_train_readings')
        .select('id, train_id, reading_datetime, permeate_flow, feed_flow, recovery_pct, permeate_tds, feed_tds, dp_psi, feed_pressure_psi, reject_pressure_psi, rejection_pct')
        .in('train_id', trainIds)
        .returns<any[]>();
      const map: Record<string, any> = {};
      for (const r of data ?? []) { map[r.train_id] = r; }
      return map;
    },
    enabled: trainIds.length > 0,
    staleTime: 5 * 60_000,
  });

  const activeTrains = (trains ?? []).filter(
    (t: any) => deriveTrainStatus(t, lastReadings?.[t.id]) === 'Running'
  );
  const activeReadings = activeTrains
    .map((t: any) => lastReadings?.[t.id])
    .filter(Boolean);

  const onlineCount = activeTrains.length;
  const maintCount = (trains ?? []).filter(
    (t: any) => deriveTrainStatus(t, lastReadings?.[t.id]) === 'Maintenance'
  ).length;
  const offlineCount = (trains ?? []).filter(
    (t: any) => deriveTrainStatus(t, lastReadings?.[t.id]) === 'Offline'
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
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-xl font-semibold tracking-tight">RO monitoring</h1>
        {currentPlant && <p className="text-sm text-muted-foreground">{currentPlant.name}</p>}
      </header>
      <Tabs value={tab} onValueChange={handleTabChange} className="space-y-3">
        <TabsList className="round-tabs">
          <TabsTrigger value="pretreat-ro">Hourly</TabsTrigger>
          <TabsTrigger value="shift">Shift log</TabsTrigger>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="cip">CIP</TabsTrigger>
          <TabsTrigger value="chemical-dosing">Dosing</TabsTrigger>
        </TabsList>
        <TabsContent value="shift">
          <RoundLedger plantId={selectedPlantId ?? ''} trains={trains ?? []} />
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
        <TabsContent value="pretreat-ro" className="mt-2">
          <Suspense fallback={<TabFallback />}>
            <PretreatmentAndROLog />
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
    </div>
  );
}
