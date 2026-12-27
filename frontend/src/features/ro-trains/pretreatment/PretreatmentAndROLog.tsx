import { plantTimestamp } from '../lib/plantTimestamp';
import { HourlyProgress, useHourProgress } from './HourlyProgress';
import { useRoundDraft } from './hooks/useRoundDraft';
import { isShiftField, resolveBoosters } from './roundSchedule';
import { useRoundSchedule } from './hooks/useRoundSchedule';
import { useState, useMemo, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useAppStore } from '@/store/appStore';
import { usePlants } from '@/hooks/usePlants';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { format, isSameHour } from 'date-fns';
import { ExportButton } from '@/components/ExportButton';
import { Upload, Loader2 } from 'lucide-react';
import { ImportROReadingsDialog } from '@/features/ro-trains';

import { DowntimeResolutionCard, OfflineDetailsPanel, OfflineLockedCard } from './components/OfflineTrainBanner';
import { PlantTrainSelector } from './components/PlantTrainSelector';
import { OnlineStatusToggle } from './components/OnlineStatusToggle';
import { PretreatmentStagesContainer } from './components/PretreatmentStagesContainer';
import { RoVesselContainer } from './components/RoVesselContainer';
import { usePretreatmentFormState } from './hooks/usePretreatmentFormState';
import { usePretreatmentData } from './hooks/usePretreatmentData';
import { usePretreatmentCalculations } from './hooks/usePretreatmentCalculations';
import { usePretreatmentActions } from './hooks/usePretreatmentActions';
import { invalidateAllRoQueries } from './hooks/useRoQueryInvalidation';
import { isWasActuallyRunningReason, WAS_ACTUALLY_RUNNING_REASON } from '@/lib/trainUptimeExemption';
import { TWO_HOURS_MS } from '@/lib/autoOfflineThreshold';
import { trainEmFlags } from '@/lib/trainEmMeter';
import { trainMeterFlags } from '@/lib/trainMeterPresence';
import { hapticTick } from '@/lib/haptics';
import { loadThresholds } from '@/features/compliance';
import { HourlyComplianceStrip } from './components/HourlyComplianceStrip';
import type { ROActivityKind } from '../activities/activitySummary';

export interface PretreatmentAndROLogProps {
  initialPlantId?: string;
  initialTrainId?: string;
  onFinish?: () => void;
  onOpenActivity?: (kind: ROActivityKind) => void;
  expandOptional?: 'quality' | 'power' | null;
}

