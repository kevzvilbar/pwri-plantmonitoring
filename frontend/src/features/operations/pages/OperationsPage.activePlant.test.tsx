import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

/** P5-2: OperationsPage used to fall back to `plants?.[0]`, so with "All
 *  plants" selected the tab counts silently described the first plant while
 *  the forms below showed nothing. */

const active = vi.hoisted(() => ({ plantId: '' }));
const queries = vi.hoisted(() => ({ calls: [] as Array<{ queryKey: unknown[]; enabled?: boolean; queryFn: () => Promise<unknown> }> }));
const catalog = vi.hoisted(() => ({
  ensureLocators: vi.fn(async () => []),
  ensureWells: vi.fn(async () => []),
}));
vi.mock('@/lib/referenceData', () => catalog);

vi.mock('@/hooks/useActivePlant', () => ({
  useActivePlant: () => ({ plantId: active.plantId, plant: null, plants: [], isLoading: false, needsAssignment: false, needsSelection: !active.plantId, select: vi.fn() }),
}));
vi.mock('@/hooks/usePermission', () => ({ useCan: () => () => false, usePermission: () => false }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ isAdmin: false, isManager: false, isDataAnalyst: false }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => ({ select: () => ({ eq: () => ({}) }) }) } }));
vi.mock('@tanstack/react-query', () => ({
  useQuery: (opts: { queryKey: unknown[]; enabled?: boolean; queryFn: () => Promise<unknown> }) => {
    queries.calls.push(opts);
    return { data: 0 };
  },
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock('@/features/wells/components/WellSection', () => ({ WellReadingForm: () => null }));
vi.mock('../components/locators/LocatorSection', () => ({ LocatorReadingForm: () => null }));
vi.mock('../components/blending/BlendingSection', () => ({ BlendingForm: () => null }));
vi.mock('../components/product/ProductSection', () => ({ ProductForm: () => null }));
vi.mock('../components/power/PowerSection', () => ({ PowerForm: () => null }));
vi.mock('@/lib/shifts', () => ({ getCurrentShift: () => ({ name: 'Shift', timeRange: '' }) }));

import Operations from './OperationsPage';

const countQueries = () => queries.calls.filter((c) => String(c.queryKey[0]).startsWith('shift-round-'));

describe('OperationsPage active plant (P5-2)', () => {
  beforeEach(() => { queries.calls = []; vi.clearAllMocks(); });

  it('with no active plant, runs NO count query (no first-plant fallback)', () => {
    active.plantId = '';
    render(<MemoryRouter><Operations /></MemoryRouter>);
    const counts = countQueries();
    expect(counts).toHaveLength(5);
    for (const c of counts) {
      expect(c.enabled).toBe(false);
      expect(c.queryKey[1]).toBe('');
    }
  });

  it('scopes all daily sections and the shared catalogs to the active plant', async () => {
    active.plantId = 'p2';
    render(<MemoryRouter><Operations /></MemoryRouter>);
    const counts = countQueries();
    expect(counts).toHaveLength(5);
    for (const c of counts) {
      expect(c.enabled).toBe(true);
      expect(c.queryKey[1]).toBe('p2');
      if (['shift-round-locator-stats', 'shift-round-well-stats'].includes(String(c.queryKey[0]))) {
        await c.queryFn();
      }
    }
    expect(catalog.ensureLocators).toHaveBeenCalledWith(expect.anything(), ['p2']);
    expect(catalog.ensureWells).toHaveBeenCalledWith(expect.anything(), ['p2']);
  });
});
