import { useState, useEffect, useMemo } from 'react';
import { Lamp } from '@/components/ui/Lamp';
import { TrendBadge } from './StatCard';
import { fmtNum } from '@/lib/calculations';
import { usePlants } from '@/hooks/usePlants';
import { useFleetStatus } from '@/hooks/useFleetStatus';
import { useNow } from '@/hooks/useNow';
import { describeFreshness } from '@/shared/freshness';
import { format } from 'date-fns';
import {
  History, ShieldAlert,
} from 'lucide-react';
import { Button } from '@/components/ui/button';

interface PlantPulseHeroProps {
  plantIds: string[];
  selectedPlantName: string;
  openIncidentCount?: number;
  /** Timestamp of the latest known reading. Pass `null` when unknown. */
  lastReadingAt?: Date | null;
  production: number | null;
  dProduction: number | null;
  rawWaterVol?: number | null;
  recovery?: number | null;
  specificPower?: number | null;
  chartData?: any[];
  onOpenDowntime: () => void;
  onSelectPlant?: (plantId: string) => void;
  onViewIncidents?: () => void;
}

export function PlantPulseHero({
  plantIds,
  selectedPlantName,
  openIncidentCount = 0,
  lastReadingAt,
  production,
  dProduction,
  rawWaterVol,
  recovery,
  specificPower,
  chartData,
  onOpenDowntime,
  onSelectPlant,
  onViewIncidents,
}: PlantPulseHeroProps) {
  const { data: plants } = usePlants();
  const [timeStr, setTimeStr] = useState('');

  // Tick every 30 s so "X min ago" advances without a refetch (P4-5)
  const now = useNow(30_000);
  // Map timestamp → { label, tone } using shared freshness thresholds (P4-2)
  const freshness = describeFreshness(lastReadingAt ?? null, now.getTime());

  // Live PHT Clock updated every 10 seconds
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setTimeStr(format(now, 'hh:mm a') + ' PHT');
    };
    updateTime();
    const interval = setInterval(updateTime, 10000);
    return () => clearInterval(interval);
  }, []);

  // Filtered plant list (kept for onSelectPlant drill-down below).
  // Memoized so the fleet hook receives a referentially stable id array
  // (its TanStack key is derived from the joined ids).
  // `plantIds` is authoritative (D5): an empty list means no plants, not "all"
  // — otherwise a user with no visible plants would see every plant's status.
  const activePlants = useMemo(
    () => (plants ?? []).filter((p) => plantIds.includes(p.id)),
    [plants, plantIds],
  );

  const heroPlantIds = useMemo(
    () => (activePlants.length ? activePlants.map((p) => p.id) : plantIds),
    [activePlants, plantIds],
  );

  // Single shared fleet snapshot (wells ∪ locators) — same data the
  // PlantHealthStrip chips render, so hero lamps can never disagree.
  const { counts: fleetCounts } = useFleetStatus(heroPlantIds);

  return (
    <div className="rounded-lg bg-slate-900 text-white">
      <div className="px-5 py-4">
        <div className="relative z-10 flex flex-row items-center justify-between gap-2 pb-2 border-b border-white/10 flex-wrap sm:flex-nowrap">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-lg font-semibold tracking-tight text-white flex items-center gap-1.5">
              <span>Plant overview</span>
            </h1>
            <span className="text-sm text-slate-300">
              {selectedPlantName}
            </span>
            {openIncidentCount > 0 && (
              <button
                type="button"
                onClick={onViewIncidents}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-950/80 text-rose-300 border border-rose-500/40 text-xs font-semibold hover:bg-rose-900/80 transition-colors shadow-xs"
                title={`${openIncidentCount} open incident${openIncidentCount > 1 ? 's' : ''} — click to view`}
              >
                <ShieldAlert className="h-2.5 w-2.5 text-rose-400" aria-hidden />
                <span>{openIncidentCount} open incident{openIncidentCount > 1 ? 's' : ''}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={onOpenDowntime}
              className="h-6.5 text-xs px-2.5 gap-1 font-medium bg-white/10 hover:bg-white/20 border-white/20 text-white shadow-xs rounded-md"
            >
              <History className="h-3 w-3 text-white/80" />
              <span>Downtime Log</span>
            </Button>
            {/* View-mode control lives in the sticky DashboardSectionNav bar — single source. */}
          </div>
        </div>

        {/* ── Main Hero Row: Headline Metric · Live Pulse Status · 7-Day Sparkline · Fleet Lamps ── */}
        <div className="relative z-10 grid grid-cols-1 md:grid-cols-12 gap-2.5 lg:gap-3 items-center pt-2">
          {/* Left: Headline Metric & Status */}
          <div className="md:col-span-4 space-y-0.5">
            <div className="flex items-baseline gap-1.5">
              <span className="readout-num text-2xl sm:text-3xl font-bold leading-none text-white tracking-tight">
                {fmtNum(production)}
              </span>
              <span className="text-xs sm:text-sm font-sans font-normal text-white/70">m³</span>
            </div>
            
            <div className="flex items-center gap-1.5 pt-0.5">
              <span className="text-xs uppercase tracking-wider font-semibold text-white/80">
                Today's Production
              </span>
              {dProduction !== null && <TrendBadge delta={dProduction} />}
            </div>

                        <div className="text-xs text-slate-300/90 flex items-center gap-1 pt-0.5 font-mono tabular-nums">
              {/* Lamp pulses only when data is truly fresh */}
              <Lamp
                tone={freshness.tone === 'fresh' ? 'live' : freshness.tone === 'aging' ? 'warn' : 'muted'}
                size={5}
              />
              <span className={
                freshness.tone === 'fresh'   ? 'text-emerald-400 font-semibold'
                : freshness.tone === 'aging' ? 'text-amber-400 font-semibold'
                : freshness.tone === 'stale' ? 'text-rose-400 font-semibold'
                : 'text-white/50'
              }>
                {freshness.label}
              </span>
              <span className="text-white/30">&bull;</span>
              <span>24h ({timeStr || '—'})</span>
            </div>
          </div>

          {/* Middle: Live Plant Efficiency Trio */}
          <div className="md:col-span-5 flex items-center justify-between bg-black/40 border border-white/15 rounded-lg py-1.5 px-3 backdrop-blur-md shadow-inner divide-x divide-white/10">
            {/* Raw Inflow */}
            <div className="flex-1 px-2 first:pl-0">
              <div className="flex items-center gap-1 mb-0.5">
                <span className="text-xs font-mono font-semibold uppercase tracking-wider text-white/75">
                  Raw Inflow
                </span>
              </div>
              <div className="flex items-baseline gap-1">
                <span className="font-mono text-sm sm:text-base font-bold text-white tracking-tight">
                  {rawWaterVol != null ? fmtNum(rawWaterVol) : '—'}
                </span>
                <span className="text-xs font-mono text-white/60">m³</span>
              </div>
            </div>

            {/* RO Recovery */}
            <div className="flex-1 px-2">
              <div className="flex items-center gap-1 mb-0.5">
                <span className="text-xs font-mono font-semibold uppercase tracking-wider text-white/75">
                  Recovery
                </span>
              </div>
              <div className="flex items-baseline gap-1">
                <span className="font-mono text-sm sm:text-base font-bold text-emerald-400 tracking-tight">
                  {recovery != null ? `${recovery.toFixed(1)}%` : '—'}
                </span>
              </div>
            </div>

            {/* Specific Energy */}
            <div className="flex-1 px-2 last:pr-0">
              <div className="flex items-center gap-1 mb-0.5">
                <span className="text-xs font-mono font-semibold uppercase tracking-wider text-white/75">
                  Spec. Energy
                </span>
              </div>
              <div className="flex items-baseline gap-1">
                <span className="font-mono text-sm sm:text-base font-bold text-white tracking-tight">
                  {specificPower != null ? specificPower.toFixed(2) : '—'}
                </span>
                <span className="text-xs font-mono text-white/60">kWh/m³</span>
              </div>
            </div>
          </div>

          {/* Right: Fleet Health Status Lamps */}
          <div className="md:col-span-3 flex md:flex-col justify-start md:justify-center md:items-end gap-1 text-xs font-mono">
            <div className="flex items-center gap-1.5 px-2.5 py-1.5">
              <span className="flex items-center gap-1">
                <Lamp tone="good" size={5} />
                <span className="font-semibold text-white">{fleetCounts.online}</span>
                <span className="text-slate-300">online</span>
              </span>
              <span className="text-white/20">|</span>
              <span className="flex items-center gap-1">
                <Lamp tone="warn" size={5} />
                <span className="font-semibold text-white">{fleetCounts.stale}</span>
                <span className="text-slate-300">stale</span>
              </span>
              {fleetCounts.offline > 0 && (
                <>
                  <span className="text-white/20">|</span>
                  <span className="flex items-center gap-1">
                    <Lamp tone="muted" size={5} />
                    <span className="font-semibold text-white">{fleetCounts.offline}</span>
                    <span className="text-slate-300">off</span>
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
