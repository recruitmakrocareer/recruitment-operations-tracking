// V2-P4 mock sources (Data Quality + Position). Deterministic: FNV-1a hashes, no Math.random(), no clock. Numbers are MOCK.
// DEFAULT sources are DERIVED from the validated P1/P2 mock (ds.open / ds.cycles / ds.budget / recordsFor) and never change them.
// ISOLATED fixtures (named) are raw arrays used by logic tests and by the preview/test hook (window.__v2P4.useFixture); they never mix into the defaults.
import { ALL_STORES, datasetFor } from './fixtures';
import { POSITIONS, recordsFor } from './pipelineFixtures';
import type { PipelineRecord, StageKey } from './pipelineTypes';
import type { DqRecord, PosBudgetCell, PositionMaster, PosRecord, PosSource } from './p4Types';
import type { Plan, V2Role } from './types';

const h = (s: string) => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return (x >>> 0) / 4294967296; };

/** Position master (MOCK). Stable key per position: records / budget join on the key, NEVER on the display name. */
const LEVEL: Record<string, string> = { 'Team Leader': 'Supervisor', 'Section Manager': 'Manager' };
export const POSITION_MASTER: PositionMaster[] = POSITIONS.map((name, i) => ({ key: `pos-${i + 1}`, name, level: LEVEL[name] ?? 'Staff' }));
const byName = new Map(POSITION_MASTER.map(m => [m.name, m]));

/**
 * Stored recruitment status behind a P2 pipeline stage (mock mapping, P4-R03). Nothing here invents a status:
 *  - 'ext.unspecified' ("Not specified") = a genuinely MISSING External status (V1: `recruitment_status ?? NONE`), stored blank -> the existing V1 predicate EXT_STATUS decides;
 *  - 'ext.legacy' = the legacy "In Progress" status (D7), stored as such -> existing V1 predicate (STATUS_MISMATCH) decides;
 *  - a stage / plan this mapping does not know is an explicit MOCK DATA-CONTRACT INCONSISTENCY (throws), never silently converted to a valid or a missing status.
 */
const EXT_STATUS_OF: Partial<Record<StageKey, string>> = { 'ext.unspecified': '', 'ext.recruiting': 'Recruiting', 'ext.reviewCv': 'Review CV', 'ext.interview': 'Interview', 'ext.hiring': 'Hiring', 'ext.onboarding': 'Onboarding', 'ext.legacy': 'In Progress' };
const INT_IN_PROGRESS: StageKey[] = ['int.review', 'int.interview', 'int.waitingApprove'];
const contract = (plan: string, stage: StageKey | null) => new Error(`mock data-contract inconsistency: no stored status for plan "${plan}" / stage "${stage}"`);
export function storedStatusOf(plan: Plan, stage: StageKey | null): string {
  if (plan === 'Hold') return 'Hold';
  if (plan === 'External Recruit') { const s = stage ? EXT_STATUS_OF[stage] : undefined; if (s === undefined) throw contract(plan, stage); return s; }
  if (plan === 'Internal Promote' || plan === 'Internal Transfer') {
    if (stage === 'int.donePending' || stage === 'int.done') return plan === 'Internal Promote' ? 'Promote Done' : 'Transfer Done';
    if (stage && INT_IN_PROGRESS.includes(stage)) return 'In Progress'; throw contract(plan, stage);
  }
  if (plan === 'No Plan') return ''; // blank fulfillment plan, blank status
  throw contract(plan, stage);
}
const cache = new Map<string, DqRecord[]>(), posCache = new Map<string, PosSource>();

/**
 * Default DQ universe of a role = every ELIGIBLE vacancy record: the open records (ds.open, via recordsFor) + closed records.
 * IDENTITY (P4-R01): `vacancyId` is the Vacancy Record identity, `cycleId` the recruitment cycle. Open: vacancyId = the open vacancy id (cycleId `CY-<id>`).
 * Closed: [ASSUMPTION] every mock closed cycle (ds.cycles) stands for ONE distinct SYNTHETIC closed vacancy record `VC-<cycleId>`; these are mock identities, NOT production vacancy ids.
 * The default universe has exactly one representation per vacancy; multi-cycle vacancies exist only in the isolated `identity` / `conflict` fixtures.
 * Open: plan 'No Plan' is a blank stored plan; headcount 1 (same convention as P1, where Vacancy HC = records); every other record is valid.
 * Closed: stored plan/status as of closing; they only widen the denominator (V1: closed records never carry issues).
 */
