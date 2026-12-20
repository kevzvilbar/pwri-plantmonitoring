import type { Role } from '@/hooks/useAuth';
export type { Role };

// Single source of truth for "who can do what". This is Appendix A —
// Roles & Permissions Matrix — encoded as data instead of scattered
// booleans. If a role's access changes, change it HERE first.
// permissions.test.ts walks this table and fails loudly if the app's
// actual behavior (ProtectedRoute, page-level canEdit checks, etc.)
// drifts from what's declared here.
//
// Nav components (AppSidebar, BottomNav) render useNavGroups(), which is
// navConfig.ts filtered through useCan(). Do not hand-code role lists, and do
// not call hasPermission() directly to show or hide UI: it ignores custom-role
// overrides. Use useCan() / usePermission() (hooks/usePermission.ts).

export type Action = 'view' | 'edit' | 'budget' | 'delete';

export type ModuleKey =
  | 'dashboard'
  | 'alerts'  // Added: Alerts is now a first-class nav item
  | 'ai_assistant'
  | 'compliance'
  | 'plants'
  | 'hydraulics'
  | 'operations'
  | 'ro_trains'
  | 'network_topology'
  | 'pm_schedule'
  | 'incidents'
  | 'my_corrections'  // P5-6: the requester's side of a correction request
  | 'manager_scorecard'
  | 'costs'
  | 'employees'
  | 'data_exports'
  | 'smart_import'
  | 'data_analysis_review'
  | 'data_corrections'
  | 'admin_users'
  | 'admin_plants'
  | 'admin_audit'
  | 'admin_migrations'
  | 'profile';

// Display order + labels for the roles editor and any other UI that needs
// to render "every module" (mirrors Appendix A's row order).
export const MODULE_ORDER: readonly ModuleKey[] = [
  'dashboard', 'alerts', 'ai_assistant', 'compliance', 'plants', 'hydraulics', 'operations', 'ro_trains',
  'network_topology', 'pm_schedule', 'incidents', 'my_corrections', 'manager_scorecard', 'costs', 'employees',
  'data_exports', 'smart_import', 'data_analysis_review', 'data_corrections',
  'admin_users', 'admin_plants', 'admin_audit', 'admin_migrations', 'profile',
];

export const MODULE_LABELS: Record<ModuleKey, string> = {
  dashboard: 'Dashboard',
  alerts: 'Alerts',  // Added: first-class nav item with badge support
  ai_assistant: 'AI Assistant',
  compliance: 'Compliance',
  plants: 'Plants',
  hydraulics: 'Hydraulics',
  operations: 'Daily Readings',  // Renamed from 'Operations' — page holds Wells, Locators, Product, Blending, Power
  ro_trains: 'Hourly RO Monitoring',
  network_topology: 'Network Topology',
  pm_schedule: 'PM Schedule',
  incidents: 'Incidents',
  my_corrections: 'My Corrections',
  manager_scorecard: 'Manager Scorecard',
  costs: 'Costs & Tariffs',
  employees: 'Employees',
  data_exports: 'Data Exports',
  smart_import: 'Smart Import',
  data_analysis_review: 'Data Analysis & Review',
  data_corrections: 'Data Corrections',
  admin_users: 'Admin Console — Users',
  admin_plants: 'Admin Console — Plants',
  admin_audit: 'Admin Console — Audit',
  admin_migrations: 'Admin Console — Migrations',
  profile: 'Profile',
};

type ModulePermissions = Partial<Record<Action, readonly Role[]>>;

const ALL: readonly Role[] = ['Operator', 'Technician', 'Manager', 'Data Analyst', 'Admin'];
const ELEVATED: readonly Role[] = ['Technician', 'Manager', 'Data Analyst', 'Admin'];
const MANAGE: readonly Role[] = ['Manager', 'Admin'];

export const PERMISSION_MATRIX: Record<ModuleKey, ModulePermissions> = {
  dashboard: { view: ALL },
  alerts: { view: ALL },  // All roles can view alerts — they're the ones receiving the alarms
  ai_assistant: { view: ELEVATED },
  // edit matches admin_write_thresholds RLS policy on compliance_thresholds
  // exactly (supabase/migrations/20260515_supabase_only_and_data_analysis.sql)
  // — Manager is deliberately excluded here even though it's "elevated",
  // because the DB would reject a Manager's write regardless of what the UI shows.
  compliance: { view: ELEVATED, edit: ['Data Analyst', 'Admin'] },
  plants: { view: ALL, edit: MANAGE },
  hydraulics: { view: ALL },
  operations: { view: ALL },
  ro_trains: { view: ALL },
  // edit was dropped by 69bf66a9 ("Roles Panel") while building the custom
  // roles UI and never restored (unlike `compliance` above, which got a
  // follow-up patch). Without it, PlantTopology.tsx's `canEdit` — which
  // gates the whole "Edit Links" connect/disconnect toolbar and custom-node
  // drag handles — was false for every role, Admin included. Restored to
  // its original Manager/Admin scope from 14d46150 ("Manual Role 2nd Patch").
  network_topology: { view: ELEVATED, edit: MANAGE },
  pm_schedule: { view: ALL },
  incidents: { view: ALL },
  // Anyone can raise a correction request (correction_requests_insert_own), so
  // anyone can follow one up. Rows are filtered to the requester in the query;
  // RLS alone would show a plant's users each other's requests.
  my_corrections: { view: ALL },
  // Matches fn_manager_plant_scorecard's own has_role() check exactly
  // (supabase/migrations/20260807_manager_plant_scorecard.sql) — that RPC
  // is SECURITY DEFINER and independently rejects anyone outside
  // Admin/Manager/Data Analyst, regardless of what a custom role's
  // override says. A custom role can safely *restrict* this (deny is
  // always enforceable at the UI layer), but *granting* it to a role based
  // on Operator/Technician would show the page and then fail the RPC call
  // — same class of limitation as every other module here whose
  // underlying RLS/RPC is keyed to base_role (see migration header).
  manager_scorecard: { view: MANAGE.concat('Data Analyst') },
  // Technician's "view" here is deliberately looser than its real UI —
  // Costs.tsx itself narrows what a Technician sees inside the page.
  // This entry governs nav/route access, not in-page field visibility.
  costs: { view: ELEVATED, edit: ['Technician', 'Manager', 'Admin'], budget: MANAGE },
  employees: { view: ALL },
  data_exports: { view: MANAGE.concat('Data Analyst') },
  smart_import: { view: MANAGE.concat('Data Analyst') },
  data_analysis_review: { view: MANAGE.concat('Data Analyst'), edit: ['Data Analyst', 'Admin'] },
  data_corrections: { view: MANAGE.concat('Data Analyst') },
  admin_users: { view: ['Admin'], edit: ['Admin'] },
  admin_plants: { view: MANAGE, edit: MANAGE },
  admin_audit: { view: MANAGE, edit: MANAGE },
  admin_migrations: { view: ['Admin'], edit: ['Admin'] },
  profile: { view: ALL },
};

