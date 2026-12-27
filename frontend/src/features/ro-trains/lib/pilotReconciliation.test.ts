import { expect, it } from 'vitest';
import { buildTeamMatrix } from '@/features/admin/employees/tabs/KpiTab/useKpiData';
import { plantDayBounds } from '@/features/shift/plantDay';
import { formatROTrainLogRow } from './roPlantLogsExport';

it('reconciles one Manila day of RO logs, volume and team coverage across midnight', () => {
  const day = '2026-10-06';
  const [start, end] = plantDayBounds(day);
  expect([start, end]).toEqual(['2026-10-05T16:00:00.000Z', '2026-10-06T16:00:00.000Z']);
  const plant = { id: 'p', ro_hourly_target: 24 };
  // Out-of-range records on both sides, one missed hour at the afternoon handover.
  const rows = Array.from({ length: 26 }, (_, i) => i - 1)
    .filter((hour) => hour !== 15)
    .map((hour) => ({
      plant_id: plant.id,
      train_id: 't',
      recorded_by: 'u',
      permeate_meter_delta: 8,
      reading_datetime: new Date(Date.parse(start) + hour * 3600000).toISOString(),
    }));
  const report = rows
    .filter((r) => r.reading_datetime >= start && r.reading_datetime < end)
    .map((row) =>
      formatROTrainLogRow(row, {
        plantName: 'Pilot station',
        trainLabel: 'Pilot RO',
        operatorName: 'Test Operator',
      }),
    );
  expect(report).toHaveLength(23);
  expect(report[0]['Reading Date/Time']).toBe(day + ' 00:00');
  expect(report[22]['Reading Date/Time']).toBe(day + ' 23:00');
  expect(report.every((row) => row.Operator === 'Test Operator')).toBe(true);
  expect(report.reduce((sum, row) => sum + Number(row['Permeate Delta (m³)']), 0)).toBe(184);
  const team = buildTeamMatrix(
    [plant],
    [day],
    '2026-10-07',
    1,
    {},
    {},
    { p: ['t'] },
    {},
    {},
    { p: plant },
    [],
    [],
    rows,
    [],
    [],
    [],
    [],
  );
  expect(team.p.ro_train?.[day]).toBeCloseTo(report.length / 24);
});
