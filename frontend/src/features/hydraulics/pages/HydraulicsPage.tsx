import { usePlantStore } from '@/store/plantStore';
import React, { useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useVisiblePlants } from '@/hooks/useVisiblePlants';
import { useHydraulicsFleet } from '@/features/hydraulics/hooks/useHydraulicsFleet';
import { HydraulicFleetTable } from '@/features/hydraulics/components/HydraulicFleetTable';
import { HydraulicQuickLookDrawer } from '@/features/hydraulics/components/HydraulicQuickLookDrawer';
import { EditHydraulicDialog } from '@/features/wells/components/dialogs/HydraulicDialogs';
import { type WellHydraulicSummary, type HydraulicStatus, type PmsSurveyRecord } from '@/features/wells/lib/hydraulics';
import { Button } from '@/components/ui/button';
import { Waves, RefreshCw } from 'lucide-react';
import { AppLoading } from '@/components/AppLoading';
import { DataState } from '@/components/DataState';
import { PageHeader } from '@/components/PageHeader';
import { AssetsWorkbenchBar } from '@/components/workbench/AssetsWorkbenchBar';

export function HydraulicsPage() {
  const { roles } = useAuth();
  const isManager = roles.some((r) => r === 'Manager' || r === 'Admin');

  const { plants: visiblePlants, isLoading: plantsLoading } = useVisiblePlants();
  const selectedPlantId = usePlantStore(s => s.selectedPlantId) ?? 'ALL';
  const selectPlant = usePlantStore(s => s.setSelectedPlantId);
  const [statusFilter, setStatusFilter] = useState<HydraulicStatus | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Quick look drawer state
  const [quickLookSummary, setQuickLookSummary] = useState<WellHydraulicSummary | null>(null);
  const [isQuickLookOpen, setIsQuickLookOpen] = useState(false);

  // Edit / Log survey dialog state
  const [dialogTarget, setDialogTarget] = useState<{
    well: { id: string; name: string; plant_id: string; drilling_depth_m?: number | null };
    latest?: PmsSurveyRecord | null;
    record?: PmsSurveyRecord | null;
  } | null>(null);

  const {
    summaries,
    counts,
    isLoading: fleetLoading,
    isError,
    refetch,
  } = useHydraulicsFleet({
    plantId: selectedPlantId,
    allowedPlantIds: visiblePlants.map(p => p.id),
    statusFilter,
    search: searchQuery,
  });

  const handleOpenQuickLook = (summary: WellHydraulicSummary) => {
    setQuickLookSummary(summary);
    setIsQuickLookOpen(true);
  };

  const handleEditSurvey = (summary: WellHydraulicSummary) => {
    setDialogTarget({
      well: {
        id: summary.wellId,
        name: summary.wellName,
        plant_id: summary.plantId,
        drilling_depth_m: typeof summary.drillingDepth === 'number' ? summary.drillingDepth : null,
      },
      latest: summary.latestSurvey,
      record: summary.latestSurvey,
    });
  };

  const handleLogNewSurvey = (summary: WellHydraulicSummary) => {
    setDialogTarget({
      well: {
        id: summary.wellId,
        name: summary.wellName,
        plant_id: summary.plantId,
        drilling_depth_m: typeof summary.drillingDepth === 'number' ? summary.drillingDepth : null,
      },
      latest: summary.latestSurvey,
      record: null,
    });
  };

  if (fleetLoading || plantsLoading) {
    return <AppLoading className="min-h-[50vh] text-muted-foreground" />;
  }

  if (!visiblePlants.length) return <p role="status">No plants available for well surveys.</p>;
  if (isError) {
    return (
      <div className="space-y-6 pb-12">
        <PageHeader
          title="Well Fleet Hydraulics"

          subtitle="Monitor specific capacity (Q/s), drawdown margins, and motor load amperage across wellfields."
        />
        <DataState
          error={new Error('Failed to load well hydraulic fleet data.')}
          onRetry={() => void refetch()}
        >
          <div />
        </DataState>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Page Header */}
      <PageHeader
        title="Well Fleet Hydraulics"
        titleIcon={
          <div className="p-1.5 rounded-lg bg-info/10 text-info">
            <Waves className="h-4 w-4" />
          </div>
        }
        subtitle="Compare water levels, drawdown and pump load."
        actions={
          <Button
            size="sm"
            variant="outline"
            className="min-h-11 text-sm"
            onClick={() => void refetch()}
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </Button>
        }
      />

      <AssetsWorkbenchBar
        activeSection="hydraulics"
        plantId={selectedPlantId !== 'ALL' ? selectedPlantId : null}
      />

      <div role="group" aria-label="Filter wells by survey status" className="grid grid-cols-2 rounded-lg border bg-card sm:grid-cols-3 lg:grid-cols-5">
        {([['ALL', 'Total Wells', counts.total], ['overdue', 'Survey Due', counts.overdue],
          ['incomplete', 'Incomplete Data', counts.incomplete], ['no_survey', 'No Survey', counts.no_survey], ['ok', 'Up to Date', counts.ok]] as const)
          .map(([value, label, count]) => (
            <button key={value} type="button" aria-pressed={statusFilter === value}
              onClick={() => setStatusFilter(value)}
              className="border-b-2 border-transparent p-4 text-left hover:bg-muted/50 aria-pressed:border-primary aria-pressed:bg-primary/5 aria-pressed:text-primary">
              <span className="block text-sm">{label}</span>
              <span className="block text-2xl font-semibold tabular-nums">{count}</span>
            </button>
          ))}
      </div>

      {/* Main Table */}
      <HydraulicFleetTable
        summaries={summaries}
        visiblePlants={visiblePlants}
        selectedPlantId={selectedPlantId}
        onSelectPlant={id => selectPlant(id === 'ALL' ? null : id)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onOpenQuickLook={handleOpenQuickLook}
        onEditSurvey={handleEditSurvey}
        onLogNewSurvey={handleLogNewSurvey}
        isManager={isManager}
      />

      {/* Quick-Look Drawer */}
      <HydraulicQuickLookDrawer
        summary={quickLookSummary}
        isOpen={isQuickLookOpen}
        onClose={() => setIsQuickLookOpen(false)}
        isManager={isManager}
        onEditSurvey={handleEditSurvey}
        onLogNewSurvey={handleLogNewSurvey}
      />

      {/* Log / Edit Survey Dialog */}
      {dialogTarget && (
        <EditHydraulicDialog
          well={dialogTarget.well}
          latest={dialogTarget.latest}
          record={dialogTarget.record}
          onClose={() => {
            setDialogTarget(null);
            void refetch();
          }}
        />
      )}
    </div>
  );
}
