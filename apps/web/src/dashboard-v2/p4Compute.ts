// Pure V2-P4 aggregation (Data Quality + Position). Stock only: there is NO date-range parameter anywhere in this file.
import { DQ_CODES, dqIssueCodes, type DqCode } from './dqRules';
import type { DqKpi, DqList, DqRecord, DqRow, PosBudgetCell, PosGrains, PosRecord, PositionData, PosRegion, PosRow, PosSource, PosSummary, PosOption } from './p4Types';
import { compareCode, sortByStoreCode } from './storeSort';
import type { Filters } from './types';

type Scoped = { storeKey: string; group: string; department: string };
export const p4InScope = (r: Scoped, f: Filters) => (!f.region || r.group === f.region) && (!f.store || r.storeKey === f.store) && (!f.department || r.department === f.department);
export const DQ_LIST_LIMIT = 200;

/**
 * Mock CURRENT-RECORD contract (P4-R02, mock only; no production record-master is implemented here, that is Track B).
 * Several representations (recruitment cycles) may share one vacancyId. The CURRENT state of a vacancy comes from the representation marked `current`:
 *  - identical duplicate representations count once;
 *  - historical (unmarked) cycles never override the current record, whether they are open or closed (state is NEVER inferred from "an open representation exists");
 *  - a lone representation is the current one; several representations with NO current marker, or current ones that disagree, are a DATA INCONSISTENCY: reported, never resolved by array order;
 *  - void / test, scope and filters are judged on the current representation only (an ineligible historical record cannot reintroduce an excluded current vacancy).
 */
const sig = (r: DqRecord) => JSON.stringify([r.isOpen, r.headcount, r.plan, r.status, r.excluded ?? '', r.storeKey, r.department, r.positionKey, r.extraIssues ?? []]);
const sigC = (r: DqRecord) => `${r.cycleId}|${sig(r)}`;
export function resolveVacancies(all: DqRecord[]): { current: DqRecord[]; conflicts: DqRecord[][] } {
  const by = new Map<string, DqRecord[]>(); for (const r of all) by.set(r.vacancyId, [...(by.get(r.vacancyId) ?? []), r]);
  const current: DqRecord[] = [], conflicts: DqRecord[][] = [];
  for (const reps of by.values()) {
    const marked = reps.filter(r => r.current), cand = marked.length > 0 ? marked : new Set(reps.map(sigC)).size === 1 ? reps : [];
    if (cand.length > 0 && new Set(cand.map(sig)).size === 1) current.push(cand[0]); else conflicts.push(cand.length > 0 ? cand : reps);
  }
  return { current, conflicts };
}
/** Eligible = the CURRENT record of a vacancy that is not void / test (V1 NOT_VOID_ONLY), inside the authorized scope + shared filters. Open AND closed. One entry per distinct vacancyId. */
export const eligibleDq = (all: DqRecord[], f: Filters) => resolveVacancies(all).current.filter(r => !r.excluded && p4InScope(r, f));
/** vacancyIds whose current state is inconsistent (in scope, not excluded on any candidate). The mock adapter answers Insufficient Data while this is non-empty. */
export const dqConflicts = (all: DqRecord[], f: Filters): string[] => resolveVacancies(all).conflicts.filter(g => g.some(r => !r.excluded && p4InScope(r, f))).map(g => g[0].vacancyId).sort();
/** distinct issue codes of a record. D17: a closed record never carries one (V1 `is_open === false -> []`); extraIssues are fixture-only forward-compat codes, open records only. */
export function issuesOfRecord(r: DqRecord): string[] { return r.isOpen ? [...new Set<string>([...dqIssueCodes(r), ...(r.extraIssues ?? [])])] : []; }
const isKnown = (c: string): c is DqCode => (DQ_CODES as readonly string[]).includes(c);

