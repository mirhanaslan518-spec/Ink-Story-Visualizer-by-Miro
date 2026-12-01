// Browsers cannot "subscribe" to a file, so we look at it a few times a second and re-read it
// when its modified-time or size changes. Needs the File System Access API (Chrome, Edge).

export interface FileLike { lastModified: number; size: number; text(): Promise<string> }
export interface HandleLike { getFile(): Promise<FileLike> }

export interface WatchOptions {
  since: { lastModified: number; size: number }; // what we already have
  onText: (text: string) => void;
  onError?: (err: unknown) => void; // called once when the file becomes unreadable
  onRecover?: () => void; // ...and once when it works again
  intervalMs?: number;
  settleMs?: number; // wait a moment after a change: editors often save in two steps
}

export function watchFile(handle: HandleLike, opts: WatchOptions): { stop: () => void } {
  const { intervalMs = 700, settleMs = 150 } = opts;
  let sig = { ...opts.since };
  let stopped = false;
  let failing = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  const tick = async () => {
    if (stopped) return;
    try {
      const f = await handle.getFile();
      if (f.lastModified !== sig.lastModified || f.size !== sig.size) {
        await sleep(settleMs);
        const f2 = await handle.getFile(); // read again after it settles
        sig = { lastModified: f2.lastModified, size: f2.size };
        const text = await f2.text();
        if (!stopped) opts.onText(text);
      }
      if (failing) { failing = false; opts.onRecover?.(); }
    } catch (err) {
      if (!failing) { failing = true; opts.onError?.(err); }
    }
    if (!stopped) timer = setTimeout(tick, intervalMs);
  };
  timer = setTimeout(tick, intervalMs);

  return { stop: () => { stopped = true; if (timer) clearTimeout(timer); } };
}

type Picker = (options?: unknown) => Promise<FileSystemFileHandle[]>;

/** Chrome/Edge's "open file" dialog, which (unlike <input type=file>) gives us a handle to watch. */
export function getFilePicker(): Picker | null {
  const p = (globalThis as unknown as { showOpenFilePicker?: Picker }).showOpenFilePicker;
  return typeof p === 'function' ? (opts) => p.call(globalThis, opts) : null;
}
