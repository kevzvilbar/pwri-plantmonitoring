import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  LogOut,
  Search,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth, type Profile } from '@/hooks/useAuth';
import { usePlantStore } from '@/store/plantStore';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Lamp } from '@/components/ui/Lamp';
import {
  getCurrentShift,
  getShiftCycleKey,
  saveShiftConfirmation,
} from '@/lib/shifts';
import {
  endShiftDuty,
  fetchActiveShiftDuty,
  recordShiftDuty,
} from '@/data/mutations/shiftDuty';
import {
  formatOperatorName,
  formatOperatorShortName,
  getOperatorInitials,
} from '@/features/identity/operatorIdentity';
import { useEligiblePlantPeers } from '@/features/identity/useEligiblePlantPeers';
import { cn } from '@/lib/utils';

export type WhoIsLoggingMode = 'switch' | 'confirm_save' | 'handover';

export interface WhoIsLoggingSheetProps {
  open: boolean;
  mode: WhoIsLoggingMode;
  onOpenChange: (open: boolean) => void;
  onModeChange?: (mode: WhoIsLoggingMode) => void;
  onConfirmSave?: () => void;
  onCancelSave?: () => void;
  /** Reserved slot for future server-verified PIN entry (decision D1 Option C). */
  pinSlot?: React.ReactNode;
}

async function logSwitchAudit(payload: {
  plant_id: string;
  from_operator_id: string;
  to_operator_id: string;
  switched_by: string;
}) {
  try {
    const { error } = await supabase
      .from('operator_switch_log' as unknown as 'ro_train_readings')
      .insert(payload as unknown as never);
    if (error) {
      console.warn('[WhoIsLoggingSheet] Audit log write failed:', error);
    }
  } catch (err) {
    console.warn('[WhoIsLoggingSheet] Audit log write failed (offline?):', err);
  }
}

