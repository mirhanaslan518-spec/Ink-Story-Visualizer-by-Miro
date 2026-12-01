// Draws the map as a stand-alone SVG, using the same card sizes as the screen (see layout/metrics.ts).
// Pure text-in, text-out: no browser needed, so it can be tested. PNG export renders this SVG.
import { KIND_LABEL, SECTION_LABEL, Story, StoryNode } from '../model';
import { estimateSize, MAX_LINES, MAX_TAGS, NODE_W } from '../layout/metrics';

export interface ExportOptions {
  story: Story;
  positions: Map<string, { x: number; y: number }>; // where each card is right now
  colorFor: (n: StoryNode) => string;
  collapsed: Set<string>;
  visible: Set<string> | null; // null = the whole story
  ghosts?: Set<string>; // shown faded (neighbours outside the focused knot)
  loops: Set<string>; // ids of edges that loop back up
  dark: boolean;
}

const THEME = {
  light: { bg: '#dcdce1', surface: '#f7f7fa', text: '#1d1d1f', muted: '#6e6e73', line: '#cbcbd2', chip: '#e6e6eb' },
  dark: { bg: '#17171a', surface: '#242427', text: '#f5f5f7', muted: '#98989e', line: '#3b3b40', chip: '#313135' },
};
const EDGE = '#9a9aa1';
// (single quotes inside: these go into double-quoted XML attributes)
const SANS = "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Inter, system-ui, sans-serif";
const MONO = "'SF Mono', ui-monospace, 'Cascadia Mono', Consolas, monospace";
const PAD = 48;

export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Break text into at most `maxRows` rows of about `cpl` characters, cutting with "…" if it does not fit. */
export function wrap(text: string, cpl: number, maxRows = 3): string[] {
  const rows: string[] = [];
  let cur = '';
  const push = () => { rows.push(cur); cur = ''; };
  for (let word of text.split(/\s+/).filter(Boolean)) {
    while (word.length > cpl) { // a very long word is chopped
      if (cur) push();
      rows.push(word.slice(0, cpl));
      word = word.slice(cpl);
    }
    if (!cur) cur = word;
    else if ((cur + ' ' + word).length <= cpl) cur += ' ' + word;
    else { push(); cur = word; }
  }
  if (cur) push();
  if (rows.length === 0) rows.push('');
  if (rows.length > maxRows) {
    const kept = rows.slice(0, maxRows);
    kept[maxRows - 1] = kept[maxRows - 1].slice(0, Math.max(0, cpl - 1)).trimEnd() + '…';
    return kept;
  }
  return rows;
}

const NOUN: Record<string, [string, string]> = {
  variables: ['variable', 'variables'], text: ['line', 'lines'], tags: ['tag', 'tags'],
  checks: ['check', 'checks'], changes: ['change', 'changes'], calls: ['call', 'calls'], diverts: ['divert', 'diverts'],
};
NOUN.diverts = ['divert', 'diverts'];

