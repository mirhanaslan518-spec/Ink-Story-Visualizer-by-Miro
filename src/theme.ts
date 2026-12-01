// Light / Dark / Auto. The choice is remembered; "auto" follows the computer's setting.
export type ThemeMode = 'system' | 'light' | 'dark';

const KEY = 'inkviz:theme';

export const resolveTheme = (mode: ThemeMode, systemDark: boolean): 'light' | 'dark' =>
  mode === 'system' ? (systemDark ? 'dark' : 'light') : mode;

export const nextMode = (m: ThemeMode): ThemeMode => (m === 'system' ? 'light' : m === 'light' ? 'dark' : 'system');

export function getMode(): ThemeMode {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

export function saveMode(m: ThemeMode): void {
  try { localStorage.setItem(KEY, m); } catch { /* ignore */ }
}

export const systemIsDark = () => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;

export function applyTheme(mode: ThemeMode): void {
  document.documentElement.dataset.theme = resolveTheme(mode, systemIsDark());
}
