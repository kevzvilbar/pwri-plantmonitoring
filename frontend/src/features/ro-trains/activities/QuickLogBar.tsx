import { format } from 'date-fns';
import {
  Droplets,
  Filter,
  FlaskConical,
  Gauge,
  Plus,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { ROActivityKind, TrainActivitySnapshot } from './activitySummary';

export interface QuickLogBarProps {
  disabled?: boolean;
  showPowerMeter: boolean;
  snapshot?: TrainActivitySnapshot | null;
  onSelect: (kind: ROActivityKind) => void;
}

/**
 * Compact one-tap action strip for non-hourly ("log when necessary") RO
 * activities — mirrors bpwi-app's PaviaPlantHeaderBar quick-log subpanel so
 * the Hourly Round stays lean and fast.
 */
export function QuickLogBar({
  disabled = false,
  showPowerMeter,
  snapshot,
  onSelect,
}: QuickLogBarProps) {
  const qualityLoggedTime = snapshot?.shiftQuality
    ? format(new Date(snapshot.shiftQuality.recordedAt), 'HH:mm')
    : null;
  const powerLoggedToday = Boolean(snapshot?.dailyPower?.recordedToday);

  return (
    <section
      aria-label="Log when necessary"
      className="quick-log-bar"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 mb-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-foreground">
          Log when necessary
        </h2>
        <p className="text-xs text-muted-foreground">
          Non-hourly tasks — record only when performed
        </p>
      </div>

      <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => onSelect('backwash')}
          className="min-h-10 justify-start gap-1.5 text-xs font-medium bg-background"
        >
          <Droplets className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
          <span>+ Backwash</span>
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => onSelect('filter_change')}
          className="min-h-10 justify-start gap-1.5 text-xs font-medium bg-background"
        >
          <Filter className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
          <span>+ Filter change</span>
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => onSelect('shift_quality')}
          className="min-h-10 justify-start gap-1.5 text-xs font-medium bg-background"
        >
          <FlaskConical className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
          <span>+ Shift quality</span>
          <span
            className={cn(
              'ml-auto sm:ml-1 text-2xs font-semibold tabular-nums',
              qualityLoggedTime ? 'text-ok-text' : 'text-warn-text',
            )}
          >
            {qualityLoggedTime ?? 'Due'}
          </span>
        </Button>

        {showPowerMeter && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => onSelect('power_reading')}
            className="min-h-10 justify-start gap-1.5 text-xs font-medium bg-background"
          >
            <Gauge className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
            <span>+ Power meter</span>
            <span
              className={cn(
                'ml-auto sm:ml-1 text-2xs font-semibold tabular-nums',
                powerLoggedToday ? 'text-ok-text' : 'text-warn-text',
              )}
            >
              {powerLoggedToday ? 'Today' : 'Due'}
            </span>
          </Button>
        )}

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => onSelect('cip')}
          className="min-h-10 justify-start gap-1.5 text-xs font-medium bg-background"
        >
          <Sparkles className="h-3.5 w-3.5 text-muted-foreground shrink-0" aria-hidden="true" />
          <span>+ CIP</span>
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => onSelect('dosing')}
          className="min-h-10 justify-start gap-1.5 text-xs font-medium bg-background"
        >
          <Plus className="h-3.5 w-3.5 text-muted-foreground shrink-0" aria-hidden="true" />
          <span>+ Dosing</span>
        </Button>
      </div>
    </section>
  );
}
