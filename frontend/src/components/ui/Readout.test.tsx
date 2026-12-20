import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Readout } from './Readout';

describe('Readout', () => {
  it('renders value and optional unit with numeral typography', () => {
    const { container } = render(<Readout value="72.4" unit="%" size="lg" />);
    const root = container.firstElementChild as HTMLElement;
    expect(root).toHaveClass('font-numeral', 'tabular-nums');
    expect(screen.getByText('72.4')).toBeInTheDocument();
    expect(screen.getByText('%')).toBeInTheDocument();
  });

  it('applies dark:readout-glow only when glow is true', () => {
    const { container, rerender } = render(<Readout value="5 / 7" />);
    expect(container.firstElementChild).not.toHaveClass('dark:readout-glow');

    rerender(<Readout value="5 / 7" glow />);
    expect(container.firstElementChild).toHaveClass('dark:readout-glow');
  });

  it('triggers animate-value-tick only after value changes, not on initial paint', () => {
    const { rerender } = render(<Readout value={10} tick />);
    expect(screen.getByText('10')).not.toHaveClass('animate-value-tick');

    rerender(<Readout value={12} tick />);
    expect(screen.getByText('12')).toHaveClass('animate-value-tick');
  });
});
