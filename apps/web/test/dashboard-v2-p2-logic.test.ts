// Dashboard V2-P2 logic tests (Pipeline + Drill Down, mock data). Run: node --import tsx --test test/dashboard-v2-p2-logic.test.ts (also under TZ=UTC / America/Los_Angeles / Asia/Bangkok).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { computeStock } from '../src/dashboard-v2/compute';
import { datasetFor } from '../src/dashboard-v2/fixtures';
import { createPipelineAdapter, outOfScope } from '../src/dashboard-v2/pipelineAdapter';
import { computeDrill, computePipeline, DRILL_LIMIT, isReconciled } from '../src/dashboard-v2/pipelineCompute';
import { recordsFor } from '../src/dashboard-v2/pipelineFixtures';
import { EMPTY_DRILL, EXT_STAGES, INT_STAGES, NO_RECRUITER } from '../src/dashboard-v2/pipelineTypes';
import { compareCode, sortByStoreCode } from '../src/dashboard-v2/storeSort';
import { sortRows } from '../src/dashboard-v2/pages/Drill';
import { EMPTY_FILTERS, type Filters, type V2Role } from '../src/dashboard-v2/types';

const ROLES: V2Role[] = ['ADMIN', 'AREA_HR'];
const sum = (xs: { count: number }[]) => xs.reduce((a, x) => a + x.count, 0);
const FILTERS: Filters[] = [EMPTY_FILTERS, { region: 'North', store: '', department: '' }, { region: '', store: '', department: 'Fresh' }, { region: 'South', store: '', department: 'Grocery' }, { region: '', store: '001', department: '' }, { region: 'BKK and Greater', store: '', department: 'Front End' }];

