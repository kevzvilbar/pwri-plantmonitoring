import {fmtTime,fmtDateTime} from '@/shared/format';
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { ensureFreshOperatorIdentity } from '@/features/identity/identityGuardStore';
import { friendlyError } from '@/lib/supabaseErrors';
import { hapticTick } from '@/lib/haptics';
import { isOfflineRORecord } from '@/lib/hourlyReadingGuard';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { hasQuality, shiftWindow } from '../../pretreatment/roundSchedule';
import { getTrainLabel, type ActivityTrainRef } from '../activitySummary';

interface ShiftRoRow {
  id: string;
  reading_datetime: string;
  feed_flow: number | null;
  permeate_flow: number | null;
  incomplete_reason: string | null;
  feed_ph: number | null;
  permeate_ph: number | null;
  reject_ph: number | null;
  temperature_c: number | null;
  turbidity_ntu: number | null;
}

export interface ShiftQualityDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plantId: string;
  trains: readonly ActivityTrainRef[];
  defaultTrainId?: string | null;
  onOpenInHourlyForm: (trainId: string) => void;
}

function isPhWarn(raw: string): boolean {
  if (raw === '') return false;
  const v = Number(raw);
  return Number.isFinite(v) && (v < 5 || v > 9);
}

export function ShiftQualityDialog({
  open,
  onOpenChange,
  plantId,
  trains,
  defaultTrainId,
  onOpenInHourlyForm,
}: ShiftQualityDialogProps) {
  const qc = useQueryClient();
  const { user, profile, activeOperator } = useAuth();
  const [trainId, setTrainId] = useState('');
  const [feedPh, setFeedPh] = useState('');
  const [permPh, setPermPh] = useState('');
  const [rejPh, setRejPh] = useState('');
  const [tempC, setTempC] = useState('');
  const [turbidity, setTurbidity] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const { shift, start, end } = useMemo(() => shiftWindow(new Date()), [open]);

  useEffect(() => {
    if (!open) return;
    const initialTrain =
      (defaultTrainId && trains.some((t) => t.id === defaultTrainId) ? defaultTrainId : null) ??
      trains[0]?.id ??
      '';
    setTrainId(initialTrain);
    setFeedPh('');
    setPermPh('');
    setRejPh('');
    setTempC('');
    setTurbidity('');
    setErrorMsg(null);
  }, [open, defaultTrainId, trains]);

  const selectedTrain = useMemo(
    () => trains.find((t) => t.id === trainId) ?? null,
    [trains, trainId],
  );

  const { data: shiftInfo, isLoading, isError: targetFailed, isPaused: targetPaused, refetch: retryTarget } = useQuery<{
    latestActive: ShiftRoRow | null;
    existingSample: ShiftRoRow | null;
  }>({
    queryKey: ['ro-shift-quality-target', trainId, start.getTime()],
    enabled: open && Boolean(trainId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('ro_train_readings')
        .select(
          'id, reading_datetime, feed_flow, permeate_flow, incomplete_reason, feed_ph, permeate_ph, reject_ph, temperature_c, turbidity_ntu',
        )
        .eq('plant_id', plantId)
        .eq('train_id', trainId)
        .gte('reading_datetime', start.toISOString())
        .lt('reading_datetime', end.toISOString())
        .order('reading_datetime', { ascending: false })
        .limit(30);
      if (error) throw error;
      const activeRows = ((data ?? []) as ShiftRoRow[]).filter((row) => !isOfflineRORecord(row));
      return {
        latestActive: activeRows[0] ?? null,
        existingSample: activeRows.find(hasQuality) ?? null,
      };
    },
  });

  const targetRow = shiftInfo?.latestActive ?? null;
  const turbWarn = turbidity !== '' && Number.isFinite(Number(turbidity)) && Number(turbidity) > 1;

  const unavailable = targetFailed || targetPaused;
  const handleSave = async () => {
    if (unavailable || saving) return;
    setErrorMsg(null);
    if (!targetRow) {
      setErrorMsg('No active hourly reading found in this shift yet.');
      return;
    }
    const fields = [
      { label: 'Feed pH', val: feedPh },
      { label: 'Permeate pH', val: permPh },
      { label: 'Reject pH', val: rejPh },
      { label: 'Temperature (°C)', val: tempC },
      { label: 'Turbidity (NTU)', val: turbidity },
    ];
    for (const f of fields) {
      if (f.val === '' || !Number.isFinite(Number(f.val))) {
        setErrorMsg(`Enter a valid number for ${f.label}.`);
        return;
      }
    }

    const identityConfirmed = await ensureFreshOperatorIdentity({
      profile,
      activeOperator,
      userId: user?.id ?? null,
    });
    if (!identityConfirmed) return;

    setSaving(true);
    try {
      const { error } = await supabase
        .from('ro_train_readings')
        .update({
          feed_ph: Number(feedPh),
          permeate_ph: Number(permPh),
          reject_ph: Number(rejPh),
          temperature_c: Number(tempC),
          turbidity_ntu: Number(turbidity),
        })
        .eq('id', targetRow.id)
        .eq('plant_id', plantId)
        .eq('train_id', trainId)
        .select('id')
        .single();
      if (error) throw error;

      toast.success(
        `${selectedTrain ? getTrainLabel(selectedTrain) : 'RO train'}: shift quality saved`,
      );
      hapticTick();
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['my-shift-summary'] }),
        qc.invalidateQueries({ queryKey: ['ro-shift-quality'] }),
        qc.invalidateQueries({ queryKey: ['ro-shift-quality-target'] }),
        qc.invalidateQueries({ queryKey: ['ro-shift-log'] }),
        qc.invalidateQueries({ queryKey: ['ro-activity-history'] }),
        qc.invalidateQueries({ queryKey: ['ro-overview'] }),
        qc.invalidateQueries({ queryKey: ['ro-last-all'] }),
        qc.invalidateQueries({ queryKey: ['dash-ro-recent'] }),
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
      title="Log shift water quality"
      description={`${shift.label} (${shift.timeRange}) — updates quality fields on the latest hourly reading without touching meter totals.`}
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
          {targetRow ? (
            <Button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving || unavailable}
              aria-busy={saving}
              className="min-h-10 gap-2"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {saving ? 'Saving…' : 'Save quality sample'}
            </Button>
          ) : (
            <Button
              type="button"
              onClick={() => {
                onOpenChange(false);
                if (trainId) onOpenInHourlyForm(trainId);
              }}
              disabled={!trainId}
              className="min-h-10"
            >
              Open in Hourly form
            </Button>
          )}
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
          <Label htmlFor="sq-dialog-train" className="text-xs">RO train</Label>
          <select
            id="sq-dialog-train"
            value={trainId}
            onChange={(e) => setTrainId(e.target.value)}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {trains.map((t) => (
              <option key={t.id} value={t.id}>{getTrainLabel(t)}</option>
            ))}
          </select>
        </div>

        {(targetFailed || targetPaused) && (
          <p role="alert" className="text-sm">
            Couldn’t check hourly readings.{' '}
            <button type="button" className="underline" onClick={() => void retryTarget()}>Retry</button>
          </p>
        )}

        {isLoading && (
          <p role="status" className="text-xs text-muted-foreground">Checking current shift readings…</p>
        )}

        {!isLoading && !targetFailed && !targetPaused && !targetRow && (
          <div className="rounded-md border border-warn/40 bg-warn/10 p-3 text-xs text-foreground space-y-1">
            <p className="font-semibold text-warn-text">No hourly reading logged this shift yet</p>
            <p className="text-muted-foreground">
              Log the hourly round first, or open Shift quality directly inside the Hourly form to record it together.
            </p>
          </div>
        )}

        {!isLoading && targetRow && (
          <>
            <p className="text-xs text-muted-foreground tabular-nums">
              Attaching to {fmtDateTime(targetRow.reading_datetime)} reading.
              {shiftInfo?.existingSample && (
                <> Previous sample recorded at {fmtTime(shiftInfo.existingSample.reading_datetime)}.</>
              )}
            </p>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <Label htmlFor="sq-feed-ph" className="text-xs">Feed pH</Label>
                <Input
                  id="sq-feed-ph"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={feedPh}
                  onChange={(e) => setFeedPh(e.target.value)}
                  className={isPhWarn(feedPh) ? 'border-warn tabular-nums min-h-10' : 'tabular-nums min-h-10'}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sq-perm-ph" className="text-xs">Permeate pH</Label>
                <Input
                  id="sq-perm-ph"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={permPh}
                  onChange={(e) => setPermPh(e.target.value)}
                  className={isPhWarn(permPh) ? 'border-warn tabular-nums min-h-10' : 'tabular-nums min-h-10'}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sq-rej-ph" className="text-xs">Reject pH</Label>
                <Input
                  id="sq-rej-ph"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={rejPh}
                  onChange={(e) => setRejPh(e.target.value)}
                  className={isPhWarn(rejPh) ? 'border-warn tabular-nums min-h-10' : 'tabular-nums min-h-10'}
                />
              </div>
            </div>

            {(isPhWarn(feedPh) || isPhWarn(permPh) || isPhWarn(rejPh)) && (
              <p className="text-xs text-warn-text">Note: one or more pH values are outside 5.0–9.0.</p>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="sq-temp" className="text-xs">Temperature (°C)</Label>
                <Input
                  id="sq-temp"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={tempC}
                  onChange={(e) => setTempC(e.target.value)}
                  className="tabular-nums min-h-10"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sq-turb" className="text-xs">Turbidity (NTU)</Label>
                <Input
                  id="sq-turb"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={turbidity}
                  onChange={(e) => setTurbidity(e.target.value)}
                  className={turbWarn ? 'border-warn tabular-nums min-h-10' : 'tabular-nums min-h-10'}
                />
              </div>
            </div>

            {turbWarn && (
              <p className="text-xs text-warn-text">Note: turbidity is above 1.0 NTU.</p>
            )}
          </>
        )}
      </div>
    </ResponsiveDialog>
  );
}
