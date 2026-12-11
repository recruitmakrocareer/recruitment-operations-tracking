// Pure aggregation over a Dataset. Stock and Flow are separate functions on purpose: computeStock has NO date-range parameter.
import { inRange, type DateRange } from './dates';
import { PLANS, type Cycle, type Dataset, type FlowData, type Filters, type MasterData, type Plan, type RegionCount, type StockData, type Store } from './types';

export function scopeStores(ds: Dataset, f: Filters): Set<string> {
  return new Set(ds.stores.filter(s => (!f.region || s.group === f.region) && (!f.store || s.code === f.store)).map(s => s.code));
}
export function masterData(ds: Dataset): MasterData {
  const pairs = new Map<string, { group: string; subregion: string }>();
  for (const s of ds.stores) pairs.set(`${s.group}\u0000${s.subregion}`, { group: s.group, subregion: s.subregion });
  return { regions: [...new Set(ds.stores.map(s => s.group))], regionPairs: [...pairs.values()], stores: ds.stores, departments: ds.departments, asOfMs: ds.nowMs };
}
const deptOk = (f: Filters, d: string) => !f.department || d === f.department;

export function computeStock(ds: Dataset, f: Filters): StockData {
  const st = scopeStores(ds, f), byStore = new Map<string, Store>(ds.stores.map(s => [s.code, s]));
  const open = ds.open.filter(v => st.has(v.store) && deptOk(f, v.department));
  const budgetHc = ds.budget.filter(b => st.has(b.store) && deptOk(f, b.department)).reduce((a, b) => a + b.hc, 0);
  const byPlan = Object.fromEntries(PLANS.map(p => [p, 0])) as Record<Plan, number>;
  const regions = new Map<string, RegionCount>();
  let assigned = 0, unassigned = 0;
  for (const v of open) {
    byPlan[v.plan]++;
    const s = byStore.get(v.store)!, k = `${s.group}\u0000${s.subregion}`, c = regions.get(k) ?? { group: s.group, subregion: s.subregion, count: 0 };
    c.count++; regions.set(k, c);
    if (v.plan !== 'Hold' && v.plan !== 'No Plan') v.recruiter ? assigned++ : unassigned++;
  }
  const vacancyHcBudgeted = open.filter(v => v.inBudget).length;
  return { budgetHc, open: open.length, vacancyHcBudgeted, vacancyRate: budgetHc > 0 ? vacancyHcBudgeted / budgetHc : null, byPlan, byRegion: [...regions.values()].sort((a, b) => b.count - a.count || a.group.localeCompare(b.group) || a.subregion.localeCompare(b.subregion)), assigned, unassigned };
}

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);
export function computeFlow(ds: Dataset, f: Filters, range: DateRange): FlowData {
  const st = scopeStores(ds, f), ok = (x: { store: string; department: string }) => st.has(x.store) && deptOk(f, x.department);
  const opened = ds.open.filter(v => ok(v) && inRange(v.openedOn, range)).length + ds.cycles.filter(c => ok(c) && inRange(c.openedOn, range)).length;
  const closedC = ds.cycles.filter(c => ok(c) && inRange(c.closedOn, range));
  const placed = ds.cycles.filter(c => ok(c) && c.outcome === 'placed' && inRange(c.confirmedOn, range));
  const awaiting = closedC.filter(c => c.outcome === 'placed' && !c.confirmedOn).length;
  const n = (p: Cycle['plan']) => placed.filter(c => c.plan === p).length;
  const ext = n('External Recruit'), pro = n('Internal Promote'), tra = n('Internal Transfer');
  const eligible = closedC.filter(c => c.outcome === 'placed' && c.ttfDays !== null);
  const g = (isExt: boolean) => { const xs = eligible.filter(c => (c.plan === 'External Recruit') === isExt).map(c => c.ttfDays as number); return { avgDays: avg(xs), n: xs.length }; };
  return { newlyOpened: opened, closed: closedC.length, netMovement: opened - closedC.length, placement: { external: ext, promote: pro, transfer: tra, internal: pro + tra, awaiting }, ttf: { external: g(true), internal: g(false) } };
}
/** Region view helpers: aggregate (group, subregion) rows to regional groups */
export const byGroup = (rows: RegionCount[]) => { const m = new Map<string, number>(); for (const r of rows) m.set(r.group, (m.get(r.group) ?? 0) + r.count); return [...m.entries()].map(([group, count]) => ({ group, count })).sort((a, b) => b.count - a.count || a.group.localeCompare(b.group)); };
/** subregion names that appear in more than one group (e.g. North Central, West Central): the UI must show the group beside them */
export const collidingSubregions = (rows: { group: string; subregion: string }[]) => { const m = new Map<string, Set<string>>(); for (const r of rows) (m.get(r.subregion) ?? m.set(r.subregion, new Set()).get(r.subregion)!).add(r.group); return new Set([...m].filter(([, g]) => g.size > 1).map(([s]) => s)); };
