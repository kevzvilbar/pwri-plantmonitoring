import {fmtIsoDate,fmtDateTime} from '@/shared/format';
import {useNow} from '@/hooks/useNow';
import {plantDayBounds} from '@/features/shift/plantDay';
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
import { powerInterval } from '../../pretreatment/roundSchedule';
import { getTrainLabel, type ActivityTrainRef } from '../activitySummary';

interface TodayRoRow {
  id: string;
  reading_datetime: string;
  feed_flow: number | null;
  permeate_flow: number | null;
  incomplete_reason: string | null;
}

interface PowerBaseline {
  previous: number | null;
  minutes: number | null;
  volume: number | null;
  lastAt: string | null;
  recordedToday: boolean;
}

export interface TrainPowerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plantId: string;
  trains: readonly ActivityTrainRef[];
  defaultTrainId?: string | null;
  onOpenInHourlyForm: (trainId: string) => void;
}

export function TrainPowerDialog({
  open,
  onOpenChange,
  plantId,
  trains,
  defaultTrainId,
  onOpenInHourlyForm,
}: TrainPowerDialogProps) {
  const qc = useQueryClient();
  const { user, profile, activeOperator } = useAuth();
  const [trainId, setTrainId] = useState('');
  const [reading, setReading] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const initialTrain =
      (defaultTrainId && trains.some((t) => t.id === defaultTrainId) ? defaultTrainId : null) ??
      trains[0]?.id ??
      '';
    setTrainId(initialTrain);
    setReading('');
    setErrorMsg(null);
  }, [open, defaultTrainId, trains]);

  const selectedTrain = useMemo(
    () => trains.find((t) => t.id === trainId) ?? null,
    [trains, trainId],
  );

  const day = fmtIsoDate(useNow());
  const { data: targetRow, isLoading: targetLoading, isError: targetFailed, isPaused: targetPaused, refetch: retryTarget } = useQuery<TodayRoRow | null>({
    queryKey: ['ro-power-target-today', trainId, day],
    enabled: open && Boolean(trainId),
    queryFn: async () => {
      const [start,end] = plantDayBounds(day);
      const { data, error } = await supabase
        .from('ro_train_readings')
        .select('id, reading_datetime, feed_flow, permeate_flow, incomplete_reason')
        .eq('plant_id', plantId)
        .eq('train_id', trainId)
        .gte('reading_datetime',start).lt('reading_datetime',end)
        .order('reading_datetime', { ascending: false })
        .limit(30);
      if (error) throw error;
      const active = ((data ?? []) as TodayRoRow[]).filter((row) => !isOfflineRORecord(row));
      return active[0] ?? null;
    },
  });

  const { data: baseline, isError: baselineFailed, isPaused: baselinePaused, refetch: retryBaseline } = useQuery<PowerBaseline>({
    queryKey: ['ro-power-dialog-baseline', trainId, targetRow?.id ?? 'none'],
    enabled: open && Boolean(trainId) && Boolean(targetRow),
    queryFn: async () => {
      const targetAt = targetRow?.reading_datetime ?? new Date().toISOString();
      const { data: last, error } = await supabase
        .from('ro_train_readings')
        .select('reading_datetime, power_meter_reading_kwh')
        .eq('plant_id', plantId)
        .eq('train_id', trainId)
        .not('power_meter_reading_kwh', 'is', null)
        .lt('reading_datetime', targetAt)
        .order('reading_datetime', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      if (!last || last.power_meter_reading_kwh == null) {
        return { previous: null, minutes: null, volume: null, lastAt: null, recordedToday: false };
      }

      const from = new Date(last.reading_datetime);
      const to = new Date(targetAt);
      const minutes = (to.getTime() - from.getTime()) / 60_000;
      const { data: intervalRows, error: intervalErr } = await supabase
        .from('ro_train_readings')
        .select('permeate_meter_delta')
        .eq('plant_id', plantId)
        .eq('train_id', trainId)
        .gt('reading_datetime', last.reading_datetime)
        .lte('reading_datetime', targetAt)
        .limit(500);
      if (intervalErr) throw intervalErr;

      const rows = intervalRows ?? [];
      const volume =
        rows.length >= 500 || rows.some((r) => r.permeate_meter_delta == null)
          ? null
          : rows.reduce((sum, r) => sum + Number(r.permeate_meter_delta), 0);

      return {
        previous: last.power_meter_reading_kwh,
        minutes,
        volume,
        lastAt: last.reading_datetime,
        recordedToday: fmtIsoDate(from) === fmtIsoDate(to),
      };
    },
  });

  const computed = useMemo(
    () =>
      powerInterval(
        baseline?.previous ?? null,
        reading,
        baseline?.minutes ?? null,
        baseline?.volume ?? null,
      ),
    [baseline, reading],
  );

  const unavailable = targetFailed || targetPaused || !baseline || baselineFailed || baselinePaused;
  const handleSave = async () => {
    if (unavailable || saving) return;
    setErrorMsg(null);
    if (!targetRow) {
      setErrorMsg('No active hourly reading found today yet.');
      return;
    }
    const numeric = Number(reading);
    if (reading === '' || !Number.isFinite(numeric) || numeric < 0) {
      setErrorMsg('Enter a valid power meter reading (kWh).');
      return;
    }
    if (baseline?.previous != null && numeric < baseline.previous) {
      setErrorMsg(`Reading (${numeric}) cannot be lower than previous (${baseline.previous} kWh).`);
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
      const { error } = await supabase
        .from('ro_train_readings')
        .update({
          power_meter_reading_kwh: numeric,
          power_delta_kwh: computed.pwrDelta,
          power_avg_kw: computed.pwrKw,
          specific_energy_kwh_m3: computed.secEnergy,
          shared_power_meter_group: selectedTrain?.shared_power_meter_group ?? null,
        })
        .eq('id', targetRow.id)
        .eq('plant_id', plantId)
        .eq('train_id', trainId)
        .select('id')
        .single();
      if (error) throw error;

      toast.success(
        `${selectedTrain ? getTrainLabel(selectedTrain) : 'RO train'}: power meter saved`,
      );
      hapticTick();
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['my-shift-summary'] }),
        qc.invalidateQueries({ queryKey: ['ro-power-period'] }),
        qc.invalidateQueries({ queryKey: ['ro-power-target-today'] }),
        qc.invalidateQueries({ queryKey: ['ro-power-dialog-baseline'] }),
        qc.invalidateQueries({ queryKey: ['ro-activity-history'] }),
        qc.invalidateQueries({ queryKey: ['ro-prev'] }),
        qc.invalidateQueries({ queryKey: ['dash-power-today'] }),
        qc.invalidateQueries({ queryKey: ['dash-costs-today'] }),
        qc.invalidateQueries({ queryKey: ['ro-overview'] }),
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
      title="Log daily power meter"
      description="Records the kWh meter reading onto today's latest hourly reading without altering water meters."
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
              {saving ? 'Saving…' : 'Save power reading'}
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
          <Label htmlFor="pw-dialog-train" className="text-xs">RO train</Label>
          <select
            id="pw-dialog-train"
            value={trainId}
            onChange={(e) => setTrainId(e.target.value)}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {trains.map((t) => (
              <option key={t.id} value={t.id}>{getTrainLabel(t)}</option>
            ))}
          </select>
        </div>

        {selectedTrain?.shared_power_meter_group && (
          <p className="rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            Shared power meter group: <strong className="text-foreground">{selectedTrain.shared_power_meter_group}</strong>
          </p>
        )}

        {(targetFailed || targetPaused) && (
          <p role="alert" className="text-sm">
            Couldn’t check hourly readings.{' '}
            <button type="button" className="underline" onClick={() => void retryTarget()}>Retry</button>
          </p>
        )}

        {targetRow && (baselineFailed || baselinePaused) && (
          <p role="alert" className="text-sm">
            Couldn’t check the previous power reading.{' '}
            <button type="button" className="underline" onClick={() => void retryBaseline()}>Retry</button>
          </p>
        )}
        {targetRow && !baseline && !baselineFailed && !baselinePaused && (
          <p role="status" className="text-sm">Checking the previous power reading…</p>
        )}

        {targetLoading && (
          <p role="status" className="text-xs text-muted-foreground">Checking today&apos;s readings…</p>
        )}

        {!targetLoading && !targetFailed && !targetPaused && !targetRow && (
          <div className="rounded-md border border-warn/40 bg-warn/10 p-3 text-xs text-foreground space-y-1">
            <p className="font-semibold text-warn-text">No hourly reading logged today yet</p>
            <p className="text-muted-foreground">
              Log the hourly round first, or open Daily power inside the Hourly form.
            </p>
          </div>
        )}

        {!targetLoading && targetRow && (
          <>
            <p className="text-xs text-muted-foreground tabular-nums">
              Attaching to {fmtDateTime(targetRow.reading_datetime)} reading.
              {baseline?.previous != null && (
                <> Previous: {baseline.previous.toLocaleString('en-PH', { maximumFractionDigits: 2 })} kWh</>
              )}
              {baseline?.lastAt && <> ({fmtDateTime(baseline.lastAt)})</>}
            </p>

            <div className="space-y-1">
              <Label htmlFor="pw-dialog-kwh" className="text-xs">Current reading (kWh)</Label>
              <Input
                id="pw-dialog-kwh"
                type="number"
                inputMode="decimal"
                step="any"
                value={reading}
                onChange={(e) => setReading(e.target.value)}
                placeholder={baseline?.previous != null ? `Prev ${baseline.previous}` : 'Enter kWh'}
                className="tabular-nums min-h-10"
              />
            </div>

            {computed.pwrDelta != null && (
              <div className="grid grid-cols-3 gap-2 rounded-md border bg-muted/30 p-2.5 text-center tabular-nums">
                <div>
                  <p className="text-2xs text-muted-foreground">Δ kWh</p>
                  <p className="text-sm font-semibold">{computed.pwrDelta.toLocaleString('en-PH', { maximumFractionDigits: 1 })}</p>
                </div>
                <div>
                  <p className="text-2xs text-muted-foreground">Avg kW</p>
                  <p className="text-sm font-semibold">{computed.pwrKw != null ? computed.pwrKw.toFixed(1) : '—'}</p>
                </div>
                <div>
                  <p className="text-2xs text-muted-foreground">SEC</p>
                  <p className="text-sm font-semibold">{computed.secEnergy != null ? `${computed.secEnergy.toFixed(2)}` : '—'}</p>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </ResponsiveDialog>
  );
}
