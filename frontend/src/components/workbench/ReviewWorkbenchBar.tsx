import { Link } from 'react-router-dom';
import { useCan } from '@/hooks/usePermission';
import type { ModuleKey } from '@/lib/permissions';
import { cn } from '@/lib/utils';

export type ReviewSection = 'corrections' | 'analysis' | 'scorecard' | 'costs' | 'exports' | 'import';

export interface ReviewWorkbenchBarProps {
  activeSection: ReviewSection;
}

interface WorkbenchItem {
  id: ReviewSection;
  label: string;
  route: '/data-corrections' | '/data-analysis' | '/manager-scorecard' | '/costs' | '/exports' | '/import';
  module: ModuleKey;
}

const REVIEW_ITEMS: ReadonlyArray<WorkbenchItem> = [
  { id: 'corrections', label: 'Review corrections', route: '/data-corrections', module: 'data_corrections' },
  { id: 'analysis', label: 'Analysis', route: '/data-analysis', module: 'data_analysis_review' },
  { id: 'scorecard', label: 'Scorecard', route: '/manager-scorecard', module: 'manager_scorecard' },
  { id: 'costs', label: 'Costs', route: '/costs', module: 'costs' },
  { id: 'exports', label: 'Reports', route: '/exports', module: 'data_exports' },
  { id: 'import', label: 'Import', route: '/import', module: 'smart_import' },
];

/**
 * Shared Manager Workbench strip uniting Pillar 3 (Review & Reports) pages.
 * Uses `<nav>` + `<Link>` (not `role="tablist"`) so page-level tablists stay
 * unambiguous for screen readers and keyboard navigation.
 */
export function ReviewWorkbenchBar({ activeSection }: ReviewWorkbenchBarProps) {
  const can = useCan();
  const visibleItems = REVIEW_ITEMS.filter((item) => can(item.module, 'view'));

  if (visibleItems.length === 0) return null;

  return (
    <nav
      aria-label="Review & Reports workbench"
      data-testid="review-workbench-bar"
      className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-lg border border-border bg-card p-1"
    >
      {visibleItems.map((item) => {
        const isActive = activeSection === item.id;
        return (
          <Link
            key={item.id}
            to={item.route}
            aria-current={isActive ? 'page' : undefined}
            data-testid={`review-wb-${item.id}`}
            className={cn(
              'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md px-3 text-xs sm:text-sm whitespace-nowrap transition-colors',
              isActive
                ? 'bg-primary text-primary-foreground font-semibold'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
