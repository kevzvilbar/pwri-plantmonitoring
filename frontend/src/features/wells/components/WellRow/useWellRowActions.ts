import { useReadingSaved } from '@/components/OdometerRollerInput/MeterRound';
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useDraft } from '@/hooks/useDraft';
import { supabase } from '@/integrations/supabase/client';
import { Checkbox } from '@/components/ui/checkbox';
import { CorrectionReasonField } from '@/components/CorrectionReasonField';
import { ReplaceMeterDialog } from '@/features/plants/components/locators/LocatorDialogs';
import { fmtNum, getCurrentPosition } from '@/lib/calculations';
import { fmtSaveToast, lastReadingFreshness } from '@/lib/format';
import { evaluateReadingGuard, SPIKE_MULTIPLIER } from '@/lib/readingGuards';
import { computeRate, classifyDeviation } from '@/lib/flowRateGuards';
import { submitAnomalyRemark, isAnomalyRemarkValid } from '@/lib/anomalyRemarks';
import { isReasonComplete, resolveReason } from '@/lib/correctionReasons';
import { logReadingEdit, diffFields } from '@/shared/readingAudit';
import { reasonCategoryLabel } from '@/lib/reasonCodes';
import { friendlyError } from '@/lib/supabaseErrors';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { ensureFreshOperatorIdentity } from '@/features/identity/identityGuardStore';
import { WELL_MAX_READINGS_PER_DAY, formatCooldown } from '@/features/operations/shared';
import { CalendarClock, MessageCircleOff, Pencil, X, History, AlertCircle, ArrowUpRight, Loader2, Zap } from 'lucide-react';
import { OdometerRollerInput, type OdometerAlertState } from '@/components/OdometerRollerInput';
import type { CorrectionTarget } from '@/components/CorrectionRequestDialog';

export interface UseWellRowActionsOptions {
  well: any;
  plantId: string;
  previousMeter: number | null;
  previousPower: number | null;
  previousDt: string | null;
  freshDt?: string | null;
  avgVol: number | null;
  todayReadings: any[];
  userId: string | undefined;
  isBlending: boolean;
  onSaved: () => void;
  isManagerOrAdmin: boolean;
  canAutoApprove: boolean;
  isInSharedPowerGroup: boolean;
  sharedPower?: { groupName: string; primaryWellId: string; previousPower: number | null };
  gapReason?: any | null;
  onGapReasonSaved?: () => void;
  activeOperator?: any;
}

