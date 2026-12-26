import React, { useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/PageHeader';
import { useAlerts } from './hooks/useAlerts';

import { ControlConsole } from './components/ControlConsole';
import { ActiveAlertsList } from './components/ActiveAlertsList';
import { SystemLogsList } from './components/SystemLogsList';
import { ResolveNoteDialog } from './components/ResolveNoteDialog';
import { ConfirmBulkDialog } from './components/ConfirmBulkDialog';
import { useAlertActorNames } from './hooks/useAlertActorNames';
import { useAuth } from '@/hooks/useAuth';
import { NoPlantsAssigned } from '@/components/NoPlantsAssigned';
import { extractPlantIdFromPath } from './lib/notificationNavigation';
import { usePlantStore } from '@/store/plantStore';

export default function Alerts() {
  const { user } = useAuth();
  const actorNames = useAlertActorNames();
  const {
    navigate,
    activeView,
    setActiveView,
    tierFilter,
    setTierFilter,
    statusFilter,
    setStatusFilter,

    searchQuery,
    setSearchQuery,
    plantAlerts,
    visiblePlants,
    needsAssignment,
    plantNameById,
    filteredPlantAlerts,
    filteredLogs,
    criticalCount,
    warningCount,
    infoCount,
    plantAlertsLength,
    notifsLength,
    markRead,
    markAllRead,
    deleteNotification,
    ackAlert,
    resolveWithNote,
    snoozeMany,
    snoozableIds,
  } = useAlerts();

  const navigateToProblem = (path: string, fallbackPlantId?: string | null) => {
    const targetPlantId = extractPlantIdFromPath(path) ?? fallbackPlantId;
    if (targetPlantId) {
      if (!visiblePlants.some((p) => p.id === targetPlantId)) {
        toast.error('This plant is outside the current selection.');
        return;
      }
      usePlantStore.getState().setSelectedPlantId(targetPlantId);
    }
    navigate(path);
  };

  // ── P3-5: bulk actions confirm, and resolve requires a note (D2) ──────────
  const [bulkAction, setBulkAction] = useState<'acknowledge' | 'snooze' | 'resolve' | null>(null);
  const [resolveTarget, setResolveTarget] = useState<string | null>(null);

  const scopeKey = JSON.stringify(plantAlerts.map((a) => [a.id, a.plantId]));
  const [confirmedScope, setConfirmedScope] = useState('');
  const openBulk = (action: 'acknowledge' | 'snooze' | 'resolve') => {
    setConfirmedScope(scopeKey);
    setBulkAction(action);
  };
  function scopeChanged() {
    if (confirmedScope === scopeKey) return false;
    toast.error('The alert list changed. Review the selection again.');
    setBulkAction(null);
    return true;
  }

  const runBulk = () => {
    if (scopeChanged()) return;
    if (bulkAction === 'acknowledge') {
      plantAlerts.forEach((a) => ackAlert(a.id));
      toast.info(`Acknowledgement requested for ${plantAlerts.length} alerts`);
    } else if (bulkAction === 'snooze') {
      // P3-5: critical alerts are never bulk-snoozed — snoozableIds excludes them.
      snoozeMany(snoozableIds, 60 * 60 * 1000);
      toast.info(`Snooze requested for ${snoozableIds.length} alerts`);
    }
    // 'resolve' is handled through its own note dialog, never here.
    setBulkAction(null);
  };

  return (
    <div className="space-y-3 sm:space-y-5 pb-12">
      <PageHeader
        title="Alerts"
        subtitle={visiblePlants.length === 1 ? visiblePlants[0].name : 'All selected plants'}
      />
      {needsAssignment && <NoPlantsAssigned />}

      <ControlConsole
        activeView={activeView}
        setActiveView={setActiveView}
        tierFilter={tierFilter}
        setTierFilter={setTierFilter}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        plantAlertsLength={plantAlertsLength}
        criticalCount={criticalCount}
        warningCount={warningCount}
        infoCount={infoCount}
        unreadLogsCount={filteredLogs.filter((n) => !n.read).length}
        notifsLength={notifsLength}
        targetCount={plantAlerts.length}
        snoozableCount={snoozableIds.length}
        onSnoozeAll={() => openBulk('snooze')}
        onAcknowledgeAll={() => openBulk('acknowledge')}
        onResolveAll={() => openBulk('resolve')}
        onMarkAllRead={markAllRead}
      />

      <div className="space-y-2.5">
        {activeView === 'active' && (
          <ActiveAlertsList
            filteredPlantAlerts={filteredPlantAlerts}
            plantNameById={plantNameById}
            actorNames={actorNames}
            onNavigate={(path) => navigateToProblem(path)}
            onSnooze={(id, ms) => {
              snoozeMany([id], ms);
              toast.success(`Alert snoozed for ${ms === 3600000 ? '1 hour' : '24 hours'}`);
            }}
            onAcknowledge={(id) => {
              ackAlert(id);
              toast.success('Alert acknowledged');
            }}
            onResolve={(id) => setResolveTarget(id)}
          />
        )}

        {activeView === 'logs' && (
          <SystemLogsList
            filteredLogs={filteredLogs}
            onNavigate={(path) => navigateToProblem(path)}
            onRead={(id) => {
              void markRead(id);
            }}
            onDelete={deleteNotification}
          />
        )}
      </div>

      {/* ── P3-5: confirm + note dialogs ─────────────────────────────────── */}
      <ConfirmBulkDialog
        open={bulkAction === 'acknowledge' || bulkAction === 'snooze'}
        action={bulkAction === 'snooze' ? 'snooze' : 'acknowledge'}
        count={bulkAction === 'snooze' ? snoozableIds.length : plantAlerts.length}
        snoozeLabel="1 hour"
        criticalExcluded={bulkAction === 'snooze' && snoozableIds.length !== plantAlerts.length}
        onOpenChange={(open) => {
          if (!open) setBulkAction(null);
        }}
        onConfirm={runBulk}
      />
      <ResolveNoteDialog
        open={resolveTarget != null || bulkAction === 'resolve'}
        count={resolveTarget ? 1 : plantAlerts.length}
        onOpenChange={(open) => {
          if (!open) {
            setResolveTarget(null);
            setBulkAction(null);
          }
        }}
        onConfirm={(note) => {
          if (!resolveTarget && scopeChanged()) return;
          if (resolveTarget && !filteredPlantAlerts.some((a) => a.id === resolveTarget)) {
            setResolveTarget(null);
            toast.error('This alert is no longer in the selection.');
            return;
          }
          if (resolveTarget) {
            resolveWithNote(resolveTarget, note);
            toast.success('Alert resolved');
          } else {
            plantAlerts.forEach((a) => resolveWithNote(a.id, note));
            toast.info(`Resolution requested for ${plantAlerts.length} alerts`);
          }
          setResolveTarget(null);
          setBulkAction(null);
        }}
      />
    </div>
  );
}
