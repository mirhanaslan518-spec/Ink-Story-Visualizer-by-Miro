// Everything the user customises (dragged positions, colors, collapsed cards) lives here,
// NEVER in the .ink file. It is kept in the browser automatically and can be exported as a
// small "sidecar" file:  mystory.inkviz.json
import { NodeKind } from './model';

export interface LayoutFile {
  version: 1;
  positions: Record<string, { x: number; y: number }>; // only nodes the user moved
  typeColors: Partial<Record<NodeKind, string>>;
  nodeColors: Record<string, string>;
  collapsed: string[];
}

export const emptyLayout = (): LayoutFile => ({ version: 1, positions: {}, typeColors: {}, nodeColors: {}, collapsed: [] });

const HEX = /^#[0-9a-fA-F]{6}$/;
const KINDS: NodeKind[] = ['start', 'knot', 'stitch', 'function', 'choice', 'gather', 'end'];

/** Read a layout file; returns null if it isn't one. Bad entries are dropped, never trusted. */
export function parseLayoutFile(text: string): LayoutFile | null {
  try {
    const raw = JSON.parse(text);
    if (!raw || typeof raw !== 'object' || raw.version !== 1) return null;
    const out = emptyLayout();
    for (const [id, p] of Object.entries(raw.positions ?? {})) {
      const { x, y } = (p ?? {}) as { x?: unknown; y?: unknown };
      if (typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y)) {
        out.positions[id] = { x, y };
      }
    }
    for (const k of KINDS) {
      const c = (raw.typeColors ?? {})[k];
      if (typeof c === 'string' && HEX.test(c)) out.typeColors[k] = c;
    }
    for (const [id, c] of Object.entries(raw.nodeColors ?? {})) {
      if (typeof c === 'string' && HEX.test(c)) out.nodeColors[id] = c;
    }
    if (Array.isArray(raw.collapsed)) out.collapsed = raw.collapsed.filter((x: unknown) => typeof x === 'string');
    return out;
  } catch {
    return null;
  }
}

export const serializeLayout = (l: LayoutFile) => JSON.stringify(l, null, 2);

/** Forget entries for nodes that no longer exist in the story. */
export function pruneLayout(l: LayoutFile, ids: Set<string>): LayoutFile {
  const keep = <T,>(rec: Record<string, T>) => Object.fromEntries(Object.entries(rec).filter(([id]) => ids.has(id)));
  return {
    version: 1,
    positions: keep(l.positions),
    typeColors: { ...l.typeColors },
    nodeColors: keep(l.nodeColors),
    collapsed: l.collapsed.filter((id) => ids.has(id)),
  };
}

// ---- browser storage (safe to call anywhere; silently does nothing if unavailable) ----
const PREFIX = 'inkviz:layout:';

export function loadSaved(key: string): LayoutFile | null {
  try {
    const t = localStorage.getItem(PREFIX + key);
    return t ? parseLayoutFile(t) : null;
  } catch {
    return null;
  }
}
export function saveTo(key: string, l: LayoutFile): void {
  try { localStorage.setItem(PREFIX + key, serializeLayout(l)); } catch { /* storage full or blocked */ }
}
export function removeSaved(key: string): void {
  try { localStorage.removeItem(PREFIX + key); } catch { /* ignore */ }
}
