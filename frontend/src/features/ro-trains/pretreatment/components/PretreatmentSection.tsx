import { toast } from 'sonner';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ComputedInput } from '@/components/ComputedInput';
import { cn } from '@/lib/utils';
import { HOUSING_REASON_OPTIONS } from '../types';
import { PerUnitReasonRow } from './PerUnitReasonRow';

export interface PretreatmentSectionProps {
  train: any;
  numCartridgeFilters: number;
  numFilterHousings: number;
  cartridgeHousings: Record<number, { inP: string; outP: string }>;
  setCartridgeHousings: (v: Record<number, { inP: string; outP: string }>) => void;
  housings: Record<number, { inP: string; outP: string }>;
  setHousings: (v: Record<number, { inP: string; outP: string }>) => void;
  cartridgeHousingLabel: string;
  changedElementLabel?: string;
  bagsChanged?: string;
  setBagsChanged?: (v: string) => void;
  housingReasonNeeded: boolean;
  cartridgeUnitReasons: Record<number, { reason: string; custom: string }>;
  setCartridgeUnitReasons: (v: Record<number, { reason: string; custom: string }> | ((prev: Record<number, { reason: string; custom: string }>) => Record<number, { reason: string; custom: string }>)) => void;
  housingUnitReasons: Record<number, { reason: string; custom: string }>;
  setHousingUnitReasons: (v: Record<number, { reason: string; custom: string }> | ((prev: Record<number, { reason: string; custom: string }>) => Record<number, { reason: string; custom: string }>)) => void;
  onOpenFilterChange?: () => void;
}