function card(n: StoryNode, x: number, y: number, o: ExportOptions): string {
  const t = THEME[o.dark ? 'dark' : 'light'];
  const color = o.colorFor(n);
  const isCollapsed = o.collapsed.has(n.id) && n.sections.some((s) => s.lines.length > 0);
  const { height } = estimateSize(n, isCollapsed);
  const faded = o.ghosts?.has(n.id) ? ' opacity="0.38"' : '';
  const out: string[] = [];

  out.push(`<g class="node"${faded} transform="translate(${x} ${y})">`);
  out.push(`<rect width="${NODE_W}" height="${height}" rx="14" fill="${t.surface}" stroke="${t.line}"/>`);

  // header: type label, then title
  const sub = n.kind === 'choice' ? (n.fallback ? '· fallback' : n.sticky ? '· sticky' : '· once') : '';
  out.push(`<circle cx="17.5" cy="21" r="3.5" fill="${color}"/>`);
  out.push(`<text x="26" y="25" font-family="${SANS}" font-size="11" font-weight="500" fill="${color}">${esc(KIND_LABEL[n.kind])}${sub ? `<tspan dx="4" fill="${t.muted}" font-weight="400">${esc(sub)}</tspan>` : ''}</text>`);
  const title = wrap(n.title, 24, 3);
  title.forEach((row, i) => {
    out.push(`<text x="14" y="${33 + i * 20 + 15}" font-family="${SANS}" font-size="15" font-weight="600" fill="${t.text}">${esc(row)}</text>`);
  });
  let cy = 2 + 24 + 16 + 4 + title.length * 20 - 1; // matches estimateSize()

  if (isCollapsed) {
    const summary = n.sections.filter((s) => s.lines.length).map((s) => `${s.lines.length} ${NOUN[s.kind][s.lines.length === 1 ? 0 : 1]}`).join(' · ');
    out.push(`<text x="14" y="${cy + 9}" font-family="${SANS}" font-size="11.5" fill="${t.muted}">${esc(summary)}</text>`);
  } else {
    for (const s of n.sections) {
      if (s.lines.length === 0) continue;
      out.push(`<line x1="0" x2="${NODE_W}" y1="${cy + 0.5}" y2="${cy + 0.5}" stroke="${t.line}"/>`);
      out.push(`<text x="14" y="${cy + 1 + 9 + 9}" font-family="${SANS}" font-size="10" font-weight="600" letter-spacing="0.6" fill="${t.muted}">${esc(SECTION_LABEL[s.kind].toUpperCase())}</text>`);
      cy += 1 + 9 + 12 + 4;
      if (s.kind === 'tags') {
        let cx = 14, row = 0;
        for (const tag of s.lines.slice(0, MAX_TAGS)) {
          const w = (tag.length + 1) * 7 + 18;
          if (cx > 14 && cx + w > 14 + 232) { cx = 14; row++; }
          out.push(`<rect x="${cx}" y="${cy + row * 22}" width="${w}" height="18" rx="9" fill="${t.chip}"/>`);
          out.push(`<text x="${cx + 9}" y="${cy + row * 22 + 12.5}" font-family="${SANS}" font-size="11" fill="${t.muted}">#${esc(tag)}</text>`);
          cx += w + 6;
        }
        cy += (row + 1) * 22;
        if (s.lines.length > MAX_TAGS) {
          out.push(`<text x="14" y="${cy + 12}" font-family="${SANS}" font-size="11.5" fill="${t.muted}">+${s.lines.length - MAX_TAGS} more</text>`);
          cy += 17;
        }
      } else {
        const mono = s.kind !== 'text';
        const lh = mono ? 17 : 18;
        for (const line of s.lines.slice(0, MAX_LINES)) {
          for (const row of wrap(line, mono ? 30 : 32, 3)) {
            out.push(`<text x="14" y="${cy + lh - 5}" font-family="${mono ? MONO : SANS}" font-size="${mono ? 11.5 : 12.5}" fill="${t.text}" xml:space="preserve">${esc(row)}</text>`);
            cy += lh;
          }
        }
        if (s.lines.length > MAX_LINES) {
          out.push(`<text x="14" y="${cy + 12}" font-family="${SANS}" font-size="11.5" fill="${t.muted}">+${s.lines.length - MAX_LINES} more</text>`);
          cy += 17;
        }
      }
      cy += 11;
    }
  }
  out.push('</g>');
  return out.join('');
}