test('AC-P3 External + Internal + Hold + No Plan = Open for every role x filter, and equals the V2-P1 Open card', () => {
  for (const role of ROLES) for (const f of FILTERS) {
    const d = computePipeline(recordsFor(role), f), s = computeStock(datasetFor(role), f);
    assert.equal(d.external.total + d.internal.total + d.hold + d.noPlan, d.open, `${role} ${JSON.stringify(f)}`);
    assert.equal(d.open, s.open); assert.equal(d.external.total, s.byPlan['External Recruit']); assert.equal(d.hold, s.byPlan.Hold); assert.equal(d.noPlan, s.byPlan['No Plan']);
    assert.equal(d.internal.total, s.byPlan['Internal Promote'] + s.byPlan['Internal Transfer']);
    if (d.open > 0) assert.ok(isReconciled(d));
  }
});
test('AC-P1 six External stages in D5 order; stage counts add up to the External total', () => {
  assert.deepEqual([...EXT_STAGES], ['ext.unspecified', 'ext.recruiting', 'ext.reviewCv', 'ext.interview', 'ext.hiring', 'ext.onboarding']);
  for (const role of ROLES) for (const f of FILTERS) { const d = computePipeline(recordsFor(role), f); assert.equal(d.external.stages.length, 6); assert.equal(sum(d.external.stages), d.external.total); }
  assert.ok(!JSON.stringify(EXT_STAGES).includes('No Candidate'));
});
test('AC-P2 Internal = Promote + Transfer; All stages = Promote stages + Transfer stages; five D4 stages', () => {
  assert.deepEqual([...INT_STAGES], ['int.review', 'int.interview', 'int.waitingApprove', 'int.donePending', 'int.done']);
  for (const role of ROLES) for (const f of FILTERS) {
    const d = computePipeline(recordsFor(role), f).internal;
    assert.equal(d.total, d.promote + d.transfer); assert.equal(sum(d.all), d.total); assert.equal(sum(d.promoteStages), d.promote); assert.equal(sum(d.transferStages), d.transfer);
    d.all.forEach((s, i) => assert.equal(s.count, d.promoteStages[i].count + d.transferStages[i].count));
  }
});
test('Hold and No Plan records carry no stage; Hold / No Plan / Internal never show a recruiter-less "assigned" miscount', () => {
  for (const r of recordsFor('ADMIN')) { if (r.plan === 'Hold' || r.plan === 'No Plan') { assert.equal(r.stage, null); assert.equal(r.recruiter, null); } else assert.ok(r.stage); }
});
test('AC-P4 / AC-X: Drill total for a stage equals the Pipeline stage count under the same filters; sum of drill rows = card', () => {
  for (const role of ROLES) for (const f of FILTERS) {
    const p = computePipeline(recordsFor(role), f), all = recordsFor(role);
    for (const s of p.external.stages) assert.equal(computeDrill(all, f, { ...EMPTY_DRILL, plan: 'External Recruit', stage: s.stage }, 1e6).total, s.count);
    for (const s of p.internal.all) assert.equal(computeDrill(all, f, { ...EMPTY_DRILL, plan: 'internal', stage: s.stage }, 1e6).total, s.count);
    for (const s of p.internal.promoteStages) assert.equal(computeDrill(all, f, { ...EMPTY_DRILL, plan: 'Internal Promote', stage: s.stage }, 1e6).total, s.count);
    assert.equal(computeDrill(all, f, EMPTY_DRILL, 1e6).total, p.open);
    assert.equal(computeDrill(all, f, { ...EMPTY_DRILL, plan: 'Hold' }, 1e6).total, p.hold);
  }
});
test('AC-P5 Stock has no date input: pipeline / drill results are identical regardless of any Date Range (the functions take none)', () => {
  assert.equal(computePipeline.length, 2); assert.equal(computeDrill.length <= 4, true);
  assert.deepEqual(computePipeline(recordsFor('ADMIN'), EMPTY_FILTERS), computePipeline(recordsFor('ADMIN'), EMPTY_FILTERS));
});
test('AC-D5 truncation: ADMIN all records exceeds the cap, loaded = cap, total stays the full count; filtered view is not truncated', () => {
  const all = recordsFor('ADMIN'), d = computeDrill(all, EMPTY_FILTERS, EMPTY_DRILL);
  assert.equal(d.total, 269); assert.equal(d.loaded, DRILL_LIMIT); assert.equal(d.truncated, true); assert.equal(d.rows.length, DRILL_LIMIT);
  const small = computeDrill(all, EMPTY_FILTERS, { ...EMPTY_DRILL, plan: 'Hold' }); assert.equal(small.truncated, false); assert.equal(small.loaded, small.total);
  // the cap is applied BEFORE any sort: sorting never pulls in records that were not loaded
  const ids = new Set(d.rows.map(r => r.id)); assert.ok(sortRows(d.rows, { col: 'store', dir: 'desc' }).every(r => ids.has(r.id))); assert.equal(sortRows(d.rows, { col: 'store', dir: 'desc' }).length, DRILL_LIMIT);
});
test('AC-D6 Stage Aging: missing / migration-stamped entry date = null (Insufficient data), never 0; Hold / No Plan = no stage', () => {
  const d = computeDrill(recordsFor('ADMIN'), EMPTY_FILTERS, EMPTY_DRILL, 1e6);
  const bad = d.rows.filter(r => r.stage && (r.stageSince === null || r.migrationStamped)), good = d.rows.filter(r => r.stage && r.stageSince && !r.migrationStamped);
  assert.ok(bad.length > 0 && good.length > 0); assert.ok(bad.every(r => r.agingDays === null)); assert.ok(good.every(r => r.agingDays !== null && r.agingDays >= 0));
  assert.ok(d.rows.filter(r => !r.stage).every(r => r.agingDays === null));
});
test('AC-D2 store-code sort: numeric (2 < 10 < 100), case-insensitive text parts, stable, missing last in both directions', () => {
  const codes = ['100', '10', '2', null, '010', 'S10', 's2', '', '2'];
  const rows = codes.map((c, i) => ({ c, i }));
  const asc = sortByStoreCode(rows, r => r.c, 'asc').map(r => `${r.c ?? 'null'}#${r.i}`);
  assert.deepEqual(asc, ['2#2', '2#8', '10#1', '010#4', '100#0', 's2#6', 'S10#5', 'null#3', '#7']);
  const desc = sortByStoreCode(rows, r => r.c, 'desc').map(r => `${r.c ?? 'null'}#${r.i}`);
  assert.deepEqual(desc, ['S10#5', 's2#6', '100#0', '10#1', '010#4', '2#2', '2#8', 'null#3', '#7']);
  assert.ok(compareCode('2', '10') < 0 && compareCode('10', '100') < 0 && compareCode('100', '10') > 0 && compareCode('007', '7') === 0);
  assert.deepEqual(sortByStoreCode(rows, r => r.c, 'asc'), sortByStoreCode(sortByStoreCode(rows, r => r.c, 'asc'), r => r.c, 'asc'));
  // the mock data really contains the edge cases the UI test relies on (un-padded codes and missing codes)
  const rec = recordsFor('ADMIN'); assert.ok(rec.some(r => r.storeCode === null)); assert.ok(rec.some(r => r.storeCode && !/^0/.test(r.storeCode) && Number(r.storeCode) < 100));
});
test('generic sort: stable, missing last in both directions, numeric aging', () => {
  const rows = computeDrill(recordsFor('ADMIN'), EMPTY_FILTERS, { ...EMPTY_DRILL, plan: 'External Recruit' }, 1e6).rows;
  for (const dir of ['asc', 'desc'] as const) { const s = sortRows(rows, { col: 'aging', dir }), ix = s.findIndex(r => r.agingDays === null); assert.ok(ix > 0 && s.slice(ix).every(r => r.agingDays === null)); const ns = s.slice(0, ix).map(r => r.agingDays as number); assert.deepEqual(ns, [...ns].sort((a, b) => (dir === 'asc' ? a - b : b - a))); }
  assert.deepEqual(sortRows(rows, null), rows);
});
test('recruiter filter: "No Recruiter" matches only applicable (External / Internal) records without a recruiter', () => {
  const d = computeDrill(recordsFor('ADMIN'), EMPTY_FILTERS, { ...EMPTY_DRILL, recruiter: NO_RECRUITER }, 1e6);
  assert.equal(d.total, computeStock(datasetFor('ADMIN'), EMPTY_FILTERS).unassigned); assert.ok(d.rows.every(r => r.recruiter === null && r.plan !== 'Hold' && r.plan !== 'No Plan'));
});
test('AREA_HR scope reconciles on its own and never contains ADMIN-only rows / recruiters', () => {
  const a = recordsFor('AREA_HR'), d = computePipeline(a, EMPTY_FILTERS); assert.equal(d.open, 7); assert.ok(isReconciled(d));
  assert.ok(a.every(r => r.group === 'North' && r.subregion === 'Upper North'));
  const dr = computeDrill(a, EMPTY_FILTERS, EMPTY_DRILL); assert.deepEqual(dr.recruiters, ['Recruiter D', 'Recruiter E']);
  const own = new Set(datasetFor('AREA_HR').stores.map(x => x.code)); assert.ok(a.every(r => own.has(r.storeKey))); assert.ok(a.every(r => !['Recruiter A', 'Recruiter B', 'Recruiter C'].includes(r.recruiter ?? '')));
});
test('empty scope is never "reconciled" (AC-P3) and returns empty, not zeros', async () => {
  assert.equal(isReconciled(computePipeline([], EMPTY_FILTERS)), false);
  const ad = createPipelineAdapter({ latencyMs: 0 }), r = await ad.getPipeline({ role: 'ADMIN', filters: { region: '', store: '', department: '' }, preview: 'empty' }); assert.equal(r.status, 'empty');
  assert.equal((await ad.getPipeline({ role: 'ADMIN', filters: { ...EMPTY_FILTERS, store: '171', region: 'North' } })).status, 'outOfScope'); // store 171 is in South
});
test('AC-D1 scope: out-of-scope region / store is rejected by the adapter and returns no rows; scope root is data-derived', async () => {
  const ad = createPipelineAdapter({ latencyMs: 0 });
  for (const f of [{ region: 'South', store: '', department: '' }, { region: '', store: '001', department: '' }, { region: 'North', store: '171', department: '' }]) {
    assert.ok(outOfScope({ role: 'AREA_HR', filters: f })); const r = await ad.getDrill({ role: 'AREA_HR', filters: f, drill: EMPTY_DRILL }); assert.equal(r.status, 'outOfScope'); assert.equal(JSON.stringify(r).includes('Mock Store'), false);
  }
  assert.ok(!outOfScope({ role: 'ADMIN', filters: { region: 'South', store: '', department: '' } }));
  assert.deepEqual(await ad.getScopeRoot('ADMIN'), { kind: 'all', name: null });
  assert.deepEqual(await ad.getScopeRoot('AREA_HR'), { kind: 'area', name: 'North · Upper North' });
  assert.equal((await ad.getScopeRoot('AREA_HR')).name?.includes('Country'), false);
});
test('AC-X1 adapter latency queue: calls complete in the order of their latency (out-of-order responses are possible)', async () => {
  const ad = createPipelineAdapter({ latencyMs: 0 }), order: string[] = []; ad.delayNext([60, 5]);
  const a = ad.getPipeline({ role: 'ADMIN', filters: EMPTY_FILTERS }).then(() => order.push('first')), b = ad.getPipeline({ role: 'ADMIN', filters: EMPTY_FILTERS }).then(() => order.push('second'));
  await Promise.all([a, b]); assert.deepEqual(order, ['second', 'first']);
  ad.failNext(1); await assert.rejects(ad.getPipeline({ role: 'ADMIN', filters: EMPTY_FILTERS })); assert.equal((await ad.getPipeline({ role: 'ADMIN', filters: EMPTY_FILTERS })).status, 'ok');
});
test('AC-X4 isolation: new V2-P2 sources use no fetch / XHR / EventSource / apps/api / V1 imports', () => {
  const root = new URL('../src/dashboard-v2/', import.meta.url).pathname, files = ['pipelineTypes.ts', 'pipelineFixtures.ts', 'pipelineCompute.ts', 'pipelineAdapter.ts', 'storeSort.ts', 'usePipeline.ts', 'labelsP2.ts', 'pages/Pipeline.tsx', 'pages/Drill.tsx', 'pages/P2Pages.tsx', 'components/StageList.tsx', 'components/DrillGrid.tsx', 'components/Breadcrumb.tsx'];
  for (const f of files) { const s = readFileSync(root + f, 'utf8').replace(/\/\/.*$/gm, ''); assert.ok(!/\bfetch\s*\(|XMLHttpRequest|EventSource|apps\/api|from '@\/api|from '\.\.\/api/.test(s), f); assert.ok(!/Math\.random|Date\.now|new Date\(\)/.test(s), `${f} deterministic`); }
  assert.ok(readdirSync(root).includes('pipelineAdapter.ts'));
});
test('no "Country" hard-coded and no "Recruiting (No Candidate)" anywhere in V2-P2 labels', () => {
  const s = readFileSync(new URL('../src/dashboard-v2/labelsP2.ts', import.meta.url), 'utf8'); assert.ok(!/Country/.test(s) && !/No Candidate/.test(s) && !/Queue|แถว/.test(s));
});
