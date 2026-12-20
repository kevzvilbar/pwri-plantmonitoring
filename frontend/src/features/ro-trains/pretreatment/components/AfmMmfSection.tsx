import { toast } from 'sonner';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ComputedInput } from '@/components/ComputedInput';
import { cn } from '@/lib/utils';
import { AfmRow, AFM_REASON_OPTIONS } from '../types';
import { PerUnitReasonRow } from './PerUnitReasonRow';

export interface AfmMmfSectionProps {
  train: { num_afm?: number | null };
  isSynchronized?: boolean;
  afmmf: Record<number, AfmRow>;
  setAfmmfField: (u: number, patch: Partial<AfmRow>) => void;
  afmReasonNeeded: boolean;
  afmUnitReasons: Record<number, { reason: string; custom: string }>;
  setAfmUnitReasons: (
    v:
      | Record<number, { reason: string; custom: string }>
      | ((
          prev: Record<number, { reason: string; custom: string }>,
        ) => Record<number, { reason: string; custom: string }>),
  ) => void;
  onOpenBackwash?: () => void;
}

/**
 * Hourly AFM/MMF differential-pressure check.
 *
 * Backwash logging has been separated into the on-demand "+ Backwash" activity
 * dialog (bpwi-app pattern) so the hourly round stays fast and uncluttered.
 * When a unit hits high ΔP (>= 40 psi), a one-tap link opens the backwash log.
 */
export function AfmMmfSection({
  train,
  afmmf,
  setAfmmfField,
  afmReasonNeeded,
  afmUnitReasons,
  setAfmUnitReasons,
  onOpenBackwash,
}: AfmMmfSectionProps) {
  const numAfm = train.num_afm ?? 0;
  if (numAfm <= 0) return null;

  return (
    <Card className="p-3 space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-xs font-semibold uppercase text-muted-foreground tracking-wider">
          AFM/MMF Units ({numAfm})
        </h4>
        {onOpenBackwash && (
          <button
            type="button"
            onClick={onOpenBackwash}
            className="text-xs font-medium text-primary underline underline-offset-4"
          >
            Log backwash →
          </button>
        )}
      </div>

      <div className="space-y-2">
        {Array.from({ length: numAfm }, (_, i) => i + 1).map((u) => {
          const row = afmmf[u] ?? {
            unit: u,
            bw: false,
            bwStart: '',
            bwEnd: '',
            meterStart: '',
            meterEnd: '',
            pressureIn: '',
            pressureOut: '',
          };
          const pIn = row.pressureIn ? +row.pressureIn : null;
          const pOut = row.pressureOut ? +row.pressureOut : null;
          const afmDp = pIn !== null && pOut !== null ? (pIn - pOut).toFixed(2) : '';
          const dpWarn = afmDp !== '' && +afmDp >= 40;
          const isUnitComplete = !!(row.pressureIn && row.pressureOut);

          return (
            <div key={u} className="border rounded-md p-2 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-medium">AFM/MMF {u}</div>
                {dpWarn && onOpenBackwash && (
                  <button
                    type="button"
                    onClick={onOpenBackwash}
                    className="text-xs font-semibold text-warn-text underline underline-offset-4"
                  >
                    High ΔP — log backwash →
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <Label
                    htmlFor={`pretreat-pressure-in-psi-u${u}`}
                    className="text-xs text-muted-foreground"
                  >
                    Pressure In (psi)
                  </Label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={row.pressureIn}
                    onChange={(e) => setAfmmfField(u, { pressureIn: e.target.value })}
                    id={`pretreat-pressure-in-psi-u${u}`}
                  />
                </div>
                <div>
                  <Label
                    htmlFor={`pretreat-pressure-out-psi-u${u}`}
                    className="text-xs text-muted-foreground"
                  >
                    Pressure Out (psi)
                  </Label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={row.pressureOut}
                    onChange={(e) => setAfmmfField(u, { pressureOut: e.target.value })}
                    id={`pretreat-pressure-out-psi-u${u}`}
                  />
                </div>
                <div>
                  <Label
                    htmlFor={`pretreat-pressure-u${u}`}
                    className={cn('text-xs', dpWarn ? 'text-danger-text font-semibold' : 'text-muted-foreground')}
                  >
                    ΔPressure{dpWarn ? ' ⚠' : ''}
                  </Label>
                  <ComputedInput
                    value={afmDp}
                    className={dpWarn ? 'border-danger text-danger-text font-semibold' : 'text-foreground font-medium'}
                    id={`pretreat-pressure-u${u}`}
                  />
                </div>
              </div>

              {afmReasonNeeded && !isUnitComplete && (
                <PerUnitReasonRow
                  unitLabel={`AFM/MMF ${u}`}
                  options={AFM_REASON_OPTIONS}
                  value={afmUnitReasons[u]?.reason}
                  customValue={afmUnitReasons[u]?.custom}
                  onChange={(val) =>
                    setAfmUnitReasons((prev) => ({
                      ...prev,
                      [u]: { reason: val, custom: val === 'Other' ? prev[u]?.custom || '' : '' },
                    }))
                  }
                  onCustomChange={(val) =>
                    setAfmUnitReasons((prev) => ({
                      ...prev,
                      [u]: { reason: prev[u]?.reason || 'Other', custom: val },
                    }))
                  }
                  onApplyAll={() => {
                    const cur = afmUnitReasons[u];
                    if (!cur?.reason) {
                      toast.error(`Select a reason for AFM/MMF ${u} first before applying to all.`);
                      return;
                    }
                    const next = { ...afmUnitReasons };
                    Array.from({ length: numAfm }, (_, i) => i + 1).forEach((idx) => {
                      const r = afmmf[idx];
                      const isComplete = !!(r?.pressureIn && r?.pressureOut);
                      if (!isComplete) {
                        next[idx] = { ...cur };
                      }
                    });
                    setAfmUnitReasons(next);
                    toast.success('Applied reason to all incomplete AFM/MMF units.');
                  }}
                  applyAllLabel="Apply reason to all incomplete AFM/MMFs"
                />
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
