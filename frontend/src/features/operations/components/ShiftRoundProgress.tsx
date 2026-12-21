import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { RovingTabs } from '@/hooks/useRovingTabs';
import { useNow } from '@/hooks/useNow';
import { format } from 'date-fns';
import { ensureLocators, ensureWells } from '@/lib/referenceData';
import { cn } from '@/lib/utils';

export type OperationTabKey = 'locator' | 'well' | 'product' | 'blending' | 'power';

export interface ShiftRoundProgressProps {
  plantId: string | null;
  activeTab: string;
  tabs?: RovingTabs<OperationTabKey>;
  onSelectTab: (tab: OperationTabKey) => void;
}

export function ShiftRoundProgress({
  plantId,
  activeTab,
  tabs,
  onSelectTab,
}: ShiftRoundProgressProps) {
  const qc = useQueryClient();
  const todayDate = new Date(useNow());
  todayDate.setHours(0, 0, 0, 0);
  const startOfDayIso = todayDate.toISOString();
  const todayDateStr = format(todayDate, 'yyyy-MM-dd');

  // 1. Fetch Locator stats for today
  const { isLoading: locatorStatsLoading, isError: locatorStatsError, data: locatorStats = { total: 0, completed: 0 } } = useQuery({
    queryKey: ['shift-round-locator-stats', plantId, todayDateStr],
    queryFn: async () => {
      if (!plantId) return { total: 0, completed: 0 };
      // Phase 1 (FREE-PLAN-BUDGET-PLAN): total from the shared catalog cache.
      const locators = await ensureLocators(qc, [plantId]);

      const total = locators.length;
      if (total === 0) return { total: 0, completed: 0 };

      const { data: readings, error: readingsError } = await supabase
        .from('locator_readings')
        .select('locator_id')
        .eq('plant_id', plantId)
        .gte('reading_datetime', startOfDayIso);
      if (readingsError) throw readingsError;

      const uniqueLogged = new Set((readings ?? []).map((r) => r.locator_id)).size;
      return { total, completed: uniqueLogged };
    },
    enabled: Boolean(plantId),
    staleTime: 30_000,
  });

  // 2. Fetch Well stats for today
  const { isLoading: wellStatsLoading, isError: wellStatsError, data: wellStats = { total: 0, completed: 0 } } = useQuery({
    queryKey: ['shift-round-well-stats', plantId, todayDateStr],
    queryFn: async () => {
      if (!plantId) return { total: 0, completed: 0 };
      const wells = await ensureWells(qc, [plantId]);

      const total = wells.length;
      if (total === 0) return { total: 0, completed: 0 };

      const { data: readings, error: readingsError } = await supabase
        .from('well_readings')
        .select('well_id')
        .eq('plant_id', plantId)
        .gte('reading_datetime', startOfDayIso);
      if (readingsError) throw readingsError;

      const uniqueLogged = new Set((readings ?? []).map((r) => r.well_id)).size;
      return { total, completed: uniqueLogged };
    },
    enabled: Boolean(plantId),
    staleTime: 30_000,
  });

  // 3. Fetch Product meter stats for today
  const { isLoading: productStatsLoading, isError: productStatsError, data: productStats = { total: 0, completed: 0 } } = useQuery({
    queryKey: ['shift-round-product-stats', plantId, todayDateStr],
    queryFn: async () => {
      if (!plantId) return { total: 0, completed: 0 };
      const { data: meters, error: metersError } = await supabase
        .from('product_meters')
        .select('id')
        .eq('plant_id', plantId);
      if (metersError) throw metersError;

      const total = meters?.length ?? 0;
      if (total === 0) return { total: 0, completed: 0 };

      const { data: readings, error: readingsError } = await supabase
        .from('product_meter_readings')
        .select('meter_id')
        .eq('plant_id', plantId)
        .gte('reading_datetime', startOfDayIso);
      if (readingsError) throw readingsError;

      const uniqueLogged = new Set((readings ?? []).map((r) => r.meter_id)).size;
      return { total, completed: uniqueLogged };
    },
    enabled: Boolean(plantId),
    staleTime: 30_000,
  });

  // 4. Fetch Blending log presence for today
  const { isLoading: blendingDoneLoading, isError: blendingDoneError, data: blendingDone = false } = useQuery({
    queryKey: ['shift-round-blending-stats', plantId, todayDateStr],
    queryFn: async () => {
      if (!plantId) return false;
      const { data, error: resultError } = await supabase
        .from('blending_events')
        .select('id')
        .eq('plant_id', plantId)
        .gte('event_date', todayDateStr)
        .limit(1);
      if (resultError) throw resultError;
      return Boolean(data && data.length > 0);
    },
    enabled: Boolean(plantId),
    staleTime: 30_000,
  });

  // 5. Fetch Power log presence for today
  const { isLoading: powerDoneLoading, isError: powerDoneError, data: powerDone = false } = useQuery({
    queryKey: ['shift-round-power-stats', plantId, todayDateStr],
    queryFn: async () => {
      if (!plantId) return false;
      const { data, error: resultError } = await supabase
        .from('power_readings')
        .select('id')
        .eq('plant_id', plantId)
        .gte('reading_datetime', startOfDayIso)
        .limit(1);
      if (resultError) throw resultError;
      return Boolean(data && data.length > 0);
    },
    enabled: Boolean(plantId),
    staleTime: 30_000,
  });

  const steps = [
    {
      key: 'locator' as const,
      label: 'Locators',
      done: locatorStats.total > 0 ? locatorStats.completed >= locatorStats.total : false,
      detail: locatorStats.total > 0 ? `${locatorStats.completed}/${locatorStats.total}` : 'No assets',
    },
    {
      key: 'well' as const,
      label: 'Wells',
      done: wellStats.total > 0 ? wellStats.completed >= wellStats.total : false,
      detail: wellStats.total > 0 ? `${wellStats.completed}/${wellStats.total}` : 'No assets',
    },
    {
      key: 'product' as const,
      label: 'Product',
      done: productStats.total > 0 ? productStats.completed >= productStats.total : false,
      detail: productStats.total > 0 ? `${productStats.completed}/${productStats.total}` : 'No assets',
    },
    {
      key: 'blending' as const,
      label: 'Blending',
      done: blendingDone,
      detail: blendingDone ? 'Logged' : 'Pending',
    },
    {
      key: 'power' as const,
      label: 'Power',
      done: powerDone,
      detail: powerDone ? 'Logged' : 'Pending',
    },
  ];

  const loading = locatorStatsLoading || wellStatsLoading || productStatsLoading || blendingDoneLoading || powerDoneLoading;
  const failed = locatorStatsError || wellStatsError || productStatsError || blendingDoneError || powerDoneError;
  const assigned = steps.filter(step => step.detail !== 'No assets');
  const completed = assigned.filter(step => step.done).length;
  const next = assigned.find(step => !step.done);
  const ready = plantId && !loading && !failed;

  return (
    <section aria-label="Daily progress" className="space-y-2">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 text-sm">
        <p className="tabular-nums text-muted-foreground" role="status">
          {!plantId ? 'Select a plant to view today’s checks.' : failed ? 'Daily progress unavailable'
            : loading ? 'Checking today’s readings…' : completed + ' of ' + assigned.length + ' sections logged today'}
        </p>
        {ready && next && next.key !== activeTab && (
          <button type="button" className="min-h-11 font-medium text-primary hover:underline"
            onClick={() => onSelectTab(next.key)}>Continue with {next.label}</button>
        )}
      </div>
      <div {...tabs?.tablistProps} aria-label="Reading type"
        className="grid grid-cols-2 gap-1 rounded-lg border bg-card p-1 sm:grid-cols-5">
        {steps.map(step => {
          const active = activeTab === step.key;
          return (
            <button key={step.key} {...tabs?.tabProps(step.key)} type="button"
              onClick={() => onSelectTab(step.key)}
              className={cn('flex min-h-12 flex-wrap items-center justify-between gap-x-2 rounded-md px-3 py-2 text-sm tabular-nums',
                active ? 'bg-primary/10 text-primary ring-1 ring-inset ring-primary/40' : 'hover:bg-muted')}>
              <span className="font-medium">{step.label}</span>
              {ready && <span className="text-xs text-muted-foreground">{step.detail}</span>}
            </button>
          );
        })}
      </div>
    </section>
  );
}
