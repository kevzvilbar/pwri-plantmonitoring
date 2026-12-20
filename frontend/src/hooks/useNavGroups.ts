import { useMemo } from 'react';
import { useCan } from '@/hooks/usePermission';
import { buildNavConfig, isWorkMode, type NavGroup, type NavMode } from '@/navConfig';

/** True when the signed-in user is in Work mode (Operator/Technician without review/admin access). */
export function useWorkMode(): boolean {
  const can = useCan();
  return useMemo(() => isWorkMode(can), [can]);
}

/**
 * The navigation the signed-in user should see, custom-role overrides applied.
 * Defaults to `'review'` so legacy callers stay unchanged; pass `'auto'` in
 * the active shell (`AppSidebar`, `MobileBottomNav`) to switch automatically
 * to Work mode for Operators and Technicians.
 */
export function useNavGroups(mode: NavMode | 'auto' = 'review'): NavGroup[] {
  const can = useCan();
  return useMemo(() => {
    const resolved: NavMode = mode === 'auto' ? (isWorkMode(can) ? 'work' : 'review') : mode;
    return buildNavConfig(can, resolved);
  }, [can, mode]);
}
