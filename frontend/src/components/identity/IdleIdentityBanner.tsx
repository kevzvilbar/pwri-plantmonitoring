import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { usePlantStore } from '@/store/plantStore';
import { Button } from '@/components/ui/button';
import { Lamp } from '@/components/ui/Lamp';
import { getShiftCycleKey, saveShiftConfirmation } from '@/lib/shifts';
import {
  evaluateIdentityFreshness,
  formatOperatorName,
  isSharedPhoneEligible,
  type IdentityFreshness,
} from '@/features/identity/operatorIdentity';
import { useIdentityGuardStore } from '@/features/identity/identityGuardStore';

/**
 * Soft, non-blocking idle identity reminder for shared-phone sessions.
 * - Never signs out and never clears drafts or the offline queue.
 * - Only bumps `lastActiveAt` on pointer/key events while freshness is 'fresh',
 *   so scrolling after going idle cannot silently dismiss the prompt.
 */
export function IdleIdentityBanner() {
  const { user, profile, activeOperator } = useAuth();
  const activeOperatorId = usePlantStore((s) => s.activeOperatorId);
  const confirmedAt = usePlantStore((s) => s.operatorConfirmedAt);
  const confirmedCycleKey = usePlantStore((s) => s.operatorConfirmedCycleKey);
  const lastActiveAt = usePlantStore((s) => s.operatorLastActiveAt);
  const confirmOperatorIdentity = usePlantStore((s) => s.confirmOperatorIdentity);
  const touchOperatorActivity = usePlantStore((s) => s.touchOperatorActivity);
  const openSwitchSheet = useIdentityGuardStore((s) => s.openSwitchSheet);

  const eligible = isSharedPhoneEligible(profile, activeOperatorId);
  const [freshness, setFreshness] = useState<IdentityFreshness>('fresh');
  const lastTouchRef = useRef<number>(0);

  useEffect(() => {
    if (!eligible) {
      setFreshness('fresh');
      return;
    }

    const compute = () => {
      const next = evaluateIdentityFreshness({
        confirmedAt,
        confirmedCycleKey,
        lastActiveAt,
        currentCycleKey: getShiftCycleKey(),
      });
      setFreshness(next);
    };

    compute();
    const timer = window.setInterval(compute, 30_000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') compute();
    };
    const onActivity = () => {
      const now = Date.now();
      if (now - lastTouchRef.current < 30_000) return;
      const state = usePlantStore.getState();
      const currentFreshness = evaluateIdentityFreshness({
        confirmedAt: state.operatorConfirmedAt,
        confirmedCycleKey: state.operatorConfirmedCycleKey,
        lastActiveAt: state.operatorLastActiveAt,
        currentCycleKey: getShiftCycleKey(new Date(now)),
        nowMs: now,
      });
      if (currentFreshness === 'fresh') {
        lastTouchRef.current = now;
        touchOperatorActivity(now);
      } else {
        setFreshness(currentFreshness);
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pointerdown', onActivity, { passive: true });
    window.addEventListener('keydown', onActivity, { passive: true });

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pointerdown', onActivity);
      window.removeEventListener('keydown', onActivity);
    };
  }, [eligible, confirmedAt, confirmedCycleKey, lastActiveAt, touchOperatorActivity]);

  if (!eligible || freshness === 'fresh') {
    return null;
  }

  const currentOp = activeOperator ?? profile;
  const displayName = formatOperatorName(currentOp);

  const handleConfirmStillMe = () => {
    const now = new Date();
    const cycleKey = getShiftCycleKey(now);
    confirmOperatorIdentity(activeOperatorId, cycleKey, now.getTime());
    if (user?.id) {
      saveShiftConfirmation(user.id, {
        cycleKey,
        operatorId: activeOperatorId ?? user.id,
        confirmedAt: now.toISOString(),
        confirmedBy: user.email ?? user.id,
      });
    }
    setFreshness('fresh');
  };

  return (
    <div
      role="status"
      data-testid="idle-identity-banner"
      className="flex flex-wrap items-center justify-between gap-2 border-b border-warn/50 bg-warn-soft/25 px-3 sm:px-6 xl:px-9 py-2 text-xs"
    >
      <div className="flex items-center gap-2 min-w-0">
        <Lamp tone="warn" size={7} />
        <span className="text-foreground">
          Still logging as <strong>{displayName}</strong>?
          {freshness === 'stale' && (
            <span className="ml-1 text-warn-text font-medium">
              (Confirmation required before saving)
            </span>
          )}
        </span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <Button
          type="button"
          size="sm"
          onClick={handleConfirmStillMe}
          className="min-h-9 px-3 text-xs font-semibold"
        >
          Yes, it&apos;s me
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={openSwitchSheet}
          className="min-h-9 px-3 text-xs bg-background"
        >
          Switch
        </Button>
      </div>
    </div>
  );
}
