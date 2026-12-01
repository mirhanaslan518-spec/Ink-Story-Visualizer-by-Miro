// Read-only Ink parser. It never writes anything; it only turns .ink text into a Story
// (nodes + edges + variables) that the canvas can draw.
//
// Sprint 1 scope: VAR/CONST/LIST, knots, stitches, choices (+ / *, nested), basic gathers,
// ~ assignments, -> diverts, DONE/END, dialogue text.
// Not yet (later sprints): variable checks inside text/blocks (S3), INCLUDE, tunnels,
// threads, functions as separate things (S6).

import { NodeKind, Story, StoryEdge, StoryNode, VariableDecl } from '../model';

export interface ParseResult {
  story: Story;
  warnings: string[];
}

/** Where a line of the (flattened) source really came from. */
export interface Origin { file: string; line: number }
export interface ParseOptions { origin?: Origin[] }

// Added by the multi-file loader around the text of an INCLUDEd file.
export const INCLUDE_BEGIN = '\u0001BEGIN';
export const INCLUDE_END = '\u0001END';

interface Draft {
  id: string;
  kind: NodeKind;
  title: string;
  line: number;
  depth: number; // position in the nesting stack (knot/stitch/root = 0, choice = its depth)
  text: string[];
  checks: string[];
  changes: string[];
  diverts: string[];
  tags: string[];
  calls: string[]; // user functions this node calls
  scan: string[]; // raw code/text, searched for function calls
  sticky?: boolean;
  fallback?: boolean;
  terminated: boolean; // has an unconditional divert / DONE / END
  hasChoices: boolean;
}

const KNOT_RE = /^={2,}\s*(function\s+)?([A-Za-z_]\w*)\s*(?:\(([^)]*)\))?\s*=*\s*$/;
const STITCH_RE = /^=(?!=)\s*([A-Za-z_]\w*)\s*(?:\(([^)]*)\))?\s*$/;
const DECL_RE = /^(VAR|CONST|LIST)\s+([A-Za-z_]\w*)\s*=\s*(.+)$/;
const ASSIGN_RE = /^~\s*(?:temp\s+)?[A-Za-z_]\w*\s*(?:=(?!=)|\+=|-=|\*=|\/=|%=|\+\+|--)/;
const CHOICE_RE = /^((?:[*+]\s*)+)(.*)$/;
const ARROW_RE = /(->->|->)\s*([A-Za-z_][\w.]*)?(?:\s*\([^)]*\))?/g;
const THREAD_RE = /<-\s*([A-Za-z_][\w.]*)(?:\s*\([^)]*\))?/g;

// ---------- small helpers ----------

/** Remove // and /* *\/ comments, keeping line numbers intact. */
export function stripComments(src: string): string {
  const noBlock = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  return noBlock
    .split('\n')
    .map((l) => {
      const i = l.indexOf('//');
      return i >= 0 ? l.slice(0, i) : l;
    })
    .join('\n');
}

const collapse = (s: string) => s.replace(/\s+/g, ' ').trim();

function count(s: string, ch: string): number {
  let n = 0;
  for (const c of s) if (c === ch) n++;
  return n;
}

/** Index of the "}" matching the "{" at s[0], or -1. */
function matchBrace(s: string): number {
  let d = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '{') d++;
    else if (s[i] === '}' && --d === 0) return i;
  }
  return -1;
}

/** Split "cond: rest" at the first top-level colon. Returns null for sequences like {a|b}. */
function splitCondition(s: string): { cond: string; rest: string } | null {
  let depth = 0;
  let quote = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"') quote = !quote;
    if (quote) continue;
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (depth === 0) {
      if (c === '|') return null;
      if (c === ':') {
        const cond = s.slice(0, i).trim();
        return cond ? { cond, rest: s.slice(i + 1) } : null;
      }
    }
  }
  return null;
}

/** {stopping:  {shuffle once:  {cycle:  {once:  are sequences, not variable checks. */
const SEQ_RE = /^(stopping|shuffle|cycle|once)(\s+(stopping|once))?$/;

