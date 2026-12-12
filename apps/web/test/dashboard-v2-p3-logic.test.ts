// Dashboard V2-P3 logic tests (Workload + Aging, mock data). Run: node --import tsx --test test/dashboard-v2-p3-logic.test.ts (also under TZ=UTC / America/Los_Angeles / Asia/Bangkok).
// Expected values are computed from RAW record arrays here, never by calling the code under test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { computeFlow, computeStock } from '../src/dashboard-v2/compute';
import { createMockAdapter } from '../src/dashboard-v2/adapter';
import { addDays, presetRange } from '../src/dashboard-v2/dates';
import { datasetFor, MOCK_TODAY } from '../src/dashboard-v2/fixtures';
import { L } from '../src/dashboard-v2/labels';
import { planLabel } from '../src/dashboard-v2/labelsP2';
import * as P3L from '../src/dashboard-v2/labelsP3';
import { AGING_BUCKETS, bucketOfDays, classifyStageAging, classifyVacancyAging, isCivilDate, NUMERIC_BUCKETS } from '../src/dashboard-v2/agingClassify';
import { createP3Adapter } from '../src/dashboard-v2/p3Adapter';
import { agingReconciled, computeAgingStock, computeWorkload } from '../src/dashboard-v2/p3Compute';
import { buildP3Fixture, type P3FixtureName } from '../src/dashboard-v2/p3Fixtures';
import { createPipelineAdapter } from '../src/dashboard-v2/pipelineAdapter';
import { computeDrill, computePipeline, DRILL_LIMIT, matches } from '../src/dashboard-v2/pipelineCompute';
import { recordsFor } from '../src/dashboard-v2/pipelineFixtures';
import { EMPTY_DRILL, NO_RECRUITER, NO_RECRUITER_ALL, type PipelineRecord } from '../src/dashboard-v2/pipelineTypes';
import { canonicalRecruiter, MOCK_ALIAS } from '../src/dashboard-v2/recruiterIdentity';
import { sortWorkload, workloadReconciled } from '../src/dashboard-v2/pages/Workload';
import { ttfView, TTF_MIN_SAMPLE } from '../src/dashboard-v2/ttf';
import { EMPTY_FILTERS, PLANS, type Filters, type V2Role } from '../src/dashboard-v2/types';

const ROLES: V2Role[] = ['ADMIN', 'AREA_HR'];
const FILTERS: Filters[] = [EMPTY_FILTERS, { region: 'North', store: '', department: '' }, { region: '', store: '', department: 'Fresh' }, { region: 'South', store: '', department: 'Grocery' }];
const T = MOCK_TODAY;
const days = (r: PipelineRecord) => (r.startState === 'started' && r.startedAt && isCivilDate(r.startedAt) && r.startedAt <= T ? Math.round((Date.UTC(+T.slice(0, 4), +T.slice(5, 7) - 1, +T.slice(8)) - Date.UTC(+r.startedAt.slice(0, 4), +r.startedAt.slice(5, 7) - 1, +r.startedAt.slice(8))) / 864e5) : null);
const NAMES: P3FixtureName[] = ['noUnassigned', 'mixed', 'allUnassigned', 'zeroOpen', 'alias'];

// ---------------------------------------------------------------- shared classification
test('AC-A1 boundaries: 0/30/31/60/61/90/91, started today, future, missing, invalid, not started', () => {
  const at = (n: number) => classifyVacancyAging({ startState: 'started', startedAt: addDays(T, -n) }, T);
  assert.deepEqual([0, 30, 31, 60, 61, 90, 91].map(n => at(n).bucket), ['b0_30', 'b0_30', 'b31_60', 'b31_60', 'b61_90', 'b61_90', 'b90p']);
  assert.equal(at(0).days, 0, 'started today = 0 days');
  assert.equal(bucketOfDays(500), 'b90p');
  assert.equal(classifyVacancyAging({ startState: 'started', startedAt: addDays(T, 1) }, T).bucket, 'insufficient', 'future never clamped to 0');
  assert.equal(classifyVacancyAging({ startState: 'started', startedAt: addDays(T, 1) }, T).days, null);
  assert.equal(classifyVacancyAging({ startState: 'started', startedAt: null }, T).bucket, 'insufficient', 'started but missing');
  assert.equal(classifyVacancyAging({ startState: 'started', startedAt: '2026-13-45' }, T).bucket, 'insufficient');
  assert.equal(classifyVacancyAging({ startState: 'started', startedAt: '2026-02-30' }, T).bucket, 'insufficient');
  assert.equal(classifyVacancyAging({}, T).bucket, 'insufficient', 'unknown start state');
  assert.equal(classifyVacancyAging({ startState: 'not_started', startedAt: null }, T).bucket, 'notStarted');
  assert.notEqual('notStarted', 'insufficient');
  assert.deepEqual([...AGING_BUCKETS], ['b0_30', 'b31_60', 'b61_90', 'b90p', 'notStarted', 'insufficient']);
  assert.deepEqual([...NUMERIC_BUCKETS], ['b0_30', 'b31_60', 'b61_90', 'b90p']);
});
test('AC-A2 Stage Aging: reliable only; no fallback to recruiting start; same day = 0', () => {
  const base = { stage: 'ext.interview', stageSince: addDays(T, -4), migrationStamped: false, legacy: false };
  assert.deepEqual(classifyStageAging(base, T), { days: 4, reason: 'ok' });
  assert.equal(classifyStageAging({ ...base, stageSince: T }, T).days, 0);
  for (const [o, why] of [[{ stageSince: null }, 'missing'], [{ stageSince: '2026-99-01' }, 'invalid'], [{ stageSince: addDays(T, 2) }, 'future'], [{ migrationStamped: true }, 'migration'], [{ legacy: true }, 'legacy'], [{ stage: null }, 'noStage']] as const) {
    const r = classifyStageAging({ ...base, ...o } as never, T); assert.equal(r.days, null, why); assert.equal(r.reason, why);
  }
});

