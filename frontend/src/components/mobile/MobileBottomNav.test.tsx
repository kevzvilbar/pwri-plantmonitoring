import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MobileBottomNav } from '@/components/mobile/MobileBottomNav';

let mockAuth = {
  user: { id: 'test-user-id' },
  profile: { first_name: 'John', last_name: 'Operator', designation: 'Operator' },
  roles: ['Operator'],
  isAdmin: false,
  isManager: false,
  isDataAnalyst: false,
};

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => mockAuth,
}));

vi.mock('@/hooks/usePermission', () => ({
  useCan: () => () => true,
}));

vi.mock('@/hooks/useNavGroups', () => ({
  useNavGroups: () => [
    {
      label: 'Pulse',
      items: [
        { id: 'dashboard', label: 'Dashboard', route: '/', icon: () => null, modules: ['dashboard'], end: true },
        { id: 'alerts', label: 'Alerts', route: '/alerts', icon: () => null, modules: ['alerts'] },
      ],
    },
    {
      label: 'Logbook',
      items: [
        { id: 'ro-trains', label: 'Hourly RO Monitoring', route: '/ro-trains', icon: () => null, modules: ['ro_trains'] },
        { id: 'operations', label: 'Daily Readings', route: '/operations', icon: () => null, modules: ['operations'] },
      ],
    },
  ],
}));

vi.mock('@/hooks/useAlertBadge', () => ({
  useAlertBadge: () => ({ count: 0, hasCritical: false }),
}));

vi.mock('@/features/readings/hooks/useCorrections', () => ({
  useInboxCount: () => ({ data: 0 }),
}));

vi.mock('@/hooks/usePendingApprovalsCount', () => ({
  usePendingApprovalsCount: () => 0,
}));

beforeEach(() => {
  mockAuth = {
    user: { id: 'test-user-id' },
    profile: { first_name: 'John', last_name: 'Operator', designation: 'Operator' },
    roles: ['Operator'],
    isAdmin: false,
    isManager: false,
    isDataAnalyst: false,
  };
});

describe('MobileBottomNav Component (Phase 1 flat 5-slot bar)', () => {
  it('renders flat operator navigation tabs without a floating FAB', () => {
    render(
      <MemoryRouter initialEntries={['/ro-trains']}>
        <MobileBottomNav />
      </MemoryRouter>,
    );

    expect(screen.getByRole('button', { name: 'Hourly' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Daily' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pulse' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Alerts' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'More Options Menu' })).toBeInTheDocument();
    expect(screen.queryByText('Log')).not.toBeInTheDocument();
  });

  it('renders manager-specific flat navigation tabs', () => {
    mockAuth = {
      ...mockAuth,
      roles: ['Manager'],
      isManager: true,
    };

    render(
      <MemoryRouter initialEntries={['/']}>
        <MobileBottomNav />
      </MemoryRouter>,
    );

    expect(screen.getByRole('button', { name: 'Pulse' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Logbook' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Review' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Alerts' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'More Options Menu' })).toBeInTheDocument();
  });
});
