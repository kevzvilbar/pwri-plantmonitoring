import { Link } from 'react-router-dom';
import { fmtDateTime } from '@/shared/format';
import { useNow } from '@/hooks/useNow';
import { isOfflineRORecord } from '@/lib/hourlyReadingGuard';
import { cn } from '@/lib/utils';
import type { useQualityStats } from '@/pages/Dashboard/hooks/useQualityStats';

type Stats = ReturnType<typeof useQualityStats>;
type Reading = Stats['latestRO'][number];

function FlowHistory({ rows, now }: { rows: Reading[]; now: Date }) {
  const values = rows.flatMap((row) => {
    const elapsed = (+now - Date.parse(row.reading_datetime)) / 3600000;
    if (elapsed < 0 || elapsed > 24 || row.permeate_flow == null || isOfflineRORecord(row)) return [];
    return [{ x: 120 - elapsed * 5, y: row.permeate_flow }];
  });
  if (values.length < 2) return <span className="text-muted-foreground">—</span>;
  const max = Math.max(1, ...values.map((point) => point.y));
  return (
    <svg
      viewBox="0 0 120 30"
      className="h-8 w-32 text-primary"
      role="img"
      aria-label="Permeate flow over the last 24 hours"
    >
      {values.map(({ x, y }, i) => {
        const prev = values[i - 1];
        return (
          <g key={i}>
            {prev && prev.x - x <= 10 && (
              <line
                x1={prev.x}
                y1={28 - (25 * prev.y) / max}
                x2={x}
                y2={28 - (25 * y) / max}
                stroke="currentColor"
                strokeWidth="1.5"
              />
            )}
            <circle cx={x} cy={28 - (25 * y) / max} r={i ? 1.1 : 2} fill="currentColor">
              <title>{y} m³/h</title>
            </circle>
          </g>
        );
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

  const trains = ids
    .flatMap((id) => {
      const train = stats.qualityTrainMeta2.get(id);
      if (!train) return [];
      const rows = grouped.get(id) ?? [];
      const last = rows[0];
      const offline = Boolean(last && isOfflineRORecord(last));
      const stopped = train.status === 'Offline' || train.status === 'Maintenance';
      const current = Boolean(last && !offline && Math.floor(Date.parse(last.reading_datetime) / 3600000) === Math.floor(+now / 3600000));
      const isDue = !stats.readingsLoading && !stats.readingsError && !current && !stopped;
      return [{ id, train, rows, last, current, offline, stopped, isDue }];
    })
    .sort((a, b) => Number(b.isDue) - Number(a.isDue));
  const due = trains.filter((t) => t.isDue).length;

  return (
    <section aria-label="Recent RO readings" className="rounded-lg border border-border bg-card">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold tracking-tight text-foreground">RO train readings</h2>
          <p className="text-xs text-muted-foreground">
            {stats.readingsError
              ? 'Readings unavailable'
              : stats.readingsLoading
                ? 'Checking readings…'
                : due + ' due this hour · ' + trains.length + (trains.length === 1 ? ' train' : ' trains')}
          </p>
        </div>
        <Link
          className="inline-flex min-h-11 items-center gap-1 text-xs font-medium text-primary hover:underline"
          to="/ro-trains?tab=overview"
        >
          <span>View all trains</span>
        </Link>
      </header>
      <div className="max-h-96 overflow-auto">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2 font-medium">Train</th>
              <th className="hidden px-3 py-2 font-medium lg:table-cell">Flow · 24 h</th>
              <th className="hidden px-3 py-2 text-right font-medium sm:table-cell">Permeate · m³/h</th>
              <th className="px-2 py-2 text-right font-medium">TDS · ppm</th>
              <th className="hidden px-3 py-2 text-right font-medium sm:table-cell">Recovery</th>
              <th className="px-4 py-2 text-right font-medium">Status &amp; Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {trains.map(({ id, train, rows, last, offline, current, stopped, isDue }) => {
              const name = train.train_name || `RO ${train.train_number}`;
              const hourlyLink = `/activities?task=ro&plant=${encodeURIComponent(train.plant_id)}&train=${encodeURIComponent(id)}`;

              const statusLabel = stopped
                ? train.status
                : !last
                  ? stats.readingsError
                    ? 'Unavailable'
                    : stats.readingsLoading
                      ? 'Loading…'
                      : 'No entry in 24 h'
                  : offline
                    ? 'Offline record'
                    : current
                      ? 'This hour'
                      : 'Due this hour';

              return (
                <tr key={id} className="hover:bg-muted/40 transition-colors">
                  <td className="px-3 py-2 font-medium">
                    <Link
                      className="inline-flex min-h-11 items-center text-primary hover:underline"
                      to={`/ro-trains?tab=overview&log=1&plant=${encodeURIComponent(train.plant_id)}&train=${encodeURIComponent(id)}`}
                    >
                      {name}
                    </Link>
                    <span className="block text-xs font-normal text-muted-foreground">
                      {stats.plantCodeById.get(train.plant_id)}
                    </span>
                    {last && !offline && (
                      <div className="mt-1 font-normal tabular-nums sm:hidden">
                        <div>{last.permeate_flow?.toFixed(2) ?? '—'} m³/h</div>
                        <div>{last.recovery_pct?.toFixed(1) ?? '—'}% recovery</div>
                      </div>
                    )}
                  </td>
                  <td className="hidden px-3 lg:table-cell">
                    <FlowHistory rows={rows} now={now} />
                  </td>
                  <td className="hidden px-3 text-right tabular-nums sm:table-cell">
                    {last?.permeate_flow?.toFixed(2) ?? '—'}
                  </td>
                  <td className="px-2 text-right tabular-nums">{last?.permeate_tds ?? '—'}</td>
                  <td className="hidden px-3 text-right tabular-nums sm:table-cell">
                    {last?.recovery_pct != null ? `${last.recovery_pct.toFixed(1)}%` : '—'}
                  </td>
                  <td className="px-4 py-2.5 text-right text-xs">
                    <div className="flex flex-col items-end gap-0.5">
                      {last && (
                        <time className="tabular-nums text-foreground" dateTime={last.reading_datetime}>
                          {fmtDateTime(last.reading_datetime)}
                        </time>
                      )}
                      <span
                        className={cn(
                          'font-medium',
                          stopped || offline
                            ? 'text-danger-text'
                            : current
                              ? 'text-ok-text'
                              : isDue
                                ? 'text-warn-text'
                                : 'text-muted-foreground',
                        )}
                      >
                        {statusLabel}
                      </span>
                      {isDue && (
                        <Link
                          to={hourlyLink}
                          className="inline-flex min-h-11 items-center gap-0.5 font-semibold text-primary hover:underline"
                        >
                          <span>Log reading</span>
                        </Link>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