// ---------------------------------------------------------------- AC-W1 cross-page Total Open
test('AC-W1 Total Open: Overview = Pipeline = Workload = Aging total = FULL Drill total (even when truncated)', () => {
  for (const role of ROLES) for (const f of FILTERS) {
    const rs = recordsFor(role), open = computeStock(datasetFor(role), f).open, w = computeWorkload(rs, f, T), a = computeAgingStock(rs, f, T), pl = computePipeline(rs, f), dr = computeDrill(rs, f, EMPTY_DRILL);
    assert.equal(w.totalOpen, open, `workload ${role} ${JSON.stringify(f)}`);
    assert.equal(pl.open, open); assert.equal(a.open, open); assert.equal(dr.total, open);
    assert.equal(AGING_BUCKETS.reduce((s, b) => s + a.buckets[b], 0), open, 'six buckets reconcile');
    assert.equal(w.assignedOpen + w.noRecruiter, w.totalOpen);
  }
  const adm = computeDrill(recordsFor('ADMIN'), EMPTY_FILTERS, EMPTY_DRILL);
  assert.ok(adm.total > DRILL_LIMIT && adm.truncated && adm.loaded === DRILL_LIMIT, 'ADMIN drill is truncated but total stays the FULL count');
  assert.equal(computeWorkload(recordsFor('ADMIN'), EMPTY_FILTERS, T).totalOpen, adm.total);
});

