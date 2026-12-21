import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useRovingTabs } from '@/hooks/useRovingTabs';
import { ShiftRoundProgress } from './ShiftRoundProgress';

const { lowerBound } = vi.hoisted(() => ({ lowerBound: vi.fn() }));
vi.mock('@/hooks/useNow', () => ({ useNow: () => new Date(2026, 11, 21, 7, 30) }));
vi.mock('@/lib/referenceData', () => ({
  ensureLocators: async () => [],
  ensureWells: async () => [{ id: 'w1' }],
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => ({
      data: table === 'well_readings' ? [{ well_id: 'w1' }] : [],
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      gte: lowerBound.mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
    }),
  },
}));

function DailyTabs({ onSelect }: { onSelect: (id: string) => void }) {
  const ids = ['locator', 'well', 'product', 'blending', 'power'] as const;
  const tabs = useRovingTabs({ ids, selected: 'well', onSelect, idPrefix: 'operations', singlePanel: true });
  return <ShiftRoundProgress plantId="p1" activeTab="well" tabs={tabs} onSelectTab={onSelect} />;
}

function renderWithClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      {ui}
    </QueryClientProvider>
  );
}

describe('ShiftRoundProgress', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('uses the local calendar date, skips empty inventories and preserves keyboard navigation', async () => {
    const select = vi.fn();
    renderWithClient(<DailyTabs onSelect={select} />);
    expect(await screen.findByText('1 of 3 sections logged today')).toBeInTheDocument();
    expect(lowerBound).toHaveBeenCalledWith('event_date', '2026-12-21');
    const well = screen.getByRole('tab', { name: /Wells/ });
    expect(well).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(well, { key: 'ArrowRight' });
    expect(select).toHaveBeenCalledWith('product');
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Blending' }));
    expect(select).toHaveBeenLastCalledWith('blending');
  });

  it('renders prompt to select a plant when plantId is null', () => {
    renderWithClient(
      <ShiftRoundProgress
        plantId={null}
        activeTab="locator"
        onSelectTab={vi.fn()}
      />
    );
    expect(screen.getByText(/Select a plant to view today’s checks/i)).toBeInTheDocument();
  });

  it('renders section buttons and handles tab change when plant is selected', () => {
    const handleSelect = vi.fn();
    renderWithClient(
      <ShiftRoundProgress
        plantId="plant-123"
        activeTab="locator"
        onSelectTab={handleSelect}
      />
    );

    expect(screen.getByRole('region', { name: 'Daily progress' })).toBeInTheDocument();

    const wellButton = screen.getByRole('button', { name: /Wells/i });
    expect(wellButton).toBeInTheDocument();

    fireEvent.click(wellButton);
    expect(handleSelect).toHaveBeenCalledWith('well');
  });
});
