import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ModuleKey } from '@/lib/permissions';

let allowedModules = new Set<ModuleKey>();

vi.mock('@/hooks/usePermission', () => ({
  useCan: () => (moduleKey: ModuleKey) => allowedModules.has(moduleKey),
}));

import { LogbookModeBar } from './LogbookModeBar';

describe('LogbookModeBar', () => {
  beforeEach(() => {
    allowedModules = new Set(['ro_trains', 'operations']);
  });

  it('renders all 4 cadence links with plant query param preserved and zero tablist roles', () => {
    render(
      <MemoryRouter>
        <LogbookModeBar activeMode="hourly" plantId="p-1" />
      </MemoryRouter>,
    );

    expect(screen.getByRole('navigation', { name: 'Logbook cadence' })).toBeInTheDocument();
    expect(screen.queryByRole('tablist')).toBeNull();

    const hourly = screen.getByTestId('logbook-mode-hourly');
    const daily = screen.getByTestId('logbook-mode-daily');
    const activities = screen.getByTestId('logbook-mode-activities');
    const shift = screen.getByTestId('logbook-mode-shift');

    expect(hourly).toHaveAttribute('href', '/ro-trains?tab=pretreat-ro&plant=p-1');
    expect(daily).toHaveAttribute('href', '/operations?plant=p-1');
    expect(activities).toHaveAttribute('href', '/ro-trains?tab=activities&plant=p-1');
    expect(shift).toHaveAttribute('href', '/ro-trains?tab=shift&plant=p-1');

    expect(hourly).toHaveAttribute('aria-current', 'page');
    expect(daily).not.toHaveAttribute('aria-current');
  });

  it('returns null when the user can view neither ro_trains nor operations', () => {
    allowedModules = new Set();
    const { container } = render(
      <MemoryRouter>
        <LogbookModeBar activeMode="daily" plantId="p-1" />
      </MemoryRouter>,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('hides Daily Walk-List when only ro_trains is allowed', () => {
    allowedModules = new Set(['ro_trains']);
    render(
      <MemoryRouter>
        <LogbookModeBar activeMode="activities" />
      </MemoryRouter>,
    );

    expect(screen.getByTestId('logbook-mode-hourly')).toBeInTheDocument();
    expect(screen.getByTestId('logbook-mode-activities')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('logbook-mode-shift')).toBeInTheDocument();
    expect(screen.queryByTestId('logbook-mode-daily')).toBeNull();
  });
});
