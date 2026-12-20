import type { Profile } from '@/hooks/useAuth';

/**
 * Single source of truth for shared-phone operator switching eligibility,
 * naming, and mid-shift identity freshness.
 */
export const ELIGIBLE_OPERATOR_DESIGNATIONS = ['Operator', 'Technician'] as const;

/** After 5 minutes idle, show a soft non-blocking "Still logging as X?" banner. */
export const SOFT_IDLE_MS = 5 * 60_000;

/** After 15 minutes idle (or shift change / missing confirm), require 1-tap confirm on save. */
export const STALE_IDLE_MS = 15 * 60_000;

export type IdentityFreshness = 'fresh' | 'soft_idle' | 'stale';

export function isSharedPhoneEligible(
  profile: Pick<Profile, 'designation'> | null | undefined,
  activeOperatorId?: string | null,
): boolean {
  if (activeOperatorId) return true;
  const designation = profile?.designation;
  return designation === 'Operator' || designation === 'Technician';
}

export function formatOperatorName(
  profile: Pick<Profile, 'first_name' | 'last_name' | 'username'> | null | undefined,
): string {
  if (!profile) return 'Operator';
  return [profile.first_name, profile.last_name].filter(Boolean).join(' ') || profile.username || 'Operator';
}

export function formatOperatorShortName(
  profile: Pick<Profile, 'first_name' | 'last_name' | 'username'> | null | undefined,
): string {
  if (!profile) return 'Operator';
  return profile.first_name?.trim() || profile.username?.trim() || formatOperatorName(profile);
}

export function getOperatorInitials(
  profile: Pick<Profile, 'first_name' | 'last_name' | 'username'> | null | undefined,
): string {
  if (!profile) return '?';
  const pair = ((profile.first_name?.[0] ?? '') + (profile.last_name?.[0] ?? '')).toUpperCase();
  return pair || (profile.username?.[0]?.toUpperCase() ?? '?');
}

export interface EvaluateFreshnessParams {
  confirmedAt: number | null;
  confirmedCycleKey: string | null;
  lastActiveAt: number | null;
  currentCycleKey: string;
  nowMs?: number;
}

export function evaluateIdentityFreshness({
  confirmedAt,
  confirmedCycleKey,
  lastActiveAt,
  currentCycleKey,
  nowMs = Date.now(),
}: EvaluateFreshnessParams): IdentityFreshness {
  if (!confirmedAt || !confirmedCycleKey || confirmedCycleKey !== currentCycleKey) {
    return 'stale';
  }
  const referenceMs = Math.max(confirmedAt, lastActiveAt ?? confirmedAt);
  const idleMs = Math.max(0, nowMs - referenceMs);
  if (idleMs >= STALE_IDLE_MS) return 'stale';
  if (idleMs >= SOFT_IDLE_MS) return 'soft_idle';
  return 'fresh';
}
