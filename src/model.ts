// Internal data model: Story -> Nodes -> Sections -> Edges.
// The parser (Sprint 1) will produce a Story; the canvas only ever reads it.

export type NodeKind = 'start' | 'knot' | 'stitch' | 'function' | 'choice' | 'gather' | 'end';

export type SectionKind = 'variables' | 'text' | 'tags' | 'checks' | 'changes' | 'calls' | 'diverts';

export interface Section {
  kind: SectionKind;
  lines: string[];
}

export interface StoryNode {
  id: string;
  kind: NodeKind;
  title: string;
  sections: Section[];
  color?: string; // per-node override (Sprint 4)
  line?: number; // 1-based line in its .ink file where this node starts
  file?: string; // which .ink file (only set for multi-file stories)
  sticky?: boolean; // choices: + (stays available) vs * (once only)
  fallback?: boolean; // choices: the automatic "* ->" fallback
}

export interface StoryEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
  type: 'choice' | 'divert' | 'flow' | 'tunnel' | 'thread' | 'call';
  implicit?: boolean; // true when Ink flows here without an explicit -> (e.g. knot into its first stitch)
}

export interface VariableDecl {
  name: string;
  kind: 'var' | 'const' | 'list';
  value: string;
  line: number;
  file?: string;
}

export interface Story {
  nodes: StoryNode[];
  edges: StoryEdge[];
  variables: VariableDecl[];
}

export const KIND_LABEL: Record<NodeKind, string> = {
  start: 'Variables',
  knot: 'Main node',
  stitch: 'Sub-node',
  function: 'Function',
  choice: 'Branch',
  gather: 'Gather',
  end: 'End',
};

export const SECTION_LABEL: Record<SectionKind, string> = {
  variables: 'Variables',
  text: 'Text',
  tags: 'Tags',
  checks: 'Checks',
  changes: 'Changes',
  calls: 'Calls',
  diverts: 'Leads to',
};

// Apple system colors
export const DEFAULT_COLORS: Record<NodeKind, string> = {
  start: '#8e8e93',
  knot: '#0a84ff',
  stitch: '#30b0c7',
  function: '#5e5ce6',
  choice: '#ff9f0a',
  gather: '#bf5af2',
  end: '#ff453a',
};
