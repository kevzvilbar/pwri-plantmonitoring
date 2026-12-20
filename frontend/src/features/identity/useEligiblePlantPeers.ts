import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Profile } from '@/hooks/useAuth';
import { ELIGIBLE_OPERATOR_DESIGNATIONS } from './operatorIdentity';

/**
 * Unified peer list for shared-phone switching & shift handover.
 * Includes both active Operators and Technicians assigned to any of the
 * shared device's plants. Persisted via React Query persister for offline use.
 */
export function useEligiblePlantPeers(plantAssignments: string[], enabled: boolean) {
  const key = [...plantAssignments].sort().join(',');

  return useQuery<Profile[]>({
    queryKey: ['eligible-plant-peers', key],
    queryFn: async () => {
      if (plantAssignments.length === 0) return [];

      const { data, error } = await supabase
        .from('user_profiles')
        .select(
          'id, username, first_name, middle_name, last_name, suffix, designation, immediate_head_id, plant_assignments, status, profile_complete, confirmed, updated_at',
        )
        .eq('status', 'Active')
        .in('designation', [...ELIGIBLE_OPERATOR_DESIGNATIONS])
        .overlaps('plant_assignments', plantAssignments)
        .order('first_name');

      if (error) throw error;
      return ((data ?? []) as unknown as Profile[]).sort((a, b) =>
        (a.first_name ?? '').localeCompare(b.first_name ?? ''),
      );
    },
    enabled: enabled && plantAssignments.length > 0,
    staleTime: 5 * 60_000,
  });
}
