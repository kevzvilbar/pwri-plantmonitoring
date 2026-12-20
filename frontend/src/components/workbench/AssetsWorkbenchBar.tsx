import { Link } from 'react-router-dom';
import {
  Building2,
  GitBranch,
  ShieldAlert,
  Users,
  Waves,
} from 'lucide-react';
import { useCan } from '@/hooks/usePermission';
import type { ModuleKey } from '@/lib/permissions';
import { cn } from '@/lib/utils';

export type AssetsSection = 'plants' | 'hydraulics' | 'topology' | 'employees' | 'admin';

export interface AssetsWorkbenchBarProps {
  activeSection: AssetsSection;
  plantId?: string | null;
}

interface AssetsItem {
  id: AssetsSection;
  label: string;
  modules: readonly ModuleKey[];
  icon: typeof Building2;
}

const ASSETS_ITEMS: ReadonlyArray<AssetsItem> = [
  { id: 'plants', label: 'Facilities', modules: ['plants'], icon: Building2 },
  { id: 'hydraulics', label: 'Hydraulics', modules: ['hydraulics'], icon: Waves },
  { id: 'topology', label: 'Topology', modules: ['network_topology'], icon: GitBranch },
  { id: 'employees', label: 'Employees', modules: ['employees'], icon: Users },
  { id: 'admin', label: 'Admin', modules: ['admin_users', 'admin_plants', 'admin_audit'], icon: ShieldAlert },
];

function buildAssetsHref(id: AssetsSection, plantId?: string | null): string {
  switch (id) {
    case 'plants':
      return '/plants';
    case 'hydraulics':
      return '/hydraulics';
    case 'topology':
      return plantId ? `/topology?plant=${encodeURIComponent(plantId)}` : '/topology';
    case 'employees':
      return '/employees';
    case 'admin':
      return '/admin';
  }
}

/**
 * Shared navigation strip uniting Pillar 4 (Assets & Setup) pages.
 * Uses `<nav>` + `<Link>` (not `role="tablist"`) so page-level tablists stay
 * unambiguous for screen readers and keyboard navigation.
 */
export function AssetsWorkbenchBar({ activeSection, plantId }: AssetsWorkbenchBarProps) {
  const can = useCan();
  const visibleItems = ASSETS_ITEMS.filter((item) =>
    item.modules.some((m) => can(m, 'view')),
  );

  if (visibleItems.length === 0) return null;

  return (
    <nav
      aria-label="Assets & Setup workbench"
      data-testid="assets-workbench-bar"
      className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-lg border border-border bg-card p-1"
    >
      {visibleItems.map((item) => {
        const Icon = item.icon;
        const isActive = activeSection === item.id;
        return (
          <Link
            key={item.id}
            to={buildAssetsHref(item.id, plantId)}
            aria-current={isActive ? 'page' : undefined}
            data-testid={`assets-wb-${item.id}`}
            className={cn(
              'inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-md px-3 text-xs sm:text-sm whitespace-nowrap transition-colors',
              isActive
                ? 'bg-primary text-primary-foreground font-semibold'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
