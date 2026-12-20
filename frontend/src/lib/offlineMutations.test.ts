import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient } from '@tanstack/react-query';

const mockInsert = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => ({
      insert: (payload: unknown) => {
        mockInsert(payload);
        return {
          select: () => ({
            single: async () => ({ data: { id: 'row-1' }, error: null }),
          }),
          then: (resolve: (val: { error: null }) => unknown) => resolve({ error: null }),
        };
      },
      update: () => ({ eq: async () => ({ error: null }) }),
    }),
  },
}));

import { registerOfflineMutationDefaults } from './offlineMutations';
import { usePlantStore } from '@/store/plantStore';

describe('offlineMutations defaults registry', () => {
  beforeEach(() => {
    mockInsert.mockClear();
    usePlantStore.setState({ activeOperatorId: null });
  });

  it('registers mutationFn for all expected offline mutation keys', () => {
    const client = new QueryClient();
    registerOfflineMutationDefaults(client);

    const keys = [
      ['save-locator-reading'],
      ['save-well-reading'],
      ['save-well-power'],
      ['save-well-tds'],
      ['save-well-ntu'],
      ['save-well-pressure'],
      ['save-well-shared-power'],
      ['save-well-gap-reason'],
      ['save-ro-reading'],
      ['save-pretreatment-reading'],
    ];

    for (const key of keys) {
      const defaults = client.getMutationDefaults(key);
      expect(defaults, `Mutation defaults for ${key.join('.')}`).toBeDefined();
      expect(defaults?.mutationFn, `MutationFn for ${key.join('.')}`).toBeTypeOf('function');
    }
  });

  it('preserves original recorded_by attribution when active operator switches between offline save and sync (WS1-8)', async () => {
    const client = new QueryClient();
    registerOfflineMutationDefaults(client);

    // Operator A saves while offline: mutation variables capture Operator A's id
    usePlantStore.getState().setActiveOperatorId('op-a');
    const roVars = {
      plant_id: 'p-1',
      train_id: 't-1',
      reading_datetime: '2026-12-21T08:00:00.000Z',
      recorded_by: 'op-a',
    };
    const wellPowerVars = {
      val: 1200,
      lastTodayId: null,
      customDtIso: '2026-12-21T08:00:00.000Z',
      wellId: 'w-1',
      plantId: 'p-1',
      previousMeter: 100,
      userId: 'op-a',
    };

    // Before sync happens, Operator B switches in on the same shared phone
    usePlantStore.getState().setActiveOperatorId('op-b');
    expect(usePlantStore.getState().activeOperatorId).toBe('op-b');

    // Replay both queued mutations after Operator B is active
    const roFn = client.getMutationDefaults(['save-ro-reading'])?.mutationFn as (v: unknown) => Promise<unknown>;
    const wellPowerFn = client.getMutationDefaults(['save-well-power'])?.mutationFn as (v: unknown) => Promise<unknown>;

    await roFn(roVars);
    await wellPowerFn(wellPowerVars);

    expect(mockInsert).toHaveBeenCalledTimes(2);
    expect(mockInsert.mock.calls[0][0]).toMatchObject({ recorded_by: 'op-a' });
    expect(mockInsert.mock.calls[1][0]).toMatchObject({ recorded_by: 'op-a' });
  });
});