export function dqRecordsFor(role: V2Role | 'EMPTY'): DqRecord[] {
  const hit = cache.get(role); if (hit) return hit;
  const ds = datasetFor(role), stores = new Map(ds.stores.map(s => [s.code, s]));
  const open = recordsFor(role).map((r): DqRecord => { const m = byName.get(r.position) ?? POSITION_MASTER[0];
    return { vacancyId: r.id, cycleId: `CY-${r.id}`, isOpen: true, headcount: 1, plan: r.plan === 'No Plan' ? '' : r.plan, status: storedStatusOf(r.plan, r.stage), storeKey: r.storeKey, storeCode: r.storeCode, storeName: r.storeName, group: r.group, subregion: r.subregion, department: r.department, positionKey: m.key, position: m.name, level: m.level, recruiter: r.recruiter }; });
  const closed = ds.cycles.map((c, i): DqRecord => { const s = stores.get(c.store)!, m = POSITION_MASTER[Math.floor(h(c.id + 'ps') * POSITION_MASTER.length)]; void i;
    return { vacancyId: `VC-${c.id}`, cycleId: c.id, isOpen: false, headcount: 1, plan: c.plan, status: 'Closed', storeKey: s.code, storeCode: s.code, storeName: s.name, group: s.group, subregion: s.subregion, department: c.department, positionKey: m.key, position: m.name, level: m.level, recruiter: null }; });
  const out = [...open, ...closed]; cache.set(role, out); return out;
}

/**
 * Default Position source of a role (MOCK; separate from the P1 modules, which are untouched).
 *   records : the open records (headcount 1, same as P1) with the P1 inBudget flag as budgetedHc (so Vacancy HC / Budgeted Vacancy HC match P1 totals);
 *   budget  : each P1 Budget line (store x department) is SPLIT across the position master by deterministic hash weights (largest remainder, ties by key),
 *             so the position budgets of a scope add up exactly to the P1 Budget Headcount of that scope. Not derived from record counts.
 */
export function positionSourceFor(role: V2Role | 'EMPTY'): PosSource {
  const hit = posCache.get(role); if (hit) return hit;
  const ds = datasetFor(role), stores = new Map(ds.stores.map(s => [s.code, s])), inBudget = new Map(ds.open.map(v => [v.id, v.inBudget]));
  const records = recordsFor(role).map((r: PipelineRecord): PosRecord => ({ id: r.id, positionKey: (byName.get(r.position) ?? POSITION_MASTER[0]).key, storeKey: r.storeKey, storeCode: r.storeCode, storeName: r.storeName, group: r.group, subregion: r.subregion, department: r.department, plan: r.plan, recruiter: r.recruiter, headcount: 1, budgetedHc: inBudget.get(r.id) ? 1 : 0 }));
  const budget: PosBudgetCell[] = [];
  for (const line of ds.budget) {
    const s = stores.get(line.store)!, w = POSITION_MASTER.map(m => 0.3 + h(`${line.store}|${line.department}|${m.key}|bg`)), sum = w.reduce((a, b) => a + b, 0), raw = w.map(x => (x / sum) * line.hc), alloc = raw.map(Math.floor);
    let rest = line.hc - alloc.reduce((a, b) => a + b, 0);
    raw.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, Math.max(0, rest)).forEach(([, i]) => { alloc[i]++; rest--; });
    alloc.forEach((hc, i) => { if (hc > 0) budget.push({ positionKey: POSITION_MASTER[i].key, storeKey: line.store, group: s.group, subregion: s.subregion, department: line.department, hc }); });
  }
  const out = { master: POSITION_MASTER, records, budget }; posCache.set(role, out); return out;
}

