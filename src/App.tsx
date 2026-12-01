import { ChangeEvent, DragEvent, useCallback, useEffect, useRef, useState } from 'react';
import Canvas from './Canvas';
import { parseProject, SourceFile } from './parser/parseProject';
import { Story } from './model';
import { matchNodes } from './live/diffStory';
import HelpModal from './ui/HelpModal';
import { applyTheme, getMode, nextMode, saveMode, ThemeMode } from './theme';
import { getFilePicker, watchFile } from './live/watchFile';
import { collectInk } from './live/folder';
import bobSrc from '../samples/bob.ink?raw';
import borderSrc from '../samples/border_checkpoint.ink?raw';
import smugglerSrc from '../samples/smuggler.ink?raw';
import tunnelsSrc from '../samples/tunnels_and_functions.ink?raw';

interface Loaded {
  story: Story;
  name: string; // the main file
  warnings: string[];
  id: number; // changes only when a DIFFERENT story is opened, so live updates keep the canvas as it is
}

/** Everything about the open story's files. Lives in a ref so the file watchers always see the latest. */
interface Project {
  files: SourceFile[];
  handles: Map<string, FileSystemFileHandle>; // only for files we can watch (Chrome / Edge)
  main: string;
  candidates: string[];
}

type Win = Window & { showDirectoryPicker?: (o?: unknown) => Promise<unknown> };
const canPick = !!getFilePicker();
const canPickFolder = typeof (window as Win).showDirectoryPicker === 'function';
const clock = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const base = (p: string) => p.split('/').pop()!;
const INK = /\.(ink|txt)$/i;