export function PretreatmentAndROLog({
  initialPlantId, initialTrainId, onFinish,
  onOpenActivity,
  expandOptional = null,
}: PretreatmentAndROLogProps = {}) {
  const { selectedPlantId } = useAppStore();
  // Persist plant + train selection across tab switches / browser-focus changes
  const [plantId, setPlantIdState] = useState<string>(() => {
    if (initialPlantId) return initialPlantId;
    try { return selectedPlantId || sessionStorage.getItem('pretreat:plantId') || ''; } catch { return ''; }
  });
  const setPlantId = (v: string) => {
    try { sessionStorage.setItem('pretreat:plantId', v); } catch { /* ignore */ }
    setPlantIdState(v);
  };
  const [trainId, setTrainIdState] = useState<string>(() => {
    if (initialTrainId) return initialTrainId;
    try { return sessionStorage.getItem('pretreat:trainId') ?? ''; } catch { return ''; }
  });
  const setTrainId = (v: string) => {
    try { sessionStorage.setItem('pretreat:trainId', v); } catch { /* ignore */ }
    setTrainIdState(v);
    if (onFinish && v) {
      const query = new URLSearchParams(searchParams);
      query.set('train', v);
      query.delete('section');
      setSearchParams(query, { replace: true });
    }
  };

  const [dt, setDt] = useState(format(new Date(), "yyyy-MM-dd'T'HH:mm"));
  const [manualTime, setManualTime] = useState(false);
  const { user, activeOperator } = useAuth();
  const owner = [user?.id, activeOperator?.id].join('/');
  const roundKey = [owner, plantId, trainId, dt.slice(0, 13)].join(':');
  const draftStarted = useMemo(() => ({ current: false }), [roundKey]);
  useEffect(() => {
    if (manualTime) return;
    const refreshHour = () => {
      if (draftStarted.current) return;
      const now = new Date();
      setDt(value => isSameHour(new Date(value), now) ? value : format(now, "yyyy-MM-dd'T'HH:mm"));
    };
    const timer = window.setInterval(refreshHour, 15000);
    window.addEventListener('focus', refreshHour);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshHour);
    };
  }, [manualTime, draftStarted]);

  // ── Sync with global plant selector (TopBar) ───────────────────────────────
  const lastSyncedPlantRef = useRef<string | null>(selectedPlantId);
  useEffect(() => {
    if (onFinish || selectedPlantId === lastSyncedPlantRef.current) return;
    lastSyncedPlantRef.current = selectedPlantId;
    setPlantId(selectedPlantId ?? '');
    setTrainId('');
  }, [selectedPlantId, onFinish]);

  // ── Deep-link from an alert/notification ──────────────────────────────────
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    if (onFinish) return;
    const deepPlant = searchParams.get('plant');
    const deepTrain = searchParams.get('train');
    if (!deepPlant && !deepTrain) return;
    if (deepPlant) {
      lastSyncedPlantRef.current = deepPlant;
      setPlantId(deepPlant);
      useAppStore.getState().setSelectedPlantId(deepPlant);
    }
    if (deepTrain) setTrainId(deepTrain);
    const sp = new URLSearchParams(searchParams);
    sp.delete('plant'); sp.delete('train');
    setSearchParams(sp, { replace: true });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // ── Form state & data hooks ───────────────────────────────────────────────


  return <TrainRound onFinish={onFinish} draftStarted={draftStarted} key={roundKey}
    plantId={plantId} trainId={trainId} dt={dt} setDt={value => { setManualTime(true); setDt(value); }} setTrainId={setTrainId}
    onOpenActivity={onOpenActivity} expandOptional={expandOptional}
    changePlant={(id) => {
      lastSyncedPlantRef.current = id;
      setPlantId(id);
      setTrainId('');
      useAppStore.getState().setSelectedPlantId(id);
    }} />;
}