export function useWellRowActions({
  well, plantId, previousMeter, previousPower, previousDt, freshDt, avgVol,
  todayReadings, userId, isBlending, onSaved, isManagerOrAdmin, canAutoApprove,
  isInSharedPowerGroup, sharedPower, gapReason, onGapReasonSaved, activeOperator,
}: UseWellRowActionsOptions) {
  const afterReading = useReadingSaved();
  const { draft: draftWell, setDraft: setDraftWell, clearDraft: clearDraftWell } = useDraft(
    ['well', userId, plantId, well.id, format(new Date(), 'yyyy-MM-dd')].join(':'),
    { value: '' }, { debounceMs: 0 });
  const [reading, setReading] = useState(draftWell.value);
  const lastPrefilledMeter = useRef<string | null>(null);
  const [powerReading, setPowerReading] = useState('');
  const [tdsReading, setTdsReading] = useState('');
  const [ntuReading, setNtuReading] = useState('');
  const [pressureReading, setPressureReading] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBefore, setEditBefore] = useState<Record<string, unknown> | null>(null);
  const [editReason, setEditReason] = useState('');
  const [editCustomReason, setEditCustomReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [savingTds, setSavingTds] = useState(false);
  const [savingNtu, setSavingNtu] = useState(false);
  const [savingPressure, setSavingPressure] = useState(false);
  const [savingPower, setSavingPower] = useState(false);
  const [anomalyRemark, setAnomalyRemark] = useState('');
  const [showAnomalyBanner, setShowAnomalyBanner] = useState(false);
  const [sharedPowerReading, setSharedPowerReading] = useState('');
  const [savingSharedPower, setSavingSharedPower] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [customDt, setCustomDt] = useState(format(new Date(), "yyyy-MM-dd'T'HH:mm"));
  const dtInputRef = useRef<HTMLInputElement>(null);
  const [gapDialogOpen, setGapDialogOpen] = useState(false);
  const [gapSaving, setGapSaving] = useState(false);
  const defaultRolloverMax = well.meter_rollover_max != null ? String(well.meter_rollover_max) : '99999';
  const [isRollover, setIsRollover] = useState(false);
  const [rolloverMax, setRolloverMax] = useState(defaultRolloverMax);
  const [showReplaceMeter, setShowReplaceMeter] = useState(false);
  const [meterReplacePending, setMeterReplacePending] = useState<{ newInitialReading: number | null; replacementId: string | null } | null>(null);
  const [wellLastSavePending, setWellLastSavePending] = useState(false);

  const saveWellMutation = useMutation({
    mutationKey: ['save-well-reading', well.id],
    mutationFn: async ({ payload, isEdit, editId }: { payload: any; isEdit: boolean; editId: string | null }) => {
      const { data, error } = isEdit
        ? await (supabase.from('well_readings').update(payload).eq('id', editId!).select('id,norm_status,current_reading,previous_reading,daily_volume').single() as any)
        : await (supabase.from('well_readings').insert(payload).select('id,norm_status,current_reading,previous_reading,daily_volume').single() as any);
      if (error) throw error;
      return data;
    },
  });

  const savePowerMutation = useMutation({
    mutationKey: ['save-well-power', well.id],
    mutationFn: async ({ val, lastTodayId, customDtIso, wellId, plantId: overridePlantId, previousMeter: overridePrevMeter, userId: overrideUserId }: {
      val: number;
      lastTodayId: string | null;
      customDtIso: string;
      wellId?: string;
      plantId?: string;
      previousMeter?: number | null;
      userId?: string | null;
    }) => {
      if (lastTodayId) {
        const { error } = await supabase.from('well_readings')
          .update({ power_meter_reading: val }).eq('id', lastTodayId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('well_readings').insert({
          well_id: wellId ?? well.id,
          plant_id: overridePlantId ?? plantId,
          current_reading: (overridePrevMeter !== undefined ? overridePrevMeter : previousMeter) ?? 0,
          previous_reading: overridePrevMeter !== undefined ? overridePrevMeter : previousMeter,
          power_meter_reading: val,
          recorded_by: overrideUserId !== undefined ? overrideUserId : userId,
          reading_datetime: customDtIso,
        } as any);
        if (error) throw error;
      }
    },
  });

  const saveTdsMutation = useMutation({
    mutationKey: ['save-well-tds', well.id],
    mutationFn: async ({ val, lastTodayId, customDtIso, wellId, plantId: overridePlantId, previousMeter: overridePrevMeter, userId: overrideUserId }: {
      val: number;
      lastTodayId: string | null;
      customDtIso: string;
      wellId?: string;
      plantId?: string;
      previousMeter?: number | null;
      userId?: string | null;
    }) => {
      if (lastTodayId) {
        const { error } = await (supabase.from('well_readings') as any).update({ tds_ppm: val }).eq('id', lastTodayId);
        if (error) throw error;
      } else {
        const { error } = await (supabase.from('well_readings') as any).insert({
          well_id: wellId ?? well.id,
          plant_id: overridePlantId ?? plantId,
          current_reading: (overridePrevMeter !== undefined ? overridePrevMeter : previousMeter) ?? 0,
          previous_reading: overridePrevMeter !== undefined ? overridePrevMeter : previousMeter,
          tds_ppm: val,
          recorded_by: overrideUserId !== undefined ? overrideUserId : userId,
          reading_datetime: customDtIso,
        });
        if (error) throw error;
      }
    },
  });

  const saveNtuMutation = useMutation({
    mutationKey: ['save-well-ntu', well.id],
    mutationFn: async ({ val, lastTodayId, customDtIso, wellId, plantId: overridePlantId, previousMeter: overridePrevMeter, userId: overrideUserId }: {
      val: number;
      lastTodayId: string | null;
      customDtIso: string;
      wellId?: string;
      plantId?: string;
      previousMeter?: number | null;
      userId?: string | null;
    }) => {
      if (lastTodayId) {
        const { error } = await (supabase.from('well_readings') as any).update({ turbidity_ntu: val }).eq('id', lastTodayId);
        if (error) throw error;
      } else {
        const { error } = await (supabase.from('well_readings') as any).insert({
          well_id: wellId ?? well.id,
          plant_id: overridePlantId ?? plantId,
          current_reading: (overridePrevMeter !== undefined ? overridePrevMeter : previousMeter) ?? 0,
          previous_reading: overridePrevMeter !== undefined ? overridePrevMeter : previousMeter,
          turbidity_ntu: val,
          recorded_by: overrideUserId !== undefined ? overrideUserId : userId,
          reading_datetime: customDtIso,
        });
        if (error) throw error;
      }
    },
  });

  const savePressureMutation = useMutation({
    mutationKey: ['save-well-pressure', well.id],
    mutationFn: async ({ val, lastTodayId, customDtIso, wellId, plantId: overridePlantId, previousMeter: overridePrevMeter, userId: overrideUserId }: {
      val: number;
      lastTodayId: string | null;
      customDtIso: string;
      wellId?: string;
      plantId?: string;
      previousMeter?: number | null;
      userId?: string | null;
    }) => {
      if (lastTodayId) {
        const { error } = await (supabase.from('well_readings') as any).update({ pressure_psi: val }).eq('id', lastTodayId);
        if (error) throw error;
      } else {
        const { error } = await (supabase.from('well_readings') as any).insert({
          well_id: wellId ?? well.id,
          plant_id: overridePlantId ?? plantId,
          current_reading: (overridePrevMeter !== undefined ? overridePrevMeter : previousMeter) ?? 0,
          previous_reading: overridePrevMeter !== undefined ? overridePrevMeter : previousMeter,
          pressure_psi: val,
          recorded_by: overrideUserId !== undefined ? overrideUserId : userId,
          reading_datetime: customDtIso,
        });
        if (error) throw error;
      }
    },
  });

  const saveSharedPowerMutation = useMutation({
    mutationKey: ['save-well-shared-power', well.id],
    mutationFn: async ({ val, primaryWellId, prevPower, customDtIso, plantId: overridePlantId, userId: overrideUserId }: {
      val: number;
      primaryWellId: string;
      prevPower: number | null;
      customDtIso: string;
      plantId?: string;
      userId?: string | null;
    }) => {
      const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
      const { data: todayRecs, error: fetchErr } = await supabase
        .from('well_readings').select('id')
        .eq('well_id', primaryWellId)
        .gte('reading_datetime', startOfDay.toISOString())
        .order('reading_datetime', { ascending: false }).limit(1);
      if (fetchErr) throw fetchErr;
      if (todayRecs?.length) {
        const { error } = await supabase.from('well_readings')
          .update({ power_meter_reading: val }).eq('id', (todayRecs[0] as any).id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('well_readings').insert({
          well_id: primaryWellId,
          plant_id: overridePlantId ?? plantId,
          current_reading: prevPower ?? 0,
          power_meter_reading: val,
          recorded_by: overrideUserId !== undefined ? overrideUserId : userId,
          reading_datetime: customDtIso,
        } as any);
        if (error) throw error;
      }
    },
  });

  const saveGapReasonMutation = useMutation({
    mutationKey: ['save-well-gap-reason', well.id],
    mutationFn: async (payload: { entity_type: string; entity_id: string; plant_id: string; gap_date: string; reason_category: string; reason_detail: string | null; meter_key: string; logged_by: string | null }) => {
      const { error } = await supabase.from('reading_gap_reasons' as any).upsert(
        [payload] as any,
        { onConflict: 'entity_type,entity_id,gap_date,meter_key' },
      );
      if (error) throw error;
    },
  });

  useEffect(() => {
    if (editingId || previousMeter == null) return;
    const expected = previousMeter.toFixed(2);
    if (reading === '' || reading === lastPrefilledMeter.current) {
      setReading(expected);
      lastPrefilledMeter.current = expected;
    }
  }, [previousMeter, reading, editingId]);

  const cur = useMemo(() => +reading || 0, [reading]);
  const meterChanged = useMemo(() => reading !== '' && (previousMeter == null || cur !== previousMeter), [reading, previousMeter, cur]);
  const dailyVol = useMemo(() => meterChanged && previousMeter != null ? cur - previousMeter : null, [meterChanged, previousMeter, cur]);
  const belowPrev = useMemo(() => previousMeter != null && cur > 0 && cur < previousMeter, [previousMeter, cur]);
  const hoursElapsedWell = useMemo(() => previousDt && reading ? (new Date(customDt).getTime() - new Date(previousDt).getTime()) / 3_600_000 : null, [previousDt, reading, customDt]);
  const wellFlowRate = useMemo(() => computeRate(dailyVol, hoursElapsedWell, undefined, true), [dailyVol, hoursElapsedWell]);
  const deviationWell = useMemo(() => classifyDeviation(wellFlowRate, avgVol, SPIKE_MULTIPLIER), [wellFlowRate, avgVol]);
  const highVol = useMemo(() => deviationWell.tier !== 'ok', [deviationWell]);
  const anomalyRemarkRequired = useMemo(() => deviationWell.tier !== 'ok' && !isAnomalyRemarkValid(anomalyRemark), [deviationWell, anomalyRemark]);
  const todayCount = todayReadings.length;
  const lastToday = todayReadings[0] ?? null;
  const atLimit = useMemo(() => !editingId && todayCount >= WELL_MAX_READINGS_PER_DAY, [editingId, todayCount]);
  const showDedicatedPower = well.has_power_meter && !isInSharedPowerGroup;

  // Same self-edit / request-a-fix / locked split as LocatorRow: within 2 hours
  // an operator can edit directly; past that (and under 7 days) editing is
  // replaced with a correction request a supervisor has to approve; once a
  // flagged reading has been resolved (locked_at set) neither is available.
  const isLocked = !!lastToday?.locked_at;
  const lastTodayAge = lastToday ? (Date.now() - new Date(lastToday.reading_datetime).getTime()) / 60_000 : Infinity;
  const canSelfEdit = lastTodayAge <= 120 && !isLocked;
  const canRequest = lastTodayAge > 120 && lastTodayAge < 7 * 24 * 60 && !isLocked;
  const [correctionTarget, setCorrectionTarget] = useState<CorrectionTarget | null>(null);

  const handleCorrectionRequest = useCallback(() => {
    if (!lastToday) return;
    setCorrectionTarget({
      id: lastToday.id,
      sourceTable: 'well_readings',
      plantId,
      entityName: well.name,
      currentReading: lastToday.current_reading,
      previousReading: lastToday.previous_reading ?? null,
      dailyVolume: lastToday.daily_volume ?? null,
      readingDatetime: lastToday.reading_datetime,
    });
  }, [lastToday, plantId, well.name]);

  const odometerAlert = useMemo<OdometerAlertState>(() => {
    if (!meterChanged) return 'neutral';
    if (belowPrev) return 'warn';
    if (highVol) return 'warn';
    if (+reading < 0) return 'error';
    return 'ok';
  }, [meterChanged, belowPrev, highVol, reading]);

  const save = useCallback(async () => {
    if (saving) return;
    if (!reading) { toast.error(`${well.name}: enter a meter reading`); return; }
    if (atLimit) { toast.error(`${well.name}: max ${WELL_MAX_READINGS_PER_DAY} readings/day reached`); return; }

    if (editingId && !isReasonComplete(editReason, editCustomReason)) {
      toast.error(`${well.name}: select a reason for this edit`);
      return;
    }

    if (!editingId && previousMeter != null && cur === previousMeter && !meterReplacePending) {
      if (hoursElapsedWell != null && hoursElapsedWell < 12) {
        toast.error(`${well.name}: this odometer reading (${fmtNum(cur, 2)}) was already recorded within the last 12 hours.`);
        return;
      }
    }

    if (anomalyRemarkRequired) {
      setShowAnomalyBanner(true);
      toast.error(`${well.name}: this reading is outside the normal range (±75%) — add a remark before saving.`);
      return;
    }

    const identityConfirmed = await ensureFreshOperatorIdentity({
      activeOperator,
      userId: activeOperator?.id ?? userId ?? null,
    });
    if (!identityConfirmed) return;

    let guardReason: 'backward' | 'spike' | 'unverified' | null = null;
    let guardUnverified = false;

    if (!editingId && userId) {
      setSaving(true);
      const guard = await evaluateReadingGuard(
        'well', well.id, plantId, userId, cur, new Date(customDt),
        !!meterReplacePending, false, avgVol, isRollover,
      );
      setSaving(false);

      if (guard.status === 'blocked' && guard.reason === 'cooldown') {
        toast.error(
          `${well.name}: cooldown — next reading available in ${formatCooldown(guard.minutesLeft)}.`,
          { duration: 6000 },
        );
        return;
      }
      if (guard.status === 'blocked' && guard.reason === 'duplicate') {
        toast.error(`${well.name}: ${guard.detail}`, { duration: 8000 });
        return;
      }
      if (guard.status === 'pending_review') {
        guardReason = guard.reason;
        toast.info(`${well.name}: ${guard.detail}`, { duration: 8000 });
      }
      if (guard.status === 'unverified') {
        guardReason = 'unverified';
        guardUnverified = true;
        toast.info(
          `${well.name}: Offline entry saved to outbox — integrity checks will complete when synced and flagged for supervisor review.`,
          { duration: 6000 },
        );
      }
    }

    setSaving(true);
    let gps_lat: number | null = null, gps_lng: number | null = null;
    try {
      const pos = await getCurrentPosition();
      gps_lat = pos.coords.latitude; gps_lng = pos.coords.longitude;
    } catch (err) { console.warn('[Operations] geolocation unavailable:', err); }

    const rolloverMaxNum = isRollover ? Number(rolloverMax) : null;
    const rolloverDailyVol = isRollover && Number.isFinite(rolloverMaxNum) && previousMeter != null
      ? Math.max(0, (rolloverMaxNum as number) - previousMeter + cur)
      : null;

    const payload: any = {
      well_id: well.id, plant_id: plantId,
      current_reading: cur,
      daily_volume: isRollover ? rolloverDailyVol : (dailyVol != null ? dailyVol : null),
      is_meter_rollover: isRollover,
      meter_rollover_max: isRollover ? rolloverMaxNum : null,
      is_meter_replacement: !!meterReplacePending,
      power_meter_reading: showDedicatedPower && powerReading ? +powerReading : null,
      gps_lat, gps_lng, off_location_flag: false, recorded_by: userId,
      reading_datetime: new Date(customDt).toISOString(),
    };
    if (guardReason === 'backward' || guardReason === 'spike' || guardUnverified) {
      payload.norm_status = 'pending_review';
    }
    if (tdsReading) payload.tds_ppm = +tdsReading;
    if (ntuReading) payload.turbidity_ntu = +ntuReading;
    if (pressureReading) payload.pressure_psi = +pressureReading;

    if (!editingId) {
      try {
        const dt = new Date(customDt);
        const dayStart = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), 0, 0, 0, 0).toISOString();
        const dayEnd = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), 23, 59, 59, 999).toISOString();
        await supabase
          .from('well_readings')
          .delete()
          .eq('well_id', well.id)
          .eq('is_estimated', true)
          .gte('reading_datetime', dayStart)
          .lte('reading_datetime', dayEnd);
      } catch (err) {
        console.warn('[Operations] Failed to purge orphan estimate on same day:', err);
      }
    }

    let savedRow: any = null;
    try {
      savedRow = await saveWellMutation.mutateAsync({
        payload,
        isEdit: !!editingId,
        editId: editingId,
      });
    } catch (error: any) {
      setSaving(false);
      if (error?.code === '23505') {
        toast.error(
          `${well.name}: a reading was already submitted for this time. Check the log before resubmitting.`,
          { duration: 8000 },
        );
      } else {
        toast.error(friendlyError(error));
      }
      return;
    }

    setSaving(false);

    if (editingId && editBefore) {
      const after: Record<string, unknown> = {
        current_reading: payload.current_reading,
        reading_datetime: payload.reading_datetime,
        daily_volume: payload.daily_volume ?? null,
        power_meter_reading: payload.power_meter_reading ?? null,
        is_meter_rollover: !!payload.is_meter_rollover,
        meter_rollover_max: payload.meter_rollover_max ?? null,
        is_meter_replacement: !!payload.is_meter_replacement,
      };
      if (payload.tds_ppm !== undefined) after.tds_ppm = payload.tds_ppm;
      if (payload.turbidity_ntu !== undefined) after.turbidity_ntu = payload.turbidity_ntu;
      if (payload.pressure_psi !== undefined) after.pressure_psi = payload.pressure_psi;
      await logReadingEdit({
        table_name: 'well_readings',
        record_id: editingId,
        plant_id: plantId,
        action: 'update',
        actor_user_id: userId ?? null,
        actor_label: `${activeOperator?.first_name ?? ''} ${activeOperator?.last_name ?? ''}`.trim()
          || activeOperator?.username || null,
        changes: diffFields(editBefore, after),
        reason: resolveReason(editReason, editCustomReason),
      });
    }

    if (meterReplacePending?.replacementId && savedRow?.id) {
      await (supabase.from('well_meter_replacements' as any) as any)
        .update({ reading_id: savedRow.id })
        .eq('id', meterReplacePending.replacementId);
    }

    if (deviationWell.tier !== 'ok' && savedRow?.id) {
      void submitAnomalyRemark({
        table_name: 'well_readings',
        record_id: savedRow.id,
        plant_id: plantId,
        tier: deviationWell.tier,
        direction: deviationWell.direction!,
        deviation_pct: deviationWell.deviationPct!,
        flow_rate: deviationWell.rate,
        avg_flow_rate: deviationWell.avgRate,
        rate_unit: 'm3/hr',
        remark_text: anomalyRemark,
      });
    }
    setAnomalyRemark('');

    let isPending = savedRow?.norm_status === 'pending_review';

    let autoApproved = false;
    if (isPending && canAutoApprove && savedRow?.id) {
      const { error: autoErr } = await supabase.rpc('fn_cascade_reading_correction', {
        p_table:       'well_readings',
        p_row_id:      savedRow.id,
        p_new_current: savedRow.current_reading,
        p_admin_id:    userId ?? '',
        p_reason:      `Auto-approved on entry — ${guardReason ?? 'flagged'} check bypassed for Manager/Admin, logged for tracing`,
      });
      if (!autoErr) { isPending = false; autoApproved = true; }
    }
    setWellLastSavePending(isPending);

    if (isPending) {
      toast.info(`${well.name}: reading saved and sent to supervisor for review.`, { duration: 6000 });
    } else if (autoApproved) {
      toast.success(`${well.name}: saved — auto-approved (Manager/Admin), logged for tracing.`, { duration: 6000 });
    } else {
      const curr = savedRow?.current_reading;
      const prev = savedRow?.previous_reading;
      const vol  = savedRow?.daily_volume;
      toast.success(fmtSaveToast(well.name, editingId ? 'updated' : 'saved', curr, prev, vol), { duration: 5000 });
    }
    setReading(''); if (!editingId) clearDraftWell(); setPowerReading(''); setTdsReading(''); setNtuReading(''); setPressureReading('');
    setIsRollover(false); setRolloverMax(defaultRolloverMax);
    setMeterReplacePending(null); setShowReplaceMeter(false);
    if (editingId) {
      setEditBefore(null); setEditReason(''); setEditCustomReason('');
      setCustomDt(format(new Date(), "yyyy-MM-dd'T'HH:mm"));
    }
    setEditingId(null); onSaved();
    if (!editingId) afterReading?.(well.id, customDt);
  }, [saving, reading, atLimit, editingId, editReason, editCustomReason, previousMeter, cur, hoursElapsedWell, meterReplacePending, anomalyRemarkRequired, anomalyRemark, userId, plantId, well, customDt, isRollover, rolloverMax, dailyVol, powerReading, tdsReading, ntuReading, pressureReading, showDedicatedPower, canAutoApprove, activeOperator, onSaved, defaultRolloverMax, avgVol, clearDraftWell, deviationWell.avgRate, deviationWell.deviationPct, deviationWell.direction, deviationWell.rate, deviationWell.tier, editBefore, saveWellMutation, afterReading]);

  const savePower = useCallback(async () => {
    if (!powerReading) { toast.error(`${well.name}: enter a power reading`); return; }
    setSavingPower(true);
    const val = +powerReading;
    try {
      await savePowerMutation.mutateAsync({
        val,
        lastTodayId: lastToday?.id ?? null,
        customDtIso: new Date(customDt).toISOString(),
        wellId: well.id,
        plantId,
        previousMeter,
        userId,
      });
      toast.success(`${well.name}: power saved`);
      setPowerReading(''); onSaved();
    } catch (error: any) {
      toast.error(friendlyError(error));
    } finally {
      setSavingPower(false);
    }
  }, [powerReading, well.name, well.id, plantId, previousMeter, userId, lastToday, customDt, onSaved, savePowerMutation]);

  const saveTds = useCallback(async () => {
    if (!tdsReading) { toast.error(`${well.name}: enter a TDS value`); return; }
    setSavingTds(true);
    const val = +tdsReading;
    try {
      await saveTdsMutation.mutateAsync({
        val,
        lastTodayId: lastToday?.id ?? null,
        customDtIso: new Date(customDt).toISOString(),
        wellId: well.id,
        plantId,
        previousMeter,
        userId,
      });
      toast.success(`${well.name}: TDS saved`);
      setTdsReading(''); onSaved();
    } catch (e) {
      toast.error(friendlyError(e));
      console.error('saveTds error:', e);
    } finally { setSavingTds(false); }
  }, [tdsReading, well.name, well.id, plantId, previousMeter, userId, lastToday, customDt, onSaved, saveTdsMutation]);

  const saveNtu = useCallback(async () => {
    if (!ntuReading) { toast.error(`${well.name}: enter a turbidity value`); return; }
    setSavingNtu(true);
    const val = +ntuReading;
    try {
      await saveNtuMutation.mutateAsync({
        val,
        lastTodayId: lastToday?.id ?? null,
        customDtIso: new Date(customDt).toISOString(),
        wellId: well.id,
        plantId,
        previousMeter,
        userId,
      });
      toast.success(`${well.name}: NTU saved`);
      setNtuReading(''); onSaved();
    } catch (e) {
      toast.error(friendlyError(e));
      console.error('saveNtu error:', e);
    } finally { setSavingNtu(false); }
  }, [ntuReading, well.name, well.id, plantId, previousMeter, userId, lastToday, customDt, onSaved, saveNtuMutation]);

  const savePressure = useCallback(async () => {
    if (!pressureReading) { toast.error(`${well.name}: enter a pressure value`); return; }
    setSavingPressure(true);
    const val = +pressureReading;
    try {
      await savePressureMutation.mutateAsync({
        val,
        lastTodayId: lastToday?.id ?? null,
        customDtIso: new Date(customDt).toISOString(),
        wellId: well.id,
        plantId,
        previousMeter,
        userId,
      });
      toast.success(`${well.name}: pressure saved`);
      setPressureReading(''); onSaved();
    } catch (e) {
      toast.error(`Pressure save failed: ${friendlyError(e)}`);
      console.error('savePressure error:', e);
    } finally { setSavingPressure(false); }
  }, [pressureReading, well.name, well.id, plantId, previousMeter, userId, lastToday, customDt, onSaved, savePressureMutation]);

  const saveSharedPower = useCallback(async () => {
    if (!sharedPower || !sharedPowerReading) { toast.error(`${sharedPower?.groupName ?? 'Group'}: enter a power meter reading`); return; }
    setSavingSharedPower(true);
    const val = +sharedPowerReading;
    try {
      await saveSharedPowerMutation.mutateAsync({
        val,
        primaryWellId: sharedPower.primaryWellId,
        prevPower: sharedPower.previousPower ?? null,
        customDtIso: new Date(customDt).toISOString(),
        plantId,
        userId,
      });
      toast.success(`${sharedPower.groupName}: power meter saved`);
      setSharedPowerReading(''); onSaved();
    } catch (error: any) {
      toast.error(friendlyError(error));
    } finally {
      setSavingSharedPower(false);
    }
  }, [sharedPower, sharedPowerReading, plantId, userId, customDt, onSaved, saveSharedPowerMutation]);

  const saveGapReason = useCallback(async (category: string, detail: string) => {
    setGapSaving(true);
    const todayDateStr = format(new Date(), 'yyyy-MM-dd');
    try {
      await saveGapReasonMutation.mutateAsync({
        entity_type: 'well', entity_id: well.id, plant_id: plantId,
        gap_date: todayDateStr, reason_category: category, reason_detail: detail || null,
        meter_key: '', logged_by: userId ?? null,
      });
      toast.success(`${well.name}: reason logged`);
      setGapDialogOpen(false);
      onGapReasonSaved?.();
    } catch (error: any) {
      toast.error(friendlyError(error));
    } finally {
      setGapSaving(false);
    }
  }, [well.id, well.name, plantId, userId, onGapReasonSaved, saveGapReasonMutation]);

  const onStartEdit = useCallback(() => {
    if (!lastToday) return;
    setEditingId(lastToday.id);
    setReading(String(lastToday.current_reading ?? ''));
    setPowerReading(lastToday.power_meter_reading != null ? String(lastToday.power_meter_reading) : '');
    setTdsReading(lastToday.tds_ppm != null ? String(lastToday.tds_ppm) : '');
    setNtuReading((lastToday as any).turbidity_ntu != null ? String((lastToday as any).turbidity_ntu) : '');
    setPressureReading(lastToday.pressure_psi != null ? String(lastToday.pressure_psi) : '');
    setCustomDt(format(new Date(lastToday.reading_datetime), "yyyy-MM-dd'T'HH:mm"));
    setEditBefore({
      current_reading: lastToday.current_reading ?? null,
      reading_datetime: lastToday.reading_datetime ?? null,
      daily_volume: lastToday.daily_volume ?? null,
      power_meter_reading: lastToday.power_meter_reading ?? null,
      tds_ppm: lastToday.tds_ppm ?? null,
      turbidity_ntu: (lastToday as any).turbidity_ntu ?? null,
      pressure_psi: lastToday.pressure_psi ?? null,
      is_meter_rollover: !!lastToday.is_meter_rollover,
      meter_rollover_max: lastToday.meter_rollover_max ?? null,
      is_meter_replacement: !!lastToday.is_meter_replacement,
    });
  }, [lastToday]);

  const onCancelEdit = useCallback(() => {
    setEditingId(null); setReading(''); setPowerReading(''); setTdsReading(''); setNtuReading(''); setPressureReading('');
    setEditBefore(null); setEditReason(''); setEditCustomReason('');
    setCustomDt(format(new Date(), "yyyy-MM-dd'T'HH:mm"));
  }, []);

  return {
    reading, setReading: (value: string) => {
      setReading(value);
      if (!editingId) setDraftWell({ value });
    }, powerReading, setPowerReading,
    tdsReading, setTdsReading, ntuReading, setNtuReading,
    pressureReading, setPressureReading,
    editingId, setEditingId, editBefore, setEditBefore,
    editReason, setEditReason, editCustomReason, setEditCustomReason,
    saving, setSaving, savingTds, savingNtu, savingPressure, savingPower,
    anomalyRemark, setAnomalyRemark, showAnomalyBanner, setShowAnomalyBanner,
    sharedPowerReading, setSharedPowerReading, savingSharedPower, setSavingSharedPower,
    showHistory, setShowHistory, customDt, setCustomDt, dtInputRef,
    gapDialogOpen, setGapDialogOpen, gapSaving, setGapSaving,
    defaultRolloverMax, isRollover, setIsRollover, rolloverMax, setRolloverMax,
    showReplaceMeter, setShowReplaceMeter,
    meterReplacePending, setMeterReplacePending,
    wellLastSavePending, setWellLastSavePending,
    cur, meterChanged, dailyVol, belowPrev, hoursElapsedWell,
    wellFlowRate, deviationWell, highVol, anomalyRemarkRequired,
    todayCount, lastToday, atLimit, showDedicatedPower, odometerAlert,
    save, savePower, saveTds, saveNtu, savePressure, saveSharedPower, saveGapReason,
    onStartEdit, onCancelEdit,
    isLocked, canSelfEdit, canRequest, correctionTarget, setCorrectionTarget, handleCorrectionRequest,
  };
}
