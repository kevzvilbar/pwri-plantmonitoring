import { describe, it, expect } from 'vitest';
import { format } from 'date-fns';
import {
  buildTrainDowntimeRecords,
  expandRecordsToHourly,
  downtimeRecordsToCsvMatrix,
  type DowntimeExportRecord,
} from './downtimeExport';

describe('downtimeExport', () => {
  it('captures confirmed Offline and Maintenance windows with operator, duration, Ongoing and Auto-flagged statuses', () => {
    const now = new Date('2026-12-14T15:00:00');
    const records = buildTrainDowntimeRecords({
      plantName: 'Mambaling',
      trainLabel: 'Train 1',
      statusLogRows: [
        {
          status: 'Offline',
          confirmed_at: '2026-12-14T07:00:00',
          reason: 'high level elev tank',
          confirmed_by: 'u-1',
        },
        {
          status: 'Running',
          confirmed_at: '2026-12-14T09:00:00',
          reason: null,
          confirmed_by: 'u-1',
        },
        {
          status: 'Maintenance',
          confirmed_at: '2026-12-14T10:00:00',
          reason: 'CIP cleaning',
          confirmed_by: 'u-2',
        },
        {
          status: 'Running',
          confirmed_at: '2026-12-14T11:30:00',
          reason: null,
          confirmed_by: 'u-2',
        },
        {
          status: 'Offline',
          confirmed_at: '2026-12-14T12:30:00',
          reason: 'Valve inspection',
          confirmed_by: 'u-1',
        },
      ],
      readingTimestamps: [
        '2026-12-14T05:10:00',
        '2026-12-14T06:10:00',
        '2026-12-14T09:10:00',
        '2026-12-14T11:40:00',
        '2026-12-14T12:10:00',
      ],
      gapReasonRows: [],
      rangeStart: new Date('2026-12-14T05:00:00'),
      rangeEnd: new Date('2026-12-14T15:00:00'),
      operatorNames: { 'u-1': 'Juan Dela Cruz', 'u-2': 'Maria Santos' },
      sourceTable: 'ro_train_readings',
      now,
    });

    // Sorted newest-first: Ongoing Offline (12:30), Maintenance (10:00), Offline (07:00)
    expect(records).toHaveLength(3);

    expect(records[0]).toMatchObject({
      plantName: 'Mambaling',
      trainLabel: 'Train 1',
      eventType: 'Offline',
      reasonCategory: 'Offline',
      reasonDetail: 'Valve inspection',
      status: 'Ongoing',
      durationHours: 2.5,
      endAt: null,
      loggedBy: 'Juan Dela Cruz',
    });

    expect(records[1]).toMatchObject({
      eventType: 'Maintenance',
      reasonCategory: 'Maintenance',
      reasonDetail: 'CIP cleaning',
      status: 'Logged',
      durationHours: 1.5,
      loggedBy: 'Maria Santos',
    });

    expect(records[2]).toMatchObject({
      eventType: 'Offline',
      reasonCategory: 'Offline',
      reasonDetail: 'high level elev tank',
      status: 'Logged',
      durationHours: 2,
      loggedBy: 'Juan Dela Cruz',
    });
  });

  it('distinguishes Auto-flagged status when closed by Running transition', () => {
    const now = new Date('2026-12-14T15:00:00');
    const records = buildTrainDowntimeRecords({
      plantName: 'Mambaling',
      trainLabel: 'Train 2',
      statusLogRows: [
        {
          status: 'Offline',
          confirmed_at: '2026-12-14T08:00:00',
          reason: 'Auto-flagged: no reading for >2h',
          confirmed_by: null,
        },
        {
          status: 'Running',
          confirmed_at: '2026-12-14T11:00:00',
          reason: null,
          confirmed_by: null,
        },
      ],
      readingTimestamps: [
        '2026-12-14T07:00:00',
        '2026-12-14T11:05:00',
      ],
      gapReasonRows: [],
      rangeStart: new Date('2026-12-14T07:00:00'),
      rangeEnd: new Date('2026-12-14T12:00:00'),
      now,
    });

    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      eventType: 'Offline',
      reasonCategory: 'Auto-flagged',
      status: 'Auto-flagged',
      durationHours: 3,
    });
  });

  it('captures Orange Flags (logged and unlogged, matching normalized +00:00 timestamps) and excludes hours covered by Offline banners', () => {
    const now = new Date('2026-12-14T12:00:00');
    const sixAmIso = new Date('2026-12-14T06:00:00').toISOString();
    // Simulate Postgres timestamptz '+00:00' formatting instead of '.000Z'
    const sixAmPlusOffset = sixAmIso.replace(/\.000Z$/, '+00:00');

    const records = buildTrainDowntimeRecords({
      plantName: 'Mambaling',
      trainLabel: 'Train 1',
      statusLogRows: [
        {
          status: 'Offline',
          confirmed_at: '2026-12-14T07:00:00',
          reason: 'high level elev tank',
          confirmed_by: 'u-1',
        },
        {
          status: 'Running',
          confirmed_at: '2026-12-14T09:00:00',
          reason: null,
          confirmed_by: 'u-1',
        },
      ],
      // Readings at 05:05, 09:05, 11:05 -> missing hours are 06:00 (Orange, logged),
      // 07:00 & 08:00 (covered by Offline banner -> NOT duplicated as gaps), and 10:00 (Orange, unlogged).
      readingTimestamps: [
        '2026-12-14T05:05:00',
        '2026-12-14T09:05:00',
        '2026-12-14T11:05:00',
      ],
      gapReasonRows: [
        {
          gap_start_at: sixAmPlusOffset,
          reason_category: 'pump_problem',
          reason_detail: 'Brief booster reset',
          logged_by: 'u-2',
          source_table: 'ro_train_readings',
        },
        {
          // Different source table should be ignored when sourceTable='ro_train_readings'
          gap_start_at: new Date('2026-12-14T10:00:00').toISOString(),
          reason_category: 'maintenance',
          reason_detail: 'Wrong table entry',
          logged_by: 'u-2',
          source_table: 'ro_pretreatment_readings',
        },
      ],
      rangeStart: new Date('2026-12-14T05:00:00'),
      rangeEnd: new Date('2026-12-14T12:00:00'),
      operatorNames: { 'u-1': 'Op One', 'u-2': 'Op Two' },
      sourceTable: 'ro_train_readings',
      now,
    });

    // Expected 3 records newest-first:
    // 1. 10:00-11:00 Orange Flag (Unlogged)
    // 2. 07:00-09:00 Offline (high level elev tank)
    // 3. 06:00-07:00 Orange Flag (Logged: Pump problem / Brief booster reset)
    expect(records).toHaveLength(3);

    expect(records[0]).toMatchObject({
      eventType: 'Orange Flag (Missing Hr)',
      durationHours: 1,
      reasonCategory: 'Unlogged',
      reasonDetail: '',
      status: 'Unlogged',
      loggedBy: '',
    });

    expect(records[1]).toMatchObject({
      eventType: 'Offline',
      durationHours: 2,
      reasonDetail: 'high level elev tank',
      status: 'Logged',
      loggedBy: 'Op One',
    });

    expect(records[2]).toMatchObject({
      eventType: 'Orange Flag (Missing Hr)',
      durationHours: 1,
      reasonCategory: 'Pump problem',
      reasonDetail: 'Brief booster reset',
      status: 'Logged',
      loggedBy: 'Op Two',
    });
  });

  it('flags multi-hour unlogged gaps as Offline Flag (Unlogged)', () => {
    const now = new Date('2026-12-14T15:00:00');
    const records = buildTrainDowntimeRecords({
      plantName: 'Mambaling',
      trainLabel: 'Train 3',
      statusLogRows: [],
      readingTimestamps: [
        '2026-12-14T08:00:00',
        '2026-12-14T12:00:00',
      ],
      gapReasonRows: [],
      rangeStart: new Date('2026-12-14T08:00:00'),
      rangeEnd: new Date('2026-12-14T13:00:00'),
      now,
    });

    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      eventType: 'Offline Flag (Unlogged)',
      durationHours: 3, // 09:00, 10:00, 11:00 missing
      status: 'Unlogged',
    });
  });

  it('includes uncovered Offline Check-in rows and deduplicates covered ones', () => {
    const now = new Date('2026-12-14T15:00:00');
    const records = buildTrainDowntimeRecords({
      plantName: 'Mambaling',
      trainLabel: 'Train 1',
      statusLogRows: [
        {
          status: 'Offline',
          confirmed_at: '2026-12-14T07:00:00',
          reason: 'Grid outage',
          confirmed_by: 'u-1',
        },
        {
          status: 'Running',
          confirmed_at: '2026-12-14T09:00:00',
          reason: null,
          confirmed_by: 'u-1',
        },
      ],
      readingTimestamps: [],
      offlineCandidateRows: [
        // Covered by 07:00-09:00 banner -> should NOT emit duplicate check-in record
        {
          id: 'r-covered',
          reading_datetime: '2026-12-14T08:00:00',
          recorded_by: 'u-1',
          incomplete_reason: 'Offline: Grid outage',
          feed_flow: null,
          permeate_flow: null,
          reject_flow: null,
        },
        // Uncovered contiguous check-ins at 11:00 and 12:00 -> emitted as 1 Offline Check-in span
        {
          id: 'r-uncovered-1',
          reading_datetime: '2026-12-14T11:00:00',
          recorded_by: 'u-2',
          incomplete_reason: 'Offline: Valve repair',
          feed_flow: 0,
          permeate_flow: 0,
          reject_flow: 0,
        },
        {
          id: 'r-uncovered-2',
          reading_datetime: '2026-12-14T12:00:00',
          recorded_by: 'u-2',
          incomplete_reason: 'Offline: Valve repair',
          feed_flow: 0,
          permeate_flow: 0,
          reject_flow: 0,
        },
        // Normal production reading at 10:00 (has flow/pressure)
        {
          id: 'r-normal',
          reading_datetime: '2026-12-14T10:00:00',
          recorded_by: 'u-1',
          incomplete_reason: null,
          feed_flow: 120,
          permeate_flow: 80,
          reject_flow: 40,
          feed_pressure_psi: 180,
        },
      ],
      gapReasonRows: [],
      rangeStart: new Date('2026-12-14T07:00:00'),
      rangeEnd: new Date('2026-12-14T13:00:00'),
      operatorNames: { 'u-1': 'Op One', 'u-2': 'Op Two' },
      sourceTable: 'ro_train_readings',
      now,
    });

    const checkIns = records.filter((r) => r.eventType === 'Offline Check-in');
    expect(checkIns).toHaveLength(1);
    expect(checkIns[0]).toMatchObject({
      eventType: 'Offline Check-in',
      durationHours: 1,
      reasonDetail: 'Valve repair',
      status: 'Logged',
      loggedBy: 'Op Two',
    });
  });

  it('expands events into hourly buckets with exact partial-hour overlap and range clamping', () => {
    const now = new Date('2026-12-14T10:00:00');
    const eventRecords: DowntimeExportRecord[] = [
      {
        plantName: 'Mambaling',
        trainLabel: 'Train 1',
        startAt: new Date('2026-12-14T07:30:00').toISOString(),
        endAt: null, // Ongoing -> clamped to now (10:00)
        durationHours: 2.5,
        eventType: 'Offline',
        reasonCategory: 'Offline',
        reasonDetail: 'High level tank',
        status: 'Ongoing',
        loggedBy: 'Op One',
      },
    ];

    const hourly = expandRecordsToHourly(eventRecords, {
      rangeStart: new Date('2026-12-14T07:00:00'),
      rangeEnd: new Date('2026-12-14T12:00:00'),
      now,
    });

    // Sorted newest-first: 09:00-10:00 (1h), 08:00-09:00 (1h), 07:30-08:00 (0.5h)
    expect(hourly).toHaveLength(3);
    expect(hourly.map((h) => format(new Date(h.startAt), 'HH:00'))).toEqual(['09:00', '08:00', '07:00']);
    expect(hourly.map((h) => h.durationHours)).toEqual([1, 1, 0.5]);
  });

  it('formats CSV matrices with exact headers and values for event and hourly modes', () => {
    const sample: DowntimeExportRecord[] = [
      {
        plantName: 'Mambaling',
        trainLabel: 'Train 1',
        startAt: new Date('2026-12-14T07:00:00+08:00').toISOString(),
        endAt: new Date('2026-12-14T09:00:00+08:00').toISOString(),
        durationHours: 2,
        eventType: 'Offline',
        reasonCategory: 'Offline',
        reasonDetail: 'high level elev tank',
        status: 'Logged',
        loggedBy: 'Kevin Vilbar',
      },
      {
        plantName: 'Mambaling',
        trainLabel: 'Train 1',
        startAt: new Date('2026-12-14T06:00:00+08:00').toISOString(),
        endAt: null,
        durationHours: 1,
        eventType: 'Orange Flag (Missing Hr)',
        reasonCategory: 'Unlogged',
        reasonDetail: '',
        status: 'Ongoing',
        loggedBy: '',
      },
    ];

    const eventCsv = downtimeRecordsToCsvMatrix(sample, 'event');
    expect(eventCsv.headers).toEqual([
      'Plant',
      'Train',
      'Date',
      'Start Time',
      'End Time',
      'Duration (hrs)',
      'Event Type',
      'Reason Category',
      'Reason / Details',
      'Status',
      'Logged By',
    ]);
    expect(eventCsv.rows[0]).toEqual([
      'Mambaling',
      'Train 1',
      '2026-12-14',
      '2026-12-14 07:00',
      '2026-12-14 09:00',
      2,
      'Offline',
      'Offline',
      'high level elev tank',
      'Logged',
      'Kevin Vilbar',
    ]);
    expect(eventCsv.rows[1][4]).toBe('Ongoing');

    const hourlyCsv = downtimeRecordsToCsvMatrix([sample[0]], 'hourly');
    expect(hourlyCsv.headers).toEqual([
      'Plant',
      'Train',
      'Date',
      'Hour Slot',
      'Overlap (hrs)',
      'Event Type',
      'Reason Category',
      'Reason / Details',
      'Status',
      'Logged By',
    ]);
    expect(hourlyCsv.rows[0]).toEqual([
      'Mambaling',
      'Train 1',
      '2026-12-14',
      '07:00–07:59',
      2,
      'Offline',
      'Offline',
      'high level elev tank',
      'Logged',
      'Kevin Vilbar',
    ]);
  });
});
