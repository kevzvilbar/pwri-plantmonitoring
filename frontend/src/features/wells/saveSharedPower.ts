import { supabase } from '@/integrations/supabase/client';
import { fmtIsoDate } from '@/shared/format';
import { plantDayBounds } from '@/features/shift/plantDay';

export interface SharedPowerReading {
  primaryWellId: string;
  plantId?: string;
  val: number;
  customDtIso: string;
}

// The same mutation runs after a page reload. Use the recorded date, never the replay date.
export async function saveSharedPowerReading({
  primaryWellId,
  plantId,
  val,
  customDtIso,
}: SharedPowerReading) {
  if (!plantId || !primaryWellId || !Number.isFinite(val) || !fmtIsoDate(customDtIso))
    throw new Error('Check the plant, well, reading and date.');
  const [start, end] = plantDayBounds(fmtIsoDate(customDtIso));
  const { data, error } = await supabase
    .from('well_readings')
    .select('id,locked_at,norm_status,power_meter_reading')
    .eq('plant_id', plantId)
    .eq('well_id', primaryWellId)
    .gte('reading_datetime', start)
    .lt('reading_datetime', end)
    .order('reading_datetime', { ascending: false })
    .order('id')
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data)
    throw new Error('Record the primary well’s water meter for this date before saving shared power.');
  if (data.power_meter_reading === val) return;
  if (data.locked_at || data.norm_status === 'retracted' || data.norm_status === 'pending_review')
    throw new Error('The primary well reading is locked or under review.');
  const update = supabase
    .from('well_readings')
    .update({ power_meter_reading: val })
    .eq('id', data.id)
    .eq('plant_id', plantId)
    .eq('well_id', primaryWellId)
    .is('locked_at', null)
    .or('norm_status.is.null,norm_status.not.in.(pending_review,retracted)');
  // An intervening edit must not be overwritten between lookup and save.
  if (data.power_meter_reading == null) update.is('power_meter_reading', null);
  else update.eq('power_meter_reading', data.power_meter_reading);
  const result = await update.select('id').maybeSingle();
  if (result.error) throw result.error;
  if (!result.data) throw new Error('The well reading changed. Refresh it and try again.');
}
