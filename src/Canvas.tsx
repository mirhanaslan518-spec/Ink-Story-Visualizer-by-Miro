import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactFlow, {
  Background, BackgroundVariant, Controls, MiniMap, Node, Panel, ReactFlowInstance, useNodesState,
} from 'reactflow';
import StoryNodeView, { NodeData } from './nodes/StoryNodeView';
import VariablesPanel from './VariablesPanel';
import Legend from './ui/Legend';
import ViewMenu from './ui/ViewMenu';
import SearchBox from './ui/SearchBox';
import SelectionBar from './ui/SelectionBar';
import { DEFAULT_COLORS, NodeKind, Story, StoryNode } from './model';
import { hasBody } from './layout/metrics';
import { arrow, buildFlow } from './toFlow';
import { layoutStory } from './layout/layoutStory';
import { buildSvg } from './export/exportSvg';
import { downloadBlob, svgToPng } from './export/download';
import { computeVariableUsage } from './variables';
import { changedNodes, matchNodes, remapLayout } from './live/diffStory';
import { NO_FOCUS, VarFocus, VarFocusContext } from './varFocus';
import { StyleContext, StyleCtx } from './styleContext';
import {
  emptyLayout, LayoutFile, loadSaved, parseLayoutFile, pruneLayout, removeSaved, saveTo, serializeLayout,
} from './layoutStore';

const nodeTypes = { story: StoryNodeView }; // must live outside the component
const KIND_ORDER: NodeKind[] = ['start', 'knot', 'stitch', 'function', 'choice', 'gather', 'end'];

/** The knot a node belongs to: "Bob.bribe" and "Bob.bribe>DONE" both belong to "Bob". */
const ownerOf = (id: string) => id.split('.')[0].split('>')[0];
const belongs = (id: string, knot: string) => ownerOf(id) === knot;

interface Props {
  story: Story;
  storageKey: string;
  layoutImport: { text: string; n: number } | null;
  onNotice: (msg: string) => void;
}

