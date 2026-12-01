import { createContext } from 'react';
import { DEFAULT_COLORS, StoryNode } from './model';

// Look-and-feel choices the user can change: colors and collapsed cards.
export interface StyleCtx {
  colorFor: (n: StoryNode) => string;
  collapsed: Set<string>;
  toggle: (id: string) => void;
  flash: Set<string>; // nodes that just changed in a live update
}

export const StyleContext = createContext<StyleCtx>({
  colorFor: (n) => DEFAULT_COLORS[n.kind],
  collapsed: new Set(),
  toggle: () => {},
  flash: new Set(),
});
