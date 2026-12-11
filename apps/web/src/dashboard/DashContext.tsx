// Shared Dashboard provider (C3a). It sits ABOVE the page tabs, so every page reads the same filters and the same data set:
//  - the user's own lookups (the options of the filter bar),
//  - the filters (Region / Store / Department) in memory + the page URL (d_region, d_store, d_department) and the chosen page (d_page),
//  - the data of the current query (/api/kpi always; /api/budget/summary only on the Overview).
// A change of filters aborts the old request (useDashData). Nothing here calculates a KPI: the server does.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, type Me } from '@/api';
import { DASH_PAGES, PAGE_URL_KEY, parseDashPage, type DashPage } from './config';
import { EMPTY_DASH_FILTERS, hasDashFilter, mergeDrill, parseDashFilters, sameFilters, sanitizeFilters, toApiQuery, toUrlQuery, urlWantsDashboard, type DashFilters } from './filters';
import type { FilterBarOptions } from './FilterBar';
import { useDashData, type DashState } from './useDashData';

/** Filters and page survive a switch to the list and back inside the same page (memory only: no localStorage; the URL carries them for sharing) */
let dashMemory: { filters: DashFilters; page: DashPage } = { filters: EMPTY_DASH_FILTERS, page: 'overview' };

export interface DashCtx {
  me: Me; tick: number;
  page: DashPage; setPage: (p: DashPage) => void;
  options: FilterBarOptions | null; lookupError: boolean;
  filters: DashFilters; setFilters: (f: DashFilters) => void; filtered: boolean;
  /** the API query of the current filters: the same string for every endpoint that supports them */
  qs: string;
  st: DashState;
  reload: () => void; reloadKey: number;
  /** open the list with the same Region / Store / Department as the Dashboard (a key the drill already sets wins) */
  drill: (dq: string) => void;
}
const Ctx = createContext<DashCtx | null>(null);
export function useDash(): DashCtx { const c = useContext(Ctx); if (!c) throw new Error('useDash outside DashProvider'); return c; }

export function DashProvider({ me, tick, onDrill, children }: { me: Me; tick: number; onDrill: (qs: string) => void; children: ReactNode }) {
  const [reloadKey, setReload] = useState(0);
  const [lk, setLk] = useState<Awaited<ReturnType<typeof api.lookups>> | null>(null); const [lookupError, setLkErr] = useState(false);
  const [raw, setRaw] = useState<DashFilters>(() => (urlWantsDashboard(location.search) ? parseDashFilters(location.search) : dashMemory.filters));
  const [page, setPageState] = useState<DashPage>(() => (urlWantsDashboard(location.search) ? parseDashPage(location.search, me.role) : dashMemory.page));
  useEffect(() => { setLkErr(false); api.lookups().then(setLk).catch(() => setLkErr(true)); }, [tick, reloadKey]);
  // filter options = the user's own lookups (already limited to their scope by the API); nothing is typed and nothing is hard-coded
  const options = useMemo<FilterBarOptions | null>(() => (lk ? { regions: lk.facets.regions, stores: lk.stores.map(s => ({ code: s.code, name: s.name, name_en: s.name_en ?? null })), departments: lk.departments } : null), [lk]);
  const filters = useMemo(() => (options ? sanitizeFilters(raw, { regions: options.regions, stores: options.stores.map(s => s.code), departments: options.departments }) : EMPTY_DASH_FILTERS), [raw, options]);
  useEffect(() => { if (options && !sameFilters(raw, filters)) setRaw(filters); }, [options, raw, filters]); // a value that is not in the user's lookups is dropped (URL included)
  useEffect(() => {
    if (!options) return; dashMemory = { filters, page };
    // the Dashboard owns the URL while it is open: d_region / d_store / d_department, plus d_page (the Overview is the default page and is not written)
    const p = new URLSearchParams(toUrlQuery(filters));
    if (page !== 'overview') p.set(PAGE_URL_KEY, page);
    const qs = p.toString(); history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`);
  }, [options, filters, page]);
  const qs = toApiQuery(filters);
  // Overview: /api/kpi + /api/budget/summary as one set; Pipeline / Aging / Workload: /api/kpi only; Drill Down reads /api/vacancies itself, so the provider asks for nothing
  const st = useDashData(qs, !!options && page !== 'drill', tick, reloadKey, page === 'overview', page);
  const value: DashCtx = {
    me, tick, page, setPage: p => setPageState((DASH_PAGES as readonly string[]).includes(p) ? p : 'overview'),
    options, lookupError, filters, setFilters: setRaw, filtered: hasDashFilter(filters), qs, st,
    reload: () => setReload(n => n + 1), reloadKey,
    drill: dq => onDrill(mergeDrill(dq, filters)),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
