import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useIsMobile } from '@/hooks/use-mobile';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useDraft } from '@/hooks/useDraft';
import { CorrectionRequestDialog } from '@/components/CorrectionRequestDialog';
import type { CorrectionTarget } from '@/components/CorrectionRequestDialog';
import { useAuth } from '@/hooks/useAuth';
import { useAppStore } from '@/store/appStore';
import { usePlants } from '@/hooks/usePlants';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { StatusPill } from '@/components/StatusPill';
import { fmtNum, getCurrentPosition, isOffLocation, ALERTS } from '@/lib/calculations';
import { fmtSaveToast } from '@/lib/format';
import { findExistingReading } from '@/lib/duplicateCheck';
import { downloadCSV } from '@/lib/csv';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { MapPin, Pencil, X, Droplet, Zap, Upload, Download, FileText, AlertCircle, Loader2, History, Gauge, FlaskConical, Keyboard } from 'lucide-react';

// Generated from Operations.tsx — do not add logic here
// Provides constants, utility functions, and hooks shared across all Operations tabs

// High-voltage transmission tower icon — matches Plants.tsx grid icon exactly.
// Icon-audit fix: this used to be its own copy of the SVG (byte-identical to
// the one in pages/plants/shared.tsx). Both now re-export the single
// canonical definition in components/icons/water-icons.tsx instead of
// maintaining separate copies that can silently drift apart.
export { GridPylonIcon } from '@/components/icons/water-icons';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';

// Wells keep a fixed default limit; locators use per-plant configurable limit from Plant Configuration.
export const WELL_MAX_READINGS_PER_DAY = 3;

// NOTE: READING_COOLDOWN_MINUTES and SPIKE_MULTIPLIER used to be re-exported
// from here too, alongside GridPylonIcon above. They were dead beyond their
// own import statement in every one of the 5 files that imported them (see
// the "Reading guard helpers" note just below) — the real, used constants
// are LOCATOR_COOLDOWN_MINUTES and SPIKE_MULTIPLIER in lib/readingGuards.ts.
// Removed 2026-08-07 while fixing the flow-rate spike check (see
// flowRateGuards.ts) rather than leave a second, unused, same-named 2.0
// sitting here for someone to import from the wrong place by mistake.

// ─── Shared Dashboard invalidator ────────────────────────────────────────────
// Called after every successful save/import in any Operations sub-form so that
// the Dashboard stat cards, NRW, PV ratio, and TrendChart series all refresh
// immediately — no page reload or 60-second poll wait required.
// The broad qc.invalidateQueries() at the end is a safety-net for any mounted
// queries not listed here (e.g. new keys added in future features).
import type { QueryClient } from '@tanstack/react-query';
// ─── Hybrid Strategy: delta cache invalidation ────────────────────────────────
// After every mutating operation (insert / update / delete / import) we flush the
// in-memory deltaCache for the affected entity IDs so the next render recomputes
// deltas from raw DB rows rather than serving a stale cached value.
// The cache is populated lazily on the next Dashboard/TrendChart render via
// hydrateFromStoredDeltas or the computePivotFromReadings fallback path.
import { flushDeltaCache } from '@/lib/deltaCache';

// ─── Reading guard helpers (inlined — no external dependency) ────────────────
// These mirror the DB trigger logic (fn_locator_reading_integrity) so the UI
// gives immediate feedback before the Supabase round-trip.

// NOTE: ReadingGuardResult and evaluateReadingGuard were previously duplicated
// here as private (non-exported) copies. They were never called from within
// this file and were never exported, making them completely dead code. The
// canonical implementations live in lib/readingGuards.ts (GuardResult type,
// exported evaluateReadingGuard) — that is what LocatorSection and WellSection
// import. Removed here to close the dead-code gap (Section 4 testing priority
// item 3 — "collapse its two duplicate copies into one shared module").

