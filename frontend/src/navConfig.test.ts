import { describe, it, expect } from 'vitest';
import { workspaceNav, buildNavConfig, isNavItemActive, isWorkMode, type Can, type NavItem } from '@/navConfig';
import { hasPermission, MODULE_LABELS, type Role } from '@/lib/permissions';
import { OPERATOR_ALLOWED_PATHS } from '@/lib/operatorAllowedPaths';

const canFor = (role: Role): Can => (moduleKey, action = 'view') => hasPermission([role], moduleKey, action);

// Group → item labels, in order. Appendix A of docs/NAV-IA-REMEDIATION-PLAN.md.
const shape = (role: Role) =>
  buildNavConfig(canFor(role)).map((g) => [g.label, g.items.map((i) => i.label)] as const);

const OPERATOR_LOGBOOK = ['Hourly RO Monitoring', 'Daily Readings', 'PM Schedule', 'My Corrections'];
const MANAGER_REVIEW_REPORTS = ['Data Corrections', 'Data Analysis & Review', 'Manager Scorecard', 'Costs & Tariffs', 'Data Exports', 'Smart Import'];
const TECH_REVIEW_REPORTS = ['Costs & Tariffs'];

const EXPECTED: Record<Role, ReadonlyArray<readonly [string, string[]]>> = {
  Operator: [
    ['Pulse', ['Dashboard', 'Alerts', 'Incidents']],
    ['Logbook', OPERATOR_LOGBOOK],
    ['Assets & Setup', ['Plants', 'Hydraulics', 'Employees']],
  ],
  Technician: [
    ['Pulse', ['Dashboard', 'Alerts', 'Incidents', 'Compliance']],
    ['Logbook', OPERATOR_LOGBOOK],
    ['Review & Reports', TECH_REVIEW_REPORTS],
    ['Assets & Setup', ['Plants', 'Hydraulics', 'Network Topology', 'Employees']],
  ],
  Manager: [
    ['Pulse', ['Dashboard', 'Alerts', 'Incidents', 'Compliance']],
    ['Logbook', OPERATOR_LOGBOOK],
    ['Review & Reports', MANAGER_REVIEW_REPORTS],
    ['Assets & Setup', ['Plants', 'Hydraulics', 'Network Topology', 'Employees', 'Admin Console']],
  ],
  'Data Analyst': [
    ['Pulse', ['Dashboard', 'Alerts', 'Incidents', 'Compliance']],
    ['Logbook', OPERATOR_LOGBOOK],
    ['Review & Reports', MANAGER_REVIEW_REPORTS],
    ['Assets & Setup', ['Plants', 'Hydraulics', 'Network Topology', 'Employees']],
  ],
  Admin: [
    ['Pulse', ['Dashboard', 'Alerts', 'Incidents', 'Compliance']],
    ['Logbook', OPERATOR_LOGBOOK],
    ['Review & Reports', MANAGER_REVIEW_REPORTS],
    ['Assets & Setup', ['Plants', 'Hydraulics', 'Network Topology', 'Employees', 'Admin Console']],
  ],
};

const ROLES = Object.keys(EXPECTED) as Role[];

describe('buildNavConfig — exact output per role', () => {
  for (const role of ROLES) {
    it(`${role}`, () => {
      expect(shape(role)).toEqual(EXPECTED[role]);
    });
  }

  it('item counts match the plan (10 / 13 / 19 / 18 / 19)', () => {
    const count = (r: Role) => buildNavConfig(canFor(r)).reduce((n, g) => n + g.items.length, 0);
    expect(ROLES.map(count)).toEqual([10, 13, 19, 18, 19]);
  });

  it('never has a group called Other, and Profile is not a nav item', () => {
    for (const role of ROLES) {
      const groups = buildNavConfig(canFor(role));
      expect(groups.map((g) => g.label)).not.toContain('Other');
      expect(groups.flatMap((g) => g.items.map((i) => i.route))).not.toContain('/profile');
    }
  });

  it('a user who can view nothing gets no groups', () => {
    expect(buildNavConfig(() => false)).toEqual([]);
  });

  it('only ever asks about the view action', () => {
    const actions = new Set<string | undefined>();
    buildNavConfig((_m, a) => { actions.add(a); return true; });
    expect([...actions]).toEqual(['view']);
  });
});

