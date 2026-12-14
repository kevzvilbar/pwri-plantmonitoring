import { useMemo, useState } from 'react';
import { format, subDays } from 'date-fns';
import { Calendar, Clock, Download, Layers, Loader2, PowerOff } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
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
import { supabase } from '@/integrations/supabase/client';
import { friendlyError } from '@/lib/supabaseErrors';
import { cn } from '@/lib/utils';
import {
  buildTrainDowntimeRecords,
  downloadDowntimeCSV,
  expandRecordsToHourly,
  type DowntimeExportGranularity,
  type DowntimeExportRecord,
  type GapReasonExportInput,
  type OfflineReadingExportInput,
} from '../lib/downtimeExport';
import type { TrainStatusRow } from '../lib/trainStatusTimeline';

export interface ExportDowntimeTrainOption {
  id: string;
  train_number: number | string;
  name?: string | null;
}

export interface ExportDowntimeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plantId: string;
  plantName: string;
  trains: ExportDowntimeTrainOption[];
}

type SourceTableOption = 'ro_train_readings' | 'ro_pretreatment_readings';

interface PaginatedReadingRow extends OfflineReadingExportInput {
  train_id: string;
}

interface StatusLogQueryRow extends TrainStatusRow {
  train_id: string;
}

interface GapReasonQueryRow extends GapReasonExportInput {
  train_id: string;
}

const PAGE_SIZE = 1000;
const MAX_PAGES = 50;

const PRESETS = [
  { label: '7D', days: 7 },
  { label: '30D', days: 30 },
  { label: '90D', days: 90 },
] as const;

