import { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface PageHeaderProps {
  title: string;
  /** Descriptive line under the title. Always rendered at text-sm — the one
   *  page-header decision that used to vary (text-xs on some pages, text-sm
   *  on others) for what is functionally the same element. */
  subtitle?: ReactNode;
  description?: ReactNode;
  /** @deprecated Page titles are text-only. */
  icon?: ReactNode;
  /** @deprecated Page titles are text-only. */
  titleIcon?: ReactNode;
  /** Optional right-aligned controls (buttons, a menu) next to the title. */
  actions?: ReactNode;
  className?: string;
}

/**
 * Standard page title block. Every top-level page should render this once,
 * as the first child of its `space-y-4 animate-fade-in` root wrapper —
 * see any page in pages/ for the surrounding convention.
 */
export function PageHeader({ title, subtitle, description, actions, className }: PageHeaderProps) {
  const sub = subtitle ?? description;
  const titleBlock = (
    <div>
      <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
        {title}
      </h1>
      {sub && <p className="text-sm text-muted-foreground mt-0.5">{sub}</p>}
    </div>
  );

  return (
    <div className={cn('flex items-start justify-between gap-3 flex-wrap', className)}>
      {titleBlock}
      {actions}
    </div>
  );
}