// ---------------------------------------------------------------- isolated fixtures
const S = ALL_STORES;
let seq = 0;
const dq = (over: Partial<DqRecord> = {}, storeIx = 0): DqRecord => { const s = S[storeIx % S.length], n = String(++seq).padStart(3, '0'); return { vacancyId: `DQ${n}`, cycleId: `CY-DQ${n}`, isOpen: true, headcount: 1, plan: 'External Recruit', status: 'Recruiting', storeKey: s.code, storeCode: s.code, storeName: s.name, group: s.group, subregion: s.subregion, department: 'Fresh', positionKey: 'pos-1', position: 'Cashier', level: 'Staff', recruiter: 'Recruiter A', ...over }; };
export type DqFixtureName = 'single' | 'multi' | 'duplicate' | 'unknown' | 'closedValid' | 'closedWouldWarn' | 'noIssue' | 'noEligible' | 'attributes' | 'voidTest' | 'many' | 'identity' | 'conflict';
/** raw arrays; tests compute expected values from THESE (never from the code under test) */
export const DQ_FIXTURES: Record<DqFixtureName, () => DqRecord[]> = {
  /** one open record, one issue */
  single: () => [dq({ plan: '', status: '' }), dq({}, 1)],
  /** several issues on one record + several records with different codes */
  multi: () => [dq({ headcount: 0, plan: '', status: 'Hiring' }), dq({ plan: 'Internal Promote', status: '' }, 1), dq({ plan: 'External Recruit', status: '' }, 2), dq({ plan: 'Hold', status: 'Hiring' }, 3), dq({}, 4)],
  /** the same code reported twice for one record (distinct counting) */
  duplicate: () => [dq({ plan: '', status: '', extraIssues: ['NO_PLAN', 'NO_PLAN'] }), dq({}, 1)],
  /** a code this UI does not know */
  unknown: () => [dq({ extraIssues: ['FUTURE_RULE_X'] }), dq({ plan: '', status: '' }, 1), dq({}, 2)],
  /** valid closed records widen the denominator only */
  closedValid: () => [dq({ plan: '', status: '' }), dq({}, 1), dq({ isOpen: false, status: 'Closed' }, 2), dq({ isOpen: false, status: 'Closed' }, 3), dq({ isOpen: false, plan: 'Internal Transfer', status: 'Transfer Done' }, 4)],
  /** D17: closed records whose field values WOULD trigger issues on an open record produce none, are not counted, not listed */
  closedWouldWarn: () => [dq({ plan: '', status: '' }), dq({ isOpen: false, headcount: 0, plan: '', status: 'Hiring' }, 1), dq({ isOpen: false, plan: 'External Recruit', status: '' }, 2), dq({ isOpen: false, plan: 'Internal Promote', status: '' }, 3), dq({ isOpen: false, plan: 'Hold', status: 'Interview' }, 4), dq({}, 5)],
  /** eligible records, none with an issue (non-zero denominator, zero DQ rows) */
  noIssue: () => [dq({}), dq({ plan: 'Internal Promote', status: 'In Progress' }, 1), dq({ isOpen: false, status: 'Closed' }, 2)],
  /** no eligible record at all (zero denominator) */
  noEligible: () => [],
  /** Hold / No Recruiter / Not Started / Pending Effective Date are not issues; the same attributes WITH a genuine issue are */
  attributes: () => [
    dq({ plan: 'Hold', status: 'Hold' }), dq({ recruiter: null }, 1), dq({ plan: 'Internal Promote', status: 'Promote Done' }, 2), dq({ plan: 'Internal Transfer', status: 'Transfer Done' }, 3),
    dq({ plan: 'Hold', status: 'Hold', headcount: 0 }, 4), dq({ recruiter: null, plan: 'External Recruit', status: '' }, 5), dq({ plan: 'Internal Promote', status: 'Promote Done', headcount: 0 }, 6),
  ],
  /** void / test records are not eligible: not in the denominator, not in the numerator */
  voidTest: () => [dq({ plan: '', status: '' }), dq({ plan: '', status: '', excluded: 'void' }, 1), dq({ plan: '', status: '', excluded: 'test' }, 2), dq({}, 3), dq({ isOpen: false, excluded: 'test', status: 'Closed' }, 4)],
  /** P4-R01/R02: vacancy identity vs cycle identity + the mock current-record contract (6 eligible vacancies from 13 representations; DQ rows = VA, VD) */
  identity: () => {
    const r = (v: string, cy: string, over: Partial<DqRecord>, ix: number) => dq({ vacancyId: v, cycleId: cy, ...over }, ix), closed = { isOpen: false, status: 'Closed' };
    return [
      r('VA', 'CY-A1', closed, 0), r('VA', 'CY-A2', closed, 0), r('VA', 'CY-A3', { current: true, plan: '', status: '' }, 0), // one vacancy, 3 cycles: historical closed x2 + current open WITH an issue
      r('VB', 'CY-B1', { plan: '', status: '' }, 1), r('VB', 'CY-B2', { ...closed, current: true }, 1), // current CLOSED, a historical OPEN representation that would warn: current wins, no issue
      r('VC', 'CY-C1', {}, 2), // independent valid open vacancy
      r('VD', 'CY-D1', { plan: 'External Recruit', status: '' }, 3), r('VD', 'CY-D1', { plan: 'External Recruit', status: '' }, 3), // identical duplicate representations: ONE vacancy (EXT_STATUS)
      r('VE', 'CY-E1', { current: true }, 4), r('VE', 'CY-E0', { ...closed, excluded: 'test' }, 4), // ineligible HISTORICAL record: no effect on the current one
      r('VF', 'CY-F1', { current: true, plan: '', status: '', excluded: 'void' }, 5), r('VF', 'CY-F0', { plan: '', status: '' }, 5), // current is void: an eligible historical open record must NOT reintroduce it
      r('VG', 'CY-G1', { ...closed, current: true }, 6), r('VG', 'CY-G0', { excluded: 'test', plan: '', status: '' }, 6),
    ];
  },
  /** P4-R02: conflicting duplicates are reported, never resolved by array order. X: two different CURRENT representations. Y: several representations, no current marker. Z: fine */
  conflict: () => {
    const r = (v: string, cy: string, over: Partial<DqRecord>, ix: number) => dq({ vacancyId: v, cycleId: cy, ...over }, ix);
    return [r('VX', 'CY-X1', { current: true, plan: '', status: '' }, 0), r('VX', 'CY-X2', { current: true, isOpen: false, status: 'Closed' }, 0), r('VY', 'CY-Y1', {}, 1), r('VY', 'CY-Y2', { isOpen: false, status: 'Closed' }, 1), r('VZ', 'CY-Z1', {}, 2)];
  },
  /** 12 DQ records (truncation / filter-before-truncation tests) */
  many: () => Array.from({ length: 12 }, (_, i) => dq(i % 2 ? { plan: '', status: '' } : { plan: 'External Recruit', status: '' }, i)),
};
export const buildDqFixture = (n: DqFixtureName): DqRecord[] => { seq = 0; return DQ_FIXTURES[n](); };

