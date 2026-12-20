import { format } from 'date-fns';
import { Button } from '@/components/ui/button';
import {
  formatRelativeAge,
  type ROActivityKind,
  type TrainActivitySnapshot,
} from './activitySummary';

export interface TrainActivityHistoryProps {
  title?: string;
  showPowerMeter: boolean;
  snapshot?: TrainActivitySnapshot | null;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onLogActivity: (kind: ROActivityKind) => void;
}

/**
 * Cross-shift "Last logged" summary panel for non-hourly RO activities —
 * modeled directly on bpwi-app's PaviaShiftHistory component so operators
 * see what was last performed and can log it in one tap right beside each row.
 */
export function TrainActivityHistory({
  title = 'Last logged · When-necessary activities',
  showPowerMeter,
  snapshot,
  isLoading,
  isError,
  onRetry,
  onLogActivity,
}: TrainActivityHistoryProps) {
  const now = new Date();

  return (
    <section className="activity-ledger rounded-lg border bg-card p-4 text-sm space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-1">
        <h2 className="font-semibold text-foreground">{title}</h2>
        <span className="text-xs text-muted-foreground">Cross-shift status</span>
      </div>

      {isLoading && (
        <p role="status" className="py-3 text-xs text-muted-foreground">
          Loading recent activity history…
        </p>
      )}

      {isError && (
        <div role="alert" className="flex items-center justify-between gap-2 py-2 text-xs text-destructive">
          <span>Activity history unavailable.</span>
          <Button type="button" variant="outline" size="sm" onClick={onRetry} className="min-h-9 text-xs">
            Retry
          </Button>
        </div>
      )}

      {!isLoading && !isError && (
        <div className="divide-y divide-border">
          {/* 1. AFM/MMF Backwash (expandable per-unit breakdown) */}
          <div className="py-3">
            <div className="flex items-center justify-between gap-3">
              <details className="min-w-0 flex-1 group">
                <summary className="cursor-pointer list-none flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="font-medium text-foreground">AFM/MMF backwash</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {formatRelativeAge(snapshot?.lastBackwashAt ?? null, now)}
                  </span>
                  {snapshot?.backwashUnits && snapshot.backwashUnits.length > 0 && (
                    <span className="text-xs text-primary underline underline-offset-4">
                      {snapshot.backwashUnits.length} unit{snapshot.backwashUnits.length === 1 ? '' : 's'}
                    </span>
                  )}
                </summary>

                {snapshot?.backwashUnits && snapshot.backwashUnits.length > 0 ? (
                  <ul className="mt-2 ml-1 border-l-2 border-border pl-3 space-y-1.5 text-xs">
                    {snapshot.backwashUnits.map((u) => (
                      <li key={u.unit} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 tabular-nums">
                        <span className="font-medium text-foreground">AFM/MMF {u.unit}</span>
                        <span className="text-muted-foreground">
                          {formatRelativeAge(u.recordedAt, now)}
                        </span>
                        {u.meterEnd != null ? (
                          <span className="text-muted-foreground">
                            End meter {u.meterEnd.toLocaleString('en-PH', { maximumFractionDigits: 2 })}
                            {u.volume != null ? ` (Δ ${u.volume.toLocaleString('en-PH', { maximumFractionDigits: 2 })})` : ''}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">
                            <span aria-hidden="true">—</span>
                            <span className="sr-only">No meter end recorded</span>
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    No backwash events logged yet for this selection.
                  </p>
                )}
              </details>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-10 shrink-0 text-xs"
                onClick={() => onLogActivity('backwash')}
              >
                + Log
              </Button>
            </div>
          </div>

          {/* 2. Cartridge / Bag Filter Change */}
          <div className="py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-medium text-foreground">Filter / cartridge change</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {snapshot?.lastFilterChange
                    ? `${formatRelativeAge(snapshot.lastFilterChange.recordedAt, now)} · ${snapshot.lastFilterChange.quantity} changed`
                    : 'Never logged'}
                </span>
              </div>
              {snapshot?.lastFilterChange?.remarks && (
                <p className="text-xs text-muted-foreground truncate mt-0.5">
                  {snapshot.lastFilterChange.remarks}
                </p>
              )}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-10 shrink-0 text-xs"
              onClick={() => onLogActivity('filter_change')}
            >
              + Log
            </Button>
          </div>

          {/* 3. Shift Water Quality */}
          <div className="py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-medium text-foreground">Shift water quality</span>
                {snapshot?.shiftQuality ? (
                  <span className="text-xs text-ok-text font-medium tabular-nums">
                    Logged {format(new Date(snapshot.shiftQuality.recordedAt), 'HH:mm')}
                  </span>
                ) : (
                  <span className="text-xs text-warn-text font-medium">Not logged this shift</span>
                )}
              </div>
              {snapshot?.shiftQuality && (
                <p className="text-xs text-muted-foreground tabular-nums mt-0.5">
                  pH F {snapshot.shiftQuality.feed_ph} / P {snapshot.shiftQuality.permeate_ph} / R {snapshot.shiftQuality.reject_ph}
                  {' · '}
                  {snapshot.shiftQuality.temperature_c} °C · {snapshot.shiftQuality.turbidity_ntu} NTU
                </p>
              )}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-10 shrink-0 text-xs"
              onClick={() => onLogActivity('shift_quality')}
            >
              + Log
            </Button>
          </div>

          {/* 4. Daily Power Meter */}
          {showPowerMeter && (
            <div className="py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-medium text-foreground">Daily power meter</span>
                  {snapshot?.dailyPower ? (
                    <span
                      className={
                        snapshot.dailyPower.recordedToday
                          ? 'text-xs text-ok-text font-medium tabular-nums'
                          : 'text-xs text-warn-text font-medium tabular-nums'
                      }
                    >
                      {snapshot.dailyPower.recordedToday
                        ? `Today ${format(new Date(snapshot.dailyPower.recordedAt), 'HH:mm')}`
                        : `Last: ${formatRelativeAge(snapshot.dailyPower.recordedAt, now)}`}
                    </span>
                  ) : (
                    <span className="text-xs text-warn-text font-medium">Never logged</span>
                  )}
                </div>
                {snapshot?.dailyPower && (
                  <p className="text-xs text-muted-foreground tabular-nums mt-0.5">
                    {snapshot.dailyPower.readingKwh.toLocaleString('en-PH', { maximumFractionDigits: 1 })} kWh
                    {snapshot.dailyPower.deltaKwh != null
                      ? ` · Δ ${snapshot.dailyPower.deltaKwh.toLocaleString('en-PH', { maximumFractionDigits: 1 })} kWh`
                      : ''}
                    {snapshot.dailyPower.secEnergy != null
                      ? ` · SEC ${snapshot.dailyPower.secEnergy.toFixed(2)} kWh/m³`
                      : ''}
                  </p>
                )}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-10 shrink-0 text-xs"
                onClick={() => onLogActivity('power_reading')}
              >
                + Log
              </Button>
            </div>
          )}

          {/* 5. CIP & Chemical Dosing links */}
          <div className="py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="font-medium text-foreground">CIP &amp; chemical dosing</span>
              <p className="text-xs text-muted-foreground tabular-nums mt-0.5">
                CIP: {formatRelativeAge(snapshot?.lastCipAt ?? null, now)}
                {' · '}
                Dosing: {formatRelativeAge(snapshot?.lastDosingAt ?? null, now)}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-10 text-xs"
                onClick={() => onLogActivity('cip')}
              >
                Open CIP
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-10 text-xs"
                onClick={() => onLogActivity('dosing')}
              >
                Open Dosing
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
