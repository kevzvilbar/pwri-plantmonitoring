import { toast } from 'sonner';
import { Card } from '@/components/ui/card';
import { evaluateROMeterSpike } from '@/lib/roReadingGuards';
import { cn } from '@/lib/utils';
import { WaterMeterSection } from './WaterMeterSection';
import { PressureRow } from './PressureRow';
import { EMFlowRow } from './EMFlowRow';
import { TDSRow } from './TDSRow';
import { PHRow } from './PHRow';
import { ProductQualityRow } from './ProductQualityRow';
import { PowerMeterSection } from './PowerMeterSection';
import { RemarksSection } from './RemarksSection';
import { RO_FIELD_LABELS } from '../../types';

export interface RoVesselSectionProps {
  showQuality?: boolean;
  qualityTime?: string;
  powerRecorded?: boolean;
  powerMinutes?: number | null;
  forceOpenQuality?: boolean;
  forceOpenPower?: boolean;
  pretreatment?: React.ReactNode;
  train: any;
  showFeedMeter: boolean;
  showPermeateMeter: boolean;
  showRejectMeter: boolean;
  showPowerMeter: boolean;
  isSharedPowerMeter: boolean;
  sharedPowerGroup: string | null;
  siblingTrains: any[];
  roValues: Record<string, string>;
  onFieldChange: (key: string) => { value: string; onChange: (e: any) => void };
  autoDurationMin: number | null;
  prevFeedMeter: number | null;
  prevPermMeter: number | null;
  prevRejMeter: number | null;
  feedNegWarn: boolean;
  permNegWarn: boolean;
  rejNegWarn: boolean;
  feedSpike: ReturnType<typeof evaluateROMeterSpike> | null;
  permSpike: ReturnType<typeof evaluateROMeterSpike> | null;
  rejSpike: ReturnType<typeof evaluateROMeterSpike> | null;
  feedNeedsRemark: boolean;
  permNeedsRemark: boolean;
  rejNeedsRemark: boolean;
  anomalyRemarkFeed: string;
  setAnomalyRemarkFeed: (v: string) => void;
  anomalyRemarkPerm: string;
  setAnomalyRemarkPerm: (v: string) => void;
  anomalyRemarkRej: string;
  setAnomalyRemarkRej: (v: string) => void;
  feedInferred: boolean;
  permInferred: boolean;
  rejInferred: boolean;
  effFeedFlow: number | null;
  effPermFlow: number | null;
  effRejFlow: number | null;
  permVol: number | null;
  rejVol: number | null;
  feedVol: number | null;
  feedFlowMeter: number | null;
  permFlowMeter: number | null;
  rejFlowMeter: number | null;
  recovery: number | null;
  recWarn: boolean;
  dp: number | null;
  dpAlert: boolean;
  pwrDelta: number | null;
  pwrKw: number | null;
  secEnergy: number | null;
  prevPowerMeter: number | null;
  productionLabel: string;
  remarks: string;
  setRemarks: (v: string) => void;
  meterCfg: {
    ro_quality_frequency?: 'hourly' | 'shift';
    ro_power_frequency?: 'hourly' | 'daily';
    ro_production_source?: string;
    permeate_is_production?: boolean;
  };
  emEntered: number;
  emFeedInferred: boolean;
  emPermInferred: boolean;
  emRejInferred: boolean;
  phWarn: boolean;
  rejection: number | null;
  saltPassage: number | null;
  feedIsEM: boolean;
  permIsEM: boolean;
  rejIsEM: boolean;
  roReasonNeeded: boolean;
  setRoReasonNeeded: (v: boolean) => void;
  roEntryReasons: Record<string, { reason: string; custom: string }>;
  setRoEntryReasons: (v: Record<string, { reason: string; custom: string }> | ((prev: Record<string, { reason: string; custom: string }>) => Record<string, { reason: string; custom: string }>)) => void;
}

