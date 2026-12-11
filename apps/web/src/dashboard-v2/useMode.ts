import { useSyncExternalStore } from 'react';
export type Mode = 'desktop' | 'tablet' | 'mobile';
const Q = { mobile: '(max-width: 640px)', tablet: '(max-width: 1023px)' };
const mode = (): Mode => (matchMedia(Q.mobile).matches ? 'mobile' : matchMedia(Q.tablet).matches ? 'tablet' : 'desktop');
const sub = (cb: () => void) => { const a = matchMedia(Q.mobile), b = matchMedia(Q.tablet); a.addEventListener('change', cb); b.addEventListener('change', cb); return () => { a.removeEventListener('change', cb); b.removeEventListener('change', cb); }; };
/** desktop >= 1024 (collapsible sidebar) | tablet 641-1023 (auto-collapsed rail) | mobile <= 640 (hamburger + drawer) */
export const useMode = (): Mode => useSyncExternalStore(sub, mode, () => 'desktop');
