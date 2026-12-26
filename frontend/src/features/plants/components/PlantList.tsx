import { PlantCard } from './PlantCard';
import { NoPlantsAssigned } from '@/components/NoPlantsAssigned';

export type PlantListProps = {
  plants: any[];
  /** D5: user is not in the all-plants group and has no assignments. */
  needsAssignment?: boolean;
  filteredList: any[];
  summaryCounts: any;
  freshnessByPlant?: Record<string, Date | null>;
  isManager: boolean;
  onNavigate: (path: string) => void;
  onInspect: (plant: any) => void;
  setSearch: (v: string) => void;
  setStatusFilter: (v: 'all' | 'Active' | 'Inactive') => void;
};

export function PlantList({
  plants,
  needsAssignment = false,
  filteredList,
  summaryCounts,
  freshnessByPlant,
  isManager,
  onNavigate,
  onInspect,
  setSearch,
  setStatusFilter,
}: PlantListProps) {
  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      {filteredList?.map((p, idx) => (
        <PlantCard
          key={p.id}
          plant={p}
          summaryCounts={summaryCounts}
          lastReadingAt={freshnessByPlant?.[p.id]}
          index={idx}
          onNavigate={onNavigate}
          onInspect={onInspect}
          isManager={isManager}
        />
      ))}

      {!plants?.length && needsAssignment && <NoPlantsAssigned />}

      {!plants?.length && !needsAssignment && (
        <div className="flex flex-col items-center gap-2 py-10 text-center text-muted-foreground text-sm rounded-xl border border-dashed border-border/60">
          <span>No plants visible</span>
        </div>
      )}

      {!!plants?.length && !filteredList?.length && (
        <div className="flex flex-col items-center gap-2 py-10 text-center text-muted-foreground text-sm rounded-xl border border-dashed border-border/60">
          <span>No plants match your search</span>
          <button
            type="button"
            className="min-h-11 text-sm text-primary underline underline-offset-2 hover:no-underline"
            onClick={() => { setSearch(''); setStatusFilter('all'); }}
          >
            Clear filters
          </button>
        </div>
      )}
    </div>
  );
}

