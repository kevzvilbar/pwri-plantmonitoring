import React from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useActivePlant } from '@/hooks/useActivePlant';
import { useAppStore } from '@/store/appStore';
import { Button } from '@/components/ui/button';

import { LocatorReadingForm } from '../components/locators/LocatorSection';
import { WellReadingForm }    from '@/features/wells/components/WellSection';
import { BlendingForm }       from '../components/blending/BlendingSection';
import { ProductForm }        from '../components/product/ProductSection';
import { PowerForm }          from '../components/power/PowerSection';
import { CanLink } from '@/components/CanLink';
import { useUrlTab } from '@/hooks/useUrlTab';
import { useRovingTabs } from '@/hooks/useRovingTabs';
import { useCan } from '@/hooks/usePermission';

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

  const tabs = useRovingTabs({
    ids: OPERATIONS_TABS,
    selected: tab,
    onSelect: handleTabChange,
    idPrefix: 'operations',
    singlePanel: true,
  });

  return (
    <div className="plant-workspace space-y-4 max-w-6xl mx-auto pb-10">
      {/* ── Top Header: Compact on mobile, full on desktop ── */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 pb-1">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-foreground">
            Daily checks
          </h1>
        </div>

        {/* Shift Badge & Desktop Import/Export */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-h-9 text-sm tabular-nums">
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
          <span className="px-1.5 text-xs font-medium text-muted-foreground">Tools</span>
          <CanLink module="data_corrections">
            <Button
              variant="ghost"
              size="sm"
              className="min-h-9 px-3 text-xs font-medium hover:bg-muted"
              onClick={() => navigate('/data-corrections')}
            >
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
              Plant Topology
            </Button>
          </CanLink>
        </div>

      </div>
      )}

      {/* ── Operator Shift Round Walk-List Progress ── */}
      <ShiftRoundProgress
        plantId={activePlantId}
        tabs={tabs}
        activeTab={tab}
        onSelectTab={handleTabChange}
      />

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
