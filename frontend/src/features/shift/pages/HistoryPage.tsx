import {fmtIsoDate,fmtTime,fmtDateTime} from '@/shared/format';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { addDays, format, parseISO } from 'date-fns';
import { useMutationState, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { CorrectionRequestDialog } from '@/components/CorrectionRequestDialog';
import type { ActivePlant } from '@/hooks/useActivePlant';
import { useAuth } from '@/hooks/useAuth';
import { useCan } from '@/hooks/usePermission';
import { useNow } from '@/hooks/useNow';
import { supabase } from '@/integrations/supabase/client';
import { correction, sources, type Entry } from '../history';
import { useHistory } from '../useHistory';

type RecordItem = Entry & { operator: string };
const control = 'h-11 min-w-0 rounded-md border bg-card px-3 text-base sm:text-sm';
function recordTitle(e: Entry) {
  if (e.asset.toLowerCase().startsWith(e.label.toLowerCase() + ' ')) return e.asset;
  return [e.label, e.asset].filter(Boolean).join(' · ');
}

const dateKey = (date: Date) => format(date, 'yyyy-MM-dd');

export function HistoryList({ entries, select }: { entries: RecordItem[]; select: (key: string) => void }) {
  return (
    <ol className="divide-y rounded-lg border bg-card">
      {entries.map((e) => {
        const [field, value] = e.values[0] ?? [];
        const [name, unit] = field?.split(' · ') ?? [];
        return (
          <li key={e.key}>
            <button
              type="button"
              onClick={() => select(e.key)}
              className="grid w-full grid-cols-[3rem_minmax(0,1fr)] items-baseline gap-x-2 gap-y-1 px-3 py-4 text-left text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary sm:grid-cols-[4rem_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] sm:px-5"
            >
              <time
                dateTime={e.at}
                className="row-span-3 font-mono text-xs text-muted-foreground sm:row-span-1"
              >
                {e.at.length === 10 ? '—' : fmtTime(e.at)}
              </time>
              <span className="font-semibold text-primary">{recordTitle(e)}</span>
              <span className="truncate text-muted-foreground">{e.operator}</span>
              <span className="truncate tabular-nums sm:text-right">
                {e.flag ||
                  (field
                    ? [name === 'Remarks' ? '' : name, value, unit].filter(Boolean).join(' ')
                    : 'View details')}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function Detail({
  entry: e,
  plant,
  viewer,
  close,
}: {
  entry: RecordItem;
  plant: string;
  viewer: string;
  close: () => void;
}) {
  const can = useCan();
  const [request, setRequest] = useState(false);
  const qc = useQueryClient();
  const target = correction(e, plant, +useNow());
  const edits = useQuery({
    queryKey: ['history-edits', viewer, plant, e.key],
    enabled: e.source.table.endsWith('_readings'),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('reading_edit_audit_log')
        .select('id,edited_at,actor_label,action,reason')
        .eq('plant_id', plant)
        .eq('table_name', e.source.table)
        .eq('record_id', e.row.id)
        .order('edited_at', { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  if (request && target && can('my_corrections'))
    return (
      <CorrectionRequestDialog
        target={target}
        onClose={() => setRequest(false)}
        onSubmitted={() => {
          void qc.invalidateQueries({ queryKey: ['activity-history'] });
          close();
        }}
      />
    );
  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={recordTitle(e)}
      description={
        (e.at.length === 10 ? format(parseISO(e.at),'d MMM yyyy') : fmtDateTime(e.at)) + ' · ' + e.operator
      }
      variant="fullscreen-mobile"
      className="md:max-w-2xl"
      footer={<Button onClick={close}>Close</Button>}
    >
      {e.flag && <p className="mb-3 font-medium">{e.flag}</p>}
      <dl className="divide-y text-sm">
        {e.values.map(([label, value], i) => (
          <div key={i} className="flex flex-wrap justify-between gap-2 py-3">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="break-words font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {edits.isError && <p>Edit history unavailable.</p>}
      {edits.data?.map((edit) => (
        <p key={edit.id} className="border-t py-3 text-sm">
          {[fmtDateTime(edit.edited_at), edit.action, edit.actor_label, edit.reason]
            .filter(Boolean)
            .join(' · ')}
        </p>
      ))}
      {typeof e.row.train_id === 'string' && (
        <Link
          className="inline-block py-3 font-medium text-primary"
          to={'/ro-trains?tab=overview&log=1&plant=' + plant + '&train=' + e.row.train_id}
        >
          View train log
        </Link>
      )}
      {target && can('my_corrections') && (
        <Button variant="outline" onClick={() => setRequest(true)}>
          Request correction
        </Button>
      )}
    </ResponsiveDialog>
  );
}

export default function HistoryPage({ active }: { active: ActivePlant }) {
  const { plantId, plant, plants } = active;
  const can = useCan();
  const { user, activeOperator } = useAuth();
  const viewer = [user?.id, activeOperator?.id].join(':');
  const today = fmtIsoDate(useNow());
  const [date, setDate] = useState('');
  const day = date || today;
  const [kind, setKind] = useState('');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(40);
  const [key, select] = useState('');
  const allowed = sources.filter((s) => can(s.module));
  const q = useHistory(viewer, plantId, day, allowed);
  const paused = useMutationState({
    filters: { status: 'pending', predicate: (m) => m.state.isPaused },
    select: () => 1,
  }).length;
  const entries = q.data?.entries ?? [];
  const filtered = entries.filter(
    (e) =>
      (!kind || e.activities.includes(kind)) &&
      [e.operator, e.asset].join(' ').toLowerCase().includes(search.trim().toLowerCase()),
  );
  const selected = entries.find((e) => e.key === key);
  const changeDay = (next: string) => {
    setDate(next === today ? '' : next);
    setLimit(40);
  };
  return (
    <div className="activity-home mx-auto max-w-5xl space-y-5 pb-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1>History</h1>
        <div className="flex gap-5 text-sm font-medium text-primary">
          {can('ro_trains') && (
            <Link className="py-3 hover:underline" to={'/ro-trains?tab=shift&plant=' + plantId}>
              Shift log
            </Link>
          )}
          <Link className="py-3 hover:underline" to="/activities">
            Activities
          </Link>
        </div>
      </header>
      <div className="grid gap-2 sm:grid-cols-3">
        {plants.length > 1 ? (
          <select
            aria-label="Plant"
            className={control}
            value={plantId}
            onChange={(e) => active.select(e.target.value)}
          >
            {plants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        ) : (
          <p className="self-center text-sm font-medium">{plant?.name}</p>
        )}
        <select
          aria-label="Activity"
          className={control}
          value={kind}
          onChange={(e) => {
            setKind(e.target.value);
            setLimit(40);
          }}
        >
          <option value="">All activities</option>
          {[
            ...new Set(
              [
                ...allowed.map((s) => s.label),
                ...(can('ro_trains')
                  ? ['Water quality', 'Train power', 'Backwash', 'Filter replacement']
                  : []),
                ...entries.flatMap((e) => e.activities),
                kind,
              ].filter(Boolean),
            ),
          ]
            .sort()
            .map((label) => (
              <option key={label}>{label}</option>
            ))}
        </select>
        <input
          type="search"
          aria-label="Operator or equipment"
          placeholder="Operator or equipment"
          className={control}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setLimit(40);
          }}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          className="h-11 px-2.5 sm:px-4"
          variant="outline"
          onClick={() => changeDay(dateKey(addDays(parseISO(day), -1)))}
        >
          Previous
        </Button>
        <input
          type="date"
          aria-label="Record date"
          value={day}
          max={today}
          className={control + ' min-w-[9.8rem] flex-1 sm:flex-none sm:w-44'}
          onChange={(e) => {
            if (e.target.value && e.target.validity.valid) changeDay(e.target.value);
          }}
        />
        <Button
          className="h-11 px-2.5 sm:px-4"
          variant="outline"
          disabled={day >= today}
          onClick={() => changeDay(dateKey(addDays(parseISO(day), 1)))}
        >
          Next
        </Button>
        {day !== today && (
          <Button variant="ghost" onClick={() => changeDay(today)}>
            Today
          </Button>
        )}
        <span role="status" className="ml-auto text-sm text-muted-foreground">
          {q.isFetching
            ? 'Updating…'
            : q.data && filtered.length + (filtered.length === 1 ? ' record' : ' records')}
        </span>
      </div>
      {q.isPaused && (
        <p role="status">Offline. {q.data ? 'Showing saved records.' : 'Connect to load history.'}</p>
      )}
      {paused > 0 && <p role="status">{paused} pending on this device. Unsynced changes may be missing.</p>}
      {(q.isError || !!q.data?.failed.length) && (
        <p role="alert" className="text-sm text-warn-text">
          {q.isError ? 'Could not refresh history.' : 'Unavailable: ' + q.data?.failed.join(', ')}{' '}
          <Button variant="ghost" onClick={() => q.refetch()}>
            Retry
          </Button>
        </p>
      )}
      {filtered.length ? (
        <HistoryList entries={filtered.slice(0, limit)} select={select} />
      ) : (
        q.data && (
          <div className="rounded-lg border bg-card p-8 text-center text-sm">
            {search || kind ? (
              <>
                <p>No matching records.</p>
                <Button
                  variant="link"
                  onClick={() => {
                    setKind('');
                    setSearch('');
                  }}
                >
                  Clear filters
                </Button>
              </>
            ) : q.data.failed.length ? (
              'No records in available activities.'
            ) : (
              'No records for this date.'
            )}
          </div>
        )
      )}
      {limit < filtered.length && (
        <Button variant="outline" onClick={() => setLimit(limit + 40)}>
          Show more
        </Button>
      )}
      {selected && (
        <Detail
          key={viewer + selected.key}
          entry={selected}
          plant={plantId}
          viewer={viewer}
          close={() => select('')}
        />
      )}
    </div>
  );
}
