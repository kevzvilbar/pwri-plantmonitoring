import { ModuleTabs } from '@/components/ModuleTabs';
/**
 * Compliance.tsx — Compliance & Regulatory Radar page orchestrator.
 *
 * The actual logic lives in:
 *   ./compliance/types.ts          — types, utils, Supabase functions
 *   ./compliance/components/       — UI subcomponents
 */

import { useEffect, useState, useCallback, useRef } from 'react';
import { useUrlTab } from '@/hooks/useUrlTab';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/PageHeader';
import { Loader2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { friendlyError } from '@/lib/supabaseErrors';
import { usePermission } from '@/hooks/usePermission';
import { useVisiblePlants } from '@/hooks/useVisiblePlants';
import { useAppStore } from '@/store/appStore';
import { downloadCSV } from '@/shared/csv';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent } from '@/components/ui/tabs';

import { loadThresholds, persistThresholds, fetchPlantMetrics, fetchChemDaysOfSupply, fetchPreviousPeriodMetrics, computeViolations, useFleetCompliance, scoreLabel } from '../types';
import type { Thresholds, DailyRow, ChemSupply, EvalResult } from '../types';

import { StatusTab } from '../components/StatusTab';
import { FleetMatrix } from '../components/FleetMatrix';
import { ThresholdEditor } from '../components/ThresholdEditor';
import { WhatIfSimulator } from '../components/WhatIfSimulator';

const COMPLIANCE_TABS = ['status', 'fleet', 'thresholds', 'whatif'] as const;

