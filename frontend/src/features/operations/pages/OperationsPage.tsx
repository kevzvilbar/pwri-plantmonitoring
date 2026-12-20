import React, { useMemo } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useActivePlant } from '@/hooks/useActivePlant';
import { useAppStore } from '@/store/appStore';
import { useLocators } from '@/hooks/useLocators';
import { useWells } from '@/features/wells/hooks/useWells';
import { Button } from '@/components/ui/button';
import {
  Upload, Download, ClipboardCheck,
  Layers, Activity,
} from 'lucide-react';

import { LocatorReadingForm } from '../components/locators/LocatorSection';
import { WellReadingForm }    from '@/features/wells';
import { BlendingForm }       from '../components/blending/BlendingSection';
import { ProductForm }        from '../components/product/ProductSection';
import { PowerForm }          from '../components/power/PowerSection';
import { PageHeader }         from '@/components/PageHeader';
import { CanLink } from '@/components/CanLink';
import { useUrlTab } from '@/hooks/useUrlTab';
import { useRovingTabs } from '@/hooks/useRovingTabs';
import { useCan } from '@/hooks/usePermission';
import { cn } from '@/lib/utils';

const OPERATIONS_TABS = ['locator', 'well', 'product', 'blending', 'power'] as const;
// Older links use the plural or alternate names.
const OPERATIONS_TAB_ALIASES = { locators: 'locator', wells: 'well', production: 'product', bypass: 'blending' } as const;

import { getCurrentShift } from '@/lib/shifts';
import { LogbookModeBar } from '@/components/logbook/LogbookModeBar';
import { ShiftRoundProgress } from '../components/ShiftRoundProgress';

