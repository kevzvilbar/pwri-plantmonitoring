import { useMemo, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { format, subDays } from 'date-fns';
import { fmtNum, ALERTS } from '@/lib/calculations';
import {
  evaluateROMeterSpike, evaluatePhaseImbalance, evaluatePhaseLoss, dpPsi, type ROMeterKind,
} from '@/lib/roReadingGuards';
import { computeRate, classifyDeviation } from '@/lib/flowRateGuards';
import type { PlantAlert, PlantAlertSeverity } from '@/store/alertStore';
import { useReadingGaps, type ReadingGap, gapDescription } from '@/hooks/useReadingGaps';
import { useDailyMissedAlerts } from '@/features/readings/hooks/useDailyMissedAlerts';
import { useTrainHourlyGaps, type TrainHourlyGap } from '@/hooks/useTrainHourlyGaps';
import { useTrainAutoOffline, type TrainGap } from '@/hooks/useTrainAutoOffline';
import { DEFAULT_THRESHOLDS, type Thresholds } from '@/features/compliance';
import {
  buildOperationProblemLink,
  buildROProblemLink,
} from '@/features/notifications/lib/notificationNavigation';

export interface ROAlertReading {
  id?: string;
  train_id?: string;
  train_number?: number | null;
  train_name?: string | null;
  plant_id?: string | null;
  reading_datetime?: string;
  dp_psi?: number | null;
  permeate_tds?: number | null;
  permeate_ph?: number | null;
  recovery_pct?: number | null;
  feed_meter_delta?: number | null;
  permeate_meter_delta?: number | null;
  reject_meter_delta?: number | null;
  [key: string]: unknown;
}

export interface PretreatmentAlertRow {
  id?: string;
  train_id?: string;
  plant_id?: string;
  afm_units?: unknown;
  filter_housings?: unknown;
  booster_pumps?: unknown;
  [key: string]: unknown;
}

export interface PumpReadingAlertRow {
  id: string;
  train_id: string;
  plant_id?: string;
  pump_type?: string;
  pump_number?: number | string;
  l1_amp?: number | null;
  l2_amp?: number | null;
  l3_amp?: number | null;
  [key: string]: unknown;
}

export interface ChemInventoryAlertRow {
  id: string;
  chemical_name?: string;
  current_stock?: number | null;
  low_stock_threshold?: number | null;
  unit?: string | null;
  plant_id?: string;
  [key: string]: unknown;
}

export interface PowerReadingAlertRow {
  plant_id: string;
  reading_datetime?: string;
  daily_consumption_kwh?: number | null;
  [key: string]: unknown;
}

export interface DashboardAlertsParams {
  selectedPlantId: string | null;
  addAlerts: (alerts: PlantAlert[]) => void;
  /** P3-6: removes alerts whose condition has cleared (was `removeAlerts`). */
  clearConditionAlerts: (ids: string[]) => void;
  plants: { id: string; name?: string | null; code?: string | null }[] | undefined;
  plantIds: string[];
  latestRO: ROAlertReading[] | undefined;
  roAvgFlowByTrain: Map<string, Record<ROMeterKind, number | null>>;
  recentPretreatment: PretreatmentAlertRow[] | undefined;
  latestPumpReadings: PumpReadingAlertRow[] | undefined;
  powerAvgByPlant: Map<string, number>;
  prevPowerRowByPlant: Map<string, { reading_datetime: string }>;
  todayPower: PowerReadingAlertRow[];
  powerIsStale: boolean;
  nrw: number | null;
  nrwBreached: boolean;
  qualityTrainMeta2: Map<string, { plant_id: string; train_number: number | null; train_name: string | null; well_id: string | null; unit_type: string | null }>;
  // Optional overrides for testing or backward compatibility
  feedAlerts?: any[];
  trainGaps?: TrainGap[];
  wellGaps?: ReadingGap[];
  locatorGaps?: ReadingGap[];
  trainHourlyGaps?: TrainHourlyGap[];
  chemInv?: ChemInventoryAlertRow[];
  thresholdsByPlant?: Record<string, Thresholds>;
}

export function useDashboardAlerts({
  selectedPlantId,
  addAlerts,
  clearConditionAlerts,
  plants,
  plantIds,
  latestRO,
  roAvgFlowByTrain,
  recentPretreatment,
  latestPumpReadings,
  powerAvgByPlant,
  prevPowerRowByPlant,
  todayPower,
  powerIsStale,
  nrw,
  nrwBreached,
  qualityTrainMeta2,
  feedAlerts: propFeedAlerts,
  trainGaps: propTrainGaps,
  wellGaps: propWellGaps,
  locatorGaps: propLocatorGaps,
  trainHourlyGaps: propTrainHourlyGaps,
  chemInv: propChemInv,
  thresholdsByPlant: propThresholds,
}: DashboardAlertsParams) {
  // Alert data hooks
  const internalTrainGaps = useTrainAutoOffline(plantIds);
  const { wellGaps: internalWellGaps, locatorGaps: internalLocatorGaps } = useReadingGaps(plantIds);
  const dailyMisses = useDailyMissedAlerts(plantIds);
  const internalTrainHourlyGaps = useTrainHourlyGaps(plantIds);

  const trainGaps = propTrainGaps ?? internalTrainGaps;
  const wellGaps = propWellGaps ?? internalWellGaps;
  const locatorGaps = propLocatorGaps ?? internalLocatorGaps;
  const trainHourlyGaps = propTrainHourlyGaps ?? internalTrainHourlyGaps;

  const { data: internalChemInv } = useQuery({
    queryKey: ['dash-chem', plantIds],
    queryFn: async () => plantIds.length
      ? (await supabase.from('chemical_inventory').select('*').in('plant_id', plantIds)).data ?? []
      : [],
    enabled: plantIds.length > 0 && !propChemInv,
    staleTime: 5 * 60_000,
    refetchInterval: false,
  });
  const chemInv = propChemInv ?? internalChemInv;

  // P5-1 (D5): the feed is scoped by `plantIds` — the caller's visible plants,
  // already narrowed by the picker — not by `selectedPlantId` alone. It used to
  // filter only when a plant was picked, so with "All plants" (or any user with
  // no plants) it pulled downtime / blending / compliance alerts for every
  // plant in the system. An empty list now means "nothing", never "all".
  // Keyed by the ids so a plant change refetches; the ['alerts-feed'] prefix
  // that other code invalidates still matches.
  const feedPlantKey = plantIds.join(',');
  const { data: internalThresholds } = useQuery<Record<string, Thresholds>>({
    queryKey: ['dash-compliance-thresholds', feedPlantKey],
    queryFn: async () => {
      const scopes = ['global', ...plantIds];
      const { data, error } = await supabase
        .from('compliance_thresholds')
        .select('scope, thresholds')
        .in('scope', scopes);
      if (error) return {};
      const map: Record<string, Thresholds> = {};
      (data ?? []).forEach((row) => {
        if (row.scope && row.thresholds) map[row.scope] = row.thresholds as unknown as Thresholds;
      });
      return map;
    },
    enabled: plantIds.length > 0 && !propThresholds,
    staleTime: 10 * 60_000,
    refetchInterval: false,
  });
  const thresholdsByPlant = propThresholds ?? internalThresholds ?? {};
  const { data: internalFeed } = useQuery<{ count: number; alerts: any[] }>({
    queryKey: ['alerts-feed', feedPlantKey],
    queryFn: async () => {
      const days = 30;
      const since = format(subDays(new Date(), Math.max(1, days)), 'yyyy-MM-dd');
      const alerts: any[] = [];

      let qDt = supabase.from('downtime_events')
        .select('id, plant_id, subsystem, duration_hrs, event_date')
        .gte('event_date', since);
      qDt = qDt.in('plant_id', plantIds);
      const { data: dtRows, error: dtErr } = await qDt;
      if (dtErr) throw dtErr;
      const eventsByDay = new Map<string, any[]>();
      (dtRows ?? []).forEach((d: any) => {
        const day = String(d.event_date ?? '').slice(0, 10);
        if (!eventsByDay.has(day)) eventsByDay.set(day, []);
        eventsByDay.get(day)!.push(d);
      });
      eventsByDay.forEach((evs, day) => {
        const total = evs.reduce((s, e) => s + (Number(e.duration_hrs) || 0), 0);
        const longOnes = evs.filter((e) => (Number(e.duration_hrs) || 0) >= 12);
        if (longOnes.length) {
          alerts.push({
            id: `downtime-${longOnes[0].plant_id}-${day}`,
            kind: 'downtime', severity: 'high', date: day, plant_id: longOnes[0].plant_id,
            title: `Prolonged shutdown · ${longOnes[0].subsystem}`,
            detail: `${longOnes[0].duration_hrs}h`, count: longOnes.length,
          });
        } else if (evs.length >= 3 && total >= 6) {
          alerts.push({
            id: `downtime-${evs[0].plant_id}-${day}`,
            kind: 'downtime', severity: 'medium', date: day, plant_id: evs[0].plant_id,
            title: `Abnormal downtime · ${evs.length} events / ${total.toFixed(1)}h`,
            detail: 'Multiple short shutdowns.', count: evs.length,
          });
        }
      });

      const sinceBlending = format(subDays(new Date(), 2), 'yyyy-MM-dd');
      let qBe = supabase.from('blending_events')
        .select('id, plant_id, well_name, volume_m3, event_date')
        .gte('event_date', sinceBlending).order('event_date', { ascending: false }).limit(50);
      qBe = qBe.in('plant_id', plantIds);
      const { data: beRows, error: beErr } = await qBe;
      if (beErr) throw beErr;
      (beRows ?? []).forEach((d) => {
        alerts.push({
          id: `blending-${d.id}`,
          kind: 'blending', severity: 'info',
          date: String(d.event_date ?? '').slice(0, 10), plant_id: d.plant_id,
          title: `Blending · ${d.well_name}`,
          detail: `Injected ${d.volume_m3} m³ into product water.`,
        });
      });

      let qSnap = supabase.from('compliance_snapshots')
        .select('plant_id, evaluated_at, violations')
        .order('evaluated_at', { ascending: false }).limit(20);
      qSnap = qSnap.in('plant_id', plantIds);
      const { data: snapRows, error: snapErr } = await qSnap;
      if (snapErr) throw snapErr;
      const seen = new Set<string>();
      (snapRows ?? []).forEach((s: any) => {
        const pid = s.plant_id ?? '';
        if (seen.has(pid)) return;
        seen.add(pid);
        for (const v of s.violations ?? []) {
          if (v.code === 'recovery_pct_under') {
            alerts.push({
              id: `recovery-${pid}`,
              kind: 'recovery', severity: v.severity ?? 'medium',
              date: String(s.evaluated_at ?? '').slice(0, 10), plant_id: pid,
              title: 'Recovery below threshold',
              detail: `Recovery ${v.value}% vs. min ${v.threshold}%`,
            });
            break;
          }
        }
      });

      const sevRank: Record<string, number> = { high: 0, medium: 1, low: 2, info: 3 };
      alerts.sort((a, b) => {
        const r = (sevRank[a.severity] ?? 9) - (sevRank[b.severity] ?? 9);
        if (r !== 0) return r;
        return Number(String(b.date ?? '').replace(/-/g, '') || 0) - Number(String(a.date ?? '').replace(/-/g, '') || 0);
      });
      const capped = alerts.slice(0, 80);
      return { count: capped.length, alerts: capped };
    },
    enabled: !propFeedAlerts && plantIds.length > 0,
    retry: false,
    staleTime: 5 * 60_000,
    refetchInterval: false,
  });
  const feedAlerts = propFeedAlerts ?? internalFeed?.alerts ?? [];

  const plantNameById = useMemo(() => {
    const m = new Map<string, string>();
    (plants ?? []).forEach((p) => m.set(p.id, p.name ?? p.id));
    return m;
  }, [plants]);

  const roMeterSpikes = useMemo(() => {
    const byTrain = new Map<string, ROAlertReading[]>();
    (latestRO ?? []).forEach((r) => {
      const key = String(r.train_id ?? 'unknown');
      if (!byTrain.has(key)) byTrain.set(key, []);
      byTrain.get(key)!.push(r);
    });
    const spikes: { row: ROAlertReading; kind: ROMeterKind; result: ReturnType<typeof evaluateROMeterSpike> }[] = [];
    byTrain.forEach((rows, trainId) => {
      const sorted = [...rows].sort(
        (a, b) => new Date(a.reading_datetime ?? 0).getTime() - new Date(b.reading_datetime ?? 0).getTime(),
      );
      const avgRates = roAvgFlowByTrain.get(trainId);
      for (let i = 1; i < sorted.length; i++) {
        const hoursElapsed =
          (new Date(sorted[i].reading_datetime ?? 0).getTime() - new Date(sorted[i - 1].reading_datetime ?? 0).getTime()) / 3_600_000;
        (['feed', 'permeate', 'reject'] as ROMeterKind[]).forEach((kind) => {
          const col = `${kind}_meter_delta`;
          const result = evaluateROMeterSpike(kind, sorted[i][col] as number | null, hoursElapsed, avgRates?.[kind] ?? null);
          if (result.tier === 'critical') spikes.push({ row: sorted[i], kind, result });
        });
      }
    });
    return spikes;
  }, [latestRO, roAvgFlowByTrain]);

  const pretreatmentAlerts = useMemo(() => {
    type PretreatAlert = {
      trainId: string; plantId: string; severity: PlantAlertSeverity;
      title: string; description: string; idSuffix: string; readingId?: string;
    };
    const out: PretreatAlert[] = [];
    const byTrain = new Map<string, PretreatmentAlertRow[]>();
    (recentPretreatment ?? []).forEach((r) => {
      const key = String(r.train_id ?? 'unknown');
      if (!byTrain.has(key)) byTrain.set(key, []);
      byTrain.get(key)!.push(r);
    });
    byTrain.forEach((rows, trainId) => {
      const latest = rows[0];
      const prior = rows[1];
      const meta = qualityTrainMeta2.get(trainId);
      const plantId = latest.plant_id ?? meta?.plant_id ?? '';
      const trainLabel = meta?.train_name ?? (meta?.train_number != null ? `Train ${meta.train_number}` : 'Train');

      const afmUnits = Array.isArray(latest.afm_units) ? latest.afm_units : [];
      afmUnits.forEach((u: any) => {
        const dp = u.dp_psi ?? dpPsi(u.in_psi, u.out_psi);
        if (dp != null && dp >= ALERTS.pretreatment_afm_dp_max) {
          out.push({
            trainId, plantId, severity: 'warning', readingId: latest.id,
            idSuffix: `afm-dp-${trainId}-${u.unit}`,
            title: `AFM ${u.unit} DP high: ${dp} psi`,
            description: `${trainLabel} — AFM/MMF unit ${u.unit} differential pressure at ${dp} psi (limit: ${ALERTS.pretreatment_afm_dp_max} psi) — backwash likely needed`,
          });
        }
      });

      const filterHousings = Array.isArray(latest.filter_housings) ? latest.filter_housings : [];
      filterHousings.forEach((h: any) => {
        const dp = dpPsi(h.in_psi, h.out_psi);
        if (dp != null && dp >= ALERTS.pretreatment_filter_housing_dp_max) {
          out.push({
            trainId, plantId, severity: 'warning', readingId: latest.id,
            idSuffix: `housing-dp-${trainId}-${h.unit}`,
            title: `Filter Housing ${h.unit} DP high: ${dp} psi`,
            description: `${trainLabel} — filter housing ${h.unit} differential pressure at ${dp} psi (limit: ${ALERTS.pretreatment_filter_housing_dp_max} psi) — cartridge/bag replacement likely needed`,
          });
        }
      });

      if (prior) {
        const priorByUnit = new Map<number, any>();
        const priorPumps = Array.isArray(prior.booster_pumps) ? prior.booster_pumps : [];
        priorPumps.forEach((p: any) => { if (p.unit != null) priorByUnit.set(+p.unit, p); });
        const latestPumps = Array.isArray(latest.booster_pumps) ? latest.booster_pumps : [];
        latestPumps.forEach((p: any) => {
          const amp = p.amperage != null ? +p.amperage : null;
          const prevAmp = priorByUnit.get(+p.unit)?.amperage ?? null;
          if (
            amp != null && prevAmp != null && prevAmp > 1 &&
            amp > prevAmp * ALERTS.pretreatment_pump_amp_spike_multiplier
          ) {
            out.push({
              trainId, plantId, severity: 'warning', readingId: latest.id,
              idSuffix: `booster-amp-${trainId}-${p.unit}`,
              title: `Booster Pump ${p.unit} amperage spike: ${amp}A`,
              description: `${trainLabel} — booster pump ${p.unit} reading ${amp}A vs. ${prevAmp}A last reading — check for mis-key or pump fault`,
            });
          }
        });
      }
    });
    return out;
  }, [recentPretreatment, qualityTrainMeta2]);

  const pumpElectricalAlerts = useMemo(() => {
    type PumpAlert = {
      trainId: string; plantId: string; severity: PlantAlertSeverity;
      title: string; description: string; idSuffix: string;
    };
    const out: PumpAlert[] = [];
    (latestPumpReadings ?? []).forEach((r) => {
      const meta = qualityTrainMeta2.get(r.train_id);
      const plantId = r.plant_id ?? meta?.plant_id ?? '';
      const trainLabel = meta?.train_name ?? (meta?.train_number != null ? `Train ${meta.train_number}` : 'Train');
      const pumpLabel = `${r.pump_type === 'Booster' ? 'Booster' : 'HPP'} Pump ${r.pump_number}`;

      const loss = evaluatePhaseLoss(r.l1_amp, r.l2_amp, r.l3_amp);
      if (loss) {
        out.push({
          trainId: r.train_id, plantId, severity: 'critical',
          idSuffix: `pump-phase-loss-${r.id}`,
          title: `${pumpLabel}: possible phase loss`,
          description: `${trainLabel} — one or more phases reading near 0A while others are running (L1 ${r.l1_amp ?? '—'}A / L2 ${r.l2_amp ?? '—'}A / L3 ${r.l3_amp ?? '—'}A)`,
        });
      } else {
        const imbalance = evaluatePhaseImbalance(r.l1_amp, r.l2_amp, r.l3_amp);
        if (imbalance.tier !== 'ok' && imbalance.pct != null) {
          out.push({
            trainId: r.train_id, plantId,
            severity: imbalance.tier === 'critical' ? 'critical' : 'warning',
            idSuffix: `pump-imbalance-${r.id}`,
            title: `${pumpLabel} current imbalance: ${imbalance.pct.toFixed(0)}%`,
            description: `${trainLabel} — phase current imbalance ${imbalance.pct.toFixed(0)}% (L1 ${r.l1_amp ?? '—'}A / L2 ${r.l2_amp ?? '—'}A / L3 ${r.l3_amp ?? '—'}A) — check motor windings/connections`,
          });
        }
      }
    });
    return out;
  }, [latestPumpReadings, qualityTrainMeta2]);

  useEffect(() => {
    const storeAlerts: PlantAlert[] = [];
    const clearedConditionIds: string[] = [];

    trainGaps.forEach((g) => {
      storeAlerts.push({
        id:          `train-gap-${g.train_id}`,
        severity:    'warning',
        title:       `Train ${g.train_number} — no reading`,
        description: `No reading in ${g.hours_gap.toFixed(1)}h — auto-flagged Offline`,
        source:      'RO Trains',
        plantId:     g.plant_id,
        timestamp:   Date.now(),
        linkPath:    buildROProblemLink({ plantId: g.plant_id, trainId: g.train_id, mode: 'hourly' }),
      });
    });

    // Consolidate hourly gaps per (train_id, source_table) so a single train with
    // multiple missed windows across 48h emits one summary alert per log type instead
    // of flooding the Alerts feed with identical-looking cards.
    const hourlyGapsByTrainSource = new Map<string, TrainHourlyGap[]>();
    trainHourlyGaps.forEach((g) => {
      const key = `${g.train_id}|${g.source_table}`;
      const list = hourlyGapsByTrainSource.get(key) ?? [];
      list.push(g);
      hourlyGapsByTrainSource.set(key, list);
      // Clear legacy per-window alert IDs if any remain in memory
      clearedConditionIds.push(`train-hourly-gap-${g.train_id}-${g.source_table}-${g.gap.gapStartAt}`);
    });

    hourlyGapsByTrainSource.forEach((group) => {
      const sorted = [...group].sort(
        (a, b) => new Date(b.gap.gapEndAt).getTime() - new Date(a.gap.gapEndAt).getTime(),
      );
      const primary = sorted[0];
      const totalMissed = sorted.reduce((sum, item) => sum + item.gap.missedHours, 0);
      const tab = primary.source_table === 'ro_train_readings' ? 'ro' : 'pretreat';
      const label = tab === 'ro' ? 'RO Train' : 'Pre-Treatment';

      const formatWindow = (item: TrainHourlyGap) => {
        const start = new Date(item.gap.gapStartAt);
        const end = new Date(new Date(item.gap.gapEndAt).getTime() - 1);
        return `${format(start, 'MMM d')} ${format(start, 'HH:mm')}–${format(end, 'HH:mm')}`;
      };

      const description =
        sorted.length === 1
          ? `${label} reading not logged (${formatWindow(primary)}) — log why`
          : `${label} readings not logged: ${sorted.slice(0, 2).map(formatWindow).join(', ')}${sorted.length > 2 ? ` +${sorted.length - 2} more` : ''} — log why`;

      storeAlerts.push({
        id:          `train-hourly-gap-${primary.train_id}-${primary.source_table}`,
        severity:    'warning',
        title:       `Train ${primary.train_number} — ${totalMissed} hr${totalMissed === 1 ? '' : 's'} missing${sorted.length > 1 ? ` (${sorted.length} spans)` : ''}`,
        description,
        source:      'RO Trains',
        plantId:     primary.plant_id,
        timestamp:   Date.now(),
        linkPath:    buildROProblemLink({
          plantId: primary.plant_id,
          trainId: primary.train_id,
          mode: 'log',
          logTab: tab,
          highlightId: `gap:${primary.gap.gapStartAt}`,
        }),
      });
    });

    wellGaps.forEach((g) => {
      storeAlerts.push({
        id:          `well-gap-${g.entity_id}`,
        severity:    g.hours_gap >= 96 ? 'critical' : 'warning',
        title:       `${g.entity_name} — no reading`,
        description: gapDescription(g),
        source:      'Wells',
        plantId:     g.plant_id,
        timestamp:   Date.now(),
        linkPath:    buildOperationProblemLink({ tab: 'well', plantId: g.plant_id, highlightId: g.entity_id }),
      });
    });

    locatorGaps.forEach((g) => {
      storeAlerts.push({
        id:          `locator-gap-${g.entity_id}`,
        severity:    g.hours_gap >= 96 ? 'critical' : 'warning',
        title:       `${g.entity_name} — no reading`,
        description: gapDescription(g),
        source:      'Locators',
        plantId:     g.plant_id,
        timestamp:   Date.now(),
        linkPath:    buildOperationProblemLink({ tab: 'locator', plantId: g.plant_id, highlightId: g.entity_id }),
      });
    });

    dailyMisses.forEach((m) => {
      storeAlerts.push({
        id:          m.id,
        severity:    'warning',
        title:       `${m.name} — no reading`,
        description: 'Nothing logged yesterday or today',
        source:      m.kind === 'product' ? 'Product meters' : 'Power',
        plantId:     m.plantId,
        timestamp:   Date.now(),
        linkPath:    buildOperationProblemLink({ tab: m.kind, plantId: m.plantId, highlightId: m.meterId }),
      });
    });

    if (nrwBreached && nrw != null) {
      storeAlerts.push({
        id:          'nrw-threshold',
        severity:    'critical',
        title:       `NRW Water Loss: ${nrw}%`,
        description: `Non-revenue water is above the 10% threshold — inspect for leaks or meter inaccuracies.`,
        source:      'NRW',
        plantId:     selectedPlantId ?? '',
        timestamp:   Date.now(),
        linkPath:    selectedPlantId ? `/?plant=${selectedPlantId}#overview` : '/#overview',
      });
    } else {
      clearConditionAlerts(['nrw-threshold']);
    }

    const latestPerTrain = new Map<string, ROAlertReading>();
    (latestRO ?? []).forEach((r) => {
      const key = String(r.train_id ?? r.train_number ?? 'unknown');
      if (!latestPerTrain.has(key)) latestPerTrain.set(key, r);
    });

    latestPerTrain.forEach((r) => {
      const pid        = r.plant_id ?? selectedPlantId ?? '';
      const trainLabel = r.train_name ?? (r.train_number != null ? `Train ${r.train_number}` : 'Train');
      const link       = buildROProblemLink({
        plantId: pid,
        trainId: r.train_id,
        mode: 'log',
        logTab: 'ro',
        highlightId: r.id,
      });
      const dp = r.dp_psi ?? 0;
      if (dp > 40) {
        storeAlerts.push({
          id:          `dp-${r.train_id}-${r.train_number}`,
          severity:    'critical',
          title:       `DP alert: ${dp} psi`,
          description: `${trainLabel} — differential pressure above 40 psi (current: ${dp} psi)`,
          source:      'RO Trains',
          plantId:     pid,
          timestamp:   Date.now(),
          linkPath:    link,
        });
      } else if (dp >= 35) {
        storeAlerts.push({
          id:          `dp-warn-${r.train_id}-${r.train_number}`,
          severity:    'warning',
          title:       `DP approaching limit: ${dp} psi`,
          description: `${trainLabel} — differential pressure at ${dp} psi (limit: 40 psi)`,
          source:      'RO Trains',
          plantId:     pid,
          timestamp:   Date.now(),
          linkPath:    link,
        });
      }
      const plantThresholds = thresholdsByPlant[pid] ?? thresholdsByPlant['global'] ?? DEFAULT_THRESHOLDS;
      const permTdsMax = plantThresholds.permeate_tds_max ?? DEFAULT_THRESHOLDS.permeate_tds_max;
      const permTdsWarn = permTdsMax * 0.9;
      const tds = r.permeate_tds;
      const critId = `tds-${r.train_id}-${r.train_number}`;
      const warnId = `tds-warn-${r.train_id}-${r.train_number}`;
      const legacyId = `high-tds-${r.train_id}`;

      if (tds != null && tds > permTdsMax) {
        storeAlerts.push({
          id:          critId,
          severity:    'critical',
          title:       `High Permeate TDS: ${fmtNum(tds, 0)} ppm`,
          description: `${trainLabel} — permeate TDS at ${fmtNum(tds, 0)} ppm exceeds ${permTdsMax} ppm limit`,
          source:      'RO Trains',
          plantId:     pid,
          timestamp:   Date.now(),
          linkPath:    link,
        });
        clearedConditionIds.push(warnId, legacyId);
      } else if (tds != null && tds >= permTdsWarn) {
        storeAlerts.push({
          id:          warnId,
          severity:    'warning',
          title:       `TDS approaching limit: ${fmtNum(tds, 0)} ppm`,
          description: `${trainLabel} — permeate TDS at ${fmtNum(tds, 0)} ppm (limit: ${permTdsMax} ppm)`,
          source:      'RO Trains',
          plantId:     pid,
          timestamp:   Date.now(),
          linkPath:    link,
        });
        clearedConditionIds.push(critId, legacyId);
      } else if (tds != null) {
        clearedConditionIds.push(critId, warnId, legacyId);
      }
      if (r.permeate_ph != null && (r.permeate_ph < 6.5 || r.permeate_ph > 8.5)) {
        storeAlerts.push({
          id:          `ph-${r.train_id}-${r.train_number}`,
          severity:    'warning',
          title:       `pH out of range: ${r.permeate_ph}`,
          description: `${trainLabel} — pH outside 6.5–8.5 safe range`,
          source:      'RO Trains',
          plantId:     pid,
          timestamp:   Date.now(),
          linkPath:    link,
        });
      }
      if (r.recovery_pct != null && r.recovery_pct < 70) {
        storeAlerts.push({
          id:          `recovery-${r.train_id}-${r.train_number}`,
          severity:    'warning',
          title:       `Low recovery: ${r.recovery_pct.toFixed(1)}%`,
          description: `${trainLabel} — recovery rate below 70% (current: ${r.recovery_pct.toFixed(1)}%)`,
          source:      'RO Trains',
          plantId:     pid,
          timestamp:   Date.now(),
          linkPath:    link,
        });
      }
    });

    (chemInv ?? []).forEach((c) => {
      if ((c.current_stock ?? 0) < (c.low_stock_threshold ?? 0)) {
        storeAlerts.push({
          id:          `stock-${c.id}`,
          severity:    'warning',
          title:       `Low stock: ${c.chemical_name}`,
          description: `Current: ${c.current_stock} ${c.unit ?? ''} — below threshold ${c.low_stock_threshold}`,
          source:      'Chemical Inventory',
          plantId:     c.plant_id ?? selectedPlantId ?? '',
          timestamp:   Date.now(),
          // P2-3: /chemicals is outside OPERATOR_ALLOWED_PATHS, so an
          // operator tapping this alert bounced to / with an "Access
          // restricted" toast. Chemical Dosing lives in RO Trains, which
          // every role can open. /chemicals stays as a redirect shim for
          // old bookmarks (see pages/Chemicals.tsx).
          linkPath:    buildROProblemLink({
            plantId: c.plant_id ?? selectedPlantId,
            mode: 'dosing',
          }),
        });
      }
    });

    feedAlerts.forEach((a: any, i: number) => {
      storeAlerts.push({
        id:          a.id ?? `feed-${a.kind ?? 'alert'}-${i}-${a.title}`,
        severity:    a.severity === 'high' ? 'critical' : a.severity === 'medium' ? 'warning' : 'info',
        title:       a.title ?? 'Alert',
        description: a.detail ?? '',
        source:      a.kind === 'downtime' ? 'Downtime' : a.kind === 'blending' ? 'Blending' : 'Recovery',
        plantId:     a.plant_id ?? selectedPlantId ?? '',
        timestamp:   a.date ? new Date(a.date).getTime() : Date.now(),
        linkPath:    a.kind === 'blending'
          ? buildOperationProblemLink({ tab: 'blending', plantId: a.plant_id ?? selectedPlantId })
          : buildROProblemLink({ plantId: a.plant_id ?? selectedPlantId, mode: 'overview' }),
      });
    });

    pretreatmentAlerts.forEach((a) => {
      storeAlerts.push({
        id:          a.idSuffix,
        severity:    a.severity,
        title:       a.title,
        description: a.description,
        source:      'Pre-Treatment',
        plantId:     a.plantId || selectedPlantId || '',
        timestamp:   Date.now(),
        linkPath:    buildROProblemLink({
          plantId: a.plantId,
          trainId: a.trainId,
          mode: 'log',
          logTab: 'pretreat',
          highlightId: a.readingId,
        }),
      });
    });

    pumpElectricalAlerts.forEach((a) => {
      storeAlerts.push({
        id:          a.idSuffix,
        severity:    a.severity,
        title:       a.title,
        description: a.description,
        source:      'Booster Pumps',
        plantId:     a.plantId || selectedPlantId || '',
        timestamp:   Date.now(),
        linkPath:    buildROProblemLink({
          plantId: a.plantId,
          trainId: a.trainId,
          mode: 'log',
          logTab: 'pretreat',
        }),
      });
    });

    (powerIsStale ? [] : (todayPower ?? [])).forEach((r) => {
      const pid = r.plant_id ?? selectedPlantId ?? '';
      const todayKwh = Number(r.daily_consumption_kwh);
      const avgRate = powerAvgByPlant.get(pid) ?? null;
      const prevRow = prevPowerRowByPlant.get(pid);
      const hoursElapsed = prevRow && r.reading_datetime
        ? (new Date(r.reading_datetime).getTime() - new Date(prevRow.reading_datetime).getTime()) / 3_600_000
        : null;
      const rate = computeRate(Number.isFinite(todayKwh) ? todayKwh : null, hoursElapsed);
      const result = classifyDeviation(rate, avgRate, ALERTS.power_spike_multiplier);
      if (result.tier === 'critical') {
        storeAlerts.push({
          id:          `power-spike-${pid}-${r.reading_datetime}`,
          severity:    'warning',
          title:       `Power spike: ${fmtNum(todayKwh, 0)} kWh`,
          description: `${plantNameById.get(pid) ?? 'Plant'} — consumption rate ${result.rate!.toFixed(1)} kWh/hr is ${result.deviationPct}% above the 14-day average (${result.avgRate!.toFixed(1)} kWh/hr)`,
          source:      'Power',
          plantId:     pid,
          timestamp:   Date.now(),
          linkPath:    buildOperationProblemLink({ tab: 'power', plantId: pid }),
        });
      }
    });

    roMeterSpikes.forEach(({ row, kind, result }) => {
      const pid = row.plant_id ?? selectedPlantId ?? '';
      const trainLabel = row.train_name ?? (row.train_number != null ? `Train ${row.train_number}` : 'Train');
      storeAlerts.push({
        id:          `ro-meter-spike-${kind}-${row.id ?? row.train_id}-${row.reading_datetime}`,
        severity:    'critical',
        title:       `${result.label} meter reading error`,
        description: `${trainLabel} — ${result.detail}`,
        source:      'RO Trains',
        plantId:     pid,
        timestamp:   Date.now(),
        linkPath:    buildROProblemLink({
          plantId: pid,
          trainId: row.train_id,
          mode: 'log',
          logTab: 'ro',
          highlightId: row.id,
        }),
      });
    });

    const dedupedMap = new Map<string, PlantAlert>();
    storeAlerts.forEach((a) => dedupedMap.set(a.id, a));
    addAlerts(Array.from(dedupedMap.values()));

    if (clearedConditionIds.length > 0) {
      clearConditionAlerts(clearedConditionIds);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dailyMisses, trainGaps, wellGaps, locatorGaps, trainHourlyGaps, latestRO, chemInv, feedAlerts, selectedPlantId, nrw, nrwBreached,
      pretreatmentAlerts, pumpElectricalAlerts, roMeterSpikes, todayPower, powerIsStale, powerAvgByPlant, plantNameById, thresholdsByPlant]);

  return { plantNameById, roMeterSpikes, pretreatmentAlerts, pumpElectricalAlerts };
}

