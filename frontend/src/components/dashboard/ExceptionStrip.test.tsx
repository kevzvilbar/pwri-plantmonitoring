import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ExceptionStrip } from './ExceptionStrip';
import { useAlertStore, type PlantAlert } from '@/store/alertStore';

const PLANTS = [
  { id: 'p1', name: 'Alpha Plant' },
  { id: 'p2', name: 'Beta Plant' },
];

vi.mock('@/hooks/usePlants', () => ({
  usePlants: () => ({ data: PLANTS, isLoading: false }),
}));

function makeAlert(overrides: Partial<PlantAlert> = {}): PlantAlert {
  return {
    id: overrides.id ?? 'a-1',
    severity: overrides.severity ?? 'warning',
    title: overrides.title ?? 'High TDS',
    description: overrides.description ?? 'RO 1 permeate TDS above target',
    source: overrides.source ?? 'RO Trains',
    plantId: overrides.plantId ?? 'p1',
    timestamp: overrides.timestamp ?? 1_700_000_000_000,
    linkPath: overrides.linkPath,
  };
}

describe('ExceptionStrip', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAlertStore.setState({
      plantAlerts: [],
      alertsReady: true,
      snoozeMap: {},
      serverStatusByKey: {},
    });
  });

  it('renders nothing for empty plantIds (strict D5)', () => {
    useAlertStore.setState({
      plantAlerts: [makeAlert({ plantId: 'p1' })],
      alertsReady: true,
    });
    const { container } = render(
      <MemoryRouter>
        <ExceptionStrip plantIds={[]} />
      </MemoryRouter>,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing before alertsReady is true', () => {
    useAlertStore.setState({ alertsReady: false, plantAlerts: [] });
    const { container } = render(
      <MemoryRouter>
        <ExceptionStrip plantIds={['p1']} />
      </MemoryRouter>,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('renders calm nominal strip when no alerts or incidents exist', () => {
    render(
      <MemoryRouter>
        <ExceptionStrip plantIds={['p1', 'p2']} openIncidentCount={0} />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('exception-strip-nominal')).toBeInTheDocument();
    expect(screen.getByText('No critical alerts, warnings or open incidents')).toBeInTheDocument();
    expect(screen.getByText(/2 plants monitored/)).toBeInTheDocument();
  });

  it('scopes alerts to plantIds, prioritizes critical first, caps at 4 cards, and navigates directly to the problem', () => {
    const onNavigateProblem = vi.fn();
    useAlertStore.setState({
      alertsReady: true,
      plantAlerts: [
        makeAlert({ id: 'out-of-scope', severity: 'critical', title: 'Hidden Beta Alert', plantId: 'p2', timestamp: 90 }),
        makeAlert({ id: 'w1', severity: 'warning', title: 'Warning 1', plantId: 'p1', timestamp: 80 }),
        makeAlert({ id: 'w2', severity: 'warning', title: 'Warning 2', plantId: 'p1', timestamp: 70 }),
        makeAlert({ id: 'w3', severity: 'warning', title: 'Warning 3', plantId: 'p1', timestamp: 60 }),
        makeAlert({ id: 'w4', severity: 'warning', title: 'Warning 4', plantId: 'p1', timestamp: 50 }),
        makeAlert({
          id: 'c1',
          severity: 'critical',
          title: 'RO-2 Offline',
          plantId: 'p1',
          timestamp: 40,
          linkPath: '/ro-trains?tab=overview&train=t-2',
        }),
      ],
    });

    render(
      <MemoryRouter>
        <ExceptionStrip
          plantIds={['p1']}
          openIncidentCount={2}
          onNavigateProblem={onNavigateProblem}
        />
      </MemoryRouter>,
    );

    expect(screen.getByTestId('exception-strip-active')).toBeInTheDocument();
    expect(screen.queryByText('Hidden Beta Alert')).toBeNull();
    expect(screen.getByText('1 critical')).toBeInTheDocument();
    expect(screen.getByText('4 warning')).toBeInTheDocument();
    expect(screen.getByText('2 open incidents')).toBeInTheDocument();
    expect(screen.getByText('View all 5')).toBeInTheDocument();
    // Critical comes first even with older timestamp; 4th warning is capped out.
    expect(screen.getByText('RO-2 Offline')).toBeInTheDocument();
    expect(screen.queryByText('Warning 4')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /RO-2 Offline/i }));
    expect(onNavigateProblem).toHaveBeenCalledWith('/ro-trains?tab=overview&train=t-2&plant=p1');
  });
});