/** Find conditions inside inline {...} groups of a text line: "{bob_bribed: You smirk.}" */
function scanInline(text: string, out: string[]): void {
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '{') continue;
    const end = matchBrace(text.slice(i));
    const stop = end < 0 ? text.length : i + end;
    const inner = text.slice(i + 1, stop).trim();
    if (/^[&~!]/.test(inner)) {
      scanInline(inner.slice(1), out);
    } else {
      const sp = splitCondition(inner);
      if (sp && !SEQ_RE.test(sp.cond)) {
        out.push(collapse(sp.cond));
        scanInline(sp.rest, out);
      } else {
        scanInline(inner, out);
      }
    }
    i = stop;
  }
}

function addCheckTo(d: { checks: string[] }, expr: string): boolean {
  const e = collapse(expr);
  if (!e || d.checks.includes(e)) return false;
  d.checks.push(e);
  return true;
}

interface Flow {
  text: string; // what is left once tags and arrows are removed
  tags: string[];
  calls: string[]; // -> knot ->   (tunnel calls: go there, then come back)
  divert?: string; // -> knot     (the one real divert)
  ret: boolean; // ->->          (return from a tunnel)
  threads: string[]; // <- knot
  bareArrow: boolean; // only a lone "->" (the fallback-choice marker)
}

