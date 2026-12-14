/**
 * frontend/src/pages/ro-trains/components/TrainLogHeader.tsx
 *
 * Header bar for the TrainLogModal: title, description, and Import/Export actions.
 */
import { BarChart2, ChevronDown, Clock, Download, Loader2, PowerOff, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { DowntimeExportGranularity } from '../lib/downtimeExport';

interface TrainLogHeaderProps {
  trainLabel: string;
  logTab: 'ro' | 'pretreat';
  isManager: boolean;
  setShowImportRO: (v: boolean) => void;
  setShowImportPretreat: (v: boolean) => void;
  exportCSV: () => void;
  exportDowntimeCSV: (granularity: DowntimeExportGranularity) => void;
  exportingDowntime?: boolean;
}

export function TrainLogHeader({
  trainLabel,
  logTab,
  isManager,
  setShowImportRO,
  setShowImportPretreat,
  exportCSV,
  exportDowntimeCSV,
  exportingDowntime = false,
}: TrainLogHeaderProps) {
  return (
    <div className="flex items-start justify-between gap-3 px-5 py-4 border-b shrink-0">
      <div className="min-w-0">
        <div className="text-base font-semibold flex items-center gap-2">
          <BarChart2 className="h-4 w-4 text-primary shrink-0" />
          <span className="truncate">Operator Log — {trainLabel}</span>
        </div>
        <p className="text-xs text-muted-foreground mt-0.5">
          {logTab === 'ro'
            ? `All RO train readings · ${isManager ? 'Click orange checkbox to flag meter replacement' : 'Managers can flag meter replacements'}`
            : 'Pre-Treatment records — AFM/MMF, Booster Pumps, Cart./Bag Housings, HPP'}
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0 mr-8">
        {logTab === 'ro' && (
          <Button
            size="sm" variant="outline"
            className="h-7 px-2.5 text-xs gap-1 text-primary border-primary hover:bg-primary-soft"
            onClick={() => setShowImportRO(true)}
          >
            <Upload className="h-3 w-3" /><span className="hidden sm:inline">Import RO CSV</span>
          </Button>
        )}
        {logTab === 'pretreat' && (
          <Button
            size="sm" variant="outline"
            className="h-7 px-2.5 text-xs gap-1 text-primary border-primary hover:bg-primary-soft"
            onClick={() => setShowImportPretreat(true)}
          >
            <Upload className="h-3 w-3" /><span className="hidden sm:inline">Import Pre-Treatment CSV</span>
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="sm"
              variant="outline"
              disabled={exportingDowntime}
              className="h-8 px-2.5 text-xs gap-1"
              title="Download downtime events and missing-hour reasons as CSV"
            >
              {exportingDowntime ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <PowerOff className="h-3.5 w-3.5 text-danger" />
              )}
              <span className="hidden sm:inline">Downtime CSV</span>
              <ChevronDown className="h-3 w-3 text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem
              onSelect={() => exportDowntimeCSV('event')}
              className="gap-2 text-xs cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-muted-foreground" />
              <span>By Event (Summary Windows)</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => exportDowntimeCSV('hourly')}
              className="gap-2 text-xs cursor-pointer"
            >
              <Clock className="h-3.5 w-3.5 text-muted-foreground" />
              <span>Hour-by-Hour Breakdown</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button size="sm" variant="outline" className="h-8 px-2.5 text-xs gap-1" onClick={exportCSV}>
          <Download className="h-3.5 w-3.5" /><span className="hidden sm:inline">Export CSV</span>
        </Button>
      </div>
    </div>
  );
}
