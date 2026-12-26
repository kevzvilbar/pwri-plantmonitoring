import {fmtIsoDate} from '@/shared/format';
import { useDraft } from '@/hooks/useDraft';
import { useReadingSaved } from '@/components/OdometerRollerInput/MeterRound';
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { AssetLink } from '@/components/AssetLink';
import { useIsMobile } from '@/hooks/use-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { ensureFreshOperatorIdentity } from '@/features/identity/identityGuardStore';
import { usePermission } from '@/hooks/usePermission';
import { CorrectionRequestDialog, type CorrectionTarget } from '@/components/CorrectionRequestDialog';
import { ReplaceMeterDialog } from '@/features/plants/components/locators/LocatorDialogs';
import { ReasonDialog } from '@/components/ReasonDialog';
import { CorrectionReasonField } from '@/components/CorrectionReasonField';
import { MetaStrip } from '@/components/operations/MetaStrip';
import { ControlCluster } from '@/components/operations/ControlCluster';
import { StatusPill } from '@/components/StatusPill';
import { AnomalyRemarkBanner } from '@/components/AnomalyRemarkBanner';
import { OdometerRollerInput } from '@/components/OdometerRollerInput';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { cn } from '@/lib/utils';
import { fmtNum, ALERTS } from '@/lib/calculations';
import { fmtSaveToast, lastReadingFreshness } from '@/lib/format';
import { computeRate, classifyDeviation } from '@/lib/flowRateGuards';
import { friendlyError } from '@/lib/supabaseErrors';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { submitAnomalyRemark, isAnomalyRemarkValid } from '@/lib/anomalyRemarks';
import { isReasonComplete, resolveReason } from '@/lib/correctionReasons';
import { reasonCategoryLabel } from '@/lib/reasonCodes';
import { logReadingEdit, diffFields } from '@/shared/readingAudit';
import { logProductionCalc, invalidateProductMeterDash } from '../../shared';
import {
  AlertCircle, Loader2, History, Gauge, CalendarClock, MessageCircleOff,
  Droplet, Pencil, X, Lock, SquarePen
} from 'lucide-react';
import { ProductMeterHistoryDialog } from './ProductMeterHistoryDialog';

