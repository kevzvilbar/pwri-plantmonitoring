import { useEffect, useMemo, useState } from 'react';
import { format, subDays } from 'date-fns';
import {
  Calendar,
  Clock,
  Download,
  FileSpreadsheet,
  Layers,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useVisiblePlants } from '@/hooks/useVisiblePlants';
import { useROTrainsForPlant } from '@/hooks/useROTrains';
import { friendlyError } from '@/lib/supabaseErrors';
import { cn } from '@/lib/utils';
import type { DowntimeExportGranularity } from '../lib/downtimeExport';
import {
  exportROPlantLogs,
  formatTrainLabel,
  type DowntimeSourceScope,
  type ROPlantExportDataset,
  type ROPlantExportTrainOption,
} from '../lib/roPlantLogsExport';

export interface ExportROPlantLogsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultPlantId?: string | null;
  defaultDateFrom?: string;
  defaultDateTo?: string;
}

const PRESETS = [
  { label: '7D', days: 7 },
  { label: '30D', days: 30 },
  { label: '90D', days: 90 },
  { label: '1Y', days: 365 },
] as const;

const DATASET_OPTIONS: ReadonlyArray<{
  id: ROPlantExportDataset;
  label: string;
  description: string;
}> = [
  {
    id: 'ro_train_logs',
    label: 'RO Train Logs',
    description: 'Hourly meters, flows, pressures, TDS, pH, temperature, turbidity & power',
  },
  {
    id: 'pretreatment_logs',
    label: 'Pre-Treatment Logs',
    description: 'AFM/MMF ΔP & backwash meters, boosters, filter housings & replacements',
  },
  {
    id: 'downtime_logs',
    label: 'RO Downtime Logs',
    description: 'Confirmed offline/maintenance spans and missing-hour reason logs',
  },
  {
    id: 'cip_logs',
    label: 'CIP Logs',
    description: 'Clean-in-place run records with chemical quantities and remarks',
  },
];

const DEFAULT_DATASETS: ReadonlyArray<ROPlantExportDataset> = [
  'ro_train_logs',
  'pretreatment_logs',
  'downtime_logs',
];

