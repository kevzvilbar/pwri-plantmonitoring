import { missingPretreatment, isShiftField } from '../roundSchedule';
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { friendlyError } from '@/lib/supabaseErrors';
import { getHourBucket, isHourlyPretreatRecord, isOfflineRORecord } from '@/lib/hourlyReadingGuard';
import { submitAnomalyRemark, isAnomalyRemarkValid } from '@/lib/anomalyRemarks';
import { calc, ALERTS } from '@/lib/calculations';
import { preserveAutoFlagReason } from '@/lib/trainStatusTimeline';
import { STANDARD_OFFLINE_REASONS, getUnitReasonText } from '../types';
import { isWasActuallyRunningReason } from '@/lib/trainUptimeExemption';
import { reportTrainRunningExemption } from '@/hooks/useTrainUptimeExemption';
import { trainEmFlags } from '@/lib/trainEmMeter';
import { missingRequiredMeters, missingMeasuredStreams, countMeasuredStreams } from '@/lib/trainMeterPresence';
import { ensureFreshOperatorIdentity } from '@/features/identity/identityGuardStore';

export interface PretreatmentActionsOptions {
  plantId: string;
  trainId: string;
  train: any;
  dt: string;
  onSaved?: () => void;
  qualityDue?: boolean;
  /** When true (plant configured for hourly quality), all shift quality fields
   *  are required on every hourly save. When false (default shift mode), shift
   *  quality is optional during hourly rounds and only validated if partially
   *  filled. */
  hourlyQuality?: boolean;
  isSynchronized: boolean;
  showFeedMeter: boolean;
  showPermeateMeter: boolean;
  showRejectMeter: boolean;
  sharedPowerGroup: string | null;
  qc: any;
  activeOperator: any;
  addAlerts: (alerts: any[]) => void;
  supabase: any;
  form: any;
  data: any;
  calc: any;
}

