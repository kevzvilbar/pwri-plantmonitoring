import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HourlyComplianceStrip } from './HourlyComplianceStrip';

describe('HourlyComplianceStrip', () => {
  it('returns null when no live metrics are entered', () => {
    const { container } = render(
      <HourlyComplianceStrip
        recovery={null}
        prevRecovery={70}
        permeateTds={null}
        prevPermeateTds={200}
        dp={null}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('displays live values, deltas vs previous, and OK/warning/danger range chips', () => {
    render(
      <HourlyComplianceStrip
        recovery={72.4}
        prevRecovery={71.2}
        permeateTds={540}
        prevPermeateTds={500}
        dp={48.5}
        thresholds={{ recovery_pct_min: 65, permeate_tds_max: 500, dp_psi_max: 45 }}
      />,
    );

    expect(screen.getByTestId('hourly-compliance-strip')).toBeInTheDocument();
    expect(screen.getByText('72.4%')).toBeInTheDocument();
    expect(screen.getByText('+1.2% vs last')).toBeInTheDocument();
    expect(screen.getByText('OK (≥ 65%)')).toHaveClass('text-ok-text');

    expect(screen.getByText('540 ppm')).toBeInTheDocument();
    expect(screen.getByText('+40 ppm vs last')).toBeInTheDocument();
    expect(screen.getByText('High (> 500)')).toHaveClass('text-danger-text');

    expect(screen.getByText('48.5 psi')).toBeInTheDocument();
    expect(screen.getByText('High (> 45)')).toHaveClass('text-warn-text');
  });
});