export function computeDqKpi(all: DqRecord[], f: Filters): DqKpi {
  const el = eligibleDq(all, f), codes = Object.fromEntries(DQ_CODES.map(c => [c, 0])) as Record<DqCode, number>; let dqRows = 0, other = 0;
  for (const r of el) { const is = issuesOfRecord(r); if (is.length === 0) continue; dqRows++; for (const c of DQ_CODES) if (is.includes(c)) codes[c]++; if (is.some(c => !isKnown(c))) other++; }
  return { total: el.length, open: el.filter(r => r.isOpen).length, closed: el.filter(r => !r.isOpen).length, dqRows, dqRate: el.length > 0 ? dqRows / el.length : null, codes, other };
}
/** the positions behind dq_rows: one row per record (never per issue), server order = store code (natural), then id. The cap applies AFTER the scope filter. */
export function computeDqList(all: DqRecord[], f: Filters, limit = DQ_LIST_LIMIT): DqList {
  const hit = eligibleDq(all, f).filter(r => issuesOfRecord(r).length > 0).sort((a, b) => a.vacancyId.localeCompare(b.vacancyId));
  const ordered = sortByStoreCode(hit, r => r.storeCode, 'asc'), rows: DqRow[] = ordered.slice(0, limit).map(r => ({ id: r.vacancyId, storeKey: r.storeKey, storeCode: r.storeCode, storeName: r.storeName, department: r.department, position: r.position, level: r.level, plan: r.plan, status: r.status, recruiter: r.recruiter, issues: issuesOfRecord(r) }));
  return { rows, total: hit.length, loaded: rows.length, truncated: hit.length > rows.length, limit };
}

export type DqRecon = 'loading' | 'error' | 'none' | 'insufficient' | 'mismatch' | 'incomplete' | 'truncated' | 'reconciled';
type Sl<T> = { state: 'loading' | 'empty' | 'error' | 'insufficient' | 'ok'; data: T | null };
const fin = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
/** Both answers belong to the SAME key (scope + filters + refresh epoch) because both hooks use useKeyed with the same key. Never "reconciled" while loading / failed / unusable. Precedence: insufficient -> mismatch -> incomplete -> truncated. */
export function dqReconcile(kpi: Sl<DqKpi>, list: Sl<DqList>): DqRecon {
  if (kpi.state === 'loading' || list.state === 'loading') return 'loading';
  if (kpi.state === 'error' || list.state === 'error') return 'error';
  if (kpi.state === 'empty') return 'none'; // zero eligible records: nothing to reconcile
  if (kpi.state === 'insufficient' || list.state === 'insufficient') return 'insufficient';
  const k = kpi.data, l = list.data;
  if (!k || !fin(k.total) || !fin(k.dqRows)) return 'insufficient';
  if (list.state !== 'ok' || !l || !fin(l.total)) return 'incomplete';
  if (l.total !== k.dqRows) return 'mismatch';
  if (!l.truncated && l.rows.length !== l.total) return 'incomplete';
  if (l.truncated) return 'truncated';
  return 'reconciled';
}