describe('Admin Console visibility (D1: any admin_* view)', () => {
  const adminGroup = (can: Can) =>
    buildNavConfig(can).find((g) => g.label === 'Assets & Setup')?.items.map((i) => i.label) ?? [];

  it('is shown for a user who can view only Admin → Audit', () => {
    expect(adminGroup((m) => m === 'admin_audit')).toEqual(['Admin Console']);
  });
  it('is shown for a user who can view only Admin → Plants', () => {
    expect(adminGroup((m) => m === 'admin_plants')).toEqual(['Admin Console']);
  });
  it('is hidden when no admin tab is viewable', () => {
    expect(adminGroup((m) => m === 'employees')).toEqual(['Employees']);
  });
  it('follows the rule exactly: admin_migrations alone does not show the link', () => {
    expect(adminGroup((m) => m === 'admin_migrations')).toEqual([]);
  });
});

describe('nav data integrity', () => {
  const all = buildNavConfig(() => true).flatMap((g) => g.items);

  it('has unique ids, routes, and icons (no two items share a glyph)', () => {
    expect(new Set(all.map((i) => i.id)).size).toBe(all.length);
    expect(new Set(all.map((i) => i.route)).size).toBe(all.length);
    expect(new Set(all.map((i) => i.icon)).size).toBe(all.length);
  });

  it('labels come from MODULE_LABELS (except the multi-module Admin Console)', () => {
    for (const item of all.filter((i) => i.id !== 'admin')) {
      expect(item.label, item.id).toBe(MODULE_LABELS[item.modules[0]]);
    }
  });

  it('every item is gated by at least one module', () => {
    for (const item of all) expect(item.modules.length, item.id).toBeGreaterThan(0);
  });
});

describe('mobile bottom-bar slots (D4)', () => {
  const slots = (role: Role) =>
    buildNavConfig(canFor(role))
      .flatMap((g) => g.items)
      .filter((i) => i.priority != null)
      .sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0))
      .map((i) => i.mobileLabel ?? i.label);

  it('is Hourly · Daily · Dashboard · Alerts for every role, Plants left to More', () => {
    for (const role of ROLES) {
      expect(slots(role), role).toEqual(['Hourly', 'Daily', 'Dashboard', 'Alerts']);
    }
  });

  it('Alerts carries the alerts badge', () => {
    const alerts = buildNavConfig(() => true).flatMap((g) => g.items).find((i) => i.id === 'alerts');
    expect(alerts?.badge).toBe('alerts');
  });
});

describe('Operator reachability', () => {
  // Same test the route guard applies (ProtectedRoute): '/' is exact, the rest are prefixes.
  const guardAllows = (path: string) =>
    OPERATOR_ALLOWED_PATHS.some((p) => (p === '/' ? path === '/' : path.startsWith(p)));

  it('every route an Operator sees in the nav is in OPERATOR_ALLOWED_PATHS', () => {
    const routes = buildNavConfig(canFor('Operator')).flatMap((g) => g.items.map((i) => i.route));
    expect(routes.length).toBeGreaterThan(0);
    const blocked = routes.filter((r) => !guardAllows(r));
    expect(blocked, `Operator sees these in the nav but ProtectedRoute redirects them: ${blocked.join(', ')}`).toEqual([]);
  });
});