export default function Operations() {
  const navigate = useNavigate();
  const can = useCan();
  // P2-1: the ribbon hides entirely when the user can open none of its links.
  const showRibbon = can('data_corrections') || can('manager_scorecard') || can('network_topology');
  const [searchParams] = useSearchParams();  // ?highlight= is read by the forms below
  const [tab, handleTabChange] = useUrlTab('tab', OPERATIONS_TABS, 'locator', { aliases: OPERATIONS_TAB_ALIASES });

  // P5-2: the active plant comes from the global picker. Honor ?plant= deep
  // links from alerts and notifications before falling back to the picker.
  const deepPlant = searchParams.get('plant');
  React.useEffect(() => {
    if (deepPlant && deepPlant !== useAppStore.getState().selectedPlantId) {
      useAppStore.getState().setSelectedPlantId(deepPlant);
    }
  }, [deepPlant]);
  const { plantId: activePlantId } = useActivePlant();

  const [shiftInfo, setShiftInfo] = React.useState(() => getCurrentShift());
  React.useEffect(() => {
    const timer = setInterval(() => {
      setShiftInfo((prev) => {
        const next = getCurrentShift();
        return prev?.code === next?.code ? prev : next;
      });
    }, 30_000);
    return () => clearInterval(timer);
  }, []);

  // ── Asset count queries for active plant ──────────────────────────────────
  // Phase 1 (FREE-PLAN-BUDGET-PLAN): counts come from the shared catalog cache
  // (same entries the Wells/Locators sections already load) — two fewer HEAD
  // requests + preflights per plant switch.
  const { data: locatorList } = useLocators(activePlantId ? [activePlantId] : []);
  const { data: wellList } = useWells(activePlantId ? [activePlantId] : []);
  const locatorCount = locatorList?.length ?? 0;
  const wellCount = wellList?.length ?? 0;

  const { data: productMeterCount = 0 } = useQuery({
    queryKey: ['operations-pm-count', activePlantId],
    queryFn: async () => {
      if (!activePlantId) return 0;
      const { count } = await supabase
        .from('product_meters')
        .select('id', { count: 'exact', head: true })
        .eq('plant_id', activePlantId);
      return count ?? 0;
    },
    enabled: Boolean(activePlantId),
    staleTime: 60_000,
  });

  const TAB_CONFIG = [
    { key: 'locator',  label: 'Locators', count: locatorCount },
    { key: 'well',     label: 'Wells',    count: wellCount },
    { key: 'product',  label: 'Product',  count: productMeterCount },
    { key: 'blending', label: 'Blending', count: null },
    { key: 'power',    label: 'Power',    count: null },
  ] as const;

  // P5-11: this bar is hand-rolled buttons, not Radix <Tabs>, so it needs the
  // roles and the roving tabindex that Radix would otherwise provide. Only the
  // open tab's form is mounted below, hence singlePanel.
  const tabs = useRovingTabs({
    ids: OPERATIONS_TABS,
    selected: tab,
    onSelect: handleTabChange,
    idPrefix: 'operations',
    singlePanel: true,
  });

  return (
    <div className="plant-workspace space-y-4 animate-fade-in max-w-[1600px] mx-auto pb-10">
      {/* ── Top Header: Compact on mobile, full on desktop ── */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 pb-1">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-foreground">
            Logbook · Daily Walk-List
          </h1>
          <p className="hidden sm:block text-xs text-muted-foreground mt-0.5 truncate">
            Daily &amp; shift meter totals · Locators, wells, product, blending, power
          </p>
        </div>

        {/* Shift Badge & Desktop Import/Export */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5 px-2.5 min-h-9 rounded-md bg-card border border-border text-xs font-medium tabular-nums">
            <span className="truncate text-foreground">{shiftInfo.name}</span>
            <span className="hidden sm:inline text-muted-foreground">({shiftInfo.timeRange})</span>
          </div>

          <CanLink module="smart_import">
            <Button
              size="sm"
              variant="outline"
              className="hidden sm:flex min-h-9 px-3 text-xs sm:text-sm gap-1.5 font-medium"
              onClick={() => navigate('/import')}
            >
              <Upload className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>Import</span>
            </Button>
          </CanLink>

          <CanLink module="data_exports">
            <Button
              size="sm"
              variant="outline"
              className="hidden sm:flex min-h-9 px-3 text-xs sm:text-sm gap-1.5 font-medium"
              onClick={() => navigate('/exports')}
            >
              <Download className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>Export</span>
            </Button>
          </CanLink>
        </div>
      </div>

      <LogbookModeBar activeMode="daily" plantId={activePlantId} />

      {/* ── Quick Jump Utility Ribbon (Desktop only; on mobile these live in the bottom bar and More drawer) ── */}
      {/* P2-1: each ribbon link is gated; the whole ribbon hides when the
          user can open none of them (e.g. Operator without overrides). */}
      {showRibbon && (
      <div className="hidden md:flex flex-wrap items-center justify-between gap-2.5 p-2 rounded-lg bg-card border border-border text-xs">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="px-1.5 text-xs font-medium text-muted-foreground">Tools:</span>
          <CanLink module="data_corrections">
            <Button
              variant="ghost"
              size="sm"
              className="min-h-9 px-3 text-xs font-medium hover:bg-muted"
              onClick={() => navigate('/data-corrections')}
            >
              <ClipboardCheck className="h-3.5 w-3.5 mr-1.5 text-primary" aria-hidden="true" />
              Data Corrections
            </Button>
          </CanLink>
          <CanLink module="manager_scorecard">
            <Button
              variant="ghost"
              size="sm"
              className="min-h-9 px-3 text-xs font-medium hover:bg-muted"
              onClick={() => navigate('/manager-scorecard')}
            >
              <Activity className="h-3.5 w-3.5 mr-1.5 text-primary" aria-hidden="true" />
              Manager Scorecard
            </Button>
          </CanLink>
          <CanLink module="network_topology">
            <Button
              variant="ghost"
              size="sm"
              className="min-h-9 px-3 text-xs font-medium hover:bg-muted"
              onClick={() => navigate(activePlantId ? `/topology?plant=${activePlantId}` : '/topology')}
            >
              <Layers className="h-3.5 w-3.5 mr-1.5 text-primary" aria-hidden="true" />
              Plant Topology
            </Button>
          </CanLink>
        </div>

      </div>
      )}

      {/* ── Operator Shift Round Walk-List Progress ── */}
      <ShiftRoundProgress
        plantId={activePlantId}
        activeTab={tab}
        onSelectTab={handleTabChange}
      />

      {/* ── Tab Navigation Bar (Desktop secondary tablist; on mobile the Walk-List above already acts as the interactive tab selector) ── */}
      <div
        {...tabs.tablistProps}
        aria-label="Reading type"
        className="hidden sm:flex border-b w-full"
      >
        {TAB_CONFIG.map(({ key, label, count }) => {
          const active = tab === key;

          return (
            <button
              key={key}
              {...tabs.tabProps(key)}
              type="button"
              onClick={() => handleTabChange(key)}
              className={cn(
                'relative flex-1 flex min-h-10 flex-col sm:flex-row items-center justify-center gap-1.5 py-2.5 px-2 sm:px-4 text-xs sm:text-sm font-medium select-none',
                active
                  ? 'text-primary border-b-2 border-primary'
                  : 'text-muted-foreground hover:text-foreground hover:bg-card/50',
              )}
            >
              <span className="leading-none">{label}</span>
              {count != null && count > 0 && (
                <span className={cn(
                  'text-xs px-1.5 py-0.5 rounded-full font-semibold font-mono-num tabular-nums',
                  active ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground',
                )}>
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ── Tab Content ── */}
      <div {...tabs.panelProps(tab)}>
        {tab === 'locator'  && <LocatorReadingForm highlightId={tab === 'locator' ? searchParams.get('highlight') : null} />}
        {tab === 'well'     && <WellReadingForm highlightId={tab === 'well' ? searchParams.get('highlight') : null} />}
        {tab === 'product'  && <ProductForm highlightId={tab === 'product' ? searchParams.get('highlight') : null} />}
        {tab === 'blending' && <BlendingForm />}
        {tab === 'power'    && <PowerForm />}
      </div>
    </div>
  );
}
