import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { bounds, toEntry, type Source, type HistoryRow, type Entry } from './history';

async function readSource(source: Source, plant: string, day: string) {
  const [start, end] = bounds(day);
  const entries: Entry[] = [];
  const size = 250;
  for (let offset = 0; ; offset += size) {
    const query = supabase.from(source.table).select(source.columns).eq('plant_id', plant);
    // Legacy blending rows have only an operating date.
    if (source.table === 'blending_events') query.filter('event_date', 'eq', day);
    else query.gte(source.at, start).lt(source.at, end);
    const { data, error } = await query
      .order(source.at, { ascending: false })
      .order('id')
      .range(offset, offset + size - 1);
    if (error) throw error;
    for (const row of data as unknown as HistoryRow[]) entries.push(toEntry(source, row));
    if (data.length < size) return entries;
  }
}

export function useHistory(viewer: string, plant: string, day: string, allowed: Source[]) {
  return useQuery({
    queryKey: ['activity-history', viewer, plant, day, allowed.map((s) => s.table)],
    staleTime: 0,
    retry: 1,
    queryFn: async () => {
      const results = await Promise.allSettled(allowed.map((s) => readSource(s, plant, day)));
      const failed: string[] = [];
      const records: Entry[] = [];
      results.forEach((result, i) => {
        if (result.status === 'fulfilled') records.push(...result.value);
        else failed.push(allowed[i].label);
      });
      if (failed.length === allowed.length) throw new Error('History unavailable');
      records.sort(
        (a, b) =>
          Number(a.at.length === 10) - Number(b.at.length === 10) || Date.parse(b.at) - Date.parse(a.at),
      );
      const ids = [
        ...new Set(
          records
            .filter((e) => e.source.table !== 'incidents')
            .map((e) => e.actor)
            .filter(Boolean),
        ),
      ];
      const names = new Map<string, string>();
      for (let i = 0; i < ids.length; i += 80) {
        const { data } = await supabase
          .from('user_profiles')
          .select('id, first_name, last_name, username')
          .in('id', ids.slice(i, i + 80));
        for (const p of data ?? [])
          names.set(p.id, [p.first_name, p.last_name].filter(Boolean).join(' ') || p.username || '');
      }
      return {
        failed,
        entries: records.map((e) => ({
          ...e,
          operator: (e.source.table === 'incidents' ? e.actor : names.get(e.actor)) || 'Operator unavailable',
        })),
      };
    },
  });
}
