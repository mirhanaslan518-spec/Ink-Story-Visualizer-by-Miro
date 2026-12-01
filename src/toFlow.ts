import { Edge, MarkerType, Node } from 'reactflow';
import { Story } from './model';
import { edgeKey } from './layout/layoutGraph';
import { layoutStory } from './layout/layoutStory';
import type { NodeData } from './nodes/StoryNodeView';

export const EDGE_COLOR = '#9a9aa1'; // readable on both light and dark backgrounds

export const arrow = (color: string) => ({ type: MarkerType.ArrowClosed, color, width: 14, height: 14 });

/** Story -> positioned React Flow nodes and edges. */
export function buildFlow(story: Story): { nodes: Node<NodeData>[]; edges: Edge[] } {
  const { positions, backEdges } = layoutStory(story);
  const byId = new Map(story.nodes.map((n) => [n.id, n]));

  const nodes: Node<NodeData>[] = story.nodes.map((n) => ({
    id: n.id,
    type: 'story',
    position: positions.get(n.id) ?? { x: 0, y: 0 },
    data: { node: n },
  }));

  const edges: Edge[] = story.edges.map((e) => {
    const isLoop = backEdges.has(edgeKey(e.from, e.to));
    // A choice that has a condition shows it on its string.
    const condition =
      e.type === 'choice'
        ? byId.get(e.to)?.sections.find((s) => s.kind === 'checks')?.lines.join(' and ')
        : undefined;
    return {
      id: e.id,
      source: e.from,
      target: e.to,
      sourceHandle: isLoop ? 'loop-out' : undefined,
      targetHandle: isLoop ? 'loop-in' : undefined,
      label: condition ?? (e.type === 'tunnel' ? 'tunnel' : e.type === 'thread' ? 'thread' : undefined),
      labelBgPadding: [6, 3] as [number, number],
      labelBgBorderRadius: 6,
      labelBgStyle: { fill: 'var(--surface)', fillOpacity: 0.95 },
      style: {
        stroke: EDGE_COLOR,
        strokeWidth: 1.5,
        ...(e.implicit ? { strokeDasharray: '5 5' } : {}),
        // tunnels, threads and function calls are "side trips": dotted
        ...(e.type === 'tunnel' || e.type === 'thread' || e.type === 'call' ? { strokeDasharray: '2 5', strokeLinecap: 'round' as const } : {}),
      },
      markerEnd: arrow(EDGE_COLOR),
    };
  });

  return { nodes, edges };
}
