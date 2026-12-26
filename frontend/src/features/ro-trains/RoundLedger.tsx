import {fmtDate,fmtTime} from '@/shared/format';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { isSameHour } from 'date-fns';
import { usePlantMeterConfig } from '@/features/plants/shared';
import { useNow } from '@/hooks/useNow';
import { isOfflineRORecord } from '@/lib/hourlyReadingGuard';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import { hasQuality, shiftWindow } from './pretreatment/roundSchedule';
import { TrainActivityHistory } from './activities/TrainActivityHistory';
import { useROActivityHistory } from './activities/useROActivityHistory';
import type { ROActivityKind } from './activities/activitySummary';

interface Train { id: string; train_number?: number | null; name?: string | null; status?: string | null }

export interface RoundLedgerProps {
  plantId: string;
  trains: Train[];
  showPowerMeter?: boolean;
  activityEntry?: boolean;
  onLogActivity?: (kind: ROActivityKind) => void;
}

export function RoundLedger({
  plantId,
  trains,
  showPowerMeter = true,
  activityEntry = false,
  onLogActivity,
}: RoundLedgerProps) {
  const { config } = usePlantMeterConfig(plantId);
  const hourly = config.ro_quality_frequency === 'hourly';
  const now = useNow();
  const { start, end, shift } = shiftWindow(now);
  const activityHistory = useROActivityHistory(plantId, null);

  const { data, isError, isLoading, refetch } = useQuery({
    queryKey: ['ro-shift-log', plantId, start.getTime()],
    enabled: !!plantId,
    refetchInterval: 60000,
    queryFn: async () => {
      const result = await supabase
        .from('ro_train_readings')
        .select('train_id,reading_datetime,feed_flow,permeate_flow,incomplete_reason,feed_ph,permeate_ph,reject_ph,temperature_c,turbidity_ntu')
        .eq('plant_id', plantId)
        .gte('reading_datetime', start.toISOString())
        .lt('reading_datetime', end.toISOString())
        .order('reading_datetime', { ascending: false });
      if (result.error) throw result.error;
      return result.data.filter((row) => !isOfflineRORecord(row));
    },
  });

  if (!plantId) return <p>Select a plant to see the shift log.</p>;
  if (isLoading) return <p role="status">Loading shift readings…</p>;
  if (isError) return <button type="button" onClick={() => void refetch()}>Shift log unavailable. Retry</button>;

  return (
    <div className="space-y-4">
      <section className="rounded-lg border bg-card p-4 text-sm">
        <h2 className="font-semibold">{shift.label} · {fmtDate(start)} · {shift.timeRange}</h2>
        <p className="mb-3 mt-1 text-muted-foreground">
          Hourly rounds and the latest complete quality sample per train
        </p>
        {!trains.length && <p>No trains available.</p>}
        {trains.map((train) => {
          const rows = data?.filter((row) => row.train_id === train.id) ?? [];
          const logged = rows.some((row) => isSameHour(new Date(row.reading_datetime), now));
          const sample = rows.find((row) => hasQuality(row) && (!hourly || isSameHour(new Date(row.reading_datetime), now)));
          const stopped = train.status === 'Offline' || train.status === 'Maintenance';
          const target = logged ? 'overview&log=1' : 'pretreat-ro';
          return (
            <div key={train.id} className="grid gap-2 border-t py-4 sm:grid-cols-[1fr_2fr_auto] sm:items-center">
              <div>
                <strong className="text-foreground">{train.name || `Train ${train.train_number}`}</strong>
                <p className="text-xs tabular-nums text-muted-foreground">
                  <span>{rows.length} rounds · </span>
                  <span
                    className={cn(
                      'font-medium',
                      logged
                        ? 'text-ok-text'
                        : stopped
                          ? 'text-danger-text'
                          : 'text-warn-text',
                    )}
                  >
                    {logged ? 'Recorded this hour' : stopped ? train.status : 'Due this hour'}
                  </span>
                </p>
              </div>
              {sample ? (
                <div className="tabular-nums">
                  <p>
                    pH at {fmtTime(sample.reading_datetime)} · Feed {sample.feed_ph} / Permeate {sample.permeate_ph} / Reject {sample.reject_ph}
                  </p>
                  <p className="text-xs text-muted-foreground">{sample.temperature_c} °C · {sample.turbidity_ntu} NTU</p>
                </div>
              ) : (
                <p className={cn('text-xs font-medium', stopped ? 'text-muted-foreground' : 'text-warn-text')}>
                  {stopped ? 'No sample' : hourly ? 'Hourly quality due' : 'Shift quality due'}
                </p>
              )}
              <Link
                className="inline-flex min-h-10 items-center font-medium text-primary underline underline-offset-4"
                to={activityEntry && !logged ? '/activities?task=ro&origin=history&train=' + encodeURIComponent(train.id) : `/ro-trains?tab=${target}&plant=${encodeURIComponent(plantId)}&train=${encodeURIComponent(train.id)}`}
              >
                {logged ? 'View log' : stopped ? 'Update status' : 'Record hour'}
              </Link>
            </div>
          );
        })}
      </section>

      {onLogActivity && (
        <TrainActivityHistory
          showPowerMeter={showPowerMeter}
          snapshot={activityHistory.data}
          isLoading={activityHistory.isLoading}
          isError={activityHistory.isError}
          onRetry={() => void activityHistory.refetch()}
          onLogActivity={onLogActivity}
        />
      )}
    </div>
  );
}