export default function Canvas({ story, storageKey, layoutImport, onNotice }: Props) {
  const rf = useRef<ReactFlowInstance | null>(null);
  const ids = useMemo(() => new Set(story.nodes.map((n) => n.id)), [story]);
  const nodeById = useMemo(() => new Map(story.nodes.map((n) => [n.id, n])), [story]);

  // ---- what we remembered last time ----
  const start = useMemo(() => pruneLayout(loadSaved(storageKey) ?? emptyLayout(), ids), [storageKey, ids]);
  const flow = useMemo(() => buildFlow(story), [story]);
  const autoPos = useMemo(() => new Map(flow.nodes.map((n) => [n.id, n.position])), [flow]);
  const initialNodes = useMemo(
    () => flow.nodes.map((n) => (start.positions[n.id] ? { ...n, position: start.positions[n.id] } : n)),
    [flow, start]
  );

  const [nodes, setNodes, onNodesChange] = useNodesState<NodeData>(initialNodes);
  const [typeColors, setTypeColors] = useState(start.typeColors);
  const [nodeColors, setNodeColors] = useState(start.nodeColors);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set(start.collapsed));
  const [focusKnot, setFocusKnot] = useState<string | null>(null);
  const [activeVar, setActiveVar] = useState<string | null>(null);
  const moved = useRef<Set<string>>(new Set(Object.keys(start.positions))); // nodes the user dragged
  const [movedVersion, setMovedVersion] = useState(0);
  const [flash, setFlash] = useState<Set<string>>(new Set());

  // ---- colors and collapse (shared with every card through context) ----
  const colorFor = useCallback(
    (n: StoryNode) => nodeColors[n.id] ?? n.color ?? typeColors[n.kind] ?? DEFAULT_COLORS[n.kind],
    [nodeColors, typeColors]
  );
  const toggle = useCallback((id: string) => {
    setCollapsed((c) => {
      const next = new Set(c);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);
  const styleCtx = useMemo<StyleCtx>(() => ({ colorFor, collapsed, toggle, flash }), [colorFor, collapsed, toggle, flash]);
  useEffect(() => {
    if (flash.size === 0) return;
    const t = setTimeout(() => setFlash(new Set()), 2600);
    return () => clearTimeout(t);
  }, [flash]);

  // ---- saving (waits a moment after the last change) ----
  const snapshot = useCallback((): LayoutFile => {
    const positions: LayoutFile['positions'] = {};
    for (const n of nodes) if (moved.current.has(n.id)) positions[n.id] = { x: Math.round(n.position.x), y: Math.round(n.position.y) };
    return { version: 1, positions, typeColors, nodeColors, collapsed: [...collapsed] };
  }, [nodes, typeColors, nodeColors, collapsed]);

  useEffect(() => {
    const t = setTimeout(() => saveTo(storageKey, snapshot()), 400);
    return () => clearTimeout(t);
    // movedVersion makes a drag end trigger a save even if nothing else changed
  }, [snapshot, storageKey, movedVersion]);

  // Save straight away when the map goes away (back to the start page, or the tab/window closes),
  // so changes made in the last moment are never lost to the short save delay.
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  useEffect(() => {
    const flush = () => saveTo(storageKey, snapshotRef.current());
    window.addEventListener('pagehide', flush);
    return () => { window.removeEventListener('pagehide', flush); flush(); };
  }, [storageKey]);

  const applyLayout = useCallback((l: LayoutFile) => {
    const clean = pruneLayout(l, ids);
    setTypeColors(clean.typeColors);
    setNodeColors(clean.nodeColors);
    setCollapsed(new Set(clean.collapsed));
    moved.current = new Set(Object.keys(clean.positions));
    setMovedVersion((v) => v + 1);
    setNodes((ns) => ns.map((n) => ({ ...n, position: clean.positions[n.id] ?? autoPos.get(n.id) ?? n.position })));
  }, [ids, autoPos, setNodes]);

  // a layout file dropped onto the window
  useEffect(() => {
    if (!layoutImport) return;
    const l = parseLayoutFile(layoutImport.text);
    if (!l) return onNotice('That file is not a layout file.');
    applyLayout(l);
    onNotice('Layout loaded.');
  }, [layoutImport]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- moving around ----
  const goTo = useCallback((nodeIds: string[], padding = 0.3, maxZoom = 1) => {
    rf.current?.fitView({ nodes: nodeIds.map((id) => ({ id })), padding, maxZoom, duration: 500 });
  }, []);

  // ---- filter: show only one knot (plus its direct neighbours, faded) ----
  const visible = useMemo<Set<string> | null>(() => {
    if (!focusKnot) return null;
    const inside = new Set(story.nodes.filter((n) => belongs(n.id, focusKnot)).map((n) => n.id));
    const vis = new Set(inside);
    for (const e of story.edges) {
      if (inside.has(e.from) && !inside.has(e.to)) vis.add(e.to);
      if (inside.has(e.to) && !inside.has(e.from)) vis.add(e.from);
    }
    return vis;
  }, [focusKnot, story]);

  // ---- the story changed under us (live update): keep what the user did ----
  const prevStory = useRef(story);
  const skipFit = useRef(false); // a live update must not move the camera
  useEffect(() => {
    if (prevStory.current === story) return;
    const old = prevStory.current;
    prevStory.current = story;

    const map = matchNodes(old, story); // new id -> old id
    const inverse = new Map([...map].map(([n, o]) => [o, n]));
    const snap = remapLayout(snapshot(), map);

    moved.current = new Set(Object.keys(snap.positions));
    setNodeColors(snap.nodeColors);
    setCollapsed(new Set(snap.collapsed));
    const auto = layoutStory(story, new Set(snap.collapsed)).positions;
    const stillSelected = new Set(
      nodes.filter((n) => n.selected).map((n) => inverse.get(n.id)).filter((x): x is string => !!x)
    );
    setNodes(
      flow.nodes.map((n) => ({
        ...n,
        position: snap.positions[n.id] ?? auto.get(n.id) ?? n.position,
        selected: stillSelected.has(n.id),
      }))
    );
    setMovedVersion((v) => v + 1);
    setFlash(changedNodes(old, story, map));

    if (focusKnot && !story.nodes.some((n) => n.id === focusKnot)) setFocusKnot(null);
    else if (focusKnot) skipFit.current = true;
    if (activeVar && !story.variables.some((v) => v.name === activeVar)) setActiveVar(null);
  }, [story]); // eslint-disable-line react-hooks/exhaustive-deps

  const firstRun = useRef(true);
  useEffect(() => {
    setNodes((ns) =>
      ns.map((n) => {
        const hidden = !!visible && !visible.has(n.id);
        const className = visible && visible.has(n.id) && focusKnot && !belongs(n.id, focusKnot) ? 'is-ghost' : '';
        return n.hidden === hidden && (n.className ?? '') === className ? n : { ...n, hidden, className };
      })
    );
    if (firstRun.current) { firstRun.current = false; return; }
    if (skipFit.current) { skipFit.current = false; return; }
    const t = setTimeout(() => {
      if (visible) goTo([...visible], 0.2);
      else rf.current?.fitView({ padding: 0.15, maxZoom: 1, duration: 500 });
    }, 80);
    return () => clearTimeout(t);
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- actions from the menu / selection bar ----
  const arrange = useCallback(() => {
    const { positions } = layoutStory(story, collapsed);
    moved.current = new Set();
    setMovedVersion((v) => v + 1);
    setNodes((ns) => ns.map((n) => ({ ...n, position: positions.get(n.id) ?? n.position })));
    setTimeout(() => rf.current?.fitView({ padding: 0.15, maxZoom: 1, duration: 500 }), 80);
  }, [story, collapsed, setNodes]);

  const collapseAll = () => setCollapsed(new Set(story.nodes.filter(hasBody).map((n) => n.id)));
  const expandAll = () => setCollapsed(new Set());

  const saveFile = () => {
    const blob = new Blob([serializeLayout(snapshot())], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = storageKey.replace(/\.(ink|txt)$/i, '') + '.inkviz.json';
    a.click();
    URL.revokeObjectURL(a.href);
    onNotice('Layout file saved to your Downloads. Keep it next to your .ink file.');
  };
  const loadFile = async (file: File) => {
    const l = parseLayoutFile(await file.text());
    if (!l) return onNotice('That file is not a layout file.');
    applyLayout(l);
    onNotice('Layout loaded.');
  };
  const exportMap = async (kind: 'png' | 'svg') => {
    const ghosts = visible && focusKnot ? new Set([...visible].filter((id) => !belongs(id, focusKnot))) : undefined;
    const { svg, width, height } = buildSvg({
      story,
      positions: new Map(nodes.map((n) => [n.id, n.position])),
      colorFor,
      collapsed,
      visible,
      ghosts,
      loops: new Set(flow.edges.filter((e) => e.sourceHandle === 'loop-out').map((e) => e.id)),
      dark: document.documentElement.dataset.theme === 'dark',
    });
    const name = storageKey.replace(/\.(ink|txt)$/i, '') + (focusKnot ? `-${focusKnot}` : '');
    try {
      if (kind === 'svg') downloadBlob(`${name}.svg`, new Blob([svg], { type: 'image/svg+xml' }));
      else downloadBlob(`${name}.png`, await svgToPng(svg, width, height));
      onNotice(`Saved ${name}.${kind} to your Downloads.`);
    } catch (err) {
      onNotice(`Export failed: ${(err as Error).message}`);
    }
  };
  const resetColors = () => { setTypeColors({}); setNodeColors({}); };
  const resetAll = () => {
    removeSaved(storageKey);
    setTypeColors({});
    setNodeColors({});
    setCollapsed(new Set());
    arrange();
  };

  const pickNode = (id: string) => {
    if (visible && !visible.has(id)) setFocusKnot(null);
    setNodes((ns) => ns.map((n) => (n.selected === (n.id === id) ? n : { ...n, selected: n.id === id })));
    setTimeout(() => goTo([id], 0.8, 1.1), visible && !visible.has(id) ? 250 : 0);
  };
  const pickVar = (name: string) => {
    setActiveVar(name);
    const u = usage.find((v) => v.name === name);
    const target = u ? [...new Set([...u.sets, ...u.checks])] : [];
    if (target.length) goTo(target);
  };

  // ---- variables ----
  const usage = useMemo(() => computeVariableUsage(story), [story]);
  const focus: VarFocus = useMemo(() => {
    const u = usage.find((v) => v.name === activeVar);
    return u ? { name: u.name, sets: new Set(u.sets), checks: new Set(u.checks) } : NO_FOCUS;
  }, [usage, activeVar]);

  // ---- selection ----
  const selected = useMemo(() => nodes.filter((n) => n.selected), [nodes]);
  const selectedId = selected.length === 1 ? selected[0].id : null;
  const selectedNode = selectedId ? nodeById.get(selectedId) : undefined;

  // ---- strings ----
  const edges = useMemo(() => {
    let list = flow.edges;
    if (visible) list = list.map((e) => (visible.has(e.source) && visible.has(e.target) ? e : { ...e, hidden: true }));
    if (focus.name) {
      const involved = new Set([...focus.sets, ...focus.checks, 'start']);
      return list.map((e) =>
        involved.has(e.source) && involved.has(e.target) ? e : { ...e, style: { ...e.style, opacity: 0.15 } }
      );
    }
    if (!selectedNode) return list;
    const color = colorFor(selectedNode);
    return list.map((e) =>
      e.source === selectedNode.id || e.target === selectedNode.id
        ? { ...e, zIndex: 1, style: { ...e.style, stroke: color, strokeWidth: 2 }, markerEnd: arrow(color) }
        : { ...e, style: { ...e.style, opacity: 0.2 } }
    );
  }, [flow, visible, focus, selectedNode, colorFor]);

  const kinds = useMemo(() => {
    const present = new Set(story.nodes.map((n) => n.kind));
    return KIND_ORDER.filter((k) => present.has(k));
  }, [story]);
  const knots = useMemo(() => story.nodes.filter((n) => n.kind === 'knot').map((n) => n.id), [story]);
  const varNames = useMemo(() => usage.map((u) => u.name), [usage]);

  return (
    <StyleContext.Provider value={styleCtx}>
      <VarFocusContext.Provider value={focus}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onInit={(i) => { rf.current = i; }}
          onNodeDragStop={(_e, _n, dragged: Node[]) => {
            dragged.forEach((d) => moved.current.add(d.id));
            setMovedVersion((v) => v + 1);
          }}
          onPaneClick={() => setActiveVar(null)}
          nodeTypes={nodeTypes}
          nodesConnectable={false}
          edgesFocusable={false}
          fitView
          fitViewOptions={{ padding: 0.15, maxZoom: 1 }}
          minZoom={0.05}
          maxZoom={1.8}
          onlyRenderVisibleElements
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} color="var(--dots)" />
          <Controls showInteractive={false} />
          <MiniMap
            pannable
            zoomable
            nodeColor={(n) => { const s = nodeById.get(n.id); return s ? colorFor(s) : '#999'; }}
            maskColor="var(--mask)"
          />

          <Panel position="top-left">
            <div className="toprow">
              <Legend kinds={kinds} typeColors={typeColors} onChange={(k, c) => setTypeColors((t) => ({ ...t, [k]: c }))} />
              <ViewMenu
                knots={knots}
                focusKnot={focusKnot}
                onFocus={setFocusKnot}
                onCollapseAll={collapseAll}
                onExpandAll={expandAll}
                onArrange={arrange}
                onSaveFile={saveFile}
                onLoadFile={loadFile}
                onExportPng={() => exportMap('png')}
                onExportSvg={() => exportMap('svg')}
                onResetColors={resetColors}
                onResetAll={resetAll}
              />
            </div>
          </Panel>

          <Panel position="top-center">
            <div className="toprow">
              <SearchBox nodes={story.nodes} varNames={varNames} colorFor={colorFor} onNode={pickNode} onVar={pickVar} />
              {focusKnot && (
                <button className="chip" onClick={() => setFocusKnot(null)}>Only {focusKnot} <span>✕</span></button>
              )}
            </div>
          </Panel>

          {usage.length > 0 && (
            <Panel position="top-right">
              <VariablesPanel usage={usage} nodes={nodeById} active={activeVar} onSelect={setActiveVar} />
            </Panel>
          )}

          {selectedNode && (
            <Panel position="bottom-center">
              <SelectionBar
                node={selectedNode}
                color={colorFor(selectedNode)}
                hasOverride={!!nodeColors[selectedNode.id]}
                collapsible={hasBody(selectedNode)}
                collapsed={collapsed.has(selectedNode.id)}
                owner={ownerOf(selectedNode.id)}
                where={
                  selectedNode.file
                    ? `${selectedNode.file} · line ${selectedNode.line}`
                    : selectedNode.line
                      ? `line ${selectedNode.line}`
                      : undefined
                }
                onColor={(c) => setNodeColors((m) => ({ ...m, [selectedNode.id]: c }))}
                onResetColor={() => setNodeColors((m) => { const { [selectedNode.id]: _, ...rest } = m; return rest; })}
                onToggle={() => toggle(selectedNode.id)}
                onFocus={() => setFocusKnot(ownerOf(selectedNode.id))}
              />
            </Panel>
          )}
        </ReactFlow>
      </VarFocusContext.Provider>
    </StyleContext.Provider>
  );
}