export default function App() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [info, setInfo] = useState<{ main: string; candidates: string[]; used: number; watchable: boolean } | null>(null);
  const [liveOn, setLiveOn] = useState(true);
  const [banner, setBanner] = useState<string | null>(null);
  const [update, setUpdate] = useState<{ time: string; added: number; removed: number } | null>(null);
  const [showWarnings, setShowWarnings] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [layoutImport, setLayoutImport] = useState<{ text: string; n: number } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [mode, setMode] = useState<ThemeMode>(getMode);
  const filesInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const counter = useRef(0);
  const loadedRef = useRef<Loaded | null>(null);
  const project = useRef<Project | null>(null);
  loadedRef.current = loaded;

  // theme: apply the choice, and follow the system if it is on Auto
  useEffect(() => {
    applyTheme(mode);
    saveMode(mode);
    if (mode !== 'system' || typeof matchMedia !== 'function') return;
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme('system');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [mode]);

  // "?" opens the help
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (e.key === '?' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') setHelpOpen(true);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const notify = useCallback((msg: string) => setToast(msg), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  /** A different story was opened (one file, several files, or a folder): start fresh. */
  const openProject = useCallback((files: SourceFile[], handles: Map<string, FileSystemFileHandle> | null, mainPath?: string) => {
    const r = parseProject(files, mainPath);
    project.current = { files, handles: handles ?? new Map(), main: r.main, candidates: r.candidates };
    setInfo({ main: r.main, candidates: r.candidates, used: r.used.length, watchable: !!handles && handles.size > 0 });
    setBanner(null);
    setUpdate(null);
    setShowWarnings(false);
    setLoaded({ story: r.story, name: r.main, warnings: r.warnings, id: ++counter.current });
  }, []);

  /** One of the open files was saved again: swap in the new story without touching the canvas. */
  const applyFileText = useCallback((path: string, text: string) => {
    const proj = project.current;
    const prev = loadedRef.current;
    if (!proj || !prev) return;
    const current = proj.files.find((f) => f.path === path);
    if (!current || current.text === text) return;
    if (!text.trim()) {
      return setBanner(`${base(path)} is empty right now (probably in the middle of a save). Showing the last good version.`);
    }
    try {
      const files = proj.files.map((f) => (f.path === path ? { ...f, text } : f));
      const r = parseProject(files, proj.main);
      if (r.story.nodes.length === 0) {
        return setBanner('No story found in the latest save. Showing the last good version.');
      }
      const matched = matchNodes(prev.story, r.story).size;
      project.current = { ...proj, files, candidates: r.candidates };
      setInfo((i) => (i ? { ...i, candidates: r.candidates, used: r.used.length } : i));
      setLoaded({ ...prev, story: r.story, warnings: r.warnings });
      setBanner(null);
      setUpdate({ time: clock(), added: r.story.nodes.length - matched, removed: prev.story.nodes.length - matched });
    } catch (err) {
      setBanner(`Could not read the latest save (${(err as Error).message}). Showing the last good version.`);
    }
  }, []);

  // ---- watch every open file that we have a handle for ----
  useEffect(() => {
    const proj = project.current;
    if (!proj || proj.handles.size === 0 || !liveOn) return;
    let cancelled = false;
    const stops: (() => void)[] = [];
    (async () => {
      for (const [path, h] of proj.handles) {
        try {
          const f = await h.getFile();
          if (cancelled) return;
          applyFileText(path, await f.text()); // catch up with anything saved while paused
          if (cancelled) return;
          stops.push(
            watchFile(h, {
              since: { lastModified: f.lastModified, size: f.size },
              onText: (t) => applyFileText(path, t),
              onError: () => setBanner(`Lost access to ${base(path)}. Was it moved or renamed? Open it again to reconnect.`),
              onRecover: () => setBanner(null),
            }).stop
          );
        } catch {
          setBanner(`Lost access to ${base(path)}. Open it again to reconnect.`);
        }
      }
    })();
    return () => { cancelled = true; stops.forEach((s) => s()); };
  }, [loaded?.id, liveOn, applyFileText]);

  // ---- bringing files in ----
  /** Files from any source. Layout files (.json) go to the open story; the rest become the story. */
  const ingest = useCallback(
    (items: { path: string; text: string; handle?: FileSystemFileHandle }[]) => {
      const ink = items.filter((i) => INK.test(i.path));
      const json = items.find((i) => /\.json$/i.test(i.path));
      if (ink.length === 0) {
        if (json && loadedRef.current) return setLayoutImport({ text: json.text, n: ++counter.current });
        return notify(json ? 'Open an .ink file first, then drop the layout file.' : 'No .ink files found there.');
      }
      const handles = new Map<string, FileSystemFileHandle>();
      ink.forEach((i) => i.handle && handles.set(i.path, i.handle));
      openProject(ink.map(({ path, text }) => ({ path, text })), handles.size ? handles : null);
    },
    [openProject, notify]
  );

  const readHandles = (entries: { path: string; handle: FileSystemFileHandle }[]) =>
    Promise.all(entries.map(async (e) => ({ path: e.path, handle: e.handle, text: await (await e.handle.getFile()).text() })));

  const openFiles = async () => {
    const pick = getFilePicker();
    if (!pick) return filesInput.current?.click();
    try {
      const hs = await pick({ multiple: true, types: [{ description: 'Ink story', accept: { 'text/plain': ['.ink', '.txt'] } }] });
      ingest(await readHandles(hs.map((h) => ({ path: h.name, handle: h }))));
    } catch (err) {
      if ((err as Error).name !== 'AbortError') filesInput.current?.click(); // picker unavailable: use the plain dialog
    }
  };

  const openFolder = async () => {
    const show = (window as Win).showDirectoryPicker;
    if (!show) return folderInput.current?.click();
    try {
      const dir = await show.call(window, { mode: 'read' });
      ingest(await readHandles(await collectInk(dir)));
    } catch (err) {
      if ((err as Error).name !== 'AbortError') folderInput.current?.click();
    }
  };

  // fallback for browsers without the file picker: plain <input>, no live updates
  const onPickFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const list: File[] = Array.from(e.target.files ?? []);
    e.target.value = '';
    ingest(await Promise.all(list.map(async (f: File) => ({ path: f.name, text: await f.text() }))));
  };
  const onPickFolder = async (e: ChangeEvent<HTMLInputElement>) => {
    const list: File[] = Array.from<File>(e.target.files ?? []).filter((f: File) => INK.test(f.name));
    e.target.value = '';
    ingest(await Promise.all(list.map(async (f: File) => ({
      path: (f.webkitRelativePath || f.name).split('/').slice(1).join('/') || f.name,
      text: await f.text(),
    }))));
  };

  const onDrop = async (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    // handles must be requested during the drop event itself (Chrome / Edge: lets us watch the files)
    type Item = { getAsFileSystemHandle?: () => Promise<{ kind: string; name: string } | null> };
    const pending = Array.from(e.dataTransfer.items ?? []).map((it) => (it as unknown as Item).getAsFileSystemHandle?.());
    const dropped: File[] = Array.from(e.dataTransfer.files ?? []);
    const entries: { path: string; handle: FileSystemFileHandle }[] = [];
    let usedHandles = false;
    for (const p of pending) {
      try {
        const h = await p;
        if (h?.kind === 'directory') { usedHandles = true; entries.push(...(await collectInk(h))); }
        else if (h?.kind === 'file') { usedHandles = true; entries.push({ path: h.name, handle: h as unknown as FileSystemFileHandle }); }
      } catch { /* ignore */ }
    }
    if (usedHandles && entries.length) return ingest(await readHandles(entries));
    ingest(await Promise.all(dropped.map(async (f: File) => ({ path: f.name, text: await f.text() }))));
  };

  /** Back to the "See your story." page. (Layout and colors are already saved.) */
  const goHome = () => {
    project.current = null;
    setInfo(null);
    setLoaded(null);
    setBanner(null);
    setUpdate(null);
    setShowWarnings(false);
  };

  const sample = (src: string, name: string) => openProject([{ path: name, text: src }], null);
  const switchMain = (path: string) => {
    if (project.current) openProject(project.current.files, project.current.handles, path);
  };

  const multi = info && info.used > 1;

  return (
    <div
      className="app"
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
      onDrop={onDrop}
    >
      <input ref={filesInput} type="file" accept=".ink,.txt" multiple hidden onChange={onPickFiles} />
      <input
        ref={folderInput}
        type="file"
        hidden
        onChange={onPickFolder}
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
      />

      <header className="bar">
        <button className="bar__title" onClick={goHome} title="Back to the start page">Ink Story Visualizer <span className="bar__by">by Miro</span></button>
        <div className="bar__file">
          {info && info.candidates.length > 1 ? (
            <select value={info.main} onChange={(e) => switchMain(e.target.value)} title="Which file starts the story?">
              {info.candidates.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          ) : (
            loaded?.name
          )}
          {(multi || update) && (
            <small>
              {multi && `${info!.used} files`}
              {multi && update && ' · '}
              {update && (
                <>
                  Updated {update.time}
                  {update.added > 0 && ` · +${update.added}`}
                  {update.removed > 0 && ` · −${update.removed}`}
                </>
              )}
            </small>
          )}
        </div>
        <div className="bar__actions">
          {info?.watchable && (
            <button
              className={`live ${liveOn ? 'live--on' : ''}`}
              onClick={() => setLiveOn((v) => !v)}
              title={liveOn ? 'Watching your files for changes. Click to pause.' : 'Paused. Click to resume.'}
            >
              <i /> {liveOn ? 'Live' : 'Paused'}
            </button>
          )}
          {loaded && !info?.watchable && !canPick && (
            <span className="bar__hint" title="Chrome and Edge can watch files for changes. Here, open the files again after saving.">
              Live update needs Chrome or Edge
            </span>
          )}
          {loaded && loaded.warnings.length > 0 && (
            <button className="btn btn--warn" onClick={() => setShowWarnings((v) => !v)}>
              {loaded.warnings.length} {loaded.warnings.length === 1 ? 'warning' : 'warnings'}
            </button>
          )}
          <button className="btn" onClick={openFolder} title="For stories split over several files with INCLUDE">Open folder</button>
          <button className="btn" onClick={openFiles}>Open .ink file</button>
          <button
            className="btn btn--icon"
            onClick={() => setMode(nextMode)}
            title={`Theme: ${mode === 'system' ? 'automatic' : mode}. Click to change.`}
            aria-label="Change theme"
          >
            {mode === 'system' ? '◐' : mode === 'light' ? '☀' : '☾'}
          </button>
          <button className="btn btn--icon" onClick={() => setHelpOpen(true)} title="How it works (?)" aria-label="Help">?</button>
        </div>
      </header>

      {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}

      {banner && (
        <div className="banner">
          <span>{banner}</span>
          <button onClick={() => setBanner(null)} aria-label="Dismiss">✕</button>
        </div>
      )}

      {showWarnings && loaded && (
        <div className="warnings">
          {loaded.warnings.map((w, i) => <div key={i}>{w}</div>)}
        </div>
      )}

      <div className="canvas">
        {loaded && loaded.story.nodes.length > 0 ? (
          <Canvas key={loaded.id} story={loaded.story} storageKey={loaded.name} layoutImport={layoutImport} onNotice={notify} />
        ) : (
          <div className="welcome">
            <h1>See your story.</h1>
            <p>
              {loaded
                ? 'Nothing to draw in this file. Is it an Ink story?'
                : 'Open an Ink file to see its knots, branches, variables and dialogue as a map. Your files are only read, never changed.'}
            </p>
            <button className="btn btn--primary" onClick={openFiles}>Open .ink file</button>
            <div className="welcome__hint">
              {canPick
                ? 'Story split over several files? Use "Open folder". Keep it open while you write: the map updates on every save.'
                : 'or drop files anywhere in this window. (Live updates need Chrome or Edge.)'}
            </div>
            <div className="steps">
              <div className="step"><div className="step__n">1</div><h4>Open your story</h4><p>One file, several files, or a whole folder. Nothing is ever written to them.</p></div>
              <div className="step"><div className="step__n">2</div><h4>Read the map</h4><p>Knots, branches, variables and dialogue as boxes joined by strings. Click a variable to follow it.</p></div>
              <div className="step"><div className="step__n">3</div><h4>Keep it open</h4><p>Save in Inky and the map updates by itself. Rearrange and recolor; it is remembered.</p></div>
            </div>
            <div className="welcome__samples">
              Try an example:
              <button className="link" onClick={() => sample(bobSrc, 'bob.ink')}>Bob</button>
              <button className="link" onClick={() => sample(borderSrc, 'border_checkpoint.ink')}>Border checkpoint</button>
              <button className="link" onClick={() => sample(smugglerSrc, 'smuggler.ink')}>Smuggler</button>
              <button className="link" onClick={() => sample(tunnelsSrc, 'tunnels_and_functions.ink')}>Tunnels and functions</button>
              <button className="link" onClick={() => setHelpOpen(true)}>How it works</button>
            </div>
            <div className="welcome__contact">
              Contact:<a href="mailto:mirhanaslan518@gmail.com">mirhanaslan518@gmail.com</a>
            </div>
          </div>
        )}
        {dragging && <div className="dropzone">Drop to open</div>}
        {toast && <div className="toast">{toast}</div>}
      </div>
    </div>
  );
}
