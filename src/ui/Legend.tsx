import { DEFAULT_COLORS, KIND_LABEL, NodeKind } from '../model';

interface Props {
  kinds: NodeKind[];
  typeColors: Partial<Record<NodeKind, string>>;
  onChange: (kind: NodeKind, color: string) => void;
}

/** The colour key. Click a dot to change the colour of every node of that type. */
export default function Legend({ kinds, typeColors, onChange }: Props) {
  return (
    <div className="legend">
      {kinds.map((k) => {
        const color = typeColors[k] ?? DEFAULT_COLORS[k];
        return (
          <label key={k} className="legend__item" title={`Change the ${KIND_LABEL[k].toLowerCase()} color`}>
            <input type="color" value={color} onChange={(e) => onChange(k, e.target.value)} />
            <i style={{ background: color }} />
            <span className="legend__text">{KIND_LABEL[k]}</span>
          </label>
        );
      })}
    </div>
  );
}
