import { TabsList, TabsTrigger } from '@/components/ui/tabs';

type Section = { value: string; label: string; count?: number; testId?: string };

/** Keep Radix roving focus and keyboard behavior even when the labels wrap. */
export function ModuleTabs({ label, items }: { label: string; items: Section[] }) {
  return (
    <TabsList aria-label={label} className="grid h-auto w-full grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-1 rounded-lg border bg-muted/50 p-1">
      {items.map(({ value, label, count, testId }) => (
        <TabsTrigger key={value} value={value} data-testid={testId}
          className="min-h-11 min-w-0 whitespace-normal rounded-md px-2 py-2 text-sm font-medium leading-tight [overflow-wrap:anywhere] data-[state=active]:bg-card data-[state=active]:text-primary">
          {label}
          {count != null && count > 0 && <span className="ml-2 text-xs tabular-nums">{count}</span>}
        </TabsTrigger>
      ))}
    </TabsList>
  );
}
