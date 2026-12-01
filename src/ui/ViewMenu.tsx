import { ChangeEvent, useEffect, useRef, useState } from 'react';

interface Props {
  knots: string[];
  focusKnot: string | null;
  onFocus: (knot: string | null) => void;
  onCollapseAll: () => void;
  onExpandAll: () => void;
  onArrange: () => void;
  onSaveFile: () => void;
  onLoadFile: (file: File) => void;
  onExportPng: () => void;
  onExportSvg: () => void;
  onResetColors: () => void;
  onResetAll: () => void;
}

export default function ViewMenu(p: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const run = (fn: () => void) => () => { fn(); setOpen(false); };
  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) p.onLoadFile(f);
    e.target.value = '';
    setOpen(false);
  };

  return (
    <div className="menu" ref={root}>
      <button className="menu__btn" onClick={() => setOpen((o) => !o)}>View</button>
      {open && (
        <div className="menu__pop">
          <div className="menu__group">Show</div>
          <select
            className="menu__select"
            value={p.focusKnot ?? ''}
            onChange={(e) => { p.onFocus(e.target.value || null); setOpen(false); }}
          >
            <option value="">Whole story</option>
            {p.knots.map((k) => <option key={k} value={k}>Only {k}</option>)}
          </select>

          <div className="menu__group">Cards</div>
          <button onClick={run(p.onCollapseAll)}>Collapse all</button>
          <button onClick={run(p.onExpandAll)}>Expand all</button>
          <button onClick={run(p.onArrange)}>Auto-arrange</button>

          <div className="menu__group">Export what you see</div>
          <button onClick={run(p.onExportPng)}>Image (PNG)…</button>
          <button onClick={run(p.onExportSvg)}>Vector (SVG)…</button>

          <div className="menu__group">Layout and colors</div>
          <div className="menu__note">Saved automatically in this browser.</div>
          <button onClick={run(p.onSaveFile)}>Save layout file…</button>
          <button onClick={() => fileInput.current?.click()}>Load layout file…</button>
          <button onClick={run(p.onResetColors)}>Reset colors</button>
          <button className="menu__danger" onClick={run(p.onResetAll)}>Reset layout and colors</button>
          <input ref={fileInput} type="file" accept=".json" hidden onChange={onFile} />
        </div>
      )}
    </div>
  );
}
