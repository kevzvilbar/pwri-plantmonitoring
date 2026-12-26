import {meterChecks,plantShift} from '../plantDay';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { computeShiftProgress, recordedThisHour } from '../hooks/useMyShiftSummary';
import { useAlertStore } from '@/store/alertStore';
import { usePlantStore } from '@/store/plantStore';

let mockNeedsAssignment = false;
const mockSummary = {
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
  trains: [
    { id: 't1', plantId: 'p1', label: 'RO-01', loggedThisHour: true },
    { id: 't2', plantId: 'p1', label: 'RO-02', loggedThisHour: false },
  ],
  dailySteps: [
    { key: 'locator' as const, label: 'Locators', done: true, detail: '2/2', route: '/operations?tab=locator' },
    { key: 'power' as const, label: 'Power', done: false, detail: 'Pending', route: '/operations?tab=power' },
  ],
  hourlyGaps: [],
  progress: {
    completed: 2,
    total: 4,
    pct: 50,
    nextDue: {
      kind: 'hourly' as const,
      label: 'RO-02 · Hourly',
      detail: 'Due this clock hour',
      route: '/activities?task=ro&origin=shift&plant=p1&train=t2',
    },
  },
  pmDueCount: 2,
  pmTotalCount: 3,
  correctionCounts: { pending: 1, decided: 2, total: 3 },
  pendingOfflineCount: 0,
  scopedDailyPlantId: 'p1',
};

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'u1' },
    profile: { id: 'u1', first_name: 'Maria', last_name: 'Santos', designation: 'Operator' },
    activeOperator: { id: 'u1', first_name: 'Maria', last_name: 'Santos', designation: 'Operator' },
  }),
}));

vi.mock('@/hooks/useVisiblePlants', () => ({
  useVisiblePlants: () => ({
    plants: mockNeedsAssignment ? [] : [{ id: 'p1', name: 'San Roque WTP' }],
    needsAssignment: mockNeedsAssignment,
  }),
}));

vi.mock('../hooks/useMyShiftSummary', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../hooks/useMyShiftSummary')>();
  return {
    ...actual,
    useMyShiftSummary: () => mockSummary,
  };
});

import MyShiftPage from './MyShiftPage';

describe('computeShiftProgress', () => {
  it('prioritizes due RO train, then hourly gap, then pending daily step, then caught up', () => {
    const gap = {
      train_id: 't1',
      train_number: 1,
      plant_id: 'p1',
      source_table: 'ro_train_readings' as const,
      gap: { gapStartAt: '2026-12-21T06:00:00Z', gapEndAt: '2026-12-21T07:00:00Z', missedHours: 1 },
    };

    const r1 = computeShiftProgress({
      trains: [{ id: 't2', plantId: 'p1', label: 'RO-02', loggedThisHour: false }],
      hourlyGaps: [gap],
      dailySteps: [{ key: 'power', label: 'Power', done: false, detail: 'Pending', route: '/operations?tab=power' }],
      activePlantId: 'p1',
    });
    expect(r1.nextDue?.kind).toBe('hourly');
    expect(r1.nextDue?.route).toBe('/activities?task=ro&origin=shift&plant=p1&train=t2');

    const r2 = computeShiftProgress({
      trains: [{ id: 't1', plantId: 'p1', label: 'RO-01', loggedThisHour: true }],
      hourlyGaps: [gap],
      dailySteps: [{ key: 'power', label: 'Power', done: false, detail: 'Pending', route: '/operations?tab=power' }],
      activePlantId: 'p1',
    });
    expect(r2.nextDue?.kind).toBe('gap');

    const r3 = computeShiftProgress({
      trains: [{ id: 't1', plantId: 'p1', label: 'RO-01', loggedThisHour: true }],
      hourlyGaps: [],
      dailySteps: [{ key: 'power', label: 'Power', done: false, detail: 'Pending', route: '/operations?tab=power' }],
      activePlantId: 'p1',
    });
    expect(r3.nextDue?.kind).toBe('daily');
    expect(r3.nextDue?.route).toBe('/activities?origin=shift&task=power&plant=p1');

    const r4 = computeShiftProgress({
      trains: [{ id: 't1', plantId: 'p1', label: 'RO-01', loggedThisHour: true }],
      hourlyGaps: [],
      dailySteps: [{ key: 'power', label: 'Power', done: true, detail: 'Logged', route: '/operations?tab=power' }],
      activePlantId: 'p1',
    });
    expect(r4.nextDue).toBeNull();
    expect(r4.pct).toBe(100);
  });
});

