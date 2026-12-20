import { useState, useEffect } from 'react';
import {
  Droplet,
  FlaskConical,
  Zap,
  ShieldCheck,
  Activity,
  ClipboardList,
  LayoutGrid,
  ListCollapse,
  ExternalLink,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { DashboardViewMode, RangeKey } from '@/components/dashboard/types';
import { RangeAndMonthlyPicker } from './RangeAndMonthlyPicker';

export type PulseDomainTab = 'flow' | 'quality' | 'cost' | 'health' | 'all';

export interface DashboardSection {
  id: string;
  label: string;
  shortLabel: string;
  icon: typeof Droplet;
  accent: string;
}

const DASHBOARD_SECTIONS: DashboardSection[] = [
  { id: 'action-center', label: 'Action Center', shortLabel: 'Action', icon: ClipboardList, accent: 'text-warn-text' },
  { id: 'overview-cluster', label: 'Overview', shortLabel: 'Overview', icon: Droplet, accent: 'text-primary' },
  { id: 'quality-cluster', label: 'Quality', shortLabel: 'Quality', icon: FlaskConical, accent: 'text-accent' },
  { id: 'cost-cluster', label: 'Production Cost', shortLabel: 'Cost', icon: Zap, accent: 'text-chart-6' },
  { id: 'health-cluster', label: 'Health & Coverage', shortLabel: 'Health', icon: Activity, accent: 'text-info' },
  { id: 'audits-cluster', label: 'Data Trust', shortLabel: 'Trust', icon: ShieldCheck, accent: 'text-highlight' },
];

const PULSE_DOMAIN_TABS: ReadonlyArray<{
  id: PulseDomainTab;
  label: string;
  shortLabel: string;
  icon: typeof Droplet;
}> = [
  { id: 'flow', label: 'Flow', shortLabel: 'Flow', icon: Droplet },
  { id: 'quality', label: 'Quality', shortLabel: 'Quality', icon: FlaskConical },
  { id: 'cost', label: 'Cost', shortLabel: 'Cost', icon: Zap },
  { id: 'health', label: 'Health & Trust', shortLabel: 'Health', icon: Activity },
  { id: 'all', label: 'All', shortLabel: 'All', icon: LayoutGrid },
];

export interface DashboardSectionNavProps {
  /** Unified domain tab mode (Phase 2). When provided, replaces scroll-jump buttons. */
  activeDomain?: PulseDomainTab;
  onDomainChange?: (domain: PulseDomainTab) => void;
  viewMode?: DashboardViewMode;
  onViewModeChange?: (mode: DashboardViewMode) => void;
  // Unified range controls: renders in a second row of the same sticky bar.
  // Test-ids stay `dash-range-*` / `dash-monthly-*`.
  range?: RangeKey;
  onRangeChange?: (r: RangeKey) => void;
  chartFrom?: string;
  chartTo?: string;
  onCustomDatesChange?: (from: string, to: string) => void;
  chartYear?: number;
  chartMonth?: string;
  onMonthlyPeriodChange?: (year: number, month: string) => void;
}

// Single source of truth for scroll offset: two-row sticky control bar
// (domains/sections + range) + app header ≈ 150px. All dashboard sections use
// `scroll-mt-40` (160px) as the CSS fallback so anchor/keyboard jumps land
// with the same clearance as smooth-scroll clicks.
export const DASHBOARD_NAV_OFFSET = 150;

export function DashboardSectionNav({
  activeDomain = 'flow',
  onDomainChange,
  viewMode,
  onViewModeChange,
  range,
  onRangeChange,
  chartFrom,
  chartTo,
  onCustomDatesChange,
  chartYear,
  chartMonth,
  onMonthlyPeriodChange,
}: DashboardSectionNavProps = {}) {
  const [activeSection, setActiveSection] = useState<string>('action-center');
  const isDomainMode = onDomainChange !== undefined;

  useEffect(() => {
    if (isDomainMode) return;
    const handleScroll = () => {
      const sectionElements = DASHBOARD_SECTIONS.map((sec) => ({
        id: sec.id,
        el: document.getElementById(sec.id),
      })).filter((s) => s.el !== null);

      const scrollPosition = window.scrollY + DASHBOARD_NAV_OFFSET + 30;

      for (let i = sectionElements.length - 1; i >= 0; i--) {
        const item = sectionElements[i];
        if (item.el && item.el.offsetTop <= scrollPosition) {
          setActiveSection(item.id);
          break;
        }
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [isDomainMode]);

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    const elementPosition = el.getBoundingClientRect().top;
    const offsetPosition = elementPosition + window.pageYOffset - DASHBOARD_NAV_OFFSET;

    window.scrollTo({
      top: offsetPosition,
      behavior: 'smooth',
    });
    setActiveSection(id);
  };

  const showRangeRow = range !== undefined && onRangeChange !== undefined;

  return (
    <div
      className="sticky top-14 z-20 -mx-1 px-2 py-1.5 bg-background border-y border-border space-y-1.5"
      data-testid="dashboard-control-bar"
    >
      <div className={cn('flex items-center justify-between gap-2', !isDomainMode && 'hidden md:flex')}>
        {isDomainMode ? (
          <div
            role="tablist"
            aria-label="Dashboard domain tabs"
            data-testid="pulse-domain-tablist"
            className="flex items-center gap-1 overflow-x-auto no-scrollbar scroll-smooth min-w-0 flex-1"
          >
            {PULSE_DOMAIN_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeDomain === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  data-testid={`pulse-domain-tab-${tab.id}`}
                  onClick={() => onDomainChange(tab.id)}
                  className={cn(
                    'flex min-h-9 shrink-0 items-center gap-1.5 rounded-md px-3 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer select-none',
                    isActive
                      ? 'bg-primary text-primary-foreground font-semibold'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span className="sm:hidden">{tab.shortLabel}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar scroll-smooth min-w-0 flex-1">
            {DASHBOARD_SECTIONS.map((sec) => {
              const isActive = activeSection === sec.id;
              return (
                <div key={sec.id} className="relative flex flex-col items-center shrink-0">
                  <button
                    type="button"
                    onClick={() => scrollToSection(sec.id)}
                    className={cn(
                      'flex items-center gap-1.5 h-9 px-3 rounded-md text-sm font-medium transition-colors cursor-pointer select-none',
                      isActive
                        ? 'bg-primary/10 text-primary font-semibold'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                    )}
                  >
                    <span className="hidden sm:inline">{sec.label}</span>
                    <span className="sm:hidden">{sec.shortLabel}</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {viewMode && onViewModeChange && (
          <div className="hidden md:flex items-center shrink-0 pl-2 border-l border-border" data-testid="dashboard-view-mode">
            <ToggleGroup
              type="single"
              value={viewMode}
              onValueChange={(v) => v && onViewModeChange(v as DashboardViewMode)}
              className="h-8 bg-muted border border-border rounded-full p-0.5 gap-0.5"
              data-testid="floating-dashboard-view-mode"
            >
              <ToggleGroupItem
                value="inline"
                className="h-7 px-2.5 rounded-full text-xs gap-1 text-muted-foreground hover:text-foreground data-[state=on]:bg-highlight data-[state=on]:text-highlight-foreground data-[state=on]:font-semibold transition-all cursor-pointer"
                title="Inline — all trend graphs visible directly on the dashboard"
                aria-label="Inline view"
              >
                <LayoutGrid className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span className="hidden md:inline font-medium">Inline</span>
              </ToggleGroupItem>
              <ToggleGroupItem
                value="sections"
                className="h-7 px-2.5 rounded-full text-xs gap-1 text-muted-foreground hover:text-foreground data-[state=on]:bg-highlight data-[state=on]:text-highlight-foreground data-[state=on]:font-semibold transition-all cursor-pointer"
                title="Sections — click any KPI card to fold/unfold its trend chart inline"
                aria-label="Sections view"
              >
                <ListCollapse className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span className="hidden md:inline font-medium">Sections</span>
              </ToggleGroupItem>
              <ToggleGroupItem
                value="popup"
                className="h-7 px-2.5 rounded-full text-xs gap-1 text-muted-foreground hover:text-foreground data-[state=on]:bg-highlight data-[state=on]:text-highlight-foreground data-[state=on]:font-semibold transition-all cursor-pointer"
                title="Dialog — click a KPI card to open its trend chart in a dialog"
                aria-label="Dialog view"
              >
                <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span className="hidden md:inline font-medium">Dialog</span>
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        )}
      </div>

      {showRangeRow && (
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <RangeAndMonthlyPicker
            range={range}
            onRangeChange={onRangeChange}
            from={chartFrom}
            to={chartTo}
            onCustomDatesChange={onCustomDatesChange}
            chartYear={chartYear}
            chartMonth={chartMonth}
            onMonthlyPeriodChange={onMonthlyPeriodChange}
            testIdPrefix="dash-range"
            monthlyTestIdPrefix="dash-monthly"
            className="[&_button]:h-8 [&_button]:text-xs"
          />
          <div className="text-xs font-mono tabular-nums text-muted-foreground shrink-0 px-1 hidden sm:block" data-testid="dash-range-label">
            {range === 'MONTHLY'
              ? chartMonth === 'YTD'
                ? `Full Year ${chartYear}`
                : `${chartYear}-${chartMonth}`
              : `${chartFrom} → ${chartTo}`}
          </div>
        </div>
      )}
    </div>
  );
}