export default function CompliancePage() {
  const { plants, isLoading: loadingPlants, needsAssignment } = useVisiblePlants();
  const { selectedPlantId, setSelectedPlantId } = useAppStore();
  const plantId = plants.find(p => p.id === selectedPlantId)?.id ?? (selectedPlantId ? '' : plants[0]?.id ?? '');
  const [days, setDays]         = useState<number>(7);
  const [scope, setScope]       = useState<'global' | 'plant'>('plant');
  const [editing, setEditing]   = useState(false);
  const canEditThresholds = usePermission('compliance', 'edit');
  const [local, setLocal]       = useState<Thresholds | null>(null);
  const [saving, setSaving]     = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [result, setResult]     = useState<EvalResult | null>(null);
  const [overrideMetrics, setOverrideMetrics] = useState<Record<string, string>>({});
  const [complianceTab, setComplianceTab] = useUrlTab('tab', COMPLIANCE_TABS, 'status');
  const [dailyRows, setDailyRows]           = useState<DailyRow[]>([]);
  const [prevMetrics, setPrevMetrics]       = useState<Record<string, number | undefined>>({});
  const [previewMetrics, setPreviewMetrics] = useState<Record<string, number | undefined> | null>(null);

  const [whatIfViolations, setWhatIfViolations] = useState<ReturnType<typeof computeViolations> | null>(null);
  const [chemSupply, setChemSupply]         = useState<ChemSupply[]>([]);

  const { data: fleetSummaries = [], isLoading: fleetLoading, refetch: refetchFleet } = useFleetCompliance(plants, days);
  const queryClient = useQueryClient();

  const evaluationId = useRef(0);
  const [evaluationError, setEvaluationError] = useState(false);
  useEffect(() => {
    setEditing(false);
    setLocal(null);
    setOverrideMetrics({});
  }, [plantId, scope]);

  const thresholdScope = scope === 'plant' && plantId ? plantId : 'global';

  const { data: thData, refetch: refetchThresholds } = useQuery({
    queryKey: ['thresholds', thresholdScope],
    queryFn:  async () => {
      const thresholds = await loadThresholds(thresholdScope);
      return { scope: thresholdScope, thresholds };
    },
    retry: false,
  });

  useEffect(() => {
    if (thData?.thresholds && !editing) setLocal(thData.thresholds);
  }, [thData, editing, plantId]);

  // Status and simulation share one fetch for the same plant and period.
  // Real-time what-if simulations
  useEffect(() => {
    if (!local) return;
    const hasAnyOverride = Object.values(overrideMetrics).some((v) => v !== '');
    if (!hasAnyOverride) { setWhatIfViolations(null); return; }

    const merged: Record<string, number | undefined> = { ...(previewMetrics ?? {}) };
    for (const [k, v] of Object.entries(overrideMetrics)) {
      const n = parseFloat(v);
      if (!Number.isNaN(n)) merged[k] = n;
    }
    setWhatIfViolations(computeViolations(merged, local, chemSupply));
  }, [overrideMetrics, previewMetrics, local, chemSupply]);

  // Evaluate current plant
  const runEvaluate = useCallback(async () => {
    if (!plantId || plantId === 'global') return;
    const id = ++evaluationId.current;
    setEvaluating(true);

    setEvaluationError(false);
    setResult(null);
    setPreviewMetrics(null);
    setChemSupply([]);
    try {
      const scope_label = plants.find(p => p.id === plantId)?.name;
      const [fetched, chemFetched] = await Promise.all([
        fetchPlantMetrics(plantId, days),
        fetchChemDaysOfSupply(plantId),
      ]);
      const metrics = { ...fetched.metrics };
      const rows    = fetched.rows;
      const chem    = chemFetched;

      const prev = await fetchPreviousPeriodMetrics(plantId, days);
      const thresholds = await loadThresholds(thresholdScope);
      if (id !== evaluationId.current) return;
      setPrevMetrics(prev);
      setDailyRows(rows);
      setPreviewMetrics(metrics);
      setChemSupply(chem);

      const violations = computeViolations(metrics, thresholds, chem);

      setResult({ scope: thresholdScope, scope_label, evaluated_at: new Date().toISOString(), violations, thresholds });
    } catch {
      if (id === evaluationId.current) setEvaluationError(true);
    } finally {
      if (id === evaluationId.current) {
        setEvaluating(false);

      }
    }
  }, [plantId, days, plants, thresholdScope]);

  useEffect(() => {
    if (plantId && plantId !== 'global') {
      runEvaluate();
    }
    return () => { evaluationId.current++; };
  }, [plantId, days, runEvaluate]);

  // Save thresholds
  const saveThresholds = useCallback(async () => {
    if (!local || !canEditThresholds || saving) return;
    setSaving(true);
    try {
      await persistThresholds(thresholdScope, local);
      await queryClient.invalidateQueries({ queryKey: ['thresholds'] });
      toast.success('Thresholds saved successfully.');
      setEditing(false);
      refetchThresholds();
      refetchFleet();
      runEvaluate();
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setSaving(false);
    }
  }, [local, thresholdScope, queryClient, refetchThresholds, refetchFleet, runEvaluate]);

  const totalCriticalViolations = fleetSummaries.reduce(
    (sum, p) => sum + p.violations.filter((v) => v.severity === 'high').length, 0,
  );

  const incomplete = fleetSummaries.some(p => p.score === null);
  const exportComplianceCsv = () => {
    if (incomplete || fleetLoading || !fleetSummaries.length) return;
    const rowsData = fleetSummaries.map((p) => {
      const highCount = p.violations.filter((v) => v.severity === 'high').length;
      const medCount = p.violations.filter((v) => v.severity === 'medium').length;
      const lowCount = p.violations.filter((v) => v.severity === 'low').length;
      const chemLow = p.violations.filter((v) => v.code === 'CHEM_LOW').map((v) => `${v.metric} (${v.value}d)`).join('; ') || 'Normal';
      const turbVal = p.metrics.product_turbidity ?? p.metrics.raw_turbidity;
      return {
        'Facility Name': p.plantName,
        'Compliance Score %': `${p.score}%`,
        'Rating Tier': p.score === null ? 'Unavailable' : scoreLabel(p.score),
        'Total Violations': p.violations.length,
        'Critical (High)': highCount,
        'Medium Violations': medCount,
        'Low Violations': lowCount,
        'NRW %': p.metrics.nrw_pct !== undefined ? `${p.metrics.nrw_pct.toFixed(1)}%` : '—',
        'Permeate TDS (ppm)': p.metrics.permeate_tds !== undefined ? p.metrics.permeate_tds.toFixed(1) : '—',
        'Permeate pH': p.metrics.permeate_ph !== undefined ? p.metrics.permeate_ph.toFixed(2) : '—',
        'Product Turbidity (NTU)': turbVal !== undefined ? turbVal.toFixed(2) : '—',
        'Differential Pressure (psi)': p.metrics.dp_psi !== undefined ? p.metrics.dp_psi.toFixed(1) : '—',
        'Recovery %': p.metrics.recovery_pct !== undefined ? `${p.metrics.recovery_pct.toFixed(1)}%` : '—',
        'Downtime (hrs/day)': p.metrics.downtime_hrs !== undefined ? p.metrics.downtime_hrs.toFixed(1) : '—',
        'Chemical Supply Alert': chemLow,
        'Audit Date': new Date().toISOString().slice(0, 10),
      };
    });

    downloadCSV(`compliance_audit_matrix_${days}d_${new Date().toISOString().slice(0, 10)}.csv`, rowsData);
    toast.success('Compliance audit matrix exported successfully.');
  };

  const handleSelectPlant = (id: string) => {
    if (!plants.some(p => p.id === id)) return;
    setScope('plant');
    setSelectedPlantId(id);
    setComplianceTab('status');
  };

  if (loadingPlants) return <p role="status">Loading plants…</p>;
  if (!plantId) return <p role="alert">{needsAssignment ? 'No plants assigned.' : 'No accessible plant selected.'}
    {!!plants.length && <button className="ml-2 underline" onClick={() => setSelectedPlantId(null)}>Clear selection</button>}</p>;
  return (
    <div className="space-y-4">
      <PageHeader title="Compliance" subtitle={plants.find(p => p.id === plantId)?.name} actions={
        <Button variant="outline" disabled={incomplete || fleetLoading || !fleetSummaries.length}
          onClick={exportComplianceCsv}>Export all plants (CSV)</Button>} />
      {incomplete && <p role="status" className="text-sm text-warn-text">Export unavailable until every plant has a score. <button className="underline" onClick={() => void refetchFleet()}>Retry</button></p>}
      {days > 14 && <p className="text-sm text-muted-foreground">The {days}-day window uses up to 14 recent daily summaries per plant.</p>}

      {/* Controls Card */}
      <Card className="p-3 bg-muted/20 border-border/70">
        <div className="grid gap-2.5 md:grid-cols-[140px_1fr_140px_auto] items-end">
          <div>
            <Label htmlFor="compliance-scope" className="text-xs font-semibold">Thresholds</Label>
            <Select value={scope} disabled={editing || saving} onValueChange={(v) => setScope(v as 'global' | 'plant')}>
              <SelectTrigger className="mt-1 h-11 bg-background" id="compliance-scope"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="plant">Plant limits</SelectItem>
                <SelectItem value="global">Global limits</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="compliance-plant" className="text-xs font-semibold">Plant</Label>
            <Select value={plantId} onValueChange={(v) => { setSelectedPlantId(v); }} disabled={editing || saving}>
              <SelectTrigger className="mt-1 h-11 bg-background" id="compliance-plant"><SelectValue placeholder="Pick plant…" /></SelectTrigger>
              <SelectContent>
                {(plants ?? []).map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="compliance-window-days" className="text-xs font-semibold">Period</Label>
            <Select value={String(days)} onValueChange={(v) => setDays(Number(v))}>
              <SelectTrigger className="mt-1 h-11 bg-background" id="compliance-window-days"><SelectValue /></SelectTrigger>
              <SelectContent>
                {[1, 7, 14, 30, 90].map((d) => (
                  <SelectItem key={d} value={String(d)}>{d === 90 ? '90d (Quarterly)' : `${d}d`}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="h-11 font-medium bg-background" disabled={evaluating} onClick={() => { void runEvaluate(); void refetchFleet(); }}>
              {evaluating
                ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                : <RefreshCw className="h-3.5 w-3.5 mr-1" />}
              Refresh
            </Button>
          </div>
        </div>
      </Card>

      {/* Tabs */}
      <Tabs value={complianceTab} onValueChange={setComplianceTab}>
        <ModuleTabs label="Compliance" items={[
          { value: 'status', label: 'Plant status' },
          { value: 'fleet', label: 'All plants', count: totalCriticalViolations },
          { value: 'thresholds', label: 'Thresholds' },
          { value: 'whatif', label: 'What if', count: whatIfViolations?.length },
        ]} />

        <TabsContent value="status" className="mt-4 space-y-4">
          {evaluationError ? <p role="alert">Couldn’t load compliance readings. <button className="underline" onClick={runEvaluate}>Retry</button></p>
            : result && !dailyRows.length ? <p role="status">No daily summaries for this period. Select a different period to evaluate this plant.</p>
            : <StatusTab
            result={result}
            evaluating={evaluating}
            dailyRows={dailyRows}
            previewMetrics={previewMetrics}
            prevMetrics={prevMetrics}
            chemSupply={chemSupply}
            days={days}
          />}
        </TabsContent>

        <TabsContent value="fleet" className="mt-4">
          <FleetMatrix
            fleetSummaries={fleetSummaries}
            fleetLoading={fleetLoading}
            days={days}
            onRefetch={() => refetchFleet()}
            onSelectPlant={handleSelectPlant}
          />
        </TabsContent>

        <TabsContent value="thresholds" className="mt-4">
          <ThresholdEditor
            local={local}
            editing={editing}
            saving={saving}
            canEdit={canEditThresholds}
            thresholdScope={thresholdScope}
            plants={plants}
            onLocalChange={setLocal}
            onScopeChange={(val) => {
              if (val === 'global') {
                setScope('global');

              } else {
                setScope('plant');
                setSelectedPlantId(val);
              }
              setEditing(false);
            }}
            onStartEdit={() => setEditing(true)}
            onCancelEdit={() => { setEditing(false); if (thData) setLocal(thData.thresholds); }}
            onSave={saveThresholds}
          />
        </TabsContent>

        <TabsContent value="whatif" className="mt-4 space-y-4">
          <WhatIfSimulator
            overrideMetrics={overrideMetrics}
            previewMetrics={previewMetrics}
            whatIfViolations={whatIfViolations}
            local={local}
            onOverrideChange={(k, v) => setOverrideMetrics((m) => ({ ...m, [k]: v }))}
            onClear={() => { setOverrideMetrics({}); setWhatIfViolations(null); }}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