export function buildSvg(o: ExportOptions): { svg: string; width: number; height: number } {
  const t = THEME[o.dark ? 'dark' : 'light'];
  const nodes = o.story.nodes.filter((n) => (!o.visible || o.visible.has(n.id)) && o.positions.has(n.id));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const size = new Map(nodes.map((n) => [n.id, estimateSize(n, o.collapsed.has(n.id))]));

  // bounding box (loops swing out to the right, so leave room)
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of nodes) {
    const p = o.positions.get(n.id)!, s = size.get(n.id)!;
    minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x + s.width); maxY = Math.max(maxY, p.y + s.height);
  }
  if (nodes.length === 0) { minX = minY = 0; maxX = maxY = 200; }
  const hasLoops = o.story.edges.some((e) => o.loops.has(e.id) && byId.has(e.from) && byId.has(e.to));
  const width = Math.ceil(maxX - minX + PAD * 2 + (hasLoops ? 90 : 0));
  const height = Math.ceil(maxY - minY + PAD * 2);
  const ox = PAD - minX, oy = PAD - minY;

  const parts: string[] = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`);
  parts.push('<title>Ink story map</title>');
  parts.push(`<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path d="M0 1 L9 5 L0 9 z" fill="${EDGE}"/></marker></defs>`);
  parts.push(`<rect width="${width}" height="${height}" fill="${t.bg}"/>`);

  // strings first, so cards sit on top of them
  parts.push('<g class="edges" fill="none">');
  const labels: string[] = [];
  for (const e of o.story.edges) {
    const a = byId.get(e.from), b = byId.get(e.to);
    if (!a || !b) continue;
    const pa = o.positions.get(a.id)!, pb = o.positions.get(b.id)!;
    const sa = size.get(a.id)!, sb = size.get(b.id)!;
    const loop = o.loops.has(e.id);
    let x1: number, y1: number, x2: number, y2: number, c1x: number, c1y: number, c2x: number, c2y: number;
    if (loop) {
      x1 = pa.x + sa.width + ox; y1 = pa.y + sa.height * 0.65 + oy;
      x2 = pb.x + sb.width + ox; y2 = pb.y + sb.height * 0.35 + oy;
      const d = 70;
      c1x = x1 + d; c1y = y1; c2x = x2 + d; c2y = y2;
    } else {
      x1 = pa.x + sa.width / 2 + ox; y1 = pa.y + sa.height + oy;
      x2 = pb.x + sb.width / 2 + ox; y2 = pb.y + oy;
      const c = Math.max(40, Math.abs(y2 - y1) / 2);
      c1x = x1; c1y = y1 + c; c2x = x2; c2y = y2 - c;
    }
    const side = e.type === 'tunnel' || e.type === 'thread' || e.type === 'call';
    const dash = e.implicit ? ' stroke-dasharray="5 5"' : side ? ' stroke-dasharray="2 5" stroke-linecap="round"' : '';
    const ghost = o.ghosts && (o.ghosts.has(a.id) || o.ghosts.has(b.id)) ? ' opacity="0.45"' : '';
    parts.push(`<path d="M${x1} ${y1} C${c1x} ${c1y} ${c2x} ${c2y} ${x2} ${y2}" stroke="${EDGE}" stroke-width="1.5"${dash}${ghost} marker-end="url(#arrow)"/>`);

    const cond = e.type === 'choice' ? b.sections.find((s) => s.kind === 'checks')?.lines.join(' and ') : undefined;
    const label = cond ?? (e.type === 'tunnel' ? 'tunnel' : e.type === 'thread' ? 'thread' : undefined);
    if (label) {
      const mx = (x1 + 3 * c1x + 3 * c2x + x2) / 8, my = (y1 + 3 * c1y + 3 * c2y + y2) / 8;
      const w = Math.min(label.length, 40) * 6.2 + 14;
      const shown = label.length > 40 ? label.slice(0, 39) + '…' : label;
      labels.push(`<rect x="${mx - w / 2}" y="${my - 9}" width="${w}" height="18" rx="6" fill="${t.surface}" fill-opacity="0.95"/><text x="${mx}" y="${my + 4}" text-anchor="middle" font-family="${SANS}" font-size="11" fill="${t.muted}">${esc(shown)}</text>`);
    }
  }
  parts.push('</g>');
  for (const n of nodes) {
    const p = o.positions.get(n.id)!;
    parts.push(card(n, p.x + ox, p.y + oy, o));
  }
  parts.push(`<g class="labels">${labels.join('')}</g>`);
  parts.push('</svg>');
  return { svg: parts.join('\n'), width, height };
}
