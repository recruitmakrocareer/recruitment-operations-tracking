import { useSyncExternalStore } from 'react';
/** true when the viewport is at most `px` wide (Drill Down switches from table to cards at 900) */
export const useNarrow = (px: number): boolean => useSyncExternalStore(cb => { const m = matchMedia(`(max-width: ${px}px)`); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); }, () => matchMedia(`(max-width: ${px}px)`).matches, () => false);