export function PretreatmentSection({
  numCartridgeFilters,
  numFilterHousings,
  cartridgeHousings,
  setCartridgeHousings,
  housings,
  setHousings,
  cartridgeHousingLabel,
  housingReasonNeeded,
  cartridgeUnitReasons,
  setCartridgeUnitReasons,
  housingUnitReasons,
  setHousingUnitReasons,
  onOpenFilterChange,
}: PretreatmentSectionProps) {
  const anyHighCartridgeDp = Array.from({ length: numCartridgeFilters ?? 0 }, (_, i) => i + 1).some((u) => {
    const rawIn = cartridgeHousings[u]?.inP ?? '';
    const rawOut = cartridgeHousings[u]?.outP ?? '';
    return rawIn !== '' && rawOut !== '' && Number(rawIn) - Number(rawOut) >= 25;
  });
  const anyHighHousingDp = Array.from({ length: numFilterHousings ?? 0 }, (_, i) => i + 1).some((u) => {
    const rawIn = housings[u]?.inP ?? '';
    const rawOut = housings[u]?.outP ?? '';
    return rawIn !== '' && rawOut !== '' && Number(rawIn) - Number(rawOut) >= 25;
  });
  return (
    <>
      {(numCartridgeFilters ?? 0) > 0 && (
        <Card className="p-3 space-y-2">
          <h4 className="text-xs font-semibold uppercase text-muted-foreground tracking-wider">
            {cartridgeHousingLabel} ({numCartridgeFilters}) <span className="text-danger">*</span>
          </h4>
          {Array.from({ length: numCartridgeFilters }, (_, i) => i + 1).map((u) => {
            const inP  = +(cartridgeHousings[u]?.inP  ?? '');
            const outP = +(cartridgeHousings[u]?.outP ?? '');
            const cfDp = cartridgeHousings[u]?.inP && cartridgeHousings[u]?.outP
              ? (inP - outP).toFixed(2) : '';
            const cfDpWarn = cfDp !== '' && +cfDp >= 25;
            const isHousingComplete = !!(cartridgeHousings[u]?.inP && cartridgeHousings[u]?.outP);

            return (
              <div key={u} className="border rounded-md p-2 space-y-2">
                <div className="grid grid-cols-4 gap-2 items-end">
                  <div className="text-xs font-medium pb-2">Housing {u}</div>
                  <div>
                    <Label htmlFor={`pretreat-pressure-in-psi-cart-${u}`} className="text-xs text-muted-foreground">Pressure In (psi)</Label>
                    <Input
                      type="number" inputMode="decimal" step="any"
                      value={cartridgeHousings[u]?.inP ?? ''}
                      onChange={(e) => setCartridgeHousings({
                        ...cartridgeHousings,
                        [u]: { ...(cartridgeHousings[u] || { outP: '' }), inP: e.target.value },
                      })}
                    id={`pretreat-pressure-in-psi-cart-${u}`}/>
                  </div>
                  <div>
                    <Label htmlFor={`pretreat-pressure-out-psi-cart-${u}`} className="text-xs text-muted-foreground">Pressure Out (psi)</Label>
                    <Input
                      type="number" inputMode="decimal" step="any"
                      value={cartridgeHousings[u]?.outP ?? ''}
                      onChange={(e) => setCartridgeHousings({
                        ...cartridgeHousings,
                        [u]: { ...(cartridgeHousings[u] || { inP: '' }), outP: e.target.value },
                      })}
                    id={`pretreat-pressure-out-psi-cart-${u}`}/>
                  </div>
                  <div>
                    <Label htmlFor={`pretreat-pressure-cart-${u}`} className={cn('text-xs', cfDpWarn ? 'text-warn' : 'text-muted-foreground')}>
                      ΔPressure{cfDpWarn ? ' ⚠' : ''}
                    </Label>
                    <ComputedInput value={cfDp} className={cfDpWarn ? 'border-warn text-warn-foreground font-semibold' : 'text-foreground font-medium'} id={`pretreat-pressure-cart-${u}`}/>
                  </div>
                </div>

                {housingReasonNeeded && !isHousingComplete && (
                  <PerUnitReasonRow
                    unitLabel={`${cartridgeHousingLabel} ${u}`}
                    options={HOUSING_REASON_OPTIONS}
                    value={cartridgeUnitReasons[u]?.reason}
                    customValue={cartridgeUnitReasons[u]?.custom}
                    onChange={(val) => setCartridgeUnitReasons((prev: Record<number, { reason: string; custom: string }>) => ({
                      ...prev,
                      [u]: { reason: val, custom: val === 'Other' ? (prev[u]?.custom || '') : '' }
                    }))}
                    onCustomChange={(val) => setCartridgeUnitReasons((prev: Record<number, { reason: string; custom: string }>) => ({
                      ...prev,
                      [u]: { reason: prev[u]?.reason || 'Other', custom: val }
                    }))}
                    onApplyAll={() => {
                      const cur = cartridgeUnitReasons[u];
                      if (!cur?.reason) {
                        toast.error(`Select a reason for Housing ${u} first before applying to all.`);
                        return;
                      }
                      const next = { ...cartridgeUnitReasons };
                      Array.from({ length: numCartridgeFilters }, (_, i) => i + 1).forEach((idx) => {
                        const isDone = !!(cartridgeHousings[idx]?.inP && cartridgeHousings[idx]?.outP);
                        if (!isDone) {
                          next[idx] = { ...cur };
                        }
                      });
                      setCartridgeUnitReasons(next);
                      toast.success('Applied reason to all incomplete housings.');
                    }}
                    applyAllLabel="Apply reason to all incomplete housings"
                  />
                )}
              </div>
            );
          })}
        </Card>
      )}

      {(numFilterHousings ?? 0) > 0 && (
        <Card className="p-3 space-y-2">
          <h4 className="text-xs font-semibold uppercase text-muted-foreground tracking-wider">Filter Housings ({numFilterHousings})</h4>
          {Array.from({ length: numFilterHousings }, (_, i) => i + 1).map((u) => {
            const inP = +(housings[u]?.inP ?? '');
            const outP = +(housings[u]?.outP ?? '');
            const housingDp = housings[u]?.inP && housings[u]?.outP ? (inP - outP).toFixed(2) : '';
            const isHousingComplete = !!(housings[u]?.inP && housings[u]?.outP);

            return (
              <div key={u} className="border rounded-md p-2 space-y-2">
                <div className="grid grid-cols-4 gap-2 items-center">
                  <div className="text-xs font-medium self-center">Housing {u}</div>
                  <div>
                    <Label htmlFor={`pretreat-in-psi-filter-${u}`} className="text-xs text-muted-foreground">In (psi)</Label>
                    <Input type="number" inputMode="decimal" step="any" value={housings[u]?.inP ?? ''}
                      onChange={(e) => setHousings({ ...housings, [u]: { ...(housings[u] || { outP: '' }), inP: e.target.value } })} id={`pretreat-in-psi-filter-${u}`}/>
                  </div>
                  <div>
                    <Label htmlFor={`pretreat-out-psi-filter-${u}`} className="text-xs text-muted-foreground">Out (psi)</Label>
                    <Input type="number" inputMode="decimal" step="any" value={housings[u]?.outP ?? ''}
                      onChange={(e) => setHousings({ ...housings, [u]: { ...(housings[u] || { inP: '' }), outP: e.target.value } })} id={`pretreat-out-psi-filter-${u}`}/>
                  </div>
                  <div>
                    <Label htmlFor={`pretreat-pressure-filter-${u}`} className="text-xs text-muted-foreground">ΔPressure</Label>
                    <ComputedInput value={housingDp} className="text-foreground font-medium" id={`pretreat-pressure-filter-${u}`}/>
                  </div>
                </div>

                {housingReasonNeeded && !isHousingComplete && (
                  <PerUnitReasonRow
                    unitLabel={`Filter Housing ${u}`}
                    options={HOUSING_REASON_OPTIONS}
                    value={housingUnitReasons[u]?.reason}
                    customValue={housingUnitReasons[u]?.custom}
                    onChange={(val) => setHousingUnitReasons((prev: Record<number, { reason: string; custom: string }>) => ({
                      ...prev,
                      [u]: { reason: val, custom: val === 'Other' ? (prev[u]?.custom || '') : '' }
                    }))}
                    onCustomChange={(val) => setHousingUnitReasons((prev: Record<number, { reason: string; custom: string }>) => ({
                      ...prev,
                      [u]: { reason: prev[u]?.reason || 'Other', custom: val }
                    }))}
                    onApplyAll={() => {
                      const cur = housingUnitReasons[u];
                      if (!cur?.reason) {
                        toast.error(`Select a reason for Filter Housing ${u} first before applying to all.`);
                        return;
                      }
                      const next = { ...housingUnitReasons };
                      Array.from({ length: numFilterHousings }, (_, i) => i + 1).forEach((idx) => {
                        const isDone = !!(housings[idx]?.inP && housings[idx]?.outP);
                        if (!isDone) {
                          next[idx] = { ...cur };
                        }
                      });
                      setHousingUnitReasons(next);
                      toast.success('Applied reason to all incomplete filter housings.');
                    }}
                    applyAllLabel="Apply reason to all incomplete filter housings"
                  />
                )}
              </div>
            );
          })}
        </Card>
      )}

      {(numCartridgeFilters > 0 || numFilterHousings > 0) && onOpenFilterChange && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-card px-3 py-2 text-xs">
          <span className={anyHighCartridgeDp || anyHighHousingDp ? 'font-semibold text-warn-text' : 'text-muted-foreground'}>
            {anyHighCartridgeDp || anyHighHousingDp
              ? 'High filter ΔP (≥ 25 psi) — replace element when ready.'
              : 'Replaced a cartridge or bag filter? Log it when performed.'}
          </span>
          <button
            type="button"
            onClick={onOpenFilterChange}
            className="font-medium text-primary underline underline-offset-4 whitespace-nowrap"
          >
            Log filter change →
          </button>
        </div>
      )}
    </>
  );
}
