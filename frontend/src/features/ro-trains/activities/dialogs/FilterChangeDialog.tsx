import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { ensureFreshOperatorIdentity } from '@/features/identity/identityGuardStore';
import { friendlyError } from '@/lib/supabaseErrors';
import { hapticTick } from '@/lib/haptics';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { Button } from '@/components/ui/button';
import { DateTimePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { getTrainLabel, type ActivityTrainRef } from '../activitySummary';

export interface FilterChangeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plantId: string;
  trains: readonly ActivityTrainRef[];
  defaultTrainId?: string | null;
  filterHousingType: 'Cartridge Filter' | 'Bag Filter';
}

export function FilterChangeDialog({
  open,
  onOpenChange,
  plantId,
  trains,
  defaultTrainId,
  filterHousingType,
}: FilterChangeDialogProps) {
  const qc = useQueryClient();
  const { user, profile, activeOperator } = useAuth();
  const [trainId, setTrainId] = useState('');
  const [dt, setDt] = useState(() => format(new Date(), "yyyy-MM-dd'T'HH:mm"));
  const [quantity, setQuantity] = useState('1');
  const [remarks, setRemarks] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const initialTrain =
      (defaultTrainId && trains.some((t) => t.id === defaultTrainId) ? defaultTrainId : null) ??
      trains[0]?.id ??
      '';
    setTrainId(initialTrain);
    setDt(format(new Date(), "yyyy-MM-dd'T'HH:mm"));
    setQuantity('1');
    setRemarks('');
    setErrorMsg(null);
  }, [open, defaultTrainId, trains]);

  const selectedTrain = useMemo(
    () => trains.find((t) => t.id === trainId) ?? null,
    [trains, trainId],
  );
  const qtyLabel =
    filterHousingType === 'Bag Filter' ? 'Bag filters changed' : 'Cartridges changed';

  const handleSave = async () => {
    setErrorMsg(null);
    if (!plantId || !trainId) {
      setErrorMsg('Select a train first.');
      return;
    }
    const parsedDt = new Date(dt);
    if (Number.isNaN(parsedDt.getTime())) {
      setErrorMsg('Enter a valid replacement date and time.');
      return;
    }
    const qty = Number(quantity);
    if (!Number.isInteger(qty) || qty < 1) {
      setErrorMsg('Enter a whole number of 1 or more.');
      return;
    }

    const identityConfirmed = await ensureFreshOperatorIdentity({
      profile,
      activeOperator,
      userId: user?.id ?? null,
    });
    if (!identityConfirmed) return;

    setSaving(true);
    try {
      const { error } = await supabase.from('ro_pretreatment_readings').insert({
        plant_id: plantId,
        train_id: trainId,
        reading_datetime: parsedDt.toISOString(),
        bag_filters_changed: qty,
        hpp_target_pressure_psi: null,
        mmf_readings: [],
        afm_units: [],
        booster_pumps: [],
        filter_housings: [],
        cartridge_filter_housings: [],
        remarks: remarks.trim() || null,
        incomplete_reason: 'Event: Filter replacement',
        recorded_by: activeOperator?.id ?? null,
      });
      if (error) throw error;

      toast.success(
        `${selectedTrain ? getTrainLabel(selectedTrain) : 'RO train'}: ${qty} ${
          filterHousingType === 'Bag Filter' ? 'bag filter' : 'cartridge'
        }${qty === 1 ? '' : 's'} logged`,
      );
      hapticTick();
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['ro-activity-history'] }),
        qc.invalidateQueries({ queryKey: ['filter-usage'] }),
        qc.invalidateQueries({ queryKey: ['dash-costs-today'] }),
        qc.invalidateQueries({ queryKey: ['ro-overview'] }),
        qc.invalidateQueries({ queryKey: ['ro-pretreat'] }),
      ]);
      onOpenChange(false);
    } catch (err) {
      setErrorMsg(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      variant="fullscreen-mobile"
      title="Log filter / cartridge change"
      description="Recorded when performed and synced automatically to filter usage cost tracking."
      className="sm:max-w-md"
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 w-full">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={saving}
            className="min-h-10"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || !trainId}
            aria-busy={saving}
            className="min-h-10 gap-2"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {saving ? 'Saving…' : 'Save replacement'}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 py-1">
        {errorMsg && (
          <p role="alert" className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger-text">
            {errorMsg}
          </p>
        )}

        <div className="space-y-1">
          <Label htmlFor="fc-dialog-train" className="text-xs">RO train</Label>
          <select
            id="fc-dialog-train"
            value={trainId}
            onChange={(e) => setTrainId(e.target.value)}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {trains.map((t) => (
              <option key={t.id} value={t.id}>{getTrainLabel(t)}</option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="fc-dialog-dt" className="text-xs">Replaced at</Label>
            <DateTimePicker
              id="fc-dialog-dt"
              value={dt}
              onChange={setDt}
              size="sm"
              className="w-full font-mono-num"
              placeholder="Select date & time"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="fc-dialog-qty" className="text-xs">{qtyLabel}</Label>
            <Input
              id="fc-dialog-qty"
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="tabular-nums min-h-10"
            />
          </div>
        </div>

        <div className="space-y-1">
          <Label htmlFor="fc-dialog-remarks" className="text-xs">Remarks (optional)</Label>
          <Textarea
            id="fc-dialog-remarks"
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="e.g. Housing 1 & 2, 5-micron cartridge elements"
            rows={2}
          />
        </div>
      </div>
    </ResponsiveDialog>
  );
}