export function ExportROPlantLogsDialog({
  open,
  onOpenChange,
  defaultPlantId,
  defaultDateFrom,
  defaultDateTo,
}: ExportROPlantLogsDialogProps) {
  const { plants } = useVisiblePlants();
  const todayStr = format(new Date(), 'yyyy-MM-dd');

  const [plantId, setPlantId] = useState<string>('');
  const [selectedTrainId, setSelectedTrainId] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState<string>(() => defaultDateFrom ?? format(subDays(new Date(), 30), 'yyyy-MM-dd'));
  const [dateTo, setDateTo] = useState<string>(() => defaultDateTo ?? todayStr);
  const [activePreset, setActivePreset] = useState<number | null>(defaultDateFrom || defaultDateTo ? null : 30);
  const [selectedDatasets, setSelectedDatasets] = useState<Set<ROPlantExportDataset>>(
    () => new Set(DEFAULT_DATASETS),
  );
  const [downtimeGranularity, setDowntimeGranularity] = useState<DowntimeExportGranularity>('event');
  const [downtimeSourceScope, setDowntimeSourceScope] = useState<DowntimeSourceScope>('both');
  const [progressLabel, setProgressLabel] = useState<string>('');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const validDefault =
      defaultPlantId && plants.some((p) => p.id === defaultPlantId)
        ? defaultPlantId
        : (plants[0]?.id ?? '');
    setPlantId(validDefault);
    setSelectedTrainId('all');
    if (defaultDateFrom) setDateFrom(defaultDateFrom);
    if (defaultDateTo) setDateTo(defaultDateTo);
    setProgressLabel('');
  }, [open, defaultPlantId, defaultDateFrom, defaultDateTo, plants]);

  const { data: trainsRaw, isLoading: trainsLoading } = useROTrainsForPlant(plantId || undefined);
  const sortedTrains = useMemo<ROPlantExportTrainOption[]>(() => {
    const list = (trainsRaw ?? []) as ROPlantExportTrainOption[];
    return [...list].sort((a, b) => (Number(a.train_number) || 0) - (Number(b.train_number) || 0));
  }, [trainsRaw]);

  const selectedPlantName = useMemo(
    () => plants.find((p) => p.id === plantId)?.name ?? 'Plant',
    [plants, plantId],
  );

  const toggleDataset = (id: ROPlantExportDataset) => {
    setSelectedDatasets((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const applyPreset = (days: number) => {
    setDateFrom(format(subDays(new Date(), days), 'yyyy-MM-dd'));
    setDateTo(format(new Date(), 'yyyy-MM-dd'));
    setActivePreset(days);
  };

  const handleExport = async () => {
    if (!plantId) {
      toast.error('Select a plant first.');
      return;
    }
    if (!dateFrom || !dateTo || dateFrom > dateTo) {
      toast.error('Enter a valid date range.');
      return;
    }
    if (selectedDatasets.size === 0) {
      toast.error('Select at least one dataset to extract.');
      return;
    }
    if (!sortedTrains.length) {
      toast.error('No RO trains found for this plant.');
      return;
    }

    setExporting(true);
    setProgressLabel('Preparing export…');
    try {
      const result = await exportROPlantLogs({
        plantId,
        plantName: selectedPlantName,
        trains: sortedTrains,
        selectedTrainId,
        dateFrom,
        dateTo,
        datasets: selectedDatasets,
        downtimeGranularity,
        downtimeSourceScope,
        onProgress: setProgressLabel,
      });

      if (result.filesDownloaded === 0) {
        toast.info('No matching RO logs or downtime records found for the selected range.');
        return;
      }

      const summaryParts: string[] = [];
      if (result.counts.roLogs > 0) summaryParts.push(`${result.counts.roLogs.toLocaleString()} RO`);
      if (result.counts.pretreatLogs > 0) summaryParts.push(`${result.counts.pretreatLogs.toLocaleString()} pre-treat`);
      if (result.counts.downtimeRows > 0) summaryParts.push(`${result.counts.downtimeRows.toLocaleString()} downtime`);
      if (result.counts.cipLogs > 0) summaryParts.push(`${result.counts.cipLogs.toLocaleString()} CIP`);

      toast.success(
        `Downloaded ${result.filesDownloaded} CSV file${result.filesDownloaded === 1 ? '' : 's'} for ${selectedPlantName}${
          summaryParts.length ? ` (${summaryParts.join(', ')} rows)` : ''
        }`,
      );
      onOpenChange(false);
    } catch (err) {
      toast.error(friendlyError(err) ?? 'Failed to extract RO logs.');
    } finally {
      setExporting(false);
      setProgressLabel('');
    }
  };

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      className="sm:max-w-lg"
      title={
        <span className="flex items-center gap-2">
          <FileSpreadsheet className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
          <span>Extract RO Logs &amp; Downtime</span>
        </span>
      }
      description="Download complete RO operational logs and downtime records for a selected plant and date range."
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 w-full">
          <span className="text-xs text-muted-foreground min-h-4">
            {exporting ? progressLabel : `${selectedDatasets.size} CSV dataset${selectedDatasets.size === 1 ? '' : 's'} selected`}
          </span>
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={exporting}
              className="min-h-10"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => void handleExport()}
              disabled={exporting || !plantId || selectedDatasets.size === 0}
              aria-busy={exporting}
              className="min-h-10 gap-1.5"
            >
              {exporting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>Extracting…</span>
                </>
              ) : (
                <>
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Download Selected CSVs</span>
                </>
              )}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4 py-1">
        {/* Plant & Train Scope */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="ro-extract-plant" className="text-xs font-medium">
              Plant Facility
            </Label>
            <Select
              value={plantId}
              onValueChange={(v) => {
                setPlantId(v);
                setSelectedTrainId('all');
              }}
            >
              <SelectTrigger id="ro-extract-plant" className="h-10 text-xs">
                <SelectValue placeholder="Select plant" />
              </SelectTrigger>
              <SelectContent>
                {plants.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ro-extract-train" className="text-xs font-medium">
              Train Scope
            </Label>
            <Select
              value={selectedTrainId}
              onValueChange={setSelectedTrainId}
              disabled={!plantId || trainsLoading}
            >
              <SelectTrigger id="ro-extract-train" className="h-10 text-xs">
                <SelectValue placeholder={trainsLoading ? 'Loading…' : 'All trains'} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Trains ({sortedTrains.length})</SelectItem>
                {sortedTrains.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {formatTrainLabel(t)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Date Range */}
        <div className="space-y-2" role="group" aria-labelledby="ro-extract-range-heading">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span id="ro-extract-range-heading" className="text-xs font-medium flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
              <span>Date Range</span>
            </span>
            <div className="flex items-center gap-1">
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => applyPreset(p.days)}
                  className={cn(
                    'px-2 py-1 rounded text-xs font-medium border transition-colors',
                    activePreset === p.days
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-muted/40 text-muted-foreground border-border hover:text-foreground',
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <Label htmlFor="ro-extract-from" className="text-xs text-muted-foreground">
                From
              </Label>
              <Input
                id="ro-extract-from"
                type="date"
                value={dateFrom}
                max={dateTo}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setActivePreset(null);
                }}
                className="h-10 text-xs tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ro-extract-to" className="text-xs text-muted-foreground">
                To
              </Label>
              <Input
                id="ro-extract-to"
                type="date"
                value={dateTo}
                min={dateFrom}
                max={todayStr}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setActivePreset(null);
                }}
                className="h-10 text-xs tabular-nums"
              />
            </div>
          </div>
        </div>

        {/* Datasets Checkboxes */}
        <div className="space-y-2" role="group" aria-labelledby="ro-extract-datasets-heading">
          <span id="ro-extract-datasets-heading" className="block text-xs font-medium">
            Logs to Extract
          </span>
          <div className="grid grid-cols-1 gap-2">
            {DATASET_OPTIONS.map((opt) => {
              const checked = selectedDatasets.has(opt.id);
              const checkboxId = `ro-extract-ds-${opt.id}`;
              return (
                <div
                  key={opt.id}
                  className={cn(
                    'flex items-start gap-2.5 rounded-lg border p-2.5 transition-colors',
                    checked ? 'border-primary/60 bg-primary/5' : 'border-border bg-card',
                  )}
                >
                  <Checkbox
                    id={checkboxId}
                    checked={checked}
                    onCheckedChange={() => toggleDataset(opt.id)}
                    className="mt-0.5 shrink-0"
                  />
                  <Label htmlFor={checkboxId} className="cursor-pointer space-y-0.5 leading-snug">
                    <span className="block text-xs font-semibold text-foreground">{opt.label}</span>
                    <span className="block text-xs font-normal text-muted-foreground">
                      {opt.description}
                    </span>
                  </Label>
                </div>
              );
            })}
          </div>
        </div>

        {/* Downtime Options */}
        {selectedDatasets.has('downtime_logs') && (
          <div className="rounded-lg border bg-muted/20 p-3 space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="ro-extract-dt-source" className="text-xs font-medium">
                Downtime Log Source
              </Label>
              <Select
                value={downtimeSourceScope}
                onValueChange={(v) => setDowntimeSourceScope(v as DowntimeSourceScope)}
              >
                <SelectTrigger id="ro-extract-dt-source" className="h-9 text-xs bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="both">RO Train + Pre-Treatment (Combined)</SelectItem>
                  <SelectItem value="ro_train_readings">RO Train Readings only</SelectItem>
                  <SelectItem value="ro_pretreatment_readings">Pre-Treatment Readings only</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5" role="group" aria-labelledby="ro-extract-dt-format-heading">
              <span id="ro-extract-dt-format-heading" className="block text-xs font-medium">
                Downtime CSV Row Format
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDowntimeGranularity('event')}
                  className={cn(
                    'flex flex-col items-start gap-0.5 rounded-md border p-2 text-left transition-colors bg-background',
                    downtimeGranularity === 'event'
                      ? 'border-primary bg-primary/5 text-foreground'
                      : 'border-border text-muted-foreground hover:text-foreground',
                  )}
                >
                  <span className="flex items-center gap-1.5 text-xs font-semibold">
                    <Layers className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                    <span>Per Event</span>
                  </span>
                  <span className="text-2xs text-muted-foreground">One row per offline span or gap</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDowntimeGranularity('hourly')}
                  className={cn(
                    'flex flex-col items-start gap-0.5 rounded-md border p-2 text-left transition-colors bg-background',
                    downtimeGranularity === 'hourly'
                      ? 'border-primary bg-primary/5 text-foreground'
                      : 'border-border text-muted-foreground hover:text-foreground',
                  )}
                >
                  <span className="flex items-center gap-1.5 text-xs font-semibold">
                    <Clock className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                    <span>Hour-by-Hour</span>
                  </span>
                  <span className="text-2xs text-muted-foreground">One row per affected hour</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </ResponsiveDialog>
  );
}
