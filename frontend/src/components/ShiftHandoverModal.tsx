import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { usePlantStore } from '@/store/plantStore';
import {
  getShiftCycleKey,
  getStoredShiftConfirmation,
  isShiftConfirmationExpired,
} from '@/lib/shifts';
import { isSharedPhoneEligible } from '@/features/identity/operatorIdentity';
import { useIdentityGuardStore } from '@/features/identity/identityGuardStore';
import { WhoIsLoggingSheet } from '@/components/identity/WhoIsLoggingSheet';

/**
 * Global shared-phone identity controller mounted once in `AppShell`.
 * - Enforces shift-boundary / 8-hour handover verification via `WhoIsLoggingSheet` (`handover` mode).
 * - Hosts the unified `WhoIsLoggingSheet` for 1-tap `switch` and save-time `confirm_save` prompts.
 * - Never signs out and never clears drafts or the offline queue.
 */
export function ShiftHandoverModal() {
  const { user, profile } = useAuth();
  const activeOperatorId = usePlantStore((s) => s.activeOperatorId);
  const confirmOperatorIdentity = usePlantStore((s) => s.confirmOperatorIdentity);

  const guardOpenMode = useIdentityGuardStore((s) => s.openMode);
  const closeGuardSheet = useIdentityGuardStore((s) => s.closeSheet);
  const resolveSaveConfirmation = useIdentityGuardStore((s) => s.resolveSaveConfirmation);

  const [handoverOpen, setHandoverOpen] = useState(false);

  const currentOperatorId = activeOperatorId ?? user?.id ?? '';

  const checkShift = useCallback(() => {
    if (!user || !profile) {
      setHandoverOpen(false);
      return;
    }

    if (!isSharedPhoneEligible(profile, activeOperatorId)) {
      setHandoverOpen(false);
      return;
    }

    const now = new Date();
    const cycleKey = getShiftCycleKey(now);
    const stored = getStoredShiftConfirmation(user.id, currentOperatorId);

    if (isShiftConfirmationExpired(stored, cycleKey, currentOperatorId, now)) {
      setHandoverOpen(true);
    } else {
      // Seed in-memory freshness if user already confirmed this shift cycle earlier
      const plantState = usePlantStore.getState();
      if (
        stored?.confirmedAt &&
        (!plantState.operatorConfirmedAt || plantState.operatorConfirmedCycleKey !== cycleKey)
      ) {
        const parsedMs = Date.parse(stored.confirmedAt);
        if (!Number.isNaN(parsedMs)) {
          confirmOperatorIdentity(activeOperatorId, cycleKey, parsedMs);
        }
      }
      setHandoverOpen(false);
    }
  }, [user, profile, activeOperatorId, currentOperatorId, confirmOperatorIdentity]);

  useEffect(() => {
    checkShift();
    const interval = window.setInterval(checkShift, 30_000);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkShift();
      }
    };

    window.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', checkShift);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', checkShift);
    };
  }, [checkShift]);

  if (guardOpenMode === 'switch' || guardOpenMode === 'confirm_save') {
    return (
      <WhoIsLoggingSheet
        open
        mode={guardOpenMode}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) closeGuardSheet();
        }}
        onModeChange={(nextMode) => {
          if (nextMode === 'switch' && guardOpenMode === 'confirm_save') {
            resolveSaveConfirmation(false, true);
          }
        }}
        onConfirmSave={() => resolveSaveConfirmation(true)}
        onCancelSave={() => resolveSaveConfirmation(false, false)}
      />
    );
  }

  return (
    <WhoIsLoggingSheet
      open={handoverOpen}
      mode="handover"
      onOpenChange={setHandoverOpen}
    />
  );
}
