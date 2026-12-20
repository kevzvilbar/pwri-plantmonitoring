import { Link } from 'react-router-dom';
import { format, isSameHour } from 'date-fns';
import { useNow } from '@/hooks/useNow';
import { isOfflineRORecord } from '@/lib/hourlyReadingGuard';
import type { useQualityStats } from '@/pages/Dashboard/hooks/useQualityStats';

type Stats = ReturnType<typeof useQualityStats>;
type Reading = Stats['latestRO'][number];

function FlowHistory({ rows, now }: { rows: Reading[]; now: Date }) {
  const values = rows.flatMap(row => {
    const elapsed = (+now - Date.parse(row.reading_datetime)) / 3600000;
    if (elapsed < 0 || elapsed > 24 || row.permeate_flow == null || isOfflineRORecord(row)) return [];
    return [{ x: 120 - elapsed * 5, y: row.permeate_flow }];
  });
  if (values.length < 2) return <span className="text-muted-foreground">—</span>;
  const max = Math.max(1, ...values.map(point => point.y));
  return (
    <svg viewBox="0 0 120 30" className="h-8 w-32 text-primary" role="img" aria-label="Permeate flow over the last 24 hours">
      {values.map(({ x, y }, i) => {
        const prev = values[i - 1];
        return <g key={i}>
          {prev && prev.x - x <= 10 &&
            <line x1={prev.x} y1={28 - 25 * prev.y / max} x2={x} y2={28 - 25*y/max} stroke="currentColor" strokeWidth="1.5" />}
          <circle cx={x} cy={28 - 25*y/max} r={i ? 1.1 : 2} fill="currentColor">
            <title>{y} m³/h</title>
          </circle>
        </g>;
      })}
    </svg>
  );
}

export function TrainReadings({ stats }: { stats: Stats }) {
  const now = useNow();
  const ids = stats.qualityTrainIds;
  if (!ids?.length) return null;
  const grouped = new Map<string, Reading[]>();
  for (const row of stats.latestRO) {
    const rows = grouped.get(row.train_id) ?? [];
    rows.push(row);
    grouped.set(row.train_id, rows);
  }
  return (
    <section aria-label="Recent RO readings" className="rounded-lg border bg-card">
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <h2 className="font-semibold tracking-tight">RO train readings</h2>
        <Link className="text-sm font-medium text-primary hover:underline" to="/ro-trains?tab=overview">View all trains</Link>
      </header>
      <div className="max-h-80 overflow-auto">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2 font-medium">Train</th>
              <th className="hidden px-3 py-2 font-medium lg:table-cell">Flow · 24 h</th>
              <th className="hidden px-3 py-2 text-right font-medium sm:table-cell">Permeate · m³/h</th>
              <th className="px-2 py-2 text-right font-medium">TDS · ppm</th>
              <th className="hidden px-3 py-2 text-right font-medium sm:table-cell">Recovery</th>
              <th className="px-4 py-2 text-right font-medium">Last entry</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {ids.map(id => {
              const train = stats.qualityTrainMeta2.get(id);
              const rows = grouped.get(id) ?? [];
              const last = rows[0];
              if (!train) return null;
              const current = last && isSameHour(new Date(last.reading_datetime), now);
              const name = train.train_name || 'RO ' + train.train_number;
              return <tr key={id} className="hover:bg-muted/40">
                <td className="px-4 py-3 font-medium">
                  <Link className="text-primary hover:underline" to={'/ro-trains?tab=overview&log=1&plant=' + train.plant_id + '&train=' + id}>
                    {name}
                  </Link>
                  <span className="block text-xs font-normal text-muted-foreground">{stats.plantCodeById.get(train.plant_id)}</span>
                </td>
                <td className="hidden px-3 lg:table-cell"><FlowHistory rows={rows} now={now} /></td>
                <td className="hidden px-3 text-right sm:table-cell">{last?.permeate_flow?.toFixed(2) ?? '—'}</td>
                <td className="px-2 text-right">{last?.permeate_tds ?? '—'}</td>
                <td className="hidden px-3 text-right sm:table-cell">{last?.recovery_pct != null ? last.recovery_pct.toFixed(1) + '%' : '—'}</td>
                <td className="px-4 text-right text-xs">
                  {last ? <time dateTime={last.reading_datetime}>{format(new Date(last.reading_datetime), 'd MMM, HH:mm')}</time> : '—'}
                  <span className="block text-muted-foreground">{!last ? stats.readingsError ? 'Unavailable' : stats.readingsLoading ? 'Loading…' : 'No entry in 24 h' : isOfflineRORecord(last) ? 'Offline record' : current ? 'This hour' : 'Earlier'}</span>
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
