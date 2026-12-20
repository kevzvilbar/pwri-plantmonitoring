import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { getHourBucket, isOfflineRORecord } from '@/lib/hourlyReadingGuard';

export interface RoundTrain {
  id: string;
  name?: string | null;
  train_number?: number;
  status?: string;
}

export function trainProgress(trains: RoundTrain[], logged: string[] | undefined, current: string) {
  const recorded = new Set(logged);
  const entries = trains.map(train => ({
    id: train.id,
    name: train.name || 'Train ' + train.train_number,
    state: train.status === 'Maintenance' || train.status === 'Offline' ? train.status
      : !logged ? '—' : recorded.has(train.id) ? 'Recorded' : 'Pending',
  }));
  const start = entries.findIndex(t => t.id === current) + 1;
  const next = [...entries.slice(start), ...entries.slice(0, start)]
    .find(t => t.id !== current && t.state === 'Pending');
  return { entries, next };
}

export function useHourProgress(plant: string, trains: RoundTrain[], dt: string, current: string) {
  const hour = Number.isFinite(Date.parse(dt)) ? getHourBucket(dt) : null;
  const result = useQuery({
    queryKey: ['ro-hour-progress', plant, hour?.startISO],
    enabled: !!plant && !!hour && trains.length > 0,
    refetchInterval: 60000,
    queryFn: async () => {
      if (!hour) return [];
      const { data, error } = await supabase.from('ro_train_readings')
        .select('train_id,incomplete_reason,feed_flow,permeate_flow')
        .eq('plant_id', plant).gte('reading_datetime', hour.startISO).lt('reading_datetime', hour.endISO);
      if (error) throw error;
      return data.filter(row => !isOfflineRORecord(row)).map(row => row.train_id);
    },
  });
  return { ...trainProgress(trains, result.isError ? undefined : result.data, current), error: result.isError };
}

export function HourlyProgress({ progress, current, onSelect, disabled }: {
  progress: ReturnType<typeof useHourProgress>; current: string; onSelect: (train: string) => void; disabled: boolean;
}) {
  if (!progress.entries.length) return null;
  const pending = progress.entries.filter(t => t.state === 'Pending').length;
  const done = progress.entries.filter(t => t.state === 'Recorded').length;
  return (
    <section aria-label="Hourly train progress" className="space-y-2">
      <div className="flex justify-between text-sm">
        <span className="font-medium">This round</span>
        <span className="text-muted-foreground">{progress.error ? 'Status unavailable' :
          pending + done > 0 ? done + ' of ' + (pending + done) + ' recorded' : ''}</span>
      </div>
      <div className="train-strip">
        {progress.entries.map(train => (
          <button type="button" key={train.id} aria-pressed={train.id === current} disabled={disabled}
            onClick={() => onSelect(train.id)}>
            <span className="block truncate font-medium">{train.name}</span>
            <span className="text-xs text-muted-foreground" data-progress={train.state}>{train.state}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
