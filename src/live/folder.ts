// Collect every .ink file inside a folder the user picked (Chrome / Edge).
export interface InkEntry { path: string; handle: FileSystemFileHandle }

interface DirLike {
  entries(): AsyncIterable<[string, { kind: string } & Record<string, unknown>]>;
}

export async function collectInk(dir: unknown, prefix = '', depth = 0, out: InkEntry[] = []): Promise<InkEntry[]> {
  if (depth > 8 || out.length >= 500) return out;
  for await (const [name, h] of (dir as DirLike).entries()) {
    if (name.startsWith('.') || name === 'node_modules') continue;
    if (h.kind === 'file' && /\.ink$/i.test(name)) out.push({ path: prefix + name, handle: h as unknown as FileSystemFileHandle });
    else if (h.kind === 'directory') await collectInk(h, `${prefix}${name}/`, depth + 1, out);
  }
  return out;
}
