// Top-to-bottom layered graph layout, no dependencies.
//  1. find loops (back edges) and set them aside
//  2. give every node a layer (row) = longest path from the top
//  3. add invisible "dummy" nodes on edges that skip rows, so they leave a clear lane
//  4. order each row to reduce crossing strings (barycenter sweeps)
//  5. place nodes horizontally so children sit under their parents without overlapping

export interface LayoutNode { id: string; width: number; height: number }
export interface LayoutEdge { from: string; to: string }
export interface LayoutResult {
  positions: Map<string, { x: number; y: number }>; // top-left corner
  backEdges: Set<string>; // edgeKey(from, to) of edges that point back up (loops)
}

export const H_GAP = 56;
export const V_GAP = 84;
const DUMMY_W = 16;
const DUMMY_GAP = 20;

export const edgeKey = (from: string, to: string) => `${from}\u0001${to}`;

export function layoutGraph(nodes: LayoutNode[], edges: LayoutEdge[]): LayoutResult {
  const n = nodes.length;
  const positions = new Map<string, { x: number; y: number }>();
  const backEdges = new Set<string>();
  if (n === 0) return { positions, backEdges };

  // ---- adjacency (deduped, no self loops) ----
  const index = new Map(nodes.map((nd, i) => [nd.id, i]));
  const out: number[][] = nodes.map(() => []);
  const indeg: number[] = nodes.map(() => 0);
  const seen = new Set<string>();
  for (const e of edges) {
    const a = index.get(e.from);
    const b = index.get(e.to);
    if (a === undefined || b === undefined || a === b) continue;
    const k = `${a}>${b}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out[a].push(b);
    indeg[b]++;
  }

  // ---- 1. DFS: discovery order, finish order, back edges ----
  const state = new Int8Array(n);
  const disc: number[] = [];
  const finish: number[] = [];
  const backIdx = new Set<string>();
  const dfs = (root: number) => {
    const stack: { v: number; i: number }[] = [{ v: root, i: 0 }];
    state[root] = 1;
    disc.push(root);
    while (stack.length) {
      const top = stack[stack.length - 1];
      if (top.i < out[top.v].length) {
        const w = out[top.v][top.i++];
        if (state[w] === 0) {
          state[w] = 1;
          disc.push(w);
          stack.push({ v: w, i: 0 });
        } else if (state[w] === 1) {
          backIdx.add(`${top.v}>${w}`);
        }
      } else {
        state[top.v] = 2;
        finish.push(top.v);
        stack.pop();
      }
    }
  };
  for (let i = 0; i < n; i++) if (indeg[i] === 0 && state[i] === 0) dfs(i);
  for (let i = 0; i < n; i++) if (state[i] === 0) dfs(i);
  for (const k of backIdx) {
    const [a, b] = k.split('>').map(Number);
    backEdges.add(edgeKey(nodes[a].id, nodes[b].id));
  }

  // ---- 2. layers (longest path over forward edges) ----
  const fwd: number[][] = out.map((list, a) => list.filter((b) => !backIdx.has(`${a}>${b}`)));
  const layer = new Array<number>(n).fill(0);
  for (let k = finish.length - 1; k >= 0; k--) {
    const v = finish[k];
    for (const w of fwd[v]) layer[w] = Math.max(layer[w], layer[v] + 1);
  }

  // ---- 3. items = real nodes + dummies ----
  const width: number[] = nodes.map((nd) => nd.width);
  const height: number[] = nodes.map((nd) => nd.height);
  const isDummy: boolean[] = nodes.map(() => false);
  const itemLayer: number[] = [...layer];
  const up: number[][] = nodes.map(() => []);
  const down: number[][] = nodes.map(() => []);
  const key: number[] = new Array(n).fill(0);
  disc.forEach((v, i) => (key[v] = i));

  const link = (a: number, b: number) => {
    down[a].push(b);
    up[b].push(a);
  };
  for (let a = 0; a < n; a++) {
    for (const b of fwd[a]) {
      let prev = a;
      for (let l = layer[a] + 1; l < layer[b]; l++) {
        const d = width.length;
        width.push(DUMMY_W);
        height.push(0);
        isDummy.push(true);
        itemLayer.push(l);
        up.push([]);
        down.push([]);
        key.push(key[a] + 0.001 * (l - layer[a]));
        link(prev, d);
        prev = d;
      }
      link(prev, b);
    }
  }

  const total = width.length;
  let maxLayer = 0;
  for (const l of itemLayer) if (l > maxLayer) maxLayer = l; // (not Math.max(...x): too many items overflow the stack)
  const rowsArr: number[][] = Array.from({ length: maxLayer + 1 }, () => []);
  for (let i = 0; i < total; i++) rowsArr[itemLayer[i]].push(i);
  rowsArr.forEach((r) => r.sort((a, b) => key[a] - key[b]));

  // ---- 4. order rows (barycenter sweeps) ----
  const pos = new Array<number>(total).fill(0);
  const reindex = (r: number[]) => r.forEach((it, i) => (pos[it] = i));
  rowsArr.forEach(reindex);
  const sweep = (r: number[], neighbours: number[][]) => {
    const scored = r.map((it, i) => {
      const nb = neighbours[it];
      const bary = nb.length ? nb.reduce((s, x) => s + pos[x], 0) / nb.length : i;
      return { it, bary, i };
    });
    scored.sort((a, b) => a.bary - b.bary || a.i - b.i);
    scored.forEach((s, i) => (r[i] = s.it));
    reindex(r);
  };
  // very large graphs get fewer refinement passes so opening them stays quick
  const sweeps = total > 6000 ? 2 : total > 2500 ? 3 : 6;
  const placePasses = total > 6000 ? 3 : total > 2500 ? 5 : 10;
  for (let iter = 0; iter < sweeps; iter++) {
    for (let l = 1; l <= maxLayer; l++) sweep(rowsArr[l], up);
    for (let l = maxLayer - 1; l >= 0; l--) sweep(rowsArr[l], down);
  }

  // ---- 5. horizontal placement (x = centre of the item) ----
  const x = new Array<number>(total).fill(0);
  const sep = (a: number, b: number) =>
    (width[a] + width[b]) / 2 + (isDummy[a] || isDummy[b] ? DUMMY_GAP : H_GAP);
  for (const r of rowsArr) {
    let cursor = 0;
    r.forEach((it, i) => {
      if (i > 0) cursor += sep(r[i - 1], it);
      x[it] = cursor;
    });
    const mid = x[r[r.length - 1]] / 2;
    r.forEach((it) => (x[it] -= mid));
  }

  const place = (r: number[], neighbours: number[][]) => {
    const desired = r.map((it) => {
      const nb = neighbours[it];
      return nb.length ? nb.reduce((s, v) => s + x[v], 0) / nb.length : x[it];
    });
    const fwdPos: number[] = [];
    const backPos: number[] = new Array(r.length);
    desired.forEach((d, i) => fwdPos.push(i === 0 ? d : Math.max(d, fwdPos[i - 1] + sep(r[i - 1], r[i]))));
    for (let i = r.length - 1; i >= 0; i--) {
      backPos[i] = i === r.length - 1 ? desired[i] : Math.min(desired[i], backPos[i + 1] - sep(r[i], r[i + 1]));
    }
    r.forEach((it, i) => (x[it] = (fwdPos[i] + backPos[i]) / 2));
  };
  for (let iter = 0; iter < placePasses; iter++) {
    for (let l = 1; l <= maxLayer; l++) place(rowsArr[l], up);
    for (let l = maxLayer - 1; l >= 0; l--) place(rowsArr[l], down);
  }

  // ---- vertical placement + output ----
  let minLeft = Infinity;
  for (let i = 0; i < n; i++) minLeft = Math.min(minLeft, x[i] - width[i] / 2);
  const layerY: number[] = [];
  let y = 0;
  for (let l = 0; l <= maxLayer; l++) {
    layerY[l] = y;
    let h = 0;
    for (const it of rowsArr[l]) if (!isDummy[it]) h = Math.max(h, height[it]);
    y += h + V_GAP;
  }
  for (let i = 0; i < n; i++) {
    positions.set(nodes[i].id, { x: Math.round(x[i] - width[i] / 2 - minLeft), y: Math.round(layerY[layer[i]]) });
  }
  return { positions, backEdges };
}
