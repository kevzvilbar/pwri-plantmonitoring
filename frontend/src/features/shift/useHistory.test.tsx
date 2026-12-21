import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { sources } from './history';
import { useHistory } from './useHistory';

const from = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from } }));

it('scopes the feed, resolves operators and preserves available records when a source fails', async () => {
  const filters = vi.fn().mockReturnThis();
  from.mockImplementation((table: string) => ({
    select: vi.fn().mockReturnThis(),
    eq: filters,
    filter: filters,
    gte: vi.fn().mockReturnThis(),
    lt: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    in: async () => ({ data: [{ id: 'op', first_name: 'Jo', last_name: 'Cruz' }] }),
    range: async () => {
      if (table === 'power_readings') return { error: new Error('unavailable') };
      if (table === 'blending_events') return { data: [{ id: 'b', event_date: '2026-03-11' }] };
      return {
        data: ['09', '11'].map((hour) => ({
          id: hour,
          recorded_by: 'op',
          reading_datetime: '2026-03-11T' + hour + ':00:00Z',
        })),
      };
    },
  }));
  const allowed = sources.filter((s) =>
    ['well_readings', 'power_readings', 'blending_events'].includes(s.table),
  );
  const client = new QueryClient();
  const { result } = renderHook(() => useHistory('viewer', 'north', '2026-03-11', allowed), {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(result.current.data?.failed).toEqual(['Plant power']);
  expect(result.current.data?.entries.map((e) => e.row.id)).toEqual(['11', '09', 'b']);
  expect(result.current.data?.entries[0].operator).toBe('Jo Cruz');
  expect(from).not.toHaveBeenCalledWith('ro_train_readings');
  expect(filters.mock.calls.filter(([key]) => key === 'plant_id')).toEqual(
    Array(3).fill(['plant_id', 'north']),
  );
  expect(filters).toHaveBeenCalledWith('event_date', 'eq', '2026-03-11');
  client.clear();
});
