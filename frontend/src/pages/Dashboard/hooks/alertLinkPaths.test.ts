import { describe, it, expect } from 'vitest';
import { OPERATOR_ALLOWED_PATHS } from '@/lib/operatorAllowedPaths';

/**
 * P2-3: every alert linkPath an operator can receive must survive
 * ProtectedRoute. '/' is exact, the rest are prefixes — same rule the guard
 * applies. Query strings are allowed (matching is on pathname), so
 * /ro-trains?tab=chemical-dosing passes while /chemicals does not.
 */
const OPERATOR_ALERT_LINK_PATHS = [
  '/ro-trains?tab=chemical-dosing',
  '/ro-trains?tab=chemical-dosing&plant=p-1',
  '/ro-trains?tab=overview&plant=p-1&train=t-1&log=1&logTab=ro&highlight=r-1',
  '/ro-trains?tab=overview&plant=p-1&train=t-1&log=1&logTab=pretreat&highlight=pre-1',
  '/ro-trains?tab=pretreat-ro&plant=p-1&train=t-1',
  '/operations?tab=well&plant=p-1&highlight=w-1',
  '/operations?tab=locator&plant=p-1&highlight=l-1',
  '/operations?tab=blending',
  '/operations?tab=blending&plant=p-1',
  '/operations?tab=power',
  '/operations?tab=power&plant=p-1',
  '/operations',
  '/?plant=p-1#overview',
];

function guardAllows(linkPath: string): boolean {
  const pathname = linkPath.split(/[?#]/)[0] || '/';
  return OPERATOR_ALLOWED_PATHS.some((p) => (p === '/' ? pathname === '/' : pathname.startsWith(p)));
}

describe('operator alert linkPaths are reachable (P2-3)', () => {
  it.each(OPERATOR_ALERT_LINK_PATHS)('%s passes ProtectedRoute', (path) => {
    expect(guardAllows(path)).toBe(true);
  });

  it('the old /chemicals link did not (regression guard)', () => {
    expect(guardAllows('/chemicals')).toBe(false);
  });
});
