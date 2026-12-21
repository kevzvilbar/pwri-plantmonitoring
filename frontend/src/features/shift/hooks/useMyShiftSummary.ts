import { useMemo } from 'react';
import { useMutationState, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { ensureLocators, ensureROTrains, ensureWells } from '@/lib/referenceData';
import { isOfflineRORecord } from '@/lib/hourlyReadingGuard';
import { usePlantMeterConfig } from '@/features/plants/shared';
import { hasQuality, shiftWindow } from '@/features/ro-trains/pretreatment/roundSchedule';
import { useNow } from '@/hooks/useNow';
import { getShiftCycleKey } from '@/lib/shifts';
import { useTrainHourlyGaps, type TrainHourlyGap } from '@/hooks/useTrainHourlyGaps';
import { useMyCorrections } from '@/features/readings/hooks/useMyCorrections';

export interface ShiftTrainDueItem {
  id: string;
  plantId: string;
  label: string;
  loggedThisHour: boolean;
  qualityRecorded?: boolean;
}

export interface ShiftDailyStepItem {
  key: 'locator' | 'well' | 'product' | 'blending' | 'power';
  label: string;
  done: boolean;
  detail: string;
  route: string;
}

export interface NextDueTarget {
  kind: 'hourly' | 'gap' | 'quality' | 'daily';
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
  const dailyDone = dailySteps.filter((s) => s.done).length;
  const samples = trains.filter(t => t.qualityRecorded !== undefined);
  const completed = trainsLogged + dailyDone + samples.filter(t => t.qualityRecorded).length;
  const total = trains.length + dailySteps.length + samples.length;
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

  const dueSample = samples.find(t => !t.qualityRecorded);
  if (dueSample) {
    return {
      completed, total, pct,
      nextDue: {
        kind: 'quality',
        label: dueSample.label + ' · Water quality',
        detail: 'Sample due this shift',
        route: '/activities?task=shift_quality&origin=shift&plant=' + encodeURIComponent(dueSample.plantId) +
          '&train=' + encodeURIComponent(dueSample.id),
      },
    };
  }

  const firstPendingDaily = dailySteps.find((s) => !s.done);
  if (firstPendingDaily) {
    return {
      completed,
      total,
      pct,
      nextDue: {
        kind: 'daily',
        label: `${firstPendingDaily.label} · Daily`,
        detail: firstPendingDaily.detail,
        route: '/activities?origin=shift&task=' + firstPendingDaily.key +
          (activePlantId ? '&plant=' + encodeURIComponent(activePlantId) : ''),
      },
    };
  }

  return { completed, total, pct, nextDue: null };
}

interface RawShiftSnapshot {
  trains: ShiftTrainDueItem[];
  dailySteps: ShiftDailyStepItem[];
  pmDueCount: number;
  pmTotalCount: number;
}

type HourReading = NonNullable<Parameters<typeof isOfflineRORecord>[0]> & {
  train_id: string;
  reading_datetime: string;
};

export function recordedThisHour(rows: HourReading[], start: number) {
  const end = start + 3600000;
  return new Set(rows.filter(row => {
    const time = Date.parse(row.reading_datetime);
    return time >= start && time < end && !isOfflineRORecord(row);
  }).map(row => row.train_id));
}

export function useMyShiftSummary(plantIds: string[], activePlantId: string | null) {
  const qc = useQueryClient();
  const now = useNow();
  const hourStart = new Date(now).setMinutes(0, 0, 0);
  const cycleKey = getShiftCycleKey();
  const scopedDailyPlantId = activePlantId ?? (plantIds.length === 1 ? plantIds[0] : null);
  const plantIdsKey = plantIds.join(',');
  const { config, isLoading: loadingConfig } = usePlantMeterConfig(scopedDailyPlantId);
  // A combined plant view may span different schedules. Only count separate
  // samples for a selected plant. Hourly quality stays in its RO reading.
  const shiftQuality = !!scopedDailyPlantId && config.ro_quality_frequency !== 'hourly';
  const start = shiftQuality ? shiftWindow(now).start.getTime() : hourStart;

  const query = useQuery<RawShiftSnapshot>({
    queryKey: ['my-shift-summary', plantIdsKey, scopedDailyPlantId ?? 'all', cycleKey, hourStart, shiftQuality],
    enabled: plantIds.length > 0 && !loadingConfig,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const dayStart = new Date(now);
      dayStart.setHours(0, 0, 0, 0);
      const dayStartIso = dayStart.toISOString();
      const dayDateStr = `${dayStart.getFullYear()}-${String(dayStart.getMonth() + 1).padStart(2, '0')}-${String(dayStart.getDate()).padStart(2, '0')}`;

      // Shared catalog caches (zero redundant network requests when already warm).
      const [roTrains, currentHourRes, pmTemplatesRes, pmExecsRes] = await Promise.all([
        ensureROTrains(qc, plantIds),
        supabase
          .from('ro_train_readings')
          .select('train_id, reading_datetime, incomplete_reason, feed_flow, permeate_flow, feed_ph, permeate_ph, reject_ph, temperature_c, turbidity_ntu')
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
          .gte('completed_at', dayStartIso),
      ]);

      if (currentHourRes.error) throw currentHourRes.error;
      const loggedTrainIds = recordedThisHour(currentHourRes.data, hourStart);

      const sampled = new Set(currentHourRes.data
        .filter(row => !isOfflineRORecord(row) && hasQuality(row)).map(row => row.train_id));

      const runningTrains = roTrains
        .filter((t) => t.status !== 'Offline' && t.status !== 'Maintenance')
        .sort((a, b) => (Number(a.train_number) || 0) - (Number(b.train_number) || 0));

      const trains: ShiftTrainDueItem[] = runningTrains.map((t) => ({
        id: t.id,
        plantId: t.plant_id,
        label: t.name || `RO ${t.train_number}`,
        loggedThisHour: loggedTrainIds.has(t.id),
        qualityRecorded: shiftQuality ? sampled.has(t.id) : undefined,
      }));

      // Daily walk-list sections scoped to the active plant (or sole assigned plant).
      const dailySteps: ShiftDailyStepItem[] = [];
      if (scopedDailyPlantId) {
        const [
          locators,
          wells,
          locReadsRes,
          wellReadsRes,
          pmMetersRes,
          pmReadsRes,
          blendRes,
          powerRes,
        ] = await Promise.all([
          ensureLocators(qc, [scopedDailyPlantId]),
          ensureWells(qc, [scopedDailyPlantId]),
          supabase
            .from('locator_readings')
            .select('locator_id')
            .eq('plant_id', scopedDailyPlantId)
            .gte('reading_datetime', dayStartIso),
          supabase
            .from('well_readings')
            .select('well_id')
            .eq('plant_id', scopedDailyPlantId)
            .gte('reading_datetime', dayStartIso),
          supabase
            .from('product_meters')
            .select('id')
            .eq('plant_id', scopedDailyPlantId),
          supabase
            .from('product_meter_readings')
            .select('meter_id')
            .eq('plant_id', scopedDailyPlantId)
            .gte('reading_datetime', dayStartIso),
          supabase
            .from('blending_events')
            .select('id')
            .eq('plant_id', scopedDailyPlantId)
            .gte('event_date', dayDateStr)
            .limit(1),
          supabase
            .from('power_readings')
            .select('id')
            .eq('plant_id', scopedDailyPlantId)
            .gte('reading_datetime', dayStartIso)
            .limit(1),
        ]);

        for (const result of [locReadsRes, wellReadsRes, pmMetersRes, pmReadsRes, blendRes, powerRes]) {
          if (result.error) throw result.error;
        }
        if (locators.length > 0) {
          const doneCount = new Set((locReadsRes.data ?? []).map((r) => r.locator_id)).size;
          dailySteps.push({
            key: 'locator',
            label: 'Locators',
            done: doneCount >= locators.length,
            detail: `${doneCount}/${locators.length}`,
            route: '/operations?tab=locator',
          });
        }
        if (wells.length > 0) {
          const doneCount = new Set((wellReadsRes.data ?? []).map((r) => r.well_id)).size;
          dailySteps.push({
            key: 'well',
            label: 'Wells',
            done: doneCount >= wells.length,
            detail: `${doneCount}/${wells.length}`,
            route: '/operations?tab=well',
          });
        }
        const productTotal = pmMetersRes.data?.length ?? 0;
        if (productTotal > 0) {
          const doneCount = new Set((pmReadsRes.data ?? []).map((r) => r.meter_id)).size;
          dailySteps.push({
            key: 'product',
            label: 'Product',
            done: doneCount >= productTotal,
            detail: `${doneCount}/${productTotal}`,
            route: '/operations?tab=product',
          });
        }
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

      return { trains, dailySteps, pmDueCount, pmTotalCount };
    },
  });

  const hourlyGaps = useTrainHourlyGaps(plantIds);
  const myCorrectionsQuery = useMyCorrections();

  const pendingOfflineMutations = useMutationState({
    filters: { status: 'pending', predicate: m => m.state.isPaused },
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
    isError: query.isError,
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
