import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { usePlantStore } from '@/store/plantStore';

const PEERS = [
  { id: 'u1', first_name: 'Maria', last_name: 'Santos', username: 'maria', designation: 'Operator', plant_assignments: ['p1'] },
  { id: 'u2', first_name: 'Ben', last_name: 'Reyes', username: 'ben', designation: 'Technician', plant_assignments: ['p1'] },
];

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'u1', email: 'shared@plant.local' },
    profile: PEERS[0],
    activeOperator: PEERS[0],
    signOut: vi.fn(),
  }),
}));

vi.mock('@/features/identity/useEligiblePlantPeers', () => ({
  useEligiblePlantPeers: () => ({ data: PEERS, isLoading: false }),
}));

vi.mock('@/data/mutations/shiftDuty', () => ({
  fetchActiveShiftDuty: vi.fn().mockResolvedValue(null),
  recordShiftDuty: vi.fn().mockResolvedValue(undefined),
  endShiftDuty: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => ({
      insert: vi.fn().mockResolvedValue({ error: null }),
    }),
  },
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

import { WhoIsLoggingSheet } from './WhoIsLoggingSheet';

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe('WhoIsLoggingSheet', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usePlantStore.setState({
      selectedPlantId: 'p1',
      activeOperatorId: null,
      operatorConfirmedAt: null,
      operatorConfirmedCycleKey: null,
      operatorLastActiveAt: null,
    });
  });

  it('confirm_save mode confirms identity and calls onConfirmSave', async () => {
    const onConfirmSave = vi.fn();
    const onModeChange = vi.fn();
    wrap(
      <WhoIsLoggingSheet
        open
        mode="confirm_save"
        onOpenChange={vi.fn()}
        onModeChange={onModeChange}
        onConfirmSave={onConfirmSave}
      />,
    );

    expect(screen.getByText('Saving as Maria')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Yes, save as Maria/i }));
    await waitFor(() => expect(onConfirmSave).toHaveBeenCalledTimes(1));
    expect(usePlantStore.getState().operatorConfirmedAt).not.toBeNull();
    expect(usePlantStore.getState().operatorConfirmedCycleKey).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Not me — switch operator/i }));
    expect(onModeChange).toHaveBeenCalledWith('switch');
  });

  it('switch mode lists both Operators and Technicians and persists freshness on switch', async () => {
    const onOpenChange = vi.fn();
    wrap(
      <WhoIsLoggingSheet
        open
        mode="switch"
        onOpenChange={onOpenChange}
      />,
    );

    expect(screen.getAllByText(/Maria Santos/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Ben Reyes')).toBeInTheDocument();
    expect(screen.getByText('Technician')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Ben Reyes/i }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(usePlantStore.getState().activeOperatorId).toBe('u2');
    expect(usePlantStore.getState().operatorConfirmedAt).not.toBeNull();
    expect(usePlantStore.getState().operatorConfirmedCycleKey).toBeTruthy();
  });
});