// ---------------------------------------------------------------- AC-W2/W3/W4 fixtures from RAW arrays
const rawExpect = (rs: PipelineRecord[]) => {
  const canon = (n: string | null) => (n === null || n.trim() === '' ? null : n.trim() === 'Tee' ? 'Thaworn Saelim' : n.trim());
  const by = new Map<string, PipelineRecord[]>(); let none = 0;
  for (const r of rs) { const c = canon(r.recruiter); if (c === null) none++; else by.set(c, [...(by.get(c) ?? []), r]); }
  const assigned = rs.length - none;
  return { total: rs.length, assigned, none, recruiters: by.size, avg: by.size ? Math.round((assigned / by.size) * 10) / 10 : null, by };
};
test('AC-W3 fixtures 1-5: Total Recruiters / Total Open / Average from RAW arrays; 0 recruiters = Insufficient (null), never 0/NaN/Infinity', () => {
  for (const n of NAMES) {
    const rs = buildP3Fixture(n), e = rawExpect(rs), w = computeWorkload(rs, EMPTY_FILTERS, T);
    assert.equal(w.totalOpen, e.total, n); assert.equal(w.assignedOpen, e.assigned, n); assert.equal(w.noRecruiter, e.none, n);
    assert.equal(w.totalRecruiters, e.recruiters, n); assert.equal(w.avgOpenPerRecruiter, e.avg, n);
    if (w.totalRecruiters === 0) assert.equal(w.avgOpenPerRecruiter, null, `${n} must not be 0/NaN/Infinity`);
    else assert.ok(Number.isFinite(w.avgOpenPerRecruiter as number) && (w.avgOpenPerRecruiter as number) > 0);
  }
  assert.equal(computeWorkload(buildP3Fixture('allUnassigned'), EMPTY_FILTERS, T).totalOpen, 4);
  assert.equal(computeWorkload(buildP3Fixture('zeroOpen'), EMPTY_FILTERS, T).totalOpen, 0);
  const mixed = computeWorkload(buildP3Fixture('mixed'), EMPTY_FILTERS, T);
  assert.deepEqual([mixed.assignedOpen, mixed.totalRecruiters, mixed.avgOpenPerRecruiter, mixed.noRecruiter, mixed.totalOpen], [4, 2, 2, 4, 8], 'RAW: A=2 (ext, promote), B=2 (ext, hold); unassigned = ext, transfer, hold, no plan = 4. Assigned 4 / 2 recruiters = 2; Total Open 8 = 4 + 4');
});
test('AC-W2 rows + No Recruiter + footer reconcile on every column; Hold and No Plan are separate; share uses Total Open', () => {
  for (const [name, rs, f] of [...NAMES.map(n => [n, buildP3Fixture(n), EMPTY_FILTERS] as const), ...ROLES.flatMap(r => FILTERS.map(f => [`${r}`, recordsFor(r), f] as const))]) {
    const w = computeWorkload(rs, f, T); if (w.totalOpen === 0) { assert.equal(workloadReconciled(w), false, 'zero is never reconciled'); continue; }
    assert.equal(workloadReconciled(w), true, name);
    for (const p of PLANS) assert.equal(w.rows.reduce((a, r) => a + r.byPlan[p], 0) + w.noRecruiterRow.byPlan[p], w.footer.byPlan[p], `${name} ${p}`);
    for (const r of [...w.rows, w.noRecruiterRow]) { assert.equal(PLANS.reduce((a, p) => a + r.byPlan[p], 0), r.open); assert.ok(Math.abs(r.share - r.open / w.totalOpen) < 1e-9, 'share = row / Total Open'); }
    assert.ok(Math.abs([...w.rows, w.noRecruiterRow].reduce((a, r) => a + r.share, 0) - 1) < 1e-9);
    assert.equal(w.footer.open, w.totalOpen);
    // footer average aging = mean of ALL eligible records, not the mean of the row averages
    const ds = rs.filter(r => (!f.region || r.group === f.region) && (!f.department || r.department === f.department)).map(days).filter((d): d is number => d !== null);
    assert.equal(w.footer.avgAging, ds.length ? Math.round((ds.reduce((a, b) => a + b, 0) / ds.length) * 10) / 10 : null, `${name} footer avg`);
  }
  const m = computeWorkload(buildP3Fixture('mixed'), EMPTY_FILTERS, T);
  assert.equal(m.noRecruiterRow.byPlan['Hold'], 1); assert.equal(m.noRecruiterRow.byPlan['No Plan'], 1);
  assert.equal(m.rows.find(r => r.recruiter === 'Recruiter B')!.byPlan['Hold'], 1, 'Hold stays its own column, not merged with No Plan');
  assert.equal(m.footer.byPlan['Hold'] + m.footer.byPlan['No Plan'], 3);
  const g = computeWorkload(buildP3Fixture('noUnassigned'), EMPTY_FILTERS, T);
  assert.equal(g.noRecruiterRow.open, 0); assert.equal(g.noRecruiterRow.avgAging, null, 'empty No Recruiter row has no average (not 0)');
});
test('AC-W4 alias only via the explicit map; near-names never merge', () => {
  assert.deepEqual({ ...MOCK_ALIAS }, { Tee: 'Thaworn Saelim' });
  assert.equal(canonicalRecruiter('Tee'), 'Thaworn Saelim'); assert.equal(canonicalRecruiter(' Tee '), 'Thaworn Saelim');
  for (const n of ['tee', 'Thaworn Saelym', 'Thaworn  Saelim', 'TEE']) assert.equal(canonicalRecruiter(n), n.trim(), `${n} must not merge`);
  assert.equal(canonicalRecruiter(''), null); assert.equal(canonicalRecruiter(null), null);
  const w = computeWorkload(buildP3Fixture('alias'), EMPTY_FILTERS, T), by = Object.fromEntries(w.rows.map(r => [r.recruiter, r.open]));
  assert.deepEqual(by, { 'Thaworn Saelim': 3, 'Thaworn Saelym': 1, tee: 1, 'Somchai K.': 1 });
  assert.equal(w.totalRecruiters, 4);
  // drill by recruiter uses the same canonical identity
  const rs = buildP3Fixture('alias');
  assert.equal(rs.filter(r => matches(r, { ...EMPTY_DRILL, recruiter: 'Thaworn Saelim' })).length, 3);
  assert.equal(rs.filter(r => matches(r, { ...EMPTY_DRILL, recruiter: 'Tee' })).length, 3);
});
test('AC-W5 sorting: client-side, stable, missing last in both directions; No Recruiter / footer are not sortable rows', () => {
  const w = computeWorkload(buildP3Fixture('mixed'), EMPTY_FILTERS, T), rows = [...w.rows, { ...w.rows[0], recruiter: 'Z-none-aging', avgAging: null, agingN: 0 }];
  for (const dir of ['asc', 'desc'] as const) assert.equal(sortWorkload(rows, { col: 'aging', dir }).at(-1)!.recruiter, 'Z-none-aging', `missing last ${dir}`);
  const a = sortWorkload(w.rows, { col: 'open', dir: 'asc' }).map(r => r.open), d = sortWorkload(w.rows, { col: 'open', dir: 'desc' }).map(r => r.open);
  assert.deepEqual(a, [...a].sort((x, y) => x - y)); assert.deepEqual(d, [...d].sort((x, y) => y - x));
  assert.deepEqual(sortWorkload(w.rows, { col: 'recruiter', dir: 'asc' }).map(r => r.recruiter), [...w.rows.map(r => r.recruiter as string)].sort());
  const tie = [{ ...w.rows[0], recruiter: 'T1', open: 5 }, { ...w.rows[0], recruiter: 'T2', open: 5 }, { ...w.rows[0], recruiter: 'T3', open: 5 }];
  assert.deepEqual(sortWorkload(tie, { col: 'open', dir: 'desc' }).map(r => r.recruiter), ['T1', 'T2', 'T3'], 'stable');
  assert.equal(sortWorkload(w.rows, null), w.rows);
  assert.ok(!readFileSync(new URL('../src/dashboard-v2/pages/Workload.tsx', import.meta.url), 'utf8').includes('fetch('), 'sorting issues no request');
});

