// Dashboard V2-P4 logic tests (Data Quality + Position, mock data). Run: node --import tsx --test test/dashboard-v2-p4-logic.test.ts (also under TZ=UTC / America/Los_Angeles / Asia/Bangkok).
// Expected values are computed from RAW fixture arrays here, never by calling the code under test.
// D17: the existing V1 Data Quality rule is the contract. Closed records are in the denominator only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dqIssues as v1DqIssues } from '../../api/src/rules';
import { computeStock } from '../src/dashboard-v2/compute';
import { datasetFor } from '../src/dashboard-v2/fixtures';
import { DQ_CODES, dqIssueCodes } from '../src/dashboard-v2/dqRules';
import { L } from '../src/dashboard-v2/labels';
import { LP4, dqCodeLabel } from '../src/dashboard-v2/labelsP4';
import { createP4Adapter } from '../src/dashboard-v2/p4Adapter';
import { collidingSubregionNames, computeDqKpi, computeDqList, computePosition, dqConflicts, dqReconcile, eligibleDq, issuesOfRecord, regionsReconcile, resolveVacancies, rollupGroups, summarize } from '../src/dashboard-v2/p4Compute';
import { recordsFor } from '../src/dashboard-v2/pipelineFixtures';
import { buildDqFixture, buildPosFixture, dqRecordsFor, POSITION_MASTER, positionSourceFor, storedStatusOf, type DqFixtureName, type PosFixtureName } from '../src/dashboard-v2/p4Fixtures';
import { EMPTY_FILTERS, type Filters } from '../src/dashboard-v2/types';
import type { DqKpi, DqList } from '../src/dashboard-v2/p4Types';

const E = EMPTY_FILTERS;
const F = (o: Partial<Filters>): Filters => ({ ...E, ...o });
const approx = (a: number | null, b: number) => assert.ok(a !== null && Math.abs(a - b) < 1e-12, `${a} vs ${b}`);

// ------------------------------------------------------------------ DQ source contract (D17)
test('D17 / P4-C01: the port classifies exactly like the V1 rule (rules.ts dqIssues) over the whole input grid', () => {
  const plans = [null, '', 'External Recruit', 'Internal Promote', 'Internal Transfer', 'Hold', 'Parallel Search'], statuses = [null, '', 'Recruiting', 'Review CV', 'Interview', 'Hiring', 'Onboarding', 'Closed', 'In Progress', 'Promote Done', 'Transfer Done', 'Hold', 'Bogus'], hcs = [0, 1, 3, -1];
  let n = 0;
  for (const plan of plans) for (const status of statuses) for (const hc of hcs) for (const open of [true, false]) {
    const v1 = v1DqIssues({ headcount: hc, fulfillment_plan: plan, internal_status: null, recruitment_status: status, is_open: open }).map(i => i.code);
    const mine = dqIssueCodes({ isOpen: open, headcount: hc, plan: plan ?? '', status: status ?? '' });
    assert.deepEqual(mine, v1, `${plan}/${status}/${hc}/${open}`); n++;
  }
  assert.equal(n, 7 * 13 * 4 * 2);
  assert.deepEqual([...DQ_CODES], ['HEADCOUNT', 'NO_PLAN', 'INT_STATUS', 'EXT_STATUS', 'STATUS_MISMATCH']);
});
test('D17: the five V1 codes keep their Gate 1 names; an unknown code reads "Other data issue"', () => {
  for (const c of DQ_CODES) { assert.ok(dqCodeLabel(c).en.length > 0 && dqCodeLabel(c).th.length > 0); assert.notDeepEqual(dqCodeLabel(c), dqCodeLabel('FUTURE_X')); }
  assert.deepEqual(dqCodeLabel('FUTURE_X'), dqCodeLabel('ANOTHER'));
  assert.equal(dqCodeLabel('FUTURE_X').en, 'Other data issue');
});

