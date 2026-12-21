import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it } from 'vitest';
import { TrainReadings } from './TrainReadings';

it('puts missing readings first and only links running trains to hourly entry', () => {
  const ids = ['Offline', 'Maintenance', 'Online'];
  const stats = {
    qualityTrainIds: ids,
    qualityTrainMeta2: new Map(
      ids.map((status) => [status, { plant_id: 'north', train_name: status, status }]),
    ),
    latestRO: [],
    plantCodeById: new Map(),
  } as unknown as React.ComponentProps<typeof TrainReadings>['stats'];
  render(
    <MemoryRouter>
      <TrainReadings stats={stats} />
    </MemoryRouter>,
  );
  const rows = screen.getAllByRole('row');
  expect(within(rows[1]).getByRole('link', { name: 'Online' })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Log reading' }).getAttribute('href')).toBe(
    '/activities?task=ro&plant=north&train=Online',
  );
});
