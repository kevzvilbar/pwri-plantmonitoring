import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useIncidentScope } from './useIncidentsData';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Search } from 'lucide-react';
import { IncidentCard } from './IncidentCard';

const SEVERITIES = ['Low', 'Medium', 'High', 'Critical'] as const;

export function OpenList() {
  const { plantIds } = useIncidentScope();
  const [search, setSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState('all');

  const {
    data = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['incidents-open', plantIds],
    enabled: plantIds.length > 0,
    queryFn: async () => {
      let q = supabase
        .from('incidents')
        .select('*,plants(name)')
        .in('status', ['Open', 'InProgress'])
        .order('created_at', { ascending: false });
      q = q.in('plant_id', plantIds);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });

  const filtered = useMemo(() => {
    return data
      .filter((i: any) => {
        const matchSearch =
          !search ||
          i.what_description?.toLowerCase().includes(search.toLowerCase()) ||
          i.where_location?.toLowerCase().includes(search.toLowerCase()) ||
          i.incident_ref?.toLowerCase().includes(search.toLowerCase());
        const matchSev = severityFilter === 'all' || i.severity === severityFilter;
        return matchSearch && matchSev;
      })
      .sort(
        (a, b) =>
          SEVERITIES.indexOf(b.severity as (typeof SEVERITIES)[number]) -
          SEVERITIES.indexOf(a.severity as (typeof SEVERITIES)[number]),
      );
  }, [data, search, severityFilter]);

  if (isError)
    return (
      <p role="alert">
        Couldn’t load incidents.{' '}
        <button className="underline" onClick={() => void refetch()}>
          Retry
        </button>
      </p>
    );
  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 p-2 rounded-lg bg-card border border-border/80">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <Input
            type="text"
            aria-label="Search open incidents"
            placeholder="Search open incidents or ref #…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-11 pl-8 text-sm rounded-lg"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
          <Select value={severityFilter} onValueChange={setSeverityFilter}>
            <SelectTrigger className="h-8 text-2xs w-36">
              <SelectValue placeholder="Severity" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Severities</SelectItem>
              {SEVERITIES.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {isLoading && <p role="status">Loading open incidents…</p>}
      <div className="space-y-2.5">
        {filtered.map((i: any) => (
          <IncidentCard key={i.id} incident={i} />
        ))}
        {!filtered.length && !isLoading && (
          <Card className="p-8 text-center text-muted-foreground rounded-lg">
            <div className="text-sm font-medium text-foreground">
              {data.length
                ? 'No open incidents match these filters.'
                : 'No open incidents in this selection.'}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