function ProductMeterRow({
  meter, plantId, latest, gapReason, avgVol, userId, canEdit, onSaved, onGapReasonSaved, mirrorSource, rowRef, pulsing,
}: {
  meter: any;
  plantId: string;
  latest: any | null;
  gapReason?: any | null;
  avgVol?: number | null;
  userId: string | null;
  canEdit: boolean;
  onSaved: () => void;
  onGapReasonSaved?: () => void;
  mirrorSource?: { locatorName: string; plantName: string } | null;
  rowRef?: (el: HTMLDivElement | null) => void;
  pulsing?: boolean;
}) {
  const afterReading = useReadingSaved();
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  // Operators cannot open /data-corrections. A clickable chip would only end in
  // an "Access restricted" toast, so for them it is a plain label.
  const canReview = usePermission('data_corrections', 'view');
  const { user: authUser, profile: authProfile, activeOperator: authActiveOperator } = useAuth();
  const { draft, setDraft, clearDraft } = useDraft(
    ['product', authUser?.id, plantId, meter.id, format(new Date(), 'yyyy-MM-dd')].join(':'),
    { value: '' }, { debounceMs: 0 });
  const [reading, setReading] = useState(draft.value);
  const lastPrefilledProduct = useRef<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [gapDialogOpen, setGapDialogOpen] = useState(false);
  const [gapSaving, setGapSaving] = useState(false);
  const [customDt, setCustomDt] = useState(format(new Date(), "yyyy-MM-dd'T'HH:mm"));
  const dtInputRef = useRef<HTMLInputElement>(null);
  const [showReplaceMeter, setShowReplaceMeter] = useState(false);
  const [meterReplacePending, setMeterReplacePending] = useState<{ newInitialReading: number | null; replacementId: string | null } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBefore, setEditBefore] = useState<Record<string, unknown> | null>(null);
  const [editReason, setEditReason] = useState('');
  const [editCustomReason, setEditCustomReason] = useState('');
  const [correctionTarget, setCorrectionTarget] = useState<CorrectionTarget | null>(null);

  function changeMeter(value: string) {
    setReading(value);
    if (!editingId) setDraft({ value });
  }

  const previous = latest?.current_reading ?? null;
  const cur = +reading || 0;
  const readingChanged = reading !== '' && (previous == null || cur !== previous || editingId != null);
  const productionVolume = previous != null && readingChanged ? cur - previous : null;
  const [anomalyRemark, setAnomalyRemark] = useState('');
  const [showAnomalyBanner, setShowAnomalyBanner] = useState(false);

  // Same self-edit / request-a-fix / locked split as LocatorRow and WellRow:
  // within 2 hours an operator can edit directly; past that (and under 7
  // days) editing is replaced with a correction request a supervisor has to
  // approve; once a flagged reading has been resolved (locked_at set)
  // neither is available.
  const isLocked = !!latest?.locked_at;
  const lastAge = latest?.reading_datetime ? (Date.now() - new Date(latest.reading_datetime).getTime()) / 60_000 : Infinity;
  const canSelfEdit = lastAge <= 120 && !isLocked;
  const canRequest = lastAge > 120 && lastAge < 7 * 24 * 60 && !isLocked;

  const onStartEdit = () => {
    if (!latest) return;
    setEditingId(latest.id);
    setReading(String(latest.current_reading ?? ''));
    if (latest.reading_datetime) setCustomDt(format(new Date(latest.reading_datetime), "yyyy-MM-dd'T'HH:mm"));
    setEditBefore({
      current_reading: latest.current_reading ?? null,
      reading_datetime: latest.reading_datetime ?? null,
      daily_volume: latest.daily_volume ?? null,
      is_meter_replacement: !!latest.is_meter_replacement,
    });
  };

  const onCancelEdit = () => {
    setEditingId(null);
    setReading(previous != null ? previous.toFixed(2) : '');
    setCustomDt(format(new Date(), "yyyy-MM-dd'T'HH:mm"));
    setEditBefore(null); setEditReason(''); setEditCustomReason('');
  };

  const handleCorrectionRequest = () => {
    if (!latest) return;
    setCorrectionTarget({
      id: latest.id,
      sourceTable: 'product_meter_readings',
      plantId,
      entityName: meter.name,
      currentReading: latest.current_reading,
      previousReading: latest.previous_reading ?? null,
      dailyVolume: latest.daily_volume ?? null,
      readingDatetime: latest.reading_datetime,
    });
  };

  const hoursElapsedProduct = latest?.reading_datetime && reading
    ? (new Date(customDt).getTime() - new Date(latest.reading_datetime).getTime()) / 3_600_000
    : null;
  const productionRate = computeRate(productionVolume, hoursElapsedProduct, undefined, true);
  const deviationProduct = classifyDeviation(productionRate, avgVol ?? null, ALERTS.product_spike_multiplier);
  const highVol = deviationProduct.tier !== 'ok';
  const anomalyRemarkRequired = highVol && !isAnomalyRemarkValid(anomalyRemark);

  useEffect(() => {
    if (editingId || previous == null) return;
    const expected = previous.toFixed(2);
    if (reading === '' || reading === lastPrefilledProduct.current) {
      setReading(expected);
      lastPrefilledProduct.current = expected;
    }
  }, [previous, reading, editingId]);

  const save = async () => {
    if (saving) return;
    if (!reading) { toast.error(`${meter.name}: enter a reading`); return; }

    if (editingId && !isReasonComplete(editReason, editCustomReason)) {
      toast.error(`${meter.name}: select a reason for this edit`);
      return;
    }

    if (!editingId && previous != null && cur === previous && !meterReplacePending) {
      if (hoursElapsedProduct != null && hoursElapsedProduct < 12) {
        toast.error(`${meter.name}: this odometer reading (${fmtNum(cur, 2)}) was already recorded within the last 12 hours.`);
        return;
      }
    }

    if (anomalyRemarkRequired) {
      setShowAnomalyBanner(true);
      toast.error(`${meter.name}: this reading is outside the normal range (±75%) — add a remark before saving.`);
      return;
    }

    const identityConfirmed = await ensureFreshOperatorIdentity({
      profile: authProfile,
      activeOperator: authActiveOperator,
      userId: authUser?.id ?? userId ?? null,
    });
    if (!identityConfirmed) return;

    setSaving(true);
    const dt = new Date(customDt).toISOString();

    if (!editingId) {
      try {
        const dayObj = new Date(customDt);
        const dayStart = new Date(dayObj.getFullYear(), dayObj.getMonth(), dayObj.getDate(), 0, 0, 0, 0).toISOString();
        const dayEnd = new Date(dayObj.getFullYear(), dayObj.getMonth(), dayObj.getDate(), 23, 59, 59, 999).toISOString();
        await supabase
          .from('product_meter_readings' as any)
          .delete()
          .eq('meter_id', meter.id)
          .eq('is_estimated', true)
          .gte('reading_datetime', dayStart)
          .lte('reading_datetime', dayEnd);
      } catch (err) {
        console.warn('[Operations] Failed to purge orphan estimate on same day:', err);
      }
    }

    const dailyVol = previous != null ? cur - previous : null;
    const payload: any = {
      meter_id: meter.id,
      plant_id: plantId,
      current_reading: cur,
      previous_reading: previous,
      reading_datetime: dt,
      recorded_by: userId,
      daily_volume: dailyVol,
      is_meter_replacement: !!meterReplacePending,
      ...(!editingId && deviationProduct.tier === 'critical' ? { norm_status: 'pending_review' } : {}),
    };

    const { data: savedRow, error } = editingId
      ? await supabase.from('product_meter_readings' as any)
          .update(payload).eq('id', editingId)
          .select('id, norm_status, current_reading, previous_reading, daily_volume').single()
      : await supabase.from('product_meter_readings' as any)
          .insert(payload)
          .select('id, norm_status, current_reading, previous_reading, daily_volume').single();
    if (error) {
      if ((error as any).code === '23505') {
        toast.error(
          `${meter.name}: a reading was already submitted for this time. Check the log before resubmitting.`,
          { duration: 8000 },
        );
      } else {
        toast.error(friendlyError(error));
      }
      setSaving(false);
      return;
    }

    if (editingId && editBefore) {
      const after: Record<string, unknown> = {
        current_reading: payload.current_reading,
        reading_datetime: payload.reading_datetime,
        daily_volume: payload.daily_volume ?? null,
        is_meter_replacement: !!payload.is_meter_replacement,
      };
      await logReadingEdit({
        table_name: 'product_meter_readings',
        record_id: editingId,
        plant_id: plantId,
        action: 'update',
        actor_user_id: userId ?? null,
        actor_label: null,
        changes: diffFields(editBefore, after),
        reason: resolveReason(editReason, editCustomReason),
      });
    }

    if (meterReplacePending?.replacementId && (savedRow as any)?.id) {
      await (supabase.from('product_meter_replacements' as any) as any)
        .update({ reading_id: (savedRow as any).id })
        .eq('id', meterReplacePending.replacementId);
    }

    if (highVol && (savedRow as any)?.id) {
      void submitAnomalyRemark({
        table_name: 'product_meter_readings',
        record_id: (savedRow as any).id,
        plant_id: plantId,
        tier: deviationProduct.tier as 'needs_remark' | 'critical',
        direction: deviationProduct.direction!,
        deviation_pct: deviationProduct.deviationPct!,
        flow_rate: deviationProduct.rate,
        avg_flow_rate: deviationProduct.avgRate,
        rate_unit: 'm3/hr',
        remark_text: anomalyRemark,
      });
    }
    setAnomalyRemark('');

    if (productionVolume != null) {
      await logProductionCalc({
        plant_id: plantId,
        meter_id: meter.id,
        meter_name: meter.name,
        entry_name: meter.name,
        production_volume: productionVolume,
        user_id: userId,
        timestamp: dt,
      });
    }

    if (editingId) {
      const isPending = (savedRow as any)?.norm_status === 'pending_review';
      if (isPending) {
        toast.info(`${meter.name}: edit saved and sent to supervisor for review.`, { duration: 6000 });
      } else {
        toast.success(`${meter.name}: reading updated`);
      }
    } else if (deviationProduct.tier === 'critical') {
      toast.info(`${meter.name}: reading saved and sent to supervisor for review.`, { duration: 6000 });
    } else {
      toast.success(`${meter.name}: reading saved${productionVolume != null ? ` · ${fmtNum(productionVolume, 2)} m³ produced` : ''}`);
    }
    setReading(''); setSaving(false); onSaved();
    if (!editingId) { clearDraft(); afterReading?.(meter.id, customDt); }
    setMeterReplacePending(null); setShowReplaceMeter(false);
    if (editingId) {
      setEditBefore(null); setEditReason(''); setEditCustomReason('');
    }
    setEditingId(null);
    setCustomDt(format(new Date(), "yyyy-MM-dd'T'HH:mm"));
  };

  if (meter.is_derived) {
    return (
      <div className="p-3 space-y-2" data-testid={`product-meter-row-${meter.id}`}>
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 flex-wrap min-w-0 flex-1">
            <Gauge className="h-3.5 w-3.5 text-primary shrink-0" />
            <span className="text-sm font-medium truncate">{meter.name}</span>
            <span className="text-3xs font-bold uppercase tracking-widest bg-warn-soft text-warn px-1.5 py-0.5 rounded-full shrink-0">
              ~ Mirrored
            </span>
          </div>
          {canEdit && (
            <Button
              variant="ghost" size="sm" className="h-8 w-8 p-0 rounded-lg text-muted-foreground shrink-0"
              onClick={() => setShowHistory(true)} title="View computed reading history"
            >
              <History className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>

        <div className="flex items-start gap-1.5 text-xs text-muted-foreground bg-muted/40 border border-border/60 rounded-lg px-3 py-2">
          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-warn mt-0.5" />
          <span>
            No physical meter here — this value is mirrored
            {mirrorSource
              ? <> from <span className="font-medium text-foreground/80">{mirrorSource.locatorName}</span> at {mirrorSource.plantName}</>
              : ' from a derived locator on another plant'}
            , computed automatically on a schedule.{' '}
            {latest ? (
              <>Last received: <span className="font-mono-num font-medium text-foreground/80">{fmtNum(latest.daily_volume ?? latest.current_reading, 2)} m³</span> on {new Date(latest.reading_datetime).toLocaleDateString()}.</>
            ) : (
              <>No reading received yet — it lands here once the source locator is linked and the next sweep runs.</>
            )}
          </span>
        </div>

        {showHistory && (
          <ProductMeterHistoryDialog meter={meter} plantId={plantId} onClose={() => setShowHistory(false)} />
        )}
      </div>
    );
  }

  const todayDateStr = fmtIsoDate(new Date());
  const hasReadingToday = latest?.reading_datetime && fmtIsoDate(latest.reading_datetime) === todayDateStr;

  return (
    <div
      ref={rowRef}
      className={cn(
        'instrument-housing p-4 space-y-3 transition-all border border-border/80 rounded-2xl mb-3 shadow-xs',
        pulsing ? 'ring-2 ring-accent ring-inset' : '',
      )}
      data-testid={`product-meter-row-${meter.id}`}
    >
      {/* Row 1: Name + Prioritized MetaStrip | compact date picker */}
      <div className="flex items-start justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 flex-wrap min-w-0 flex-1">
          <AssetLink kind="product" plantId={plantId} id={meter.id} name={meter.name} className="text-sm font-bold text-foreground break-words" />
          <MetaStrip
            primary={
              (() => {
                const fresh = lastReadingFreshness(latest?.reading_datetime);
                return (
                  <StatusPill tone={fresh.tone}>
                    <CalendarClock className="h-3 w-3" />
                    {fresh.label}
                  </StatusPill>
                );
              })()
            }
            alerts={[
              !hasReadingToday && {
                tone: 'warn',
                icon: MessageCircleOff,
                label: gapReason ? reasonCategoryLabel(gapReason.reason_category) : 'Log gap reason',
                onClick: () => setGapDialogOpen(true),
                testId: `product-gap-reason-btn-${meter.id}`,
              },
              latest?.is_estimated && {
                tone: 'warn',
                label: 'Estimated',
                title: 'Auto-backfilled reading — no manual operator entry on file.',
              },
              latest?.norm_status === 'pending_review' && {
                tone: 'warn',
                label: 'Pending review',
                title: canReview
                  ? 'This reading is flagged and awaiting review in Data Corrections.'
                  : 'This reading is flagged and awaiting review by a Manager or Data Analyst.',
                // Pending tab, not Inbox: Inbox lists norm_status = 'normal' readings
                // with a negative volume, so a pending_review reading is never in it.
                onClick: canReview ? () => navigate('/data-corrections?tab=pending') : undefined,
              },
              productionVolume != null && {
                tone: productionVolume < 0 ? 'danger' : 'primary',
                label: `Δ ${fmtNum(productionVolume, 2)} m³`,
              },
              !!editingId && {
                tone: 'primary',
                label: 'Editing',
              },
            ].filter(Boolean)}
            maxVisible={4}
          />
        </div>

        <label className="shrink-0 cursor-pointer relative">
          <span
            role="presentation"
            className="inline-flex items-center gap-1.5 text-2xs text-muted-foreground bg-muted border border-border/70 rounded-full px-3 py-1 font-mono-num whitespace-nowrap hover:bg-muted/80 hover:text-foreground transition-colors"
            onClick={(e) => {
              e.preventDefault();
              const el = dtInputRef.current;
              if (!el) return;
              if (typeof el.showPicker === 'function') {
                try { el.showPicker(); } catch { el.focus(); }
              } else {
                el.focus();
              }
            }}
          >
            {customDt ? new Date(customDt).toLocaleString([], { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—'}
            <CalendarClock className="h-3 w-3 shrink-0 opacity-70" />
          </span>
          <Input ref={dtInputRef} type="datetime-local" value={customDt}
            onChange={e => setCustomDt(e.target.value)}
            className="peer absolute inset-0 opacity-0 w-full h-full pointer-events-none"
            title="Reading date & time" />
        </label>
      </div>

      <div className="recessed-glass p-2.5 sm:p-3 flex items-center justify-between gap-2 flex-wrap">
        <div className="text-xs text-muted-foreground">
          prev: <span className="font-mono-num font-semibold text-foreground">{previous == null ? '—' : fmtNum(previous, 2)}</span>
          {productionVolume != null && (
            <>
              {' · '}
              <span className={cn('font-mono-num font-semibold', productionVolume < 0 ? 'text-destructive' : 'text-primary')}>{fmtNum(productionVolume, 2)} m³</span>
              {' produced'}
            </>
          )}
        </div>
      </div>

      {isMobile ? (
        <div className="space-y-2.5">
          <OdometerRollerInput
            value={reading}
            onChange={changeMeter}
            alertState="neutral"
            disabled={saving}
            testId={`product-meter-input-${meter.id}`}
          />
          <div className="flex items-center gap-2">
            <Button
              onClick={save}
              disabled={saving || !readingChanged || (showAnomalyBanner && anomalyRemarkRequired) || (!!editingId && !isReasonComplete(editReason, editCustomReason))}
              className={cn(
                'flex-1 h-11 rounded-full text-sm font-semibold shadow-sm transition-all',
                readingChanged
                  ? 'bg-primary hover:bg-primary/90 active:scale-[0.98] text-primary-foreground'
                  : 'bg-muted text-muted-foreground/60 border border-border/40 hover:bg-muted cursor-not-allowed',
              )}
              data-testid={`product-meter-save-${meter.id}`}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : editingId ? 'Update reading' : 'Save reading'}
            </Button>
            <ControlCluster
              actions={[
                latest && !editingId && canSelfEdit && {
                  icon: Pencil,
                  title: `Edit last reading (${fmtNum(latest.current_reading)})`,
                  onClick: onStartEdit,
                },
                editingId && {
                  icon: X,
                  title: 'Cancel edit',
                  variant: 'danger',
                  onClick: onCancelEdit,
                },
                canEdit && {
                  icon: History,
                  title: 'View history',
                  onClick: () => setShowHistory(true),
                },
                isLocked && latest && !editingId && {
                  icon: Lock,
                  label: 'Locked',
                  title: 'Reading approved by supervisor — locked from editing',
                  variant: 'danger',
                  disabled: true,
                  onClick: () => {},
                },
                latest && !editingId && canRequest && {
                  icon: SquarePen,
                  label: 'Fix',
                  title: 'Entry is older than 2 hours — submit a correction request for supervisor review',
                  variant: 'warn',
                  onClick: handleCorrectionRequest,
                },
              ]}
            />
          </div>
          {editingId && (
            <CorrectionReasonField
              reason={editReason} onReasonChange={setEditReason}
              customReason={editCustomReason} onCustomReasonChange={setEditCustomReason}
              label="Reason for this edit"
            />
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <div className="relative flex-1 min-w-0">
            <Gauge className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-primary pointer-events-none" />
            <Input
              type="number" step="any" inputMode="decimal"
              value={reading}
              onChange={(e) => { changeMeter(e.target.value); setShowAnomalyBanner(false); }}
              placeholder="Product Reading"
              className="h-11 pl-9 w-full rounded-xl border-primary/30 focus-visible:ring-primary bg-primary-soft/30 font-mono-num font-medium"
              data-testid={`product-meter-input-${meter.id}`}
            />
          </div>
          <Button
            onClick={save}
            disabled={saving || !readingChanged || (showAnomalyBanner && anomalyRemarkRequired) || (!!editingId && !isReasonComplete(editReason, editCustomReason))}
            className={cn(
              'h-11 px-6 rounded-full text-sm font-semibold shrink-0 shadow-sm transition-all',
              readingChanged
                ? 'bg-primary hover:bg-primary/90 active:scale-[0.98] text-primary-foreground'
                : 'bg-muted text-muted-foreground/60 border border-border/40 hover:bg-muted cursor-not-allowed',
            )}
            data-testid={`product-meter-save-${meter.id}`}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : editingId ? 'Update reading' : 'Save reading'}
          </Button>
          <ControlCluster
            actions={[
              latest && !editingId && canSelfEdit && {
                icon: Pencil,
                title: `Edit last reading (${fmtNum(latest.current_reading)})`,
                onClick: onStartEdit,
              },
              editingId && {
                icon: X,
                title: 'Cancel edit',
                variant: 'danger',
                onClick: onCancelEdit,
              },
              canEdit && {
                icon: History,
                title: 'View history',
                onClick: () => setShowHistory(true),
              },
              isLocked && latest && !editingId && {
                icon: Lock,
                label: 'Locked',
                title: 'Reading approved by supervisor — locked from editing',
                variant: 'danger',
                disabled: true,
                onClick: () => {},
              },
              latest && !editingId && canRequest && {
                icon: SquarePen,
                label: 'Fix',
                title: 'Entry is older than 2 hours — submit a correction request for supervisor review',
                variant: 'warn',
                onClick: handleCorrectionRequest,
              },
            ]}
          />
        </div>
        {editingId && (
          <CorrectionReasonField
            reason={editReason} onReasonChange={setEditReason}
            customReason={editCustomReason} onCustomReasonChange={setEditCustomReason}
            label="Reason for this edit"
          />
        )}
        </div>
      )}

      <label className="flex items-center gap-1.5 text-2xs text-muted-foreground cursor-pointer select-none">
        <Checkbox
          checked={!!meterReplacePending}
          onCheckedChange={(v) => {
            if (v === true) setShowReplaceMeter(true);
            else setMeterReplacePending(null);
          }}
        />
        Meter replaced
        {meterReplacePending && <span className="text-primary font-medium">— logged</span>}
      </label>

      {productionVolume != null && productionVolume < 0 && (
        <div className="flex flex-col gap-1 text-xs bg-warn-soft border border-warn px-3 py-2 rounded-lg">
          <span className="flex items-center gap-1.5 font-semibold text-warn">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            Verify before saving
          </span>
          <span className="text-warn pl-5">
            Reading is below the previous value — possible meter rollback or data entry error.
            If the meter was replaced, check "Meter replaced" above instead.
          </span>
        </div>
      )}

      {productionVolume != null && productionVolume >= 0 && highVol && (showAnomalyBanner || anomalyRemark.trim().length > 0) && (
        <AnomalyRemarkBanner
          result={deviationProduct}
          label={meter.name}
          unit="m3/hr"
          windowDays={10}
          remark={anomalyRemark}
          onRemarkChange={setAnomalyRemark}
        />
      )}

      {showHistory && (
        <ProductMeterHistoryDialog
          meter={meter}
          plantId={plantId}
          onClose={() => setShowHistory(false)}
        />
      )}

      {showReplaceMeter && (
        <ReplaceMeterDialog
          kind="product"
          assetId={meter.id}
          plantId={plantId}
          oldSerial={meter.meter_serial}
          onSuccess={(info) => {
            setMeterReplacePending(info ?? { newInitialReading: null, replacementId: null });
            if (info?.newInitialReading != null && (reading === '' || reading === previous?.toFixed(2))) {
              setReading(String(info.newInitialReading));
            }
          }}
          onClose={() => setShowReplaceMeter(false)}
        />
      )}

      <ReasonDialog
        open={gapDialogOpen}
        onOpenChange={setGapDialogOpen}
        title={`No reading today for "${meter.name}" — why?`}
        description="This explains the gap in Data Summary for today. If a reading comes in later today, it takes priority over this note."
        confirmLabel="Log reason"
        busy={gapSaving}
        onConfirm={async (category, detail) => {
          setGapSaving(true);
          const { error } = await supabase.from('reading_gap_reasons' as any).upsert(
            [{
              entity_type: 'product', entity_id: meter.id, plant_id: plantId,
              gap_date: todayDateStr, reason_category: category, reason_detail: detail || null,
              meter_key: '', logged_by: userId ?? null,
            }] as any,
            { onConflict: 'entity_type,entity_id,gap_date,meter_key' },
          );
          setGapSaving(false);
          if (error) { toast.error(friendlyError(error)); return; }
          toast.success(`${meter.name}: reason logged`);
          setGapDialogOpen(false);
          onGapReasonSaved?.();
        }}
      />

      {correctionTarget && (
        <CorrectionRequestDialog
          target={correctionTarget}
          onClose={() => setCorrectionTarget(null)}
          onSubmitted={() => { setCorrectionTarget(null); onSaved(); }}
        />
      )}
    </div>
  );
}

export { ProductMeterRow };