// ------------------------------------------------------------------ default mock baseline
// Independent recomputation from RAW sources (P1 ds.open / ds.cycles + the raw P2 stage), V1 dqIssues from apps/api. Nothing from p4Compute / p4Fixtures is used for the expectation.
const EXT_RAW: Record<string, string | null> = { 'ext.unspecified': null, 'ext.recruiting': 'Recruiting', 'ext.reviewCv': 'Review CV', 'ext.interview': 'Interview', 'ext.hiring': 'Hiring', 'ext.onboarding': 'Onboarding' };
function rawDq(role: 'ADMIN' | 'AREA_HR', f: Filters) {
  const ds = datasetFor(role), p2 = new Map(recordsFor(role).map(r => [r.id, r])), stores = new Map(ds.stores.map(s => [s.code, s]));
  const inScope = (store: string, dept: string) => { const s = stores.get(store)!; return (!f.region || s.group === f.region) && (!f.store || store === f.store) && (!f.department || dept === f.department); };
  const codes: Record<string, number> = { HEADCOUNT: 0, NO_PLAN: 0, INT_STATUS: 0, EXT_STATUS: 0, STATUS_MISMATCH: 0 }; let total = 0, dqRows = 0, multi = 0, extUnspecified = 0; const ids: string[] = [];
  for (const v of ds.open) {
    if (!inScope(v.store, v.department)) continue; total++;
    const stage = p2.get(v.id)!.stage as string | null, plan = v.plan === 'No Plan' ? null : v.plan, internal = plan === 'Internal Promote' || plan === 'Internal Transfer';
    const status = plan === 'External Recruit' ? EXT_RAW[stage as string] : plan === 'Hold' ? 'Hold' : internal ? (stage === 'int.done' || stage === 'int.donePending' ? (plan === 'Internal Promote' ? 'Promote Done' : 'Transfer Done') : 'In Progress') : null;
    if (plan === 'External Recruit' && stage === 'ext.unspecified') extUnspecified++;
    const is = [...new Set(v1DqIssues({ headcount: 1, fulfillment_plan: plan, internal_status: null, recruitment_status: status, is_open: true }).map(i => i.code))];
    if (is.length) { dqRows++; ids.push(v.id); if (is.length > 1) multi++; for (const c of is) codes[c]++; }
  }
  for (const c of ds.cycles) if (inScope(c.store, c.department)) total++;
  return { total, dqRows, codes, multi, extUnspecified, ids: ids.sort(), open: ds.open.filter(v => inScope(v.store, v.department)).length };
}
test('P4-R04 default mock: DQ KPI == independent recomputation from RAW records (ADMIN + AREA_HR, shared + org filters); EXT_STATUS == P2 "Not specified" External count', () => {
  for (const role of ['ADMIN', 'AREA_HR'] as const) for (const f of [E, F({ region: 'North' }), F({ region: 'BKK and Greater' }), F({ department: 'Grocery' }), F({ region: 'North', department: 'Fresh' }), F({ store: '001' })]) {
    const x = rawDq(role, f), recs = dqRecordsFor(role), k = computeDqKpi(recs, f), l = computeDqList(recs, f);
    if (role === 'AREA_HR' && f.region && f.region !== 'North') continue; // out of the AREA_HR authorized scope (adapter rejects it, see the adapter test)
    const tag = `${role} ${JSON.stringify(f)}`;
    assert.equal(k.total, x.total, tag); assert.equal(k.open, x.open, tag); assert.equal(k.dqRows, x.dqRows, tag); assert.deepEqual(k.codes, x.codes, tag);
    assert.equal(l.total, x.dqRows, tag); assert.deepEqual(l.rows.map(r => r.id).sort(), x.ids, tag);
    assert.equal(k.codes.EXT_STATUS, x.extUnspecified, `${tag}: only ext.unspecified is missing in the default data -> EXT_STATUS == P2 Not specified`);
    if (x.total > 0) approx(k.dqRate, x.dqRows / x.total); else assert.equal(k.dqRate, null, `${tag}: zero denominator -> rate unavailable`);
  }
});
test('P4-R04 default mock baseline (CHANGED by P4-R03: "Not specified" is a genuinely missing External status): ADMIN 1,175 / 29 rows / NO_PLAN 5 + EXT_STATUS 24; AREA_HR 83 / 1 row; closed records add no issue', () => {
  const k = computeDqKpi(dqRecordsFor('ADMIN'), E), x = rawDq('ADMIN', E), a = computeDqKpi(dqRecordsFor('AREA_HR'), E), ax = rawDq('AREA_HR', E);
  assert.equal(k.closed, datasetFor('ADMIN').cycles.length); assert.equal(k.open, datasetFor('ADMIN').open.length); assert.equal(k.total, x.total);
  assert.equal(k.dqRows, x.dqRows); assert.ok(x.dqRows > x.codes.NO_PLAN, 'DQ rows is not "NO_PLAN only"'); assert.equal(x.multi, 0, 'no record in the default data carries two codes');
  assert.equal(a.total, ax.total); assert.equal(a.dqRows, ax.dqRows);
  assert.ok(dqRecordsFor('ADMIN').filter(r => !r.isOpen).every(r => issuesOfRecord(r).length === 0));
});
test('D17: every default closed record counts in the denominator, none is in the numerator or the list', () => {
  const recs = dqRecordsFor('ADMIN'), closed = recs.filter(r => !r.isOpen);
  assert.ok(closed.length > 0); assert.ok(closed.every(r => issuesOfRecord(r).length === 0));
  assert.ok(computeDqList(recs, E).rows.every(r => !closed.some(c => c.vacancyId === r.id)));
});
test('P4-C03: KPI dq_rows === full scoped list total under identical scope + filters (several combinations, both roles)', () => {
  for (const role of ['ADMIN', 'AREA_HR'] as const) for (const f of [E, F({ region: 'North' }), F({ department: 'Grocery' }), F({ region: 'BKK and Greater', department: 'Fresh' }), F({ store: '001' })]) {
    const recs = dqRecordsFor(role), k = computeDqKpi(recs, f), l = computeDqList(recs, f);
    assert.equal(l.total, k.dqRows, `${role} ${JSON.stringify(f)}`); assert.equal(l.rows.length, Math.min(l.total, 200));
  }
});
test('P4-C03: scope and department filters narrow numerator AND denominator with the same records', () => {
  const recs = dqRecordsFor('ADMIN'), k = computeDqKpi(recs, F({ department: 'Grocery' })), x = rawDq('ADMIN', F({ department: 'Grocery' }));
  assert.equal(k.total, recs.filter(r => r.department === 'Grocery').length); assert.equal(k.total, x.total); assert.equal(k.dqRows, x.dqRows);
});

