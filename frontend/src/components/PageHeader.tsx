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
    <div className="min-w-0 max-w-full [overflow-wrap:anywhere]">
      <h1 className="text-2xl font-semibold leading-tight tracking-[-0.015em] flex items-center gap-2">
        {title}
      </h1>
      {sub && <p className="text-sm text-muted-foreground mt-0.5">{sub}</p>}
    </div>
  );

  return (
    <div className={cn('flex items-end justify-between gap-3 flex-wrap border-b border-border pb-4', className)}>
      {titleBlock}
      {actions && <div className="flex min-w-0 max-w-full flex-wrap gap-2 [&_button]:min-h-11">{actions}</div>}
    </div>
  );
}
