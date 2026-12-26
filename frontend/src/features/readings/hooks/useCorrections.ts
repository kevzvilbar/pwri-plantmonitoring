import { usePlantStore } from '@/store/plantStore';
import { useAuth } from '@/hooks/useAuth';
/**
 * data/hooks/useCorrections.ts — React Query wrappers for correction data
 * (roadmap Phase 3). These are the component-facing entry points: they wrap
 * the pure functions in src/data/queries with React Query caching.
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/data/queryKeys';
import { 
  fetchPending, 
  fetchPendingCount,
  fetchCorrectionRequestsCount,
  fetchInboxCount,
  fetchCorrectionInbox,
  fetchCorrectionRequests,
  fetchEditHistory,
  fetchOperatorStats,
  fetchReadingChain,
  approveReading,
  retractReading,
  updateReadingValue,
  markMeterReplacement,
  type SourceTable,
  type FlaggedRow,
  type CorrectionRequest,
  type ChainEntry,
  type OperatorStat,
} from '@/data/queries/corrections';
import { 
  createCorrectionRequest, 
  updateCorrectionRequest, 
  approveCorrectionRequest, 
  rejectCorrectionRequest,
  insertReadingNormalization,
  bulkApproveReadings,
  bulkRetractReadings,
  type CorrectionRequestUpdate,
} from '@/data/mutations/corrections';

function useReviewSelection() {
  const plantId = usePlantStore(s => s.selectedPlantId);
  const { user } = useAuth();
  return { plantId, reviewer: user?.id };
}

/** Pending review readings with count */
export function usePending() {
  const { plantId, reviewer } = useReviewSelection();
  return useQuery({
    queryKey: [...queryKeys.corrections.pending(), reviewer, plantId],
    enabled: Boolean(reviewer),
    queryFn: () => fetchPending(1000, plantId),
    staleTime: 60_000,
  });
}

export function usePendingCount() {
  const { plantId, reviewer } = useReviewSelection();
  return useQuery({
    queryKey: [...queryKeys.corrections.pendingCount(), reviewer, plantId],
    enabled: Boolean(reviewer),
    queryFn: () => fetchPendingCount(plantId),
    staleTime: 60_000,
    refetchInterval: false,
  });
}

/** Correction requests counts */
export function useCorrectionRequestsCount() {
  const { plantId, reviewer } = useReviewSelection();
  return useQuery({
    queryKey: [...queryKeys.corrections.requestsCount(), reviewer, plantId],
    enabled: Boolean(reviewer),
    queryFn: () => fetchCorrectionRequestsCount(plantId),
    staleTime: 60_000,
    refetchInterval: false,
  });
}

export function useInboxCount() {
  const { plantId, reviewer } = useReviewSelection();
  return useQuery({
    queryKey: [...queryKeys.corrections.inboxCount(), reviewer, plantId],
    enabled: Boolean(reviewer),
    queryFn: () => fetchInboxCount(plantId),
    staleTime: 60_000,
    refetchInterval: false,
  });
}

/** Correction inbox */
export function useCorrectionInbox() {
  const { plantId, reviewer } = useReviewSelection();
  return useQuery({
    queryKey: [...queryKeys.corrections.inbox(), reviewer, plantId],
    enabled: Boolean(reviewer),
    queryFn: () => fetchCorrectionInbox(undefined, plantId),
    staleTime: 60_000,
  });
}

/** Correction requests */
export function useCorrectionRequests(status?: 'pending' | 'approved' | 'rejected') {
  const { plantId, reviewer } = useReviewSelection();
  return useQuery({
    queryKey: [...queryKeys.corrections.requests(status), reviewer, plantId],
    enabled: Boolean(reviewer),
    queryFn: () => fetchCorrectionRequests(status, plantId),
    staleTime: 60_000,
  });
}