// ---------------------------------------------------------------- Position
const grains = (rs: PosRecord[], bs: PosBudgetCell[]): PosGrains => ({ records: rs.length, vacancyHc: rs.reduce((a, r) => a + r.headcount, 0), budgetedVacancyHc: rs.reduce((a, r) => a + r.budgetedHc, 0), budgetHc: bs.reduce((a, b) => a + b.hc, 0) });
/** Vacancy Rate = Budgeted Vacancy HC / Budget HC of the SAME position + org scope. Never records / HC, never position vacancy / org-wide budget. */
export function summarize(rs: PosRecord[], bs: PosBudgetCell[]): PosSummary {
  const g = grains(rs, bs);
  const bad = !Object.values(g).every(fin) || rs.some(r => !fin(r.headcount) || !fin(r.budgetedHc) || r.headcount < 0 || r.budgetedHc < 0 || r.budgetedHc > r.headcount) || bs.some(b => !fin(b.hc) || b.hc < 0);
  if (bad) return { ...g, rate: null, rateState: 'insufficient' };
  if (g.budgetHc <= 0) return { ...g, rate: null, rateState: 'noBudget' };
  return { ...g, rate: g.budgetedVacancyHc / g.budgetHc, rateState: 'ok' };
}
const regionOf = (x: { group: string; subregion: string }) => `${x.group}|${x.subregion}`;
export function computePosition(src: PosSource, f: Filters, positionKey: string): PositionData {
  const rs = src.records.filter(r => p4InScope(r, f)), bs = src.budget.filter(b => p4InScope(b, f));
  const options: PosOption[] = src.master.map(m => ({ key: m.key, name: m.name, level: m.level, ...grains(rs.filter(r => r.positionKey === m.key), bs.filter(b => b.positionKey === m.key)) })).filter(o => o.budgetHc > 0 || o.records > 0);
  const valid = positionKey === '' || options.some(o => o.key === positionKey), selectedKey = valid ? positionKey : '';
  const sr = selectedKey ? rs.filter(r => r.positionKey === selectedKey) : rs, sb = selectedKey ? bs.filter(b => b.positionKey === selectedKey) : bs;
  const keys = new Map<string, { group: string; subregion: string }>(); for (const x of [...sr, ...sb]) keys.set(regionOf(x), { group: x.group, subregion: x.subregion });
  const regions: PosRegion[] = [...keys.entries()].map(([k, v]) => ({ ...v, ...summarize(sr.filter(r => regionOf(r) === k), sb.filter(b => regionOf(b) === k)) }))
    .sort((a, b) => b.records - a.records || a.group.localeCompare(b.group) || a.subregion.localeCompare(b.subregion)); // default ranking: open Vacancy Records, stable tie-break (group, subregion)
  const rows: PosRow[] = sortByStoreCode([...sr].sort((a, b) => a.id.localeCompare(b.id)), r => r.storeCode, 'asc').map(r => ({ id: r.id, storeKey: r.storeKey, storeCode: r.storeCode, storeName: r.storeName, group: r.group, subregion: r.subregion, department: r.department, plan: r.plan, recruiter: r.recruiter, headcount: r.headcount, budgetedHc: r.budgetedHc }));
  return { options, selectedKey, selectionCleared: !valid, summary: summarize(sr, sb), regions, rows };
}
/** the regional rows add up to the selected position's totals (records, Vacancy HC, Budgeted Vacancy HC, Budget HC) */
export function regionsReconcile(d: PositionData): boolean {
  const s = d.summary, sum = (k: keyof PosGrains) => d.regions.reduce((a, r) => a + r[k], 0);
  return sum('records') === s.records && sum('vacancyHc') === s.vacancyHc && sum('budgetedVacancyHc') === s.budgetedVacancyHc && sum('budgetHc') === s.budgetHc && d.rows.length === s.records;
}
export { compareCode };

/** Regional Group view: roll the (group, subregion) rows up to their group. Rate is recomputed from the summed grains, never averaged. */
export function rollupGroups(regions: PosRegion[]): PosRegion[] {
  const by = new Map<string, PosRegion[]>(); for (const r of regions) by.set(r.group, [...(by.get(r.group) ?? []), r]);
  return [...by.entries()].map(([group, rs]) => { const g: PosGrains = { records: 0, vacancyHc: 0, budgetedVacancyHc: 0, budgetHc: 0 }; for (const r of rs) { g.records += r.records; g.vacancyHc += r.vacancyHc; g.budgetedVacancyHc += r.budgetedVacancyHc; g.budgetHc += r.budgetHc; }
    const rateState = rs.some(r => r.rateState === 'insufficient') ? 'insufficient' as const : g.budgetHc <= 0 ? 'noBudget' as const : 'ok' as const;
    return { group, subregion: '', ...g, rate: rateState === 'ok' ? g.budgetedVacancyHc / g.budgetHc : null, rateState }; })
    .sort((a, b) => b.records - a.records || a.group.localeCompare(b.group));
}
/** subregion names that exist in more than one regional group (the group is then shown next to the name) */
export const collidingSubregionNames = (regions: PosRegion[]): Set<string> => { const g = new Map<string, Set<string>>(); for (const r of regions) g.set(r.subregion, (g.get(r.subregion) ?? new Set()).add(r.group)); return new Set([...g.entries()].filter(([, s]) => s.size > 1).map(([k]) => k)); };
