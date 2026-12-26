import { TrainReadings } from '@/components/dashboard/TrainReadings';
import React, { useEffect, useMemo, useState } from 'react';
import { CanLink } from '@/components/CanLink';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { usePlantStore } from '@/store/plantStore';
import { useChartStore } from '@/store/chartStore';
import { useVisiblePlants } from '@/hooks/useVisiblePlants';
import { useCan } from '@/hooks/usePermission';
import { isWorkMode } from '@/navConfig';
import { cn } from '@/lib/utils';
import { NoPlantsAssigned } from '@/components/NoPlantsAssigned';
import { fmtIsoDate } from '@/shared/format';
import { plantDayBounds } from '@/features/shift/plantDay';
import { useNow } from '@/hooks/useNow';
import { DowntimeEventsModal } from '@/components/DowntimeEventsModal';
import { ExportROPlantLogsDialog } from '@/features/ro-trains/components/ExportROPlantLogsDialog';
import { extractPlantIdFromPath } from '@/features/notifications/lib/notificationNavigation';
import { DashboardViewMode, VIEW_MODE_KEY, pctDelta, RANGE_DAYS } from '@/components/dashboard/types';
import { PlantPulseHero } from '@/components/dashboard/PlantPulseHero';
import { ExceptionStrip } from '@/components/dashboard/ExceptionStrip';
import { PlantHealthStrip } from '@/components/dashboard/PlantHealthStrip';
import { DashboardSectionNav, type PulseDomainTab } from '@/components/dashboard/DashboardSectionNav';
import { loadThresholds, DEFAULT_THRESHOLDS } from '@/pages/Compliance';
import {
  useProductionStats,
  usePowerStats,
  useQualityStats,
  useCostStats,
} from './Dashboard/hooks';
import { ActionCenter } from './Dashboard/ActionCenter';
import { OverviewCluster } from './Dashboard/OverviewCluster';
import { QualityCluster } from './Dashboard/QualityCluster';
import { CostCluster } from './Dashboard/CostCluster';
import { AuditsCluster } from './Dashboard/AuditsCluster';
import { HealthCluster } from './Dashboard/HealthCluster';
import { TrendModal } from '@/components/dashboard/TrendChartWrappers';

const PULSE_DOMAIN_KEY = 'pwri-pulse-domain';
const VALID_DOMAINS: ReadonlySet<string> = new Set(['flow', 'quality', 'cost', 'health', 'all']);

function parseDomainTab(value: string | null | undefined): PulseDomainTab | null {
  if (!value) return null;
  return VALID_DOMAINS.has(value) ? (value as PulseDomainTab) : null;
}

// ─── Dashboard ────────────────────────────────────────────────────────────────