describe('isNavItemActive', () => {
  const item = (over: Partial<NavItem>): NavItem => ({
    id: 'x', label: 'X', route: '/plants', icon: () => null, modules: ['plants'], ...over,
  });

  it('exact-only items (Dashboard) do not match sub-paths', () => {
    const home = item({ route: '/', end: true });
    expect(isNavItemActive(home, '/')).toBe(true);
    expect(isNavItemActive(home, '/plants')).toBe(false);
  });
  it('matches the route and anything beneath it', () => {
    expect(isNavItemActive(item({}), '/plants')).toBe(true);
    expect(isNavItemActive(item({}), '/plants/abc123')).toBe(true);
    expect(isNavItemActive(item({}), '/plants/abc123/wells/w1')).toBe(true);
  });
  it('does not match a path that merely shares a prefix', () => {
    expect(isNavItemActive(item({}), '/plantsfoo')).toBe(false);
    expect(isNavItemActive(item({ route: '/operations' }), '/operations-archive')).toBe(false);
  });
  it('ignores ?tab= entirely (matches on pathname)', () => {
    // Regression: the old mobile nav compared ?tab= against a hand-kept list
    // and showed Readings as inactive on bare /operations.
    expect(isNavItemActive(item({ route: '/operations' }), '/operations')).toBe(true);
  });
  it('matches query-param routes like /?view=pulse against exact pathname /', () => {
    const pulse = item({ route: '/?view=pulse', end: true });
    expect(isNavItemActive(pulse, '/')).toBe(true);
    expect(isNavItemActive(pulse, '/shift')).toBe(false);
  });
});

describe('Work mode navConfig (WS2)', () => {
  const workShape = (role: Role) =>
    buildNavConfig(canFor(role), 'work').map((g) => [g.label, g.items.map((i) => i.label)] as const);

  it('derives workMode from permissions, not role names', () => {
    expect(isWorkMode(canFor('Operator'))).toBe(true);
    expect(isWorkMode(canFor('Technician'))).toBe(true);
    expect(isWorkMode(canFor('Manager'))).toBe(false);
    expect(isWorkMode(canFor('Data Analyst'))).toBe(false);
    expect(isWorkMode(canFor('Admin'))).toBe(false);
    // Custom role granting a review module drops back to Review mode automatically.
    const customOperator: Can = (m, a) => (m === 'data_corrections' ? true : canFor('Operator')(m, a));
    expect(isWorkMode(customOperator)).toBe(false);
  });

  it('puts My Shift first under Shift and moves reference pages to Reference', () => {
    expect(workShape('Operator')).toEqual([
      ['Shift', ['My Shift', 'Activities', 'History']],
      ['Follow-up', ['Alerts', 'Incidents', 'My Corrections', 'PM Schedule']],
      ['Reference', ['Dashboard', 'Plants', 'Hydraulics', 'Employees']],
    ]);

    const techRef = buildNavConfig(canFor('Technician'), 'work').find((g) => g.label === 'Reference')?.items.map((i) => i.label) ?? [];
    expect(techRef).toEqual(['Dashboard', 'Plants', 'Hydraulics', 'Employees', 'Compliance', 'Network Topology', 'Costs & Tariffs']);
  });

  it('every Operator Work-mode route is allowed by OPERATOR_ALLOWED_PATHS', () => {
    const routes = buildNavConfig(canFor('Operator'), 'work')
      .flatMap((g) => g.items.map((i) => i.route.split(/[?#]/)[0] || '/'));
    const blocked = routes.filter(
      (r) => !OPERATOR_ALLOWED_PATHS.some((p) => (p === '/' ? r === '/' : r.startsWith(p))),
    );
    expect(blocked).toEqual([]);
  });
});

describe('active workspace',()=>{
  it('keeps restricted links out of the navigation and the mobile bar',()=>{
    const groups=workspaceNav(module=>module==='operations');
    const links=groups.flatMap(group=>group.items);
    expect(links.map(item=>item.route)).toEqual(['/shift','/activities','/history']);
    expect(links.map(item=>item.mobileLabel)).toEqual(['Shift','Log','History']);
  });
  it('uses the same four manager destinations as the desktop groups',()=>{
    const links=workspaceNav(()=>true).flatMap(group=>group.items);
    expect(links.filter(item=>item.priority).sort((a,b)=>a.priority!-b.priority!).map(item=>item.mobileLabel)).toEqual(['Overview','Review','History','Alerts']);
    expect(links.find(item=>item.route==='/exports')?.label).toBe('Reports');
    expect(new Set(links.map(item=>item.route)).size).toBe(links.length);
  });
});