export function usePretreatmentActions(rawOpts: PretreatmentActionsOptions) {
  const [isSaving, setIsSaving] = useState(false);
  const opts = {
    ...rawOpts,
    ...rawOpts.form,
    ...rawOpts.data,
    ...rawOpts.calc,
    numAfm: rawOpts.train?.num_afm ?? 0,
    numBoosterPumps: rawOpts.train?.num_booster_pumps ?? 0,
    numCartridgeFilters: rawOpts.train?.num_cartridge_filters ?? 0,
    numFilterHousings: rawOpts.train?.num_filter_housings ?? 0,
    pwrCurr: rawOpts.form.roValues.power_meter_curr,
  };

  const saveRoReadingMutation = useMutation({
    mutationKey: ['save-ro-reading', rawOpts.trainId],
    mutationFn: async (payload: any) => {
      const { data, error } = await (opts.supabase
        .from('ro_train_readings')
        .insert(payload)
        .select('id,permeate_meter_delta,feed_meter_delta')
        .single() as any);
      if (error) throw error;
      return data;
    },
  });

  const savePretreatReadingMutation = useMutation({
    mutationKey: ['save-pretreatment-reading', rawOpts.trainId],
    mutationFn: async (payload: any) => {
      const { error } = await opts.supabase.from('ro_pretreatment_readings').insert(payload as any);
      if (error) throw error;
    },
  });

  const submit = async () => {
    if (isSaving) return;
    if (!opts.plantId || !opts.trainId) { toast.error('Select plant and train'); return; }
    const identityConfirmed = await ensureFreshOperatorIdentity({
      activeOperator: opts.activeOperator,
      userId: opts.activeOperator?.id ?? null,
    });
    if (!identityConfirmed) return;
    const wasOffline = Boolean(opts.train && (opts.train.status === 'Offline' || opts.data?.isEffectivelyOffline));
    // ── "Was actually running" exemption ─────────────────────────────────────
    // The auto-offline flag measures data staleness, not pump state. When the
    // operator picks the exemption reason, this files a retroactive
    // attestation (ro_train_uptime_reports) instead of downtime: the open
    // Auto-flagged row is removed, the train flips back to Running, history
    // keeps the attestation text, and flowrate calc bridges the gap from the
    // last real meter values. Back Online At is NOT applicable — the train
    // never stopped — so it is ignored even if somehow set.
    //
    // NOTE: the exemption applies while the form is still on Offline
    // (!trainOnline) — the operator files it from the locked offline screen
    // in the SAME save that restores Running. The normal offline→online
    // downtime-resolution branch below deliberately does NOT run here.
    const isExemption = !opts.trainOnline && isWasActuallyRunningReason(opts.offlineReason);
    if (wasOffline && isExemption) {
      if (!opts.offlineStart) {
        toast.error('Please enter when the reading gap started ("Offline Since" holds the last reading time).');
        return;
      }
      if (!opts.exemptionSubreason) {
        toast.error('Please select why readings were not encoded.');
        return;
      }
      if (opts.exemptionSubreason === 'other' && !opts.exemptionDetail?.trim()) {
        toast.error('Please explain what happened.');
        return;
      }
      if (opts.anomalyRemarksMissing) {
        toast.error('One or more meters are outside the normal range — add a remark for each before saving.');
        return;
      }
      setIsSaving(true);
      try {
        // FIRST save = the exemption record ONLY. The form is still locked
        // (no telemetry yet) per product rule: "save it as offline first,
        // then touch the form". No placeholder reading row is inserted here;
        // readings come in the next save, once the form unlocks.
        const gapStart = opts.offlineStart || opts.data?.lastReadingTime || opts.dt;
        await reportTrainRunningExemption(opts.supabase, opts.qc, {
          trainId: opts.trainId,
          plantId: opts.plantId,
          coveredFrom: new Date(gapStart).toISOString(),
          // Bound the exemption to this save: the gap being attested ends at
          // the current reading timestamp, not "now".
          coveredUntil: new Date(opts.dt).toISOString(),
          isOpenSegment: true,
          category: opts.exemptionSubreason as any,
          detail: opts.exemptionDetail?.trim() || undefined,
        });
        // Attestation filed — reset the form to Online. The train now reads
        // Running, so the sync effect in PretreatmentAndROLog keeps it that
        // way, the locked card disappears, and telemetry unlocks for the
        // next (normal online reading) save.
        opts.setTrainOnline(true);
        opts.setOfflineStart('');
        opts.setOfflineEnd('');
        opts.setOfflineReason('');
        opts.setOfflineReasonOther('');
        if (typeof (opts as any).setExemptionSubreason === 'function') (opts as any).setExemptionSubreason('');
        if (typeof (opts as any).setExemptionDetail === 'function') (opts as any).setExemptionDetail('');
        toast.success(`${opts.train.name}: uptime reported — auto-flag removed, no downtime recorded. Form unlocked — enter readings and save normally.`);
      } catch (e: any) {
        toast.error(e?.message ?? 'Failed to report uptime');
        return;
      } finally {
        setIsSaving(false);
      }
      return; // first save is the exemption only — readings come in the next save
    }
    // Real downtime close-out (NOT the exemption — that branch ran above and
    // already flipped the form to trainOnline; isExemption is now stale-false
    // here by construction, and the extra guard below makes that explicit).
    if (opts.trainOnline && wasOffline && !isWasActuallyRunningReason(opts.offlineReason)) {
      if (!opts.offlineReason) {
        toast.error('Please select the reason the train was offline.');
        return;
      }
      if (opts.offlineReason === 'Other' && !opts.offlineReasonOther?.trim()) {
        toast.error('Please specify the reason the train was offline.');
        return;
      }
      if (!opts.offlineStart) {
        toast.error('Please enter the time the train went offline ("Offline Since").');
        return;
      }
      if (!opts.offlineEnd) {
        toast.error('Please enter when the downtime ended ("Back Online At").');
        return;
      }
      if (new Date(opts.offlineEnd) > new Date()) {
        toast.error('"Back Online At" must be in the past.');
        return;
      }
      if (new Date(opts.offlineEnd) > new Date(opts.dt)) {
        toast.error('"Back Online At" cannot be later than the current reading timestamp.');
        return;
      }
      if (new Date(opts.offlineStart) >= new Date(opts.offlineEnd)) {
        toast.error('"Back Online At" must be after "Offline Since".');
        return;
      }
    }
    if (opts.anomalyRemarksMissing) {
      toast.error('One or more meters are outside the normal range — add a remark for each before saving.');
      return;
    }
    setIsSaving(true);
    let missingMeters: string[] = [];
    let roReasonsSummary = '';
    let hasMissingRoEntries = false;
    try {
      if (opts.trainOnline) {

        // ────────────────────────────────────────────────────────────────────
        const missing = missingPretreatment(opts.train, rawOpts.form, opts.isSynchronized);
        if (missing.length) {
          opts.setAfmReasonNeeded(true);
          opts.setBoosterReasonNeeded(true);
          opts.setHousingReasonNeeded(true);
          toast.error('Enter a reading or reason for ' + missing.join(', '));
          document.getElementById('pretreatment-checks')?.scrollIntoView({ block: 'start' });
          return;
        }

        // Unified stream-measurement check
        //
        // A stream counts as "measured" when:
        //   • its manual-totalizer current reading is non-empty, OR
        //   • it is an EM stream AND its typed flow value is STRICTLY > 0.
        //
        // Typing 0 into an EM flow box is NOT a valid reading — 0 m³/hr on a
        // running RO train is physically implausible. This was the exact
        // loophole that produced 959 rows where reject_flow = 0, feed_flow =
        // permeate_flow, and recovery = 100% (SRP RO3, RO5, RO7 Jul–Sep 2026).
        //
        // Rules:
        //   ≥ 2 unmeasured configured streams → hard block; no reason waives it.
        //   1 unmeasured configured stream    → OK if a reason is supplied.
        //   0 unmeasured                      → proceed normally.
        // ────────────────────────────────────────────────────────────────────
        const emFlags = trainEmFlags(opts.train);
        const streamMeterFlags = {
          feed:     opts.showFeedMeter !== false,
          permeate: opts.showPermeateMeter !== false,
          reject:   opts.showRejectMeter !== false,
        };
        const streamEmFlags = {
          feedIsEM: emFlags.feedIsEM,
          permIsEM: emFlags.permIsEM,
          rejIsEM:  emFlags.rejIsEM,
        };
        const streamMeterReadings = {
          feed:     opts.roValues.feed_meter_curr,
          permeate: opts.roValues.permeate_meter_curr,
          reject:   opts.roValues.reject_meter_curr,
        };
        const streamEmReadings = {
          feed:     opts.roValues.feed_flow,
          permeate: opts.roValues.permeate_flow,
          reject:   opts.roValues.reject_flow,
        };

        const unmeasuredStreams = missingMeasuredStreams(
          streamMeterFlags,
          streamEmFlags,
          streamMeterReadings,
          streamEmReadings,
        );

        const measuredCount = countMeasuredStreams(
          streamMeterFlags,
          streamEmFlags,
          streamMeterReadings,
          streamEmReadings,
        );

        // Rule 1: Water Balance Absolute Requirement (2 of 3 rule)
        // Regardless of meter type (EM or manual), at least 2 of the 3 water flow
        // streams (Feed, Permeate, Reject) MUST be measured (manual reading or EM > 0).
        // If fewer than 2 are measured, mass balance is physically impossible.
        // No incomplete reason can waive this — saving is hard-blocked.
        if (measuredCount < 2) {
          toast.error(
            `At least 2 of the 3 water flow streams (Feed, Permeate, Reject) must be measured ` +
            `(manual meter reading, or EM flow above 0). Currently only ${measuredCount} is measured. ` +
            `Cannot save.`,
            { duration: 8000 },
          );
          return;
        }

        // Rule 2: Plant Configuration Conformity
        // If 2 or more configured streams are not measured, hard block.
        // If 3 meters are configured in Plant Config, all 3 are required (at most one
        // may be inferred provided an incomplete reason is supplied).
        if (unmeasuredStreams.length >= 2) {
          const labels = unmeasuredStreams
            .map((s) => s[0].toUpperCase() + s.slice(1))
            .join(' and ');
          toast.error(
            `${labels}: two or more configured water flow streams have no valid reading — ` +
            `all configured meters are required (at most one may be inferred with an incomplete reason). ` +
            `Cannot save.`,
            { duration: 8000 },
          );
          return;
        }

        // For legacy compatibility: missingRequiredMeters still drives which
        // manual-meter reason rows appear in the UI. A single unmeasured stream
        // is fine — it will be inferred from the other two.
        missingMeters = missingRequiredMeters(
          streamMeterFlags,
          streamMeterReadings,
        );

        const missingWaterMeters = missingMeters.map((m) => ({
          key: `${m}_meter`,
          label: `${m[0].toUpperCase()}${m.slice(1)} Water Meter`,
        }));

        // EM missing entries: streams that are EM-configured, not inferred,
        // and have no valid flow (blank or 0).
        const emMissingItems = (['feed', 'permeate', 'reject'] as const)
          .filter((s) => {
            if (!streamMeterFlags[s]) return false;
            const isEM = s === 'feed' ? emFlags.feedIsEM
                       : s === 'permeate' ? emFlags.permIsEM
                       : emFlags.rejIsEM;
            if (!isEM) return false;
            const flow = streamEmReadings[s];
            const v = parseFloat(String(flow ?? ''));
            return isNaN(v) || v <= 0; // blank or zero = missing
          })
          .map((s) => ({
            key: `${s}_flow`,
            label: `${s[0].toUpperCase()}${s.slice(1)} Flow Rate`,
          }));

        const directRequired: { key: string; label: string; value: string }[] = [
          { key: 'feed_tds', label: 'Feed TDS', value: opts.roValues.feed_tds },
          { key: 'permeate_tds', label: 'Permeate TDS', value: opts.roValues.permeate_tds },
          { key: 'reject_tds', label: 'Reject TDS', value: opts.roValues.reject_tds },
          { key: 'feed_ph', label: 'Feed pH', value: opts.roValues.feed_ph },
          { key: 'permeate_ph', label: 'Permeate pH', value: opts.roValues.permeate_ph },
          { key: 'reject_ph', label: 'Reject pH', value: opts.roValues.reject_ph },
          { key: 'feed_pressure_psi', label: 'Feed Pressure', value: opts.roValues.feed_pressure_psi },
          { key: 'reject_pressure_psi', label: 'Reject Pressure', value: opts.roValues.reject_pressure_psi },
          { key: 'suction_pressure_psi', label: 'Suction Pressure', value: opts.roValues.suction_pressure_psi },
          { key: 'temperature_c', label: 'Product Temperature', value: opts.roValues.temperature_c },
          { key: 'turbidity_ntu', label: 'Product Turbidity', value: opts.roValues.turbidity_ntu },
        ];
        const shiftFieldsEntered = directRequired.filter(
          ({ key, value }) => isShiftField(key) && value !== '' && value != null,
        );
        const partialShiftQuality =
          !opts.hourlyQuality && shiftFieldsEntered.length > 0 && shiftFieldsEntered.length < 5;

        const due = directRequired.filter(({ key }) => {
          if (!isShiftField(key)) return true;
          if (opts.hourlyQuality) return true;
          // In default shift mode, do not block hourly saves on shift quality.
          // Only require the remaining shift quality fields if the operator
          // started entering a sample in this form.
          return partialShiftQuality;
        });
        const missingDirect = due.filter((f) => f.value === '' || f.value == null);

        const allMissingItems = [
          ...missingWaterMeters,
          ...missingDirect.map((f) => ({ key: f.key, label: f.label })),
          ...emMissingItems,
        ];

        if (allMissingItems.length > 0) {
          hasMissingRoEntries = true;

          const missingOtherDetail = allMissingItems.filter((item) => {
            const entry = opts.roEntryReasons?.[item.key];
            return entry?.reason === 'Other' && !entry.custom?.trim();
          });

          if (missingOtherDetail.length > 0) {
            opts.setRoReasonNeeded(true);
            const labels = missingOtherDetail.map((f) => f.label).join(', ');
            toast.error(`Please provide reason details for: ${labels} (selected "Other")`);
            return;
          }

          const unreasonedItems = allMissingItems.filter(
            (item) => !getUnitReasonText(opts.roEntryReasons?.[item.key]) && !opts.roIncompleteReason?.trim()
          );

          if (unreasonedItems.length > 0) {
            opts.setRoReasonNeeded(true);
            const parts = unreasonedItems.map((f) => f.label);
            toast.error(`Missing: ${parts.join(', ')}. Please fill in the values or select a reason for each missing entry below.`);
            return;
          }

          if (opts.roEntryReasons && Object.keys(opts.roEntryReasons).length > 0) {
            roReasonsSummary = allMissingItems
              .map((item) => {
                const text = getUnitReasonText(opts.roEntryReasons?.[item.key]) || opts.roIncompleteReason?.trim();
                return text ? `${item.label}: ${text}` : null;
              })
              .filter(Boolean)
              .join('; ');
          }
          if (!roReasonsSummary && opts.roIncompleteReason?.trim()) {
            roReasonsSummary = opts.roIncompleteReason.trim();
          }
        }
      }

      if (!opts.trainOnline) {
        if (!opts.offlineStart) { toast.error('Please enter the time the train went offline.'); return; }
        if (!opts.offlineReason) { toast.error('Please select a reason for the offline event.'); return; }
        if (opts.offlineReason === 'Other' && !opts.offlineReasonOther.trim()) { toast.error('Please specify the reason for offline.'); return; }
        if (opts.offlineEnd && new Date(opts.offlineEnd) > new Date()) {
          toast.error('"Back Online At" must be in the past. The train cannot come back online at a future time.');
          return;
        }
      }

      const isOfflineExempt = !opts.trainOnline || wasOffline || !!opts.offlineStart || !!opts.offlineEnd;

      if (!isOfflineExempt) {
        const hourBucket = getHourBucket(opts.dt);
        const trainLabel = opts.train?.name ?? `Train ${opts.train?.train_number ?? ''}`;

        const { data: existingROHour, error: roHourError } = await opts.supabase
          .from('ro_train_readings')
          .select('id, incomplete_reason, feed_flow, permeate_flow')
          .eq('train_id', opts.trainId)
          .gte('reading_datetime', hourBucket.startISO)
          .lt('reading_datetime', hourBucket.endISO);

        if (roHourError) { toast.error(friendlyError(roHourError)); return; }

        const activeROEntries = (existingROHour ?? []).filter((r: any) => !isOfflineRORecord(r));

        if (activeROEntries.length > 0) {
          toast.error(
            `${trainLabel} already has an active RO Train reading between ${hourBucket.label}. ` +
            `Only one operational reading is allowed per hour — edit the existing entry, or change the reading time.`,
          );
          return;
        }

        const { data: existingPretreatHour, error: pretreatHourError } = await opts.supabase
          .from('ro_pretreatment_readings')
          .select('id, hpp_target_pressure_psi, bag_filters_changed, incomplete_reason')
          .eq('train_id', opts.trainId)
          .gte('reading_datetime', hourBucket.startISO)
          .lt('reading_datetime', hourBucket.endISO);

        if (pretreatHourError) { toast.error(friendlyError(pretreatHourError)); return; }

        const activePretreatEntries = (existingPretreatHour ?? []).filter(isHourlyPretreatRecord);

        if (activePretreatEntries.length > 0) {
          toast.error(
            `${trainLabel} already has a Pre-Treatment reading between ${hourBucket.label}. ` +
            `Only one operational reading is allowed per hour — edit the existing entry, or change the reading time.`,
          );
          return;
        }
      }

      const EXCLUDED_KEYS = new Set([
        'feed_meter_curr', 'permeate_meter_curr', 'reject_meter_curr', 'power_meter_curr',
        'chlorine_residual_mg_l',
      ]);

      const roPayload: any = {
        train_id: opts.trainId, plant_id: opts.plantId, reading_datetime: new Date(opts.dt).toISOString(),
        ...Object.fromEntries(
          Object.entries(opts.roValues)
            .filter(([k]) => !EXCLUDED_KEYS.has(k))
            .map(([k, val]) => [k, val ? +val : null])
        ),
        feed_flow:     opts.effFeedFlow  ?? (opts.roValues.feed_flow     ? +opts.roValues.feed_flow     : null),
        permeate_flow: opts.effPermFlow  ?? (opts.roValues.permeate_flow ? +opts.roValues.permeate_flow : null),
        reject_flow:   opts.rejectFlow   ?? (opts.roValues.reject_flow   ? +opts.roValues.reject_flow   : null),
        dp_psi: opts.dp,
        recovery_pct: opts.recovery,
        rejection_pct: opts.rejection,
        salt_passage_pct: opts.saltPassage,
        ...(opts.feedCurr && !isNaN(opts.feedCurr) ? {
          feed_meter:       opts.feedCurr,
          feed_meter_prev:  opts.prevFeedMeter ?? null,
          feed_meter_delta: opts.feedDelta     ?? null,
        } : opts.feedVol !== null ? {
          feed_meter_prev:  opts.prevFeedMeter ?? null,
          feed_meter_delta: opts.feedVol,
        } : {}),
        ...(opts.permCurr && !isNaN(opts.permCurr) ? {
          permeate_meter:       opts.permCurr,
          permeate_meter_prev:  opts.prevPermMeter ?? null,
          permeate_meter_delta: opts.permDelta     ?? null,
        } : opts.permVol !== null ? {
          permeate_meter_prev:  opts.prevPermMeter ?? null,
          permeate_meter_delta: opts.permVol,
        } : {}),
        ...(opts.rejCurr && !isNaN(opts.rejCurr) ? {
          reject_meter:       opts.rejCurr,
          reject_meter_prev:  opts.prevRejMeter ?? null,
          reject_meter_delta: opts.rejDelta     ?? null,
        } : opts.rejVol !== null ? {
          reject_meter_prev:  opts.prevRejMeter ?? null,
          reject_meter_delta: opts.rejVol,
        } : {}),
        power_meter_reading_kwh: opts.trainOnline && opts.pwrCurr && Number.isFinite(+opts.pwrCurr) ? +opts.pwrCurr : null,
        power_delta_kwh: opts.pwrDelta,
        power_avg_kw: opts.pwrKw,
        specific_energy_kwh_m3: opts.secEnergy,
        shared_power_meter_group: opts.sharedPowerGroup ?? null,
        ...(opts.roValues.chlorine_residual_mg_l !== '' ? { chlorine_residual_mg_l: +opts.roValues.chlorine_residual_mg_l } : {}),
        ...(roReasonsSummary ? { incomplete_reason: roReasonsSummary }
          : opts.roIncompleteReason?.trim() ? { incomplete_reason: opts.roIncompleteReason.trim() }
          // After the exemption the row is a normal Running reading — never
          // tag it "Offline: Was actually running…", or downtimeRowMerger
          // would merge it into an offline span in the Operator Log.
          : !opts.trainOnline && !isWasActuallyRunningReason(opts.offlineReason) ? { incomplete_reason: `Offline${opts.offlineReason ? `: ${opts.offlineReason}` : ''}` }
          : {}),
        ...(opts.anyMeterSpike || missingMeters.length > 0 || hasMissingRoEntries ? { norm_status: 'pending_review' } : {}),
        recorded_by: opts.activeOperator?.id,
      };

      let savedRow: any = null;
      try {
        savedRow = await saveRoReadingMutation.mutateAsync(roPayload);
      } catch (roError: any) {
        if (roError?.code === '23505') {
          toast.error(
            `${opts.train?.name ?? `Train ${opts.train?.train_number ?? ''}`}: a reading was already submitted for this exact timestamp. Check the log before resubmitting.`,
            { duration: 8000 },
          );
        } else {
          toast.error(friendlyError(roError));
        }
        return;
      }

      if (opts.anyMeterSpike) {
        const spikes = [
          opts.feedHighWarn ? opts.feedSpike : null,
          opts.permHighWarn ? opts.permSpike : null,
          opts.rejHighWarn  ? opts.rejSpike  : null,
        ].filter((s): any => !!s);
        toast.warning(`Saved, but flagged for review: ${spikes.map((s: any) => s.label).join(', ')} meter reading looks like a spike.`);
        opts.addAlerts(spikes.map((s: any) => ({
          id:          `ro-meter-spike-save-${savedRow?.id ?? opts.trainId}-${s.label}`,
          severity:    'critical' as const,
          title:       `${s.label} meter reading error`,
          description: `${opts.train?.name ?? `Train ${opts.train?.train_number ?? ''}`} — ${s.detail}`,
          source:      'RO Trains',
          plantId:     opts.plantId!,
          timestamp:   Date.now(),
        })));
      }

      if (savedRow?.id) {
        const toSubmit: { needsRemark: boolean; kind: 'feed' | 'permeate' | 'reject'; spike: any; text: string }[] = [
          { needsRemark: opts.feedNeedsRemark, kind: 'feed',      spike: opts.feedSpike, text: opts.anomalyRemarkFeed },
          { needsRemark: opts.permNeedsRemark, kind: 'permeate',  spike: opts.permSpike, text: opts.anomalyRemarkPerm },
          { needsRemark: opts.rejNeedsRemark,  kind: 'reject',    spike: opts.rejSpike,  text: opts.anomalyRemarkRej },
        ];
        for (const s of toSubmit) {
          if (!s.needsRemark) continue;
          void submitAnomalyRemark({
            table_name: 'ro_train_readings',
            record_id: savedRow.id,
            meter_kind: s.kind,
            plant_id: opts.plantId!,
            tier: s.spike.tier as 'needs_remark' | 'critical',
            direction: s.spike.direction!,
            deviation_pct: s.spike.deviationPct!,
            flow_rate: s.spike.rate,
            avg_flow_rate: s.spike.avgRate,
            rate_unit: 'm3/hr',
            remark_text: s.text,
          });
        }
        opts.setAnomalyRemarkFeed(''); opts.setAnomalyRemarkPerm(''); opts.setAnomalyRemarkRej('');
      }

      const offlineReasonFinal = opts.offlineReason === 'Other'
        ? (opts.offlineReasonOther?.trim() || 'Other')
        : (opts.offlineReason || null);

      if (!opts.trainOnline) {
        if (opts.data?.latestStatusLog?.status === 'Offline' && opts.data?.latestStatusLog?.id) {
          try {
            await opts.supabase.from('train_status_log').update({
              reason: preserveAutoFlagReason(opts.data.latestStatusLog.reason, offlineReasonFinal),
              confirmed_by: opts.activeOperator?.id ?? null,
              confirmed_at: opts.offlineStart ? new Date(opts.offlineStart).toISOString() : opts.data.latestStatusLog.confirmed_at,
            }).eq('id', opts.data.latestStatusLog.id);
          } catch { /* best-effort */ }
        } else {
          try {
            await opts.supabase.from('train_status_log').insert({
              train_id: opts.trainId, plant_id: opts.plantId, status: 'Offline',
              reason: offlineReasonFinal,
              confirmed_by: opts.activeOperator?.id ?? null,
              confirmed_at: opts.offlineStart ? new Date(opts.offlineStart).toISOString() : new Date().toISOString(),
            });
          } catch { /* best-effort */ }
        }
        await opts.supabase.from('ro_trains').update({ status: 'Offline' }).eq('id', opts.trainId);
      } else if (wasOffline) {
        // Under the exemption the attestation branch above already removed
        // the Auto-flagged row, flipped ro_trains to Running, and wrote the
        // "Uptime reported: …" Running row — writing another Offline/Running
        // pair here would resurrect downtime that never happened. Skip all
        // status writes; the flowrate/history continuity comes from the
        // attestation + this save's normal Running reading row.
        if (!isWasActuallyRunningReason(opts.offlineReason)) {
        // Operator resolved downtime and brought the train back online
        // 1. Ensure the offline record reflects the confirmed operator reason and start time
        if (opts.data?.latestStatusLog?.status === 'Offline' && opts.data?.latestStatusLog?.id) {
          try {
            await opts.supabase.from('train_status_log').update({
              reason: preserveAutoFlagReason(opts.data.latestStatusLog.reason, offlineReasonFinal),
              confirmed_by: opts.activeOperator?.id ?? null,
              confirmed_at: opts.offlineStart ? new Date(opts.offlineStart).toISOString() : opts.data.latestStatusLog.confirmed_at,
            }).eq('id', opts.data.latestStatusLog.id);
          } catch { /* best-effort */ }
        } else {
          try {
            await opts.supabase.from('train_status_log').insert({
              train_id: opts.trainId, plant_id: opts.plantId, status: 'Offline',
              reason: offlineReasonFinal,
              confirmed_by: opts.activeOperator?.id ?? null,
              confirmed_at: opts.offlineStart ? new Date(opts.offlineStart).toISOString() : new Date().toISOString(),
            });
          } catch { /* best-effort */ }
        }
        // 2. Insert the confirmed Running transition
        try {
          await opts.supabase.from('train_status_log').insert({
            train_id: opts.trainId, plant_id: opts.plantId, status: 'Running',
            reason: null,
            confirmed_by: opts.activeOperator?.id ?? null,
            confirmed_at: opts.offlineEnd ? new Date(opts.offlineEnd).toISOString() : new Date(opts.dt).toISOString(),
          });
        } catch { /* best-effort */ }
        await opts.supabase.from('ro_trains').update({ status: 'Running' }).eq('id', opts.trainId);
        } // end exemption guard — real-downtime close-out only
      }

      const rowsArr = Object.values(opts.afmmf) as any[];
      const mmf_readings = opts.isSynchronized
        ? (opts.syncBwOn && (opts.syncMeterStart || opts.syncMeterEnd)
            ? Array.from({ length: opts.numAfm }, (_, i) => i + 1).map((u) => ({
                unit: u,
                meter_start: opts.syncMeterStart ? +opts.syncMeterStart : null,
                meter_end: opts.syncMeterEnd ? +opts.syncMeterEnd : null,
              }))
            : [])
        : rowsArr.filter((r: any) => r.bw && (r.meterStart || r.meterEnd))
            .map((r: any) => ({
              unit: r.unit,
              meter_start: r.meterStart ? +r.meterStart : null,
              meter_end: r.meterEnd ? +r.meterEnd : null,
            }));

      const afm_units = Array.from({ length: opts.numAfm }, (_, i) => i + 1).map((u) => {
        const r = opts.afmmf[u] || { unit: u, bw: false, bwStart: '', bwEnd: '', meterStart: '', meterEnd: '', pressureIn: '', pressureOut: '' };
        const pIn = r.pressureIn ? +r.pressureIn : null;
        const pOut = r.pressureOut ? +r.pressureOut : null;
        const dp_psi = pIn !== null && pOut !== null ? +(pIn - pOut).toFixed(2) : null;
        const bwOngoing = opts.isSynchronized ? opts.syncBwOn : r.bw;
        const reasonTxt = getUnitReasonText(opts.afmUnitReasons[u]);
        return {
          unit: u,
          backwash_start: bwOngoing
            ? (opts.isSynchronized
                ? (opts.syncBwStart ? new Date(opts.syncBwStart).toISOString() : null)
                : (r.bwStart ? new Date(r.bwStart).toISOString() : null))
            : null,
          backwash_end: bwOngoing
            ? (opts.isSynchronized
                ? (opts.syncBwEnd ? new Date(opts.syncBwEnd).toISOString() : null)
                : (r.bwEnd ? new Date(r.bwEnd).toISOString() : null))
            : null,
          in_psi: bwOngoing ? null : pIn,
          out_psi: bwOngoing ? null : pOut,
          dp_psi: bwOngoing ? null : dp_psi,
          ...(reasonTxt ? { reason: reasonTxt } : {}),
        };
      });

      const booster_pumps = Array.from({ length: opts.numBoosterPumps }, (_, i) => i + 1).map((u) => {
        const v = opts.boosters[u] || { hz: '', target: '', amp: '', psiMode: opts.boosterPrefPsi };
        const reasonTxt = getUnitReasonText(opts.boosterUnitReasons[u]);
        return {
          unit: u,
          target_pressure_psi: (!v.psiMode || v.psiMode === undefined) ? null : (v.target ? +v.target : null),
          target_hz: v.psiMode ? null : (v.hz ? +v.hz : null),
          hz_mode: !v.psiMode,
          amperage: v.amp ? +v.amp : null,
          ...(reasonTxt ? { reason: reasonTxt } : {}),
        };
      });

      const filter_housings = Array.from({ length: opts.numFilterHousings ?? 0 }, (_, i) => i + 1).map((u) => {
        const v = opts.housings[u] || { inP: '', outP: '' };
        const reasonTxt = getUnitReasonText(opts.housingUnitReasons[u]);
        return {
          unit: u,
          in_psi: v.inP ? +v.inP : null,
          out_psi: v.outP ? +v.outP : null,
          ...(reasonTxt ? { reason: reasonTxt } : {}),
        };
      });

      const cartridge_filter_housings = Array.from({ length: opts.numCartridgeFilters ?? 0 }, (_, i) => i + 1).map((u) => {
        const v = opts.cartridgeHousings[u] || { inP: '', outP: '' };
        const reasonTxt = getUnitReasonText(opts.cartridgeUnitReasons[u]);
        return {
          unit: u,
          in_psi: v.inP ? +v.inP : null,
          out_psi: v.outP ? +v.outP : null,
          ...(reasonTxt ? { reason: reasonTxt } : {}),
        };
      });

      const afmReasonList = Array.from({ length: opts.numAfm }, (_, i) => i + 1)
        .map(u => {
          const txt = getUnitReasonText(opts.afmUnitReasons[u]);
          return txt ? `MMF ${u}: ${txt}` : null;
        }).filter((p): p is string => p !== null);

      const boosterReasonList = Array.from({ length: opts.numBoosterPumps }, (_, i) => i + 1)
        .map(u => {
          const txt = getUnitReasonText(opts.boosterUnitReasons[u]);
          return txt ? `Booster ${u}: ${txt}` : null;
        }).filter((p): p is string => p !== null);

      const hppReasonTxt = getUnitReasonText(opts.hppUnitReason);
      if (hppReasonTxt && !(opts.train?.hpp_target_pressure_psi != null || opts.hppTarget)) {
        boosterReasonList.push(`HPP: ${hppReasonTxt}`);
      }

      const cartridgeReasonList = Array.from({ length: opts.numCartridgeFilters ?? 0 }, (_, i) => i + 1)
        .map(u => {
          const txt = getUnitReasonText(opts.cartridgeUnitReasons[u]);
          return txt ? `Housing ${u}: ${txt}` : null;
        }).filter((p): p is string => p !== null);

      const filterHousingReasonList = Array.from({ length: opts.numFilterHousings ?? 0 }, (_, i) => i + 1)
        .map(u => {
          const txt = getUnitReasonText(opts.housingUnitReasons[u]);
          return txt ? `Filter Housing ${u}: ${txt}` : null;
        }).filter((p): p is string => p !== null);

      const pretreatReasonParts = [
        afmReasonList.length ? afmReasonList.join('; ') : null,
        boosterReasonList.length ? boosterReasonList.join('; ') : null,
        cartridgeReasonList.length ? cartridgeReasonList.join('; ') : null,
        filterHousingReasonList.length ? filterHousingReasonList.join('; ') : null,
      ].filter((p): p is string => p !== null);

      try {
        await savePretreatReadingMutation.mutateAsync({
          plant_id: opts.plantId, train_id: opts.trainId,
          reading_datetime: new Date(opts.dt).toISOString(),
          backwash_start: opts.isSynchronized && opts.syncBwOn && opts.syncBwStart ? new Date(opts.syncBwStart).toISOString() : null,
          backwash_end: opts.isSynchronized && opts.syncBwOn && opts.syncBwEnd ? new Date(opts.syncBwEnd).toISOString() : null,
          mmf_readings, booster_pumps, afm_units, filter_housings, cartridge_filter_housings,
          hpp_target_pressure_psi: opts.hppTarget ? +opts.hppTarget : null,
          bag_filters_changed: +opts.bagsChanged || 0,
          remarks: opts.remarks || null,
          ...(pretreatReasonParts.length ? { incomplete_reason: pretreatReasonParts.join(' | ') }
            : !opts.trainOnline ? { incomplete_reason: `Offline${opts.offlineReason ? `: ${opts.offlineReason}` : ''}` }
            : {}),
          recorded_by: opts.activeOperator?.id,
        });
      } catch (pretreatError: any) {
        toast.error(friendlyError(pretreatError));
        return;
      }

      const pmDelta = (savedRow as any)?.permeate_meter_delta;
      const fmDelta = (savedRow as any)?.feed_meter_delta;
      const deltaStr = pmDelta != null ? ` · permeate +${Number(pmDelta).toLocaleString('en-PH',{maximumFractionDigits:1})} m³` : '';
      toast.success(`${opts.train.name}: saved${deltaStr}`);
      rawOpts.onSaved?.();
      opts.setAfmmf({}); opts.setBoosters({}); opts.setHousings({}); opts.setCartridgeHousings({});
      opts.setSyncBwOn(false); opts.setSyncBwStart(''); opts.setSyncBwEnd('');
      opts.setSyncMeterStart(''); opts.setSyncMeterEnd('');
      opts.setHppTarget(String(opts.train?.hpp_target_pressure_psi ?? '')); opts.setBagsChanged('0'); opts.setRemarks('');
      opts.setAfmReasonNeeded(false); opts.setAfmUnitReasons({});
      opts.setBoosterReasonNeeded(false); opts.setBoosterUnitReasons({}); opts.setHppUnitReason({ reason: '', custom: '' });
      opts.setHousingReasonNeeded(false); opts.setCartridgeUnitReasons({}); opts.setHousingUnitReasons({});
      opts.setRoReasonNeeded(false); opts.setRoIncompleteReason(''); opts.setRoEntryReasons({});
      if (opts.offlineEnd || wasOffline) {
        opts.setTrainOnline(true); opts.setOfflineStart(''); opts.setOfflineEnd('');
        opts.setOfflineReason(''); opts.setOfflineReasonOther('');
        if (typeof (opts as any).setExemptionSubreason === 'function') (opts as any).setExemptionSubreason('');
        if (typeof (opts as any).setExemptionDetail === 'function') (opts as any).setExemptionDetail('');
      }
      opts.setConfirmBackOnline(false);
      opts.setRoValues({
        feed_pressure_psi: '', reject_pressure_psi: '',
        feed_flow: '', permeate_flow: '', reject_flow: '',
        feed_tds: '', permeate_tds: '', reject_tds: '',
        feed_ph: '', permeate_ph: '', reject_ph: '',
        turbidity_ntu: '', temperature_c: '', suction_pressure_psi: '',
        chlorine_residual_mg_l: '',
        feed_meter_curr: '',
        permeate_meter_curr: '',
        reject_meter_curr: '',
        power_meter_curr: '',
      });
      opts.qc.invalidateQueries({ queryKey: ['ro-overview'] });
      opts.qc.invalidateQueries({ queryKey: ['ro-last-all'] });
      opts.qc.invalidateQueries({ queryKey: ['ro-spark'] });
      opts.qc.invalidateQueries({ queryKey: ['ro-prev'] });
      opts.qc.invalidateQueries({ queryKey: ['train-hourly-gaps'] });
      opts.qc.invalidateQueries({ queryKey: ['train-latest-status-log', opts.trainId] });
      opts.qc.invalidateQueries({ queryKey: ['train-status-log', opts.trainId] });
      opts.qc.invalidateQueries({ queryKey: ['trains'] });
      opts.qc.invalidateQueries({ queryKey: ['ro-trains'] });
      opts.qc.invalidateQueries({ queryKey: ['dash-ro-recent'] });
      opts.qc.invalidateQueries({ queryKey: ['dash-ro-permeate-today'] });
      opts.qc.invalidateQueries({ queryKey: ['dash-ro-permeate-yest'] });
      opts.qc.invalidateQueries({ queryKey: ['dash-product-meters-today'] });
      opts.qc.invalidateQueries({ queryKey: ['dash-product-meters-yest'] });
      opts.qc.invalidateQueries({ queryKey: ['dash-power-today'] });
      opts.qc.invalidateQueries({ queryKey: ['dash-power-yest'] });
      opts.qc.invalidateQueries({ queryKey: ['dash-costs-today'] });
      opts.qc.invalidateQueries({ queryKey: ['dash-summary-recent'] });
      opts.qc.invalidateQueries({ queryKey: ['alerts-feed'] });
      opts.qc.invalidateQueries({ queryKey: ['trend-ro'] });
      opts.qc.invalidateQueries({ queryKey: ['trend-ro-train-ids'] });
      opts.qc.invalidateQueries({ queryKey: ['trend-product'] });
      opts.qc.invalidateQueries({ queryKey: ['trend-power'] });
      opts.qc.invalidateQueries({ queryKey: ['trend-cost'] });
      opts.qc.invalidateQueries({ queryKey: ['dsm-ro-readings'] });
      opts.qc.invalidateQueries({ queryKey: ['dsm-ro-trains'] });
      opts.qc.invalidateQueries();
    } finally {
      setIsSaving(false);
    }
  };

  return { submit, isSaving, setIsSaving };
}