// ------------------------------------------------------------------ isolated DQ fixtures (expected values from the RAW arrays)
const kpiOf = (n: DqFixtureName, f = E) => computeDqKpi(buildDqFixture(n), f);
test('P4-C02 single issue', () => { const k = kpiOf('single'); assert.equal(k.total, 2); assert.equal(k.dqRows, 1); assert.deepEqual(k.codes, { HEADCOUNT: 0, NO_PLAN: 1, INT_STATUS: 0, EXT_STATUS: 0, STATUS_MISMATCH: 0 }); approx(k.dqRate, 0.5); });
test('P4-C02 multiple issues: a record counts once in DQ rows, once per code (the per-code sum may exceed DQ rows)', () => {
  const k = kpiOf('multi'), l = computeDqList(buildDqFixture('multi'), E);
  // r1: HEADCOUNT + NO_PLAN + STATUS_MISMATCH ; r2: INT_STATUS ; r3: EXT_STATUS ; r4: STATUS_MISMATCH (Hold/Hiring) ; r5: valid
  assert.equal(k.total, 5); assert.equal(k.dqRows, 4); assert.deepEqual(k.codes, { HEADCOUNT: 1, NO_PLAN: 1, INT_STATUS: 1, EXT_STATUS: 1, STATUS_MISMATCH: 2 });
  assert.ok(Object.values(k.codes).reduce((a, b) => a + b, 0) > k.dqRows);
  assert.equal(l.rows.length, 4); assert.equal(new Set(l.rows.map(r => r.id)).size, 4, 'one entry per record, never per issue');
  assert.deepEqual(l.rows.find(r => r.issues.length === 3)?.issues, ['HEADCOUNT', 'NO_PLAN', 'STATUS_MISMATCH']);
});
test('P4-C02 duplicate same-code: counted once', () => { const k = kpiOf('duplicate'), l = computeDqList(buildDqFixture('duplicate'), E); assert.equal(k.dqRows, 1); assert.equal(k.codes.NO_PLAN, 1); assert.deepEqual(l.rows[0].issues, ['NO_PLAN']); });
test('P4-C02 unknown code: counted in DQ rows, reported as "other" (never silently dropped), label = Other data issue', () => {
  const k = kpiOf('unknown'), l = computeDqList(buildDqFixture('unknown'), E);
  assert.equal(k.dqRows, 2); assert.equal(k.other, 1); assert.equal(k.codes.NO_PLAN, 1); assert.ok(l.rows.some(r => r.issues.includes('FUTURE_RULE_X')));
});
test('D17 replacement AC: an eligible closed record contributes to the denominator', () => { const k = kpiOf('closedValid'); assert.equal(k.total, 5); assert.equal(k.closed, 3); assert.equal(k.open, 2); assert.equal(k.dqRows, 1); approx(k.dqRate, 1 / 5); });
test('D17 replacement AC: a closed record never produces an issue, even when its values would trigger one on an open record', () => {
  const recs = buildDqFixture('closedWouldWarn'), closed = recs.filter(r => !r.isOpen);
  assert.equal(closed.length, 4);
  for (const c of closed) { assert.deepEqual(issuesOfRecord(c), [], c.id); assert.ok(dqIssueCodes({ ...c, isOpen: true }).length > 0, `${c.id} WOULD warn if it were open`); }
});
test('D17 replacement AC: closed records are not in the attention list, not in the code counts, but are in the denominator; the rate follows the V1 formula', () => {
  const recs = buildDqFixture('closedWouldWarn'), k = computeDqKpi(recs, E), l = computeDqList(recs, E);
  assert.equal(k.total, 6); assert.equal(k.dqRows, 1); assert.equal(k.codes.NO_PLAN, 1); assert.equal(k.codes.HEADCOUNT + k.codes.INT_STATUS + k.codes.EXT_STATUS + k.codes.STATUS_MISMATCH, 0);
  assert.deepEqual(l.rows.map(r => r.id), [recs[0].vacancyId]); approx(k.dqRate, 1 / 6);
  // not "open only": the denominator would be 2 if closed records were left out
  assert.notEqual(k.dqRate, 1 / 2);
});
test('D17 replacement AC: void and test records stay excluded (denominator and numerator)', () => {
  const recs = buildDqFixture('voidTest'), k = computeDqKpi(recs, E), l = computeDqList(recs, E);
  assert.equal(recs.length, 5); assert.equal(k.total, 2); assert.equal(k.dqRows, 1); assert.equal(l.total, 1); assert.deepEqual(l.rows.map(r => r.id), [recs[0].vacancyId]);
});
test('P4-C02 non-zero denominator + zero DQ rows = 0% (valid, not unavailable)', () => { const k = kpiOf('noIssue'); assert.equal(k.total, 3); assert.equal(k.dqRows, 0); assert.equal(k.dqRate, 0); });
test('P4-C02 zero denominator: rate unavailable (null), never 0% / NaN', () => { const k = kpiOf('noEligible'); assert.equal(k.total, 0); assert.equal(k.dqRows, 0); assert.equal(k.dqRate, null); });
test('P4-C01 attributes: Hold / No Recruiter / Not Started / Pending Effective Date are NOT issues alone; with a genuine issue they are', () => {
  const recs = buildDqFixture('attributes'), flags = recs.map(r => issuesOfRecord(r));
  assert.deepEqual(flags.slice(0, 4), [[], [], [], []], 'valid Hold, No Recruiter, Promote Done (pending effective date), Transfer Done');
  assert.deepEqual(flags[4], ['HEADCOUNT']); assert.deepEqual(flags[5], ['EXT_STATUS']); assert.deepEqual(flags[6], ['HEADCOUNT']);
  const k = computeDqKpi(recs, E); assert.equal(k.total, 7); assert.equal(k.dqRows, 3);
});
test('P4-C03 truncation: filter BEFORE the cap; full total kept, loaded count and truncated flag reported', () => {
  const recs = buildDqFixture('many'), l = computeDqList(recs, E, 5);
  assert.equal(l.total, 12); assert.equal(l.loaded, 5); assert.equal(l.rows.length, 5); assert.equal(l.truncated, true); assert.equal(l.limit, 5);
  const one = computeDqList(recs, F({ store: recs[3].storeKey }), 5); assert.equal(one.total, 1); assert.equal(one.truncated, false);
});
test('P4-C03 list order is deterministic: store code (natural), then id; one entry per record', () => {
  const l = computeDqList(buildDqFixture('many'), E), codes = l.rows.map(r => Number(r.storeCode)); assert.deepEqual(codes, [...codes].sort((a, b) => a - b));
  assert.deepEqual(computeDqList(buildDqFixture('many'), E), l);
});

// ------------------------------------------------------------------ reconciliation state machine
const sl = <T,>(state: 'loading' | 'empty' | 'error' | 'insufficient' | 'ok', data: T | null = null) => ({ state, data });
const kpi = (o: Partial<DqKpi> = {}): DqKpi => ({ total: 10, open: 8, closed: 2, dqRows: 3, dqRate: 0.3, codes: { HEADCOUNT: 0, NO_PLAN: 3, INT_STATUS: 0, EXT_STATUS: 0, STATUS_MISMATCH: 0 }, other: 0, ...o });
const lst = (o: Partial<DqList> = {}): DqList => ({ rows: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] as DqList['rows'], total: 3, loaded: 3, truncated: false, limit: 200, ...o });
test('P4-C03 reconciliation: never "reconciled" while loading / failed / unusable; current failure -> error', () => {
  assert.equal(dqReconcile(sl('loading'), sl('ok', lst())), 'loading'); assert.equal(dqReconcile(sl('ok', kpi()), sl('loading')), 'loading');
  assert.equal(dqReconcile(sl('error'), sl('ok', lst())), 'error'); assert.equal(dqReconcile(sl('ok', kpi()), sl('error')), 'error');
  assert.equal(dqReconcile(sl('empty'), sl('ok', lst({ rows: [], total: 0, loaded: 0 }))), 'none');
  assert.equal(dqReconcile(sl('insufficient'), sl('ok', lst())), 'insufficient');
  assert.equal(dqReconcile(sl('ok', kpi({ dqRows: Number.NaN })), sl('ok', lst())), 'insufficient');
  assert.equal(dqReconcile(sl('ok', kpi({ total: undefined as unknown as number })), sl('ok', lst())), 'insufficient');
});
test('P4-C03 reconciliation: reconciled / mismatch / incomplete / truncated, with the required precedence', () => {
  assert.equal(dqReconcile(sl('ok', kpi()), sl('ok', lst())), 'reconciled');
  assert.equal(dqReconcile(sl('ok', kpi({ dqRows: 4 })), sl('ok', lst())), 'mismatch');
  assert.equal(dqReconcile(sl('ok', kpi()), sl('ok', lst({ rows: lst().rows.slice(0, 2), loaded: 2 }))), 'incomplete');
  assert.equal(dqReconcile(sl('ok', kpi()), sl('ok', lst({ rows: lst().rows.slice(0, 2), loaded: 2, truncated: true }))), 'truncated');
  // precedence: insufficient > mismatch > incomplete > truncated
  assert.equal(dqReconcile(sl('ok', kpi({ dqRows: Number.NaN })), sl('ok', lst({ total: 9, truncated: true }))), 'insufficient');
  assert.equal(dqReconcile(sl('ok', kpi({ dqRows: 4 })), sl('ok', lst({ truncated: true, rows: lst().rows.slice(0, 1), loaded: 1 }))), 'mismatch');
  assert.equal(dqReconcile(sl('ok', kpi()), sl('ok', lst({ total: 3, truncated: false, rows: [] , loaded: 0 }))), 'incomplete');
  // a zero-zero pair is reconciled only when both really are 0 (positive state is the page's decision, never a loading artefact)
  assert.equal(dqReconcile(sl('ok', kpi({ dqRows: 0, dqRate: 0 })), sl('ok', lst({ rows: [], total: 0, loaded: 0 }))), 'reconciled');
});

