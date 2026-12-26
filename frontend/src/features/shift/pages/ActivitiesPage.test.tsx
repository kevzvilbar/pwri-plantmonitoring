import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import ActivitiesPage from './ActivitiesPage';

const state = vi.hoisted(() => ({ ro: true, power: true, hourly: false }));
vi.mock('@/hooks/useActivePlant', () => ({
  useActivePlant: () => ({ plantId: 'p1', plant: { name: 'San Roque' }, plants: [{ id: 'p1' }] }),
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/hooks/usePermission', () => ({ useCan: () => (module: string) => module !== 'ro_trains' || state.ro }));
vi.mock('@/hooks/useROTrains', () => ({ useROTrains: () => ({ data: [{ id: 't1', name: 'RO-01' }] }) }));
vi.mock('@/features/plants/shared', () => ({
  usePlantMeterConfig: () => ({ config: { ro_has_per_train_electricity: state.power, ro_quality_frequency: state.hourly ? 'hourly' : 'shift' } }),
}));
vi.mock('../hooks/useMyShiftSummary', () => ({
  useMyShiftSummary: () => ({ trains: [{ id: 't1', loggedThisHour: false }], dailySteps: [{ key: 'well', detail: '0/2' }] }),
}));
vi.mock('@/features/wells/components/WellSection', () => ({ WellReadingForm: () => <p>Well form</p> }));
vi.mock('@/features/ro-trains/pretreatment/PretreatmentAndROLog', () => ({
  PretreatmentAndROLog: ({ initialTrainId, onFinish }: { initialTrainId: string; onFinish: () => void }) =>
    <button onClick={onFinish}>Finish {initialTrainId}</button>,
}));
vi.mock('@/features/ro-trains/activities/dialogs/ShiftQualityDialog', () => ({
  ShiftQualityDialog: () => <p>Shift sample form</p>,
}));

function open(url = '/activities') {
  render(<MemoryRouter initialEntries={[url]}><Routes>
    <Route path="/activities" element={<ActivitiesPage />} />
    <Route path="/shift" element={<p>Shift home</p>} />
  </Routes></MemoryRouter>);
}

beforeEach(() => Object.assign(state, { ro: true, power: true, hourly: false }));

it('keeps forms closed until an activity and a meter type are selected', async () => {
  open();
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(screen.getByText('Meter reading'));
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(screen.getByText('Wells'));
  expect(await screen.findByText('Well form')).toBeVisible();
  expect(screen.queryByText('Finish t1')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(screen.queryByText('Well form')).toBeNull();
  expect(screen.getByText('RO monitoring')).toBeVisible();
});

it('returns from the meter chooser without opening a form', () => {
  open();
  fireEvent.click(screen.getByText('Meter reading'));
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('Routine checks')).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('opens the selected train and returns to the shift after the save callback', async () => {
  open('/activities?task=ro&origin=shift');
  fireEvent.click(screen.getByText('RO-01'));
  fireEvent.click(await screen.findByText('Finish t1'));
  expect(screen.getByText('Shift home')).toBeVisible();
});

it('chooses the scheduled quality workflow and respects train power configuration', async () => {
  state.power = false;
  open();
  expect(screen.queryByText('Train power')).toBeNull();
  fireEvent.click(screen.getByText('Water quality'));
  expect(await screen.findByText('Shift sample form')).toBeVisible();
});

it('routes hourly quality to train selection instead of updating the latest shift sample', () => {
  state.hourly = true;
  open('/activities?task=shift_quality');
  expect(screen.getByText('Select an RO train')).toBeVisible();
  expect(screen.getByText('RO-01').closest('a')).toHaveAttribute('href', '/activities?task=ro&train=t1&section=quality');
});

it('does not open a train form from a restricted deep link', () => {
  state.ro = false;
  open('/activities?task=ro&train=t1');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByText('RO monitoring')).toBeNull();
});

it('goes directly to the only train when logging and leaves hourly samples in that form',async()=>{
 state.hourly=true;
 open();
 expect(screen.queryByText('Water quality')).toBeNull();
 fireEvent.click(screen.getByText('RO monitoring'));
 expect(await screen.findByText('Finish t1')).toBeVisible();
});
