import { useState } from 'react';
import { useReactFlow } from 'reactflow';
import { StoryNode } from './model';
import { VarUsage } from './variables';

interface Props {
  usage: VarUsage[];
  nodes: Map<string, StoryNode>;
  active: string | null;
  onSelect: (name: string | null) => void;
}

function label(n: StoryNode): string {
  const parent = n.id.split('.')[0];
  return n.kind !== 'knot' && n.id.includes('.') ? `${parent} › ${n.title}` : n.title;
}

export default function VariablesPanel({ usage, nodes, active, onSelect }: Props) {
  const { fitView } = useReactFlow();
  const [open, setOpen] = useState(false); // starts as a small pill

  const pick = (u: VarUsage) => {
    if (active === u.name) return onSelect(null);
    onSelect(u.name);
    const ids = [...new Set([...u.sets, ...u.checks])];
    if (ids.length) fitView({ nodes: ids.map((id) => ({ id })), padding: 0.3, maxZoom: 1, duration: 500 });
  };
  const goTo = (id: string) => fitView({ nodes: [{ id }], padding: 0.8, maxZoom: 1.1, duration: 500 });

  const Group = ({ title, ids }: { title: string; ids: string[] }) => (
    <div className="vars__group">
      <div className="vars__gtitle">{title}</div>
      {ids.length === 0 ? (
        <div className="vars__none">nowhere</div>
      ) : (
        ids.map((id) => (
          <button key={id} className="vars__node" onClick={() => goTo(id)}>
            {nodes.has(id) ? label(nodes.get(id)!) : id}
          </button>
        ))
      )}
    </div>
  );

  return (
    <div className={`vars ${open ? '' : 'vars--closed'}`}>
      <button className="vars__head" onClick={() => setOpen((o) => !o)}>
        <span>Variables</span>
        {!open && active ? <span className="vars__on">{active}</span> : <span className="vars__count">{usage.length}</span>}
        <span className={`vars__chev ${open ? 'vars__chev--open' : ''}`}>›</span>
      </button>

      {open && (
        <div className="vars__list">
          {usage.map((u) => {
            const on = active === u.name;
            const note =
              u.sets.length + u.checks.length === 0
                ? 'unused'
                : `changed in ${u.sets.length} · checked in ${u.checks.length}`;
            return (
              <div key={u.name}>
                <button className={`vars__row ${on ? 'vars__row--on' : ''}`} onClick={() => pick(u)}>
                  <span className="vars__top">
                    <span className="vars__name">{u.name}</span>
                    {u.kind !== 'var' && <span className="vars__kind">{u.kind}</span>}
                    <span className="vars__val">{u.value}</span>
                  </span>
                  <span className="vars__note">
                    {note}
                    {u.checks.length === 0 && u.sets.length > 0 && <em> · never checked</em>}
                  </span>
                </button>
                {on && (
                  <div className="vars__detail">
                    <Group title="Changed in" ids={u.sets} />
                    <Group title="Checked in" ids={u.checks} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
