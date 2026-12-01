import { createContext } from 'react';

// Which variable (if any) is being followed across the map.
export interface VarFocus {
  name: string | null;
  sets: Set<string>; // node ids that change it
  checks: Set<string>; // node ids that check it
}

export const NO_FOCUS: VarFocus = { name: null, sets: new Set(), checks: new Set() };
export const VarFocusContext = createContext<VarFocus>(NO_FOCUS);
