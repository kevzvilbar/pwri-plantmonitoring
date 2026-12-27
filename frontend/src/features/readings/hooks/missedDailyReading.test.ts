import { describe, expect, it } from 'vitest';
import { missedDailyReading } from './useReadingGaps';

// 00:30 on Dec 28 in Manila
const now = Date.parse('2026-12-27T16:30:00Z');

describe('missedDailyReading', () => {
  it('accepts a reading from any time yesterday (Manila)', () => {
    expect(missedDailyReading('2026-12-26T16:00:00Z', now)).toBe(false);
  });
  it('flags a last reading from the day before yesterday', () => {
    expect(missedDailyReading('2026-12-26T15:59:00Z', now)).toBe(true);
  });
  it('flags an asset never read', () => {
    expect(missedDailyReading(null, now)).toBe(true);
  });
});
