import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MobileBottomNav } from '@/components/mobile/MobileBottomNav';
import { hasPermission, type Role } from '@/lib/permissions';

let mockRoles: Role[] = ['Operator'];

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'test-user-id' },
    profile: { first_name: 'John', last_name: 'Operator', designation: mockRoles[0] },
    roles: mockRoles,
    isAdmin: mockRoles.includes('Admin'),
    isManager: mockRoles.includes('Manager') || mockRoles.includes('Admin'),
    isDataAnalyst: mockRoles.includes('Data Analyst'),
  }),
}));

vi.mock('@/hooks/usePermission', () => ({
  useCan: () => (moduleKey: Parameters<typeof hasPermission>[1], action: Parameters<typeof hasPermission>[2] = 'view') =>
    hasPermission(mockRoles, moduleKey, action),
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
  mockRoles = ['Operator'];
});

describe('MobileBottomNav Component (Work mode + Review mode)', () => {
  it('renders Work-mode tabs for Operators (Shift · Activities · History · Alerts · More)', () => {
    render(
      <MemoryRouter initialEntries={['/shift']}>
        <MobileBottomNav />
      </MemoryRouter>,
    );

    expect(screen.getByRole('button', { name: 'Shift' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Activities' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'History' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Alerts' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'More Options Menu' })).toBeInTheDocument();
  });

  it('renders Work-mode tabs for Technicians as well', () => {
    mockRoles = ['Technician'];
    render(
      <MemoryRouter initialEntries={['/ro-trains']}>
        <MobileBottomNav />
      </MemoryRouter>,
    );

    expect(screen.getByRole('button', { name: 'Shift' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Activities' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'History' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Alerts' })).toBeInTheDocument();
  });

  it('renders Review-mode tabs for Managers (Pulse · Logbook · Review · Alerts · More)', () => {
    mockRoles = ['Manager'];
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
