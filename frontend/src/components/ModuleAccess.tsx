import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useCan } from '@/hooks/usePermission';
import { useMyCustomRole } from '@/hooks/useCustomRoles';
import { usePlants } from '@/hooks/usePlants';
import { useVisiblePlants } from '@/hooks/useVisiblePlants';
import { usePlantStore } from '@/store/plantStore';
import { canOpenRoute } from '@/navConfig';
import { DataState } from './DataState';
import { NoPlantsAssigned } from './NoPlantsAssigned';

/** Use the same permission check for a bookmark as for the navigation link. */
export function ModuleAccess({
  children,
  plantScoped = false,
}: {
  children: ReactNode;
  plantScoped?: boolean;
}) {
  const { pathname } = useLocation();
  const can = useCan();
  const role = useMyCustomRole();
  if (role.data === undefined) {
    if (role.error) return <DataState error={role.error} onRetry={() => void role.refetch()} />;
    return <p role="status">Checking access…</p>;
  }
  if (!canOpenRoute(pathname, can))
    return (
      <section className="space-y-3 rounded-lg border bg-card p-5">
        <h1 className="text-xl font-semibold">Access restricted</h1>
        <p className="text-sm">Your role does not have access to this page.</p>
        <Link className="inline-flex min-h-11 items-center text-primary underline" to="/">
          Return home
        </Link>
      </section>
    );
  return plantScoped ? <PlantAccess>{children}</PlantAccess> : <>{children}</>;
}

function PlantAccess({ children }: { children: ReactNode }) {
  const query = usePlants();
  const visibility = useVisiblePlants();
  const selected = usePlantStore((s) => s.selectedPlantId);
  const select = usePlantStore((s) => s.setSelectedPlantId);
  const [params, setParams] = useSearchParams();
  const { pathname } = useLocation();
  const linked = ['/topology', '/hydraulics', '/costs', '/compliance'].includes(pathname)
    ? params.get('plant')
    : null;
  const allowed = Boolean(linked && visibility.plantIds.includes(linked));
  useEffect(() => {
    if (!linked || !allowed) return;
    select(linked);
    const next = new URLSearchParams(params);
    next.delete('plant');
    setParams(next, { replace: true });
  }, [linked, allowed, params, select, setParams]);
  if (query.error && !query.data)
    return <DataState error={query.error} onRetry={() => void query.refetch()} />;
  if (visibility.isLoading) return <p role="status">Loading plants…</p>;
  if (visibility.needsAssignment) return <NoPlantsAssigned />;
  if (!visibility.plants.length) return <p role="status">No plants configured.</p>;
  if (linked && allowed && linked !== selected) return <p role="status">Opening plant…</p>;
  if ((linked && !allowed) || (selected && !visibility.plantIds.includes(selected)))
    return (
      <p role="alert">
        The selected plant is unavailable.{' '}
        <button
          className="min-h-11 underline"
          onClick={() => {
            if (linked) {
              const next = new URLSearchParams(params);
              next.delete('plant');
              setParams(next, { replace: true });
            }
            select(null);
          }}
        >
          Clear selection
        </button>
      </p>
    );
  return <>{children}</>;
}
