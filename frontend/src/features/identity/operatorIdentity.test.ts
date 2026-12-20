import { describe, it, expect, beforeEach } from 'vitest';
import {
  SOFT_IDLE_MS,
  STALE_IDLE_MS,
  evaluateIdentityFreshness,
  formatOperatorName,
  formatOperatorShortName,
  getOperatorInitials,
  isSharedPhoneEligible,
} from './operatorIdentity';
import {
  ensureFreshOperatorIdentity,
  useIdentityGuardStore,
} from './identityGuardStore';
import { usePlantStore } from '@/store/plantStore';
import { getShiftCycleKey } from '@/lib/shifts';

describe('operatorIdentity', () => {
  const baseNow = new Date('2026-12-21T09:00:00').getTime();
  const cycle = getShiftCycleKey(new Date(baseNow));

  beforeEach(() => {
    usePlantStore.setState({
      selectedPlantId: 'p-1',
      unreadCount: 0,
      activeOperatorId: null,
      operatorConfirmedAt: null,
      operatorConfirmedCycleKey: null,
      operatorLastActiveAt: null,
    });
    useIdentityGuardStore.setState({
      openMode: null,
      pendingPrompt: null,
    });
  });

  it('uses one unified eligibility rule for Operator and Technician', () => {
    expect(isSharedPhoneEligible({ designation: 'Operator' }, null)).toBe(true);
    expect(isSharedPhoneEligible({ designation: 'Technician' }, null)).toBe(true);
    expect(isSharedPhoneEligible({ designation: 'Manager' }, null)).toBe(false);
    expect(isSharedPhoneEligible({ designation: 'Admin' }, null)).toBe(false);
    // An active operator override always qualifies the session.
    expect(isSharedPhoneEligible({ designation: 'Manager' }, 'op-2')).toBe(true);
    expect(isSharedPhoneEligible(null, null)).toBe(false);
  });

  it('formats names and initials cleanly', () => {
    const p = { first_name: 'Maria', last_name: 'Santos', username: 'msantos' };
    expect(formatOperatorName(p)).toBe('Maria Santos');
    expect(formatOperatorShortName(p)).toBe('Maria');
    expect(getOperatorInitials(p)).toBe('MS');
    expect(formatOperatorName({ first_name: null, last_name: null, username: 'tech1' })).toBe('tech1');
    expect(getOperatorInitials(null)).toBe('?');
  });

  it('classifies freshness accurately across idle thresholds and shift cycles', () => {
    expect(
      evaluateIdentityFreshness({
        confirmedAt: null,
        confirmedCycleKey: cycle,
        lastActiveAt: null,
        currentCycleKey: cycle,
        nowMs: baseNow,
      }),
    ).toBe('stale');

    expect(
      evaluateIdentityFreshness({
        confirmedAt: baseNow - 60_000,
        confirmedCycleKey: '2026-12-20_Shift_C',
        lastActiveAt: baseNow - 60_000,
        currentCycleKey: cycle,
        nowMs: baseNow,
      }),
    ).toBe('stale');

    expect(
      evaluateIdentityFreshness({
        confirmedAt: baseNow - (SOFT_IDLE_MS - 1_000),
        confirmedCycleKey: cycle,
        lastActiveAt: null,
        currentCycleKey: cycle,
        nowMs: baseNow,
      }),
    ).toBe('fresh');

    expect(
      evaluateIdentityFreshness({
        confirmedAt: baseNow - SOFT_IDLE_MS,
        confirmedCycleKey: cycle,
        lastActiveAt: null,
        currentCycleKey: cycle,
        nowMs: baseNow,
      }),
    ).toBe('soft_idle');

    expect(
      evaluateIdentityFreshness({
        confirmedAt: baseNow - STALE_IDLE_MS,
        confirmedCycleKey: cycle,
        lastActiveAt: null,
        currentCycleKey: cycle,
        nowMs: baseNow,
      }),
    ).toBe('stale');
  });

  it('bypasses managers and fresh operators, and prompts when stale', async () => {
    // Manager passes immediately even with null confirmedAt
    const managerOk = await ensureFreshOperatorIdentity({
      profile: { designation: 'Manager', first_name: 'Boss', last_name: 'One', username: 'boss' },
      userId: 'm-1',
      nowMs: baseNow,
    });
    expect(managerOk).toBe(true);
    expect(useIdentityGuardStore.getState().openMode).toBeNull();

    // Fresh Operator passes immediately
    usePlantStore.getState().confirmOperatorIdentity('op-1', cycle, baseNow - 60_000);
    const freshOk = await ensureFreshOperatorIdentity({
      profile: { designation: 'Operator', first_name: 'Maria', last_name: 'Santos', username: 'maria' },
      userId: 'op-1',
      nowMs: baseNow,
    });
    expect(freshOk).toBe(true);
    expect(useIdentityGuardStore.getState().openMode).toBeNull();

    // Stale Operator opens confirm_save and resolves true on confirm
    usePlantStore.getState().confirmOperatorIdentity('op-1', cycle, baseNow - STALE_IDLE_MS - 1_000);
    const confirmPromise = ensureFreshOperatorIdentity({
      profile: { designation: 'Operator', first_name: 'Maria', last_name: 'Santos', username: 'maria' },
      userId: 'op-1',
      nowMs: baseNow,
    });
    expect(useIdentityGuardStore.getState().openMode).toBe('confirm_save');
    useIdentityGuardStore.getState().resolveSaveConfirmation(true);
    expect(await confirmPromise).toBe(true);
    expect(useIdentityGuardStore.getState().openMode).toBeNull();

    // Stale Technician clicking "Not me" resolves false and switches sheet to picker mode
    usePlantStore.getState().confirmOperatorIdentity('op-1', cycle, baseNow - STALE_IDLE_MS - 1_000);
    const switchPromise = ensureFreshOperatorIdentity({
      profile: { designation: 'Technician', first_name: 'Ben', last_name: 'Reyes', username: 'ben' },
      userId: 't-1',
      nowMs: baseNow,
    });
    expect(useIdentityGuardStore.getState().openMode).toBe('confirm_save');
    useIdentityGuardStore.getState().resolveSaveConfirmation(false, true);
    expect(await switchPromise).toBe(false);
    expect(useIdentityGuardStore.getState().openMode).toBe('switch');
  });
});
