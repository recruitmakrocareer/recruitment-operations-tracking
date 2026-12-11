// Deterministic mock fixtures (seeded PRNG, fixed mock "now"). No Math.random(), no clock at render time.
// Structure mirrors the validated Demo structure (171 stores / 6 regional groups / 14 subregion names / 16 (group, subregion) pairs).
// Numbers are MOCK: they exist to exercise the UI, never to be quoted as results.
import { addDays, bangkokDate } from './dates';
import { PLANS, type BudgetLine, type Cycle, type Dataset, type OpenVacancy, type Plan, type Store, type V2Role } from './types';

/** fixed mock reference: Fri 11 Dec 2026 09:00 Asia/Bangkok */
export const MOCK_NOW_MS = Date.UTC(2026, 11, 11, 2, 0, 0);
export const MOCK_TODAY = bangkokDate(MOCK_NOW_MS);

function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** [group, subregion, store count] - same hierarchy and counts as the Demo structure */
const STRUCTURE: [string, string, number][] = [
  ['BKK and Greater', 'Bangkok East', 26], ['BKK and Greater', 'Bangkok West', 20], ['BKK and Greater', 'Happitat (Forestias-Bangna)', 1], ['BKK and Greater', 'North Central', 6], ['BKK and Greater', 'West Central', 3],
  ['Central', 'North Central', 6], ['Central', 'West Central', 10],
  ['East', 'Lower East', 10], ['East', 'Upper East', 9],
  ['North', 'Lower North', 10], ['North', 'Upper North', 14],
  ['Northeast', 'Lower East Northeast', 9], ['Northeast', 'Lower West Northeast', 8], ['Northeast', 'Upper Northeast', 13],
  ['South', 'Lower South', 10], ['South', 'Upper South', 16],
];
export const ALL_STORES: Store[] = (() => { const out: Store[] = []; let n = 0; for (const [group, subregion, c] of STRUCTURE) for (let i = 0; i < c; i++) { n++; out.push({ code: String(n).padStart(3, '0'), name: `Mock Store ${String(n).padStart(3, '0')}`, group, subregion }); } return out; })();
export const DEPARTMENTS = ['Fresh', 'Grocery', 'Non-Food', 'Frozen & Chilled', 'Front End', 'Operations Support'];

export interface Spec {
  id: string; role: V2Role | 'EMPTY'; seed: number; stores: (s: Store) => boolean; budgetHc: number; plan: Record<Plan, number>; budgetedOpen: number;
  recruiters: string[]; unassignedApplicable: number; cycleCount: number; scenario: boolean;
}
const ADMIN_SPEC: Spec = { id: 'ADMIN', role: 'ADMIN', seed: 20261211, stores: () => true, budgetHc: 3008, plan: { 'External Recruit': 169, 'Internal Promote': 66, 'Internal Transfer': 13, Hold: 16, 'No Plan': 5 }, budgetedOpen: 247, recruiters: ['Recruiter A', 'Recruiter B', 'Recruiter C'], unassignedApplicable: 15, cycleCount: 900, scenario: true };
/** AREA_HR sees only its own area (North + Northeast stores): own numbers, own recruiters, never derived from ADMIN */
const AREA_SPEC: Spec = { id: 'AREA_HR', role: 'AREA_HR', seed: 7771, stores: s => s.group === 'North' && s.subregion === 'Upper North', budgetHc: 212, plan: { 'External Recruit': 4, 'Internal Promote': 1, 'Internal Transfer': 1, Hold: 1, 'No Plan': 0 }, budgetedOpen: 6, recruiters: ['Recruiter D', 'Recruiter E'], unassignedApplicable: 1, cycleCount: 70, scenario: true };
const EMPTY_SPEC: Spec = { id: 'EMPTY', role: 'EMPTY', seed: 1, stores: () => false, budgetHc: 0, plan: { 'External Recruit': 0, 'Internal Promote': 0, 'Internal Transfer': 0, Hold: 0, 'No Plan': 0 }, budgetedOpen: 0, recruiters: [], unassignedApplicable: 0, cycleCount: 0, scenario: false };

const pick = <T,>(r: () => number, a: readonly T[]) => a[Math.floor(r() * a.length)];