export function formatCooldown(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h} hr ${m} min` : `${h} hr`;
}

// ─── Typed dashboard invalidators ────────────────────────────────────────────
// Each function only invalidates the query keys that its reading type affects.
// A locator save should not trigger a well/RO/power refetch — that is pure waste.
// The nuclear qc.invalidateQueries() has been REMOVED from all paths.
// If a new query key goes stale after a save, add it to the correct typed
// function below rather than restoring the broadcast.

/** After a locator reading is saved. */
export function invalidateLocatorDash(qc: QueryClient, entityIds?: string[]) {
  qc.invalidateQueries({ queryKey: ['shift-round-locator-stats'] });
  qc.invalidateQueries({ queryKey: ['my-shift-summary'] });
  qc.invalidateQueries({ queryKey: ['dash-loc-today'] });
  qc.invalidateQueries({ queryKey: ['dash-loc-yest'] });
  qc.invalidateQueries({ queryKey: ['dash-summary-recent'] });
  qc.invalidateQueries({ queryKey: ['alerts-feed'] });
  qc.invalidateQueries({ queryKey: ['trend-loc'] });
  qc.invalidateQueries({ queryKey: ['trend-loc-ids'] });
  qc.invalidateQueries({ queryKey: ['dsm-cons-readings'] });
  qc.invalidateQueries({ queryKey: ['dsm-locators'] });
  // Bug fix (2026-08-28): LocatorSection's own "today" lookup — the query that
  // decides whether a save UPDATEs today's row or INSERTs a new one — is keyed
  // ['op-loc-recent', plantId] and was never in this list. Its refetchInterval
  // is 30s, so any save immediately followed by another save for the same
  // locator (a completely normal one-visit, multi-field data-entry flow) saw
  // stale ("no reading yet") data, took the INSERT branch again, and hit the
  // uix_locator_one_per_user_per_hour unique-index violation — surfaced to the
  // operator as a false "already saved in the last hour" error even though no
  // duplicate was ever entered. ReadingHistoryDialog.tsx already worked around
  // this locally (see its own extra `op-loc-recent` invalidation on delete/edit)
  // instead of fixing it here, which is where it belongs per the note above.
  qc.invalidateQueries({ queryKey: ['op-loc-recent'] });
  flushDeltaCache(entityIds);
}

/** After a well reading is saved. */
export function invalidateWellDash(qc: QueryClient, entityIds?: string[]) {
  qc.invalidateQueries({ queryKey: ['shift-round-well-stats'] });
  qc.invalidateQueries({ queryKey: ['my-shift-summary'] });
  qc.invalidateQueries({ queryKey: ['dash-wells-today'] });
  qc.invalidateQueries({ queryKey: ['dash-wells-yest'] });
  qc.invalidateQueries({ queryKey: ['dash-summary-recent'] });
  qc.invalidateQueries({ queryKey: ['alerts-feed'] });
  qc.invalidateQueries({ queryKey: ['trend-well'] });
  qc.invalidateQueries({ queryKey: ['dsm-prod-readings'] });
  qc.invalidateQueries({ queryKey: ['blending-volume'] });
  // Bug fix (2026-08-28): same class of bug as invalidateLocatorDash above,
  // for wells. WellSection's ['op-well-recent', plantId] query drives
  // todayByWell / lastToday, which savePower/saveTds/saveNtu/savePressure (and
  // the main save) use to decide INSERT vs UPDATE. Without invalidating it
  // here, a second field saved for the same well within the same ~30s poll
  // window (e.g. entering current reading, then TDS, then pressure, back to
  // back during one well visit) still sees no reading for "today", inserts
  // again, and trips uix_well_one_per_user_per_hour — the "A reading for this
  // well was already saved in the last hour" toast the operator reported,
  // despite genuinely not having entered a duplicate reading.
  qc.invalidateQueries({ queryKey: ['op-well-recent'] });
  flushDeltaCache(entityIds);
}

/** After a product meter reading is saved. */
export function invalidateProductMeterDash(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: ['shift-round-product-stats'] });
  qc.invalidateQueries({ queryKey: ['my-shift-summary'] });
  qc.invalidateQueries({ queryKey: ['dash-product-meters-today'] });
  qc.invalidateQueries({ queryKey: ['dash-product-meters-yest'] });
  qc.invalidateQueries({ queryKey: ['dash-summary-recent'] });
  qc.invalidateQueries({ queryKey: ['trend-product'] });
  qc.invalidateQueries({ queryKey: ['dsm-prod-readings'] });
  qc.invalidateQueries({ queryKey: ['dsm-product-meters'] });
  qc.invalidateQueries({ queryKey: ['dsm-meter-configs'] });
}

/** After a power reading is saved. */
export function invalidatePowerDash(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: ['shift-round-power-stats'] });
  qc.invalidateQueries({ queryKey: ['my-shift-summary'] });
  qc.invalidateQueries({ queryKey: ['dash-power-today'] });
  qc.invalidateQueries({ queryKey: ['dash-power-yest'] });
  qc.invalidateQueries({ queryKey: ['dash-costs-today'] });
  qc.invalidateQueries({ queryKey: ['trend-power'] });
  qc.invalidateQueries({ queryKey: ['trend-cost'] });
  qc.invalidateQueries({ queryKey: ['trend-bill-multipliers'] });
  qc.invalidateQueries({ queryKey: ['trend-power-config'] });
}

/** After an RO train reading is saved. */
export function invalidateRODash(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: ['ro-hour-progress'] });
  qc.invalidateQueries({ queryKey: ['my-shift-summary'] });
  qc.invalidateQueries({ queryKey: ['dash-ro-recent'] });
  qc.invalidateQueries({ queryKey: ['dash-ro-permeate-today'] });
  qc.invalidateQueries({ queryKey: ['dash-ro-permeate-yest'] });
  qc.invalidateQueries({ queryKey: ['dash-all-permeate-today'] });
  qc.invalidateQueries({ queryKey: ['dash-summary-recent'] });
  qc.invalidateQueries({ queryKey: ['trend-ro'] });
  qc.invalidateQueries({ queryKey: ['trend-ro-train-ids'] });
  qc.invalidateQueries({ queryKey: ['dsm-ro-readings'] });
  qc.invalidateQueries({ queryKey: ['dsm-ro-trains'] });
}

/** After a chemical dosing entry is saved. */
export function invalidateChemDash(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: ['dash-chem'] });
  qc.invalidateQueries({ queryKey: ['dash-costs-today'] });
  qc.invalidateQueries({ queryKey: ['trend-cost'] });
}

/**
 * Full invalidation — used only for CSV imports that may touch any table.
 * Does NOT call qc.invalidateQueries() — the targeted keys above are sufficient.
 */
export function invalidateDashboard(qc: QueryClient, entityIds?: string[]) {
  invalidateLocatorDash(qc, entityIds);
  invalidateWellDash(qc, entityIds);
  invalidateProductMeterDash(qc);
  invalidatePowerDash(qc);
  invalidateRODash(qc);
  invalidateChemDash(qc);
  qc.invalidateQueries({ queryKey: ['dash-summary-recent'] });
  qc.invalidateQueries({ queryKey: ['alerts-feed'] });
  // ⚠ DO NOT add qc.invalidateQueries() here — it was the source of egress spike.
}

// ─── Production calculation audit logger ─────────────────────────────────────
// Called from ProductSection.tsx after a product-meter reading is saved with a
// computed production volume. Best-effort: silently ignored if table missing.
export async function logProductionCalc(entry: {
  plant_id: string;
  meter_id: string;
  meter_name: string;
  entry_name: string;
  production_volume: number;
  user_id: string | null;
  timestamp: string;
}) {
  try {
    await supabase.from('production_calc_log' as never).insert([entry as never]);
  } catch { /* silently ignore if table missing */ }
}

// ─── CSV helpers ────────────────────────────────────────────────────────────

// Fix #6 — RFC-4180 compliant CSV parser. Handles quoted fields that contain
// commas, newlines, or escaped double-quotes (""). Plain split(',') breaks on
// values like "Well #1, North" or plant names with commas.

export function useBlendingWells(plantId: string) {
  return useQuery<{ wells: { well_id: string }[] }>({
    queryKey: ['blending-wells', plantId],
    queryFn: async () => {
      // Read directly from the blending_wells Supabase table — the same
      // table Plants → Wells writes to.
      try {
        const { data, error } = await supabase
          .from('blending_wells')
          .select('well_id')
          .eq('plant_id', plantId);
        if (!error && Array.isArray(data)) {
          return { wells: (data as Array<{ well_id: string }>).map((r) => ({ well_id: r.well_id })) };
        }
      } catch {
        // Table may not exist yet
      }

      return { wells: [] };
    },
    enabled: !!plantId,
    retry: false,
  });
}
