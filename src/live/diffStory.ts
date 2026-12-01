// When the story changes (you saved in Inky), we want the nodes you moved, recolored or collapsed
// to stay that way. Node ids can shift (inserting a choice renumbers the ones after it), so we match
// the old nodes to the new ones by what they ARE, not just by id.
import { Story } from '../model';
import { LayoutFile } from '../layoutStore';

const ownerOf = (id: string) => id.split('.')[0].split('>')[0];
const NAMED = new Set(['start', 'knot', 'stitch']); // their id is their name, so it is trustworthy

/** Returns newId -> oldId for every node that survived the edit. */
export function matchNodes(oldStory: Story, newStory: Story): Map<string, string> {
  const map = new Map<string, string>();
  const usedOld = new Set<string>();
  const oldById = new Map(oldStory.nodes.map((n) => [n.id, n]));
  const take = (newId: string, oldId: string) => { map.set(newId, oldId); usedOld.add(oldId); };

  // 1. knots, stitches and the start node: same name = same node
  for (const n of newStory.nodes) {
    const o = oldById.get(n.id);
    if (o && o.kind === n.kind && NAMED.has(n.kind)) take(n.id, o.id);
  }

  // 1b. a knot / stitch / function that was renamed: nothing else changed about it
  const sig = (n: Story['nodes'][number]) => `${n.kind}|${JSON.stringify(n.sections)}`;
  const count = (list: Story['nodes'], pick: (n: Story['nodes'][number]) => string) => {
    const c = new Map<string, number>();
    for (const n of list) c.set(pick(n), (c.get(pick(n)) ?? 0) + 1);
    return c;
  };
  const freeOld = oldStory.nodes.filter((o) => NAMED.has(o.kind) && o.kind !== 'start' && !usedOld.has(o.id) && o.sections.length > 0);
  const freeNew = newStory.nodes.filter((n) => NAMED.has(n.kind) && n.kind !== 'start' && !map.has(n.id) && n.sections.length > 0);
  const oldCount = count(freeOld, sig);
  const newCount = count(freeNew, sig);
  for (const n of freeNew) {
    if (newCount.get(sig(n)) !== 1 || oldCount.get(sig(n)) !== 1) continue;
    const o = freeOld.find((x) => sig(x) === sig(n));
    if (o) take(n.id, o.id);
  }
  // the owner names that changed, so the choices inside a renamed knot still find their old selves
  const ownerRename = new Map<string, string>();
  for (const [newId, oldId] of map) if (newId !== oldId && NAMED.has(oldById.get(oldId)!.kind)) ownerRename.set(ownerOf(oldId), ownerOf(newId));

  // 2. choices and gathers: same knot + same kind + same text (survives renumbering)
  const key = (n: { id: string; kind: string; title: string }) => `${ownerOf(n.id)}|${n.kind}|${n.title}`;
  const oldKey = (n: { id: string; kind: string; title: string }) =>
    `${ownerRename.get(ownerOf(n.id)) ?? ownerOf(n.id)}|${n.kind}|${n.title}`;
  const pool = new Map<string, string[]>();
  for (const o of oldStory.nodes) {
    if (usedOld.has(o.id) || o.kind === 'end') continue;
    pool.set(oldKey(o), [...(pool.get(oldKey(o)) ?? []), o.id]);
  }
  for (const n of newStory.nodes) {
    if (map.has(n.id) || n.kind === 'end') continue;
    const list = pool.get(key(n));
    if (list?.length) take(n.id, list.shift()!);
  }

  // 3. what is left: same id and kind (you are probably editing that choice's text right now)
  for (const n of newStory.nodes) {
    if (map.has(n.id) || n.kind === 'end') continue;
    const o = oldById.get(n.id);
    if (o && o.kind === n.kind && !usedOld.has(o.id)) take(n.id, o.id);
  }

  // 4. end nodes follow their parent
  for (const n of newStory.nodes) {
    if (map.has(n.id) || n.kind !== 'end') continue;
    const [parent, what] = n.id.split('>');
    const oldParent = map.get(parent);
    const candidate = oldParent ? `${oldParent}>${what}` : undefined;
    if (candidate && oldById.has(candidate) && !usedOld.has(candidate)) take(n.id, candidate);
  }
  return map;
}

/** Re-key a saved layout (old ids) so it fits the new story (new ids). */
export function remapLayout(layout: LayoutFile, map: Map<string, string>): LayoutFile {
  const inverse = new Map([...map].map(([n, o]) => [o, n]));
  const out: LayoutFile = { version: 1, positions: {}, typeColors: { ...layout.typeColors }, nodeColors: {}, collapsed: [] };
  for (const [oldId, p] of Object.entries(layout.positions)) {
    const id = inverse.get(oldId);
    if (id) out.positions[id] = p;
  }
  for (const [oldId, c] of Object.entries(layout.nodeColors)) {
    const id = inverse.get(oldId);
    if (id) out.nodeColors[id] = c;
  }
  for (const oldId of layout.collapsed) {
    const id = inverse.get(oldId);
    if (id) out.collapsed.push(id);
  }
  return out;
}

/** Which of the new nodes are new or different from before? (Used to flash them after a live update.) */
export function changedNodes(oldStory: Story, newStory: Story, map: Map<string, string>): Set<string> {
  const oldById = new Map(oldStory.nodes.map((n) => [n.id, n]));
  const sig = (n: Story['nodes'][number]) => JSON.stringify([n.title, n.sections, n.sticky, n.fallback]);
  const out = new Set<string>();
  for (const n of newStory.nodes) {
    const o = map.has(n.id) ? oldById.get(map.get(n.id)!) : undefined;
    if (!o || sig(o) !== sig(n)) out.add(n.id);
  }
  return out;
}
