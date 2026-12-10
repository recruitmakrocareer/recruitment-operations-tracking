// Dashboard filters (C2b): pure helpers. State <-> URL query <-> API query. Nothing here filters or calculates a KPI: the server does.
// The same three keys (region, store, department) go to /api/kpi and /api/budget/summary; level and subregion are never sent.

/** the value /api/kpi and /api/budget/summary read as "no Region" (NONE in apps/api/src/app.ts) */
export const NONE_REGION = '__none__';
export const FILTER_KEYS = ['region', 'store', 'department'] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];
export type DashFilters = Record<FilterKey, string>;
export const EMPTY_DASH_FILTERS: DashFilters = { region: '', store: '', department: '' };

/** keys in the page URL carry a prefix so they never collide with the list's own filters */
export const URL_PREFIX = 'd_';
export const urlKey = (k: FilterKey) => `${URL_PREFIX}${k}`;

export interface FilterOptions { regions: string[]; stores: string[]; departments: string[] }

export const hasDashFilter = (f: DashFilters) => FILTER_KEYS.some(k => f[k] !== '');
export const countDashFilters = (f: DashFilters) => FILTER_KEYS.filter(k => f[k] !== '').length;
export const sameFilters = (a: DashFilters, b: DashFilters) => FILTER_KEYS.every(k => a[k] === b[k]);

/** read the filters from a location.search string (missing / repeated keys -> '') */
export function parseDashFilters(search: string): DashFilters {
  const p = new URLSearchParams(search); const out = { ...EMPTY_DASH_FILTERS };
  for (const k of FILTER_KEYS) { const all = p.getAll(urlKey(k)); out[k] = all.length === 1 ? all[0] : ''; }
  return out;
}
/** does the URL ask for the Dashboard (any prefixed key present, the page key included)? */
export const urlWantsDashboard = (search: string) => { const p = new URLSearchParams(search); return FILTER_KEYS.some(k => p.has(urlKey(k))) || p.has(`${URL_PREFIX}page`); };

/** the page-URL query for these filters (only the ones in use) */
export function toUrlQuery(f: DashFilters): string {
  const p = new URLSearchParams(); for (const k of FILTER_KEYS) if (f[k]) p.set(urlKey(k), f[k]); return p.toString();
}
/** the API query: the same string for /api/kpi and /api/budget/summary. Only region / store / department, only when set. */
export function toApiQuery(f: DashFilters): string {
  const p = new URLSearchParams(); for (const k of FILTER_KEYS) if (f[k]) p.set(k, f[k]); return p.toString();
}
/** drop every value that is not one of the user's own lookups (nothing outside the scope is ever sent) */
export function sanitizeFilters(f: DashFilters, o: FilterOptions): DashFilters {
  return {
    region: f.region === NONE_REGION || o.regions.includes(f.region) ? f.region : '',
    store: o.stores.includes(f.store) ? f.store : '',
    department: o.departments.includes(f.department) ? f.department : '',
  };
}
/** merge the Dashboard filters into a drill-down query for the list (a key the drill already sets wins) */
export function mergeDrill(qs: string, f: DashFilters): string {
  const p = new URLSearchParams(qs); for (const k of FILTER_KEYS) if (f[k] && !p.has(k)) p.set(k, f[k]); return p.toString();
}

/** a store as the filter shows it: "001 · English name" for the English reader, "001 · ชื่อไทย" for the Thai reader.
 *  A missing name gives the code alone: the English view never falls back to the Thai name. The value sent to the API is always the 3-character code. */
export function storeLabel(s: { code: string; name?: string | null; name_en?: string | null }, thai: boolean): string {
  const n = ((thai ? s.name : s.name_en) ?? '').trim();
  return n ? `${s.code} · ${n}` : s.code;
}
