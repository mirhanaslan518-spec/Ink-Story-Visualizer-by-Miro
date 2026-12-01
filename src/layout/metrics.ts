// The layout has to know how big each card will be BEFORE it is drawn.
// These numbers mirror the CSS in styles.css (.card*). If you change one, change the other.
import { StoryNode } from '../model';

export const NODE_W = 260;
export const MAX_LINES = 8; // lines shown per section; the rest become "+N more"
const MAX_WRAP = 3; // a single line is clamped to 3 wrapped rows

// Conservative characters-per-row estimates (a bit low on purpose, so cards are never taller than guessed).
const CPL = { text: 32, mono: 30, title: 24 };
const LH = { text: 18, mono: 17, title: 20 };

export const MAX_TAGS = 12;
/** Tag chips wrap like words: roughly 7px per letter + padding, in a 232px wide row. */
const tagRows = (tags: string[]) => {
  let rowsUsed = 1, used = 0;
  for (const t of tags.slice(0, MAX_TAGS)) {
    const w = (t.length + 1) * 7 + 18; // "#" + text + chip padding
    if (used > 0 && used + w > 232) { rowsUsed++; used = 0; }
    used += w + 6;
  }
  return rowsUsed;
};

const rows = (s: string, cpl: number) => Math.min(MAX_WRAP, Math.max(1, Math.ceil(s.length / cpl)));

export const hasBody = (n: StoryNode) => n.sections.some((s) => s.lines.length > 0);

export function estimateSize(n: StoryNode, collapsed = false): { width: number; height: number } {
  // card border + head padding + kind row + gap + title rows
  let h = 2 + 24 + 16 + 4 + rows(n.title, CPL.title) * LH.title;
  if (collapsed && hasBody(n)) return { width: NODE_W, height: h + 25 }; // + one summary row
  for (const s of n.sections) {
    if (s.lines.length === 0) continue;
    if (s.kind === 'tags') {
      h += 1 + 9 + 12 + 4 + 11 + tagRows(s.lines) * 22 + (s.lines.length > MAX_TAGS ? LH.mono : 0);
      continue;
    }
    const mono = s.kind !== 'text';
    const cpl = mono ? CPL.mono : CPL.text;
    const lh = mono ? LH.mono : LH.text;
    h += 1 + 9 + 12 + 4 + 11; // divider + padding + label
    for (const l of s.lines.slice(0, MAX_LINES)) h += rows(l, cpl) * lh;
    if (s.lines.length > MAX_LINES) h += LH.mono;
  }
  return { width: NODE_W, height: h };
}
