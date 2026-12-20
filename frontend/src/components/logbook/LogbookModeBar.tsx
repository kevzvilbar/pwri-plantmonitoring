import { Link } from 'react-router-dom';
import { BookOpen, ClipboardList, Clock, Wrench } from 'lucide-react';
import { useCan } from '@/hooks/usePermission';
import type { ModuleKey } from '@/lib/permissions';
import { cn } from '@/lib/utils';

export type LogbookCadence = 'hourly' | 'daily' | 'activities' | 'shift';

export interface LogbookModeBarProps {
  activeMode: LogbookCadence;
  plantId?: string | null;
}

interface CadenceItem {
  id: LogbookCadence;
  label: string;
  subtitle: string;
  module: ModuleKey;
  icon: typeof Clock;
  basePath: '/ro-trains' | '/operations';
  tabParam?: string;
}

const CADENCE_ITEMS: ReadonlyArray<CadenceItem> = [
  {
    id: 'hourly',
    label: 'Hourly',
    subtitle: 'RO & pre-treatment',
    module: 'ro_trains',
    icon: Clock,
    basePath: '/ro-trains',
    tabParam: 'pretreat-ro',
  },
  {
    id: 'daily',
    label: 'Daily Walk-List',
    subtitle: 'Wells, locators & power',
    module: 'operations',
    icon: ClipboardList,
    basePath: '/operations',
  },
  {
    id: 'activities',
    label: 'When Necessary',
    subtitle: 'Backwash, filters & CIP',
    module: 'ro_trains',
    icon: Wrench,
    basePath: '/ro-trains',
    tabParam: 'activities',
  },
  {
    id: 'shift',
    label: 'Shift Ledger',
    subtitle: 'Rounds & activity board',
    module: 'ro_trains',
    icon: BookOpen,
    basePath: '/ro-trains',
    tabParam: 'shift',
  },
];

function buildCadenceHref(item: CadenceItem, plantId?: string | null): string {
  const params = new URLSearchParams();
  if (item.tabParam) params.set('tab', item.tabParam);
  if (plantId) params.set('plant', plantId);
  const query = params.toString();
  return query ? `${item.basePath}?${query}` : item.basePath;
}

/**
 * Shared 4-cadence navigation strip linking `/ro-trains` and `/operations`
 * into one unified Logbook workflow. Intentionally uses `<nav>` + `<Link>`
 * (not `role="tablist"`) so page-level tablists remain unambiguous for
 * screen readers and keyboard navigation.
 */
export function LogbookModeBar({ activeMode, plantId }: LogbookModeBarProps) {
  const can = useCan();
  const visibleItems = CADENCE_ITEMS.filter((item) => can(item.module, 'view'));

  if (visibleItems.length === 0) return null;

  return (
    <nav
      aria-label="Logbook cadence"
      data-testid="logbook-mode-bar"
      className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-lg border border-border bg-card p-1"
    >
      {visibleItems.map((item) => {
        const Icon = item.icon;
        const isActive = activeMode === item.id;
        return (
          <Link
            key={item.id}
            to={buildCadenceHref(item, plantId)}
            aria-current={isActive ? 'page' : undefined}
            data-testid={`logbook-mode-${item.id}`}
            className={cn(
              'flex min-h-10 items-center gap-2 rounded-md px-3 py-2 text-xs sm:text-sm transition-colors',
              isActive
                ? 'bg-primary text-primary-foreground font-semibold'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block truncate leading-tight">{item.label}</span>
              <span
                className={cn(
                  'hidden sm:block truncate text-xs font-normal leading-tight',
                  isActive ? 'text-primary-foreground/85' : 'text-muted-foreground',
                )}
              >
                {item.subtitle}
              </span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
