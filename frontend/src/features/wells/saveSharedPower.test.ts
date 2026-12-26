import { expect, it, vi } from 'vitest';
import { saveSharedPowerReading } from './saveSharedPower';
const from = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from } }));
const payload = { val: 53, plantId: 'p', primaryWellId: 'w', customDtIso: '2026-12-31T16:20:00Z' };
function setup(record: Record<string, unknown> | null) {
  const chain = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    or: vi.fn().mockReturnThis(),
    lt: vi.fn().mockReturnThis(),
    gte: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    maybeSingle: vi
      .fn()
      .mockResolvedValueOnce({ data: record })
      .mockResolvedValue({ data: { id: 'r' } }),
  };
  from.mockReturnValue(chain);
  return chain;
}
it('updates only power and matches the operating date at replay', async () => {
  const q = setup({ id: 'r' });
  await saveSharedPowerReading(payload);
  expect(q.eq).toHaveBeenCalledWith('plant_id', 'p');
  expect(q.eq).toHaveBeenCalledWith('well_id', 'w');
  expect(q.gte).toHaveBeenCalledWith('reading_datetime', '2026-12-31T16:00:00.000Z');
  expect(q.lt).toHaveBeenCalledWith('reading_datetime', '2027-01-01T16:00:00.000Z');
  expect(q.update).toHaveBeenCalledWith({ power_meter_reading: 53 });
});
it('prevents a power reading from creating a synthetic water reading', async () => {
  const q = setup(null);
  await expect(saveSharedPowerReading(payload)).rejects.toThrow('water meter');
  expect(q.update).not.toHaveBeenCalled();
});
it('does not overwrite a locked reading or repeat a successful update', async () => {
  const locked = setup({ id: 'r', locked_at: '2026-12-31' });
  await expect(saveSharedPowerReading(payload)).rejects.toThrow('locked');
  expect(locked.update).not.toHaveBeenCalled();
  const done = setup({ id: 'r', power_meter_reading: 53 });
  await saveSharedPowerReading(payload);
  expect(done.update).not.toHaveBeenCalled();
});
