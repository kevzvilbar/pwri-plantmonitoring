import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { type Database } from '@/integrations/supabase/types';
import { useAppStore } from '@/store/appStore';
import { usePlants } from '@/hooks/usePlants';
import { useROTrainsForPlant } from '@/hooks/useROTrains';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { fmtNum } from '@/lib/calculations';
import { cn } from '@/lib/utils';
import { deriveTrainStatus, TrainCard } from './index';
import { loadThresholds, DEFAULT_THRESHOLDS } from '@/features/compliance';
import { useTrainHourlyGaps, type TrainHourlyGap } from '@/hooks/useTrainHourlyGaps';
import { Search, X, ShieldAlert, Gauge, LayoutGrid, ChevronDown, Download } from 'lucide-react';
import { PlantPicker } from './shared/PlantPicker';
import { ExportDowntimeDialog } from './components/ExportDowntimeDialog';

// ─── Overview Dashboard ───────────────────────────────────────────────────────
export function Overview() {
  const { selectedPlantId, setSelectedPlantId, clearConditionAlerts } = useAppStore();
  const [plantId, setPlantId] = useState(selectedPlantId ?? '');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Running' | 'Maintenance' | 'Offline'>('All');
  const [viewMode, setViewMode] = useState<'compact' | 'diagnostics'>('diagnostics');
  const [search, setSearch] = useState('');
  const [showOfflineMobile, setShowOfflineMobile] = useState(false);
  const [exportDowntimeOpen, setExportDowntimeOpen] = useState(false);
  const { data: plants } = usePlants();
  const currentPlantName = plants?.find((p) => p.id === plantId)?.name ?? '';
  const lastSyncedPlantRef = useRef<string | null>(null);
  useEffect(() => {
    if (selectedPlantId === lastSyncedPlantRef.current) return;
    lastSyncedPlantRef.current = selectedPlantId;
    setPlantId(selectedPlantId ?? '');
  }, [selectedPlantId]);

  // ── Deep-link from an alert: /ro-trains?tab=overview&plant=<id>&train=<id>&log=1&logTab=ro|pretreat&highlight=<readingId> ──
  const [searchParams, setSearchParams] = useSearchParams();
  const deepPlant     = searchParams.get('plant');
  const deepTrain     = searchParams.get('train');
  const deepLog       = searchParams.get('log') === '1';
  const deepLogTab    = (searchParams.get('logTab') === 'pretreat' ? 'pretreat' : 'ro') as 'ro' | 'pretreat';
  const deepHighlight = searchParams.get('highlight') ?? undefined;
  useEffect(() => { if (deepPlant) setPlantId(deepPlant); }, [deepPlant]);
  useEffect(() => {
    if (!deepTrain) return;
    setStatusFilter('All');
    setSearch('');
  }, [deepTrain]);

  const clearDeepLinkParams = useCallback(() => {
    const sp = new URLSearchParams(searchParams);
    sp.delete('plant'); sp.delete('train'); sp.delete('log'); sp.delete('logTab'); sp.delete('highlight');
    setSearchParams(sp, { replace: true });
  }, [searchParams, setSearchParams]);

  const { data: trains } = useROTrainsForPlant(plantId);

  const { data: thresholds } = useQuery({
    queryKey: ['thresholds', plantId || 'global'],
    queryFn: () => loadThresholds(plantId || 'global'),
    enabled: !!plantId,
    staleTime: 60_000,
  });

  const trainIds    = (trains ?? []).map((t: any) => t.id);
  const trainIdsKey = trainIds.join(',');

  // EGRESS: no refetchInterval — this query key is in useTrainDataRealtime's
  // invalidation list, so a real write already triggers a refetch within
  // moments via realtime. Blind 3-minute polling on top of that was
  // duplicate egress, not added freshness (see ROTrainsPage.tsx, which
  // shares this exact cache entry rather than fetching it a second time).
  const { data: lastReadings } = useQuery({
    queryKey: ['ro-last-all', trainIdsKey],
    queryFn: async () => {
      if (!trainIds.length) return {};
      type RoTrainReadingRow = Database['public']['Tables']['ro_train_readings']['Row'];
      const { data } = await supabase.from('ro_train_readings_latest' as unknown as 'ro_train_readings')
        .select('*')
        .in('train_id', trainIds)
        .returns<RoTrainReadingRow[]>();
      const map: Record<string, any> = {};
      for (const r of data ?? []) { map[r.train_id] = r; }
      return map;
    },
    enabled: trainIds.length > 0,
    staleTime: 5 * 60_000,
  });

  // EGRESS: same reasoning as lastReadings above — 'ro-spark' is also in
  // useTrainDataRealtime's invalidation list, so it no longer needs its own
  // refetchInterval; realtime (or the 5-min background-sync sweep as a
  // fallback) drives the refresh instead.
  const { data: sparkData } = useQuery({
    queryKey: ['ro-spark', trainIdsKey],
    queryFn: async () => {
      if (!trainIds.length) return {};
      const { data } = await supabase.from('ro_train_readings')
        .select('train_id, recovery_pct, permeate_tds, reading_datetime')
        .in('train_id', trainIds).order('reading_datetime', { ascending: false })
        .limit(trainIds.length * 14);
      const map: Record<string, any[]> = {};
      for (const r of data ?? []) {
        if (!map[r.train_id]) map[r.train_id] = [];
        if (map[r.train_id].length < 12) map[r.train_id].push(r);
      }
      return map;
    },
    enabled: trainIds.length > 0,
    staleTime: 5 * 60_000,
  });

  const trainHourlyGaps = useTrainHourlyGaps(plantId ? [plantId] : []);
  const hourlyGapsByTrain = useMemo(() => {
    const m: Record<string, TrainHourlyGap[]> = {};
    trainHourlyGaps.forEach((g) => { (m[g.train_id] ??= []).push(g); });
    return m;
  }, [trainHourlyGaps]);

  const PERM_TDS_LIMIT = thresholds?.permeate_tds_max ?? DEFAULT_THRESHOLDS.permeate_tds_max;

  useEffect(() => {
    if (!plantId || !trains?.length) return;
    // P3-7 / Bug 3 fix: TDS alarm evaluation is owned centrally by AlertsRuntime (useDashboardAlerts).
    // Clear any lingering legacy high-tds alerts created by previous versions.
    clearConditionAlerts((trains ?? []).map((t: any) => `high-tds-${t.id}`));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plantId, trains?.length]);

  const filtered = (trains ?? []).filter((t: any) => {
    const effectiveStatus = deriveTrainStatus(t, lastReadings?.[t.id]);
    const matchStatus = statusFilter === 'All' || effectiveStatus === statusFilter;
    const matchSearch = !search || `train ${t.train_number}`.toLowerCase().includes(search.toLowerCase()) || String(t.train_number).includes(search);
    return matchStatus && matchSearch;
  });

  const sortedFiltered = useMemo(() => {
    const statusPriority: Record<string, number> = {
      Running: 0,
      Maintenance: 1,
      Offline: 2,
    };
    return [...filtered].sort((a: any, b: any) => {
      const statusA = statusPriority[deriveTrainStatus(a, lastReadings?.[a.id])] ?? 99;
      const statusB = statusPriority[deriveTrainStatus(b, lastReadings?.[b.id])] ?? 99;
      if (statusA !== statusB) return statusA - statusB;
      return (Number(a.train_number) || 0) - (Number(b.train_number) || 0);
    });
  }, [filtered, lastReadings]);

  const { activeTrains, offlineTrains } = useMemo(() => {
    const active: any[] = [];
    const offline: any[] = [];
    for (const t of sortedFiltered) {
      const st = deriveTrainStatus(t, lastReadings?.[t.id]);
      if (st === 'Offline') {
        offline.push(t);
      } else {
        active.push(t);
      }
    }
    return { activeTrains: active, offlineTrains: offline };
  }, [sortedFiltered, lastReadings]);

  const STATUS_FILTERS = [
    { key: 'All', label: 'All', dot: null },
    { key: 'Running', label: 'Running', dot: 'bg-accent' },
    { key: 'Maintenance', label: 'Maintenance', dot: 'bg-warn' },
    { key: 'Offline', label: 'Offline', dot: 'bg-rose-500' },
  ] as const;

  return (
    <div className="space-y-3">
      {/* ── Control & Filter Toolbar ── */}
      <div className="p-1.5 rounded-xl border border-border/50 bg-card flex flex-wrap gap-2 items-center justify-between">
        <div className="hidden sm:flex items-center gap-2 flex-1 min-w-[180px] max-w-xs">
          <div className="flex-1">
            <PlantPicker
              value={plantId}
              onChange={(newId) => {
                setPlantId(newId);
                setSelectedPlantId(newId || null);
              }}
            />
          </div>
        </div>

        {/* Status Filter Segmented Controls */}
        <div className="flex items-center gap-0.5 bg-muted/40 p-0.5 rounded-lg border border-border/40">
          {STATUS_FILTERS.map(({ key, label, dot }) => {
            const isActive = statusFilter === key;
            return (
              <button
                key={key}
                onClick={() => setStatusFilter(key)}
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-all',
                  isActive
                    ? 'bg-background text-foreground shadow-xs border border-border/50 font-semibold'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/40'
                )}
              >
                {dot && <span className={cn('h-1.5 w-1.5 rounded-full', dot)} />}
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* View Mode Segmented Controls */}
        <div className="flex items-center gap-0.5 bg-muted/40 p-0.5 rounded-lg border border-border/40">
          <button
            onClick={() => setViewMode('diagnostics')}
            title="Diagnostics mode: Complete industrial SCADA telemetry (Hydraulics, DP, Salt Rejection, Quality, Energy)"
            className={cn(
              'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-all',
              viewMode === 'diagnostics'
                ? 'bg-background text-foreground shadow-xs border border-border/50 font-semibold'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted/40'
            )}
          >
            <Gauge className="h-3 w-3" />
            <span>Diagnostics</span>
          </button>
          <button
            onClick={() => setViewMode('compact')}
            title="Compact mode: Summary gauges"
            className={cn(
              'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-all',
              viewMode === 'compact'
                ? 'bg-background text-foreground shadow-xs border border-border/50 font-semibold'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted/40'
            )}
          >
            <LayoutGrid className="h-3 w-3" />
            <span>Compact</span>
          </button>
        </div>

        {/* Search train */}
        <div className="relative min-w-[140px] sm:min-w-[180px]">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground h-3 w-3" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search train…"
            className="w-full h-8 pl-7 pr-6 rounded-lg border border-border/50 bg-background text-xs font-medium focus:outline-none focus:ring-1 focus:ring-ring placeholder:text-muted-foreground/50 transition-colors"
            id="overview-plant"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-0.5"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        {plantId && (trains?.length ?? 0) > 0 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setExportDowntimeOpen(true)}
            className="h-8 gap-1.5 text-xs shrink-0"
            title="Download downtime events and missing-hour logs across RO trains"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Downtime</span>
          </Button>
        )}
      </div>


      {/* ── Train Grid ── */}
      {statusFilter === 'All' && activeTrains.length > 0 && offlineTrains.length > 0 ? (
        <div className="space-y-4">
          {/* Active Production Trains */}
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-2xs font-semibold text-muted-foreground uppercase tracking-wider">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0 animate-pulse" />
              <span>Active Production Trains ({activeTrains.length})</span>
              <div className="h-px bg-border/40 flex-1" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {activeTrains.map((t: any) => (
                <TrainCard
                  key={t.id}
                  train={t}
                  last={lastReadings?.[t.id] ?? null}
                  spark={sparkData?.[t.id] ?? []}
                  permTdsLimit={PERM_TDS_LIMIT}
                  hourlyGaps={hourlyGapsByTrain[t.id] ?? []}
                  autoOpenLog={deepLog && deepTrain === t.id}
                  autoOpenTab={deepLogTab}
                  autoOpenHighlightId={deepHighlight}
                  onAutoOpenConsumed={clearDeepLinkParams}
                  viewMode={viewMode}
                />
              ))}
            </div>
          </div>

          {/* Offline / Standby Units (Collapsible on mobile) */}
          <div className="space-y-2 pt-1">
            <button
              type="button"
              onClick={() => setShowOfflineMobile((prev) => !prev)}
              className="w-full flex items-center justify-between gap-2 text-2xs font-semibold text-muted-foreground uppercase tracking-wider hover:text-foreground transition-colors py-1 text-left"
            >
              <div className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-500 shrink-0" />
                <span>Offline / Standby Units ({offlineTrains.length})</span>
                <span className="sm:hidden text-3xs font-normal normal-case text-muted-foreground/80 bg-muted/60 px-1.5 py-0.5 rounded border border-border/40">
                  {showOfflineMobile ? 'Tap to hide' : 'Tap to expand'}
                </span>
              </div>
              <div className="h-px bg-border/40 flex-1 hidden sm:block" />
              <ChevronDown
                className={cn(
                  'h-3.5 w-3.5 sm:hidden text-muted-foreground transition-transform duration-200',
                  showOfflineMobile && 'rotate-180'
                )}
              />
            </button>
            <div
              className={cn(
                'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5',
                !showOfflineMobile && 'hidden sm:grid'
              )}
            >
              {offlineTrains.map((t: any) => (
                <TrainCard
                  key={t.id}
                  train={t}
                  last={lastReadings?.[t.id] ?? null}
                  spark={sparkData?.[t.id] ?? []}
                  permTdsLimit={PERM_TDS_LIMIT}
                  hourlyGaps={hourlyGapsByTrain[t.id] ?? []}
                  autoOpenLog={deepLog && deepTrain === t.id}
                  autoOpenTab={deepLogTab}
                  autoOpenHighlightId={deepHighlight}
                  onAutoOpenConsumed={clearDeepLinkParams}
                  viewMode={viewMode}
                />
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {sortedFiltered.map((t: any) => (
            <TrainCard
              key={t.id}
              train={t}
              last={lastReadings?.[t.id] ?? null}
              spark={sparkData?.[t.id] ?? []}
              permTdsLimit={PERM_TDS_LIMIT}
              hourlyGaps={hourlyGapsByTrain[t.id] ?? []}
              autoOpenLog={deepLog && deepTrain === t.id}
              autoOpenTab={deepLogTab}
              autoOpenHighlightId={deepHighlight}
              onAutoOpenConsumed={clearDeepLinkParams}
              viewMode={viewMode}
            />
          ))}
        </div>
      )}

      {plantId && !sortedFiltered.length && (
        <Card className="p-6 text-center space-y-1 rounded-xl border border-dashed shadow-none">
          <p className="text-xs font-semibold text-foreground">No trains match your filter</p>
          <p className="text-3xs text-muted-foreground">Try resetting the status filter or searching for another train number.</p>
        </Card>
      )}

      {!plantId && (
        <Card className="p-6 text-center space-y-1 rounded-xl border border-dashed shadow-none">
          <p className="text-xs font-semibold text-foreground">Select a plant</p>
          <p className="text-3xs text-muted-foreground">Choose a facility from the picker above to load its RO train topology.</p>
        </Card>
      )}

      {plantId && (
        <ExportDowntimeDialog
          open={exportDowntimeOpen}
          onOpenChange={setExportDowntimeOpen}
          plantId={plantId}
          plantName={currentPlantName}
          trains={trains ?? []}
        />
      )}
    </div>
  );
}
