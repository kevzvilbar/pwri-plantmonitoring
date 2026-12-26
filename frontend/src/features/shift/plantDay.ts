import { fmtIsoDate } from '@/shared/format';
import { getCurrentShift } from '@/lib/shifts';

export function plantDayBounds(day: string) {
  const start = Date.parse(day + 'T00:00:00+08:00');
  return [new Date(start).toISOString(), new Date(start + 86400000).toISOString()] as const;
}

export function plantShift(at: Date) {
  const midnight = Date.parse(plantDayBounds(fmtIsoDate(at))[0]);
  const hour = Math.floor((+at - midnight) / 3600000);
  const shift = getCurrentShift(at);
  const start = new Date(midnight + (shift.startHour - (hour < shift.startHour ? 24 : 0)) * 3600000);
  return { shift, start, end: new Date(+start + 8 * 3600000) };
}

type Asset = { id: string; name: string; status?: string | null; is_derived?: boolean | null };
export type Check = { id: string; name: string; state: 'Recorded' | 'Explained' | 'Due today' };
export function meterChecks(assets: Asset[], readings: string[], reasons: string[]): Check[] {
  const recorded = new Set(readings);
  const explained = new Set(reasons);
  return assets
    .filter((a) => (a.status == null || a.status === 'Active') && !a.is_derived)
    .map((a): Check => ({
      id: a.id,
      name: a.name,
      state: recorded.has(a.id) ? 'Recorded' : explained.has(a.id) ? 'Explained' : 'Due today',
    }))
    .sort(
      (a, b) =>
        Number(b.state === 'Due today') - Number(a.state === 'Due today') ||
        a.name.localeCompare(b.name, undefined, { numeric: true }),
    );
}

export function dailyCounts(steps: readonly { done: boolean; checks?: Check[] }[]) {
  return {
    total: steps.reduce((n, s) => n + (s.checks?.length ?? 1), 0),
    done: steps.reduce((n, s) => n + (s.checks?.filter(c => c.state !== 'Due today').length ?? Number(s.done)), 0),
  };
}
