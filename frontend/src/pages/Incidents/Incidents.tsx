import { useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useUrlTab } from '@/hooks/useUrlTab';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PageHeader } from '@/components/PageHeader';
import { manilaInput } from './incidentTime';
import { useIncidentsData } from './useIncidentsData';
import { OpenList } from './OpenList';
import { ReportForm } from './ReportForm';
import { REPORT_INITIAL } from './reportInitial';
import { IncidentHistory } from './IncidentHistory';
import { useQueryClient } from '@tanstack/react-query';

const INCIDENT_TABS = ['open', 'report', 'history'] as const;

export default function Incidents() {
  const [tab, setTab] = useUrlTab('tab', INCIDENT_TABS, 'open');
  const [searchParams, setSearchParams] = useSearchParams();
  const qc = useQueryClient();
  const { openIncidents, plants, isLoading, selectedPlantId, isError, refetch } = useIncidentsData();

  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      const next = new URLSearchParams(searchParams);
      next.delete('action');
      next.set('tab', 'report');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const reportInitial = useMemo(
    () => ({
      ...REPORT_INITIAL,
      plant_id: selectedPlantId ?? '',
      when_datetime: manilaInput(new Date()),
    }),
    [selectedPlantId, tab],
  );

  if (isLoading) return <p role="status">Loading plants…</p>;
  if (plants?.length === 0) return <p role="alert">No accessible plant in this selection.</p>;
  return (
    <div className="space-y-4">
      <PageHeader title="Incidents" subtitle={plants?.length === 1 ? plants[0].name : 'All plants'} />
      {isError && (
        <p role="alert">
          Incident count unavailable.{' '}
          <button onClick={() => void refetch()} className="underline">
            Retry
          </button>
        </p>
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="grid grid-cols-3 w-full h-auto rounded-lg">
          <TabsTrigger
            value="open"
            className="min-h-11 whitespace-normal gap-1 px-1 font-medium text-xs sm:text-sm"
          >
            <span>Open</span>
            {openIncidents.length > 0 && (
              <span className="text-3xs px-1.5 py-0.5 rounded-full bg-danger/15 text-danger font-bold">
                {openIncidents.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger
            value="report"
            className="min-h-11 whitespace-normal gap-1 px-1 font-medium text-xs sm:text-sm"
          >
            <span>Report incident</span>
          </TabsTrigger>
          <TabsTrigger
            value="history"
            className="min-h-11 whitespace-normal gap-1 px-1 font-medium text-xs sm:text-sm"
          >
            <span>History</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="open" className="mt-3">
          <OpenList />
        </TabsContent>
        <TabsContent value="report" className="mt-3">
          <ReportForm key={selectedPlantId ?? 'all'} initial={reportInitial} />
        </TabsContent>
        <TabsContent value="history" className="mt-3">
          <IncidentHistory onInvalidate={() => qc.invalidateQueries()} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
