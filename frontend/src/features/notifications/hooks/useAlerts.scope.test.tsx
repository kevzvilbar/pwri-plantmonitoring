import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useAlerts } from './useAlerts';

const fixtures = vi.hoisted(() => ({
  selected: 'a' as string | null,
  alerts: [
    { id: 'one', plantId: 'a', severity: 'warning', title: 'Pump' },
    { id: 'two', plantId: 'a', severity: 'critical', title: 'Train' },
    { id: 'three', plantId: 'b', severity: 'warning', title: 'Pump' },
    { id: 'four', plantId: 'hidden', severity: 'warning', title: 'Pump' },
    { id: 'five', plantId: 'a', severity: 'warning', title: 'Pump', acknowledgedAt: 1 },
  ],
  markRead: vi.fn(),
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));
vi.mock('@/hooks/useVisiblePlants', () => ({
  useVisiblePlants: () => ({ plants: [{ id: 'a' }, { id: 'b' }] }),
}));
vi.mock('@/store/plantStore', () => ({ usePlantStore: () => fixtures.selected }));
vi.mock('@/store/alertStore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/store/alertStore')>()),
  useAlertStore: () => ({ plantAlerts: fixtures.alerts, snoozeMap: {}, serverStatusByKey: {} }),
}));
vi.mock('./useAuditedAlertActions', () => ({
  useAuditedAlertActions: () => ({ snoozableIds: ['one', 'three', 'four', 'five'] }),
}));
vi.mock('./useNotifications', () => ({
  useNotifications: () => ({
    notifs: fixtures.alerts.map((a) => ({ ...a, plant_id: a.plantId })),
    markRead: fixtures.markRead,
  }),
}));

it('limits alert actions to visible, matched active rows and keeps critical alarms out of snooze', () => {
  const { result, rerender } = renderHook(useAlerts);
  expect(result.current.plantAlerts.map((a) => a.id).sort()).toEqual(['one', 'two']);
  expect(result.current.snoozableIds).toEqual(['one']);
  act(() => result.current.setSearchQuery('pump'));
  expect(result.current.plantAlerts.map((a) => a.id)).toEqual(['one']);
  result.current.markAllRead();
  expect(fixtures.markRead.mock.calls.flat().sort()).toEqual(['five', 'one']);
  fixtures.selected = null;
  rerender();
  expect(result.current.plantAlerts.map((a) => a.id).sort()).toEqual(['one', 'three']);
  fixtures.selected = 'hidden';
  rerender();
  expect(result.current.plantAlerts).toEqual([]);
  expect(result.current.filteredLogs).toEqual([]);
});
