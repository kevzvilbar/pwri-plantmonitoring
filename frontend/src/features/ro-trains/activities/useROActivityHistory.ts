import { useQuery } from '@tanstack/react-query';
import { isSameDay } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { isOfflineRORecord } from '@/lib/hourlyReadingGuard';
import { hasQuality, shiftWindow } from '../pretreatment/roundSchedule';
import {
  extractBackwashSummary,
  extractLastFilterChange,
  type PretreatHistoryRow,
  type TrainActivitySnapshot,
} from './activitySummary';

const EMPTY_SNAPSHOT: TrainActivitySnapshot = {
  lastBackwashAt: null,
  backwashUnits: [],
  lastFilterChange: null,
  shiftQuality: null,
  dailyPower: null,
  lastCipAt: null,
  lastDosingAt: null,
};

interface RoQualityRow {
  reading_datetime: string;
  feed_flow: number | null;
  permeate_flow: number | null;
  incomplete_reason: string | null;
  feed_ph: number | null;
  permeate_ph: number | null;
  reject_ph: number | null;
  temperature_c: number | null;
  turbidity_ntu: number | null;
}

interface RoPowerRow {
  reading_datetime: string;
  power_meter_reading_kwh: number | null;
  power_delta_kwh: number | null;
  specific_energy_kwh_m3: number | null;
}

export function useROActivityHistory(plantId: string, trainId: string | null) {
  const now = new Date();
  const { start } = shiftWindow(now);

  return useQuery<TrainActivitySnapshot>({
    queryKey: ['ro-activity-history', plantId, trainId ?? 'all', start.getTime()],
    enabled: Boolean(plantId),
    staleTime: 60_000,
    queryFn: async () => {
      if (!plantId) return EMPTY_SNAPSHOT;

      let pretreatQuery = supabase
        .from('ro_pretreatment_readings')
        .select(
          'id, train_id, reading_datetime, backwash_start, backwash_end, mmf_readings, afm_units, bag_filters_changed, remarks',
        )
        .eq('plant_id', plantId)
        .order('reading_datetime', { ascending: false })
        .limit(100);
      if (trainId) {
        pretreatQuery = pretreatQuery.eq('train_id', trainId);
      }

      let qualityQuery = supabase
        .from('ro_train_readings')
        .select(
          'reading_datetime, feed_flow, permeate_flow, incomplete_reason, feed_ph, permeate_ph, reject_ph, temperature_c, turbidity_ntu',
        )
        .eq('plant_id', plantId)
        .gte('reading_datetime', start.toISOString())
        .order('reading_datetime', { ascending: false })
        .limit(60);
      if (trainId) {
        qualityQuery = qualityQuery.eq('train_id', trainId);
      }

      let powerQuery = supabase
        .from('ro_train_readings')
        .select(
          'reading_datetime, power_meter_reading_kwh, power_delta_kwh, specific_energy_kwh_m3',
        )
        .eq('plant_id', plantId)
        .not('power_meter_reading_kwh', 'is', null)
        .order('reading_datetime', { ascending: false })
        .limit(1);
      if (trainId) {
        powerQuery = powerQuery.eq('train_id', trainId);
      }

      let cipQuery = supabase
        .from('cip_logs')
        .select('start_datetime, end_datetime, created_at')
        .eq('plant_id', plantId)
        .order('created_at', { ascending: false })
        .limit(1);
      if (trainId) {
        cipQuery = cipQuery.eq('train_id', trainId);
      }

      const dosingQuery = supabase
        .from('chemical_dosing_logs')
        .select('log_datetime, created_at')
        .eq('plant_id', plantId)
        .order('log_datetime', { ascending: false })
        .limit(1);

      const [pretreatRes, qualityRes, powerRes, cipRes, dosingRes] = await Promise.all([
        pretreatQuery,
        qualityQuery,
        powerQuery,
        cipQuery,
        dosingQuery,
      ]);

      if (pretreatRes.error) throw pretreatRes.error;
      if (qualityRes.error) throw qualityRes.error;
      if (powerRes.error) throw powerRes.error;

      const pretreatRows = (pretreatRes.data ?? []) as PretreatHistoryRow[];
      const { lastBackwashAt, backwashUnits } = extractBackwashSummary(pretreatRows);
      const lastFilterChange = extractLastFilterChange(pretreatRows);

      const qualityRows = (qualityRes.data ?? []) as RoQualityRow[];
      const latestCompleteSample = qualityRows
        .filter((row) => !isOfflineRORecord(row))
        .find(hasQuality);

      const shiftQuality = latestCompleteSample
        ? {
            recordedAt: latestCompleteSample.reading_datetime,
            feed_ph: latestCompleteSample.feed_ph as number,
            permeate_ph: latestCompleteSample.permeate_ph as number,
            reject_ph: latestCompleteSample.reject_ph as number,
            temperature_c: latestCompleteSample.temperature_c as number,
            turbidity_ntu: latestCompleteSample.turbidity_ntu as number,
          }
        : null;

      const latestPower = ((powerRes.data ?? [])[0] ?? null) as RoPowerRow | null;
      const dailyPower =
        latestPower && latestPower.power_meter_reading_kwh != null
          ? {
              recordedAt: latestPower.reading_datetime,
              readingKwh: latestPower.power_meter_reading_kwh,
              deltaKwh: latestPower.power_delta_kwh,
              secEnergy: latestPower.specific_energy_kwh_m3,
              recordedToday: isSameDay(new Date(latestPower.reading_datetime), new Date()),
            }
          : null;

      const cipRow = !cipRes.error ? (cipRes.data ?? [])[0] : null;
      const lastCipAt = cipRow
        ? (cipRow.end_datetime ?? cipRow.start_datetime ?? cipRow.created_at ?? null)
        : null;

      const dosingRow = !dosingRes.error ? (dosingRes.data ?? [])[0] : null;
      const lastDosingAt = dosingRow ? (dosingRow.log_datetime ?? dosingRow.created_at ?? null) : null;

      return {
        lastBackwashAt,
        backwashUnits,
        lastFilterChange,
        shiftQuality,
        dailyPower,
        lastCipAt,
        lastDosingAt,
      };
    },
  });
}
