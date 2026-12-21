import { Navigate, useLocation } from 'react-router-dom';
import { useWorkMode } from '@/hooks/useNavGroups';
import Logbook from '@/features/ro-trains/ROTrainsPage';

export default function ROTrains() {
  const { search, hash } = useLocation();
  const work = useWorkMode();
  // Keep existing alert, history and asset deep links intact.
  if (work && !search && !hash) return <Navigate replace to="/activities?task=ro" />;
  return <Logbook />;
}