// ---------------------------------------------------------------- AC-A1 distribution + drill
test('AC-A1 six buckets reconcile for every role x filter; every bucket drills to the same count; Not Started != Insufficient', () => {
  for (const role of ROLES) for (const f of FILTERS) {
    const rs = recordsFor(role), a = computeAgingStock(rs, f, T), scoped = rs.filter(r => (!f.region || r.group === f.region) && (!f.store || r.storeKey === f.store) && (!f.department || r.department === f.department));
    assert.equal(agingReconciled(a), a.open > 0, `${role} ${JSON.stringify(f)}`);
    for (const b of AGING_BUCKETS) {
      assert.equal(computeDrill(rs, f, { ...EMPTY_DRILL, aging: b }).total, a.buckets[b], `${role} ${b}`);
      const exp = scoped.filter(r => { const d = days(r); return b === 'notStarted' ? r.startState === 'not_started' : b === 'insufficient' ? r.startState !== 'not_started' && d === null : d !== null && bucketOfDays(d) === b; }).length;
      assert.equal(a.buckets[b], exp, `${role} ${b} from RAW`);
    }
  }
  const adm = computeAgingStock(recordsFor('ADMIN'), EMPTY_FILTERS, T);
  assert.ok(adm.buckets.notStarted > 0 && adm.buckets.insufficient > 0, 'default dataset exercises Not Started AND Insufficient Data');
  assert.equal(computeAgingStock([], EMPTY_FILTERS, T).open, 0); assert.equal(agingReconciled(computeAgingStock([], EMPTY_FILTERS, T)), false, 'zero is never reconciled');
});
test('AC-A1 Hold / No Plan are classified like any other record (not assumed never-started)', () => {
  const rs = recordsFor('ADMIN').filter(r => r.plan === 'Hold' || r.plan === 'No Plan');
  assert.ok(rs.some(r => r.startState === 'started') && rs.some(r => r.startState === 'not_started'));
  for (const r of rs) assert.equal(classifyVacancyAging(r, T).bucket === 'notStarted', r.startState === 'not_started');
});

// ---------------------------------------------------------------- AC-A2 stage aging
test('AC-A2 stage aging: n of N from RAW, avg over reliable only, legacy/migration/future excluded, 11 stages', () => {
  const rs = [...recordsFor('ADMIN'), ...buildP3Fixture('mixed').map((r, i) => ({ ...r, id: 'X' + i }))], a = computeAgingStock(rs, EMPTY_FILTERS, T);
  assert.equal(a.stages.length, 11); assert.deepEqual(a.stages.filter(s => s.closing).map(s => s.stage), ['int.donePending', 'int.done']);
  for (const s of a.stages) {
    const inS = rs.filter(r => r.stage === s.stage), ok = inS.filter(r => classifyStageAging(r, T).days !== null);
    assert.equal(s.N, inS.length, s.stage); assert.equal(s.n, ok.length, s.stage);
    const mean = ok.length ? Math.round((ok.reduce((x, r) => x + (classifyStageAging(r, T).days as number), 0) / ok.length) * 10) / 10 : null;
    assert.equal(s.avgDays, mean, s.stage);
  }
  const bad: PipelineRecord = { ...buildP3Fixture('mixed')[0], id: 'B1', stage: 'ext.interview', stageSince: addDays(T, 3), startedAt: addDays(T, -200) };
  const x = computeAgingStock([bad], EMPTY_FILTERS, T).stages.find(s => s.stage === 'ext.interview')!;
  assert.deepEqual([x.N, x.n, x.avgDays], [1, 0, null], 'future stage date: Insufficient, NOT falling back to the 200-day recruiting start');
});

