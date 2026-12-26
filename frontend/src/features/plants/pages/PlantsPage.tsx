import { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAppStore } from '@/store/appStore';
import { useVisiblePlants } from '@/hooks/useVisiblePlants';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { AssetsWorkbenchBar } from '@/components/workbench/AssetsWorkbenchBar';
import { DeleteEntityMenu } from '@/components/DeleteEntityMenu';
import { Trash2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { friendlyError } from '@/lib/supabaseErrors';
import { usePlantFreshness } from '../hooks/usePlantFreshness';
import { PlantTelemetryDrawer } from '../components/PlantTelemetryDrawer';
import { logPlantEdit } from '../shared';
import { LocatorsList }  from '../components/locators/LocatorsList';
import { WellsList }     from '@/features/wells';
import { TrainsList }    from '../components/trains/TrainsList';
import { PlantMeterConfigCard } from '../components/config/MeterConfig';
import { ProductMetersCard, ProductMetersStat }      from '../components/config/ProductMeters';
import { PowerMetersCard }                           from '../components/config/PowerMeters/PowerMeters';
import { PlantHeroBanner }                           from '../components/PlantHeroBanner';
import { PlantTelemetryChart }                       from '../components/charts/PlantTelemetryChart';
import { usePlantSummary } from '../hooks/usePlantSummary';
import { usePlantDetail } from '../hooks/usePlantDetail';
import { usePlantRouteSync } from '../hooks/usePlantRouteSync';
import { PlantList } from '../components/PlantList';
import { PlantListHeader } from '../components/PlantListHeader';
import { PlantDetailTabs } from '../components/PlantDetailTabs';
import { plantTabId, plantTabPanelId } from '../components/plantTabs';
import { PlantInfoEditDialog } from '../components/PlantInfoEditDialog';

export interface AddPlantFormData {
  name: string;
  address: string;
  design_capacity_m3: number | '';
  filter_housing_type: 'Cartridge Filter' | 'Bag Filter';
  filter_media_type: 'AFM' | 'MMF';
}

export default function Plants() {
  const { id, wellId } = useParams();
  const { selectedPlantId } = useAppStore();
  const { isManager, user: currentUser } = useAuth();

  // P5-1 (D5): the shared visibility rule. This page used to gate on
  // `isManager` alone, which treated Data Analysts like Operators.
  const { plants: visiblePlants, needsAssignment, isLoading: loadingPlants } = useVisiblePlants();

  const list = selectedPlantId
    ? visiblePlants.filter(p => p.id === selectedPlantId)
    : visiblePlants;
  const navigate = useNavigate();

  // P5-2: /plants/:id and the universal plant picker (TopBar) stay in step in
  // both directions. Opening a facility makes it the active plant; changing
  // the picker while one is open moves to the new facility (or the list).
  usePlantRouteSync(id);

  const { data: summaryCounts, error: summaryError, refetch: retrySummary } = usePlantSummary(list.map(p => p.id));

  const [search,       setSearch]       = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Active' | 'Inactive'>('all');
    const [showAddPlant, setShowAddPlant] = useState(false);
  const [addPlantBusy, setAddPlantBusy] = useState(false);
  const [inspectedPlant, setInspectedPlant] = useState<any | null>(null);

  // P4-3 & P4-6: unified per-plant freshness across RO trains, wells, locators, and product meters
  const plantIds = useMemo(() => (list ?? []).map((p) => p.id), [list]);
  const { freshnessByPlant, latestReadingAt, silentPlantIds } = usePlantFreshness(plantIds);
  const qc = useQueryClient();

  const doAddPlant = async (form: AddPlantFormData) => {
    if (!form.name.trim()) { toast.error('Plant name is required.'); return; }
    setAddPlantBusy(true);
    const { data, error } = await supabase.from('plants').insert({
      name: form.name.trim(),
      address: form.address.trim() || null,
      design_capacity_m3: form.design_capacity_m3 === '' ? null : Number(form.design_capacity_m3),
      filter_housing_type: form.filter_housing_type,
      filter_media_type: form.filter_media_type,
    }).select('id').single();
    setAddPlantBusy(false);
    if (error) { toast.error(friendlyError(error)); return; }
    toast.success('Plant added');
    await logPlantEdit({
      plant_id: data!.id,
      user_id: currentUser?.id ?? null,
      field_changed: 'created',
      old_value: null,
      new_value: form.name.trim(),
      timestamp: new Date().toISOString(),
    });
    qc.invalidateQueries({ queryKey: ['plants'] });
    qc.invalidateQueries({ queryKey: ['plants-summary-counts'] });
    setShowAddPlant(false);
    navigate(`/plants/${data!.id}`);
  };

  if (loadingPlants) return <p role="status">Loading plants…</p>;
  if (id && !visiblePlants.some(p => p.id === id)) return (
    <p role="alert">This plant is unavailable. <button className="underline" onClick={() => navigate('/plants')}>Back to plants</button></p>
  );
  if (id) return <PlantDetail plantId={id} wellId={wellId ?? null} />;

  const totalCapacity = list?.reduce((s, p) => s + (p.design_capacity_m3 ?? 0), 0) ?? 0;
  const activePlants  = list?.filter(p => p.status === 'Active').length ?? 0;

  const allTrainCounts = list.flatMap(p => summaryCounts?.trains?.[p.id] ?? []);
  const totalTrainsActive = allTrainCounts.reduce((s, c) => s + c.active, 0);
  const totalTrainsTotal  = allTrainCounts.reduce((s, c) => s + c.total,  0);
  const roUtilPct = totalTrainsTotal > 0
    ? Math.round((totalTrainsActive / totalTrainsTotal) * 100)
    : 0;

  function plantHealthScore(wells: { active: number; total: number }, locators: { active: number; total: number }, trains: { active: number; total: number }) {
    const scores = [
      wells.total    > 0 ? Math.round((wells.active    / wells.total)    * 100) : 0,
      locators.total > 0 ? Math.round((locators.active / locators.total) * 100) : 0,
      trains.total   > 0 ? Math.round((trains.active   / trains.total)   * 100) : 0,
    ];
    return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
  }

  const avgHealth = list?.length
    ? Math.round(
        list.reduce((sum, p) => {
          const w = summaryCounts?.wells?.[p.id]    ?? { active: 0, total: 0 };
          const l = summaryCounts?.locators?.[p.id] ?? { active: 0, total: 0 };
          const t = summaryCounts?.trains?.[p.id]   ?? { active: 0, total: 0 };
          return sum + plantHealthScore(w, l, t);
        }, 0) / list.length,
      )
    : 0;

  const filteredList = list?.filter(p => {
    const q = search.toLowerCase();
    const matchSearch = !q || p.name.toLowerCase().includes(q) || (p.address ?? '').toLowerCase().includes(q);
    const matchStatus = statusFilter === 'all' || p.status === statusFilter;
    return matchSearch && matchStatus;
  });

  return (
    <div className="space-y-4">
      <AssetsWorkbenchBar activeSection="plants" plantId={selectedPlantId} />
      <PlantListHeader
        list={list}
        summaryCounts={summaryCounts}
        lastReadingAt={latestReadingAt}
        totalCapacity={totalCapacity}
        roUtilPct={roUtilPct}
        avgHealth={avgHealth}
        silentCount={silentPlantIds.length}
      />

      {summaryError && <p role="alert">Equipment totals unavailable. <button className="underline" onClick={() => void retrySummary()}>Retry</button></p>}
      {list.length > 0 && <div className="flex flex-wrap items-center gap-2">
        <input type="search" aria-label="Search plants" placeholder="Search name or address" value={search}
          className="min-w-0 flex-1 basis-52 h-11 rounded-md border bg-card px-3" onChange={e => setSearch(e.target.value)} />
        <select aria-label="Plant status" className="h-11 rounded-md border bg-card px-3 text-sm" value={statusFilter}
          onChange={e => setStatusFilter(e.target.value as typeof statusFilter)}>
          <option value="all">All statuses</option><option>Active</option><option>Inactive</option>
        </select>
      </div>}
      {filteredList.length > 0 && <p className="text-xs text-muted-foreground">Equipment counts show active units out of the total configured.</p>}
      <PlantList
        plants={list}
        needsAssignment={needsAssignment}
        filteredList={filteredList}
        summaryCounts={summaryCounts}
        freshnessByPlant={freshnessByPlant}
        isManager={isManager}
        onNavigate={navigate}
        onInspect={setInspectedPlant}
        setSearch={setSearch}
        setStatusFilter={setStatusFilter}
      />

      {isManager && (
        <Button
          type="button"
          size="sm"
          className="h-8 gap-1.5 text-xs shadow-sm w-full sm:w-auto"
          onClick={() => setShowAddPlant(true)}
        >
          <Plus className="h-3.5 w-3.5" />
          Add Plant
        </Button>
      )}

      <AddPlantDialog
        open={showAddPlant}
        onOpenChange={setShowAddPlant}
        onSubmit={doAddPlant}
        loading={addPlantBusy}
      />

      <PlantTelemetryDrawer
        open={!!inspectedPlant}
        onOpenChange={(open) => !open && setInspectedPlant(null)}
        plant={inspectedPlant}
        summaryCounts={summaryCounts}
      />
    </div>
  );
}

function PlantDetail({ plantId, wellId }: { plantId: string; wellId: string | null }) {
  const navigate = useNavigate();
  const {
    plant, trainCounts, tab, setTab, highlightId,
    editingInfo, setEditingInfo, infoSaving, infoForm, setInfoForm,
    openInfoEdit, saveInfo, isManager,
  } = usePlantDetail(plantId, wellId);

  // P4-3: per-plant reading timestamp for the hero banner. Scoped to this
  // plant (not the list's freshness map, which is out of scope here), across
  // RO trains, wells, locators and product meters. Hook is above the
  // not-found return so the hook order is stable across renders.
  const { freshnessByPlant } = usePlantFreshness(plant ? [plant.id] : []);

  if (!plant) return <div>Plant not found.</div>;

  const handleFieldChange = (field: string, value: string) => {
    setInfoForm((prev: any) => ({ ...prev, [field]: value }));
  };

  return (
    <div className="space-y-4">
      <AssetsWorkbenchBar activeSection="plants" plantId={plant.id} />
      <PlantHeroBanner
        plant={plant}
        trainCounts={trainCounts}
        lastReadingAt={freshnessByPlant?.[plant.id] ?? null}
        isManager={isManager}
        onEdit={openInfoEdit}
        onBack={() => navigate('/plants')}
        deleteButton={
          isManager && (
            <DeleteEntityMenu
              kind="plant"
              id={plant.id}
              label={plant.name}
              canSoftDelete={plant.status === 'Active'}
              canHardDelete
              invalidateKeys={[['plants']]}
              onDeleted={() => navigate('/plants')}
              trigger={
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2.5 gap-1.5 border-destructive/40 text-destructive hover:bg-destructive/10 text-xs font-medium bg-card shadow-2xs"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Delete</span>
                </Button>
              }
            />
          )
        }
      />

      <PlantTelemetryChart
        plantId={plant.id}
        designCapacityM3={plant.design_capacity_m3}
        plantName={plant.name}
      />

      <PlantDetailTabs tab={tab} onTabChange={setTab} />

      <div
        role="tabpanel"
        id={plantTabPanelId('locators')}
        aria-labelledby={plantTabId('locators')}
        className={tab === 'locators' ? undefined : 'hidden'}
      >
        <LocatorsList plantId={plantId} highlightId={tab === 'locators' ? highlightId : null} />
      </div>
      <div
        role="tabpanel"
        id={plantTabPanelId('wells')}
        aria-labelledby={plantTabId('wells')}
        className={tab === 'wells' ? undefined : 'hidden'}
      >
        <WellsList plantId={plantId} highlightId={tab === 'wells' ? highlightId : null} activeWellId={wellId} />
      </div>
      <div
        role="tabpanel"
        id={plantTabPanelId('product')}
        aria-labelledby={plantTabId('product')}
        className={tab === 'product' ? undefined : 'hidden'}
      >
        <ProductMetersCard plant={plant} highlightId={tab === 'product' ? highlightId : null} />
      </div>
      <div
        role="tabpanel"
        id={plantTabPanelId('trains')}
        aria-labelledby={plantTabId('trains')}
        className={tab === 'trains' ? undefined : 'hidden'}
      >
        <TrainsList plantId={plantId} />
      </div>
      <div
        role="tabpanel"
        id={plantTabPanelId('power')}
        aria-labelledby={plantTabId('power')}
        className={tab === 'power' ? undefined : 'hidden'}
      >
        <PowerMetersCard plant={plant} />
      </div>
      <div
        role="tabpanel"
        id={plantTabPanelId('configuration')}
        aria-labelledby={plantTabId('configuration')}
        className={tab === 'configuration' ? undefined : 'hidden'}
      >
        <PlantMeterConfigCard plant={plant} />
      </div>

      {editingInfo && (
        <PlantInfoEditDialog
          open={!!editingInfo}
          infoSaving={infoSaving}
          infoForm={infoForm}
          onOpenChange={(o) => { if (!o && !infoSaving) setEditingInfo(false); }}
          onFieldChange={handleFieldChange}
          onSave={saveInfo}
        />
      )}
    </div>
  );
}

function AddPlantDialog({ open, onOpenChange, onSubmit, loading }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSubmit: (form: AddPlantFormData) => void;
  loading: boolean;
}) {
  const blank = (): AddPlantFormData => ({
    name: '', address: '', design_capacity_m3: '',
    filter_housing_type: 'Cartridge Filter', filter_media_type: 'AFM',
  });
  const [form, setForm] = useState<AddPlantFormData>(blank);

  useEffect(() => {
    if (open) setForm(blank());
  }, [open]);

  const canSubmit = form.name.trim().length > 0 && !loading;
  const set = (field: keyof AddPlantFormData) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm(f => ({ ...f, [field]: e.target.value }));

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      className="sm:max-w-sm"
      title="Add Plant"
      description="Register a new water treatment plant facility."
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading} className="min-h-10">
            Cancel
          </Button>
          <Button onClick={() => onSubmit(form)} disabled={!canSubmit} className="min-h-10">
            {loading ? 'Adding…' : 'Add Plant'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div>
          <Label htmlFor="index-plant-name-2">Plant Name</Label>
          <Input placeholder="e.g. Mambaling WTP" value={form.name}
            onChange={set('name')}
            onKeyDown={e => { if (e.key === 'Enter' && canSubmit) onSubmit(form); }} id="index-plant-name-2"/>
        </div>
        <div>
          <Label htmlFor="index-address-optional">Address <span className="text-muted-foreground text-xs">(optional)</span></Label>
          <Input placeholder="e.g. Brgy. San Isidro, Iloilo City" value={form.address}
            onChange={set('address')} id="index-address-optional"/>
        </div>
        <div>
          <Label htmlFor="index-design-capacity-optional-mld">Design Capacity <span className="text-muted-foreground text-xs">(optional, MLD)</span></Label>
          <Input type="number" inputMode="decimal" min={0} step="0.1" placeholder="e.g. 5.0"
            value={form.design_capacity_m3}
            onChange={e => setForm(f => ({
              ...f, design_capacity_m3: e.target.value === '' ? '' : Number(e.target.value),
            }))} id="index-design-capacity-optional-mld"/>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="index-filter-housing">Filter Housing</Label>
            <Select value={form.filter_housing_type}
              onValueChange={(v: 'Cartridge Filter' | 'Bag Filter') =>
                setForm(f => ({ ...f, filter_housing_type: v }))}>
              <SelectTrigger id="index-filter-housing"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="Cartridge Filter">Cartridge Filter</SelectItem>
                <SelectItem value="Bag Filter">Bag Filter</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="index-filter-media">Filter Media</Label>
            <Select value={form.filter_media_type}
              onValueChange={(v: 'AFM' | 'MMF') => setForm(f => ({ ...f, filter_media_type: v }))}>
              <SelectTrigger id="index-filter-media"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="AFM">AFM</SelectItem>
                <SelectItem value="MMF">MMF</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Wells, locators, RO trains, and energy source are all added after the plant is created.
        </p>
      </div>
    </ResponsiveDialog>
  );
}