function nextDayIsoStart(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const next = new Date(y, m - 1, d + 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}T00:00:00`;
}

function formatTrainLabel(t: ExportDowntimeTrainOption): string {
  return `Train ${t.train_number}${t.name ? ` · ${t.name}` : ''}`;
}

async function fetchAllTrainReadings(
  sourceTable: SourceTableOption,
  trainIds: string[],
  startIso: string,
  endIso: string,
): Promise<PaginatedReadingRow[]> {
  if (!trainIds.length) return [];

  const selectCols =
    sourceTable === 'ro_train_readings'
      ? 'id,train_id,reading_datetime,recorded_by,incomplete_reason,feed_flow,permeate_flow,reject_flow,feed_pressure_psi,reject_pressure_psi,feed_tds,permeate_tds,is_meter_replacement'
      : 'id,train_id,reading_datetime,recorded_by,incomplete_reason,hpp_target_pressure_psi,bag_filters_changed,afm_units,mmf_readings,booster_pumps,filter_housings,cartridge_filter_housings';

  const allRows: PaginatedReadingRow[] = [];

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const fromIdx = page * PAGE_SIZE;
    const toIdx = fromIdx + PAGE_SIZE - 1;

    const { data, error } = await supabase
      .from(sourceTable)
      .select(selectCols)
      .in('train_id', trainIds)
      .gte('reading_datetime', startIso)
      .lt('reading_datetime', endIso)
      .order('reading_datetime', { ascending: true })
      .range(fromIdx, toIdx)
      .returns<PaginatedReadingRow[]>();

    if (error) throw error;
    const batch = data ?? [];
    allRows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }

  return allRows;
}

export function ExportDowntimeDialog({
  open,
  onOpenChange,
  plantId,
  plantName,
  trains,
}: ExportDowntimeDialogProps) {
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const [dateFrom, setDateFrom] = useState(() => format(subDays(new Date(), 30), 'yyyy-MM-dd'));
  const [dateTo, setDateTo] = useState(todayStr);
  const [activePreset, setActivePreset] = useState<number | null>(30);
  const [selectedTrainId, setSelectedTrainId] = useState<string>('all');
  const [sourceTable, setSourceTable] = useState<SourceTableOption>('ro_train_readings');
  const [granularity, setGranularity] = useState<DowntimeExportGranularity>('event');
  const [exporting, setExporting] = useState(false);

  const sortedTrains = useMemo(
    () => [...trains].sort((a, b) => (Number(a.train_number) || 0) - (Number(b.train_number) || 0)),
    [trains],
  );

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
      toast.error('Please enter a valid date range.');
      return;
    }

    const targetTrains =
      selectedTrainId === 'all'
        ? sortedTrains
        : sortedTrains.filter((t) => t.id === selectedTrainId);

    if (!targetTrains.length) {
      toast.error('No RO trains selected for export.');
      return;
    }

    const targetTrainIds = targetTrains.map((t) => t.id);
    const startIso = `${dateFrom}T00:00:00`;
    const endIso = nextDayIsoStart(dateTo);
    const rangeStart = new Date(startIso);
    const rangeEnd = new Date(endIso);

    setExporting(true);
    try {
      const [readings, statusRes, gapRes] = await Promise.all([
        fetchAllTrainReadings(sourceTable, targetTrainIds, startIso, endIso),
        supabase
          .from('train_status_log')
          .select('train_id,status,reason,confirmed_at,confirmed_by')
          .in('train_id', targetTrainIds)
          .order('confirmed_at', { ascending: true })
          .returns<StatusLogQueryRow[]>(),
        supabase
          .from('ro_train_data_gaps')
          .select('train_id,source_table,gap_start_at,reason_category,reason_detail,logged_by')
          .in('train_id', targetTrainIds)
          .eq('source_table', sourceTable)
          .returns<GapReasonQueryRow[]>(),
      ]);

      if (statusRes.error) throw statusRes.error;
      if (gapRes.error) throw gapRes.error;

      const statusRows = statusRes.data ?? [];
      const gapRows = gapRes.data ?? [];

      // Collect all distinct operator UIDs to resolve display names in a single query
      const uids = new Set<string>();
      for (const s of statusRows) {
        if (s.confirmed_by) uids.add(s.confirmed_by);
      }
      for (const g of gapRows) {
        if (g.logged_by) uids.add(g.logged_by);
      }
      for (const r of readings) {
        if (r.recorded_by) uids.add(r.recorded_by);
      }

      const operatorNames: Record<string, string> = {};
      if (uids.size > 0) {
        const { data: profiles } = await supabase
          .from('user_profiles')
          .select('id, first_name, last_name, username')
          .in('id', Array.from(uids));
        for (const p of profiles ?? []) {
          const name = `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() || p.username?.trim() || '';
          if (name) operatorNames[p.id] = name;
        }
      }

      // Group rows per train
      const readingsByTrain = new Map<string, PaginatedReadingRow[]>();
      for (const r of readings) {
        const list = readingsByTrain.get(r.train_id) ?? [];
        list.push(r);
        readingsByTrain.set(r.train_id, list);
      }

      const statusByTrain = new Map<string, StatusLogQueryRow[]>();
      for (const s of statusRows) {
        const list = statusByTrain.get(s.train_id) ?? [];
        list.push(s);
        statusByTrain.set(s.train_id, list);
      }

      const gapsByTrain = new Map<string, GapReasonQueryRow[]>();
      for (const g of gapRows) {
        const list = gapsByTrain.get(g.train_id) ?? [];
        list.push(g);
        gapsByTrain.set(g.train_id, list);
      }

      const combinedEvents: DowntimeExportRecord[] = [];
      for (const train of targetTrains) {
        const trainReadings = readingsByTrain.get(train.id) ?? [];
        const trainStatuses = statusByTrain.get(train.id) ?? [];
        const trainGaps = gapsByTrain.get(train.id) ?? [];

        const trainRecords = buildTrainDowntimeRecords({
          plantName,
          trainLabel: formatTrainLabel(train),
          statusLogRows: trainStatuses,
          readingTimestamps: trainReadings.map((r) => r.reading_datetime),
          offlineCandidateRows: trainReadings,
          gapReasonRows: trainGaps,
          rangeStart,
          rangeEnd,
          operatorNames,
          sourceTable,
        });
        combinedEvents.push(...trainRecords);
      }

      const finalRecords = (
        granularity === 'hourly'
          ? expandRecordsToHourly(combinedEvents, { rangeStart, rangeEnd })
          : combinedEvents
      ).sort((a, b) => {
        const timeDiff = new Date(b.startAt).getTime() - new Date(a.startAt).getTime();
        if (timeDiff !== 0) return timeDiff;
        return a.trainLabel.localeCompare(b.trainLabel);
      });

      if (!finalRecords.length) {
        toast.info('No downtime events or missing hours found for the selected range.');
        return;
      }

      const scopeSlug =
        targetTrains.length === 1
          ? formatTrainLabel(targetTrains[0]).replace(/[^a-zA-Z0-9_-]+/g, '_')
          : `${(plantName || 'plant').replace(/[^a-zA-Z0-9_-]+/g, '_')}_all_trains`;

      const filename = `${scopeSlug}_downtime_${granularity}_${dateFrom}_to_${dateTo}.csv`;
      downloadDowntimeCSV(filename, finalRecords, granularity);

      toast.success(
        `Exported ${finalRecords.length} downtime row${finalRecords.length === 1 ? '' : 's'} across ${targetTrains.length} train${targetTrains.length === 1 ? '' : 's'}`,
      );
      onOpenChange(false);
    } catch (err) {
      toast.error(friendlyError(err) ?? 'Failed to export RO downtime logs.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      className="sm:max-w-md"
      title={
        <span className="flex items-center gap-2">
          <PowerOff className="h-4 w-4 text-danger shrink-0" />
          <span>Export RO Train Downtime Logs</span>
        </span>
      }
      description="Download confirmed offline/maintenance windows and missing-hour reason logs across RO trains."
      footer={
        <div className="flex items-center justify-end gap-2 w-full">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={exporting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleExport}
            disabled={exporting}
            className="gap-1.5"
          >
            {exporting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Preparing CSV…</span>
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5" />
                <span>Download CSV</span>
              </>
            )}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 py-1">
        {/* Date range presets & pickers */}
        <div className="space-y-2" role="group" aria-labelledby="downtime-date-range-heading">
          <div className="flex items-center justify-between">
            <span id="downtime-date-range-heading" className="text-xs font-medium flex items-center gap-1.5 leading-none">
              <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
              <span>Date Range</span>
            </span>
            <div className="flex items-center gap-1">
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => applyPreset(p.days)}
                  className={cn(
                    'px-2 py-0.5 rounded text-xs font-medium border transition-colors',
                    activePreset === p.days
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-muted/40 text-muted-foreground border-border/50 hover:text-foreground',
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="downtime-export-from" className="text-xs text-muted-foreground">
                From
              </Label>
              <Input
                id="downtime-export-from"
                type="date"
                value={dateFrom}
                max={dateTo}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setActivePreset(null);
                }}
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="downtime-export-to" className="text-xs text-muted-foreground">
                To
              </Label>
              <Input
                id="downtime-export-to"
                type="date"
                value={dateTo}
                min={dateFrom}
                max={todayStr}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setActivePreset(null);
                }}
                className="h-9 text-xs"
              />
            </div>
          </div>
        </div>

        {/* Train Scope & Log Source */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="downtime-export-train" className="text-xs font-medium">
              Train Scope
            </Label>
            <Select value={selectedTrainId} onValueChange={setSelectedTrainId}>
              <SelectTrigger id="downtime-export-train" className="h-9 text-xs">
                <SelectValue placeholder="Select trains" />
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

          <div className="space-y-1.5">
            <Label htmlFor="downtime-export-source" className="text-xs font-medium">
              Log Source
            </Label>
            <Select
              value={sourceTable}
              onValueChange={(v) => setSourceTable(v as SourceTableOption)}
            >
              <SelectTrigger id="downtime-export-source" className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ro_train_readings">RO Train Readings</SelectItem>
                <SelectItem value="ro_pretreatment_readings">Pre-Treatment Readings</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Row Format */}
        <div className="space-y-1.5" role="group" aria-labelledby="downtime-row-format-heading">
          <span id="downtime-row-format-heading" className="block text-xs font-medium leading-none">
            CSV Row Format
          </span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setGranularity('event')}
              className={cn(
                'flex flex-col items-start gap-1 rounded-lg border p-2.5 text-left transition-colors',
                granularity === 'event'
                  ? 'border-primary bg-primary-soft/60 text-foreground'
                  : 'border-border/60 bg-card text-muted-foreground hover:text-foreground hover:bg-muted/40',
              )}
            >
              <span className="flex items-center gap-1.5 text-xs font-semibold">
                <Layers className="h-3.5 w-3.5 text-primary shrink-0" />
                <span>Per Event</span>
              </span>
              <span className="text-xs text-muted-foreground leading-snug">
                One row per offline window or missing-hour flag
              </span>
            </button>

            <button
              type="button"
              onClick={() => setGranularity('hourly')}
              className={cn(
                'flex flex-col items-start gap-1 rounded-lg border p-2.5 text-left transition-colors',
                granularity === 'hourly'
                  ? 'border-primary bg-primary-soft/60 text-foreground'
                  : 'border-border/60 bg-card text-muted-foreground hover:text-foreground hover:bg-muted/40',
              )}
            >
              <span className="flex items-center gap-1.5 text-xs font-semibold">
                <Clock className="h-3.5 w-3.5 text-primary shrink-0" />
                <span>Hour-by-Hour</span>
              </span>
              <span className="text-xs text-muted-foreground leading-snug">
                Separate row for every affected 1-hour slot
              </span>
            </button>
          </div>
        </div>
      </div>
    </ResponsiveDialog>
  );
}
