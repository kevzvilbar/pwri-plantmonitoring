import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { ModuleAccess } from './ModuleAccess';

const state = vi.hoisted(() => ({ can: true, select: vi.fn() }));
vi.mock('@/hooks/usePermission', () => ({ useCan: () => () => state.can }));
vi.mock('@/hooks/useCustomRoles', () => ({ useMyCustomRole: () => ({ data: null }) }));
vi.mock('@/hooks/usePlants', () => ({ usePlants: () => ({ data: [] }) }));
vi.mock('@/hooks/useVisiblePlants', () => ({
  useVisiblePlants: () => ({ plants: [{ id: 'p1' }], plantIds: ['p1'] }),
}));
vi.mock('@/store/plantStore', () => ({
  usePlantStore: (fn: (s: unknown) => unknown) =>
    fn({ selectedPlantId: 'p1', setSelectedPlantId: state.select }),
}));

function show(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <ModuleAccess plantScoped>
        <p>Dataset</p>
      </ModuleAccess>
    </MemoryRouter>,
  );
}

it('rejects a plant outside the visible list without mounting the page', () => {
  state.can = true;
  show('/topology?plant=hidden');
  expect(screen.getByRole('alert')).toHaveTextContent('unavailable');
  expect(screen.queryByText('Dataset')).toBeNull();
  expect(state.select).not.toHaveBeenCalled();
});
it('accepts a visible plant', () => {
  state.can = true;
  show('/costs?plant=p1');
  expect(screen.getByText('Dataset')).toBeInTheDocument();
});
it('uses the navigation permissions on direct links', () => {
  state.can = false;
  show('/admin?tab=users');
  expect(screen.getByText('Access restricted')).toBeInTheDocument();
  expect(screen.queryByText('Dataset')).toBeNull();
});
