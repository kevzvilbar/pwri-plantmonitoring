import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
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
import { Checkbox } from '@/components/ui/checkbox';
import { DateTimePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { previousBackwashEnds } from '../../pretreatment/roundSchedule';
import { getTrainLabel, type ActivityTrainRef } from '../activitySummary';

interface UnitDraft {
  selected: boolean;
  meterStart: string;
  meterEnd: string;
  bwStart: string;
  bwEnd: string;
}

export interface BackwashLogDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plantId: string;
  trains: readonly ActivityTrainRef[];
  defaultTrainId?: string | null;
  isSynchronized: boolean;
}

export function BackwashLogDialog({
  open,
  onOpenChange,
  plantId,
  trains,
  defaultTrainId,
  isSynchronized,
}: BackwashLogDialogProps) {
  const qc = useQueryClient();
  const { user, profile, activeOperator } = useAuth();
  const [trainId, setTrainId] = useState<string>('');
  const [dt, setDt] = useState<string>(() => format(new Date(), "yyyy-MM-dd'T'HH:mm"));
  const [syncStart, setSyncStart] = useState('');
  const [syncEnd, setSyncEnd] = useState('');
  const [syncMeterStart, setSyncMeterStart] = useState('');
  const [syncMeterEnd, setSyncMeterEnd] = useState('');
  const [units, setUnits] = useState<Record<number, UnitDraft>>({});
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
    setSyncStart('');
    setSyncEnd('');
    setSyncMeterStart('');
    setSyncMeterEnd('');
    setUnits({});
    setRemarks('');
    setErrorMsg(null);
  }, [open, defaultTrainId, trains]);

  const selectedTrain = useMemo(
    () => trains.find((t) => t.id === trainId) ?? null,
    [trains, trainId],
  );
  const unitCount = Math.max(0, selectedTrain?.num_afm ?? 0);

  const { data: prevEnds = {} } = useQuery<Record<number, number>>({
    queryKey: ['ro-prev-bw-dialog', trainId],
    enabled: open && Boolean(trainId) && unitCount > 0,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('ro_pretreatment_readings')
        .select('mmf_readings')
        .eq('train_id', trainId)
        .not('mmf_readings', 'eq', '[]')
        .order('reading_datetime', { ascending: false })
        .limit(100);
      if (error) throw error;
      return previousBackwashEnds(data ?? []);
    },
  });

  // Pre-fill synchronized meter start once previous ends load.
  useEffect(() => {
    if (!open || !isSynchronized || syncMeterStart || unitCount === 0) return;
    const first = prevEnds[1];
    if (
      first != null &&
      Array.from({ length: unitCount }, (_, i) => prevEnds[i + 1]).every((v) => v === first)
    ) {
      setSyncMeterStart(String(first));
    }
  }, [open, isSynchronized, syncMeterStart, unitCount, prevEnds]);

  const setUnitField = (u: number, patch: Partial<UnitDraft>) => {
    setUnits((prev) => {
      const existing: UnitDraft = prev[u] ?? {
        selected: false,
        meterStart: '',
        meterEnd: '',
        bwStart: '',
        bwEnd: '',
      };
      return { ...prev, [u]: { ...existing, ...patch } };
    });
  };

  const syncVolume =
    syncMeterStart !== '' && syncMeterEnd !== '' && Number(syncMeterEnd) >= Number(syncMeterStart)
      ? +(Number(syncMeterEnd) - Number(syncMeterStart)).toFixed(2)
      : null;

  const handleSave = async () => {
    setErrorMsg(null);
    if (!plantId || !trainId) {
      setErrorMsg('Select a train first.');
      return;
    }
    const parsedDt = new Date(dt);
    if (Number.isNaN(parsedDt.getTime())) {
      setErrorMsg('Enter a valid log date and time.');
      return;
    }

    const mmfReadings: { unit: number; meter_start: number | null; meter_end: number | null }[] = [];
    const afmUnits: {
      unit: number;
      backwash_start: string | null;
      backwash_end: string | null;
      in_psi: null;
      out_psi: null;
      dp_psi: null;
    }[] = [];

    if (isSynchronized) {
      if (syncMeterStart === '' || syncMeterEnd === '') {
        setErrorMsg('Enter both Meter Reading Start and End for the backwash.');
        return;
      }
      if (!Number.isFinite(Number(syncMeterStart)) || !Number.isFinite(Number(syncMeterEnd))) {
        setErrorMsg('Backwash meter readings must be valid numbers.');
        return;
      }
      if (Number(syncMeterEnd) < Number(syncMeterStart)) {
        setErrorMsg('Meter Reading End cannot be less than Start.');
        return;
      }
      const startIso = syncStart ? new Date(syncStart).toISOString() : null;
      const endIso = syncEnd ? new Date(syncEnd).toISOString() : null;
      const count = unitCount || 1;
      for (let u = 1; u <= count; u++) {
        mmfReadings.push({
          unit: u,
          meter_start: Number(syncMeterStart),
          meter_end: Number(syncMeterEnd),
        });
        afmUnits.push({
          unit: u,
          backwash_start: startIso,
          backwash_end: endIso,
          in_psi: null,
          out_psi: null,
          dp_psi: null,
        });
      }
    } else {
      const selectedNums = Object.entries(units)
        .filter(([, draft]) => draft.selected)
        .map(([k]) => Number(k))
        .sort((a, b) => a - b);

      if (selectedNums.length === 0) {
        setErrorMsg('Select at least one AFM/MMF unit that was backwashed.');
        return;
      }

      for (const u of selectedNums) {
        const draft = units[u];
        if (!draft) continue;
        if (draft.meterStart === '' || draft.meterEnd === '') {
          setErrorMsg(`AFM/MMF ${u}: enter both Meter Reading Start and End.`);
          return;
        }
        const ms = Number(draft.meterStart);
        const me = Number(draft.meterEnd);
        if (!Number.isFinite(ms) || !Number.isFinite(me)) {
          setErrorMsg(`AFM/MMF ${u}: meter readings must be valid numbers.`);
          return;
        }
        if (me < ms) {
          setErrorMsg(`AFM/MMF ${u}: Meter Reading End cannot be less than Start.`);
          return;
        }
        mmfReadings.push({ unit: u, meter_start: ms, meter_end: me });
        afmUnits.push({
          unit: u,
          backwash_start: draft.bwStart ? new Date(draft.bwStart).toISOString() : null,
          backwash_end: draft.bwEnd ? new Date(draft.bwEnd).toISOString() : null,
          in_psi: null,
          out_psi: null,
          dp_psi: null,
        });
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
      const { error } = await supabase.from('ro_pretreatment_readings').insert({
        plant_id: plantId,
        train_id: trainId,
        reading_datetime: parsedDt.toISOString(),
        backwash_start: isSynchronized && syncStart ? new Date(syncStart).toISOString() : null,
        backwash_end: isSynchronized && syncEnd ? new Date(syncEnd).toISOString() : null,
        mmf_readings: mmfReadings,
        afm_units: afmUnits,
        booster_pumps: [],
        filter_housings: [],
        cartridge_filter_housings: [],
        hpp_target_pressure_psi: null,
        bag_filters_changed: null,
        remarks: remarks.trim() || null,
        incomplete_reason: 'Event: Backwash',
        recorded_by: activeOperator?.id ?? null,
      });
      if (error) throw error;

      toast.success(
        `${selectedTrain ? getTrainLabel(selectedTrain) : 'RO train'}: backwash logged`,
      );
      hapticTick();
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['ro-activity-history'] }),
        qc.invalidateQueries({ queryKey: ['ro-prev'] }),
        qc.invalidateQueries({ queryKey: ['ro-prev-bw-dialog'] }),
        qc.invalidateQueries({ queryKey: ['ro-overview'] }),
        qc.invalidateQueries({ queryKey: ['ro-pretreat'] }),
        qc.invalidateQueries({ queryKey: ['ro-shift-log'] }),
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
      title="Log AFM/MMF backwash"
      description="Standalone event log — does not block or duplicate your hourly operational reading."
      className="sm:max-w-lg"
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
            {saving ? 'Saving…' : 'Save backwash'}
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="bw-dialog-train" className="text-xs">RO train</Label>
            <select
              id="bw-dialog-train"
              value={trainId}
              onChange={(e) => {
                setTrainId(e.target.value);
                setUnits({});
                setSyncMeterStart('');
              }}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {trains.map((t) => (
                <option key={t.id} value={t.id}>{getTrainLabel(t)}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="bw-dialog-dt" className="text-xs">Logged at</Label>
            <DateTimePicker
              id="bw-dialog-dt"
              value={dt}
              onChange={setDt}
              size="sm"
              className="w-full font-mono-num"
              placeholder="Select date & time"
            />
          </div>
        </div>

        {isSynchronized ? (
          <div className="rounded-md border p-3 space-y-3 bg-muted/20">
            <p className="text-xs text-muted-foreground">
              This plant runs synchronized backwash across all {unitCount || 1} AFM/MMF unit(s).
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="bw-sync-start" className="text-xs">Started (optional)</Label>
                <DateTimePicker
                  id="bw-sync-start"
                  value={syncStart}
                  onChange={setSyncStart}
                  size="sm"
                  className="w-full font-mono-num"
                  placeholder="Start time"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="bw-sync-end" className="text-xs">Ended (optional)</Label>
                <DateTimePicker
                  id="bw-sync-end"
                  value={syncEnd}
                  onChange={setSyncEnd}
                  size="sm"
                  className="w-full font-mono-num"
                  placeholder="End time"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="bw-sync-m-start" className="text-xs">Meter start</Label>
                <Input
                  id="bw-sync-m-start"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={syncMeterStart}
                  onChange={(e) => setSyncMeterStart(e.target.value)}
                  className="tabular-nums min-h-10"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="bw-sync-m-end" className="text-xs">Meter end</Label>
                <Input
                  id="bw-sync-m-end"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={syncMeterEnd}
                  onChange={(e) => setSyncMeterEnd(e.target.value)}
                  className="tabular-nums min-h-10"
                />
              </div>
            </div>
            {syncVolume != null && (
              <p className="text-xs text-muted-foreground tabular-nums">
                Backwash volume: <span className="font-semibold text-foreground">{syncVolume} m³</span>
              </p>
            )}
          </div>
        ) : unitCount === 0 ? (
          <p className="rounded-md border p-3 text-xs text-muted-foreground">
            This train has no AFM/MMF units configured in Train Settings.
          </p>
        ) : (
          <div className="space-y-2">
            <p className="text-xs font-medium text-foreground">Select backwashed unit(s)</p>
            {Array.from({ length: unitCount }, (_, i) => i + 1).map((u) => {
              const row = units[u] ?? {
                selected: false,
                meterStart: '',
                meterEnd: '',
                bwStart: '',
                bwEnd: '',
              };
              const prevEnd = prevEnds[u];
              const vol =
                row.meterStart !== '' && row.meterEnd !== '' && Number(row.meterEnd) >= Number(row.meterStart)
                  ? +(Number(row.meterEnd) - Number(row.meterStart)).toFixed(2)
                  : null;
              return (
                <div key={u} className="rounded-md border p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <Checkbox
                        id={`bw-unit-${u}`}
                        checked={row.selected}
                        onCheckedChange={(checked) =>
                          setUnitField(u, {
                            selected: Boolean(checked),
                            meterStart:
                              row.meterStart || (checked && prevEnd != null ? String(prevEnd) : ''),
                          })
                        }
                      />
                      <Label htmlFor={`bw-unit-${u}`} className="text-sm font-medium cursor-pointer">
                        AFM/MMF {u}
                      </Label>
                    </div>
                    {prevEnd != null && (
                      <span className="text-xs text-muted-foreground tabular-nums">
                        Prev end: {prevEnd}
                      </span>
                    )}
                  </div>

                  {row.selected && (
                    <div className="space-y-2.5 pt-1">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <Label htmlFor={`bw-u-${u}-start`} className="text-xs">Started (optional)</Label>
                          <DateTimePicker
                            id={`bw-u-${u}-start`}
                            value={row.bwStart}
                            onChange={(val) => setUnitField(u, { bwStart: val })}
                            size="sm"
                            className="w-full font-mono-num"
                            placeholder="Start time"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor={`bw-u-${u}-end`} className="text-xs">Ended (optional)</Label>
                          <DateTimePicker
                            id={`bw-u-${u}-end`}
                            value={row.bwEnd}
                            onChange={(val) => setUnitField(u, { bwEnd: val })}
                            size="sm"
                            className="w-full font-mono-num"
                            placeholder="End time"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <Label htmlFor={`bw-u-${u}-ms`} className="text-xs">Meter start</Label>
                          <Input
                            id={`bw-u-${u}-ms`}
                            type="number"
                            inputMode="decimal"
                            step="any"
                            value={row.meterStart}
                            onChange={(e) => setUnitField(u, { meterStart: e.target.value })}
                            className="tabular-nums min-h-10"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor={`bw-u-${u}-me`} className="text-xs">Meter end</Label>
                          <Input
                            id={`bw-u-${u}-me`}
                            type="number"
                            inputMode="decimal"
                            step="any"
                            value={row.meterEnd}
                            onChange={(e) => setUnitField(u, { meterEnd: e.target.value })}
                            className="tabular-nums min-h-10"
                          />
                        </div>
                      </div>
                      {vol != null && (
                        <p className="text-xs text-muted-foreground tabular-nums">
                          Volume: <span className="font-semibold text-foreground">{vol} m³</span>
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="space-y-1">
          <Label htmlFor="bw-dialog-remarks" className="text-xs">Remarks (optional)</Label>
          <Textarea
            id="bw-dialog-remarks"
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="e.g. High ΔP triggered scheduled backwash"
            rows={2}
          />
        </div>
      </div>
    </ResponsiveDialog>
  );
}
