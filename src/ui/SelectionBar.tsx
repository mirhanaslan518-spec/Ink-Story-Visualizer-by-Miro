import { StoryNode } from '../model';

interface Props {
  node: StoryNode;
  color: string;
  hasOverride: boolean;
  collapsible: boolean;
  collapsed: boolean;
  owner: string; // the knot this node belongs to
  where?: string; // file and line in the .ink source
  onColor: (color: string) => void;
  onResetColor: () => void;
  onToggle: () => void;
  onFocus: () => void;
}

/** A small floating bar for whichever node is selected. */
export default function SelectionBar(p: Props) {
  return (
    <div className="sel">
      <label className="sel__swatch" title="Change this node's color">
        <input type="color" value={p.color} onChange={(e) => p.onColor(e.target.value)} />
        <i style={{ background: p.color }} />
      </label>
      <span className="sel__title">{p.node.title}</span>
      {p.where && <span className="sel__where">{p.where}</span>}
      {p.hasOverride && <button onClick={p.onResetColor}>Reset color</button>}
      {p.collapsible && <button onClick={p.onToggle}>{p.collapsed ? 'Expand' : 'Collapse'}</button>}
      <button onClick={p.onFocus}>Show only {p.owner}</button>
    </div>
  );
}