function TrainRound({ onFinish, draftStarted, plantId, trainId, dt, setDt, setTrainId, changePlant, onOpenActivity, expandOptional }: {
  onFinish?: () => void;
  draftStarted: React.MutableRefObject<boolean>;
  plantId: string; trainId: string; dt: string;
  setDt: (value: string) => void; setTrainId: (value: string) => void; changePlant: (value: string) => void;
  onOpenActivity?: (kind: ROActivityKind) => void;
  expandOptional?: 'quality' | 'power' | null;
}) {
  const qc = useQueryClient();
  const { user, activeOperator, isManager } = useAuth();
  const [showImport, setShowImport] = useState(false);
  const { addAlerts } = useAppStore();
  const { data: plants } = usePlants();
  // Shares ['thresholds', scope] cache with ROTrainsPage.tsx (zero extra egress).
  const { data: thresholds } = useQuery({
    queryKey: ['thresholds', plantId || 'global'],
    queryFn: () => loadThresholds(plantId || 'global'),
    staleTime: 60_000,
  });

  const draft = usePretreatmentFormState(trainId, null);
  const plant = useMemo(() => plants?.find((p) => p.id === plantId), [plants, plantId]);
  const isSynchronized = (plant as any)?.backwash_mode === 'synchronized';

  const data = usePretreatmentData(plantId, trainId, draft.roValues, dt);
  const { train, meterCfg, siblingTrains, latestStatusLog } = data;
  const progress = useHourProgress(plantId, data.trains ?? [], dt, trainId);
  const draftKey = (user?.id || activeOperator?.id) && trainId && plantId && dt
    ? ['pwri-round-v1', user?.id, activeOperator?.id, plantId, trainId, dt.slice(0, 13)].join(':') : '';
  const roundStart = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (onFinish) roundStart.current?.scrollIntoView?.({ block: 'start' });
  }, [trainId]);
  const finishAfterSave = useRef(false);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const recovery = useRoundDraft(draftKey, draft, draftStarted);

  const meterFlags = trainMeterFlags(train);
  const showFeedMeter = !((train as any)?.unit_type === 'secondary') && meterFlags.feed;
  const showPermeateMeter = meterFlags.permeate;
  const showRejectMeter = meterFlags.reject;
  const showPowerMeter = meterCfg.ro_has_per_train_electricity ?? true;
  const hourlyQuality = meterCfg.ro_quality_frequency === 'hourly';
  const hourlyPower = meterCfg.ro_power_frequency === 'hourly';
  const productionLabel = meterCfg.ro_production_source === 'permeate' ? 'Permeate / Production' : 'Permeate / Product';

  // Per-stream EM-vs-manual flags from the train's configuration
  const emFlags = trainEmFlags(train);
  const plantFilterHousingType: 'Cartridge Filter' | 'Bag Filter' =
    (plant as any)?.filter_housing_type ?? 'Cartridge Filter';
  const cartridgeHousingLabel =
    plantFilterHousingType === 'Bag Filter' ? 'Filter Housing (Pre-filter)' : 'Cartridge Housing (Pre-filter)';
  const changedElementLabel =
    plantFilterHousingType === 'Bag Filter' ? 'Bag Filters Changed Today' : 'Cartridges Changed Today';

  const boosterConfig = useMemo(() => {
    const raw = train?.booster_pump_targets as any;
    if (!raw || typeof raw !== 'object') return null;
    return {
      psiMode: raw.psi_mode !== false,
      targets: (raw.targets && typeof raw.targets === 'object') ? raw.targets : {},
    };
  }, [train?.booster_pump_targets]);

  // Keep the configured targets in sync across display, validation and saving.
  const form = {
    ...draft,
    boosters: resolveBoosters(draft.boosters, train?.num_booster_pumps ?? 0, boosterConfig),
  };

  const sharedPowerGroup: string | null = (train as any)?.shared_power_meter_group ?? null;
  const isSharedPowerMeter = !!sharedPowerGroup;

  const {
    setHppTarget,
    setTrainOnline,
    setOfflineStart,
    setOfflineEnd,
    setOfflineReason,
    setOfflineReasonOther,
    setExemptionSubreason,
    setExemptionDetail,
  } = form;

  // Auto-fill from configured setpoint
  useEffect(() => {
    setHppTarget(train?.hpp_target_pressure_psi != null ? String(train.hpp_target_pressure_psi) : '');
  }, [train?.id, train?.hpp_target_pressure_psi, setHppTarget]);

  // Auto-set offline when train is offline in DB or has no readings in past 2 hours.
  // Wait for isStatusLoading to settle before locking in a default — prevReadings/
  // prevPretreatReadings resolve independently of the trains query, so applying this
  // the instant `train` loads can lock in a default computed from a stale/missing
  // lastReadingTime (and never re-check, since it only runs once per train).
  //
  // Key the guard on "trainId + settled" so the effect re-runs once after loading
  // completes. Without the ":settled" suffix the effect fires when the train first
  // mounts (loading = true, skipped by the guard), sets the ref, then when loading
  // flips to false the guard sees the same trainId and skips — leaving offlineReason
  // stuck at '' even when latestStatusLog.reason already holds "High Pressure trip".
  const autoInitializedTrainId = useRef<string | null>(null);
  useEffect(() => {
    if (!train) return;
    if (data.isStatusLoading) return;
    const guardKey = `${train.id}:settled`;
    if (autoInitializedTrainId.current !== guardKey) {
      autoInitializedTrainId.current = guardKey;
      if (data.isEffectivelyOffline) {
        setTrainOnline(false);
        // Requirement: "The start time of the offline period will be set automatically from the auto-flag trigger time."
        const triggerTime = latestStatusLog?.confirmed_at
          ? new Date(latestStatusLog.confirmed_at)
          : data.lastReadingTime
            ? new Date(new Date(data.lastReadingTime).getTime() + TWO_HOURS_MS)
            : new Date(dt);
        setOfflineStart(format(triggerTime, "yyyy-MM-dd'T'HH:mm"));
        setOfflineEnd('');
        setOfflineReason(
          latestStatusLog?.reason && !latestStatusLog.reason.startsWith('Auto-flagged')
            ? latestStatusLog.reason
            : ''
        );
      } else {
        setTrainOnline(true);
        setOfflineStart('');
        setOfflineEnd('');
        setOfflineReason('');
        setOfflineReasonOther('');
        // Pre-select a default sub-reason so the one-click shortcut is
        // immediately submittable — the operator can still change it before saving.
        setExemptionSubreason('operator_failed_to_encode');
        setExemptionDetail('');
      }
    }
  }, [
    train,
    data.isStatusLoading,
    data.isEffectivelyOffline,
    data.lastReadingTime,
    latestStatusLog?.confirmed_at,
    latestStatusLog?.reason,
    dt,
    setTrainOnline,
    setOfflineStart,
    setOfflineEnd,
    setOfflineReason,
    setOfflineReasonOther,
    setExemptionSubreason,
    setExemptionDetail,
  ]);

  // ── Calculations hook ─────────────────────────────────────────────────────
  const { shift, quality, energy } = useRoundSchedule(trainId, dt, showPowerMeter);
  const period = energy.data;
  const calc = usePretreatmentCalculations(
    form.roValues,
    data.prevFeedMeter,
    data.prevPermMeter,
    data.prevRejMeter,
    period?.previous ?? null,
    data.autoDurationMin,
    data.avgFeedFlowRate,
    data.avgPermFlowRate,
    data.avgRejFlowRate,
    form.anomalyRemarkFeed,
    form.anomalyRemarkPerm,
    form.anomalyRemarkRej,
    showRejectMeter,
    emFlags.feedIsEM,
    emFlags.permIsEM,
    emFlags.rejIsEM,
    { minutes: period?.minutes ?? null, priorVolume: period?.volume ?? null, online: form.trainOnline },
  );

  const wasOffline = Boolean(train && (train.status === 'Offline' || data.isEffectivelyOffline));
  // "Was actually running" exemption: the train never stopped, only the
  // encoding did — so Back Online At is not applicable and the downtime
  // resolution rules that require it must not apply.
  const isExemption = isWasActuallyRunningReason(form.offlineReason);
  const isDowntimeResolved = isExemption
    ? Boolean(form.offlineReason && form.offlineStart && form.exemptionSubreason)
    : wasOffline
    ? Boolean(
        form.offlineReason &&
        (form.offlineReason !== 'Other' || form.offlineReasonOther.trim()) &&
        form.offlineStart &&
        form.offlineEnd &&
        new Date(form.offlineEnd) <= new Date(dt) &&
        new Date(form.offlineStart) < new Date(form.offlineEnd)
      )
    : true;

  // Stay fully locked while the form is in the offline state — for BOTH real
  // downtime and the "was actually running" exemption. The operator's FIRST
  // save must be the offline/exemption record (which flips the train back to
  // Running); only after that save do the telemetry inputs unlock for a
  // normal online reading save.
  const isOfflineBlocked = !form.trainOnline || !isDowntimeResolved;
  const offlineReasonFinal = form.offlineReason === 'Other' ? form.offlineReasonOther : form.offlineReason;

  // Shortcut shared by the details panel + locked card: pre-select the
  // exemption for an auto-flagged train instead of logging downtime.
  const reportRunningInstead = () => {
    form.setTrainOnline(false);
    form.setOfflineReason(WAS_ACTUALLY_RUNNING_REASON);
    form.setOfflineEnd('');
  };

  const schedulePending = quality.isLoading || (showPowerMeter && energy.isLoading);
  const missingBaseline = !!form.roValues.power_meter_curr && energy.isError;
  const previous = data.previousRO;
  const f = (k: string) => ({
    inputMode: 'decimal' as const,
    ...(previous && k in previous && previous[k as keyof typeof previous] != null
      ? { placeholder: 'Prev ' + previous[k as keyof typeof previous] } : {}),
    value: form.roValues[k] ?? '',
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value;
      form.setRoValues((prev) => ({ ...prev, [k]: value }));
    },
  });

  // ── Save action hook ──────────────────────────────────────────────────────
  const {
    submit,
    isSaving: hookIsSaving,
  } = usePretreatmentActions({
    onSaved: () => {
      draftStarted.current = false;
      hapticTick();
      if (form.trainOnline) recovery.clear();
      if (!mounted.current) return;
      if (onFinish && (finishAfterSave.current || !progress.next || !form.trainOnline || wasOffline)) {
        onFinish();
      } else if (progress.next && form.trainOnline && !wasOffline) {
        setTrainId(progress.next.id);
        if (!onFinish) window.scrollTo({ top: 0, behavior: 'instant' });
      }
    },
    qualityDue: hourlyQuality || !quality.data,
    hourlyQuality,
    plantId,
    trainId,
    train,
    dt,
    isSynchronized,
    showFeedMeter,
    showPermeateMeter,
    showRejectMeter,
    sharedPowerGroup,
    qc,
    activeOperator,
    addAlerts,
    supabase,
    form,
    data,
    calc,
  });

  const saveDisabled = hookIsSaving || (form.trainOnline && (recovery.available || schedulePending || missingBaseline))
    || (!isExemption && calc.anomalyRemarksMissing);

  return (
    <div ref={roundStart} className="round-sheet space-y-4" onChangeCapture={() => { draftStarted.current = true; }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
        const input = event.target;
        if (!(input instanceof HTMLInputElement) || input.type !== 'number') return;
        event.preventDefault();
        const fields = Array.from(event.currentTarget.querySelectorAll<HTMLInputElement>(
          'input[type=number]:enabled:not([readonly])'
        )).filter(el => el.getClientRects().length);
        const index = fields.indexOf(input);
        if (index >= 0) fields[index + 1]?.focus();
      }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{shift.label} · {shift.timeRange}</p>
        {!onFinish && <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5 h-8 text-xs"
            onClick={() => setShowImport(true)}
          >
            <Upload className="h-3.5 w-3.5" /> Import CSV
          </Button>
          <ExportButton table="ro_pretreatment_readings" filters={{ plant_id: plantId, train_id: trainId }} />
        </div>}
        {showImport && (
          <ImportROReadingsDialog
            plantId={plantId}
            userId={activeOperator?.id ?? null}
            meterConfig={{
              permeateIsProduction: meterCfg.permeate_is_production ?? false,
            }}
            onClose={() => setShowImport(false)}
            onImported={() => {
              setShowImport(false);
              invalidateAllRoQueries(qc);
            }}
          />
        )}
      </div>

      <Card className="p-4 space-y-4 border-border/80 shadow-xs">
        {/* Plant + Train Row */}
        <PlantTrainSelector
          plantId={plantId}
          trainId={trainId}
          plants={onFinish ? (plants ?? []).filter(p => p.id === plantId) : plants ?? []}
          trains={data.trains ?? []}
          dt={dt}
          isManager={isManager}
          onPlantChange={changePlant}
          onTrainChange={setTrainId}
          onDtChange={setDt}
        />

        <HourlyProgress progress={progress} current={trainId} onSelect={setTrainId} disabled={hookIsSaving} />
        {/* Online / Offline Status Segmented Bar */}
        {train && data.isStatusLoading && (
          <div className="pt-2 border-t border-border/50">
            <div className="h-[60px] rounded-lg border border-border/60 bg-muted/20 animate-pulse" />
          </div>
        )}
        {train && !data.isStatusLoading && (
          <OnlineStatusToggle
            trainOnline={form.trainOnline}
            onSetOnline={() => {
              form.setTrainOnline(true);
              // Exemption already chosen while still offline: "Online" here
              // means "file the attestation and restore Running" — the train
              // never went down, so the downtime-resolve card stays hidden
              // (see its !isExemption guard below).
              if (wasOffline && !form.offlineStart && data.lastReadingTime) {
                form.setOfflineStart(format(new Date(data.lastReadingTime), "yyyy-MM-dd'T'HH:mm"));
              }
            }}
            onSetOffline={() => {
              form.setTrainOnline(false);
              if (data.lastReadingTime && !form.offlineStart) {
                form.setOfflineStart(format(new Date(data.lastReadingTime), "yyyy-MM-dd'T'HH:mm"));
              }
            }}
          />
        )}

        {/* Downtime Resolution Card: when train was offline but operator toggled to online.
            Hidden under the exemption — "Online" there means "file the
            attestation", not "the train came back", so no back-online
            confirmation is demanded. */}
        {train && wasOffline && form.trainOnline && !isExemption && (
          <DowntimeResolutionCard
            train={train}
            offlineReason={form.offlineReason}
            offlineReasonOther={form.offlineReasonOther}
            offlineStart={form.offlineStart}
            offlineEnd={form.offlineEnd}
            isDowntimeResolved={isDowntimeResolved}
            onOfflineReasonChange={form.setOfflineReason}
            onOfflineReasonOtherChange={form.setOfflineReasonOther}
            onOfflineStartChange={form.setOfflineStart}
            onOfflineEndChange={form.setOfflineEnd}
          />
        )}

        {/* Offline Details Panel — shown when train is marked offline */}
        {train && !form.trainOnline && (
          <OfflineDetailsPanel
            offlineReason={form.offlineReason}
            offlineReasonOther={form.offlineReasonOther}
            exemptionSubreason={form.exemptionSubreason}
            exemptionDetail={form.exemptionDetail}
            offlineStart={form.offlineStart}
            offlineEnd={form.offlineEnd}
            latestStatusLog={latestStatusLog}
            onOfflineReasonChange={form.setOfflineReason}
            onOfflineReasonOtherChange={form.setOfflineReasonOther}
            onExemptionSubreasonChange={form.setExemptionSubreason}
            onExemptionDetailChange={form.setExemptionDetail}
            onOfflineStartChange={form.setOfflineStart}
            onOfflineEndChange={form.setOfflineEnd}
            onReportRunningInstead={reportRunningInstead}
          />
        )}

      </Card>

      {train && (
        <>
          {/* Offline gate: lock all parameter inputs when train is offline with no end time */}
          {isOfflineBlocked && (
            <OfflineLockedCard
              trainOnline={form.trainOnline}
              offlineReasonFinal={offlineReasonFinal}
              offlineStart={form.offlineStart}
              latestStatusLog={latestStatusLog}
              onReportRunningInstead={reportRunningInstead}
            />
          )}

          {!data.isStatusLoading && !isOfflineBlocked && (
            <>
              {recovery.available && (
                <div className="flex flex-wrap items-center gap-3 rounded-md border bg-card p-3 text-sm" role="status">
                  <span className="mr-auto">Unsaved readings for this train and hour</span>
                  <Button size="sm" variant="outline" onClick={recovery.clear}>Discard</Button>
                  <Button size="sm" onClick={recovery.restore}>Restore readings</Button>
                </div>
              )}
              {!recovery.available && <>
              {previous && (
                <p className="text-xs text-muted-foreground">
                  Latest RO entry · {plantTimestamp(new Date(previous.reading_datetime))} PHT
                  {isSameHour(new Date(previous.reading_datetime), new Date(dt)) && ' · Check the log before adding another reading.'}
                </p>
              )}
              <nav aria-label="Reading sections" className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium text-primary">
                <a href="#ro-hourly">RO readings</a>
                <a href="#pretreatment-checks">Pretreatment</a>
                {hourlyQuality && <a href="#shift-check">Water quality</a>}
                {showPowerMeter && hourlyPower && <a href="#daily-power">Power</a>}
              </nav>
              {(quality.isError || energy.isError) && <p role="alert" className="text-sm text-destructive">
                Schedule unavailable. Check shift readings and the power baseline before saving.
                <button type="button" className="ml-2 underline" onClick={() => {
                  void quality.refetch();
                  if (showPowerMeter) void energy.refetch();
                }}>Retry</button>
              </p>}
                <RoVesselContainer
                  train={train}
                  meterCfg={meterCfg}
                  siblingTrains={siblingTrains ?? []}
                  form={form}
                  data={{ ...data, prevPowerMeter: period?.previous ?? null }}
                  qualityTime={!hourlyQuality && quality.data ? plantTimestamp(new Date(quality.data.reading_datetime)).slice(11) + ' PHT' : undefined}
                  powerRecorded={!hourlyPower && !!period?.recorded}
                  powerMinutes={period ? Math.round(period.minutes) : null}
                  showQuality={!onFinish || hourlyQuality || expandOptional === 'quality' ||
                    Object.entries(form.roValues).some(([key, value]) => (isShiftField(key) || key === 'chlorine_residual_mg_l') && !!value)}
                  forceOpenQuality={expandOptional === 'quality'}
                  forceOpenPower={expandOptional === 'power'}
                  pretreatment={<section id="pretreatment-checks" className="space-y-3">
                    <h3 className="font-semibold">Pretreatment</h3>
                    <PretreatmentStagesContainer
                      train={train}
                      isSynchronized={isSynchronized}
                      form={form}
                      data={data}
                      boosterConfig={boosterConfig}
                      cartridgeHousingLabel={cartridgeHousingLabel}
                      changedElementLabel={changedElementLabel}
                      onOpenBackwash={onOpenActivity ? () => onOpenActivity('backwash') : undefined}
                      onOpenFilterChange={onOpenActivity ? () => onOpenActivity('filter_change') : undefined}
                    />
                  </section>}
                  calc={calc}
                  showFeedMeter={showFeedMeter}
                  showPermeateMeter={showPermeateMeter}
                  showRejectMeter={showRejectMeter}
                  showPowerMeter={showPowerMeter && (!onFinish || hourlyPower || expandOptional === 'power' || !!form.roValues.power_meter_curr)}
                  feedIsEM={emFlags.feedIsEM}
                  permIsEM={emFlags.permIsEM}
                  rejIsEM={emFlags.rejIsEM}
                  isSharedPowerMeter={isSharedPowerMeter}
                  sharedPowerGroup={sharedPowerGroup}
                  productionLabel={productionLabel}
                  onFieldChange={f}
                />
              </>}
            </>
          )}

          {train && !data.isStatusLoading && !isOfflineBlocked && !recovery.available && (
            <HourlyComplianceStrip
              recovery={calc.recovery}
              prevRecovery={
                previous?.permeate_meter_delta != null &&
                previous?.feed_meter_delta != null &&
                previous.feed_meter_delta > 0
                  ? (previous.permeate_meter_delta / previous.feed_meter_delta) * 100
                  : null
              }
              permeateTds={form.roValues.permeate_tds ? Number(form.roValues.permeate_tds) : null}
              prevPermeateTds={previous?.permeate_tds ?? null}
              dp={calc.dp}
              thresholds={thresholds}
            />
          )}

          {train && !data.isStatusLoading && (!form.trainOnline || isDowntimeResolved) && (
            <div className={onFinish ? 'sticky bottom-0 z-10 flex flex-wrap gap-2 bg-background py-2' : 'sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] md:bottom-3 z-10'}>
              {onFinish && progress.next && form.trainOnline && !wasOffline && (
                <Button variant="outline" className="min-h-12 grow" disabled={saveDisabled}
                  onClick={() => { finishAfterSave.current = true; void submit(); }}>Save &amp; close</Button>
              )}
              <Button onClick={() => { finishAfterSave.current = false; void submit(); }} disabled={saveDisabled}
                className="min-h-12 h-auto w-full flex-auto basis-48 py-3 whitespace-normal text-base font-semibold gap-2">
              {hookIsSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              {hookIsSaving
                ? 'Saving…'
                : !form.trainOnline && isExemption
                ? 'Save & Mark Running (Was Not Offline)'
                : !form.trainOnline
                ? 'Save Offline Record'
                : wasOffline
                ? 'Save Reading & Mark Train Online'
                : progress.next ? 'Save & continue to ' + progress.next.name : onFinish ? 'Save & close' : 'Save hourly reading'}
              </Button>
            </div>
          )}
        </>
      )}

      {!train && plantId && (
        <Card className="p-4 text-center text-xs text-muted-foreground">Select a train to begin the hourly round.</Card>
      )}
    </div>
  );
}
