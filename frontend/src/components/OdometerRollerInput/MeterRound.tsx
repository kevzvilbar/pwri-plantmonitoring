import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { isToday } from 'date-fns';

export const FocusedRound = createContext(false);
const ReadingSaved = createContext<((id: string, at: string) => void) | undefined>(undefined);
export const useReadingSaved = () => useContext(ReadingSaved);

export interface RoundMeter {
  id: string;
  name: string;
  recorded: boolean;
  derived?: boolean;
}

export function MeterRound({ meters, render }: { meters: RoundMeter[]; render: (index: number) => ReactNode }) {
  const [chosen, setChosen] = useState<string | undefined>(() => meters.find(m => !m.derived && !m.recorded)?.id ?? meters[0]?.id);
  const [saved, setSaved] = useState<Set<string>>(() => new Set());
  const [advance, setAdvance] = useState(true);
  const picker = useRef<HTMLSelectElement>(null);
  if (!meters.length) return null;
  const index = Math.max(0, meters.findIndex(m => m.id === chosen));
  const current = meters[index];
  const recorded = (m: RoundMeter) => m.recorded || saved.has(m.id);
  const manual = meters.filter(m => !m.derived);
  const pending = [...meters.slice(index + 1), ...meters.slice(0, index)]
    .find(m => !m.derived && !recorded(m));

  function select(id: string) {
    setChosen(id);
    picker.current?.focus({ preventScroll: true });
    picker.current?.scrollIntoView?.({ block: 'nearest' });
  }

  function onSaved(id: string, at: string) {
    if (!isToday(new Date(at))) return;
    setSaved(prev => new Set([...prev, id]));
    // A late response must never move the operator off another asset.
    if (pending && advance && id === picker.current?.value) select(pending.id);
  }

  return (
    <section aria-label="Meter round" className="min-w-0">
      <div className="space-y-2 border-b p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <label htmlFor="round-meter" className="font-medium">Select meter</label>
          <span role="status" className="tabular-nums text-muted-foreground">
            {manual.filter(recorded).length} of {manual.length} recorded today
          </span>
        </div>
        <select ref={picker} id="round-meter" value={current.id} onChange={e => select(e.target.value)}
          className="h-12 w-full min-w-0 rounded-md border border-input bg-card px-3 text-base font-medium">
          {meters.map(m => <option key={m.id} value={m.id}>
            {m.name} · {m.derived ? 'Derived' : recorded(m) ? 'Recorded' : 'Pending'}
          </option>)}
        </select>
        {manual.length > 1 && <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
          <input type="checkbox" checked={advance} onChange={e => setAdvance(e.target.checked)}
            className="size-5 accent-primary" />
          Open the next pending meter after saving
        </label>}
      </div>
      <ReadingSaved.Provider value={onSaved}>{render(index)}</ReadingSaved.Provider>
    </section>
  );
}
