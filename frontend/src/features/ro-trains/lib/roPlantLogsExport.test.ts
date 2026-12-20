import { describe, expect, it } from 'vitest';
import {
  buildExportFilename,
  formatCipLogRow,
  formatPretreatmentLogRow,
  formatROTrainLogRow,
  formatTrainLabel,
} from './roPlantLogsExport';

describe('roPlantLogsExport formatters', () => {
  it('formats RO train reading rows with readable columns', () => {
    const row = formatROTrainLogRow(
      {
        id: 'ro-1',
        train_id: 't-1',
        reading_datetime: '2026-12-20T08:30:00',
        feed_meter: 1000,
        feed_meter_delta: 40,
        permeate_meter: 700,
        permeate_meter_delta: 30,
        reject_meter: 300,
        reject_meter_delta: 10,
        feed_flow: 40,
        permeate_flow: 30,
        reject_flow: 10,
        feed_pressure_psi: 180,
        reject_pressure_psi: 160,
        dp_psi: 20,
        recovery_pct: 75,
        feed_tds: 500,
        permeate_tds: 12,
        reject_tds: 1900,
        rejection_pct: 97.6,
        feed_ph: 7.2,
        permeate_ph: 6.9,
        reject_ph: 7.6,
        temperature_c: 28,
        turbidity_ntu: 0.2,
        power_meter_reading_kwh: 5200,
        power_delta_kwh: 120,
        power_avg_kw: 5,
        specific_energy_kwh_m3: 4,
        norm_status: 'ok',
        incomplete_reason: null,
      },
      { plantName: 'Mambaling', trainLabel: 'Train 1 · Alpha', operatorName: 'Juan Dela Cruz' },
    );

    expect(row.Plant).toBe('Mambaling');
    expect(row.Train).toBe('Train 1 · Alpha');
    expect(row.Operator).toBe('Juan Dela Cruz');
    expect(row['Reading Date/Time']).toBe('2026-12-20 08:30');
    expect(row['Permeate Delta (m³)']).toBe(30);
    expect(row['Permeate TDS (ppm)']).toBe(12);
    expect(row['SEC (kWh/m³)']).toBe(4);
    expect(row['Incomplete / Event Reason']).toBe('');
  });

  it('formats pretreatment JSON arrays into concise human-readable summaries', () => {
    const row = formatPretreatmentLogRow(
      {
        id: 'pre-1',
        train_id: 't-1',
        reading_datetime: '2026-12-20T09:00:00',
        hpp_target_pressure_psi: 185,
        backwash_start: '2026-12-20T08:40:00',
        backwash_end: '2026-12-20T08:55:00',
        afm_units: [
          { unit: 1, in_psi: 42, out_psi: 35, dp_psi: 7 },
          { unit: 2, in_psi: 40, out_psi: 34 },
        ],
        mmf_readings: [{ unit: 1, meter_start: 100, meter_end: 112.5 }],
        booster_pumps: [{ unit: 1, target_pressure_psi: 60, amperage: 8.5 }],
        cartridge_filter_housings: [{ unit: 1, in_psi: 30, out_psi: 24 }],
        filter_housings: [],
        bag_filters_changed: 2,
        remarks: 'Routine check',
        incomplete_reason: 'Event: Backwash',
      },
      { plantName: 'Guizo', trainLabel: 'Train 2', operatorName: 'Maria Santos' },
    );

    expect(row['AFM/MMF Units']).toBe('U1: 42/35 (Δ7) | U2: 40/34 (Δ6)');
    expect(row['Backwash Meters']).toBe('U1: 100→112.5 (Δ12.5)');
    expect(row['Booster Pumps']).toBe('P1: 60 psi, 8.5 A');
    expect(row['Cartridge Housings']).toBe('H1: 30/24 (Δ6)');
    expect(row['Filter Housings']).toBe('');
    expect(row['Filters Changed']).toBe(2);
    expect(row['Incomplete / Event Reason']).toBe('Event: Backwash');
  });

  it('formats CIP logs and builds safe CSV filenames', () => {
    const cip = formatCipLogRow(
      {
        id: 'cip-1',
        train_id: 't-1',
        start_datetime: '2026-12-19T10:00:00',
        end_datetime: '2026-12-19T13:30:00',
        sls_g: 250,
        hcl_l: 5,
        caustic_soda_kg: 3,
        conducted_by: 'u-1',
        remarks: 'High DP cleaning',
      },
      { plantName: 'Mambaling', trainLabel: 'Train 1', operatorName: 'Tech A' },
    );
    expect(cip['Conducted By']).toBe('Tech A');
    expect(cip['SLS (g)']).toBe(250);
    expect(formatTrainLabel({ id: 't-1', train_number: 3, name: 'Beta' })).toBe('Train 3 · Beta');
    expect(
      buildExportFilename('Mambaling Plant #1', 'all_trains', 'downtime_hourly', '2026-12-01', '2026-12-21'),
    ).toBe('Mambaling_Plant_1_all_trains_downtime_hourly_2026-12-01_to_2026-12-21.csv');
  });
});
