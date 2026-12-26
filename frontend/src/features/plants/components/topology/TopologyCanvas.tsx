import { ConnectionList } from './ConnectionList';
import React, { useRef, useCallback, useState, useMemo, type MutableRefObject } from 'react';
import { toast } from 'sonner';
import { useIsMobile } from '@/hooks/use-mobile';
import { useAppStore } from '@/store/appStore';
import { useAuth } from '@/hooks/useAuth';
import { exportTopologyAsSvg, exportTopologyAsPng } from './exportTopology';
import { RefreshCw } from 'lucide-react';
import { NodeType, CustomColumn, buildColSequence, buildColXMap, TopoNode, TopoLink, NodePositionOverride, DragItem, TopologyState, NODE_W, NODE_H, saveCustomNodes, savePosOverrides, saveColWidths, Zone, resolveStages, buildStageZones, layoutNodes } from './shared';
import { RenameModal } from './RenameModal';
import { DragGhost } from './DragGhost';
import { SidePanel } from './SidePanel';
import { TopologyHeader } from './TopologyCanvas/TopologyHeader';
import { TopologySvgCanvas, type TopologySvgCanvasProps } from './TopologyCanvas/TopologySvgCanvas';
import { WaterBalanceHud } from './WaterBalanceHud';
import type { PlantWaterBalanceSummary } from '@/lib/waterBalanceReconciliation';
import type { RangeKey } from '@/components/dashboard/types';

export interface PlantTopologyProps {
  plants: any[];
  effectivePlantId: string | null;
  setActivePlantId: (id: string) => void;
  canEdit: boolean;
  isLoading: boolean;
  rawData: any;
  topoState: TopologyState | null;
  setTopoState: (s: TopologyState | null) => void;
  refetch: () => void;
  showHelp: boolean;
  setShowHelp: (v: boolean) => void;
  saving: boolean;
  setSaving: (v: boolean) => void;
  panelOpen: boolean;
  setPanelOpen: (v: boolean) => void;
  customNodes: TopoNode[];
  setCustomNodes: (n: TopoNode[]) => void;
  customColumns: CustomColumn[];
  setCustomColumns: (c: CustomColumn[]) => void;
  posOverrides: Record<string, NodePositionOverride>;
  setPosOverrides: (o: Record<string, NodePositionOverride>) => void;
  paletteItems: any[];
  setPaletteItems: (i: any[]) => void;
  colWidths: Record<string, number>;
  setColWidths: (w: Record<string, number>) => void;
  dragItem: DragItem | null;
  setDragItem: (d: DragItem | null) => void;
  dragPos: { x: number; y: number };
  setDragPos: (p: { x: number; y: number }) => void;
  snapTarget: { colKey: string; rowIdx: number } | null;
  setSnapTarget: (s: { colKey: string; rowIdx: number } | null) => void;
  pendingRename: { id: string; nodeType: NodeType; defaultName: string } | null;
  setPendingRename: (r: { id: string; nodeType: NodeType; defaultName: string } | null) => void;
  hovered: string | null;
  setHovered: (id: string | null) => void;
  hoveredLink: number | null;
  setHoveredLink: (idx: number | null) => void;
  editMode: 'connect' | 'disconnect' | null;
  setEditMode: (m: 'connect' | 'disconnect' | null) => void;
  pendingFrom: { id: string; type: NodeType } | null;
  setPendingFrom: (p: { id: string; type: NodeType } | null) => void;
  inspectNode: TopoNode | null;
  setInspectNode: (n: TopoNode | null) => void;
  resizingCol: { key: string; startSvgX: number; startWidth: number } | null;
  setResizingCol: (r: { key: string; startSvgX: number; startWidth: number } | null) => void;
  hoveredLaneResizer: string | null;
  setHoveredLaneResizer: (k: string | null) => void;
  zoom: number;
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  pan: { x: number; y: number };
  setPan: (p: { x: number; y: number }) => void;
  isPanning: MutableRefObject<boolean>;
  lastPan: MutableRefObject<{ x: number; y: number }>;
  qc: any;
  handleAddNode: (type: 'bulk' | 'locator' | 'customNode', name: string, colId?: string) => void;
  handleDeleteCustomNode: (id: string) => void;
  handleRenameCustomNode: (id: string, name: string) => void;
  handleAddColumn: (label: string, insertAfter: string) => void;
  handleDeleteColumn: (colId: string) => void;
  handleAddPaletteItem: (label: string) => void;
  handleRenamePaletteItem: (id: string, label: string) => void;
  handleDeletePaletteItem: (id: string) => void;
  handleSave: () => void;
  startDrag: (item: DragItem, e: React.PointerEvent) => void;
  handleRenameConfirm: (id: string, name: string) => void;
  handleNodeClick: (node: TopoNode) => void;
  computeSnap: (clientX: number, clientY: number) => { colKey: string; rowIdx: number } | null;
  handleDropNode: (item: DragItem, snap: { colKey: string; rowIdx: number }) => void;
  saveColWidths: (plantId: string, widths: Record<string, number>) => void;
  SidePanelComponent: React.ComponentType<{
    open: boolean;
    onClose: () => void;
    topoState: { nodes: TopoNode[]; fixedLinks: TopoLink[]; editLinks: TopoLink[] };
    customNodes: TopoNode[];
    customColumns: CustomColumn[];
    plantId: string;
    canEdit: boolean;
    onAddNode: (type: 'bulk' | 'locator' | 'customNode', name: string, colId?: string) => void;
    onDeleteCustomNode: (id: string) => void;
    onRenameCustomNode: (id: string, name: string) => void;
    onAddColumn: (label: string, insertAfter: string) => void;
    onDeleteColumn: (colId: string) => void;
  }>;
  wbrSummary?: PlantWaterBalanceSummary | null;
  wbrLoading?: boolean;
  wbrRange?: RangeKey;
  setWbrRange?: (r: RangeKey) => void;
  overlayMode?: 'schematic' | 'waterBalance';
  setOverlayMode?: (m: 'schematic' | 'waterBalance') => void;
  onOpenLedger?: () => void;
}

