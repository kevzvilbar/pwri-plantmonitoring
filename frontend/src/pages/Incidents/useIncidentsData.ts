import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { usePlantStore } from '@/store/plantStore';
import { useVisiblePlants } from '@/hooks/useVisiblePlants';

export const CLOSE_INITIAL = { root_cause: '', corrective_action: '', preventive_measures: '' };

export function useIncidentScope() {
  const selectedPlantId = usePlantStore(s => s.selectedPlantId);
  const { plants, isLoading } = useVisiblePlants();
  const visible = plants.filter(p => !selectedPlantId || p.id === selectedPlantId);
  return { selectedPlantId, plants: visible, plantIds: visible.map(p => p.id), isLoading };
}

export function useIncidentsData() {
  const scope = useIncidentScope();
  const { plantIds } = scope;
  const { data: openIncidents = [], isError, refetch } = useQuery({
    queryKey: ['incidents-open-count', plantIds],
    enabled: plantIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from('incidents').select('id,severity,status')
        .in('status', ['Open', 'InProgress']).in('plant_id', plantIds);
      if (error) throw error;
      return data ?? [];
    },
  });
  return { ...scope, openIncidents, isError, refetch };
}
