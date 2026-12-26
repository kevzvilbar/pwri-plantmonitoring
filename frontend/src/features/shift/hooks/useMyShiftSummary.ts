import { useMemo } from 'react';
import { useMutationState, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { ensureLocators, ensureROTrains, ensureWells } from '@/lib/referenceData';
import { isOfflineRORecord } from '@/lib/hourlyReadingGuard';
import { usePlantMeterConfig } from '@/features/plants/shared';
import { hasQuality, shiftWindow } from '@/features/ro-trains/pretreatment/roundSchedule';
import { useNow } from '@/hooks/useNow';
import { fmtIsoDate } from '@/shared/format';
import { useCan } from '@/hooks/usePermission';
import { dailyCounts, meterChecks, plantDayBounds, type Check } from '../plantDay';
import { useTrainHourlyGaps, type TrainHourlyGap } from '@/hooks/useTrainHourlyGaps';
import { useMyCorrections } from '@/features/readings/hooks/useMyCorrections';

export interface ShiftTrainDueItem {
  id: string;
  plantId: string;
  label: string;
  loggedThisHour: boolean;
  qualityRecorded?: boolean;
  powerRecorded?: boolean;
}

export interface ShiftDailyStepItem {
  checks?: Check[];
  key: 'locator' | 'well' | 'product' | 'blending' | 'power';
  label: string;
  done: boolean;
  detail: string;
  route: string;
}

export interface NextDueTarget {
  kind: 'hourly' | 'gap' | 'quality' | 'daily' | 'power';
  label: string;
  detail: string;
  route: string;
}

export interface ComputeShiftProgressInput {
  trains: readonly ShiftTrainDueItem[];
  hourlyGaps: readonly TrainHourlyGap[];
  dailySteps: readonly ShiftDailyStepItem[];
  activePlantId?: string | null;
}

export interface ShiftProgressResult {
  completed: number;
  total: number;
  pct: number;
  nextDue: NextDueTarget | null;
}

/**
 * Pure shift progress calculator used by `/shift` and covered by unit tests.
 * Priority for `nextDue`:
 *   1. First running RO train not yet logged in the current clock hour
 *   2. First unexplained hourly gap
 *   3. First outstanding water quality sample
 *   4. First incomplete daily section
 *   5. null ("All caught up for this shift")
 */
export function computeShiftProgress({
  trains,
  hourlyGaps,
  dailySteps,
  activePlantId,
}: ComputeShiftProgressInput): ShiftProgressResult {
  const trainsLogged = trains.filter((t) => t.loggedThisHour).length;
  const {done:dailyDone,total:dailyTotal}=dailyCounts(dailySteps);
  const samples = trains.filter((t) => t.qualityRecorded !== undefined);
  const power = trains.filter((t) => t.powerRecorded !== undefined);
  const completed =
    power.filter((t) => t.powerRecorded).length +
    trainsLogged +
    dailyDone +
    samples.filter((t) => t.qualityRecorded).length;
  const total = trains.length + dailyTotal + samples.length + power.length;
  const pct = total > 0 ? Math.round((completed / total) * 100) : 100;

  const firstDueTrain = trains.find((t) => !t.loggedThisHour);
  if (firstDueTrain) {
    return {
      completed,
      total,
      pct,
      nextDue: {
        kind: 'hourly',
        label: `${firstDueTrain.label} · Hourly`,
        detail: 'Due this clock hour',
        route: `/activities?task=ro&origin=shift&plant=${encodeURIComponent(firstDueTrain.plantId)}&train=${encodeURIComponent(firstDueTrain.id)}`,
      },
    };
  }

  const firstGap = hourlyGaps[0];
  if (firstGap) {
    return {
      completed,
      total,
      pct,
      nextDue: {
        kind: 'gap',
        label: `RO ${firstGap.train_number} · Missing hour`,
        detail: 'Unexplained hourly gap needs a reason',
        route: `/ro-trains?tab=overview&log=1&plant=${encodeURIComponent(firstGap.plant_id)}&train=${encodeURIComponent(firstGap.train_id)}`,
      },
    };
  }

  const dueSample = samples.find((t) => !t.qualityRecorded);
  if (dueSample) {
    return {
      completed,
      total,
      pct,
      nextDue: {
        kind: 'quality',
        label: dueSample.label + ' · Water quality',
        detail: 'Sample due this shift',
        route:
          '/activities?task=shift_quality&origin=shift&plant=' +
          encodeURIComponent(dueSample.plantId) +
          '&train=' +
          encodeURIComponent(dueSample.id),
      },
    };
  }

  const trainPower = power.find((t) => !t.powerRecorded);
  if (trainPower)
    return {
      completed,
      total,
      pct,
      nextDue: {
        kind: 'power',
        label: trainPower.label + ' · Train power',
        detail: 'Daily power reading',
        route:
          '/activities?task=power_reading&origin=shift&plant=' +
          encodeURIComponent(trainPower.plantId) +
          '&train=' +
          encodeURIComponent(trainPower.id),
      },
    };
  const firstPendingDaily = dailySteps.find((s) => !s.done);
  if (firstPendingDaily) {
    const asset = firstPendingDaily.checks?.find((a) => a.state === 'Due today');
    return {
      completed,
      total,
      pct,
      nextDue: {
        kind: 'daily',
        label: asset?.name ?? `${firstPendingDaily.label} · Daily`,
        detail: firstPendingDaily.detail,
        route:
          '/activities?origin=shift&task=' +
          firstPendingDaily.key +
          (activePlantId ? '&plant=' + encodeURIComponent(activePlantId) : '') +
          (asset ? '&asset=' + encodeURIComponent(asset.id) : ''),
      },
    };
  }

  return { completed, total, pct, nextDue: null };
}

interface RawShiftSnapshot {
  trains: ShiftTrainDueItem[];
  dailySteps: ShiftDailyStepItem[];
  pmDueCount: number;
  pmUnavailable?: boolean;
  pmTotalCount: number;
}

type HourReading = NonNullable<Parameters<typeof isOfflineRORecord>[0]> & {
  train_id: string;
  reading_datetime: string;
};

export function recordedThisHour(rows: HourReading[], start: number) {
  const end = start + 3600000;
  return new Set(
    rows
      .filter((row) => {
        const time = Date.parse(row.reading_datetime);
        return time >= start && time < end && !isOfflineRORecord(row);
      })
      .map((row) => row.train_id),
  );
}

export function useMyShiftSummary(plantIds: string[], activePlantId: string | null) {
  const qc = useQueryClient();
  const now = useNow();
  const can = useCan();
  const ro = can('ro_trains');
  const daily = can('operations');
  const hourStart = Math.floor(+now / 3600000) * 3600000;
  const dayDateStr = fmtIsoDate(now);
  const [dayStartIso, dayEndIso] = plantDayBounds(dayDateStr);
  const scopedDailyPlantId = activePlantId ?? (plantIds.length === 1 ? plantIds[0] : null);
  const plantIdsKey = plantIds.join(',');
  const { config, isLoading: loadingConfig } = usePlantMeterConfig(scopedDailyPlantId);
  // A combined plant view may span different schedules. Only count separate
  // samples for a selected plant. Hourly quality stays in its RO reading.
  const shiftQuality = !!scopedDailyPlantId && config.ro_quality_frequency !== 'hourly';
  const dailyPower =
    !!scopedDailyPlantId &&
    config.ro_has_per_train_electricity !== false &&
    config.ro_power_frequency !== 'hourly';
  const sampleStart = shiftQuality ? +shiftWindow(now).start : hourStart;
  const start = dailyPower ? Math.min(Date.parse(dayStartIso), sampleStart) : sampleStart;

  const query = useQuery<RawShiftSnapshot>({
    queryKey: [
      'my-shift-summary',
      plantIdsKey,
      scopedDailyPlantId ?? 'all',
      dayDateStr,
      hourStart,
      shiftQuality,
      dailyPower,
      ro,
      daily,
    ],
    enabled: plantIds.length > 0 && !loadingConfig,
    staleTime: 0,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      // Shared catalog caches (zero redundant network requests when already warm).
      const [roTrains, currentHourRes, pmTemplatesRes, pmExecsRes] = await Promise.all([
        ro ? ensureROTrains(qc, plantIds) : [],
        !ro
          ? null
          : supabase
              .from('ro_train_readings')
              .select(
                'train_id, reading_datetime, incomplete_reason, feed_flow, permeate_flow, power_meter_reading_kwh, feed_ph, permeate_ph, reject_ph, temperature_c, turbidity_ntu',
              )
              .in('plant_id', plantIds)
              .gte('reading_datetime', new Date(start).toISOString())
              .lt('reading_datetime', new Date(hourStart + 3600000).toISOString()),
        supabase
          .from('checklist_templates')
          .select('id', { count: 'exact', head: true })
          .in('plant_id', plantIds),
        supabase
          .from('checklist_executions')
          .select('template_id')
          .in('plant_id', plantIds)
          .gte('completed_at', dayStartIso)
          .lt('completed_at', dayEndIso),
      ]);

      if (currentHourRes?.error) throw currentHourRes.error;
      const hourRows = currentHourRes?.data ?? [];
      const loggedTrainIds = recordedThisHour(hourRows, hourStart);

      const sampled = new Set(
        hourRows
          .filter(
            (row) =>
              Date.parse(row.reading_datetime) >= sampleStart && !isOfflineRORecord(row) && hasQuality(row),
          )
          .map((row) => row.train_id),
      );

      const powered = new Set(
        hourRows
          .filter(
            (row) =>
              Date.parse(row.reading_datetime) >= Date.parse(dayStartIso) &&
              !isOfflineRORecord(row) &&
              row.power_meter_reading_kwh != null,
          )
          .map((row) => row.train_id),
      );
      const runningTrains = roTrains
        .filter((t) => t.status !== 'Offline' && t.status !== 'Maintenance')
        .sort((a, b) => (Number(a.train_number) || 0) - (Number(b.train_number) || 0));

      const trains: ShiftTrainDueItem[] = runningTrains.map((t) => ({
        id: t.id,
        plantId: t.plant_id,
        label: t.name || `RO ${t.train_number}`,
        loggedThisHour: loggedTrainIds.has(t.id),
        powerRecorded: dailyPower ? powered.has(t.id) : undefined,
        qualityRecorded: shiftQuality ? sampled.has(t.id) : undefined,
      }));

      // Daily walk-list sections scoped to the active plant (or sole assigned plant).
      const dailySteps: ShiftDailyStepItem[] = [];
      if (daily && scopedDailyPlantId) {
        const [
          locators,
          wells,
          locReadsRes,
          wellReadsRes,
          pmMetersRes,
          pmReadsRes,
          blendRes,
          powerRes,
          gapReasons,
        ] = await Promise.all([
          ensureLocators(qc, [scopedDailyPlantId]),
          ensureWells(qc, [scopedDailyPlantId]),
          supabase
            .from('locator_readings')
            .select('locator_id')
            .eq('plant_id', scopedDailyPlantId)
            .gte('reading_datetime', dayStartIso)
            .lt('reading_datetime', dayEndIso),
          supabase
            .from('well_readings')
            .select('well_id')
            .eq('plant_id', scopedDailyPlantId)
            .gte('reading_datetime', dayStartIso)
            .lt('reading_datetime', dayEndIso),
          supabase
            .from('product_meters')
            .select('id,name,status,is_derived')
            .eq('plant_id', scopedDailyPlantId),
          supabase
            .from('product_meter_readings')
            .select('meter_id')
            .eq('plant_id', scopedDailyPlantId)
            .gte('reading_datetime', dayStartIso)
            .lt('reading_datetime', dayEndIso),
          supabase
            .from('blending_events')
            .select('id')
            .eq('plant_id', scopedDailyPlantId)
            .eq('event_date', dayDateStr)
            .limit(1),
          supabase
            .from('power_readings')
            .select('id')
            .eq('plant_id', scopedDailyPlantId)
            .gte('reading_datetime', dayStartIso)
            .lt('reading_datetime', dayEndIso)
            .limit(1),
          supabase
            .from('reading_gap_reasons')
            .select('entity_type,entity_id')
            .eq('plant_id', scopedDailyPlantId)
            .eq('gap_date', dayDateStr)
            .eq('meter_key', ''),
        ]);

        for (const result of [
          locReadsRes,
          wellReadsRes,
          pmMetersRes,
          pmReadsRes,
          blendRes,
          powerRes,
          gapReasons,
        ]) {
          if (result.error) throw result.error;
        }
        const gaps = (key: string) =>
          (gapReasons.data ?? []).flatMap((g) => (g.entity_type === key && g.entity_id ? [g.entity_id] : []));
        function add(key: 'well' | 'locator' | 'product', label: string, checks: Check[]) {
          if (!checks.length) return;
          const count = checks.filter((c) => c.state !== 'Due today').length;
          dailySteps.push({
            key,
            label,
            checks,
            done: count === checks.length,
            detail: count + '/' + checks.length,
            route: '/operations?tab=' + key,
          });
        }
        add(
          'locator',
          'Locators',
          meterChecks(
            locators,
            (locReadsRes.data ?? []).map((r) => r.locator_id),
            gaps('locator'),
          ),
        );
        add(
          'well',
          'Wells',
          meterChecks(
            wells,
            (wellReadsRes.data ?? []).map((r) => r.well_id),
            gaps('well'),
          ),
        );
        add(
          'product',
          'Product meters',
          meterChecks(
            pmMetersRes.data ?? [],
            (pmReadsRes.data ?? []).map((r) => r.meter_id),
            gaps('product'),
          ),
        );
        const blendDone = Boolean(blendRes.data && blendRes.data.length > 0);
        dailySteps.push({
          key: 'blending',
          label: 'Blending',
          done: blendDone,
          detail: blendDone ? 'Logged' : 'Pending',
          route: '/operations?tab=blending',
        });
        const powerDone = Boolean(powerRes.data && powerRes.data.length > 0);
        dailySteps.push({
          key: 'power',
          label: 'Power',
          done: powerDone,
          detail: powerDone ? 'Logged' : 'Pending',
          route: '/operations?tab=power',
        });
      }

      const pmTotalCount = pmTemplatesRes.error ? 0 : (pmTemplatesRes.count ?? 0);
      const pmDoneToday = pmExecsRes.error
        ? 0
        : new Set((pmExecsRes.data ?? []).map((r) => r.template_id)).size;
      const pmDueCount = Math.max(0, pmTotalCount - pmDoneToday);

      return {
        trains,
        dailySteps,
        pmDueCount,
        pmTotalCount,
        pmUnavailable: !!(pmTemplatesRes.error || pmExecsRes.error),
      };
    },
  });

  const hourlyGaps = useTrainHourlyGaps(ro ? plantIds : []);
  const myCorrectionsQuery = useMyCorrections();

  const pendingOfflineMutations = useMutationState({
    filters: { status: 'pending', predicate: (m) => m.state.isPaused },
    select: (m) => m.state.submittedAt,
  });

  const trains = useMemo(() => query.data?.trains ?? [], [query.data?.trains]);
  const dailySteps = useMemo(() => query.data?.dailySteps ?? [], [query.data?.dailySteps]);

  const progress = useMemo(
    () =>
      computeShiftProgress({
        trains,
        hourlyGaps,
        dailySteps,
        activePlantId: scopedDailyPlantId,
      }),
    [trains, hourlyGaps, dailySteps, scopedDailyPlantId],
  );

  const correctionCounts = useMemo(() => {
    const rows = myCorrectionsQuery.data ?? [];
    let pending = 0;
    let decided = 0;
    for (const r of rows) {
      if (r.status === 'pending') pending += 1;
      else if (r.status === 'approved' || r.status === 'rejected') decided += 1;
    }
    return { pending, decided, total: rows.length };
  }, [myCorrectionsQuery.data]);

  return {
    isLoading: loadingConfig || query.isLoading,
    pmUnavailable: query.data?.pmUnavailable,
    isError: query.isError,
    isPaused: query.isPaused,
    refresh: () => qc.invalidateQueries({ queryKey: ['my-shift-summary'] }),
    hasSnapshot: !!query.data,
    canLogRO: ro,
    canLogDaily: daily,
    canReview: can('my_corrections'),
    canMaintain: can('pm_schedule'),
    canSeeAlerts: can('alerts'),
    canSeeOverview: can('dashboard'),
    refetch: query.refetch,
    trains,
    dailySteps,
    hourlyGaps,
    progress,
    pmDueCount: query.data?.pmDueCount ?? 0,
    pmTotalCount: query.data?.pmTotalCount ?? 0,
    correctionCounts,
    pendingOfflineCount: pendingOfflineMutations.length,
    scopedDailyPlantId,
  };
}
