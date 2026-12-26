/**
 * Navigation structure: the single source for what AppSidebar and BottomNav
 * render. Plain data plus one pure builder.
 *
 * This file knows nothing about roles. Callers pass a `Can` predicate (see
 * `useCan()` in hooks/usePermission.ts), so custom-role overrides from
 * Admin → Roles hide nav items the same way they gate pages.
 *
 * Route guarding is separate: ProtectedRoute.OPERATOR_ALLOWED_PATHS.
 * navConfig.test.ts fails if an item an Operator can see is missing there.
 */

import type { ComponentType } from 'react';
import {
  LayoutDashboard, Bell, ShieldCheck, Droplet, Wrench, AlertTriangle,
  Building2, GitBranch, FlaskConical, ClipboardCheck, Award,
  Download, Upload, Users, ShieldAlert, SquarePen, Waves, CalendarCheck, ListChecks, History,
} from 'lucide-react';
import { ROTrainIcon, PesoSignIcon } from '@/components/icons/water-icons';
import { MODULE_LABELS, type Action, type ModuleKey } from '@/lib/permissions';

/** Same shape as `hasPermission(roles, moduleKey, action)` with roles bound. */
export type Can = (moduleKey: ModuleKey, action?: Action) => boolean;

export interface NavItem {
  /** Stable key: React key and test assertions. */
  readonly id: string;
  readonly label: string;
  /** Shorter label for the mobile bottom bar, when `label` is too wide. */
  readonly mobileLabel?: string;
  readonly route: string;
  readonly icon: ComponentType<{ className?: string }>;
  /** Item is visible when the user can view ANY of these modules. */
  readonly modules: readonly ModuleKey[];
  /** Highlight only on an exact path match (used for '/'). Otherwise the
   *  route and anything beneath it (e.g. /plants/:id) counts as active. */
  readonly end?: boolean;
  /** Slot in the mobile bottom bar, left to right. Items without a priority
   *  are listed in the "More" sheet. */
  readonly priority?: number;
  /** Live indicator rendered next to the item (see NavItemBadge). `approvals`
   *  is the count of accounts waiting for an Admin; only Admins see it.
   *  `review` is the pending corrections inbox count for managers. */
  readonly badge?: 'alerts' | 'approvals' | 'review';
}

export interface NavGroup {
  readonly label: string;
  readonly items: readonly NavItem[];
}

// "Admin Console" is one page over several modules (admin_users, admin_plants,
// admin_audit, ...), so it has no single MODULE_LABELS entry.
const ADMIN_CONSOLE_LABEL = 'Admin Console';