// Data Analyst (without Manager) never reaches any admin_* tab — Admin.tsx
// redirects once at page entry, before tabs render. Modeled per-module here
// (rather than as a single page-level flag) so a future custom-role editor
// can still show "redirected" instead of a raw deny on each row.
export const REDIRECTS: Partial<Record<ModuleKey, { for: Role; to: string }>> = {
  admin_users: { for: 'Data Analyst', to: '/data-corrections' },
  admin_plants: { for: 'Data Analyst', to: '/data-corrections' },
  admin_audit: { for: 'Data Analyst', to: '/data-corrections' },
  admin_migrations: { for: 'Data Analyst', to: '/data-corrections' },
};

export function hasPermission(roles: Role[], moduleKey: ModuleKey, action: Action = 'view'): boolean {
  const allowed = PERMISSION_MATRIX[moduleKey]?.[action];
  if (!allowed) return false;
  return roles.some((r) => allowed.includes(r));
}

// ─────────────────────────────────────────────────────────────────────────
// Custom roles — named presets an Admin builds on top of a system role.
// A custom role never changes RLS (every assigned user still carries a
// user_roles row keyed to base_role); this only affects what usePermission()
// reports for nav/UI purposes. See supabase/migrations/20260808_custom_roles.sql.

export interface CustomRole {
  id: string;
  name: string;
  base_role: Role;
  description: string | null;
}

export interface RoleOverride {
  module_key: ModuleKey;
  action: Action;
  allowed: boolean;
}

// Mirrors the DB-level guard trigger (fn_guard_custom_role_override): these
// modules stay tied to the Admin role no matter what base role or overrides
// a custom role has, so an Admin can never accidentally lock themselves (or
// everyone else) out of user management or migrations.
export const LOCKED_MODULES: readonly ModuleKey[] = ['admin_users', 'admin_migrations'];

// Modules with nothing to toggle — every role that can see them at all sees
// the same thing, so the editor renders them as fixed "–" rows.
export const UNCONFIGURABLE_MODULES: readonly ModuleKey[] = ['dashboard', 'profile'];

/** What a given action on a module resolves to, before any override. */
export function baseDefault(baseRole: Role, moduleKey: ModuleKey, action: Action = 'view'): boolean {
  return hasPermission([baseRole], moduleKey, action);
}

/**
 * Effective permission for a custom role: the base role's default, unless
 * an override exists for this (module, action) — except on LOCKED_MODULES,
 * which always resolve to the base role's own access regardless of any
 * stored override (defense in depth; the DB trigger also rejects writes there).
 */
export function effectivePermission(
  baseRole: Role,
  overrides: readonly RoleOverride[],
  moduleKey: ModuleKey,
  action: Action = 'view',
): boolean {
  if (!LOCKED_MODULES.includes(moduleKey)) {
    const override = overrides.find((o) => o.module_key === moduleKey && o.action === action);
    if (override) return override.allowed;
  }
  return baseDefault(baseRole, moduleKey, action);
}

/** Overrides that actually change behavior vs. the base role — the number a
 *  "3 overrides from base" badge should show (a no-op override that just
 *  restates the default shouldn't inflate the count). */
export function meaningfulOverrideCount(baseRole: Role, overrides: readonly RoleOverride[]): number {
  return overrides.filter((o) => o.allowed !== baseDefault(baseRole, o.module_key, o.action)).length;
}

// Replaces the near-identical block duplicated in ProtectedRoute.tsx,
// AppSidebar.tsx, and BottomNav.tsx.
export function isOperatorOnly(
  roles: Role[],
  designation: string | null | undefined,
  operatorDesignation: string,
): boolean {
  const isElevated = roles.some((r) => (['Admin', 'Data Analyst', 'Manager'] as Role[]).includes(r));
  if (isElevated) return false;
  return designation === operatorDesignation || (roles.length > 0 && roles.every((r) => r === 'Operator'));
}