export function RoVesselSection({
  showQuality = true, qualityTime, powerRecorded, powerMinutes, forceOpenQuality, forceOpenPower, pretreatment,
  train,
  showFeedMeter,
  showPermeateMeter,
  showRejectMeter,
  showPowerMeter,
  isSharedPowerMeter,
  sharedPowerGroup,
  siblingTrains,
  roValues,
  onFieldChange,
  autoDurationMin,
  prevFeedMeter,
  prevPermMeter,
  prevRejMeter,
  feedNegWarn,
  permNegWarn,
  rejNegWarn,
  feedSpike,
  permSpike,
  rejSpike,
  feedNeedsRemark,
  permNeedsRemark,
  rejNeedsRemark,
  anomalyRemarkFeed,
  setAnomalyRemarkFeed,
  anomalyRemarkPerm,
  setAnomalyRemarkPerm,
  anomalyRemarkRej,
  setAnomalyRemarkRej,
  feedInferred,
  permInferred,
  rejInferred,
  effFeedFlow,
  effPermFlow,
  effRejFlow,
  permVol,
  rejVol,
  feedVol,
  feedFlowMeter,
  permFlowMeter,
  rejFlowMeter,
  recovery,
  recWarn,
  dp,
  dpAlert,
  pwrDelta,
  pwrKw,
  secEnergy,
  prevPowerMeter,
  productionLabel,
  remarks,
  setRemarks,
  meterCfg,
  emEntered,
  emFeedInferred,
  emPermInferred,
  emRejInferred,
  phWarn,
  rejection,
  saltPassage,
  feedIsEM,
  permIsEM,
  rejIsEM,
  roReasonNeeded,
  setRoReasonNeeded,
  roEntryReasons,
  setRoEntryReasons,
}: RoVesselSectionProps) {
  const f = (k: string) => onFieldChange(k);
  const activeMeters = [showFeedMeter, showPermeateMeter, showRejectMeter].filter(Boolean).length;
  const meterGridClass = activeMeters === 3 ? 'grid-cols-3' : activeMeters === 2 ? 'grid-cols-2' : 'grid-cols-1';

  const updateRoReason = (key: string, reason: string) => {
    setRoEntryReasons((prev) => ({
      ...prev,
      [key]: { reason, custom: reason === 'Other' ? (prev[key]?.custom || '') : '' },
    }));
  };

  const updateRoCustomReason = (key: string, custom: string) => {
    setRoEntryReasons((prev) => ({
      ...prev,
      [key]: { reason: prev[key]?.reason || 'Other', custom },
    }));
  };

  const onApplyAllRoReasons = (sourceKey: string) => {
    const cur = roEntryReasons[sourceKey];
    if (!cur?.reason) {
      toast.error(`Select a reason for ${RO_FIELD_LABELS[sourceKey] || sourceKey} first before applying to all.`);
      return;
    }
    const next = { ...roEntryReasons };
    const incompleteKeys: string[] = [];
    if (showFeedMeter && !roValues.feed_meter_curr) incompleteKeys.push('feed_meter');
    if (showPermeateMeter && !roValues.permeate_meter_curr) incompleteKeys.push('permeate_meter');
    if (showRejectMeter && !roValues.reject_meter_curr) incompleteKeys.push('reject_meter');
    if (!roValues.suction_pressure_psi) incompleteKeys.push('suction_pressure_psi');
    if (!roValues.feed_pressure_psi) incompleteKeys.push('feed_pressure_psi');
    if (!roValues.reject_pressure_psi) incompleteKeys.push('reject_pressure_psi');
    if (showFeedMeter && feedIsEM && !emFeedInferred && !roValues.feed_flow) incompleteKeys.push('feed_flow');
    if (showPermeateMeter && permIsEM && !emPermInferred && !roValues.permeate_flow) incompleteKeys.push('permeate_flow');
    if (showRejectMeter && rejIsEM && !emRejInferred && !roValues.reject_flow) incompleteKeys.push('reject_flow');
    if (!roValues.feed_tds) incompleteKeys.push('feed_tds');
    if (!roValues.permeate_tds) incompleteKeys.push('permeate_tds');
    if (!roValues.reject_tds) incompleteKeys.push('reject_tds');
    if (meterCfg.ro_quality_frequency === 'hourly') {
      if (!roValues.feed_ph) incompleteKeys.push('feed_ph');
      if (!roValues.permeate_ph) incompleteKeys.push('permeate_ph');
      if (!roValues.reject_ph) incompleteKeys.push('reject_ph');
      if (!roValues.turbidity_ntu) incompleteKeys.push('turbidity_ntu');
      if (!roValues.temperature_c) incompleteKeys.push('temperature_c');
    }

    incompleteKeys.forEach((k) => {
      next[k] = { ...cur };
    });
    setRoEntryReasons(next);
    toast.success('Applied reason to all incomplete RO entries.');
  };

  return (
    <>
      <Card id="ro-hourly" className="p-4 space-y-4">
        <h4 className="text-xs font-semibold uppercase text-muted-foreground tracking-wider">Hourly RO readings</h4>

        <div className={cn('meter-headings grid gap-2', meterGridClass)}>
          {showFeedMeter && (
            <div className="border-b pb-2">
              <span className="text-xs font-semibold text-foreground">Feed</span>
            </div>
          )}
          {showPermeateMeter && (
            <div className="border-b pb-2">
              <span className="text-xs font-semibold text-foreground">{productionLabel}</span>
            </div>
          )}
          {showRejectMeter && (
            <div className="border-b pb-2">
              <span className="text-xs font-semibold text-muted-foreground">Reject</span>
            </div>
          )}
        </div>

        <WaterMeterSection
          showFeedMeter={showFeedMeter}
          showPermeateMeter={showPermeateMeter}
          showRejectMeter={showRejectMeter}
          f={f}
          autoDurationMin={autoDurationMin}
          prevFeedMeter={prevFeedMeter}
          feedMeterCurr={roValues.feed_meter_curr}
          feedNegWarn={feedNegWarn}
          feedSpike={feedSpike}
          feedNeedsRemark={feedNeedsRemark}
          anomalyRemarkFeed={anomalyRemarkFeed}
          setAnomalyRemarkFeed={setAnomalyRemarkFeed}
          feedInferred={feedInferred}
          feedVol={feedVol}
          feedFlowMeter={feedFlowMeter}
          prevPermMeter={prevPermMeter}
          permMeterCurr={roValues.permeate_meter_curr}
          permNegWarn={permNegWarn}
          permSpike={permSpike}
          permNeedsRemark={permNeedsRemark}
          anomalyRemarkPerm={anomalyRemarkPerm}
          setAnomalyRemarkPerm={setAnomalyRemarkPerm}
          permInferred={permInferred}
          permVol={permVol}
          permFlowMeter={permFlowMeter}
          meterCfg={meterCfg}
          prevRejMeter={prevRejMeter}
          rejMeterCurr={roValues.reject_meter_curr}
          rejNegWarn={rejNegWarn}
          rejSpike={rejSpike}
          rejNeedsRemark={rejNeedsRemark}
          anomalyRemarkRej={anomalyRemarkRej}
          setAnomalyRemarkRej={setAnomalyRemarkRej}
          rejInferred={rejInferred}
          rejVol={rejVol}
          rejFlowMeter={rejFlowMeter}
          roReasonNeeded={roReasonNeeded}
          roEntryReasons={roEntryReasons}
          onReasonChange={updateRoReason}
          onCustomReasonChange={updateRoCustomReason}
          onApplyAll={onApplyAllRoReasons}
        />

        <PressureRow
          f={f}
          dp={dp}
          dpAlert={dpAlert}
          roReasonNeeded={roReasonNeeded}
          roEntryReasons={roEntryReasons}
          onReasonChange={updateRoReason}
          onCustomReasonChange={updateRoCustomReason}
          onApplyAll={onApplyAllRoReasons}
        />
        <EMFlowRow
          showFeedMeter={showFeedMeter}
          showPermeateMeter={showPermeateMeter}
          showRejectMeter={showRejectMeter}
          f={f}
          emEntered={emEntered}
          emFeedInferred={emFeedInferred}
          emPermInferred={emPermInferred}
          emRejInferred={emRejInferred}
          effFeedFlow={effFeedFlow}
          effPermFlow={effPermFlow}
          effRejFlow={effRejFlow}
          feedFlowMeter={feedFlowMeter}
          permFlowMeter={permFlowMeter}
          rejFlowMeter={rejFlowMeter}
          recovery={recovery}
          recWarn={recWarn}
          meterCfg={meterCfg}
          feedIsEM={feedIsEM}
          permIsEM={permIsEM}
          rejIsEM={rejIsEM}
          roReasonNeeded={roReasonNeeded}
          roEntryReasons={roEntryReasons}
          onReasonChange={updateRoReason}
          onCustomReasonChange={updateRoCustomReason}
          onApplyAll={onApplyAllRoReasons}
        />
        <TDSRow
          f={f}
          rejection={rejection}
          saltPassage={saltPassage}
          roReasonNeeded={roReasonNeeded}
          roEntryReasons={roEntryReasons}
          onReasonChange={updateRoReason}
          onCustomReasonChange={updateRoCustomReason}
          onApplyAll={onApplyAllRoReasons}
        />
      </Card>
      {pretreatment}
      {showQuality && <details
        id="shift-check"
        className="round-check"
        open={meterCfg.ro_quality_frequency === 'hourly' || forceOpenQuality ? true : undefined}
      >
        <summary>
          {meterCfg.ro_quality_frequency === 'hourly' ? 'Hourly quality' : 'Optional: Shift quality (pH, Temp, NTU)'}{' '}
          <span>
            {qualityTime
              ? 'Recorded at ' + qualityTime
              : meterCfg.ro_quality_frequency === 'hourly'
              ? 'Due this hour'
              : 'Log here or via + Shift quality'}
          </span>
        </summary>
        <PHRow
          f={f}
          phWarn={phWarn}
          roReasonNeeded={roReasonNeeded}
          roEntryReasons={roEntryReasons}
          onReasonChange={updateRoReason}
          onCustomReasonChange={updateRoCustomReason}
          onApplyAll={onApplyAllRoReasons}
        />
        <ProductQualityRow
          f={f}
          roReasonNeeded={roReasonNeeded}
          roEntryReasons={roEntryReasons}
          onReasonChange={updateRoReason}
          onCustomReasonChange={updateRoCustomReason}
          onApplyAll={onApplyAllRoReasons}
        />
      </details>}

      {showPowerMeter && (
        <details
          id="daily-power"
          className="round-check"
          open={meterCfg.ro_power_frequency === 'hourly' || forceOpenPower ? true : undefined}
        >
          <summary>
            {meterCfg.ro_power_frequency === 'hourly' ? 'Hourly power' : 'Optional: Daily power meter (kWh)'}{' '}
            <span>
              {powerRecorded
                ? 'Recorded today'
                : meterCfg.ro_power_frequency === 'hourly'
                ? 'Due this hour'
                : 'Log here or via + Power meter'}
            </span>
          </summary>
          <PowerMeterSection
            autoDurationMin={powerMinutes ?? null}
            isSharedPowerMeter={isSharedPowerMeter}
            sharedPowerGroup={sharedPowerGroup}
            siblingTrains={siblingTrains}
            f={f}
            prevPowerMeter={prevPowerMeter}
            pwrDelta={pwrDelta}
            pwrKw={pwrKw}
            secEnergy={secEnergy}
          />
        </details>
      )}


      <RemarksSection remarks={remarks} setRemarks={setRemarks} />
    </>
  );
}