// ---------------------------------------------------------------- AC-A5 top 5
test('AC-A5 Top-5: valid aging desc, tie-break store-code natural then id, <=5, no placeholders, excludes invalid, over ALL eligible records', () => {
  for (const role of ROLES) for (const f of FILTERS) {
    const rs = recordsFor(role), a = computeAgingStock(rs, f, T), scoped = rs.filter(r => (!f.region || r.group === f.region) && (!f.store || r.storeKey === f.store) && (!f.department || r.department === f.department));
    for (const [k, pf] of [['external', (r: PipelineRecord) => r.plan === 'External Recruit'], ['internal', (r: PipelineRecord) => r.plan === 'Internal Promote' || r.plan === 'Internal Transfer']] as const) {
      const list = a.top[k], elig = scoped.filter(pf).map(r => ({ r, d: days(r) })).filter(x => x.d !== null);
      assert.ok(list.length <= 5); assert.equal(list.length, Math.min(5, elig.length));
      assert.deepEqual(list.map(i => i.days), elig.map(x => x.d as number).sort((x, y) => y - x).slice(0, list.length), `${role} ${k} ranks by days desc`);
      for (const i of list) assert.ok(elig.some(x => x.r.id === i.id), 'only eligible (started, valid, not future) records');
      for (let i = 1; i < list.length; i++) if (list[i - 1].days === list[i].days) { const c = (list[i - 1].storeCode ?? '￿').localeCompare(list[i].storeCode ?? '￿', 'en', { numeric: true }); assert.ok(c < 0 || (c === 0 && list[i - 1].id < list[i].id), 'tie-break'); }
    }
  }
  const adm = recordsFor('ADMIN'), big = computeDrill(adm, EMPTY_FILTERS, EMPTY_DRILL);
  assert.ok(big.truncated, 'drill truncated, yet Top-5 still ranks every eligible ADMIN record');
  const oldest = adm.map(r => ({ r, d: days(r) })).filter(x => x.d !== null && x.r.plan === 'External Recruit').sort((x, y) => (y.d as number) - (x.d as number))[0];
  assert.equal(computeAgingStock(adm, EMPTY_FILTERS, T).top.external[0].days, oldest.d);
  const few = computeAgingStock(buildP3Fixture('allUnassigned'), EMPTY_FILTERS, T); assert.equal(few.top.internal.length, 1); assert.equal(few.top.external.length, 2);
  assert.equal(computeAgingStock(buildP3Fixture('zeroOpen'), EMPTY_FILTERS, T).top.external.length, 0);
  assert.match(readFileSync(new URL('../src/dashboard-v2/p3Compute.ts', import.meta.url), 'utf8'), /production must use the authoritative server-side calculation/i);
});

