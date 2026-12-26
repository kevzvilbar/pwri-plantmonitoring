import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { fmtIsoDate } from '@/shared/format';
import { useNow } from '@/hooks/useNow';

export const FocusedRound = createContext<boolean | string>(false);
const ReadingSaved = createContext<((id: string, at: string) => void) | undefined>(undefined);
export const useReadingSaved = () => useContext(ReadingSaved);

export interface RoundMeter {
  id: string;
  name: string;
  recorded: boolean;
  derived?: boolean;
  inactive?: boolean;
  explained?: boolean;
}

export function MeterRound({
  meters,
  render,
}: {
  meters: RoundMeter[];
  render: (index: number) => ReactNode;
}) {
  const target = useContext(FocusedRound);
  const day = fmtIsoDate(useNow());
  const available = meters.filter((m) => !m.inactive && !m.derived);
  const [chosen, setChosen] = useState<string | undefined>(
    () =>
      available.find((m) => m.id === target)?.id ??
      available.find((m) => !m.recorded && !m.explained)?.id ??
      available[0]?.id,
  );
  const [saved, setSaved] = useState<Set<string>>(() => new Set());
  const [advance, setAdvance] = useState(true);
  const picker = useRef<HTMLSelectElement>(null);
  if (!available.length)
    return (
      <p role="status" className="p-4">
        No active manual meters.
      </p>
    );
  if (typeof target === 'string' && !available.some((m) => m.id === target))
    return (
      <p role="alert" className="p-4">
        This meter is unavailable for this plant. Close the form and select another meter.
      </p>
    );
  const index = meters.findIndex((m) => m.id === (available.find((a) => a.id === chosen) ?? available[0]).id);
  const current = meters[index];
  const recorded = (m: RoundMeter) => m.recorded || saved.has(day + ':' + m.id);
  const manual = available;
  const pending = [...meters.slice(index + 1), ...meters.slice(0, index)].find(
    (m) => !m.derived && !m.inactive && !m.explained && !recorded(m),
  );

  function select(id: string) {
    setChosen(id);
    picker.current?.focus({ preventScroll: true });
    picker.current?.scrollIntoView?.({ block: 'nearest' });
  }

  function onSaved(id: string, at: string) {
    if (fmtIsoDate(at) !== day) return;
    setSaved((prev) => new Set([...prev, day + ':' + id]));
    // A late response must never move the operator off another asset.
    if (pending && advance && id === picker.current?.value) select(pending.id);
  }

  return (
    <section aria-label="Meter round" className="min-w-0">
      <div className="space-y-2 border-b p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <label htmlFor="round-meter" className="font-medium">
            Select meter
          </label>
          <span role="status" className="tabular-nums text-muted-foreground">
            {manual.filter(recorded).length} of {manual.length} recorded today
          </span>
        </div>
        <select
          ref={picker}
          id="round-meter"
          value={current.id}
          onChange={(e) => select(e.target.value)}
          className="h-12 w-full min-w-0 rounded-md border border-input bg-card px-3 text-base font-medium"
        >
          {manual.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} · {recorded(m) ? 'Recorded' : m.explained ? 'Explained' : 'Pending'}
            </option>
          ))}
        </select>
        {manual.length > 1 && (
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={advance}
              onChange={(e) => setAdvance(e.target.checked)}
              className="size-5 accent-primary"
            />
            Open the next pending meter after saving
          </label>
        )}
      </div>
      {manual.every((m) => recorded(m) || m.explained) && (
        <p role="status" className="border-b px-4 py-3 text-sm font-medium text-ok-text">
          All manual meters accounted for today.
        </p>
      )}
      <ReadingSaved.Provider value={onSaved}>{render(index)}</ReadingSaved.Provider>
    </section>
  );
}
