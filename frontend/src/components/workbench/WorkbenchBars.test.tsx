import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ModuleKey } from '@/lib/permissions';

let allowedModules = new Set<ModuleKey>();

vi.mock('@/hooks/usePermission', () => ({
  useCan: () => (moduleKey: ModuleKey) => allowedModules.has(moduleKey),
}));

import { ReviewWorkbenchBar } from './ReviewWorkbenchBar';
import { AssetsWorkbenchBar } from './AssetsWorkbenchBar';

describe('ReviewWorkbenchBar', () => {
  beforeEach(() => {
    allowedModules = new Set([
      'data_corrections',
      'data_analysis_review',
      'manager_scorecard',
      'costs',
      'data_exports',
      'smart_import',
    ]);
  });

  it('renders all 6 links, sets aria-current on the active item, and uses no tablist role', () => {
    render(
      <MemoryRouter>
        <ReviewWorkbenchBar activeSection="costs" />
      </MemoryRouter>,
    );

    expect(screen.getByRole('navigation', { name: 'Review & Reports workbench' })).toBeInTheDocument();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByTestId('review-wb-corrections')).toHaveAttribute('href', '/data-corrections');
    expect(screen.getByTestId('review-wb-analysis')).toHaveAttribute('href', '/data-analysis');
    expect(screen.getByTestId('review-wb-scorecard')).toHaveAttribute('href', '/manager-scorecard');
    expect(screen.getByTestId('review-wb-costs')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('review-wb-exports')).toHaveAttribute('href', '/exports');
    expect(screen.getByTestId('review-wb-import')).toHaveAttribute('href', '/import');
  });

  it('returns null when user has no Review permissions', () => {
    allowedModules = new Set();
    const { container } = render(
      <MemoryRouter>
        <ReviewWorkbenchBar activeSection="corrections" />
      </MemoryRouter>,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe('AssetsWorkbenchBar', () => {
  beforeEach(() => {
    allowedModules = new Set([
      'plants',
      'hydraulics',
      'network_topology',
      'employees',
      'admin_users',
    ]);
  });

  it('renders all 5 links, preserves ?plant= on Topology, and marks active item', () => {
    render(
      <MemoryRouter>
        <AssetsWorkbenchBar activeSection="hydraulics" plantId="p-9" />
      </MemoryRouter>,
    );

    expect(screen.getByRole('navigation', { name: 'Assets & Setup workbench' })).toBeInTheDocument();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByTestId('assets-wb-plants')).toHaveAttribute('href', '/plants');
    expect(screen.getByTestId('assets-wb-hydraulics')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('assets-wb-topology')).toHaveAttribute('href', '/topology?plant=p-9');
    expect(screen.getByTestId('assets-wb-employees')).toHaveAttribute('href', '/employees');
    expect(screen.getByTestId('assets-wb-admin')).toHaveAttribute('href', '/admin');
  });

  it('hides Admin when user lacks any admin_* permission and returns null when empty', () => {
    allowedModules = new Set(['plants', 'hydraulics']);
    const { rerender, container } = render(
      <MemoryRouter>
        <AssetsWorkbenchBar activeSection="plants" />
      </MemoryRouter>,
    );
    expect(screen.queryByTestId('assets-wb-admin')).toBeNull();

    allowedModules = new Set();
    rerender(
      <MemoryRouter>
        <AssetsWorkbenchBar activeSection="plants" />
      </MemoryRouter>,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
