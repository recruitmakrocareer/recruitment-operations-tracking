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
import { collidingSubregionNames, computeDqKpi, computeDqList, computePosition, dqReconcile, issuesOfRecord, regionsReconcile, rollupGroups, summarize } from '../src/dashboard-v2/p4Compute';
import { buildDqFixture, buildPosFixture, dqRecordsFor, POSITION_MASTER, positionSourceFor, type DqFixtureName, type PosFixtureName } from '../src/dashboard-v2/p4Fixtures';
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
test('P4-C01 / P4-C06: default mock baseline: ADMIN DQ rows 5, all NO_PLAN; denominator = open + closed; AREA_HR 0 rows', () => {
  const ds = datasetFor('ADMIN'), k = computeDqKpi(dqRecordsFor('ADMIN'), E);
  assert.equal(k.open, ds.open.length); assert.equal(k.closed, ds.cycles.length); assert.equal(k.total, ds.open.length + ds.cycles.length);
  assert.equal(k.dqRows, 5); assert.deepEqual(k.codes, { HEADCOUNT: 0, NO_PLAN: 5, INT_STATUS: 0, EXT_STATUS: 0, STATUS_MISMATCH: 0 }); assert.equal(k.other, 0);
  assert.equal(k.dqRows, ds.open.filter(v => v.plan === 'No Plan').length, 'bucket "No Plan" (analytical) holds the records with a genuine NO_PLAN issue');
  approx(k.dqRate, 5 / k.total);
  const a = computeDqKpi(dqRecordsFor('AREA_HR'), E), ad = datasetFor('AREA_HR');
  assert.equal(a.dqRows, 0); assert.equal(a.total, ad.open.length + ad.cycles.length); approx(a.dqRate, 0);
});
test('D17: every default closed record counts in the denominator, none is in the numerator or the list', () => {
  const recs = dqRecordsFor('ADMIN'), closed = recs.filter(r => !r.isOpen);
  assert.ok(closed.length > 0); assert.ok(closed.every(r => issuesOfRecord(r).length === 0));
  assert.ok(computeDqList(recs, E).rows.every(r => !closed.some(c => c.id === r.id)));
});
test('P4-C03: KPI dq_rows === full scoped list total under identical scope + filters (several combinations, both roles)', () => {
  for (const role of ['ADMIN', 'AREA_HR'] as const) for (const f of [E, F({ region: 'North' }), F({ department: 'Grocery' }), F({ region: 'BKK and Greater', department: 'Fresh' }), F({ store: '001' })]) {
    const recs = dqRecordsFor(role), k = computeDqKpi(recs, f), l = computeDqList(recs, f);
    assert.equal(l.total, k.dqRows, `${role} ${JSON.stringify(f)}`); assert.equal(l.rows.length, Math.min(l.total, 200));
  }
});
test('P4-C03: scope and department filters narrow numerator AND denominator with the same records', () => {
  const recs = dqRecordsFor('ADMIN'), k = computeDqKpi(recs, F({ department: 'Grocery' }));
  assert.equal(k.total, recs.filter(r => r.department === 'Grocery').length);
  assert.equal(k.dqRows, recs.filter(r => r.department === 'Grocery' && r.isOpen && r.plan === '').length);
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
  assert.deepEqual(l.rows.map(r => r.id), [recs[0].id]); approx(k.dqRate, 1 / 6);
  // not "open only": the denominator would be 2 if closed records were left out
  assert.notEqual(k.dqRate, 1 / 2);
});
test('D17 replacement AC: void and test records stay excluded (denominator and numerator)', () => {
  const recs = buildDqFixture('voidTest'), k = computeDqKpi(recs, E), l = computeDqList(recs, E);
  assert.equal(recs.length, 5); assert.equal(k.total, 2); assert.equal(k.dqRows, 1); assert.equal(l.total, 1); assert.deepEqual(l.rows.map(r => r.id), [recs[0].id]);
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
  a.skewKpi(2); const k2 = await a.getDqKpi({ role: 'ADMIN', filters: E }); assert.equal(k2.status === 'ok' && k2.data.dqRows, 7); a.skewKpi(0);
  a.corruptKpi(true); const k3 = await a.getDqKpi({ role: 'ADMIN', filters: E }); assert.ok(k3.status === 'ok' && Number.isNaN(k3.data.dqRows)); a.corruptKpi(false);
  assert.deepEqual(await a.getDqKpi({ role: 'AREA_HR', filters: F({ region: 'South' }) }), { status: 'outOfScope' });
  assert.deepEqual(await a.getDqList({ role: 'AREA_HR', filters: F({ region: 'South' }) }), { status: 'outOfScope' });
  assert.deepEqual(await a.getPosition({ role: 'AREA_HR', filters: F({ region: 'South' }), positionKey: '' }), { status: 'outOfScope' });
  a.useDq('noEligible'); assert.deepEqual(await a.getDqKpi({ role: 'ADMIN', filters: E }), { status: 'empty' });
  a.failNext(1); await assert.rejects(a.getDqKpi({ role: 'ADMIN', filters: E }));
  a.useDq(null); a.setLimit(2); const l2 = await a.getDqList({ role: 'ADMIN', filters: E }); assert.ok(l2.status === 'ok' && l2.data.truncated && l2.data.total === 5 && l2.data.loaded === 2);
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

// ------------------------------------------------------------------ scope guard
test('P4 scope: only V2 files, scripts-only package.json, no protected file, no apps/api, no dependency change', () => {
  let base = ''; try { base = execSync('git rev-parse 16d6774411bd0849b85c7286481ff846781e0f23', { encoding: 'utf8' }).trim(); } catch { return; }
  const files = execSync(`git diff --name-only ${base} HEAD`, { encoding: 'utf8' }).split('\n').filter(Boolean).filter(f => !/^apps\/web\/test\//.test(f));
  const D = 'apps/web/src/dashboard-v2/', PROTECTED = ['compute.ts', 'ttf.ts', 'labels.ts', 'adapter.ts', 'fixtures.ts', 'gate.ts', 'types.ts'].map(f => D + f).concat(['apps/web/src/main.tsx', 'package-lock.json', 'apps/web/package-lock.json']);
  for (const f of files) { assert.ok(!PROTECTED.includes(f), `protected file changed: ${f}`); assert.ok(!f.startsWith('apps/api/'), `API file changed: ${f}`); assert.ok(!/^db\//.test(f), `DB file changed: ${f}`); }
  if (files.includes('apps/web/package.json')) { const a = JSON.parse(execSync(`git show ${base}:apps/web/package.json`, { encoding: 'utf8' })), b = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')); delete a.scripts; delete b.scripts; assert.deepEqual(b, a, 'package.json: scripts only'); }
});