/** Pull tags, diverts, tunnels, returns and threads out of a piece of text. */
function extractFlow(s: string): Flow {
  let body = s;
  const tags: string[] = [];
  const ti = body.search(/(^|\s)#/);
  if (ti >= 0) {
    for (const t of body.slice(ti).split('#')) {
      const c = collapse(t);
      if (c) tags.push(c);
    }
    body = body.slice(0, ti);
  }
  const threads: string[] = [];
  body = body.replace(THREAD_RE, (_m, t: string) => { threads.push(t); return ' '; });

  const items: { kind: 'ret' | 'to' | 'bare'; name?: string }[] = [];
  body = body.replace(ARROW_RE, (_m, arrow: string, name?: string) => {
    items.push(arrow === '->->' ? { kind: 'ret', name } : name ? { kind: 'to', name } : { kind: 'bare' });
    return ' ';
  });

  const calls: string[] = [];
  let divert: string | undefined;
  let ret = false;
  items.forEach((it, i) => {
    if (it.kind === 'ret') {
      ret = true;
      if (it.name) divert = it.name;
    } else if (it.kind === 'to') {
      if (i < items.length - 1) calls.push(it.name!); // something follows, so this one comes back
      else divert = it.name;
    }
  });
  const bareArrow = items.length > 0 && items.every((i) => i.kind === 'bare');
  return { text: collapse(body), tags, calls, divert, ret, threads, bareArrow };
}

const addTag = (d: { tags: string[] }, t: string) => { if (t && !d.tags.includes(t)) d.tags.push(t); };

// ---------- main ----------

export function parseInk(source: string, opts: ParseOptions = {}): ParseResult {
  const warnings: string[] = [];
  const lines = stripComments(source).split('\n');
  const origin = opts.origin;
  /** "Line 12" for one file, "chapter1.ink line 12" for a multi-file story. */
  const at = (n: number) => {
    const o = origin?.[n - 1];
    return o ? `${o.file.split('/').pop()} line ${o.line}` : `Line ${n}`;
  };

  const drafts = new Map<string, Draft>();
  const edges: StoryEdge[] = [];
  const variables: VariableDecl[] = [];
  const unresolved: { from: Draft; target: string; knot: string; container: string; line: number; type: 'divert' | 'tunnel' | 'thread' }[] = [];
  const functionIds = new Set<string>();
  const counters = new Map<string, number>();
  const stitchesOf = new Map<string, string[]>(); // knot -> stitch ids in order
  const knotOrder: string[] = [];
  let edgeN = 0;

  const addEdge = (from: string, to: string, type: StoryEdge['type'], implicit = false) => {
    if (edges.some((e) => e.from === from && e.to === to && e.type === type)) return;
    edges.push({ id: `e${++edgeN}`, from, to, type, ...(implicit ? { implicit: true } : {}) });
  };

  const newDraft = (kind: NodeKind, wantedId: string, title: string, line: number, depth: number): Draft => {
    let id = wantedId;
    if (drafts.has(id)) {
      warnings.push(`${at(line)}: "${wantedId}" is defined more than once.`);
      let n = 2;
      while (drafts.has(`${wantedId}#${n}`)) n++;
      id = `${wantedId}#${n}`;
    }
    const d: Draft = {
      id, kind, title, line, depth,
      text: [], checks: [], changes: [], diverts: [], tags: [], calls: [], scan: [],
      terminated: false, hasChoices: false,
    };
    drafts.set(id, d);
    return d;
  };

  const nextId = (container: string, prefix: string) => {
    const key = `${container}|${prefix}`;
    const n = (counters.get(key) ?? 0) + 1;
    counters.set(key, n);
    return `${container}.${prefix}${n}`;
  };

  // --- parser state ---
  const start = newDraft('start', 'start', 'Story start', 1, 0);
  let knot = '';
  let container = 'start';
  let stack: Draft[] = [start];
  let openEnds: Draft[] = [];
  let current: Draft = start;
  let brace = 0; // inside a multi-line { ... } block when > 0
  interface Block {
    expr: string | null; // "{ expr:" opener
    mode: 'multi' | 'unknown' | 'if' | 'switch' | 'seq';
    seen: boolean; // has the block shown any body line yet?
    addedExpr: boolean; // did we add the bare expr as a check?
  }
  const blocks: Block[] = [];
  let blockLine = 0; // line where the outermost open block started
  // where we were before stepping into an INCLUDEd file
  const saved: { knot: string; container: string; stack: Draft[]; openEnds: Draft[]; current: Draft }[] = [];

  const top = () => stack[stack.length - 1];

  const addRef = (from: Draft, target: string, type: 'divert' | 'tunnel' | 'thread', conditional: boolean, line: number) => {
    from.diverts.push(type === 'tunnel' ? `-> ${target} ->` : type === 'thread' ? `<- ${target}` : `-> ${target}`);
    if (type === 'divert' && (target === 'DONE' || target === 'END')) {
      const end = newDraft('end', `${from.id}>${target}`, target, line, 0);
      addEdge(from.id, end.id, 'divert');
    } else {
      unresolved.push({ from, target, knot, container, line, type });
    }
    if (type === 'divert' && !conditional) from.terminated = true;
  };

  /** Everything an arrow can do on one line. */
  const addFlow = (from: Draft, f: Flow, conditional: boolean, line: number) => {
    for (const t of f.calls) addRef(from, t, 'tunnel', conditional, line);
    for (const t of f.threads) addRef(from, t, 'thread', conditional, line);
    if (f.ret) {
      from.diverts.push('->-> return');
      if (!conditional) from.terminated = true;
    }
    if (f.divert) addRef(from, f.divert, 'divert', conditional, line);
  };

  /** Handle one line of story content (text, ~ logic, diverts). */
  const processContent = (content: string, conditional: boolean, line: number) => {
    const c = content.trim();
    if (!c) return;
    if (c.startsWith('~')) {
      const code = collapse(c.slice(1));
      if (ASSIGN_RE.test(c)) current.changes.push(code);
      current.scan.push(code);
      return;
    }
    const f = extractFlow(c);
    if (f.text && f.text !== '<>') current.text.push(f.text);
    current.scan.push(f.text);
    for (const t of f.tags) addTag(current, t);
    const found: string[] = [];
    scanInline(c, found);
    for (const x of found) addCheckTo(current, x);
    addFlow(current, f, conditional || /\{/.test(c), line);
  };

  /** A multi-line block starts: "{ cond:", "{ stopping:" or just "{". */
  const openBlock = (content: string, line: number) => {
    const b: Block = { expr: null, mode: 'multi', seen: false, addedExpr: false };
    const t = content.trim();
    const sp = t ? splitCondition(t) : null;
    if (sp) {
      if (SEQ_RE.test(sp.cond)) {
        b.mode = 'seq';
      } else {
        b.expr = collapse(sp.cond);
        b.mode = 'unknown';
        b.addedExpr = addCheckTo(current, b.expr);
        if (sp.rest.trim()) {
          b.mode = 'if';
          b.seen = true;
          processContent(sp.rest.replace(/\}\s*$/, ''), true, line);
        }
      }
    }
    blocks.push(b);
  };

  /** A "- ..." line inside a multi-line block. */
  const blockBranch = (body: string, b: Block, line: number) => {
    if (b.mode === 'seq') {
      b.seen = true;
      processContent(body, true, line);
      return;
    }
    const sp = splitCondition(body);
    const label = sp ? sp.cond : '';
    const content = sp ? sp.rest : body;
    if (label && label !== 'else') {
      if (b.expr && (b.mode === 'switch' || (b.mode === 'unknown' && !b.seen))) {
        if (b.mode === 'unknown') {
          b.mode = 'switch';
          if (b.addedExpr) current.checks = current.checks.filter((c) => c !== b.expr);
        }
        addCheckTo(current, `${b.expr} == ${label}`);
      } else {
        addCheckTo(current, label);
      }
    }
    b.seen = true;
    processContent(content, true, line);
  };

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const line = lines[i].trim();
    if (!line) continue;

    // Entering / leaving an INCLUDEd file (markers added by the multi-file loader).
    if (line === INCLUDE_BEGIN) {
      saved.push({ knot, container, stack, openEnds, current });
      knot = ''; container = 'start'; stack = [start]; openEnds = []; current = start;
      brace = 0; blocks.length = 0;
      continue;
    }
    if (line === INCLUDE_END) {
      if (brace > 0) warnings.push(`${at(blockLine)}: a "{" was never closed.`);
      const back = saved.pop();
      if (back) ({ knot, container, stack, openEnds, current } = back);
      brace = 0; blocks.length = 0;
      continue;
    }

    const delta = count(line, '{') - count(line, '}');

    // A knot header can never be inside a { } block: the "{" was left open (probably mid-typing).
    if (brace > 0 && KNOT_RE.test(line)) {
      warnings.push(`${at(blockLine)}: a "{" was never closed (the story carries on at ${at(lineNo)}).`);
      brace = 0;
      blocks.length = 0;
    }

    // Inside a multi-line { ... } block: no choices/gathers/knots here.
    if (brace > 0) {
      const b = blocks[blocks.length - 1] ?? { expr: null, mode: 'multi' as const, seen: true, addedExpr: false };
      if (line.startsWith('{') && delta > 0) {
        openBlock(line.slice(1), lineNo); // a block inside a block
      } else if (!line.startsWith('}')) {
        const body = delta < 0 ? line.replace(/\}\s*$/, '') : line;
        if (/^-(?!>)/.test(body)) {
          blockBranch(body.replace(/^-\s*/, ''), b, lineNo);
        } else {
          b.seen = true;
          processContent(body, true, lineNo);
        }
      }
      brace = Math.max(0, brace + delta);
      while (blocks.length > brace) blocks.pop();
      continue;
    }
    // A line that opens a multi-line block ("{ bob_bribed:").
    if (line.startsWith('{') && delta > 0) {
      blockLine = lineNo;
      brace += delta;
      openBlock(line.slice(1), lineNo);
      continue;
    }

    // ----- knot -----
    let m = KNOT_RE.exec(line);
    if (m) {
      const isFn = !!m[1];
      const name = m[2];
      const title = isFn ? `${name}(${(m[3] ?? '').trim()})` : m[3] ? `${name}(${m[3].trim()})` : name;
      const d = newDraft(isFn ? 'function' : 'knot', name, title, lineNo, 0);
      knot = name;
      container = d.id;
      if (isFn) functionIds.add(d.id);
      else knotOrder.push(d.id);
      stack = [d];
      openEnds = [];
      current = d;
      continue;
    }

    // ----- stitch -----
    m = STITCH_RE.exec(line);
    if (m) {
      if (!knot) {
        warnings.push(`${at(lineNo)}: stitch "${m[1]}" is outside any knot.`);
        continue;
      }
      const d = newDraft('stitch', `${knot}.${m[1]}`, m[1], lineNo, 0);
      container = d.id;
      const list = stitchesOf.get(knot) ?? [];
      list.push(d.id);
      stitchesOf.set(knot, list);
      stack = [d];
      openEnds = [];
      current = d;
      continue;
    }

    // ----- VAR / CONST / LIST -----
    m = DECL_RE.exec(line);
    if (m) {
      if (variables.some((v) => v.name === m![2])) warnings.push(`${at(lineNo)}: "${m[2]}" is declared more than once.`);
      variables.push({
        name: m[2],
        kind: m[1].toLowerCase() as VariableDecl['kind'],
        value: collapse(m[3]),
        line: lineNo,
      });
      continue;
    }
    if (/^(INCLUDE|EXTERNAL|TODO)\b/.test(line)) continue;

    // ----- choice -----
    m = line.startsWith('*') || line.startsWith('+') ? CHOICE_RE.exec(line) : null;
    if (m) {
      const depth = count(m[1], '*') + count(m[1], '+');
      let s = m[2].trim();
      let label: string | undefined;
      const conditions: string[] = [];
      for (;;) {
        const lm = /^\(\s*([A-Za-z_]\w*)\s*\)\s*/.exec(s);
        if (lm) { label = lm[1]; s = s.slice(lm[0].length); continue; }
        if (s.startsWith('{')) {
          const end = matchBrace(s);
          if (end > 0) { conditions.push(collapse(s.slice(1, end))); s = s.slice(end + 1).trim(); continue; }
        }
        break;
      }
      const flow = extractFlow(s);
      const text = flow.text;
      const lb = text.indexOf('[');
      const rb = text.indexOf(']');
      const hasBrackets = lb >= 0 && rb > lb;
      const pre = hasBrackets ? text.slice(0, lb) : text;
      const inside = hasBrackets ? text.slice(lb + 1, rb) : '';
      const post = hasBrackets ? text.slice(rb + 1) : '';
      const shown = collapse(pre + ' ' + inside);
      const isFallback = !shown && (flow.bareArrow || !!flow.divert || flow.calls.length > 0);
      const title = shown || (isFallback ? 'Fallback choice' : '(no text)');

      while (stack.length > 1 && top().depth >= depth) stack.pop();
      const parent = top();
      parent.hasChoices = true;
      const id = label ? `${container}.${label}` : nextId(container, 'c');
      const node = newDraft('choice', id, title, lineNo, depth);
      for (const cnd of conditions) addCheckTo(node, cnd);
      const inline: string[] = [];
      scanInline(text, inline);
      for (const f of inline) addCheckTo(node, f);
      if (hasBrackets) {
        const out = collapse(pre + post);
        if (out) node.text.push(out);
      }
      addEdge(parent.id, node.id, 'choice');
      stack.push(node);
      openEnds.push(node);
      current = node;
      node.sticky = m[1].replace(/\s/g, '').slice(-1) === '+';
      if (isFallback) node.fallback = true;
      node.scan.push(flow.text);
      for (const t of flow.tags) addTag(node, t);
      addFlow(node, flow, false, lineNo);
      continue;
    }

    // ----- gather -----
    if (/^-(?!>)/.test(line)) {
      const gm = /^((?:-(?!>)\s*)+)(.*)$/.exec(line)!;
      const g = count(gm[1], '-');
      let rest = gm[2].trim();
      let label: string | undefined;
      const lm = /^\(\s*([A-Za-z_]\w*)\s*\)\s*/.exec(rest);
      if (lm) { label = lm[1]; rest = rest.slice(lm[0].length); }

      const node = newDraft('gather', label ? `${container}.${label}` : nextId(container, 'g'),
        label ?? 'Gather', lineNo, g - 1);

      // loose choice ends at this depth or deeper flow into the gather
      let connected = false;
      for (const end of openEnds) {
        if (end.kind === 'choice' && end.depth >= g && !end.terminated) {
          addEdge(end.id, node.id, 'flow');
          connected = true;
        }
      }
      openEnds = openEnds.filter((e) => !(e.kind === 'choice' && e.depth >= g));
      while (stack.length > 1 && top().depth >= g) stack.pop();
      const owner = top();
      if (!connected && !owner.terminated && !owner.hasChoices) addEdge(owner.id, node.id, 'flow');

      stack.push(node);
      openEnds.push(node);
      current = node;
      processContent(rest, false, lineNo);
      continue;
    }

    // ----- ~ logic and plain story lines -----
    processContent(line, false, lineNo);
  }

  if (brace > 0) warnings.push(`${at(blockLine)}: a "{" was never closed.`);

  // ---------- resolve diverts ----------
  for (const u of unresolved) {
    const candidates = [u.target, `${u.container}.${u.target}`, `${u.knot}.${u.target}`];
    const hit = candidates.find((c) => drafts.has(c));
    if (hit) addEdge(u.from.id, hit, u.type);
    else warnings.push(`${at(u.line)}: could not find ${u.type === 'thread' ? 'thread' : 'divert'} target "${u.target}".`);
  }

  // ---------- function calls: ~ add_money(5)  or  {is_rich()} ----------
  const stripStr = (x: string) => x.replace(/"[^"]*"/g, '""');
  for (const d of drafts.values()) {
    const code = [...d.scan, ...d.checks].map(stripStr);
    for (const fn of functionIds) {
      const re = new RegExp(`(?<![\\w.])${fn}\\s*\\(`);
      if (code.some((c) => re.test(c))) {
        d.calls.push(`${fn}()`);
        addEdge(d.id, fn, 'call');
      }
    }
  }

  // ---------- implicit flow ----------
  // A knot with stitches and nothing of its own to do flows into its first stitch.
  for (const [k, ids] of stitchesOf) {
    const kd = drafts.get(k);
    if (kd && !kd.terminated && !kd.hasChoices && kd.diverts.length === 0) addEdge(kd.id, ids[0], 'flow', true);
  }
  // The story begins at the first knot unless the opening lines divert somewhere.
  if (start.diverts.length === 0 && !start.hasChoices && knotOrder.length > 0) {
    addEdge('start', knotOrder[0], 'flow', true);
  }

  // ---------- build final nodes ----------
  const startIsEmpty =
    variables.length === 0 && !start.text.length && !start.tags.length && !start.changes.length && !start.diverts.length && !start.hasChoices;
  if (startIsEmpty) {
    drafts.delete('start');
    for (let i = edges.length - 1; i >= 0; i--) if (edges[i].from === 'start') edges.splice(i, 1);
  }

  const varLines = variables.map((v) => (v.kind === 'var' ? `${v.name} = ${v.value}` : `${v.kind} ${v.name} = ${v.value}`));
  const nodes: StoryNode[] = [...drafts.values()].map((d) => {
    const sections: StoryNode['sections'] = [];
    if (d.id === 'start' && varLines.length) sections.push({ kind: 'variables', lines: varLines });
    if (d.text.length) sections.push({ kind: 'text', lines: d.text });
    if (d.tags.length) sections.push({ kind: 'tags', lines: d.tags });
    if (d.checks.length) sections.push({ kind: 'checks', lines: d.checks });
    if (d.changes.length) sections.push({ kind: 'changes', lines: d.changes });
    if (d.calls.length) sections.push({ kind: 'calls', lines: d.calls });
    if (d.diverts.length) sections.push({ kind: 'diverts', lines: [...new Set(d.diverts)] });
    const o = origin?.[d.line - 1];
    return {
      id: d.id, kind: d.kind, title: d.title, sections,
      line: o?.line ?? d.line, ...(o ? { file: o.file } : {}),
      ...(d.sticky !== undefined ? { sticky: d.sticky } : {}),
      ...(d.fallback ? { fallback: true } : {}),
    };
  });

  const placed = variables.map((v) => {
    const o = origin?.[v.line - 1];
    return o ? { ...v, line: o.line, file: o.file } : v;
  });
  return { story: { nodes, edges, variables: placed }, warnings };
}
