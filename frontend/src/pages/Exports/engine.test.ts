import { describe, it, expect, vi } from 'vitest';
import { bounds, prepare, project } from './engine';
import { reports } from './fields';
import { ALL_TABLES } from './constants';
import { generateCSVString } from '@/shared/csv';
const from = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from } }));

const uuid = '373893ac-1a4f-48cc-a1ef-651a91d091bc';
const table = (id: string) => ALL_TABLES.find((t) => t.id === id)!;
describe('report contract', () => {
  it.each(ALL_TABLES)('$id has safe fields and a valid date key', (t) => {
    const fields = reports[t.id].columns;
    expect(reports[t.id].table).toBe(t.id);
    if (t.dateCol) expect(fields).toContain(t.dateCol);
    if (!t.noPlantFilter) expect(fields).toContain('plant_id');
    expect(fields).not.toContain('id');
    const original = Object.fromEntries(fields.map((k) => [k, uuid]));
    const report = project(t, [original], new Map(), 'test.csv');
    expect(JSON.stringify(report)).not.toContain(uuid);
    expect(new Set(report.headers).size).toBe(fields.length);
    expect(report.headers.join(' ')).not.toMatch(/\bid\b/i);
  });
  it('preserves day boundaries and handles a leap day', () => {
    expect(bounds('2024-02-28', '2024-02-29', 'tested_at')).toEqual([
      '2024-02-28T00:00:00+08:00',
      '2024-03-01T00:00:00+08:00',
    ]);
    expect(bounds('2024-02-28', '2024-02-29', 'execution_date')).toEqual(['2024-02-28', '2024-03-01']);
    expect(() => bounds('2025-02-29', '', 'execution_date')).toThrow();
    expect(() => bounds('2025-10-01', '2025-09-30', 'execution_date')).toThrow();
  });
  it('uses names, plant time, zero and safe CSV values', () => {
    const data = {
      plant_id: 'a',
      well_id: 'b',
      recorded_by: 'c',
      locked_by: uuid,

      daily_volume: -12,
      current_reading: 0,
      reading_datetime: '2026-12-31T16:00:00Z',
    };
    const names = new Map([
      ['plants:a', 'North'],
      ['wells:b', 'Well 3'],
      ['user_profiles:c', 'Peña, Ana'],
    ]);
    const r = project(table('well_readings'), [data], names, 'r.csv');
    const csv = generateCSVString(r.headers, r.rows);
    expect(csv).toContain('North,2027-01-01 00:00:00,Well 3,"Peña, Ana",0');
    expect(csv).toContain(',-12,');
    const locator = project(table('locator_readings'), [{ remarks: '=SUM(1)' }], new Map(), 'locator.csv');
    expect(generateCSVString(locator.headers, locator.rows)).toContain("'=SUM(1)");
    expect(csv).toContain('Name unavailable');
    expect(csv).not.toContain(uuid);
    expect(r.unresolved).toBe(1);
  });
  it('keeps restricted audits out of a plant export', async () => {
    await expect(prepare(table('reading_normalizations'), { plant: 'north' })).rejects.toThrow(
      'no plant field',
    );
  });
  it('checks counts and pages past a server cap, batching duplicate names', async () => {
    const range = vi.fn((offset: number) => ({
      count: 2,
      data: [{ id: 'r' + offset, plant_id: 'p', recorded_by: 'o' + offset }],
    }));
    const filter = vi.fn().mockReturnThis();
    const lookup = vi.fn(() => ({
      data: [
        { id: 'o0', first_name: 'Jo', username: 'jo1' },
        { id: 'o1', first_name: 'Jo', username: 'jo2' },
      ],
    }));
    from.mockImplementation((source: string) => ({
      select: vi.fn().mockReturnThis(),
      filter,
      order: vi.fn().mockReturnThis(),
      range,
      in: source === 'user_profiles' ? lookup : () => ({ data: [{ id: 'p', name: 'North' }] }),
    }));
    const r = await prepare(table('well_readings'), { plant: 'p' });
    expect(filter).toHaveBeenCalledWith('plant_id', 'eq', 'p');
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(r.rows[1]).toContain('Jo (jo2)');
    expect(range).toHaveBeenLastCalledWith(1, 500);
    range.mockImplementation(() => ({ count: 2, data: [] }));
    await expect(prepare(table('well_readings'), { plant: 'p' })).rejects.toThrow('incomplete');
  });
});
