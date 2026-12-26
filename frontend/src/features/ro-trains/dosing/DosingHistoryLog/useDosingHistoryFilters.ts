import { useState, useMemo, useEffect, useRef } from 'react';
import { usePlants } from '@/hooks/usePlants';
import { useAppStore } from '@/store/appStore';

export function useDosingHistoryFilters(selectedPlantId: string | null | undefined) {
  const [filterPlantId, setFilterPlantId] = useState(selectedPlantId ?? '');
  const [days, setDays] = useState<'7' | '30' | '90' | 'custom'>('30');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo]     = useState('');

  const lastSyncedPlantRef = useRef<string | null>(null);
  useEffect(() => {
    if (selectedPlantId === lastSyncedPlantRef.current) return;
    lastSyncedPlantRef.current = selectedPlantId ?? null;
    setFilterPlantId(selectedPlantId ?? '');
  }, [selectedPlantId]);

  const { from, to } = useMemo(() => {
    if (days === 'custom') return {
      from: customFrom && customFrom + 'T00:00:00+08:00',
      to: customTo && customTo + 'T23:59:59.999999+08:00',
    };
    const now  = new Date();
    const past = new Date(now); past.setDate(past.getDate() - +days);
    return { from: past.toISOString(), to: now.toISOString() };
  }, [days, customFrom, customTo]);

  return { filterPlantId, setFilterPlantId, days, setDays, customFrom, setCustomFrom, customTo, setCustomTo, from, to, lastSyncedPlantRef };
}
