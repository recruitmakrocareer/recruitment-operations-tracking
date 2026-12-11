// Dashboard configuration. One flag decides who sees the Dashboard menu (HR_STORE works from the list only).
import type { Me } from '../api';

/** roles that get the Dashboard menu; remove a role here to hide the menu for it (the API still limits the data by scope) */
export const DASHBOARD_ROLES: readonly string[] = ['ADMIN', 'TA', 'EXEC', 'AREA_HR'];
export const hasDashboard = (me: Pick<Me, 'role'>) => DASHBOARD_ROLES.includes(me.role);

/** the six pages of the Dashboard (all built: Overview, Pipeline, Drill Down, Aging, Workload and Data Quality) */
export const DASH_PAGES = ['overview', 'pipeline', 'drill', 'aging', 'workload', 'quality'] as const;
export type DashPage = (typeof DASH_PAGES)[number];
export const BUILT_PAGES: readonly DashPage[] = ['overview', 'pipeline', 'drill', 'aging', 'workload', 'quality'];

/** the page is kept in the page URL as d_page (same prefix as the filters); the Overview is the default and is not written */
export const PAGE_URL_KEY = 'd_page';
/** the page asked for by a location.search string and this role: an unknown value, a repeated key or a role without the Dashboard gives the Overview */
export function parseDashPage(search: string, role: string): DashPage {
  const all = new URLSearchParams(search).getAll(PAGE_URL_KEY);
  const v = all.length === 1 ? all[0] : '';
  return DASHBOARD_ROLES.includes(role) && (DASH_PAGES as readonly string[]).includes(v) ? (v as DashPage) : 'overview';
}

/** open-position Fulfillment Plan groups in display order; `__none__` = no plan yet. `__closed__` (closed positions) is never one of them. */
export const OPEN_PLAN_KEYS = ['External Recruit', 'Internal Promote', 'Internal Transfer', 'Hold', '__none__'] as const;
export const CLOSED_KEY = '__closed__';
export const PLAN_COLOR: Record<string, string> = {
  'External Recruit': 'var(--plan-external)', 'Internal Promote': 'var(--plan-promote)', 'Internal Transfer': 'var(--plan-transfer)', Hold: 'var(--plan-hold)', __none__: 'var(--plan-none)',
};

/** the "Cancelled reports" card (ADMIN / TA) reads /api/admin/voids, which cannot filter by Region / Store / Department yet:
 *  no filter -> the data; any filter -> a "does not support filters" note (the endpoint is NOT called, no 0 is shown, the card stays); other roles -> no card */
export function voidCardMode(role: string, filtered: boolean): 'data' | 'unsupported' | 'none' {
  if (role !== 'ADMIN' && role !== 'TA') return 'none';
  return filtered ? 'unsupported' : 'data';
}