export function WhoIsLoggingSheet({
  open,
  mode,
  onOpenChange,
  onModeChange,
  onConfirmSave,
  onCancelSave,
  pinSlot,
}: WhoIsLoggingSheetProps) {
  const personalLogin = import.meta.env.VITE_GUIZO_PILOT === '1';
  const { user, profile, activeOperator, signOut } = useAuth();
  const queryClient = useQueryClient();
  const selectedPlantId = usePlantStore((s) => s.selectedPlantId);
  const activeOperatorId = usePlantStore((s) => s.activeOperatorId);
  const confirmOperatorIdentity = usePlantStore((s) => s.confirmOperatorIdentity);

  const [searchTerm, setSearchTerm] = useState('');
  const [handoverPickerOpen, setHandoverPickerOpen] = useState(false);
  const [selectedPartnerId, setSelectedPartnerId] = useState<string>('');
  const [busy, setBusy] = useState(false);

  const currentShift = getCurrentShift();
  const cycleKey = getShiftCycleKey();
  const currentOp = activeOperator ?? profile;
  const currentOpId = activeOperatorId ?? user?.id ?? '';
  const isOverride = Boolean(activeOperatorId && activeOperatorId !== user?.id);

  const plantAssignments = useMemo(
    () =>
      profile?.plant_assignments?.length
        ? profile.plant_assignments
        : selectedPlantId
          ? [selectedPlantId]
          : [],
    [profile?.plant_assignments, selectedPlantId],
  );
  const sharedPlant = plantAssignments[0] ?? selectedPlantId ?? '';

  const { data: assignedPeers = [], isLoading: loadingPeers } = useEligiblePlantPeers(
    plantAssignments,
    !personalLogin && open && (mode === 'switch' || mode === 'handover'),
  );

  const peers = personalLogin ? [] : assignedPeers;
  const { data: activeDuty } = useQuery({
    queryKey: ['active-shift-duty', sharedPlant, currentOpId, cycleKey],
    queryFn: () => fetchActiveShiftDuty(sharedPlant, currentOpId, cycleKey),
    enabled: Boolean(!personalLogin && open && mode === 'switch' && sharedPlant && currentOpId),
  });

  const partnerId = activeDuty?.is_dual_duty
    ? activeDuty.operator_id === currentOpId
      ? activeDuty.partner_operator_id
      : activeDuty.operator_id
    : null;
  const activePartner = partnerId ? peers.find((p) => p.id === partnerId) : null;

  const filteredPeers = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return peers;
    return peers.filter((p) => {
      const name = formatOperatorName(p).toLowerCase();
      const un = (p.username ?? '').toLowerCase();
      const des = (p.designation ?? '').toLowerCase();
      return name.includes(term) || un.includes(term) || des.includes(term);
    });
  }, [peers, searchTerm]);

  const handleConfirmCurrent = async () => {
    if (!user) return;
    setBusy(true);
    try {
      const now = new Date();
      const nextCycle = getShiftCycleKey(now);
      confirmOperatorIdentity(activeOperatorId, nextCycle, now.getTime());
      saveShiftConfirmation(user.id, {
        cycleKey: nextCycle,
        operatorId: currentOpId,
        confirmedAt: now.toISOString(),
        confirmedBy: user.email ?? user.id,
      });

      if (sharedPlant && mode === 'handover') {
        try {
          await recordShiftDuty({
            plantId: sharedPlant,
            operatorId: currentOpId,
            partnerOperatorId: selectedPartnerId || null,
            cycleKey: nextCycle,
            confirmedBy: user.id,
          });
          void queryClient.invalidateQueries({ queryKey: ['active-shift-duty'] });
        } catch (err) {
          console.warn('[WhoIsLoggingSheet] recordShiftDuty skipped (offline?):', err);
        }
      }

      if (mode === 'confirm_save') {
        onConfirmSave?.();
      } else {
        const partner = selectedPartnerId ? peers.find((p) => p.id === selectedPartnerId) : null;
        toast.success(
          `Confirmed as ${formatOperatorName(currentOp)}${partner ? ` (paired with ${formatOperatorName(partner)})` : ''} for ${currentShift.name}`,
        );
        setHandoverPickerOpen(false);
        setSelectedPartnerId('');
        onOpenChange(false);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSelectOperator = async (nextOp: Profile) => {
    if (!user) return;
    setBusy(true);
    try {
      const now = new Date();
      const nextCycle = getShiftCycleKey(now);
      const targetPlants = nextOp.plant_assignments ?? [];
      const sessionPlants = profile?.plant_assignments ?? [];
      const plantForLog =
        sessionPlants.find((pid) => targetPlants.includes(pid)) ?? selectedPlantId ?? sharedPlant;

      const isSelf = nextOp.id === user.id;
      confirmOperatorIdentity(isSelf ? null : nextOp.id, nextCycle, now.getTime());
      saveShiftConfirmation(user.id, {
        cycleKey: nextCycle,
        operatorId: nextOp.id,
        confirmedAt: now.toISOString(),
        confirmedBy: user.email ?? user.id,
      });

      if (plantForLog) {
        if (currentOpId && currentOpId !== nextOp.id) {
          void logSwitchAudit({
            plant_id: plantForLog,
            from_operator_id: currentOpId,
            to_operator_id: nextOp.id,
            switched_by: user.id,
          });
        }
        try {
          await recordShiftDuty({
            plantId: plantForLog,
            operatorId: nextOp.id,
            partnerOperatorId: selectedPartnerId || null,
            cycleKey: nextCycle,
            confirmedBy: user.id,
          });
          void queryClient.invalidateQueries({ queryKey: ['active-shift-duty'] });
        } catch (err) {
          console.warn('[WhoIsLoggingSheet] recordShiftDuty skipped (offline?):', err);
        }
      }

      toast.success(
        isSelf
          ? `Now recording as ${formatOperatorName(nextOp)}`
          : `Switched to ${formatOperatorName(nextOp)}`,
      );
      setSearchTerm('');
      setHandoverPickerOpen(false);
      setSelectedPartnerId('');
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  };

  const handlePairPartner = async (partnerIdToPair: string) => {
    if (!sharedPlant || !currentOpId || !user) return;
    try {
      await recordShiftDuty({
        plantId: sharedPlant,
        operatorId: currentOpId,
        partnerOperatorId: partnerIdToPair,
        cycleKey,
        confirmedBy: user.id,
      });
      void queryClient.invalidateQueries({ queryKey: ['active-shift-duty'] });
      void queryClient.invalidateQueries({ queryKey: ['kpi'] });
      const partner = peers.find((p) => p.id === partnerIdToPair);
      toast.success(`Paired on shift with ${partner ? formatOperatorName(partner) : 'partner'}`);
    } catch {
      toast.error('Failed to set shift partner.');
    }
  };

  const handleEndPair = async () => {
    if (!activeDuty || !user) return;
    try {
      await endShiftDuty({ id: activeDuty.id, endedBy: user.id });
      void queryClient.invalidateQueries({ queryKey: ['active-shift-duty'] });
      void queryClient.invalidateQueries({ queryKey: ['kpi'] });
      toast.success('Shift partnership ended.');
    } catch {
      toast.error('Failed to end partnership.');
    }
  };

  const isHandover = mode === 'handover';
  const isConfirmSave = mode === 'confirm_save';
  const showPeerList = mode === 'switch' || (isHandover && handoverPickerOpen);

  const titleText = isConfirmSave
    ? `Saving as ${formatOperatorShortName(currentOp)}`
    : isHandover
      ? 'Shift Handover Verification'
      : "Who's logging?";

  const descriptionText = personalLogin && mode === 'switch'
    ? 'Each pilot operator must sign in with their own account. Sync pending readings before signing out.'
    : isConfirmSave
    ? 'This phone has been idle or the shift changed. Confirm your name so this reading is attributed correctly.'
    : isHandover
      ? 'Confirm who is actively on duty for this shift so readings and KPIs are credited accurately.'
      : 'Operators and Technicians assigned to this plant can switch in one tap. Works offline with cached peers.';

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && isHandover) return;
        if (!nextOpen && isConfirmSave) {
          onCancelSave?.();
          return;
        }
        onOpenChange(nextOpen);
      }}
      className="sm:max-w-md"
      title={
        <span className="flex items-center gap-2">
          <Lamp tone={isOverride ? 'warn' : 'good'} size={8} />
          <span>{titleText}</span>
        </span>
      }
      description={descriptionText}
    >
      <div className="space-y-4 py-1">
        {/* Shift & Active Identity Card */}
        <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground tabular-nums">
              <Clock className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
              <span>{currentShift.name}</span>
              <span className="text-muted-foreground">({currentShift.timeRange})</span>
            </span>
            {isOverride && (
              <span className="inline-flex items-center gap-1 rounded border border-warn/50 bg-warn-soft/40 px-1.5 py-0.5 text-xs font-semibold text-warn-text">
                <UserCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Shared override</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            <Avatar className="h-10 w-10 border border-border shrink-0">
              <AvatarFallback
                className={cn(
                  'text-sm font-semibold',
                  isOverride
                    ? 'bg-warn-soft text-warn-text'
                    : 'bg-primary/15 text-primary',
                )}
              >
                {getOperatorInitials(currentOp)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-foreground">
                {formatOperatorName(currentOp)}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {currentOp?.designation ?? 'Operator'}
                {isOverride && user?.email ? ` · Login: ${user.email}` : ''}
              </p>
            </div>
          </div>
        </div>

        {/* Save-time Confirmation Mode */}
        {isConfirmSave && (
          <div className="flex flex-col gap-2">
            <Button
              type="button"
              disabled={busy}
              onClick={() => void handleConfirmCurrent()}
              className="min-h-11 w-full gap-2 font-semibold"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Yes, save as {formatOperatorShortName(currentOp)}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                if (onModeChange) {
                  onModeChange('switch');
                } else {
                  onCancelSave?.();
                }
              }}
              className="min-h-11 w-full gap-2"
            >
              <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Not me — switch operator</span>
            </Button>
          </div>
        )}

        {/* Handover Primary Choices */}
        {isHandover && !handoverPickerOpen && (
          <div className="space-y-3">
            {peers.filter((p) => p.id !== currentOpId).length > 0 && (
              <div className="space-y-1.5">
                <label
                  htmlFor="who-is-logging-partner"
                  className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
                >
                  <UserPlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Pair with partner (optional)</span>
                </label>
                <select
                  id="who-is-logging-partner"
                  value={selectedPartnerId}
                  onChange={(e) => setSelectedPartnerId(e.target.value)}
                  className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
                >
                  <option value="">Working solo</option>
                  {peers
                    .filter((p) => p.id !== currentOpId)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {formatOperatorName(p)} ({p.designation ?? 'Operator'})
                      </option>
                    ))}
                </select>
              </div>
            )}

            <div className="flex flex-col gap-2">
              <Button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmCurrent()}
                className="min-h-11 w-full gap-2 font-semibold"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Continue as {formatOperatorShortName(currentOp)}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => personalLogin ? void signOut() : setHandoverPickerOpen(true)}
                className="min-h-11 w-full gap-2"
              >
                <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{personalLogin ? 'Sign out for handover' : 'Someone else is taking over'}</span>
              </Button>
            </div>
          </div>
        )}

        {/* Active Partner Controls (Switch Mode) */}
        {!personalLogin && mode === 'switch' && (
          <div className="rounded-lg border border-border bg-card p-3 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-foreground">Pair-duty</span>
              {activePartner ? (
                <span className="rounded bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                  Paired
                </span>
              ) : (
                <span className="text-muted-foreground">Solo</span>
              )}
            </div>
            {activePartner ? (
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-medium text-foreground">
                  {formatOperatorName(activePartner)}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void handleEndPair()}
                  className="min-h-9 text-xs text-danger-text hover:text-danger-text"
                >
                  End pair
                </Button>
              </div>
            ) : peers.filter((p) => p.id !== currentOpId).length > 0 ? (
              <select
                aria-label="Pair with shift partner"
                defaultValue=""
                onChange={(e) => {
                  const val = e.target.value;
                  if (val) {
                    void handlePairPartner(val);
                    e.target.value = '';
                  }
                }}
                className="h-10 w-full rounded-md border border-border bg-background px-3 text-xs text-foreground"
              >
                <option value="">Select partner to pair on this shift…</option>
                {peers
                  .filter((p) => p.id !== currentOpId)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {formatOperatorName(p)} ({p.designation ?? 'Operator'})
                    </option>
                  ))}
              </select>
            ) : null}
          </div>
        )}

        {/* Unified Peer Picker (Operators + Technicians) */}
        {showPeerList && !personalLogin && (
          <div className="space-y-2">
            {peers.length > 5 && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-3 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <Input
                  type="search"
                  placeholder="Search operators & technicians…"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="h-10 pl-9 text-sm"
                />
              </div>
            )}

            <div className="max-h-60 overflow-y-auto divide-y divide-border rounded-lg border border-border bg-card">
              {loadingPeers && peers.length === 0 ? (
                <p className="p-4 text-center text-xs text-muted-foreground">
                  Loading assigned operators &amp; technicians…
                </p>
              ) : filteredPeers.length === 0 ? (
                <p className="p-4 text-center text-xs text-muted-foreground">
                  No eligible Operators or Technicians found for this plant.
                </p>
              ) : (
                filteredPeers.map((peer) => {
                  const isActive = peer.id === currentOpId;
                  const isAccount = peer.id === user?.id;
                  return (
                    <button
                      key={peer.id}
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSelectOperator(peer)}
                      className={cn(
                        'flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left transition-colors cursor-pointer',
                        isActive ? 'bg-primary/10' : 'hover:bg-muted',
                      )}
                    >
                      <Avatar className="h-8 w-8 shrink-0 border border-border">
                        <AvatarFallback
                          className={cn(
                            'text-xs font-semibold',
                            isActive
                              ? 'bg-primary text-primary-foreground'
                              : 'bg-muted text-muted-foreground',
                          )}
                        >
                          {getOperatorInitials(peer)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">
                          {formatOperatorName(peer)}
                          {isAccount && (
                            <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                              (login)
                            </span>
                          )}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {peer.designation ?? 'Operator'}
                        </p>
                      </div>
                      {isActive && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary shrink-0">
                          <Lamp tone="good" size={6} />
                          <span>Active</span>
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>

            {isHandover && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setHandoverPickerOpen(false)}
                className="min-h-9 w-full text-xs text-muted-foreground"
              >
                ← Back
              </Button>
            )}
          </div>
        )}

        {/* Reserved slot for future server-verified PIN check (D1 Option C) */}
        {pinSlot}

        {/* Shared-device sign-out action (handover mode) */}
        {(isHandover || (personalLogin && mode === 'switch')) && (
          <div className="border-t border-border pt-2 flex justify-end">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void signOut()}
              className="min-h-9 gap-1.5 text-xs text-danger-text hover:text-danger-text"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Sign out device</span>
            </Button>
          </div>
        )}
      </div>
    </ResponsiveDialog>
  );
}