// ------------------------------------------------------------------ mock adapter
test('P4 adapter: KPI + list are separate requests; skewKpi / corruptKpi make them disagree; out-of-scope is rejected; no network', async () => {
  const a = createP4Adapter({ latencyMs: 0 });
  const k = await a.getDqKpi({ role: 'ADMIN', filters: E }), l = await a.getDqList({ role: 'ADMIN', filters: E });
  assert.equal(k.status, 'ok'); assert.equal(l.status, 'ok'); assert.equal(a.calls.kpi, 1); assert.equal(a.calls.list, 1);
  a.skewKpi(2); const k2 = await a.getDqKpi({ role: 'ADMIN', filters: E }); assert.equal(k2.status === 'ok' && k2.data.dqRows, (k.status === 'ok' ? k.data.dqRows : -1) + 2); a.skewKpi(0);
  a.corruptKpi(true); const k3 = await a.getDqKpi({ role: 'ADMIN', filters: E }); assert.ok(k3.status === 'ok' && Number.isNaN(k3.data.dqRows)); a.corruptKpi(false);
  assert.deepEqual(await a.getDqKpi({ role: 'AREA_HR', filters: F({ region: 'South' }) }), { status: 'outOfScope' });
  assert.deepEqual(await a.getDqList({ role: 'AREA_HR', filters: F({ region: 'South' }) }), { status: 'outOfScope' });
  assert.deepEqual(await a.getPosition({ role: 'AREA_HR', filters: F({ region: 'South' }), positionKey: '' }), { status: 'outOfScope' });
  a.useDq('noEligible'); assert.deepEqual(await a.getDqKpi({ role: 'ADMIN', filters: E }), { status: 'empty' });
  a.failNext(1); await assert.rejects(a.getDqKpi({ role: 'ADMIN', filters: E }));
  a.useDq(null); a.setLimit(2); const l2 = await a.getDqList({ role: 'ADMIN', filters: E }); assert.ok(l2.status === 'ok' && l2.data.truncated && l2.data.total === computeDqKpi(dqRecordsFor('ADMIN'), E).dqRows && l2.data.loaded === 2);
  const src = readFileSync(new URL('../src/dashboard-v2/p4Adapter.ts', import.meta.url), 'utf8'); assert.ok(!/fetch\(|XMLHttpRequest|EventSource|apps\/api/.test(src.replace(/\/\/.*$/gm, '')));
});

// ------------------------------------------------------------------ Position
const posOf = (n: PosFixtureName, key = '', f = E) => computePosition(buildPosFixture(n), f, key);
test('P4-C05 four grains are four different numbers (records != Vacancy HC != Budgeted Vacancy HC != Budget HC)', () => {
  const d = posOf('grains', 'pos-1'); // raw: records 2; HC 3+2 = 5; budgeted 2+1 = 3; budget 10
  assert.deepEqual([d.summary.records, d.summary.vacancyHc, d.summary.budgetedVacancyHc, d.summary.budgetHc], [2, 5, 3, 10]);
  approx(d.summary.rate, 3 / 10); assert.notEqual(d.summary.rate, 2 / 10, 'never records / Budget'); assert.notEqual(d.summary.rate, 5 / 10, 'never Vacancy HC / Budget');
});
test('P4-C05 Vacancy Rate uses the SAME position + scope budget: position budget != organization budget', () => {
  const all = posOf('grains', ''), one = posOf('grains', 'pos-1');
  assert.equal(all.summary.budgetHc, 14); assert.equal(one.summary.budgetHc, 10); approx(all.summary.rate, (3 + 1) / 14); approx(one.summary.rate, 3 / 10);
  assert.notEqual(one.summary.rate, 3 / 14, 'a position vacancy is never divided by the org-wide budget');
});
test('P4-C05 multiple records sharing one budget allocation: the budget is counted once', () => {
  const d = posOf('sharedBudget', 'pos-1'); assert.deepEqual([d.summary.records, d.summary.vacancyHc, d.summary.budgetedVacancyHc, d.summary.budgetHc], [3, 4, 4, 8]); approx(d.summary.rate, 4 / 8);
});
test('P4-C05 Budget zero / missing -> rate unavailable (not 0%, not NaN, not Infinity)', () => {
  const d = posOf('zeroBudget', 'pos-1'); assert.equal(d.summary.rate, null); assert.equal(d.summary.rateState, 'noBudget'); assert.equal(d.summary.vacancyHc, 2);
  const z = posOf('zeroBudget', 'pos-4'); assert.equal(z.selectionCleared, true, 'a position with a zero-budget cell and no records is not offered'); assert.ok(!z.options.some(o => o.key === 'pos-4'));
  assert.equal(posOf('zeroBudget', 'pos-3').summary.rate, 1 / 5);
});
test('P4-C05/C07 Budget > 0 with zero vacancy HC: 0% (valid) and the position stays selectable', () => {
  const d = posOf('noVacancy', 'pos-1'); assert.equal(d.summary.records, 0); assert.equal(d.summary.rate, 0); assert.equal(d.summary.rateState, 'ok'); assert.equal(d.rows.length, 0); assert.equal(d.regions.length, 1);
  assert.ok(d.options.some(o => o.key === 'pos-1' && o.records === 0 && o.budgetHc === 6));
});
test('P4-C05 inconsistent source (Budgeted Vacancy HC > Vacancy HC) -> Insufficient Data, no rate', () => { const d = posOf('inconsistent', 'pos-1'); assert.equal(d.summary.rateState, 'insufficient'); assert.equal(d.summary.rate, null); });
test('P4-C05 summarize(): negative / non-finite inputs are insufficient', () => {
  const r = buildPosFixture('grains').records[0]; assert.equal(summarize([{ ...r, headcount: Number.NaN }], []).rateState, 'insufficient'); assert.equal(summarize([{ ...r, budgetedHc: -1 }], []).rateState, 'insufficient'); assert.equal(summarize([], []).rateState, 'noBudget');
});
test('P4-C07 selector: stable keys, same display name never merged; positions with zero open vacancies listed; position with no budget and no records is not', () => {
  const d = posOf('sameName'); assert.deepEqual(d.options.map(o => [o.key, o.name, o.level, o.records, o.budgetHc]), [['pos-1', 'Cashier', 'Staff', 1, 5], ['pos-2', 'Cashier', 'Supervisor', 1, 7]]);
  assert.equal(d.options.filter(o => o.name === 'Cashier').length, 2); assert.equal(posOf('sameName', 'pos-2').summary.budgetHc, 7);
  const n = posOf('noVacancy'); assert.deepEqual(n.options.map(o => o.key), ['pos-1', 'pos-3']); assert.ok(!n.options.some(o => o.key === 'pos-4'));
});
test('P4-C07 invalid selection after a scope change is cleared (no out-of-scope leakage)', () => {
  const src = buildPosFixture('grains'), here = computePosition(src, E, 'pos-3'); assert.equal(here.selectionCleared, false);
  const there = computePosition(src, F({ store: src.records[0].storeKey }), 'pos-3'); assert.equal(there.selectionCleared, true); assert.equal(there.selectedKey, ''); assert.ok(!there.options.some(o => o.key === 'pos-3'));
  assert.ok(there.rows.every(r => r.storeKey === src.records[0].storeKey));
  const bogus = computePosition(src, E, 'pos-999'); assert.equal(bogus.selectionCleared, true);
});
test('P4-C08 regions: composite (group, subregion) identity, no hardcoded region count, colliding subregion names kept apart, default ranking by records then group/subregion', () => {
  const d = posOf('extraRegion', 'pos-1'), keys = d.regions.map(r => `${r.group}|${r.subregion}`);
  assert.equal(keys.length, 4); assert.ok(keys.includes('Atlantis|Deep Sea')); assert.equal(new Set(keys).size, 4);
  assert.deepEqual([...collidingSubregionNames(d.regions)], ['North Central']);
  const counts = d.regions.map(r => r.records); assert.deepEqual(counts, [...counts].sort((a, b) => b - a));
  assert.ok(regionsReconcile(d)); assert.equal(d.regions.find(r => r.group === 'Atlantis')?.budgetHc, 3);
  const g = rollupGroups(d.regions); assert.equal(g.reduce((a, r) => a + r.records, 0), d.summary.records); assert.equal(g.reduce((a, r) => a + r.budgetHc, 0), d.summary.budgetHc);
});
test('P4-C08 ties are ordered deterministically (group, then subregion)', () => {
  const d = posOf('tie', 'pos-1'), eq = d.regions.filter(r => r.records === 1).map(r => `${r.group}|${r.subregion}`); assert.deepEqual(eq, [...eq].sort());
  assert.deepEqual(posOf('tie', 'pos-1'), d);
});
test('P4-C08 regional rows reconcile with the selected position (records, Vacancy HC, Budgeted Vacancy HC, Budget HC) on the default data, every position, several scopes', () => {
  for (const role of ['ADMIN', 'AREA_HR'] as const) for (const f of [E, F({ department: 'Grocery' }), F({ region: role === 'ADMIN' ? 'North' : 'North' })]) {
    const src = positionSourceFor(role), all = computePosition(src, f, ''); assert.ok(regionsReconcile(all), `${role} all ${JSON.stringify(f)}`);
    for (const o of all.options) { const d = computePosition(src, f, o.key); assert.ok(regionsReconcile(d), `${role} ${o.key}`); assert.equal(d.summary.records, o.records); assert.equal(d.rows.length, o.records); }
  }
});
test('P4-C06 default mock: All positions == the validated P1 Stock numbers under identical scope + filters (records, budgeted vacancy HC, Budget HC, Vacancy Rate)', () => {
  for (const role of ['ADMIN', 'AREA_HR'] as const) for (const f of [E, F({ department: 'Grocery' }), F({ region: 'North' })]) {
    const p1 = computeStock(datasetFor(role), f), d = computePosition(positionSourceFor(role), f, '');
    assert.equal(d.summary.records, p1.open, 'records'); assert.equal(d.summary.budgetedVacancyHc, p1.vacancyHcBudgeted); assert.equal(d.summary.budgetHc, p1.budgetHc);
    if (p1.vacancyRate === null) assert.equal(d.summary.rate, null); else approx(d.summary.rate, p1.vacancyRate);
  }
  const a = computePosition(positionSourceFor('ADMIN'), E, ''); assert.equal(a.summary.budgetHc, 3008); assert.equal(a.summary.records, 269);
  const ar = computePosition(positionSourceFor('AREA_HR'), E, ''); assert.equal(ar.summary.budgetHc, 212, 'P1 mock baseline 212 (Demo reference 85 is NOT an acceptance value)');
});
test('P4-C06 the default position budget is a deterministic split of the P1 budget lines (not derived from record counts) and a position budget != the org budget', () => {
  const src = positionSourceFor('ADMIN'), ds = datasetFor('ADMIN');
  for (const line of ds.budget.slice(0, 40)) assert.equal(src.budget.filter(b => b.storeKey === line.store && b.department === line.department).reduce((a, b) => a + b.hc, 0), line.hc);
  assert.deepEqual(positionSourceFor('ADMIN').budget, src.budget);
  for (const m of POSITION_MASTER) assert.ok(computePosition(src, E, m.key).summary.budgetHc < 3008);
});
test('P4-C08 Position is Stock: the calculation has no date parameter, and the same inputs give the same answer however often it is asked', () => {
  assert.equal(computePosition.length, 3); assert.deepEqual(computePosition(positionSourceFor('ADMIN'), E, 'pos-2'), computePosition(positionSourceFor('ADMIN'), E, 'pos-2'));
  const src = readFileSync(new URL('../src/dashboard-v2/p4Compute.ts', import.meta.url), 'utf8').replace(/\/\/.*$/gm, ''); assert.ok(!/DateRange|presetRange|range/i.test(src));
});

// ------------------------------------------------------------------ wording / contract
test('P4-C02 the denominator statement names the grain, the scope and that closed records are included (EN + TH)', () => {
  const b = LP4.dq.denom(1175, 906); assert.match(b.en, /vacancy records/); assert.match(b.en, /selected scope and filters/); assert.match(b.en, /including 906 closed records/); assert.match(b.en, /1,175/);
  assert.match(b.th, /vacancy record/); assert.match(b.th, /ขอบเขตและตัวกรองที่เลือก/); assert.match(b.th, /รวมรายการที่ปิดแล้ว 906/);
});
test('P4 wording: no "แถว" / "Queue" in any P4 user text; Gate 1 labels are reused by reference; plan names come from planLabel only', () => {
  const walk = (o: unknown, out: string[] = []): string[] => { if (o && typeof o === 'object') { if ('th' in o && 'en' in o && typeof (o as { th: unknown }).th === 'string') out.push((o as { th: string }).th, (o as { en: string }).en); else for (const v of Object.values(o)) if (typeof v !== 'function') walk(v, out); else { try { walk((v as (...a: number[]) => unknown)(1, 2, 3), out); } catch { try { walk((v as (...a: string[]) => unknown)('x', 'y'), out); } catch { /* skip */ } } } } return out; };
  const texts = walk(LP4); assert.ok(texts.length > 80);
  for (const s of texts) { assert.ok(!/แถว/.test(s), s); assert.ok(!/queue/i.test(s), s); }
  assert.ok(LP4.dq.title === L.pages.quality && LP4.pos.title === L.pages.position && LP4.pos.rate === L.cards.rate && LP4.pos.gBudget === L.cards.budget);
  const src = readFileSync(new URL('../src/dashboard-v2/labelsP4.ts', import.meta.url), 'utf8'); assert.ok(!/'External Recruit'|'Internal Promote'|'Internal Transfer'/.test(src.replace(/\/\/.*$/gm, '')));
});

// ------------------------------------------------------------------ P4-R01 / P4-R02 vacancy identity + current-record contract (expected values from the RAW `identity` array)
const ID = () => buildDqFixture('identity');
test('P4-R01 (b) several cycle ids of ONE vacancy create ONE denominator record (13 representations, 7 vacancies, 6 eligible)', () => {
  const recs = ID(), cycles = new Set(recs.map(r => r.cycleId)), vacancies = new Set(recs.map(r => r.vacancyId));
  assert.ok(cycles.size > vacancies.size, 'fixture really has more cycle ids than vacancies'); assert.equal(recs.filter(r => r.vacancyId === 'VA').length, 3);
  assert.deepEqual([...new Set(recs.filter(r => r.vacancyId === 'VA').map(r => r.cycleId))].length, 3);
  const k = computeDqKpi(recs, E); assert.equal(k.total, 6); assert.equal(eligibleDq(recs, E).length, 6); assert.equal(new Set(eligibleDq(recs, E).map(r => r.vacancyId)).size, 6);
});
test('P4-R01 (c) current OPEN vacancy with historical CLOSED cycles: counted once, as open, with its issue', () => {
  const k = computeDqKpi(ID(), E), l = computeDqList(ID(), E); assert.deepEqual(l.rows.map(r => r.id), ['VA', 'VD']);
  assert.equal(k.dqRows, 2); assert.equal(k.codes.NO_PLAN, 1); assert.equal(k.codes.EXT_STATUS, 1); assert.equal(k.open, 4); assert.equal(k.closed, 2);
});
test('P4-R02 (d) current CLOSED vacancy with a historical OPEN representation that would warn: current wins, no issue, not inferred from the open one', () => {
  const recs = ID(), cur = resolveVacancies(recs).current.find(r => r.vacancyId === 'VB')!; assert.equal(cur.cycleId, 'CY-B2'); assert.equal(cur.isOpen, false);
  assert.ok(!computeDqList(recs, E).rows.some(r => r.id === 'VB')); assert.ok(recs.find(r => r.cycleId === 'CY-B1' && issuesOfRecord(r).length > 0), 'the historical open representation would carry an issue on its own');
});
test('P4-R01 (a) identical duplicate representations count once', () => {
  const recs = ID(), d = recs.filter(r => r.vacancyId === 'VD'); assert.equal(d.length, 2); assert.equal(d[0].cycleId, d[1].cycleId);
  assert.equal(eligibleDq(recs, E).filter(r => r.vacancyId === 'VD').length, 1); assert.equal(computeDqKpi(recs, E).codes.EXT_STATUS, 1);
});
test('P4-R02 (e) void / test: judged on the CURRENT record; an ineligible HISTORICAL record changes nothing; an eligible historical record cannot reintroduce an excluded current vacancy', () => {
  const recs = ID(), ids = eligibleDq(recs, E).map(r => r.vacancyId).sort();
  assert.deepEqual(ids, ['VA', 'VB', 'VC', 'VD', 'VE', 'VG']); assert.ok(!ids.includes('VF'), 'VF: current record is void, its eligible historical open record does not reintroduce it');
  assert.ok(ids.includes('VE') && ids.includes('VG'), 'excluded HISTORICAL records do not exclude the current vacancy');
  assert.ok(!computeDqList(recs, E).rows.some(r => r.id === 'VF'));
});
test('P4-R02 (f) authorized scope + filters preserved: judged on the current record, one entry per vacancy', () => {
  const recs = ID(), at = (ix: number) => recs.find(r => r.vacancyId === 'VA' && r.current)!.storeKey, other = recs.find(r => r.vacancyId === 'VC')!.storeKey; void at;
  const k = computeDqKpi(recs, F({ store: recs.find(r => r.vacancyId === 'VA')!.storeKey })); assert.equal(k.total, 1 + (recs.find(r => r.vacancyId === 'VE')!.storeKey === recs.find(r => r.vacancyId === 'VA')!.storeKey ? 1 : 0)); assert.equal(k.dqRows, 1);
  const kc = computeDqKpi(recs, F({ store: other })); assert.ok(kc.total >= 1 && kc.dqRows === 0);
  assert.equal(computeDqKpi(recs, F({ department: 'No such department' })).total, 0);
});
test('P4-R02 (g) conflicting current states are REPORTED, never resolved by array order', () => {
  const recs = buildDqFixture('conflict'), rev = [...recs].reverse();
  assert.deepEqual(dqConflicts(recs, E), ['VX', 'VY']); assert.deepEqual(dqConflicts(rev, E), ['VX', 'VY'], 'same answer in any array order');
  assert.deepEqual(eligibleDq(recs, E).map(r => r.vacancyId), ['VZ'], 'conflicting vacancies are not silently picked');
  assert.deepEqual(eligibleDq(rev, E).map(r => r.vacancyId), ['VZ']); assert.deepEqual(dqConflicts(recs, F({ department: 'No such department' })), []);
  assert.deepEqual(dqConflicts(ID(), E), [], 'the consistent identity fixture has none');
});
test('P4-R02 (g) adapter: a conflict surfaces as Insufficient Data (KPI and list), not as a number', async () => {
  const a = createP4Adapter({ latencyMs: 0 }); a.useDq('conflict');
  const k = await a.getDqKpi({ role: 'ADMIN', filters: E }), l = await a.getDqList({ role: 'ADMIN', filters: E });
  assert.equal(k.status, 'insufficient'); assert.equal(l.status, 'insufficient'); assert.match(k.status === 'insufficient' ? k.reason : '', /conflicting current records for 2 vacancies/);
  a.useDq('identity'); const k2 = await a.getDqKpi({ role: 'ADMIN', filters: E }); assert.ok(k2.status === 'ok' && k2.data.total === 6 && k2.data.dqRows === 2);
});
test('P4-R01 (h) default universe: vacancyId is unique per role (one representation per vacancy); cycle ids unique; closed ids are synthetic mock identities', () => {
  for (const role of ['ADMIN', 'AREA_HR'] as const) {
    const recs = dqRecordsFor(role); assert.equal(new Set(recs.map(r => r.vacancyId)).size, recs.length, `${role} vacancyId unique`); assert.equal(new Set(recs.map(r => r.cycleId)).size, recs.length, `${role} cycleId unique`);
    assert.ok(recs.filter(r => !r.isOpen).every(r => r.vacancyId.startsWith('VC-') && r.vacancyId !== r.cycleId), 'synthetic closed vacancy ids differ from cycle ids');
    assert.equal(resolveVacancies(recs).current.length, recs.length); assert.deepEqual(resolveVacancies(recs).conflicts, []);
  }
});

// ------------------------------------------------------------------ P4-R03 missing vs unknown status
test('P4-R03 stored status: "Not specified" is genuinely MISSING (blank), valid Recruiting stays valid, legacy keeps its In Progress status', () => {
  assert.equal(storedStatusOf('External Recruit', 'ext.unspecified'), ''); assert.equal(storedStatusOf('External Recruit', 'ext.recruiting'), 'Recruiting'); assert.equal(storedStatusOf('External Recruit', 'ext.legacy'), 'In Progress');
  assert.equal(storedStatusOf('No Plan', null), ''); assert.equal(storedStatusOf('Hold', null), 'Hold'); assert.equal(storedStatusOf('Internal Promote', 'int.done'), 'Promote Done'); assert.equal(storedStatusOf('Internal Transfer', 'int.review'), 'In Progress');
});
test('P4-R03 isolated classification by the EXISTING V1 predicates: valid / missing / invalid / unmapped', () => {
  const v = (plan: string, status: string) => dqIssueCodes({ isOpen: true, headcount: 1, plan, status });
  assert.deepEqual(v('External Recruit', storedStatusOf('External Recruit', 'ext.recruiting')), [], 'valid'); assert.deepEqual(v('External Recruit', storedStatusOf('External Recruit', 'ext.unspecified')), ['EXT_STATUS'], 'missing External');
  assert.deepEqual(v('Internal Promote', ''), ['INT_STATUS'], 'missing Internal'); assert.deepEqual(v('Internal Transfer', ''), ['INT_STATUS']);
  assert.deepEqual(v('External Recruit', 'Bogus'), ['STATUS_MISMATCH'], 'invalid non-empty'); assert.deepEqual(v('External Recruit', storedStatusOf('External Recruit', 'ext.legacy')), ['STATUS_MISMATCH'], 'legacy In Progress on External');
  assert.throws(() => storedStatusOf('External Recruit', 'ext.mystery' as never), /data-contract inconsistency/, 'unmapped stage = explicit inconsistency, not a valid or missing status');
  assert.throws(() => storedStatusOf('External Recruit', null), /data-contract inconsistency/); assert.throws(() => storedStatusOf('Internal Promote', null), /data-contract inconsistency/); assert.throws(() => storedStatusOf('Parallel Search' as never, null), /data-contract inconsistency/);
  const src = readFileSync(new URL('../src/dashboard-v2/p4Fixtures.ts', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, ''); assert.ok(!/\?\?\s*'Recruiting'/.test(src), 'no fallback that turns missing / unknown into Recruiting');
});

// ------------------------------------------------------------------ P4-R06 Position budget evidence
const cellKey = (c: { storeKey: string; department: string; positionKey: string }) => `${c.storeKey}|${c.department}|${c.positionKey}`;
test('P4-R06 budget cells: unique at store x department x position, for both roles', () => {
  for (const role of ['ADMIN', 'AREA_HR'] as const) { const b = positionSourceFor(role).budget; assert.equal(new Set(b.map(cellKey)).size, b.length); assert.ok(b.every(c => /^pos-\d+$/.test(c.positionKey) && c.hc > 0)); }
  const f = buildPosFixture('grains').budget; assert.equal(new Set(f.map(cellKey)).size, f.length);
});
test('P4-R06 EVERY P1 budget line (all of them, not a sample) reconciles: position cells of a store x department add up to that P1 Budget line', () => {
  for (const role of ['ADMIN', 'AREA_HR'] as const) {
    const ds = datasetFor(role), cells = new Map<string, number>(); for (const c of positionSourceFor(role).budget) cells.set(`${c.storeKey}|${c.department}`, (cells.get(`${c.storeKey}|${c.department}`) ?? 0) + c.hc);
    let n = 0; for (const line of ds.budget) { assert.equal(cells.get(`${line.store}|${line.department}`) ?? 0, line.hc, `${role} ${line.store} ${line.department}`); n++; }
    assert.equal(n, ds.budget.length); assert.ok(n > 40, 'more than the first 40 lines'); assert.equal(cells.size, new Set(ds.budget.filter(l => l.hc > 0).map(l => `${l.store}|${l.department}`)).size);
    for (const f of [E, F({ region: 'North' }), F({ department: 'Fresh' }), F({ store: ds.stores[0].code })]) {
      const stores = new Map(ds.stores.map(s => [s.code, s])), want = ds.budget.filter(l => (!f.region || stores.get(l.store)!.group === f.region) && (!f.store || l.store === f.store) && (!f.department || l.department === f.department)).reduce((a, l) => a + l.hc, 0);
      assert.equal(computePosition(positionSourceFor(role), f, '').summary.budgetHc, want, `${role} ${JSON.stringify(f)}`);
    }
  }
});
test('P4-R06 position budget values are stable across filter changes and calls (computed once into the cached fixture; the filters only select cells)', () => {
  const src = positionSourceFor('ADMIN'), before = JSON.stringify(src.budget);
  for (const f of [E, F({ region: 'North' }), F({ department: 'Fresh' }), F({ store: '001' }), F({ region: 'BKK and Greater', department: 'Grocery' })]) for (const m of POSITION_MASTER) {
    const want = src.budget.filter(c => c.positionKey === m.key && (!f.region || c.group === f.region) && (!f.store || c.storeKey === f.store) && (!f.department || c.department === f.department)).reduce((a, c) => a + c.hc, 0);
    assert.equal(computePosition(src, f, m.key).summary.budgetHc, want); }
  assert.equal(JSON.stringify(src.budget), before, 'computePosition never changes the budget'); assert.equal(positionSourceFor('ADMIN'), src, 'same cached object');
  const one = src.budget[0], again = computePosition(src, F({ store: one.storeKey, department: one.department }), one.positionKey); assert.equal(again.summary.budgetHc, one.hc);
});
test('P4-R06 adding or duplicating vacancy records cannot increase the budget; budget never derives from records', () => {
  const src = positionSourceFor('ADMIN'), base = computePosition(src, E, ''), dup = { ...src, records: [...src.records, ...src.records, ...src.records.slice(0, 50).map(r => ({ ...r, id: `${r.id}-x`, headcount: 9, budgetedHc: 0 }))] }, d = computePosition(dup, E, '');
  assert.equal(d.summary.budgetHc, base.summary.budgetHc); assert.ok(d.summary.records > base.summary.records); assert.ok(d.summary.vacancyHc > base.summary.vacancyHc);
  const none = computePosition({ ...src, records: [] }, E, ''); assert.equal(none.summary.budgetHc, base.summary.budgetHc, 'removing every record leaves the budget untouched');
  const g = buildPosFixture('sharedBudget'), gb = computePosition(g, E, 'pos-1').summary.budgetHc; assert.equal(gb, 8);
});
test('P4-R06 a zero-vacancy position keeps its own positive budget (rate 0%)', () => {
  const d = computePosition(buildPosFixture('noVacancy'), E, 'pos-1'); assert.equal(d.summary.records, 0); assert.equal(d.summary.budgetHc, 6); approx(d.summary.rate, 0);
  const src = positionSourceFor('ADMIN'); let found = 0;
  for (const st of datasetFor('ADMIN').stores) for (const m of POSITION_MASTER) { const x = computePosition(src, F({ store: st.code }), m.key); if (x.selectedKey === m.key && x.summary.records === 0 && x.summary.budgetHc > 0) { found++; approx(x.summary.rate, 0); } }
  assert.ok(found > 0, 'the default data has zero-vacancy positions with a positive budget');
});

// ------------------------------------------------------------------ scope guard
test('P4 scope guard (P4-R05): PASS only when executed; SKIPPED (not passed) when git / the baseline is unavailable; FAIL on any unexpected change', (t) => {
  let base = ''; try { base = execSync('git rev-parse --verify 16d6774411bd0849b85c7286481ff846781e0f23^{commit}', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { t.skip('NOT RUN: git or the baseline commit 16d6774 is not available in this environment'); return; }
  const files = execSync(`git diff --name-only ${base} HEAD`, { encoding: 'utf8' }).split('\n').filter(Boolean).filter(f => !/^apps\/web\/test\//.test(f));
  const D = 'apps/web/src/dashboard-v2/', PROTECTED = ['compute.ts', 'ttf.ts', 'labels.ts', 'adapter.ts', 'fixtures.ts', 'gate.ts', 'types.ts'].map(f => D + f).concat(['apps/web/src/main.tsx', 'package-lock.json', 'apps/web/package-lock.json']);
  assert.ok(files.length > 0, 'the guard saw a non-empty diff');
  for (const f of files) { assert.ok(!PROTECTED.includes(f), `protected file changed: ${f}`); assert.ok(!f.startsWith('apps/api/'), `API file changed: ${f}`); assert.ok(!/^db\//.test(f), `DB file changed: ${f}`); }
  if (files.includes('apps/web/package.json')) { const a = JSON.parse(execSync(`git show ${base}:apps/web/package.json`, { encoding: 'utf8' })), b = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')); delete a.scripts; delete b.scripts; assert.deepEqual(b, a, 'package.json: scripts only'); }
  t.diagnostic(`scope guard EXECUTED against ${base.slice(0, 7)}: ${files.length} non-test files checked, ${PROTECTED.length} protected paths, apps/api + db clean`);
});
