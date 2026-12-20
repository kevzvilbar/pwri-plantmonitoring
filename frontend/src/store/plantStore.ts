import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { getShiftCycleKey } from '@/lib/shifts';

export interface PlantState {
  selectedPlantId: string | null;
  setSelectedPlantId: (id: string | null) => void;
  unreadCount: number;
  setUnreadCount: (n: number) => void;
  activeOperatorId: string | null;
  setActiveOperatorId: (id: string | null) => void;
  /** Epoch ms when the active operator identity was last explicitly confirmed. */
  operatorConfirmedAt: number | null;
  /** Shift cycle key (e.g. `2026-12-21_Shift_A`) when identity was confirmed. */
  operatorConfirmedCycleKey: string | null;
  /** Epoch ms of last active operator interaction while fresh. */
  operatorLastActiveAt: number | null;
  /** Explicitly confirm (and optionally switch) the active operator identity. */
  confirmOperatorIdentity: (operatorId: string | null, cycleKey: string, nowMs?: number) => void;
  /** Bump last-active timestamp during fresh interactions. */
  touchOperatorActivity: (nowMs?: number) => void;
}

export const usePlantStore = create<PlantState>()(
  persist(
    (set) => ({
      selectedPlantId: null,
      setSelectedPlantId: (id) =>
        set((state) => (state.selectedPlantId === id ? state : { selectedPlantId: id })),
      unreadCount: 0,
      setUnreadCount: (n) =>
        set((state) => (state.unreadCount === n ? state : { unreadCount: n })),
      activeOperatorId: null,
      operatorConfirmedAt: null,
      operatorConfirmedCycleKey: null,
      operatorLastActiveAt: null,
      setActiveOperatorId: (id) =>
        set((state) => {
          if (id === null) {
            if (state.activeOperatorId === null) return state;
            return {
              activeOperatorId: null,
              operatorConfirmedAt: null,
              operatorConfirmedCycleKey: null,
              operatorLastActiveAt: null,
            };
          }
          const nowMs = Date.now();
          return {
            activeOperatorId: id,
            operatorConfirmedAt: nowMs,
            operatorConfirmedCycleKey: getShiftCycleKey(new Date(nowMs)),
            operatorLastActiveAt: nowMs,
          };
        }),
      confirmOperatorIdentity: (operatorId, cycleKey, nowMs = Date.now()) =>
        set({
          activeOperatorId: operatorId,
          operatorConfirmedAt: nowMs,
          operatorConfirmedCycleKey: cycleKey,
          operatorLastActiveAt: nowMs,
        }),
      touchOperatorActivity: (nowMs = Date.now()) =>
        set((state) => {
          if (state.operatorLastActiveAt && nowMs - state.operatorLastActiveAt < 10_000) {
            return state;
          }
          return { operatorLastActiveAt: nowMs };
        }),
    }),
    {
      name: 'pwri-plant-state',
      partialize: (s) => ({
        selectedPlantId: s.selectedPlantId,
        activeOperatorId: s.activeOperatorId,
        operatorConfirmedAt: s.operatorConfirmedAt,
        operatorConfirmedCycleKey: s.operatorConfirmedCycleKey,
        operatorLastActiveAt: s.operatorLastActiveAt,
      }),
    },
  ),
);
