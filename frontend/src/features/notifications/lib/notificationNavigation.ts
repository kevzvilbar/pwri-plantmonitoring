/**
 * Direct-to-problem deep-link builders & safe resolvers for in-app alerts,
 * database notifications, Web Push clicks, and email alerts.
 *
 * Pure `.ts` helper (no JSX) so it stays unit-testable and keeps
 * `react-refresh/only-export-components` at zero warnings.
 */

export type ROProblemMode = 'log' | 'hourly' | 'overview' | 'dosing';
export type OperationProblemTab = 'locator' | 'well' | 'product' | 'blending' | 'power';

export interface ROProblemLinkOptions {
  plantId?: string | null;
  trainId?: string | null;
  mode: ROProblemMode;
  logTab?: 'ro' | 'pretreat';
  highlightId?: string | null;
}

export interface OperationProblemLinkOptions {
  tab: OperationProblemTab;
  plantId?: string | null;
  highlightId?: string | null;
}

export interface ResolveProblemLinkInput {
  linkPath?: string | null;
  plantId?: string | null;
  alertType?: string | null;
  source?: string | null;
}

const PLANT_SCOPED_PREFIXES = ['/ro-trains', '/operations', '/data-corrections'] as const;

export function buildROProblemLink({
  plantId,
  trainId,
  mode,
  logTab = 'ro',
  highlightId,
}: ROProblemLinkOptions): string {
  const params = new URLSearchParams();

  if (mode === 'log') {
    params.set('tab', 'overview');
    if (plantId) params.set('plant', plantId);
    if (trainId) params.set('train', trainId);
    params.set('log', '1');
    params.set('logTab', logTab);
    if (highlightId) params.set('highlight', highlightId);
  } else if (mode === 'hourly') {
    params.set('tab', 'pretreat-ro');
    if (plantId) params.set('plant', plantId);
    if (trainId) params.set('train', trainId);
  } else if (mode === 'dosing') {
    params.set('tab', 'chemical-dosing');
    if (plantId) params.set('plant', plantId);
  } else {
    params.set('tab', 'overview');
    if (plantId) params.set('plant', plantId);
    if (trainId) params.set('train', trainId);
  }

  return `/ro-trains?${params.toString()}`;
}

export function buildOperationProblemLink({
  tab,
  plantId,
  highlightId,
}: OperationProblemLinkOptions): string {
  const params = new URLSearchParams();
  params.set('tab', tab);
  if (plantId) params.set('plant', plantId);
  if (highlightId) params.set('highlight', highlightId);
  return `/operations?${params.toString()}`;
}

function isSafeRelativePath(path: string): boolean {
  return path.startsWith('/') && !path.startsWith('//') && !/^\/[a-z]+:/i.test(path);
}

export function extractPlantIdFromPath(path?: string | null): string | null {
  if (!path || !isSafeRelativePath(path)) return null;
  const queryStart = path.indexOf('?');
  if (queryStart === -1) return null;
  const hashStart = path.indexOf('#', queryStart);
  const queryStr = hashStart === -1 ? path.slice(queryStart + 1) : path.slice(queryStart + 1, hashStart);
  const params = new URLSearchParams(queryStr);
  const value = params.get('plant')?.trim();
  return value ? value : null;
}

function appendPlantParamIfMissing(path: string, plantId?: string | null): string {
  if (!plantId) return path;
  const [withoutHash, hash = ''] = path.split('#');
  const [pathname, query = ''] = withoutHash.split('?');
  const isPlantScoped =
    pathname === '/' ||
    PLANT_SCOPED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));

  if (!isPlantScoped) return path;

  const params = new URLSearchParams(query);
  if (!params.get('plant')) {
    params.set('plant', plantId);
  }
  const nextQuery = params.toString();
  return `${pathname}${nextQuery ? `?${nextQuery}` : ''}${hash ? `#${hash}` : ''}`;
}

function fallbackByTypeOrSource(
  alertType?: string | null,
  source?: string | null,
  plantId?: string | null,
): string | null {
  const t = (alertType ?? '').toLowerCase();
  const s = (source ?? '').toLowerCase();

  if (t.includes('derived_meter')) {
    return buildOperationProblemLink({ tab: 'locator', plantId });
  }
  if (t.includes('correction')) {
    return appendPlantParamIfMissing('/data-corrections', plantId);
  }
  if (t.includes('offline') || s.includes('ro train') || s.includes('downtime') || s.includes('recovery')) {
    return buildROProblemLink({ plantId, mode: 'overview' });
  }
  if (s.includes('pre-treatment') || s.includes('booster')) {
    return buildROProblemLink({ plantId, mode: 'overview' });
  }
  if (s.includes('chemical')) {
    return buildROProblemLink({ plantId, mode: 'dosing' });
  }
  if (s.includes('well')) {
    return buildOperationProblemLink({ tab: 'well', plantId });
  }
  if (s.includes('locator')) {
    return buildOperationProblemLink({ tab: 'locator', plantId });
  }
  if (s.includes('blending')) {
    return buildOperationProblemLink({ tab: 'blending', plantId });
  }
  if (s.includes('power')) {
    return buildOperationProblemLink({ tab: 'power', plantId });
  }
  if (s.includes('nrw')) {
    return appendPlantParamIfMissing('/#overview', plantId);
  }

  return null;
}

/**
 * Resolves a notification or alert into a safe, plant-scoped relative route
 * pointing directly at the underlying problem whenever possible.
 */
export function resolveProblemLink({
  linkPath,
  plantId,
  alertType,
  source,
}: ResolveProblemLinkInput): string | null {
  const trimmed = linkPath?.trim() ?? '';

  if (trimmed) {
    if (!isSafeRelativePath(trimmed)) {
      return fallbackByTypeOrSource(alertType, source, plantId);
    }
    const basePathname = trimmed.split(/[?#]/)[0] || '/';
    if (basePathname === '/alerts') {
      return fallbackByTypeOrSource(alertType, source, plantId) ?? appendPlantParamIfMissing(trimmed, plantId);
    }
    return appendPlantParamIfMissing(trimmed, plantId);
  }

  return fallbackByTypeOrSource(alertType, source, plantId);
}