export default function PlantTopologyContent({
  plants, effectivePlantId, setActivePlantId, canEdit, isLoading, rawData, topoState,
  setTopoState, refetch, showHelp, setShowHelp, saving, setSaving, panelOpen, setPanelOpen,
  customNodes, setCustomNodes, customColumns, setCustomColumns, posOverrides, setPosOverrides,
  paletteItems, setPaletteItems, colWidths, setColWidths, dragItem, setDragItem, dragPos, setDragPos,
  snapTarget, setSnapTarget, pendingRename, setPendingRename, hovered, setHovered, hoveredLink,
  setHoveredLink, editMode, setEditMode, pendingFrom, setPendingFrom, inspectNode, setInspectNode,
  resizingCol, setResizingCol, hoveredLaneResizer, setHoveredLaneResizer, zoom, setZoom, pan, setPan,
  isPanning, lastPan, qc, handleAddNode, handleDeleteCustomNode, handleRenameCustomNode, handleAddColumn,
  handleDeleteColumn, handleAddPaletteItem, handleRenamePaletteItem, handleDeletePaletteItem, handleSave,
  startDrag, handleRenameConfirm, handleNodeClick, computeSnap, handleDropNode, saveColWidths,
  wbrSummary, wbrLoading, wbrRange, setWbrRange, overlayMode, setOverlayMode, onOpenLedger,
}: PlantTopologyProps) {
  const isMobile = useIsMobile();
  const { selectedPlantId } = useAppStore();
  const { isAdmin, isManager } = useAuth();
  const [listMode, setListMode] = useState(false);
  const [filter, setFilter] = useState('');
  const [animatedFlow, setAnimatedFlow] = useState<boolean>(() => {
    try {
      return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches && localStorage.getItem('topo_animated_flow') === 'true';
    } catch {
      return true;
    }
  });

  const handleSetAnimatedFlow = useCallback((v: boolean) => {
    setAnimatedFlow(v);
    try {
      localStorage.setItem('topo_animated_flow', String(v));
    } catch {
      /* ignore storage quota or disabled errors */
    }
  }, []);

  const activePlant = useMemo(() => plants.find((p) => p.id === effectivePlantId), [plants, effectivePlantId]);

  // The plant's process line shape. A plant with no `plant_process_stages`
  // rows resolves to DEFAULT_PROCESS_STAGES, i.e. the legacy column order.
  const stages = useMemo(() => resolveStages((rawData as any)?.processStages), [rawData]);
  const stageZones = useMemo(() => buildStageZones(stages), [stages]);
  const colSequence = useMemo(() => buildColSequence(customColumns, stages), [customColumns, stages]);
  const colXMap = useMemo(() => buildColXMap(customColumns, colWidths, stages), [customColumns, colWidths, stages]);
  const positions = useMemo(() => {
    if (!topoState) return new Map<string, { x: number; y: number; zone: Zone }>();
    return layoutNodes(topoState.nodes, customColumns, posOverrides, colWidths, stages);
  }, [topoState, customColumns, posOverrides, colWidths, stages]);

  const { maxX, maxY } = useMemo(() => {
    let mx = 0, my = 0;
    positions.forEach(({ x, y }) => {
      mx = Math.max(mx, x + NODE_W + 40);
      my = Math.max(my, y + NODE_H + 40);
    });
    Object.values(colXMap).forEach((x) => { mx = Math.max(mx, x + NODE_W + 60); });
    return { maxX: mx, maxY: my };
  }, [positions, colXMap]);

  const handleExportSvg = useCallback(() => {
    const svg = document.getElementById('plant-topology-svg') as SVGSVGElement | null;
    if (!svg) {
      toast.error('Could not find topology canvas to export');
      return;
    }
    exportTopologyAsSvg({
      svgElement: svg,
      plantName: activePlant?.name ?? 'Plant',
      maxX,
      maxY,
    });
    toast.success('Topology SVG exported');
  }, [activePlant?.name, maxX, maxY]);

  const handleExportPng = useCallback(async () => {
    const svg = document.getElementById('plant-topology-svg') as SVGSVGElement | null;
    if (!svg) {
      toast.error('Could not find topology canvas to export');
      return;
    }
    try {
      toast.loading('Generating high-resolution PNG…', { id: 'export-png' });
      await exportTopologyAsPng({
        svgElement: svg,
        plantName: activePlant?.name ?? 'Plant',
        maxX,
        maxY,
        scale: 2,
      });
      toast.success('Topology PNG exported', { id: 'export-png' });
    } catch (err) {
      toast.error('Failed to export PNG', { id: 'export-png' });
    }
  }, [activePlant?.name, maxX, maxY]);

  if (!plants.length) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
        No plants found. Create a plant first.
      </div>
    );
  }

  if (isLoading || !topoState) {
    return (
      <div className="flex h-64 items-center justify-center gap-2 text-sm text-muted-foreground">
        <RefreshCw className="h-4 w-4 animate-spin" /> Building topology…
      </div>
    );
  }

  const allLinks = [...topoState.fixedLinks, ...topoState.editLinks];

  let maxWaterY = 0;
  positions.forEach(({ y, zone }) => { if (zone === 'water') maxWaterY = Math.max(maxWaterY, y + NODE_H); });
  const powerDividerY = maxWaterY + 36;

  const linkCounts: Record<string, number> = {};
  allLinks.forEach((l) => {
    linkCounts[l.from] = (linkCounts[l.from] ?? 0) + 1;
    linkCounts[l.to]   = (linkCounts[l.to]   ?? 0) + 1;
  });

  const hasPowerNodes = topoState.nodes.some((n) =>
    ['solarSource', 'gridSource', 'solarMeter', 'gridMeter'].includes(n.type)
  );
  const waterNodesCount = topoState.nodes.filter(n => !['solarSource', 'gridSource', 'solarMeter', 'gridMeter'].includes(n.type)).length;
  const powerNodesCount = topoState.nodes.filter(n => ['solarSource', 'gridSource', 'solarMeter', 'gridMeter'].includes(n.type)).length;
  const activeLinksCount = topoState.editLinks.length;

  const svgCanvasProps: TopologySvgCanvasProps = {
    props: {
      plants, effectivePlantId, setActivePlantId, canEdit, isLoading, rawData, topoState,
      setTopoState, refetch, showHelp, setShowHelp, saving, setSaving, panelOpen, setPanelOpen,
      customNodes, setCustomNodes, customColumns, setCustomColumns, posOverrides, setPosOverrides,
      paletteItems, setPaletteItems, colWidths, setColWidths, dragItem, setDragItem, dragPos, setDragPos,
      snapTarget, setSnapTarget, pendingRename, setPendingRename, hovered, setHovered, hoveredLink,
      setHoveredLink, editMode, setEditMode, pendingFrom, setPendingFrom, inspectNode, setInspectNode,
      resizingCol, setResizingCol, hoveredLaneResizer, setHoveredLaneResizer, zoom, setZoom, pan, setPan,
      isPanning, lastPan, qc, handleAddNode, handleDeleteCustomNode, handleRenameCustomNode, handleAddColumn,
      handleDeleteColumn, handleAddPaletteItem, handleRenamePaletteItem, handleDeletePaletteItem, handleSave,
      startDrag, handleRenameConfirm, handleNodeClick, computeSnap, handleDropNode, saveColWidths,
      SidePanelComponent: SidePanel,
    },
    activePlant,
    hasPowerNodes,
    positions,
    allLinks,
    waterNodesCount,
    powerNodesCount,
    activeLinksCount,
    colSequence,
    colXMap,
    stageZones,
    maxX,
    maxY,
    maxWaterY,
    powerDividerY,
    linkCounts,
    dragItem,
    snapTarget,
    hoveredLink,
    hovered,
    inspectNode,
    colWidths,
    resizingCol,
    hoveredLaneResizer,
    zoom,
    topoState,
    effectivePlantId,
    isMobile,
    canEdit,
    panelOpen,
    saving,
    showHelp,
    editMode,
    pendingFrom,
    isPanning,
    lastPan,
    nodeVolumes: wbrSummary?.nodeVolumes,
    overlayMode,
    setOverlayMode,
    animatedFlow,
  };

  return (
    <div className="flex flex-col h-full bg-background text-foreground overflow-hidden" data-testid="network-topology-page">

      <TopologyHeader
        activePlant={activePlant}
        plants={plants}
        effectivePlantId={effectivePlantId}
        setActivePlantId={setActivePlantId}
        setShowHelp={setShowHelp}
        showHelp={showHelp}
        refetch={refetch}
        setPanelOpen={setPanelOpen}
        panelOpen={panelOpen}
        canEdit={canEdit}
        saving={saving}
        handleSave={handleSave}
        setEditMode={setEditMode}
        setPendingFrom={setPendingFrom}
        editMode={editMode}
        pendingFrom={pendingFrom}
        waterNodesCount={waterNodesCount}
        powerNodesCount={powerNodesCount}
        activeLinksCount={activeLinksCount}
        isMobile={isMobile}
        animatedFlow={animatedFlow}
        setAnimatedFlow={handleSetAnimatedFlow}
        onExportSvg={handleExportSvg}
        onExportPng={handleExportPng}
      />

      {/* ── Water Balance & Permeate Reconciliation HUD ── */}
      {effectivePlantId && (
        <div className="px-2.5 sm:px-5 pt-1.5 sm:pt-2 shrink-0">
          <WaterBalanceHud
            summary={wbrSummary ?? null}
            isLoading={!!wbrLoading}
            rangeKey={wbrRange ?? '7D'}
            onRangeChange={setWbrRange ?? (() => {})}
            onOpenLedger={onOpenLedger ?? (() => {})}
          />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-b p-3">
        <button type="button" className="min-h-11 rounded-md border px-4 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          aria-pressed={!listMode} onClick={() => setListMode(false)}>Diagram</button>
        <button type="button" className="min-h-11 rounded-md border px-4 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          aria-pressed={listMode} onClick={() => setListMode(true)}>Connections ({topoState.nodes.length})</button>
        {listMode && <input type="search" className="min-w-0 flex-1 basis-48 rounded-md border bg-card px-3 h-11" aria-label="Find equipment" placeholder="Find equipment" value={filter} onChange={e => setFilter(e.target.value)} />}
      </div>
      {listMode ? <ConnectionList filter={filter} nodes={topoState.nodes} links={allLinks} /> : <TopologySvgCanvas {...svgCanvasProps} />}

      {/* ── Drag Ghost (follows cursor) ─────────────────────────────────────────── */}
      {dragItem && (
        <DragGhost item={dragItem} x={dragPos.x} y={dragPos.y} snapping={!!snapTarget} />
      )}

      {/* ── Rename Modal ─────────────────────────────────────────────────────────── */}
      {pendingRename && (
        <RenameModal
          defaultName={pendingRename.defaultName}
          nodeType={pendingRename.nodeType}
          onConfirm={(name) => handleRenameConfirm(pendingRename.id, name)}
          onCancel={() => {
            if (effectivePlantId) {
              const next = customNodes.filter((n) => n.id !== pendingRename.id);
              setCustomNodes(next);
              saveCustomNodes(effectivePlantId, next);
              const { [pendingRename.id]: _, ...rest } = posOverrides;
              setPosOverrides(rest);
              savePosOverrides(effectivePlantId, rest);
            }
            setPendingRename(null);
          }}
        />
      )}
    </div>
  );
}
