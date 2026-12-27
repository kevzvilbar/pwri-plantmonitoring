import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { fmtIsoDate } from '@/lib/format';

export interface DailyMiss {
  id: string;
  kind: 'product' | 'power';
  plantId: string;
  name: string;
  meterId?: string;
}

async function fetchMisses(plantIds: string[]): Promise<DailyMiss[]> {
  const day = fmtIsoDate(new Date(Date.now() - 86_400_000));
  const since = new Date(day + 'T00:00:00+08:00').toISOString();
  const [meters, productReads, reasons, plants, ...power] = await Promise.all([
    supabase.from('product_meters').select('id,name,status,is_derived,plant_id').in('plant_id', plantIds),
    supabase.from('product_meter_readings').select('meter_id').in('plant_id', plantIds).gte('reading_datetime', since),
    supabase.from('reading_gap_reasons').select('entity_type,entity_id,plant_id').in('plant_id', plantIds).eq('gap_date', day).eq('meter_key', ''),
    supabase.from('plants').select('id,name').in('id', plantIds),
    // one row per plant is enough, and keeps a busy plant from hiding another
    ...plantIds.map((id) => supabase.from('power_readings').select('plant_id').eq('plant_id', id).gte('reading_datetime', since).limit(1)),
  ]);
  for (const r of [meters, productReads, reasons, plants, ...power]) if (r.error) throw r.error;

  const read = new Set((productReads.data ?? []).map((r) => r.meter_id));
  const explained = reasons.data ?? [];
  const products: DailyMiss[] = (meters.data ?? [])
    .filter((m) => (m.status == null || m.status === 'Active') && !m.is_derived && !read.has(m.id))
    .filter((m) => !explained.some((g) => g.entity_type === 'product' && g.entity_id === m.id))
    .map((m) => ({ id: `product-gap-${m.id}`, kind: 'product', plantId: m.plant_id, name: m.name, meterId: m.id }));
  const powerMisses: DailyMiss[] = plantIds
    .filter((id, i) => !power[i].data?.length && !explained.some((g) => g.entity_type === 'power' && g.plant_id === id))
    .map((id) => ({
      id: `power-gap-${id}`,
      kind: 'power',
      plantId: id,
      name: `${plants.data?.find((p) => p.id === id)?.name ?? 'Plant'} power`,
    }));
  return [...products, ...powerMisses];
}

/** Product meters and plant power with no reading yesterday or today (Manila). */
export function useDailyMissedAlerts(plantIds: string[]): DailyMiss[] {
  const { data } = useQuery({
    queryKey: ['daily-missed-alerts', plantIds],
    queryFn: () => fetchMisses(plantIds),
    enabled: plantIds.length > 0,
    staleTime: 5 * 60_000,
  });
  return data ?? NONE;
}

const NONE: DailyMiss[] = [];