// Phase 1 UI/UX consolidation: 6 database-shaped groups reorganized into
// 4 workflow-driven pillars (Pulse, Logbook, Review & Reports, Assets & Setup).
// Every item keeps its module gate, route, unique icon, MODULE_LABELS label,
// and badge so RBAC, deep-links, and Operator reachability remain unchanged.
const NAV_GROUPS: readonly NavGroup[] = [
  {
    label: 'Pulse',
    items: [
      { id: 'dashboard', modules: ['dashboard'], label: MODULE_LABELS.dashboard, route: '/', icon: LayoutDashboard, end: true, priority: 3 },
      { id: 'alerts', modules: ['alerts'], label: MODULE_LABELS.alerts, route: '/alerts', icon: Bell, priority: 4, badge: 'alerts' },
      { id: 'incidents', modules: ['incidents'], label: MODULE_LABELS.incidents, route: '/incidents', icon: AlertTriangle },
      { id: 'compliance', modules: ['compliance'], label: MODULE_LABELS.compliance, route: '/compliance', icon: ShieldCheck },
    ],
  },
  {
    label: 'Logbook',
    items: [
      { id: 'ro-trains', modules: ['ro_trains'], label: MODULE_LABELS.ro_trains, mobileLabel: 'Hourly', route: '/ro-trains', icon: ROTrainIcon, priority: 1 },
      { id: 'operations', modules: ['operations'], label: MODULE_LABELS.operations, mobileLabel: 'Daily', route: '/operations', icon: Droplet, priority: 2 },
      { id: 'pm-schedule', modules: ['pm_schedule'], label: MODULE_LABELS.pm_schedule, route: '/maintenance', icon: Wrench },
      { id: 'my-corrections', modules: ['my_corrections'], label: MODULE_LABELS.my_corrections, route: '/my-corrections', icon: SquarePen },
    ],
  },
  {
    label: 'Review & Reports',
    items: [
      { id: 'data-corrections', modules: ['data_corrections'], label: MODULE_LABELS.data_corrections, route: '/data-corrections', icon: ClipboardCheck },
      { id: 'data-analysis', modules: ['data_analysis_review'], label: MODULE_LABELS.data_analysis_review, route: '/data-analysis', icon: FlaskConical },
      { id: 'manager-scorecard', modules: ['manager_scorecard'], label: MODULE_LABELS.manager_scorecard, route: '/manager-scorecard', icon: Award },
      { id: 'costs', modules: ['costs'], label: MODULE_LABELS.costs, route: '/costs', icon: PesoSignIcon },
      { id: 'exports', modules: ['data_exports'], label: MODULE_LABELS.data_exports, route: '/exports', icon: Download },
      { id: 'import', modules: ['smart_import'], label: MODULE_LABELS.smart_import, route: '/import', icon: Upload },
    ],
  },
  {
    label: 'Assets & Setup',
    items: [
      { id: 'plants', modules: ['plants'], label: MODULE_LABELS.plants, route: '/plants', icon: Building2 },
      { id: 'hydraulics', modules: ['hydraulics'], label: MODULE_LABELS.hydraulics, route: '/hydraulics', icon: Waves },
      { id: 'topology', modules: ['network_topology'], label: MODULE_LABELS.network_topology, route: '/topology', icon: GitBranch },
      { id: 'employees', modules: ['employees'], label: MODULE_LABELS.employees, route: '/employees', icon: Users },
      // Anyone who can view any admin tab gets the link; AdminPage gates each
      // tab itself (Managers land on Plants, not Users).
      { id: 'admin', modules: ['admin_users', 'admin_plants', 'admin_audit'], label: ADMIN_CONSOLE_LABEL, route: '/admin', icon: ShieldAlert, badge: 'approvals' },
    ],
  },
];

export type NavMode = 'review' | 'work';

/**
 * Modules whose view access indicates a Review-mode role (Manager, Data
 * Analyst, Admin, or custom role granted oversight/reporting). Users without
 * any of these who can open RO/Operations land in Work mode.
 */
export const REVIEW_GATE_MODULES: readonly ModuleKey[] = [
  'data_corrections',
  'manager_scorecard',
  'data_exports',
  'smart_import',
  'admin_users',
  'admin_plants',
  'admin_audit',
];

export function isWorkMode(can: Can): boolean {
  const hasReviewModule = REVIEW_GATE_MODULES.some((m) => can(m, 'view'));
  if (hasReviewModule) return false;
  return can('ro_trains', 'view') || can('operations', 'view');
}

const WORK_NAV_GROUPS: readonly NavGroup[] = [
  {
    label: 'Shift',
    items: [
      { id: 'my-shift', modules: ['ro_trains', 'operations'], label: 'My Shift', mobileLabel: 'Shift', route: '/shift', icon: CalendarCheck, priority: 1 },
      { id: 'activities', modules: ['ro_trains', 'operations'], label: 'Activities', route: '/activities', icon: ListChecks, priority: 2 },
      { id: 'history', modules: ['ro_trains', 'operations'], label: 'History', route: '/history', icon: History, priority: 3 },
    ],
  },
  {
    label: 'Follow-up',
    items: [
      { id: 'alerts', modules: ['alerts'], label: MODULE_LABELS.alerts, route: '/alerts', icon: Bell, priority: 4, badge: 'alerts' },
      { id: 'incidents', modules: ['incidents'], label: MODULE_LABELS.incidents, route: '/incidents', icon: AlertTriangle },
      { id: 'my-corrections', modules: ['my_corrections'], label: MODULE_LABELS.my_corrections, route: '/my-corrections', icon: SquarePen },
      { id: 'pm-schedule', modules: ['pm_schedule'], label: MODULE_LABELS.pm_schedule, route: '/maintenance', icon: Wrench },
    ],
  },
  {
    label: 'Reference',
    items: [
      { id: 'dashboard', modules: ['dashboard'], label: MODULE_LABELS.dashboard, route: '/?view=pulse', icon: LayoutDashboard, end: true },
      { id: 'plants', modules: ['plants'], label: MODULE_LABELS.plants, route: '/plants', icon: Building2 },
      { id: 'hydraulics', modules: ['hydraulics'], label: MODULE_LABELS.hydraulics, route: '/hydraulics', icon: Waves },
      { id: 'employees', modules: ['employees'], label: MODULE_LABELS.employees, route: '/employees', icon: Users },
      { id: 'compliance', modules: ['compliance'], label: MODULE_LABELS.compliance, route: '/compliance', icon: ShieldCheck },
      { id: 'topology', modules: ['network_topology'], label: MODULE_LABELS.network_topology, route: '/topology', icon: GitBranch },
      { id: 'costs', modules: ['costs'], label: MODULE_LABELS.costs, route: '/costs', icon: PesoSignIcon },
    ],
  },
];

