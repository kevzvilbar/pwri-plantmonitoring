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
  changedElementLabel: string;
  bagsChanged: string;
  setBagsChanged: (v: string) => void;
  housingReasonNeeded: boolean;
  cartridgeUnitReasons: Record<number, { reason: string; custom: string }>;
  setCartridgeUnitReasons: (v: Record<number, { reason: string; custom: string }> | ((prev: Record<number, { reason: string; custom: string }>) => Record<number, { reason: string; custom: string }>)) => void;
  housingUnitReasons: Record<number, { reason: string; custom: string }>;
  setHousingUnitReasons: (v: Record<number, { reason: string; custom: string }> | ((prev: Record<number, { reason: string; custom: string }>) => Record<number, { reason: string; custom: string }>)) => void;
}

export function PretreatmentSection({
  train,
  numCartridgeFilters,
  numFilterHousings,
  cartridgeHousings,
  setCartridgeHousings,
  housings,
  setHousings,
  cartridgeHousingLabel,
  changedElementLabel,
  bagsChanged,
  setBagsChanged,
  housingReasonNeeded,
  cartridgeUnitReasons,
  setCartridgeUnitReasons,
  housingUnitReasons,
  setHousingUnitReasons,
}: PretreatmentSectionProps) {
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
                      type="number" step="any"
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
                      type="number" step="any"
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
                    <Input type="number" step="any" value={housings[u]?.inP ?? ''}
                      onChange={(e) => setHousings({ ...housings, [u]: { ...(housings[u] || { outP: '' }), inP: e.target.value } })} id={`pretreat-in-psi-filter-${u}`}/>
                  </div>
                  <div>
                    <Label htmlFor={`pretreat-out-psi-filter-${u}`} className="text-xs text-muted-foreground">Out (psi)</Label>
                    <Input type="number" step="any" value={housings[u]?.outP ?? ''}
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

      {(numCartridgeFilters > 0 || numFilterHousings > 0) && (
        <details className="round-check">
          <summary>Filter replacement <span>{Number(bagsChanged) > 0 ? bagsChanged + ' changed' : 'If performed'}</span></summary>
          <div>
            <Label htmlFor="pretreat-field" className="text-xs text-muted-foreground">{changedElementLabel}</Label>
            <Input type="number" min="0" value={bagsChanged} onChange={(e) => setBagsChanged(e.target.value)} id="pretreat-field"/>
          </div>
        </details>
      )}
    </>
  );
}