const pr = (over: Partial<PosRecord> = {}, storeIx = 0): PosRecord => { const s = S[storeIx % S.length]; return { id: `PX${String(++seq).padStart(3, '0')}`, positionKey: 'pos-1', storeKey: s.code, storeCode: s.code, storeName: s.name, group: s.group, subregion: s.subregion, department: 'Fresh', plan: 'External Recruit', recruiter: 'Recruiter A', headcount: 1, budgetedHc: 1, ...over }; };
const bc = (positionKey: string, storeIx: number, hc: number, department = 'Fresh'): PosBudgetCell => { const s = S[storeIx % S.length]; return { positionKey, storeKey: s.code, group: s.group, subregion: s.subregion, department, hc }; };
const M2: PositionMaster[] = [{ key: 'pos-1', name: 'Cashier', level: 'Staff' }, { key: 'pos-2', name: 'Cashier', level: 'Supervisor' }, { key: 'pos-3', name: 'Butcher', level: 'Staff' }, { key: 'pos-4', name: 'Baker', level: 'Staff' }];
export type PosFixtureName = 'grains' | 'sharedBudget' | 'zeroBudget' | 'noVacancy' | 'sameName' | 'extraRegion' | 'inconsistent' | 'tie';
/** raw sources; expected values are computed by the tests from these arrays */
export const POS_FIXTURES: Record<PosFixtureName, () => PosSource> = {
  /** records != Vacancy HC != Budgeted Vacancy HC != Budget HC (pos-1 in one store: 2 records, 5 HC, 3 budgeted; budget 10) */
  grains: () => ({ master: M2, records: [pr({ headcount: 3, budgetedHc: 2 }), pr({ headcount: 2, budgetedHc: 1 }), pr({ positionKey: 'pos-3', headcount: 1, budgetedHc: 1 }, 1)], budget: [bc('pos-1', 0, 10), bc('pos-3', 1, 4)] }),
  /** 3 records of one position sharing ONE budget allocation: the budget counts once */
  sharedBudget: () => ({ master: M2, records: [pr({ headcount: 1, budgetedHc: 1 }), pr({ headcount: 1, budgetedHc: 1 }), pr({ headcount: 2, budgetedHc: 2 })], budget: [bc('pos-1', 0, 8)] }),
  /** pos-1 has vacancies but NO budget (rate unavailable); pos-4 has a zero-budget cell only */
  zeroBudget: () => ({ master: M2, records: [pr({ headcount: 2, budgetedHc: 0 }), pr({ positionKey: 'pos-3', headcount: 1, budgetedHc: 1 }, 1)], budget: [bc('pos-3', 1, 5), bc('pos-4', 1, 0)] }),
  /** Budget > 0 and zero vacancy HC: rate 0% (valid) */
  noVacancy: () => ({ master: M2, records: [pr({ positionKey: 'pos-3', headcount: 1, budgetedHc: 1 }, 1)], budget: [bc('pos-1', 0, 6), bc('pos-3', 1, 4)] }),
  /** two positions with the SAME display name and different keys: never merged */
  sameName: () => ({ master: M2, records: [pr({ positionKey: 'pos-1', headcount: 1, budgetedHc: 1 }), pr({ positionKey: 'pos-2', headcount: 2, budgetedHc: 1 }, 1)], budget: [bc('pos-1', 0, 5), bc('pos-2', 1, 7)] }),
  /** a (group, subregion) pair that the default data does not have + a colliding subregion name in two groups (no hardcoded region count) */
  extraRegion: () => ({ master: M2, records: [pr({ group: 'Atlantis', subregion: 'Deep Sea', storeKey: '901', storeCode: '901', storeName: 'Mock Store 901' }), pr({}, 0), pr({ group: 'Central', subregion: 'North Central', storeKey: '040', storeCode: '040' }, 0), pr({ group: 'BKK and Greater', subregion: 'North Central', storeKey: '041', storeCode: '041' }, 0)], budget: [{ positionKey: 'pos-1', storeKey: '901', group: 'Atlantis', subregion: 'Deep Sea', department: 'Fresh', hc: 3 }, bc('pos-1', 0, 5), { positionKey: 'pos-1', storeKey: '040', group: 'Central', subregion: 'North Central', department: 'Fresh', hc: 2 }] }),
  /** source inconsistent: Budgeted Vacancy HC > Vacancy HC -> Insufficient Data */
  inconsistent: () => ({ master: M2, records: [pr({ headcount: 1, budgetedHc: 3 })], budget: [bc('pos-1', 0, 6)] }),
  /** tie-break data: two regions with the same record count */
  tie: () => ({ master: M2, records: [pr({ group: 'North', subregion: 'Upper North' }, 0), pr({ group: 'East', subregion: 'Lower East' }, 1), pr({ group: 'East', subregion: 'Upper East' }, 2)], budget: [bc('pos-1', 0, 4)] }),
};
export const buildPosFixture = (n: PosFixtureName): PosSource => { seq = 0; return POS_FIXTURES[n](); };
