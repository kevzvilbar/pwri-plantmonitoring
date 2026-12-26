import { describe, expect, it, vi } from 'vitest';
import { fetchCorrectionRequests, fetchCorrectionRequestsCount, fetchEditHistory } from './corrections';

const { from, inScope } = vi.hoisted(() => ({ from: vi.fn(), inScope: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { user: { id: 'manager' } } } }) }, from },
}));

describe('correction review scope', () => {
  from.mockImplementation((table: string) => {
    const q = {
      select: () => q,
      eq: () => q,
      order: () => q,
      limit: () => q,
      maybeSingle: () => ({ data: { plant_assignments: ['north'] } }),
      in: (field: string, values: string[]) => {
        inScope(table, field, values);
        return q;
      },
      data:
        table === 'user_roles'
          ? [{ role: 'Manager' }]
          : table === 'reading_normalizations'
            ? [
                { source_table: 'well_readings', source_id: 'north-id' },
                { source_table: 'locator_readings', source_id: 'north-id' },
                { source_table: 'well_readings', source_id: 'south-id' },
              ]
            : table === 'well_readings'
              ? [{ id: 'north-id' }]
              : [],
      count: 3,
    };
    return q;
  });

  it('denies an unassigned selection before reading requests', async () => {
    expect(await fetchCorrectionRequests('pending', 'south')).toEqual([]);
    expect(await fetchCorrectionRequestsCount('south')).toBe(0);
    expect(from).not.toHaveBeenCalledWith('correction_requests');
  });

  it('restricts list and count even with all plants selected', async () => {
    await fetchCorrectionRequests('pending');
    expect(await fetchCorrectionRequestsCount()).toBe(3);
    expect(inScope.mock.calls.filter(([table]) => table === 'correction_requests')).toEqual([
      ['correction_requests', 'plant_id', ['north']],
      ['correction_requests', 'plant_id', ['north']],
    ]);
  });

  it('matches both source and identifier for history without a plant column', async () => {
    expect(await fetchEditHistory(200, 'north')).toEqual([
      { source_table: 'well_readings', source_id: 'north-id' },
    ]);
    expect(inScope).toHaveBeenCalledWith('well_readings', 'plant_id', ['north']);
  });
});
