import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { hasQuality, shiftWindow } from '../roundSchedule';
import { isOfflineRORecord } from '@/lib/hourlyReadingGuard';
import {fmtIsoDate} from '@/shared/format';

export function useRoundSchedule(trainId: string, dt: string, power: boolean) {
  const at = new Date(dt);
  const valid = Number.isFinite(at.getTime());
  const { shift, start, end } = shiftWindow(valid ? at : new Date());
  const quality = useQuery({
    queryKey: ['ro-shift-quality', trainId, start.getTime()],
    enabled: !!trainId && valid,
    queryFn: async () => {
      const { data, error } = await supabase.from('ro_train_readings')
        .select('reading_datetime,feed_flow,permeate_flow,incomplete_reason,feed_ph,permeate_ph,reject_ph,temperature_c,turbidity_ntu')
        .eq('train_id', trainId).gte('reading_datetime', start.toISOString()).lt('reading_datetime', end.toISOString())
        .order('reading_datetime', { ascending: false });
      if (error) throw error;
      return data.filter(row => !isOfflineRORecord(row)).find(hasQuality) ?? null;
    },
  });
  const energy = useQuery({
    queryKey: ['ro-power-period', trainId, dt],
    enabled: !!trainId && valid && power,
    queryFn: async () => {
      const { data: last, error } = await supabase.from('ro_train_readings')
        .select('reading_datetime,power_meter_reading_kwh').eq('train_id', trainId)
        .not('power_meter_reading_kwh', 'is', null).lte('reading_datetime', at.toISOString())
        .order('reading_datetime', { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      if (!last) return null;
      const from = new Date(last.reading_datetime);
      const minutes = (at.getTime() - from.getTime()) / 60000;
      const { data, error: intervalError } = await supabase.from('ro_train_readings')
        .select('permeate_meter_delta').eq('train_id', trainId)
        .gt('reading_datetime', last.reading_datetime).lt('reading_datetime', at.toISOString()).limit(500);
      if (intervalError) throw intervalError;
      // Never divide a daily kWh delta by a single hour of production or a truncated interval.
      const volume = data.length >= 500 || data.some(r => r.permeate_meter_delta == null)
        ? null : data.reduce((sum, r) => sum + Number(r.permeate_meter_delta), 0);
      return { previous: last.power_meter_reading_kwh, minutes, volume, recorded: fmtIsoDate(from)===fmtIsoDate(at) };
    },
  });
  return { shift, quality, energy };
}
