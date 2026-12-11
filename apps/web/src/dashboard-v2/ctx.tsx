import { createContext, useContext } from 'react';
import { pick, type Bi, type Lang } from './labels';
import type { V2Role } from './types';
export interface V2Ctx { role: V2Role; lang: Lang }
export const Ctx = createContext<V2Ctx>({ role: 'ADMIN', lang: 'en' });
/** t(bi) -> text in the active language (single language per screen: no mixed TH / EN) */
export const useT = () => { const { lang } = useContext(Ctx); return (b: Bi) => pick(b, lang); };
export const useLang = () => useContext(Ctx);
export const nf = (n: number, lang: Lang) => n.toLocaleString(lang === 'th' ? 'th-TH-u-nu-latn' : 'en-US');
export const pct = (x: number, lang: Lang) => `${(x * 100).toLocaleString(lang === 'th' ? 'th-TH-u-nu-latn' : 'en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