describe('MyShiftPage', () => {
  beforeEach(() => {
    mockNeedsAssignment = false;
    usePlantStore.setState({ selectedPlantId: 'p1', activeOperatorId: null });
    useAlertStore.setState({
      plantAlerts: [
        {
          id: 'a1',
          severity: 'critical',
          title: 'High TDS RO-02',
          description: 'Above threshold',
          source: 'RO Trains',
          plantId: 'p1',
          timestamp: 1000,
        },
        {
          id: 'a-other',
          severity: 'critical',
          title: 'Other Plant Alert',
          description: 'Hidden',
          source: 'RO Trains',
          plantId: 'p2',
          timestamp: 1000,
        },
      ],
      alertsReady: true,
      snoozeMap: {},
      serverStatusByKey: {},
    });
  });

  it('renders operator identity, shift progress, next-due CTA, and plant-scoped follow-up rows', () => {
    render(
      <MemoryRouter>
        <MyShiftPage />
      </MemoryRouter>,
    );

    expect(screen.getByText('Maria Santos')).toBeInTheDocument();
    expect(screen.getByText('Hourly RO')).toBeInTheDocument();
    expect(screen.getByText('Daily checks')).toBeInTheDocument();
    expect(screen.getAllByText('1 / 2')).toHaveLength(2);
    expect(screen.getByTestId('my-shift-log-now')).toHaveAttribute(
      'href',
      '/activities?task=ro&origin=shift&plant=p1&train=t2',
    );
    expect(screen.getByText('1 active alert')).toBeInTheDocument();
    expect(screen.getByText('High TDS RO-02')).toBeInTheDocument();
    expect(screen.queryByText('Other Plant Alert')).toBeNull();
    expect(screen.getByText('2 decided · 1 pending')).toBeInTheDocument();
    expect(screen.getByText('2 remaining today')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open Plant Status/i })).toHaveAttribute('href', '/?view=pulse');
  });

  it('renders NoPlantsAssigned when user has no assigned plants', () => {
    mockNeedsAssignment = true;
    render(
      <MemoryRouter>
        <MyShiftPage />
      </MemoryRouter>,
    );
    expect(screen.getByText('No plants assigned')).toBeInTheDocument();
  });
});

it('counts each active train once within the local hour, excluding offline events and the next hour', () => {
  const start = Date.parse('2026-12-21T08:00:00+08:00');
  const reading = { train_id: 'a', reading_datetime: '2026-12-21T00:00:00Z', feed_flow: 12 };
  expect(recordedThisHour([
    reading, reading,
    { ...reading, train_id: 'b', incomplete_reason: 'Offline: standby' },
    { ...reading, train_id: 'c', reading_datetime: '2026-12-21T01:00:00Z' },
    { ...reading, train_id: 'd', reading_datetime: '2026-12-21T07:59:59+08:00' },
    { ...reading, train_id: 'e', feed_flow: null, permeate_flow: 5 },
  ], start)).toEqual(new Set(['a', 'e']));
});

it('schedules outstanding shift samples after hourly readings and before daily work', () => {
  const result = computeShiftProgress({
    trains: [{ id: 'a', plantId: 'p', label: 'Train A', loggedThisHour: true, qualityRecorded: false }],
    dailySteps: [{ key: 'well', label: 'Wells', done: false, route: '/operations?tab=well', detail: '0/1' }],
    hourlyGaps: [], activePlantId: 'p',
  });
  expect(result.nextDue?.kind).toBe('quality');
  expect(result.nextDue?.route).toBe('/activities?task=shift_quality&origin=shift&plant=p&train=a');
  expect(result.completed).toBe(1);
  expect(result.total).toBe(3);
});

it('counts actual active manual meters and sends the operator to the named missing one',()=>{
 const checks=meterChecks([
   {id:'one',name:'Well 1'},{id:'two',name:'Well 2'},{id:'three',name:'Well 3'},
   {id:'four',name:'Well 4',status:'Inactive'},{id:'five',name:'Well 5',is_derived:true}
 ],['one','one','four','other'],['one','two']);
 expect(checks.map(c=>c.state)).toEqual(['Due today','Recorded','Explained']);
 const result=computeShiftProgress({trains:[],hourlyGaps:[],activePlantId:'north',dailySteps:[
   {key:'well',label:'Wells',detail:'2/3',checks,done:false,route:'/operations'}
 ]});
 expect(result.total).toBe(3);
 expect(result.completed).toBe(2);
 expect(result.nextDue?.label).toBe('Well 3');
 expect(result.nextDue?.route).toBe('/activities?origin=shift&task=well&plant=north&asset=three');
});
it('keeps the overnight sampling shift across a Manila date boundary',()=>{
 const start=plantShift(new Date('2026-12-31T16:03:00Z')).start;
 expect(start.toISOString()).toBe('2026-12-31T15:00:00.000Z');
});
it('schedules separate train energy only after the hourly reading and shift sample',()=>{
 const result=computeShiftProgress({trains:[{id:'r',label:'RO 1',plantId:'p',loggedThisHour:true,qualityRecorded:true,powerRecorded:false}],hourlyGaps:[],dailySteps:[]});
 expect(result.nextDue?.route).toBe('/activities?task=power_reading&origin=shift&plant=p&train=r');
});
