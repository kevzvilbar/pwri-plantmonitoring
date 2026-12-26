import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { it, expect, vi } from 'vitest';
import { useFleetCompliance } from './types';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from(table: string) {
      let plant = '';
      const query = {
        select: () => query,
        eq: (_: string, id: string) => {
          plant = id;
          return query;
        },
        gte: () => query,
        order: () => query,
        maybeSingle: () => ({ data: null }),
        limit: () =>
          plant === 'failed'
            ? { error: new Error('Failed') }
            : { data: plant === 'empty' ? [] : [{ summary_date: '2026-12-26', permeate_ph: 7 }] },
        data: table === 'daily_plant_summary' ? undefined : [],
      };
      return query;
    },
  },
}));

it('retains successful scores and distinguishes failed and empty plant summaries', async () => {
  const client = new QueryClient();
  const plants = ['failed', 'empty', 'ok'].map((id) => ({ id, name: id }));
  const { result } = renderHook(() => useFleetCompliance(plants, 7), {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  const rows = result.current.data!;
  expect(rows[0].plantId).toBe('ok');
  expect(rows[0].score).toEqual(expect.any(Number));
  expect(rows.find((p) => p.plantId === 'failed')).toMatchObject({ score: null, unavailable: 'Load failed' });
  expect(rows.find((p) => p.plantId === 'empty')?.score).toBeNull();
});