/** Edit history */
export function useEditHistory(limit = 200) {
  const { plantId, reviewer } = useReviewSelection();
  return useQuery({
    queryKey: [...queryKeys.corrections.editHistory(limit), reviewer, plantId],
    enabled: Boolean(reviewer),
    queryFn: () => fetchEditHistory(limit, plantId),
    staleTime: 60_000,
  });
}

/** Operator stats */
export function useOperatorStats() {
  const { plantId, reviewer } = useReviewSelection();
  return useQuery({
    queryKey: [...queryKeys.corrections.operatorStats(), reviewer, plantId],
    enabled: Boolean(reviewer),
    queryFn: () => fetchOperatorStats(plantId),
    staleTime: 60_000,
  });
}

/** Reading chain */
export function useReadingChain(
  table: 'locator_readings' | 'well_readings' | 'product_meter_readings',
  entityId: string,
  limit = 100
) {
  return useQuery({
    queryKey: queryKeys.corrections.chain(table, entityId, limit),
    queryFn: () => fetchReadingChain(table, entityId, limit),
    enabled: !!entityId,
    staleTime: 60_000,
  });
}

/** Mutations */
export function useApproveReading() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ 
      table, 
      id, 
      reviewerId, 
      note 
    }: { 
      table: SourceTable;
      id: string;
      reviewerId: string;
      note?: string;
    }) => approveReading(table, id, reviewerId, note),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['corrections'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-pending-review-count'] });
    },
  });
}

export function useRetractReading() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ 
      table, 
      id, 
      reviewerId, 
      note 
    }: { 
      table: SourceTable;
      id: string;
      reviewerId: string;
      note?: string;
    }) => retractReading(table, id, reviewerId, note),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['corrections'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-pending-review-count'] });
    },
  });
}

export function useUpdateReadingValue() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ 
      table, 
      id, 
      newValue, 
      editorId, 
      reason 
    }: { 
      table: SourceTable;
      id: string;
      newValue: number;
      editorId: string;
      reason: string;
    }) => updateReadingValue(table, id, newValue, editorId, reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['corrections'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-pending-review-count'] });
    },
  });
}

export function useMarkMeterReplacement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ 
      table, 
      id, 
      editorId 
    }: { 
      table: SourceTable;
      id: string;
      editorId: string;
    }) => markMeterReplacement(table, id, editorId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['corrections'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-pending-review-count'] });
    },
  });
}

export function useCreateCorrectionRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createCorrectionRequest,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['corrections'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-pending-review-count'] });
    },
  });
}

export function useUpdateCorrectionRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, updates }: { id: string; updates: CorrectionRequestUpdate }) => 
      updateCorrectionRequest(id, updates),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['corrections'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-pending-review-count'] });
    },
  });
}

export function useApproveCorrectionRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reviewerId, note }: { id: string; reviewerId: string; note?: string }) => 
      approveCorrectionRequest(id, reviewerId, note),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['corrections'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-pending-review-count'] });
    },
  });
}

export function useRejectCorrectionRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reviewerId, note }: { id: string; reviewerId: string; note?: string }) => 
      rejectCorrectionRequest(id, reviewerId, note),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['corrections'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-pending-review-count'] });
    },
  });
}

export function useInsertReadingNormalization() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: insertReadingNormalization,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.corrections.editHistory(200) });
    },
  });
}

export function useBulkApproveReadings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ 
      table, 
      ids, 
      reviewerId, 
      note 
    }: { 
      table: SourceTable;
      ids: string[];
      reviewerId: string;
      note?: string;
    }) => bulkApproveReadings(table, ids, reviewerId, note),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['corrections'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-pending-review-count'] });
    },
  });
}

export function useBulkRetractReadings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ 
      table, 
      ids, 
      reviewerId, 
      note 
    }: { 
      table: SourceTable;
      ids: string[];
      reviewerId: string;
      note?: string;
    }) => bulkRetractReadings(table, ids, reviewerId, note),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['corrections'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-pending-review-count'] });
    },
  });
}

export type { FlaggedRow, CorrectionRequest, ChainEntry, OperatorStat };