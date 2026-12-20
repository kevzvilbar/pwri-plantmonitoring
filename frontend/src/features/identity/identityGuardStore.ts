import { create } from 'zustand';
import type { Profile } from '@/hooks/useAuth';
import { usePlantStore } from '@/store/plantStore';
import { getShiftCycleKey, saveShiftConfirmation } from '@/lib/shifts';
import {
  evaluateIdentityFreshness,
  formatOperatorName,
  isSharedPhoneEligible,
} from './operatorIdentity';

export type IdentitySheetMode = 'switch' | 'confirm_save' | null;

interface PendingSavePrompt {
  operatorName: string;
  userId?: string | null;
  resolve: (confirmed: boolean) => void;
}

interface IdentityGuardState {
  openMode: IdentitySheetMode;
  pendingPrompt: PendingSavePrompt | null;
  openSwitchSheet: () => void;
  closeSheet: () => void;
  requestSaveConfirmation: (operatorName: string, userId?: string | null) => Promise<boolean>;
  resolveSaveConfirmation: (confirmed: boolean, switchAfter?: boolean) => void;
}

export const useIdentityGuardStore = create<IdentityGuardState>()((set, get) => ({
  openMode: null,
  pendingPrompt: null,
  openSwitchSheet: () => set({ openMode: 'switch' }),
  closeSheet: () => {
    const pending = get().pendingPrompt;
    if (pending) {
      pending.resolve(false);
    }
    set({ openMode: null, pendingPrompt: null });
  },
  requestSaveConfirmation: (operatorName, userId) =>
    new Promise<boolean>((resolve) => {
      const existing = get().pendingPrompt;
      if (existing) {
        existing.resolve(false);
      }
      set({
        openMode: 'confirm_save',
        pendingPrompt: { operatorName, userId, resolve },
      });
    }),
  resolveSaveConfirmation: (confirmed, switchAfter = false) => {
    const pending = get().pendingPrompt;
    const plantState = usePlantStore.getState();
    const cycleKey = getShiftCycleKey();

    if (confirmed) {
      const nowMs = Date.now();
      plantState.confirmOperatorIdentity(plantState.activeOperatorId, cycleKey, nowMs);
      if (pending?.userId) {
        saveShiftConfirmation(pending.userId, {
          cycleKey,
          operatorId: plantState.activeOperatorId ?? pending.userId,
          confirmedAt: new Date(nowMs).toISOString(),
          confirmedBy: pending.userId,
        });
      }
    }

    set({
      openMode: switchAfter ? 'switch' : null,
      pendingPrompt: null,
    });
    pending?.resolve(confirmed);
  },
}));

export interface EnsureFreshIdentityParams {
  profile?: Pick<Profile, 'designation' | 'first_name' | 'last_name' | 'username'> | null;
  activeOperator?: Pick<Profile, 'id' | 'designation' | 'first_name' | 'last_name' | 'username'> | null;
  userId?: string | null;
  nowMs?: number;
}

/**
 * Guards reading saves on shared phones.
 * - Managers/Admins/Analysts (not eligible) always pass synchronously.
 * - Fresh or soft-idle Operator/Technician sessions touch activity and pass.
 * - Stale sessions (shift changed, >15m idle, or never confirmed) open the
 *   1-tap "Saving as <Name>. Correct?" sheet without signing out or losing
 *   drafts/offline queue.
 */
export async function ensureFreshOperatorIdentity({
  profile,
  activeOperator,
  userId,
  nowMs = Date.now(),
}: EnsureFreshIdentityParams): Promise<boolean> {
  const plantState = usePlantStore.getState();
  if (!isSharedPhoneEligible(profile ?? activeOperator, plantState.activeOperatorId)) {
    return true;
  }

  const cycleKey = getShiftCycleKey(new Date(nowMs));
  const freshness = evaluateIdentityFreshness({
    confirmedAt: plantState.operatorConfirmedAt,
    confirmedCycleKey: plantState.operatorConfirmedCycleKey,
    lastActiveAt: plantState.operatorLastActiveAt,
    currentCycleKey: cycleKey,
    nowMs,
  });

  if (freshness === 'fresh' || freshness === 'soft_idle') {
    plantState.touchOperatorActivity(nowMs);
    return true;
  }

  const displayName = formatOperatorName(activeOperator ?? profile);
  return useIdentityGuardStore.getState().requestSaveConfirmation(displayName, userId);
}
