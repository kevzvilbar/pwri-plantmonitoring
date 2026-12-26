import { describe, expect, it } from 'vitest';
import { hasQuality, missingPretreatment, powerInterval, previousBackwashEnds, resolveBoosters, shiftWindow } from './roundSchedule';

describe('RO rounds', () => {
  it.each([[6, 'C', 19, 23], [7, 'A', 20, 7], [15, 'B', 20, 15], [23, 'C', 20, 23]] as const)(
    'uses the correct window at %i:00', (hour, code, day, startHour) => {
      const result = shiftWindow(new Date(Date.UTC(2026, 11, 20, hour - 8)));
      expect(result.shift.code).toBe(code);
      expect(result.start).toEqual(new Date(Date.UTC(2026, 11, day, startHour - 8)));
      expect(+result.end - +result.start).toBe(8 * 3600000);
    },
  );
  it('requires a complete sample and treats zero turbidity as measured', () => {
    const sample = { feed_ph: 7, permeate_ph: 7, reject_ph: 7, temperature_c: 20, turbidity_ntu: 0 };
    expect(hasQuality(sample)).toBe(true);
    expect(hasQuality({ ...sample, feed_ph: null })).toBe(false);
  });
  it('uses interval production and elapsed time for daily energy', () => {
    expect(powerInterval(1000, '1240', 1440, 120)).toEqual({ pwrDelta: 240, pwrKw: 10, secEnergy: 2 });
    expect(powerInterval(1000, '1240', 1440, null).secEnergy).toBeNull();
    expect(powerInterval(1000, '', 1440, 120).pwrDelta).toBeNull();
    expect(powerInterval(null, '100', null, null).pwrDelta).toBeNull();
    expect(powerInterval(1000, '20', 60, 120).pwrDelta).toBeNull();
  });
  it('keeps the most recent valid backwash end per unit, including zero', () => {
    expect(previousBackwashEnds([
      { mmf_readings: null },
      { mmf_readings: [null, { unit: 1, meter_end: 0 }, { unit: 2, meter_end: null }] },
      { mmf_readings: [{ unit: 1, meter_end: 300 }, { unit: 2, meter_end: 200 }] },
    ])).toEqual({ 1: 0, 2: 200 });
  });

  it('applies configured pump targets without losing amps or requiring absent pumps', () => {
    const entered = { 1: { psiMode: true, target: '90', hz: '', amp: '6' } };
    const boosters = resolveBoosters(entered, 1, { psiMode: false, targets: { 1: 55 } });
    expect(boosters[1]).toEqual({ psiMode: false, target: '', hz: '55', amp: '6' });
    const form = { boosters } as Parameters<typeof missingPretreatment>[1];
    expect(missingPretreatment({ num_hp_pumps: 0, num_booster_pumps: 1 }, form, false)).toEqual([]);
    expect(resolveBoosters({}, 1, { psiMode: true, targets: { 1: 80 } })[1].target).toBe('80');
    expect(resolveBoosters(entered, 1, null)).toEqual(entered);
  });

  it('checks all pretreatment stages together and accepts documented exceptions', () => {
    const train = { num_afm: 1, num_booster_pumps: 1, num_filter_housings: 1 };
    const form = { afmmf: {}, afmUnitReasons: {}, boosters: {}, boosterUnitReasons: {},
      housings: {}, housingUnitReasons: {} } as unknown as Parameters<typeof missingPretreatment>[1];
    expect(missingPretreatment(train, form, false)).toEqual(['AFM/MMF 1', 'Booster 1', 'HPP', 'Housing 1']);
    form.afmUnitReasons[1] = { reason: 'Under maintenance', custom: '' };
    form.boosters[1] = { psiMode: false, hz: '50', target: '', amp: '7' };
    form.hppTarget = '120';
    form.housings[1] = { inP: '25', outP: '20' };
    expect(missingPretreatment(train, form, false)).toEqual([]);
  });
});
