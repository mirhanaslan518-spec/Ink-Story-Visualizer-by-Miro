// Multi-file stories. Ink's INCLUDE pastes another file in, so we do the same: stitch the files
// together into one text (remembering which file and line every line came from) and parse that.
import { Origin, INCLUDE_BEGIN, INCLUDE_END, ParseResult, parseInk, stripComments } from './parseInk';

export interface SourceFile { path: string; text: string } // path uses "/" and is relative to the chosen folder

export interface ProjectResult extends ParseResult {
  main: string; // the file that is the story's entry point
  candidates: string[]; // every file that nothing else INCLUDEs (the possible entry points)
  used: string[]; // files that ended up in the story
}

const INCLUDE_LINE = /^\s*INCLUDE\s+(.+?)\s*$/;

const dirname = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const basename = (p: string) => p.split('/').pop()!;

function join(dir: string, rel: string): string {
  const out: string[] = dir ? dir.split('/') : [];
  for (const part of rel.replace(/\\/g, '/').split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return out.join('/');
}

/** Find the file an INCLUDE line points at: relative to the including file, else by file name. */
export function resolveInclude(from: string, target: string, paths: string[]): string | null {
  const direct = join(dirname(from), target);
  if (paths.includes(direct)) return direct;
  const lower = direct.toLowerCase();
  const ci = paths.find((p) => p.toLowerCase() === lower);
  if (ci) return ci;
  const sameName = paths.filter((p) => basename(p).toLowerCase() === basename(target).toLowerCase());
  return sameName.length ? sameName[0] : null;
}

/** Which file starts the story? The one nobody includes; if several, the likeliest name or the biggest. */
export function chooseMain(files: SourceFile[]): { main: string; candidates: string[] } {
  const paths = files.map((f) => f.path);
  const included = new Set<string>();
  for (const f of files) {
    for (const line of stripComments(f.text).split('\n')) {
      const m = INCLUDE_LINE.exec(line);
      const hit = m && resolveInclude(f.path, m[1], paths);
      if (hit && hit !== f.path) included.add(hit);
    }
  }
  const candidates = paths.filter((p) => !included.has(p)).sort();
  const pool = candidates.length ? candidates : [...paths].sort();
  const includeCount = (p: string) =>
    stripComments(files.find((f) => f.path === p)!.text).split('\n').filter((l) => INCLUDE_LINE.test(l)).length;
  const named = pool.find((p) => /^(main|story|game|index)\.ink$/i.test(basename(p)));
  const main = named ?? [...pool].sort((a, b) => includeCount(b) - includeCount(a) || a.localeCompare(b))[0];
  return { main, candidates: pool };
}

export function parseProject(files: SourceFile[], mainPath?: string): ProjectResult {
  if (files.length === 0) {
    return { story: { nodes: [], edges: [], variables: [] }, warnings: [], main: '', candidates: [], used: [] };
  }
  const chosen = chooseMain(files);
  const main = mainPath && files.some((f) => f.path === mainPath) ? mainPath : chosen.main;
  const paths = files.map((f) => f.path);
  const byPath = new Map(files.map((f) => [f.path, f.text]));

  const out: string[] = [];
  const origin: Origin[] = [];
  const warnings: string[] = [];
  const used = new Set<string>();

  const include = (path: string, stack: string[]) => {
    used.add(path);
    const lines = stripComments(byPath.get(path) ?? '').split('\n');
    lines.forEach((line, i) => {
      const m = INCLUDE_LINE.exec(line);
      if (!m) { out.push(line); origin.push({ file: path, line: i + 1 }); return; }

      const here = { file: path, line: i + 1 };
      const target = resolveInclude(path, m[1], paths);
      if (!target) {
        warnings.push(`${basename(path)} line ${i + 1}: INCLUDE "${m[1]}" was not found. Open it together with this file (or open the whole folder).`);
      } else if (stack.includes(target)) {
        warnings.push(`${basename(path)} line ${i + 1}: "${m[1]}" includes itself in a loop.`);
      } else if (used.has(target)) {
        warnings.push(`${basename(path)} line ${i + 1}: "${m[1]}" was already included.`);
      } else {
        out.push(INCLUDE_BEGIN); origin.push(here);
        include(target, [...stack, path]);
        out.push(INCLUDE_END); origin.push(here);
      }
      out.push(''); origin.push(here); // keep the INCLUDE line itself as an empty line
    });
  };
  include(main, []);

  const parsed = parseInk(out.join('\n'), { origin });
  return {
    story: parsed.story,
    warnings: [...warnings, ...parsed.warnings],
    main,
    candidates: chosen.candidates,
    used: [...used],
  };
}
