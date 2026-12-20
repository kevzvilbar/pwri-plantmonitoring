import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ProgressRing } from './ProgressRing';

describe('ProgressRing', () => {
  it('clamps out-of-range values to 0 and 100 and sets default aria-label', () => {
    const { rerender } = render(<ProgressRing value={-10} />);
    expect(screen.getByRole('img', { name: '0% complete' })).toBeInTheDocument();

    rerender(<ProgressRing value={150} />);
    expect(screen.getByRole('img', { name: '100% complete' })).toBeInTheDocument();
  });

  it('uses custom ariaLabel and semantic tone stroke variable', () => {
    render(<ProgressRing value={75} tone="ok" ariaLabel="75% of shift tasks logged" />);
    const svg = screen.getByRole('img', { name: '75% of shift tasks logged' });
    const circles = svg.querySelectorAll('circle');
    expect(circles).toHaveLength(2);
    expect(circles[1]).toHaveAttribute('stroke', 'hsl(var(--ok))');
  });

  it('maps warn and danger tones to semantic CSS vars', () => {
    const { rerender } = render(<ProgressRing value={50} tone="warn" />);
    let circles = screen.getByRole('img').querySelectorAll('circle');
    expect(circles[1]).toHaveAttribute('stroke', 'hsl(var(--warn))');

    rerender(<ProgressRing value={25} tone="danger" />);
    circles = screen.getByRole('img').querySelectorAll('circle');
    expect(circles[1]).toHaveAttribute('stroke', 'hsl(var(--danger))');
  });
});