export default function Dashboard() {
  // Fine-grained selectors so the Dashboard does not re-render on every alert
  // store change. NOTE P3-7: the alarm computation itself now lives in
  // <AlertsRuntime /> (AppShell), so this page no longer reads addAlerts /
  // clearConditionAlerts at all.
  const selectedPlantId = usePlantStore((s) => s.selectedPlantId);
  const setSelectedPlantId = usePlantStore((s) => s.setSelectedPlantId);
  const [searchParams, setSearchParams] = useSearchParams();
  const deepPlant = searchParams.get('plant');
  const { plants: allowedPlants, needsAssignment, isLoading: loadingPlants } = useVisiblePlants();
  const visiblePlants = selectedPlantId ? allowedPlants.filter(p => p.id === selectedPlantId) : allowedPlants;
  const plantIds = visiblePlants.map(p => p.id);
  useEffect(() => {
    if (!deepPlant || !allowedPlants.some(p => p.id === deepPlant)) return;
    setSelectedPlantId(deepPlant);
    const params = new URLSearchParams(searchParams);
    params.delete('plant');
    params.set('view', 'pulse');
    setSearchParams(params, { replace: true });
  }, [deepPlant, allowedPlants, setSelectedPlantId, searchParams, setSearchParams]);
  const [exportROOpen, setExportROOpen] = useState(false);
  const chartRange      = useChartStore((s) => s.chartRange);
  const chartFrom       = useChartStore((s) => s.chartFrom);
  const chartTo         = useChartStore((s) => s.chartTo);
  const chartYear       = useChartStore((s) => s.chartYear);
  const chartMonth      = useChartStore((s) => s.chartMonth);
  const setChartRange   = useChartStore((s) => s.setChartRange);
  const setChartCustomDates   = useChartStore((s) => s.setChartCustomDates);
  const setChartMonthlyPeriod = useChartStore((s) => s.setChartMonthlyPeriod);

  const navigate = useNavigate();
  const [modal, setModal] = useState<null | { metric: string; title: string }>(null);
  const [downtimeOpen, setDowntimeOpen] = useState(false);
    // ── Data freshness indicator ─────────────────────────────────────
  // P4-6: latest reading across RO trains, wells, locators and product
  // meters — not ro_train_readings alone, so a wells-only plant no longer
  // looks stale while it is logging. One small head query per source;
  // the max timestamp wins. Respects the plant picker via plant_id.
  const { data: latestReadingAt } = useQuery<Date | null>({
    queryKey: ['latest-reading', plantIds],
    enabled: plantIds.length > 0,
    queryFn: async () => {
      const pickLatest = async (table: string): Promise<string | null> => {
        // `as any` matches the codebase pattern for dynamic table names —
        // the generated Database type doesn't cover every table union here.
        let q: any = (supabase.from(table as any) as any)
          .select('reading_datetime')
          .order('reading_datetime', { ascending: false })
          .limit(1);
        q = q.in('plant_id', plantIds);
        const { data, error } = await q.maybeSingle();
        if (error || !data?.reading_datetime) return null;
        return data.reading_datetime as string;
      };
      const stamps = await Promise.all([
        pickLatest('ro_train_readings'),
        pickLatest('well_readings'),
        pickLatest('locator_readings'),
        pickLatest('product_meter_readings'),
      ]);
      let latest: Date | null = null;
      for (const s of stamps) {
        if (!s) continue;
        const d = new Date(s);
        if (Number.isNaN(d.getTime())) continue;
        if (!latest || d.getTime() > latest.getTime()) latest = d;
      }
      return latest;
    },
    staleTime: 5 * 60_000, // 5 minutes
  });
  const dataFreshness = latestReadingAt ?? null;

  // ── Compliance Thresholds (derived from compliance settings, per-plant or global) ──
  const thresholdScope = selectedPlantId || 'global';
  const { data: complianceThresholds } = useQuery({
    queryKey: ['thresholds', thresholdScope],
    queryFn: () => loadThresholds(thresholdScope),
    staleTime: 2 * 60_000,
  });
  const thresholds = complianceThresholds ?? DEFAULT_THRESHOLDS;

  // ── Enhancement ⑥: open incident count for the compliance badge ───────────
  const { data: openIncidentCount, isError: incidentError } = useQuery<number>({
    queryKey: ['open-incidents-count', plantIds],
    enabled: plantIds.length > 0,
    queryFn: async () => {
      const q = supabase
        .from('incidents')
        .select('id', { count: 'exact', head: true })
        .in('status', ['Open', 'InProgress']).in('plant_id', plantIds);
      const { count, error } = await q;
      if (error) throw error;
      return count ?? 0;
    },
    staleTime: 2 * 60_000,
  });

  // View mode controls how trend graphs surface on the dashboard.
  // See `components/dashboard/types.ts` for definitions. Lazy-init
  // from localStorage so the user's preference survives reload
  // without a flash of "inline".
  // Default to 'sections' so clicking a KPI card expands its chart inline.
  // Falls back to whatever was saved in localStorage from a previous visit.
  const [viewMode, setViewMode] = useState<DashboardViewMode>(() => {
    try {
      const v = window.localStorage.getItem(VIEW_MODE_KEY) as DashboardViewMode | null;
      if (v === 'inline' || v === 'sections' || v === 'popup') return v;
    } catch { /* Safari private / quota */ }
    return 'sections';
  });
  // In `sections` mode, this holds the metric key whose chart is
  // currently fold-open. Single-open behaviour — clicking another KPI
  // auto-collapses the previous. `inline` mode shows everything;
  // `popup` mode never sets this (it routes through `modal` instead).
  const [expandedMetric, setExpandedMetric] = useState<string | null>(null);
  const persistViewMode = (m: DashboardViewMode) => {
    setViewMode(m);
    setExpandedMetric(null);
    setModal(null);
    try { window.localStorage.setItem(VIEW_MODE_KEY, m); } catch (err) {
      // Safari private mode / quota errors — view-mode just won't persist.
      console.warn('[Dashboard] could not persist view mode preference:', err);
    }
  };
  // Returns the click handler for chart-bearing KPI cards. Behaviour:
  //   • sections → toggle this metric's collapsible chart (single-open, default)
  //   • popup    → open the TrendModal in a dialog
  //   • inline   → expand the clicked metric in place (inline already shows all
  //                charts; clicking does not switch to sections or overwrite the
  //                user's saved preference — P5-9).
  const handleMetricClick = (metric: string, title: string): (() => void) => {
    return () => {
      if (viewMode === 'sections') {
        setExpandedMetric((prev) => (prev === metric ? null : metric));
      } else if (viewMode === 'popup') {
        setModal({ metric, title });
      } else {
        // inline → keep inline mode; toggle the clicked metric's chart in place
        // (on mobile this expands/collapses the tapped KPI chart without rewriting saved preference — P5-9).
        setExpandedMetric((prev) => (prev === metric ? null : metric));
      }
    };
  };

  const _localDateStr = fmtIsoDate(useNow(30000));
  const [today] = plantDayBounds(_localDateStr);
  const downtimeRange = chartRange === 'MONTHLY' || chartRange === 'CUSTOM'
    ? { from: chartFrom, to: chartTo }
    : { from: fmtIsoDate(new Date(Date.parse(today) - RANGE_DAYS[chartRange] * 86400000)), to: _localDateStr };
  const yesterday = new Date(Date.parse(today) - 86400000).toISOString();
  const _yesterdayKey = fmtIsoDate(yesterday);

  // ── Domain 1: Production (volume, flow, NRW, blending) ─────────────────────
  const prodStats = useProductionStats({
    plantIds,
    today,
    yesterday,
    _localDateStr,
    _yesterdayKey,
  });

  // ── Domain 2: Water Quality (RO trains, well quality, recovery, TDS, NTU) ───
  const qualityStats = useQualityStats({
    plantIds,
    plants: visiblePlants,
    todayWells: prodStats.todayWells,
  });

  // ── Domain 3: Power (meter readings, CT ratios, kWh, power cost, PV ratio) ──
  const powerStats = usePowerStats({
    plantIds,
    today,
    yesterday,
    production: prodStats.production,
  });

  // ── Domain 4: Financials & Costs (chemical, power, total production cost) ────
  const costStats = useCostStats({
    plantIds,
    todayPowerCostPeso: powerStats.powerCostPeso,
  });

  // ── Domain 5: Dashboard Alerts ──────────────────────────────────────────────
  // P3-7: the alarm computation moved to <AlertsRuntime /> in AppShell so that a
  // cold open on any route (not just this one) evaluates alarms instead of
  // showing "All plant systems and sensors operating normally" without having
  // checked anything. Do NOT re-add useDashboardAlerts() here — one mounted
  // instance only, or useTrainAutoOffline writes duplicate status-log rows.

  const selectedPlantName = (selectedPlantId ? visiblePlants[0]?.name : 'All plants') || 'Plant unavailable';

  const can = useCan();
  const workMode = isWorkMode(can);
  const allowPulseView = Boolean(
    searchParams.get('view') || searchParams.get('domain') || searchParams.get('plant'),
  );
  const [activeDomain, setActiveDomain] = useState<PulseDomainTab>(() => {
    const fromUrl = parseDomainTab(searchParams.get('domain'));
    if (fromUrl) return fromUrl;
    try {
      const saved = parseDomainTab(window.sessionStorage.getItem(PULSE_DOMAIN_KEY));
      if (saved) return saved;
    } catch {
      /* sessionStorage unavailable */
    }
    return 'flow';
  });

  useEffect(() => {
    const fromUrl = parseDomainTab(searchParams.get('domain'));
    if (fromUrl && fromUrl !== activeDomain) {
      setActiveDomain(fromUrl);
    }
  }, [searchParams, activeDomain]);

  const handleDomainChange = (next: PulseDomainTab) => {
    setActiveDomain(next);
    try {
      window.sessionStorage.setItem(PULSE_DOMAIN_KEY, next);
    } catch {
      /* sessionStorage unavailable */
    }
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('domain', next);
    setSearchParams(nextParams, { replace: true });
  };

  const handleNavigateProblem = (path: string) => {
    const pid = extractPlantIdFromPath(path);
    if (pid && !plantIds.includes(pid)) return;
    if (pid) {
      setSelectedPlantId(pid);
    }
    navigate(path);
  };

  if (loadingPlants) return <p role="status">Loading plants…</p>;
  if (deepPlant && !allowedPlants.some(p => p.id === deepPlant))
    return <p role="alert">This plant is unavailable. <Link to="/?view=pulse" className="underline">Back to overview</Link></p>;
  if (workMode && !allowPulseView) {
    return <Navigate to="/shift" replace />;
  }

  // D5: with no plants, an empty `plantIds` is not "no filter". PlantPulseHero
  // and PlantHealthStrip both read [] as "show every plant", so an unassigned
  // user gets the explanation instead of those widgets.
  if (!needsAssignment && !plantIds.length) return <p role="alert">No accessible plant in this selection. <button className="underline" onClick={() => setSelectedPlantId(null)}>Clear selection</button></p>;
  if (needsAssignment) {
    return (
      <div className="space-y-4">
        <NoPlantsAssigned />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {incidentError && <p role="alert">Open incident count unavailable.</p>}
      <ExceptionStrip
        incidentsReady={openIncidentCount != null && !incidentError}
        plantIds={plantIds}
        openIncidentCount={openIncidentCount}
        onNavigateProblem={handleNavigateProblem}
      />

      <div>
        <PlantPulseHero
          plantIds={plantIds}
          selectedPlantName={selectedPlantName}
          openIncidentCount={openIncidentCount}
          lastReadingAt={dataFreshness}
          production={prodStats.production}
          dProduction={prodStats.dProduction}
          rawWaterVol={prodStats.rawWaterVol}
          recovery={qualityStats.avgRecovery}
          specificPower={powerStats.pv}
          onOpenDowntime={() => setDowntimeOpen(true)}
          onSelectPlant={(pid) => navigate(`/plants/${pid}`)}
          onViewIncidents={() => navigate('/incidents')}
        />
      </div>

      {(can('operations') || can('ro_trains') || can('data_exports')) && (
        <nav aria-label="Plant records" className="flex flex-wrap items-center gap-x-5 text-sm font-medium text-primary">
          {(can('operations') || can('ro_trains')) && <>
            <Link className="py-3 hover:underline" to="/activities">Log activity</Link>
            <Link className="py-3 hover:underline" to="/history">History</Link>
          </>}
          <CanLink module="data_exports">
            <button type="button" onClick={() => setExportROOpen(true)} className="ml-auto py-3 hover:underline">Export RO logs</button>
          </CanLink>
        </nav>
      )}

      <div className={cn(selectedPlantId && 'hidden md:block')}>
        <PlantHealthStrip
          plantIds={plantIds}
          onSelectPlant={(pid) => navigate(`/plants/${pid}`)}
        />
      </div>

      {/* Unified sticky control bar: domain tabs + range + view-mode (single source) */}
      <DashboardSectionNav
        activeDomain={activeDomain}
        onDomainChange={handleDomainChange}
        viewMode={viewMode}
        onViewModeChange={persistViewMode}
        range={chartRange}
        onRangeChange={setChartRange}
        chartFrom={chartFrom}
        chartTo={chartTo}
        onCustomDatesChange={setChartCustomDates}
        chartYear={chartYear}
        chartMonth={chartMonth}
        onMonthlyPeriodChange={setChartMonthlyPeriod}
      />

      {(activeDomain === 'all' || activeDomain === 'health') && (
        <ActionCenter plantIds={plantIds} />
      )}

      {(activeDomain === 'all' || activeDomain === 'flow') && (
        <div className="space-y-3">
          <CanLink module="ro_trains">
            <TrainReadings stats={qualityStats} />
          </CanLink>
          <OverviewCluster
            consumption={prodStats.consumption}
            dConsumption={prodStats.dConsumption}
            nrw={prodStats.nrw}
            yNrw={prodStats.yNrw}
            rawWaterVol={prodStats.rawWaterVol}
            dRawWater={prodStats.dRawWater}
            roFlowVol={prodStats.roPermeateProduction || (prodStats.todayAllPermeate?.reduce((s: number, r: any) => s + (+r.permeate_meter_delta || 0), 0) || null)}
            dRoFlow={pctDelta(prodStats.roPermeateProduction, prodStats.yRoPermeateProduction)}
            blending={prodStats.blending}
            viewMode={viewMode}
            expandedMetric={expandedMetric}
            plantIds={plantIds}
            onMetricClick={handleMetricClick}
          />
        </div>
      )}

      {(activeDomain === 'all' || activeDomain === 'quality') && (
        <QualityCluster
          avgFeedTds={qualityStats.avgFeedTds}
          roByTrain={qualityStats.roByTrain}
          avgPermTds={qualityStats.avgPermTds}
          avgChlorineResidual={qualityStats.avgChlorineResidual}
          thresholds={thresholds}
          wellsByQuality={qualityStats.wellsByQuality}
          plantCodeById={qualityStats.plantCodeById}
          plantIds={plantIds}
          avgRecovery={qualityStats.avgRecovery}
          avgRawTds={qualityStats.avgRawTds}
          avgRawTurb={qualityStats.avgRawTurb}
          viewMode={viewMode}
          expandedMetric={expandedMetric}
          onMetricClick={handleMetricClick}
        />
      )}

      {(activeDomain === 'all' || activeDomain === 'cost') && (
        <CostCluster
          productionCost={costStats.productionCost}
          costIsStale={costStats.costIsStale}
          costDataDate={costStats.costDataDate}
          powerCost={costStats.powerCost}
          chemCost={costStats.chemCost}
          kwh={powerStats.kwh}
          powerIsStale={powerStats.powerIsStale}
          dKwh={powerStats.dKwh}
          pv={powerStats.pv}
          thresholds={thresholds}
          viewMode={viewMode}
          expandedMetric={expandedMetric}
          plantIds={plantIds}
          onMetricClick={handleMetricClick}
        />
      )}

      {(activeDomain === 'all' || activeDomain === 'health') && (
        <div className="space-y-3">
          <HealthCluster plantIds={plantIds} viewMode={viewMode} />
          <AuditsCluster plantIds={plantIds} />
        </div>
      )}

      <TrendModal open={!!modal} onClose={() => setModal(null)} metric={modal?.metric ?? ''} title={modal?.title ?? ''} plantIds={plantIds} />
      <ExportROPlantLogsDialog
        open={exportROOpen}
        onOpenChange={setExportROOpen}
        defaultPlantId={selectedPlantId}
      />
      <DowntimeEventsModal
        key={JSON.stringify([plantIds, downtimeRange])}
        initialRange={downtimeRange}
        open={downtimeOpen}
        onClose={() => setDowntimeOpen(false)}
        plantId={selectedPlantId || undefined}
        plantName={selectedPlantId ? visiblePlants?.[0]?.name : 'All plants'}
      />
    </div>
  );
}
