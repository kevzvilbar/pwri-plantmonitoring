import { describe, expect, it } from 'vitest';
import { bounds, correction, sources, toEntry } from './history';

describe('activity history', () => {
  const row = { id: 'a', reading_datetime: '2026-06-01T02:00:00Z', current_reading: 0, daily_volume: 0 };
  const meter = sources.find((s) => s.table === 'well_readings')!;
  const start = Date.parse(row.reading_datetime);
  it('uses Manila midnights across month boundaries', () => {
    const [from, to] = bounds('2026-12-31');
    expect(new Date(from)).toEqual(new Date('2026-12-31T00:00:00+08:00'));
    expect(new Date(to)).toEqual(new Date('2027-01-01T00:00:00+08:00'));
  });
  it('preserves date-only blending records without inventing a time or operator', () => {
    const entry = toEntry(
      sources.find((s) => s.table === 'blending_events')!,
      {
        id: 'b',
        event_date: '2026-06-01',
        well_name: 'East',
        volume_m3: 5,
      },
    );
    expect(entry).toMatchObject({ at: '2026-06-01', asset: 'East', actor: '' });
  });
  it('finds embedded samples and energy readings without double counting the hour', () => {
    const entry = toEntry(
      sources.find((s) => s.table === 'ro_train_readings')!,
      {
        ...row,
        feed_ph: 7.2,
        power_meter_reading_kwh: 0,
      },
    );
    expect(entry.activities).toEqual(['RO monitoring', 'Water quality', 'Train power']);
  });
  it('keeps measured and calculated zeroes', () => {
    const e = toEntry(meter, row);
    expect(e.values.map((v) => v[1])).toEqual(['0', '0']);
    expect(correction(e, 'p', start + 121 * 60000)).toMatchObject({ dailyVolume: 0, currentReading: 0 });
    expect(correction(e, 'p', start + 120 * 60000)).toBeNull();
    expect(correction(e, 'p', start + 7 * 86400000)).toBeNull();
  });
  it.each([{ locked_at: '2026-06-01' }, { norm_status: 'pending_review' }, { norm_status: 'retracted' }])(
    'excludes ineligible readings %o',
    (flags) => {
      expect(correction(toEntry(meter, { ...row, ...flags }), 'p', start + 180 * 60000)).toBeNull();
    },
  );
  it('distinguishes maintenance from hourly readings', () => {
    const e = toEntry(
      sources.find((s) => s.table === 'ro_pretreatment_readings')!,
      { ...row, incomplete_reason: 'Event: Backwash', asset: { name: null, train_number: 2 } },
    );
    expect(e.label).toBe('Backwash');
    expect(e.asset).toBe('RO 2');
    expect(correction(e, 'p', start + 180 * 60000)).toBeNull();
  });
});
