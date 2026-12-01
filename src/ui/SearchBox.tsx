import { KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { StoryNode } from '../model';

interface Props {
  nodes: StoryNode[];
  varNames: string[];
  colorFor: (n: StoryNode) => string;
  onNode: (id: string) => void;
  onVar: (name: string) => void;
}

type Result =
  | { type: 'var'; name: string }
  | { type: 'node'; node: StoryNode; why: string };

const lower = (s: string) => s.toLowerCase();

export default function SearchBox({ nodes, varNames, colorFor, onNode, onVar }: Props) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  // "/" or Ctrl/Cmd+K jumps to the search box
  useEffect(() => {
    const h = (e: globalThis.KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if ((e.key === '/' && !typing) || ((e.metaKey || e.ctrlKey) && lower(e.key) === 'k')) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const results = useMemo<Result[]>(() => {
    const t = lower(q.trim());
    if (!t) return [];
    const vars: Result[] = varNames.filter((v) => lower(v).includes(t)).slice(0, 3).map((name) => ({ type: 'var', name }));
    const byName: Result[] = [];
    const other: Result[] = [];
    for (const n of nodes) {
      if (lower(n.title).includes(t) || lower(n.id).includes(t)) {
        byName.push({ type: 'node', node: n, why: 'name' });
        continue;
      }
      const hit = n.sections.find((s) => s.lines.some((l) => lower(l).includes(t)));
      if (hit) other.push({ type: 'node', node: n, why: hit.kind === 'text' ? 'dialogue' : hit.kind === 'tags' ? 'tag' : hit.kind === 'calls' ? 'function' : 'variable' });
    }
    return [...vars, ...byName, ...other].slice(0, 12);
  }, [q, nodes, varNames]);

  const pick = (r: Result | undefined) => {
    if (!r) return;
    if (r.type === 'var') onVar(r.name);
    else onNode(r.node.id);
    setQ('');
    setOpen(false);
    input.current?.blur();
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(i + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter') pick(results[idx]);
    else if (e.key === 'Escape') { setQ(''); setOpen(false); input.current?.blur(); }
  };

  return (
    <div className="search">
      <input
        ref={input}
        value={q}
        placeholder="Search anything"
        onChange={(e) => { setQ(e.target.value); setIdx(0); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={onKey}
      />
      {open && q.trim() && (
        <div className="search__pop">
          {results.length === 0 && <div className="search__empty">No matches</div>}
          {results.map((r, i) => (
            <button
              key={r.type === 'var' ? `v:${r.name}` : r.node.id}
              className={`search__row ${i === idx ? 'search__row--on' : ''}`}
              onMouseDown={(e) => { e.preventDefault(); pick(r); }}
              onMouseEnter={() => setIdx(i)}
            >
              {r.type === 'var' ? (
                <>
                  <span className="search__var">var</span>
                  <span className="search__name">{r.name}</span>
                  <span className="search__why">follow variable</span>
                </>
              ) : (
                <>
                  <i style={{ background: colorFor(r.node) }} />
                  <span className="search__name">{r.node.title}</span>
                  <span className="search__why">{r.why}</span>
                </>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