/** Groups (and their items) the user can view. Empty groups are dropped. */
export function buildNavConfig(can: Can, mode: NavMode = 'review'): NavGroup[] {
  const source = mode === 'work' ? WORK_NAV_GROUPS : NAV_GROUPS;
  return source
    .map((group) => ({
      label: group.label,
      items: group.items.filter((item) => item.modules.some((m) => can(m, 'view'))),
    }))
    .filter((group) => group.items.length > 0);
}

/**
 * Can the user open `route` from a link that is not in the nav (a button in the
 * manual, say)? A route that belongs to a nav item follows that item's modules,
 * so this can never disagree with what the sidebar shows. A route that belongs
 * to no nav item (/profile, /help) is open to every signed-in user.
 *
 * `route` may be a full in-app URL. The query string, the hash and a trailing
 * slash are ignored ("/costs?tab=rollup" is the Costs page), and a sub-route
 * belongs to the nav item above it ("/plants/abc" is Plants). Comparing the raw
 * string instead would let "/costs?tab=rollup" match no nav item and fall
 * through to "open to everyone".
 */
export function canOpenRoute(route: string, can: Can): boolean {
  const pathname = route.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  const allItems = [...NAV_GROUPS, ...WORK_NAV_GROUPS].flatMap((g) => g.items);
  const owner = allItems
    .map((i) => ({ item: i, base: i.route.split(/[?#]/)[0].replace(/\/+$/, '') || '/' }))
    .filter(({ base }) => base === pathname || (base !== '/' && pathname.startsWith(`${base}/`)))
    .sort((a, b) => b.base.length - a.base.length)[0];
  return owner ? owner.item.modules.some((m) => can(m, 'view')) : true;
}

export function isNavItemActive(item: NavItem, pathname: string): boolean {
  const base = item.route.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  if (item.end) return pathname === base;
  return pathname === base || (base !== '/' && pathname.startsWith(`${base}/`));
}

// Active workspace destinations come from the same permission-filtered registry
// on desktop, mobile and in search. Legacy menus retain their original ordering.
export function workspaceNav(can: Can): NavGroup[] {
  const work = buildNavConfig(can, 'work');
  const review = buildNavConfig(can, 'review');
  const operator = isWorkMode(can);
  const primary = operator ? ['my-shift','activities','history','alerts'] : ['dashboard','data-corrections','history','alerts'];
  const labels: Record<string,string> = {dashboard:'Overview', activities:'Log activity', exports:'Reports', 'data-corrections':'Review corrections'};
  const short: Record<string,string> = {'my-shift':'Shift', activities:'Log','data-corrections':'Review'};
  const assemble = (label:string,items:readonly NavItem[])=>({
    label,
    items:items.map(item=>({
      ...item,
      label:labels[item.id]??item.label,
      mobileLabel:short[item.id]??labels[item.id]??item.label,
      priority:primary.includes(item.id)?primary.indexOf(item.id)+1:undefined,
      badge:item.id==='data-corrections'?'review' as const:item.badge,
    })),
  });
  if(operator) return work.map(g=>assemble(g.label,g.items));
  const order: [string,string[]][]=[
    ['Monitoring',['dashboard','data-corrections','history','alerts','exports']],
    ['Operations',['activities','ro-trains','operations','incidents','pm-schedule','my-corrections']],
    ['Analysis & compliance',['costs','compliance','data-analysis','manager-scorecard','import']],
  ];
  const pool=new Map([...work,...review].flatMap(g=>g.items).map(item=>[item.id,item]));
  const groups=order.map(([label,ids])=>assemble(label,ids.flatMap(id=>{
    const item=pool.get(id);
    pool.delete(id);
    return item?[item]:[];
  })));
  pool.delete('my-shift');
  groups.push(assemble('Assets & setup',[...pool.values()]));
  return groups.filter(g=>g.items.length);
}
