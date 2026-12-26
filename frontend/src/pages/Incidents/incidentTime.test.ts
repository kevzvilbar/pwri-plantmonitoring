import { describe, expect, it } from 'vitest';
import { incidentTimestamp, manilaInput } from './incidentTime';

describe('Manila incident time', () => {
  it('round trips midnight even when the UTC date differs', () => {
    const at = '2026-12-31T16:00:00.000Z';
    expect(manilaInput(new Date(at))).toBe('2027-01-01T00:00');
    expect(incidentTimestamp('2027-01-01T00:00')).toBe(at);
    expect(incidentTimestamp('2027-01-01 00:00')).toBe(at);
  });
  it('rejects incomplete and impossible timestamps', () => {
    expect(incidentTimestamp('')).toBeNull();
    expect(incidentTimestamp('2027-02-29T09:00')).toBeNull();
  });
});
