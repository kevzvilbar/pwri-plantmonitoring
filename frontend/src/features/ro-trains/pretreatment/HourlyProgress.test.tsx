import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { trainProgress } from './HourlyProgress';
import { useRoundDraft } from './hooks/useRoundDraft';
import { usePretreatmentFormState } from './hooks/usePretreatmentFormState';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

const trains = [{ id: 'a' }, { id: 'b', status: 'Offline' },
  { id: 'c', status: 'Maintenance' }, { id: 'd' }, { id: 'e' }];

it('wraps to the next pending train and skips unavailable or recorded trains', () => {
  const { entries, next } = trainProgress(trains, ['d', 'd'], 'e');
  expect(entries.map(t => t.state)).toEqual(['Pending', 'Offline', 'Maintenance', 'Recorded', 'Pending']);
  expect(next?.id).toBe('a');
  expect(trainProgress(trains, ['a', 'd'], 'e').next).toBeUndefined();
  expect(trainProgress(trains, undefined, 'a').next).toBeUndefined();
});

function openRound(key: string) {
  const dirty = { current: false };
  return renderHook(() => {
    const form = usePretreatmentFormState('t1', null);
    const draft = useRoundDraft(key, form, dirty);
    return { form, draft, dirty };
  });
}

it('recovers readings only for the same round and excludes operator remarks', () => {
  const key = 'sample:t1:10';
  const first = openRound(key);
  act(() => {
    first.result.current.dirty.current = true;
    first.result.current.form.setRoValues({ feed_meter_curr: '512' });
    first.result.current.form.setRemarks('private');
  });
  expect(sessionStorage.getItem(key)).not.toContain('private');
  first.unmount();
  expect(openRound('sample:t1:11').result.current.draft.available).toBe(false);
  const second = openRound(key);
  expect(second.result.current.draft.available).toBe(true);
  act(() => second.result.current.draft.restore());
  expect(second.result.current.form.roValues.feed_meter_curr).toBe('512');
  act(() => second.result.current.draft.clear());
  expect(sessionStorage.getItem(key)).toBeNull();
});

it('discards an unreadable draft without replacing form values', () => {
  sessionStorage.setItem('broken', '{"roValues":{},"pressures":{}}');
  const round = openRound('broken');
  act(() => round.result.current.draft.restore());
  expect(round.result.current.draft.available).toBe(false);
  expect(sessionStorage.getItem('broken')).toBeNull();
});