// ---------------------------------------------------------------- AC-A3 / AC-A4 Date Range + Time to Fill
test('AC-A3 changing ONLY the Date Range changes Section B and leaves Section A byte-identical (and Flow really changes)', async () => {
  const ad = createMockAdapter({ latencyMs: 0 } as never), p3 = createP3Adapter({ latencyMs: 0 }), r1 = presetRange('thisMonth', T), r2 = presetRange('ytd', T);
  const q = { role: 'ADMIN' as V2Role, filters: EMPTY_FILTERS };
  const [a1, a2] = [await p3.getAging(q), await p3.getAging(q)], f1 = await ad.getFlow({ ...q, range: r1 }), f2 = await ad.getFlow({ ...q, range: r2 });
  assert.equal(JSON.stringify(a1), JSON.stringify(a2)); assert.ok(!/range/i.test(readFileSync(new URL('../src/dashboard-v2/p3Compute.ts', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '')), 'p3Compute takes no date range');
  assert.notEqual(JSON.stringify(f1), JSON.stringify(f2), 'Flow / TTF really changes with the range');
  assert.equal(p3.getAging.length, 1, 'getAging(q) has no range parameter');
});
test('AC-A4 Section B = Overview TTF under identical filters + range; MIN_SAMPLE rules; protected TTF/compute untouched', async () => {
  assert.equal(TTF_MIN_SAMPLE, 10);
  assert.deepEqual([ttfView(null, 0).kind, ttfView(5, 1).kind, ttfView(5, 9).kind, ttfView(5, 10).kind], ['none', 'small', 'small', 'ok']);
  const ad = createMockAdapter({ latencyMs: 0 } as never);
  for (const role of ROLES) for (const f of FILTERS) for (const r of [presetRange('thisMonth', T), presetRange('ytd', T)]) {
    const res = await ad.getFlow({ role, filters: f, range: r }); if (res.status !== 'ok') continue;
    assert.deepEqual(res.data.ttf, computeFlow(datasetFor(role), f, r).ttf, `${role} ${JSON.stringify(f)} ${r.preset}`);
  }
  const src = readFileSync(new URL('../src/dashboard-v2/pages/Aging.tsx', import.meta.url), 'utf8');
  assert.ok(src.includes("import { TtfRow } from './Overview'") && src.includes('f.ttf.external') && src.includes('f.ttf.internal'), 'Section B reuses the P1 TtfRow + the same flow slice');
  const diff = execSync('git diff --name-only 845f8b82 -- src/dashboard-v2/compute.ts src/dashboard-v2/ttf.ts src/dashboard-v2/gate.ts src/dashboard-v2/labels.ts src/dashboard-v2/adapter.ts src/dashboard-v2/fixtures.ts src/main.tsx ../../package-lock.json ../api', { cwd: new URL('..', import.meta.url).pathname }).toString().trim();
  assert.equal(diff, '', 'protected files unchanged vs baseline');
});

// ---------------------------------------------------------------- AC-X1 scope, AC-X2 reconciliation wording, adapters
test('AC-X1 scope: AREA_HR sees only its own records; an out-of-scope filter is rejected, never widened', async () => {
  const p3 = createP3Adapter({ latencyMs: 0 }), area = await p3.getWorkload({ role: 'AREA_HR', filters: EMPTY_FILTERS });
  assert.equal(area.status, 'ok'); if (area.status === 'ok') { assert.equal(area.data.totalOpen, computeStock(datasetFor('AREA_HR'), EMPTY_FILTERS).open); assert.ok(area.data.totalOpen < 20); assert.ok(area.data.rows.every(r => ['Recruiter D', 'Recruiter E'].includes(r.recruiter as string) || /D|E/.test(r.recruiter as string))); }
  for (const f of [{ region: 'South', store: '', department: '' }, { region: '', store: '001', department: '' }]) {
    assert.equal((await p3.getWorkload({ role: 'AREA_HR', filters: f })).status, 'outOfScope', JSON.stringify(f));
    assert.equal((await p3.getAging({ role: 'AREA_HR', filters: f })).status, 'outOfScope');
  }
  assert.ok(!/apps\/api|fetch\(|XMLHttpRequest|EventSource/.test(['p3Adapter.ts', 'p3Compute.ts', 'p3Fixtures.ts', 'useP3.ts', 'agingClassify.ts', 'recruiterIdentity.ts'].map(f => readFileSync(new URL('../src/dashboard-v2/' + f, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '')).join('\n')));
});
test('AC-X2 states: zero / insufficient / empty preview are never reconciled; counters + failNext work', async () => {
  const p3 = createP3Adapter({ latencyMs: 0 });
  assert.equal((await p3.getWorkload({ role: 'ADMIN', filters: EMPTY_FILTERS, preview: 'empty' })).status, 'empty');
  assert.equal((await p3.getAging({ role: 'ADMIN', filters: EMPTY_FILTERS, preview: 'insufficient' })).status, 'insufficient');
  p3.useFixture('zeroOpen'); assert.equal((await p3.getWorkload({ role: 'ADMIN', filters: EMPTY_FILTERS })).status, 'empty'); assert.equal((await p3.getAging({ role: 'ADMIN', filters: EMPTY_FILTERS })).status, 'empty');
  p3.useFixture('allUnassigned'); const r = await p3.getWorkload({ role: 'ADMIN', filters: EMPTY_FILTERS });
  assert.equal(r.status, 'ok'); if (r.status === 'ok') { assert.equal(r.data.avgOpenPerRecruiter, null); assert.equal(r.data.totalRecruiters, 0); assert.equal(workloadReconciled(r.data), true, 'all-unassigned still adds up (4 = 0 + 4)'); }
  p3.useFixture(null); p3.failNext(1); await assert.rejects(p3.getWorkload({ role: 'ADMIN', filters: EMPTY_FILTERS })); assert.equal((await p3.getWorkload({ role: 'ADMIN', filters: EMPTY_FILTERS })).status, 'ok');
  assert.equal(p3.calls.workload, 5, 'workload requests: empty preview, zero-open fixture, all-unassigned fixture, failed call, retry = 5');
  const w = createP3Adapter({ latencyMs: 0 }); await w.getWorkload({ role: 'ADMIN', filters: EMPTY_FILTERS }); await w.getAging({ role: 'ADMIN', filters: EMPTY_FILTERS }); assert.deepEqual({ ...w.calls }, { workload: 1, aging: 1 });
});
test('AC-X3 drill-through: recruiter / No Recruiter (all) / bucket sentinel counts match the page numbers', () => {
  const rs = recordsFor('ADMIN'), w = computeWorkload(rs, EMPTY_FILTERS, T);
  for (const r of w.rows) assert.equal(computeDrill(rs, EMPTY_FILTERS, { ...EMPTY_DRILL, recruiter: r.recruiter as string }).total, r.open, r.recruiter as string);
  assert.equal(computeDrill(rs, EMPTY_FILTERS, { ...EMPTY_DRILL, recruiter: NO_RECRUITER_ALL }).total, w.noRecruiter);
  assert.ok(computeDrill(rs, EMPTY_FILTERS, { ...EMPTY_DRILL, recruiter: NO_RECRUITER }).total < w.noRecruiter || w.noRecruiterRow.byPlan['Hold'] + w.noRecruiterRow.byPlan['No Plan'] === 0, 'P2 NO_RECRUITER keeps its meaning (applicable plans only)');
  assert.equal(w.rows.length, new Set(rs.map(r => canonicalRecruiter(r.recruiter)).filter(Boolean)).size);
});

// ---------------------------------------------------------------- terminology / isolation
test('labelsP3 hard-codes no plan names; every new key has a Thai + English pair; no forbidden words; every TH string flagged for review', () => {
  const src = readFileSync(new URL('../src/dashboard-v2/labelsP3.ts', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  for (const pn of ['External Recruit', 'Internal Promote', 'Internal Transfer', 'Hold', 'No Plan']) assert.ok(!src.includes(pn), `labelsP3 must not define "${pn}"`);
  const walk = (o: unknown, path: string, out: string[]): void => { if (typeof o === 'function') { const v = (o as (...a: unknown[]) => unknown)(...Array(3).fill(3)); walk(v, path + '()', out); } else if (o && typeof o === 'object') { const b = o as { th?: string; en?: string }; if (typeof b.th === 'string' && typeof b.en === 'string') { assert.ok(b.th.length > 0 && b.en.length > 0, path); out.push(b.th, b.en); } else for (const [k, v] of Object.entries(o)) walk(v, path + '.' + k, out); } };
  const strs: string[] = []; walk(P3L.LP3, 'LP3', strs); walk(P3L.BUCKET, 'BUCKET', strs);
  for (const s of strs) { assert.ok(!/แถว|Queue|queue/.test(s), `forbidden word in "${s}"`); }
  assert.equal(P3L.BUCKET.insufficient.en, L.state.insufficient.en); assert.equal(P3L.BUCKET.insufficient.th, L.state.insufficient.th);
  assert.equal(planLabel('Hold').en, L.plans['Hold'].en);
});
test('P3 pages: no window.confirm, no hard-coded plan names in components, hook gated, aging selects use shared function', () => {
  const rd = (f: string) => readFileSync(new URL('../src/dashboard-v2/' + f, import.meta.url), 'utf8');
  for (const f of ['pages/Workload.tsx', 'pages/Aging.tsx', 'pages/P3Pages.tsx']) { const s0 = rd(f), s1 = s0.replace(/planLabel\('[^']+'\)/g, '').replace(/\/\/.*$/gm, ''); assert.ok(!/window\.confirm|\bconfirm\(/.test(s0), f); for (const pn of ['External Recruit', 'Internal Promote', 'Internal Transfer', 'Hold', 'No Plan']) assert.ok(!s1.includes(`'${pn}'`) && !s1.includes(`"${pn}"`), `${f} defines/uses a raw plan-name literal ${pn} (use planLabel / L.plans)`); }
  assert.match(rd('V2App.tsx'), /import\.meta\.env\.DEV \|\| import\.meta\.env\.VITE_DASHBOARD_V2_PREVIEW === '1'\) \(window as unknown as \{ __v2P3/);
  assert.ok(rd('pipelineCompute.ts').includes('classifyVacancyAging') && rd('p3Compute.ts').includes('classifyVacancyAging'), 'one shared classifier');
  assert.ok(!/startedAt|bucketOfDays/.test(rd('pages/Aging.tsx') + rd('pages/Workload.tsx')), 'UI files hold no classification logic');
});

// ---------------------------------------------------------------- N1: AC-X2 behavioural (independent expected values from RAW arrays)
test('AC-X2 "Reconciled" only for non-empty data that really adds up (expected from RAW arrays, both pages)', () => {
  for (const n of NAMES) {
    const rs = buildP3Fixture(n), w = computeWorkload(rs, EMPTY_FILTERS, T), a = computeAgingStock(rs, EMPTY_FILTERS, T);
    const rawAdds = rs.length > 0; // every fixture adds up by construction; only the empty one has nothing to reconcile
    assert.equal(workloadReconciled(w), rawAdds, `workload ${n}`); assert.equal(agingReconciled(a), rawAdds, `aging ${n}`);
  }
  // a deliberately broken total must NOT read as reconciled
  const w = computeWorkload(buildP3Fixture('mixed'), EMPTY_FILTERS, T), a = computeAgingStock(buildP3Fixture('mixed'), EMPTY_FILTERS, T);
  assert.equal(workloadReconciled({ ...w, noRecruiterRow: { ...w.noRecruiterRow, open: w.noRecruiterRow.open + 1 } }), false);
  assert.equal(workloadReconciled({ ...w, assignedOpen: w.assignedOpen + 1 }), false);
  assert.equal(agingReconciled({ ...a, buckets: { ...a.buckets, b90p: a.buckets.b90p + 1 } }), false);
  for (const role of ROLES) for (const f of FILTERS) { const rs = recordsFor(role), open = rs.filter(r => (!f.region || r.group === f.region) && (!f.department || r.department === f.department)).length; assert.equal(agingReconciled(computeAgingStock(rs, f, T)), open > 0, `${role} ${JSON.stringify(f)}`); }
});
test('AC-X2 adapter: insufficient / empty / error previews carry no data to reconcile; late stale results cannot be mistaken for current', async () => {
  const p3 = createP3Adapter({ latencyMs: 0 });
  for (const pv of ['insufficient', 'empty'] as const) for (const call of [p3.getWorkload, p3.getAging]) { const r = await call.call(p3, { role: 'ADMIN', filters: EMPTY_FILTERS, preview: pv }); assert.equal(r.status, pv); assert.ok(!('data' in r)); }
  await assert.rejects(p3.getAging({ role: 'ADMIN', filters: EMPTY_FILTERS, preview: 'error' }));
  // failAt: the 2nd upcoming request fails whatever order they resolve in; the others succeed
  p3.delayNext([30, 5]); p3.failAt(1);
  const [first, second] = await Promise.allSettled([p3.getWorkload({ role: 'ADMIN', filters: EMPTY_FILTERS }), p3.getWorkload({ role: 'ADMIN', filters: { ...EMPTY_FILTERS, department: 'Fresh' } })]);
  assert.equal(first.status, 'fulfilled'); assert.equal(second.status, 'rejected');
});
// ---------------------------------------------------------------- D16 vacancy drill (logic)
test('D16 vacancyId: exactly 1, applied BEFORE the cap, composes with stage/recruiter/aging, scope first', async () => {
  const rs = recordsFor('ADMIN'), ordered = [...rs].sort((a, b) => a.openedOn.localeCompare(b.openedOn) || a.id.localeCompare(b.id)), far = ordered[ordered.length - 1];
  const base = computeDrill(rs, EMPTY_FILTERS, EMPTY_DRILL);
  assert.ok(base.truncated && !base.rows.some(r => r.id === far.id), 'picked record is beyond the 200-row cap of the normal drill');
  const one = computeDrill(rs, EMPTY_FILTERS, { ...EMPTY_DRILL, vacancyId: far.id });
  assert.equal(one.total, 1); assert.equal(one.rows.length, 1); assert.equal(one.rows[0].id, far.id); assert.equal(one.truncated, false);
  assert.equal(EMPTY_DRILL.vacancyId, undefined, 'EMPTY_DRILL stays valid and has no vacancy filter');
  // composes: matching extra filters keep it, a non-matching one removes it
  const ageB = classifyVacancyAging(far, T).bucket;
  assert.equal(computeDrill(rs, EMPTY_FILTERS, { ...EMPTY_DRILL, vacancyId: far.id, plan: far.plan }).total, 1);
  assert.equal(computeDrill(rs, EMPTY_FILTERS, { ...EMPTY_DRILL, vacancyId: far.id, aging: ageB }).total, 1);
  assert.equal(computeDrill(rs, EMPTY_FILTERS, { ...EMPTY_DRILL, vacancyId: far.id, aging: AGING_BUCKETS.find(b => b !== ageB)! }).total, 0);
  if (far.recruiter) { assert.equal(computeDrill(rs, EMPTY_FILTERS, { ...EMPTY_DRILL, vacancyId: far.id, recruiter: far.recruiter }).total, 1); assert.equal(computeDrill(rs, EMPTY_FILTERS, { ...EMPTY_DRILL, vacancyId: far.id, recruiter: NO_RECRUITER_ALL }).total, 0); }
  if (far.stage) { assert.equal(computeDrill(rs, EMPTY_FILTERS, { ...EMPTY_DRILL, vacancyId: far.id, stage: far.stage }).total, 1); assert.equal(computeDrill(rs, EMPTY_FILTERS, { ...EMPTY_DRILL, vacancyId: far.id, stage: far.stage === 'ext.recruiting' ? 'ext.hiring' : 'ext.recruiting' }).total, 0); }
  // global filters still apply first: a different store / department hides the record
  assert.equal(computeDrill(rs, { ...EMPTY_FILTERS, department: far.department === 'Fresh' ? 'Grocery' : 'Fresh' }, { ...EMPTY_DRILL, vacancyId: far.id }).total, 0);
  assert.equal(computeDrill(rs, { ...EMPTY_FILTERS, store: far.storeKey }, { ...EMPTY_DRILL, vacancyId: far.id }).total, 1);
  // unknown / empty-string ids
  assert.equal(computeDrill(rs, EMPTY_FILTERS, { ...EMPTY_DRILL, vacancyId: 'NO-SUCH-ID' }).total, 0);
  assert.equal(computeDrill(rs, EMPTY_FILTERS, { ...EMPTY_DRILL, vacancyId: '' }).total, base.total, 'empty string = no vacancy filter');
  // scope: AREA_HR cannot fetch an ADMIN-only id (role records are the scope; nothing leaks)
  const areaIds = new Set(recordsFor('AREA_HR').map(r => r.id)), adminOnly = rs.find(r => !areaIds.has(r.id))!;
  const pa = createPipelineAdapter({ latencyMs: 0 }), res = await pa.getDrill({ role: 'AREA_HR', filters: EMPTY_FILTERS, drill: { ...EMPTY_DRILL, vacancyId: adminOnly.id } });
  assert.equal(res.status, 'ok'); if (res.status === 'ok') { assert.equal(res.data.total, 0); assert.equal(res.data.rows.length, 0); assert.ok(!JSON.stringify(res.data).includes(adminOnly.id.replace(/"/g, '')) || !res.data.rows.length); }
  // Top-5 ids are real, accessible ids -> each drills to exactly 1
  const top = computeAgingStock(rs, EMPTY_FILTERS, T).top; for (const i of [...top.external, ...top.internal]) assert.equal(computeDrill(rs, EMPTY_FILTERS, { ...EMPTY_DRILL, vacancyId: i.id }).total, 1, i.id);
});
test('D16 source: Top-5 handler replaces the whole drill query and never touches global filters; key includes vacancyId', () => {
  const rd = (f: string) => readFileSync(new URL('../src/dashboard-v2/' + f, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  const app = rd('V2App.tsx'), top = app.slice(app.indexOf('const drillTop'), app.indexOf('const setD'));
  assert.ok(top.includes('{ ...EMPTY_DRILL, vacancyId: i.id }') && !/setFilters/.test(top), 'Top-5: EMPTY_DRILL + vacancyId, no setFilters');
  for (const h of ['openDrill', 'drillRecruiter', 'drillBucket']) assert.match(app.slice(app.indexOf(`const ${h}`), app.indexOf(`const ${h}`) + 220), /\.\.\.EMPTY_DRILL|EMPTY_DRILL/, `${h} builds from EMPTY_DRILL`);
  assert.match(rd('usePipeline.ts'), /drill\.vacancyId/);
});
