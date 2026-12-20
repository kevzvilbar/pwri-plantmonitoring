import { cn } from '@/lib/utils';

export interface HourlyComplianceStripProps {
  recovery: number | null;
  prevRecovery: number | null;
  permeateTds: number | null;
  prevPermeateTds: number | null;
  dp: number | null;
  thresholds?: {
    recovery_pct_min?: number | null;
    permeate_tds_max?: number | null;
    dp_psi_max?: number | null;
  } | null;
}

function formatDelta(current: number, previous: number, unit: string, digits = 1): string {
  const delta = current - previous;
  const sign = delta > 0 ? '+' : '';
  return `${sign}${delta.toFixed(digits)}${unit} vs last`;
}

/**
 * Calm, non-blocking inline compliance readout strip rendered directly above
 * the sticky Save action in Hourly RO entry. Shows live values, delta vs the
 * previous reading, and whether each metric is within plant thresholds.
 */
export function HourlyComplianceStrip({
  recovery,
  prevRecovery,
  permeateTds,
  prevPermeateTds,
  dp,
  thresholds,
}: HourlyComplianceStripProps) {
  const hasAny = recovery != null || permeateTds != null || dp != null;
  if (!hasAny) return null;

  const recMin = thresholds?.recovery_pct_min ?? 65;
  const tdsMax = thresholds?.permeate_tds_max ?? 500;
  const dpMax = thresholds?.dp_psi_max ?? 45;

  const recLow = recovery != null && recovery < recMin;
  const tdsHigh = permeateTds != null && permeateTds > tdsMax;
  const dpHigh = dp != null && dp > dpMax;

  return (
    <div
      role="status"
      data-testid="hourly-compliance-strip"
      className="grid grid-cols-1 gap-2 sm:grid-cols-3"
    >
      {recovery != null && (
        <div
          className={cn(
            'flex items-center justify-between gap-2 rounded-md border bg-card px-3 py-2 text-xs tabular-nums',
            recLow ? 'border-warn/60 bg-warn-soft/20' : 'border-border',
          )}
        >
          <div className="min-w-0">
            <span className="block text-muted-foreground font-medium">Recovery</span>
            <span className="text-sm font-semibold text-foreground">{recovery.toFixed(1)}%</span>
            {prevRecovery != null && (
              <span className="block text-muted-foreground">
                {formatDelta(recovery, prevRecovery, '%', 1)}
              </span>
            )}
          </div>
          <span className={cn('shrink-0 font-semibold', recLow ? 'text-warn-text' : 'text-ok-text')}>
            {recLow ? `Low (< ${recMin}%)` : `OK (≥ ${recMin}%)`}
          </span>
        </div>
      )}

      {permeateTds != null && (
        <div
          className={cn(
            'flex items-center justify-between gap-2 rounded-md border bg-card px-3 py-2 text-xs tabular-nums',
            tdsHigh ? 'border-danger/60 bg-danger-soft/20' : 'border-border',
          )}
        >
          <div className="min-w-0">
            <span className="block text-muted-foreground font-medium">Permeate TDS</span>
            <span className="text-sm font-semibold text-foreground">{Math.round(permeateTds)} ppm</span>
            {prevPermeateTds != null && (
              <span className="block text-muted-foreground">
                {formatDelta(permeateTds, prevPermeateTds, ' ppm', 0)}
              </span>
            )}
          </div>
          <span className={cn('shrink-0 font-semibold', tdsHigh ? 'text-danger-text' : 'text-ok-text')}>
            {tdsHigh ? `High (> ${tdsMax})` : `OK (≤ ${tdsMax})`}
          </span>
        </div>
      )}

      {dp != null && (
        <div
          className={cn(
            'flex items-center justify-between gap-2 rounded-md border bg-card px-3 py-2 text-xs tabular-nums',
            dpHigh ? 'border-warn/60 bg-warn-soft/20' : 'border-border',
          )}
        >
          <div className="min-w-0">
            <span className="block text-muted-foreground font-medium">Membrane ΔP</span>
            <span className="text-sm font-semibold text-foreground">{dp.toFixed(1)} psi</span>
          </div>
          <span className={cn('shrink-0 font-semibold', dpHigh ? 'text-warn-text' : 'text-ok-text')}>
            {dpHigh ? `High (> ${dpMax})` : `OK (≤ ${dpMax})`}
          </span>
        </div>
      )}
    </div>
  );
}
