import { ChevronDown } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { usePlantStore } from '@/store/plantStore';
import { Lamp } from '@/components/ui/Lamp';
import {
  formatOperatorName,
  formatOperatorShortName,
  isSharedPhoneEligible,
} from '@/features/identity/operatorIdentity';
import { useIdentityGuardStore } from '@/features/identity/identityGuardStore';
import { cn } from '@/lib/utils';

/**
 * Persistent header identity chip for shared-phone Operator and Technician
 * sessions. Renders nothing for Managers/Admins/Analysts so their TopBar stays
 * uncluttered. Tapping opens the unified `WhoIsLoggingSheet`.
 */
export function OperatorChip() {
  const { user, profile, activeOperator } = useAuth();
  const activeOperatorId = usePlantStore((s) => s.activeOperatorId);
  const openSwitchSheet = useIdentityGuardStore((s) => s.openSwitchSheet);

  if (!isSharedPhoneEligible(profile, activeOperatorId)) {
    return null;
  }

  const currentOp = activeOperator ?? profile;
  const fullName = formatOperatorName(currentOp);
  const shortName = formatOperatorShortName(currentOp);
  const isOverride = Boolean(activeOperatorId && activeOperatorId !== user?.id);

  return (
    <button
      type="button"
      onClick={openSwitchSheet}
      data-testid="operator-identity-chip"
      aria-label={`Recording as ${fullName}. Tap to switch operator.`}
      className={cn(
        'inline-flex min-h-9 max-w-[148px] sm:max-w-[180px] items-center gap-1.5 rounded-lg border px-2 sm:px-2.5 text-xs font-semibold transition-colors cursor-pointer shrink-0',
        isOverride
          ? 'border-warn bg-warn-soft/30 text-foreground hover:bg-warn-soft/50'
          : 'border-border bg-muted/40 text-foreground hover:bg-muted',
      )}
    >
      <Lamp tone={isOverride ? 'warn' : 'good'} size={7} />
      <span className="truncate">{shortName}</span>
      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>
  );
}
