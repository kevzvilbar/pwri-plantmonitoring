import { describe, expect, it } from 'vitest';
import {
  extractBackwashSummary,
  extractLastFilterChange,
  formatRelativeAge,
  type PretreatHistoryRow,
} from './activitySummary';

const baseRow: PretreatHistoryRow = {
  id: 'r1',
  train_id: 't1',
  reading_datetime: '2026-12-20T08:00:00.000Z',
  backwash_start: null,
  backwash_end: null,
  mmf_readings: [],
  afm_units: [],
  bag_filters_changed: 0,
  remarks: null,
};

describe('activitySummary', () => {
  it('extracts newest backwash per unit with volume calculation', () => {
    const rows: PretreatHistoryRow[] = [
      {
        ...baseRow,
        id: 'newest',
        reading_datetime: '2026-12-20T10:00:00.000Z',
        mmf_readings: [{ unit: 2, meter_start: 100, meter_end: 112.5 }],
        afm_units: [
          {
            unit: 2,
            backwash_start: '2026-12-20T09:40:00.000Z',
            backwash_end: '2026-12-20T09:55:00.000Z',
          },
        ],
      },
      {
        ...baseRow,
        id: 'older',
        reading_datetime: '2026-12-19T10:00:00.000Z',
        mmf_readings: [
          { unit: 1, meter_start: 50, meter_end: 65 },
          { unit: 2, meter_start: 80, meter_end: 100 },
        ],
        afm_units: [],
      },
    ];

    const summary = extractBackwashSummary(rows);
    expect(summary.lastBackwashAt).toBe('2026-12-20T09:55:00.000Z');
    expect(summary.backwashUnits).toHaveLength(2);
    expect(summary.backwashUnits[0]).toMatchObject({
      unit: 1,
      meterStart: 50,
      meterEnd: 65,
      volume: 15,
    });
    expect(summary.backwashUnits[1]).toMatchObject({
      unit: 2,
      meterStart: 100,
      meterEnd: 112.5,
      volume: 12.5,
    });
  });

  it('extracts the latest positive filter replacement event', () => {
    const rows: PretreatHistoryRow[] = [
      { ...baseRow, id: 'r1', bag_filters_changed: 0 },
      {
        ...baseRow,
        id: 'r2',
        reading_datetime: '2026-12-18T06:00:00.000Z',
        bag_filters_changed: 4,
        remarks: 'Housing 1 & 2, 5-micron',
      },
      {
        ...baseRow,
        id: 'r3',
        reading_datetime: '2026-12-10T06:00:00.000Z',
        bag_filters_changed: 2,
      },
    ];

    expect(extractLastFilterChange(rows)).toEqual({
      recordedAt: '2026-12-18T06:00:00.000Z',
      quantity: 4,
      remarks: 'Housing 1 & 2, 5-micron',
    });
    expect(extractLastFilterChange([{ ...baseRow, bag_filters_changed: null }])).toBeNull();
  });

  it('formats relative ages cleanly', () => {
    const now = new Date('2026-12-20T12:00:00.000Z');
    expect(formatRelativeAge(null, now)).toBe('Never logged');
    expect(formatRelativeAge('2026-12-20T11:59:30.000Z', now)).toBe('Just now');
    expect(formatRelativeAge('2026-12-20T11:30:00.000Z', now)).toBe('30m ago');
    expect(formatRelativeAge('2026-12-17T12:00:00.000Z', now)).toBe('3d ago');
  });
});
