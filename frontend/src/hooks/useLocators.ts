/**
 * useLocators.ts
 *
 * STATUS (Section 9.3, master plan 2026-07-20): hook is fully written and
 * correct, but has zero imports — the refactor that was supposed to replace
 * the duplicate inline Supabase queries in LocatorSection.tsx never happened.
 * Decision needed: wire this in (real dedup value, bigger lift) or delete it.
 *
 * Shared hook — replaces 22 duplicate from('locators') calls across the app.
 * Caches master data for 10 minutes; invalidated when plant changes.
 */
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface Locator {
  id: string;
  name: string;
  plant_id: string;
  address: string | null;
  location_desc: string | null;
  gps_lat: number | null;
  gps_lng: number | null;
  meter_brand: string | null;
  meter_size: string | null;
  meter_serial: string | null;
  meter_installed_date: string | null;
  status: 'Active' | 'Inactive';
  /**
   * Meter is padlocked/sealed or physically disconnected — independent of
   * `status`. See 20260728_locator_lock_status.sql: a locator can be Active
   * AND locked at the same time, and reading entry must stay open in that
   * case so movement while locked can be caught.
   */
  is_locked: boolean;
  is_derived?: boolean | null;
  meter_multiplier: number;
  multiplier_enabled: boolean;
  created_at: string;
  updated_at: string;
}

const LOCATOR_COLUMNS =
  'id, name, plant_id, address, location_desc, gps_lat, gps_lng, meter_brand, meter_size, meter_serial, meter_installed_date, status, is_locked, is_derived, meter_multiplier, multiplier_enabled, created_at, updated_at';

/** Canonical locators fetcher — see fetchWells() for the rationale. */
export async function fetchLocators(ids: string[] | null): Promise<Locator[]> {
  // Explicit column list (matches Locator interface) — avoids select=* egress overhead.
  // If you add a field to the Locator interface, add it here too.
  let q = supabase.from('locators').select(LOCATOR_COLUMNS).order('name');
  if (ids?.length) q = (q as any).in('plant_id', ids);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as unknown as Locator[];
}

const EMPTY_LOCATORS: Locator[] = [];

export function useLocators(plantId?: string | string[]) {
  const ids = plantId
    ? Array.isArray(plantId) ? plantId : [plantId]
    : null;
  // `[]` means "zero plants selected" — resolve to [] without a request instead of
  // falling through to an unscoped fetch of every locator (same rule as useROTrains).
  const isEmptySelection = ids !== null && ids.length === 0;

  return useQuery({
    queryKey: ['locators', ids ?? 'all'],
    queryFn: () => fetchLocators(ids),
    enabled: !isEmptySelection,
    initialData: isEmptySelection ? EMPTY_LOCATORS : undefined,
    staleTime: 30 * 60_000,
  });
}

export function useLocatorsForPlant(plantId: string | undefined) {
  return useLocators(plantId ? [plantId] : undefined);
}
