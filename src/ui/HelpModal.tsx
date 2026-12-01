import { useEffect } from 'react';
import { DEFAULT_COLORS, KIND_LABEL, NodeKind } from '../model';

const KINDS: [NodeKind, string][] = [
  ['start', 'every VAR / CONST / LIST and its starting value'],
  ['knot', 'a main node:  === name ==='],
  ['stitch', 'a sub-node inside a knot:  = name'],
  ['function', 'a function; callers link to it'],
  ['choice', 'a choice: once (*), sticky (+) or fallback'],
  ['gather', 'where choices come back together'],
  ['end', 'the story or thread ends: DONE / END'],
];

const Line = ({ dash, color = '#9a9aa1' }: { dash?: string; color?: string }) => (
  <svg className="help__line" width="44" height="8" viewBox="0 0 44 8">
    <line x1="2" y1="4" x2="42" y2="4" stroke={color} strokeWidth="1.8" strokeDasharray={dash} strokeLinecap="round" />
  </svg>
);

export default function HelpModal({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);

  return (
    <div className="help-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="help" role="dialog" aria-label="How it works">
        <h2>How it works</h2>
        <p className="help__lead">A read-only map of your Ink story. Your .ink files are never changed.</p>

        <div className="help__grid">
          <section>
            <h3>The boxes</h3>
            <ul>
              {KINDS.map(([k, text]) => (
                <li key={k}>
                  <i className="help__dot" style={{ background: DEFAULT_COLORS[k] }} />
                  <span><b>{KIND_LABEL[k]}</b>: {text}</span>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h3>The strings</h3>
            <ul>
              <li><Line /> a choice or divert</li>
              <li><Line dash="5 5" /> the story flows on by itself</li>
              <li><Line dash="2 5" /> a tunnel, a thread or a function call</li>
            </ul>
            <p>A condition such as <b>money &gt;= 20</b> is written on the string of its choice. Loops back up leave from the right side. Click a box to light up its strings.</p>
          </section>

          <section>
            <h3>Follow a variable</h3>
            <p>Click a name in the <b>Variables</b> panel. Boxes that change or check it stay bright, the lines that mention it are highlighted, the rest fade. Click the background to clear.</p>
          </section>

          <section>
            <h3>Find your way</h3>
            <p>Press <kbd>/</kbd> to search names, variables, tags and dialogue. <b>View → Only…</b> shows one knot and its neighbours.</p>
          </section>

          <section>
            <h3>Make it yours</h3>
            <p>Drag boxes anywhere. Click a colored dot at the top left to recolor a whole type, or select a box for its own color. The little arrow on a box collapses it. All of this is remembered automatically; <b>View → Save layout file</b> keeps a copy you can move.</p>
          </section>

          <section>
            <h3>Live update</h3>
            <p>In Chrome or Edge, open your story with <b>Open .ink file</b> or <b>Open folder</b> (for stories split with INCLUDE) and keep it open. Every time you save in Inky, the map updates and changed boxes flash. Click <b>Live</b> to pause.</p>
          </section>

          <section>
            <h3>Export</h3>
            <p><b>View → Export</b> saves what you see (including a focused knot) as a PNG image or an SVG you can edit in a vector app.</p>
          </section>

          <section>
            <h3>Keys</h3>
            <p><kbd>/</kbd> or <kbd>Ctrl</kbd>+<kbd>K</kbd> search &nbsp; <kbd>?</kbd> this help &nbsp; <kbd>Esc</kbd> close</p>
          </section>
        </div>

        <div className="help__foot">
          <button className="btn btn--primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}