export function buildDataset(spec: Spec): Dataset {
  const r = rng(spec.seed), stores = ALL_STORES.filter(spec.stores);
  // budget: store x department weights, integer allocation by largest remainder so the total is exact
  const cells = stores.flatMap(s => DEPARTMENTS.map(d => ({ store: s.code, department: d, w: 0.4 + r() })));
  const wSum = cells.reduce((a, c) => a + c.w, 0), raw = cells.map(c => (c.w / wSum) * spec.budgetHc);
  const alloc = raw.map(Math.floor); let rest = spec.budgetHc - alloc.reduce((a, b) => a + b, 0);
  raw.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, Math.max(0, rest)).forEach(([, i]) => { alloc[i]++; rest--; });
  const budget: BudgetLine[] = cells.map((c, i) => ({ store: c.store, department: c.department, hc: alloc[i] })).filter(b => b.hc > 0);
  // open vacancy records: exact plan split; a store list that always contains the single "Happitat" store when in scope
  const plans: Plan[] = PLANS.flatMap(p => Array<Plan>(spec.plan[p]).fill(p));
  const total = plans.length;
  for (let i = total - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [plans[i], plans[j]] = [plans[j], plans[i]]; }
  const applicable = plans.map((p, i) => [p, i] as const).filter(([p]) => p !== 'Hold' && p !== 'No Plan').map(([, i]) => i);
  const unassigned = new Set(applicable.slice(0, spec.unassignedApplicable));
  const budgeted = new Set<number>();
  const idx = Array.from({ length: total }, (_, i) => i); for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  idx.slice(0, spec.budgetedOpen).forEach(i => budgeted.add(i));
  const happitat = stores.find(s => s.subregion.startsWith('Happitat'));
  let ri = 0;
  const open: OpenVacancy[] = plans.map((plan, i) => {
    const store = i === 0 && happitat ? happitat : pick(r, stores);
    const needsR = plan !== 'Hold' && plan !== 'No Plan' && !unassigned.has(i);
    return { id: `V${spec.id[0]}${String(i + 1).padStart(4, '0')}`, store: store.code, department: pick(r, DEPARTMENTS), plan, recruiter: needsR ? spec.recruiters[ri++ % spec.recruiters.length] : null, openedOn: addDays(MOCK_TODAY, -Math.floor(r() * 200)), inBudget: budgeted.has(i) };
  });
  if (spec.scenario && open.length) open[open.length - 1].openedOn = MOCK_TODAY; // "Today": exactly one newly opened record
  // closed cycles over the last ~400 days (history for Week / Month / Quarter / YTD presets)
  const weekStart = addDays(MOCK_TODAY, -4); // Mon 7 Dec
  const cycles: Cycle[] = [];
  for (let i = 0; i < spec.cycleCount && stores.length; i++) {
    const plan = (x => (x < 0.7 ? 'External Recruit' : x < 0.94 ? 'Internal Promote' : 'Internal Transfer'))(r()) as Cycle['plan'];
    const dur = plan === 'External Recruit' ? 18 + Math.floor(r() * 75) : 8 + Math.floor(r() * 40);
    const closedOn = addDays(MOCK_TODAY, -Math.floor(r() * 400) - 1);
    if (spec.scenario && closedOn >= weekStart) { i--; continue; } // the current week is built by hand below
    const placed = r() < 0.9, confirmedOn = placed ? addDays(closedOn, Math.floor(r() * 5)) : null;
    cycles.push({ id: `C${spec.id[0]}${String(i + 1).padStart(4, '0')}`, store: pick(r, stores).code, department: pick(r, DEPARTMENTS), plan, openedOn: addDays(closedOn, -dur), closedOn, outcome: placed ? 'placed' : 'cancelled', confirmedOn: confirmedOn && confirmedOn <= MOCK_TODAY ? confirmedOn : null, ttfDays: placed ? dur : null });
  }
  if (spec.scenario && stores.length) {
    const s = stores[0].code, mk = (id: string, plan: Cycle['plan'], dur: number, closedOn: string, confirmedOn: string | null, outcome: Cycle['outcome'] = 'placed'): Cycle => ({ id: `${id}${spec.id[0]}`, store: s, department: DEPARTMENTS[0], plan, openedOn: addDays(closedOn, -dur), closedOn, outcome, confirmedOn, ttfDays: outcome === 'placed' ? dur : null });
    // closed last Friday, start-work confirmed this week -> Placement > Closed this week; closed this week: 2 external (small TTF sample), 0 internal (no TTF)
    cycles.push(mk('SC1', 'External Recruit', 41, addDays(MOCK_TODAY, -7), addDays(MOCK_TODAY, -3)), mk('SC2', 'Internal Promote', 22, addDays(MOCK_TODAY, -7), addDays(MOCK_TODAY, -2)), mk('SC3', 'Internal Transfer', 15, addDays(MOCK_TODAY, -8), addDays(MOCK_TODAY, -2)), mk('SC4', 'External Recruit', 30, addDays(MOCK_TODAY, -8), addDays(MOCK_TODAY, -1)));
    cycles.push(mk('SC5', 'External Recruit', 35, addDays(MOCK_TODAY, -2), null), mk('SC6', 'External Recruit', 52, addDays(MOCK_TODAY, -3), null)); // closed this week, start-work not confirmed yet
  }
  return { id: spec.id, role: spec.role, recruiters: spec.recruiters, stores, departments: DEPARTMENTS, budget, open, cycles, nowMs: MOCK_NOW_MS };
}

const cache = new Map<string, Dataset>();
export function datasetFor(role: V2Role | 'EMPTY'): Dataset {
  let d = cache.get(role); if (!d) { d = buildDataset(role === 'ADMIN' ? ADMIN_SPEC : role === 'AREA_HR' ? AREA_SPEC : EMPTY_SPEC); cache.set(role, d); } return d;
}
