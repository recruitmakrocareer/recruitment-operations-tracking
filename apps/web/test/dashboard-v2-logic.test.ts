// Dashboard V2-P1 logic tests (mock fixtures, date boundaries, TTF contract, isolation). Run under several TZ values (see package.json test:v2:tz).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { addDays, bangkokDate, customRange, fmtAsOf, isoWeekday, presetRange, PRESETS, startOfWeek } from '../src/dashboard-v2/dates';
import { byGroup, collidingSubregions, computeFlow, computeStock, masterData } from '../src/dashboard-v2/compute';
import { ALL_STORES, MOCK_NOW_MS, MOCK_TODAY, datasetFor } from '../src/dashboard-v2/fixtures';
import { createMockAdapter } from '../src/dashboard-v2/adapter';
import { ttfView, TTF_MIN_SAMPLE } from '../src/dashboard-v2/ttf';
import { EMPTY_FILTERS, PLANS } from '../src/dashboard-v2/types';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const ROLES = ['ADMIN', 'AREA_HR'] as const;
const RANGE = presetRange('thisMonth', MOCK_TODAY);

test('TZ independence: mock today is Fri 11 Dec 2026 (Asia/Bangkok) whatever the process time zone', () => {
  assert.equal(MOCK_TODAY, '2026-12-11'); assert.equal(isoWeekday(MOCK_TODAY), 5);
  assert.equal(fmtAsOf(MOCK_NOW_MS, false), '11 Dec 2026, 09:00'); assert.equal(fmtAsOf(MOCK_NOW_MS, true), '11 ธ.ค. 2026, 09:00');
  assert.equal(bangkokDate(Date.UTC(2026, 11, 31, 17, 0, 0)), '2027-01-01', '17:00 UTC on 31 Dec is already 1 Jan in Bangkok');
  assert.equal(bangkokDate(Date.UTC(2026, 11, 31, 16, 59, 59)), '2026-12-31');
});
test('Date presets: week is Monday-Sunday, incomplete week is Week to Date', () => {
  const w = presetRange('thisWeek', '2026-12-11'); assert.deepEqual([w.from, w.to, w.partial], ['2026-12-07', '2026-12-11', true]);
  const full = presetRange('thisWeek', '2026-12-13'); assert.deepEqual([full.from, full.to, full.partial], ['2026-12-07', '2026-12-13', false], 'on Sunday the week is complete');
  const mon = presetRange('thisWeek', '2026-12-07'); assert.deepEqual([mon.from, mon.to], ['2026-12-07', '2026-12-07']);
  const l = presetRange('lastWeek', '2026-12-11'); assert.deepEqual([l.from, l.to, l.partial], ['2026-11-30', '2026-12-06', false]);
  assert.equal(startOfWeek('2026-12-06'), '2026-11-30'); assert.equal(isoWeekday('2026-12-06'), 7);
});
test('Date presets: month / quarter / year boundaries', () => {
  assert.deepEqual(presetRange('thisMonth', '2026-12-11'), { preset: 'thisMonth', from: '2026-12-01', to: '2026-12-11', partial: true });
  assert.deepEqual(presetRange('lastMonth', '2026-12-11'), { preset: 'lastMonth', from: '2026-11-01', to: '2026-11-30', partial: false });
  assert.deepEqual(presetRange('lastMonth', '2027-01-05'), { preset: 'lastMonth', from: '2026-12-01', to: '2026-12-31', partial: false }, 'year boundary');
  assert.deepEqual(presetRange('lastMonth', '2026-03-31'), { preset: 'lastMonth', from: '2026-02-01', to: '2026-02-28', partial: false }, 'short month');
  assert.deepEqual(presetRange('lastMonth', '2028-03-10'), { preset: 'lastMonth', from: '2028-02-01', to: '2028-02-29', partial: false }, 'leap year');
  assert.deepEqual(presetRange('thisQuarter', '2026-12-11'), { preset: 'thisQuarter', from: '2026-10-01', to: '2026-12-11', partial: true });
  assert.deepEqual(presetRange('thisQuarter', '2027-01-01'), { preset: 'thisQuarter', from: '2027-01-01', to: '2027-01-01', partial: true });
  assert.deepEqual(presetRange('ytd', '2026-12-11'), { preset: 'ytd', from: '2026-01-01', to: '2026-12-11', partial: true });
  assert.deepEqual(presetRange('ytd', '2026-12-31'), { preset: 'ytd', from: '2026-01-01', to: '2026-12-31', partial: false });
  assert.deepEqual(presetRange('today', '2026-12-11'), { preset: 'today', from: '2026-12-11', to: '2026-12-11', partial: false });
  assert.equal(addDays('2026-12-31', 1), '2027-01-01'); assert.equal(addDays('2027-03-01', -1), '2027-02-28');
});
test('Custom range: ordered whichever way it is picked; single day allowed', () => {
  assert.deepEqual(customRange('2026-12-10', '2026-12-02'), { preset: 'custom', from: '2026-12-02', to: '2026-12-10', partial: false });
  assert.deepEqual(customRange('2026-12-02', '2026-12-02'), { preset: 'custom', from: '2026-12-02', to: '2026-12-02', partial: false });
});

for (const role of ROLES) {
  const ds = datasetFor(role), master = masterData(ds);
  test(`[${role}] Open by Plan sums to Open; Open by Region (composite key and group aggregation) sums to Open`, () => {
    const s = computeStock(ds, EMPTY_FILTERS);
    assert.equal(sum(PLANS.map(p => s.byPlan[p])), s.open);
    assert.equal(sum(s.byRegion.map(r => r.count)), s.open);
    assert.equal(sum(byGroup(s.byRegion).map(r => r.count)), s.open);
    assert.equal(new Set(s.byRegion.map(r => `${r.group}|${r.subregion}`)).size, s.byRegion.length, 'composite keys are unique');
  });
  test(`[${role}] Internal Placement = Promote + Transfer; Net Movement = Newly Opened - Closed (every preset)`, () => {
    for (const pr of PRESETS.filter(x => x !== 'custom')) {
      const f = computeFlow(ds, EMPTY_FILTERS, presetRange(pr, MOCK_TODAY));
      assert.equal(f.placement.internal, f.placement.promote + f.placement.transfer, pr);
      assert.equal(f.netMovement, f.newlyOpened - f.closed, pr);
    }
  });
  test(`[${role}] Assigned + Unassigned = applicable Open (mock); Budget HC != Vacancy records`, () => {
    const s = computeStock(ds, EMPTY_FILTERS);
    assert.equal(s.assigned + s.unassigned, s.byPlan['External Recruit'] + s.byPlan['Internal Promote'] + s.byPlan['Internal Transfer']);
    assert.notEqual(s.budgetHc, s.open); assert.ok(s.vacancyHcBudgeted <= s.open);
    assert.equal(s.vacancyRate, s.vacancyHcBudgeted / s.budgetHc, 'rate uses the budgeted-HC numerator / budget HC, not open records');
  });
  test(`[${role}] Stock is identical across ALL Date Range presets (Flow is the only thing a range may change)`, () => {
    const base = JSON.stringify(computeStock(ds, EMPTY_FILTERS));
    for (const pr of PRESETS.filter(x => x !== 'custom')) { presetRange(pr, MOCK_TODAY); assert.equal(JSON.stringify(computeStock(ds, EMPTY_FILTERS)), base, pr); }
    assert.equal(computeStock.length, 2, 'computeStock has no date-range parameter');
  });
  test(`[${role}] Region filter: a group filter reconciles inside the dataset; stores/regions are dynamic`, () => {
    for (const g of master.regions) { const s = computeStock(ds, { ...EMPTY_FILTERS, region: g }); assert.equal(sum(s.byRegion.map(r => r.count)), s.open); assert.equal(sum(PLANS.map(p => s.byPlan[p])), s.open); }
    const all = computeStock(ds, EMPTY_FILTERS); assert.equal(sum(master.regions.map(g => computeStock(ds, { ...EMPTY_FILTERS, region: g }).open)), all.open);
    assert.equal(sum(master.regions.map(g => computeStock(ds, { ...EMPTY_FILTERS, region: g }).budgetHc)), all.budgetHc);
    for (const d of master.departments) assert.ok(computeStock(ds, { ...EMPTY_FILTERS, department: d }).open <= all.open);
  });
}

test('ADMIN dataset: Budget HC 3,008 / Open 269 / plan split; real structure 171 stores, 6 groups, 14 subregion names, 16 pairs', () => {
  const ds = datasetFor('ADMIN'), s = computeStock(ds, EMPTY_FILTERS), m = masterData(ds);
  assert.equal(s.budgetHc, 3008); assert.equal(s.open, 269);
  assert.deepEqual(PLANS.map(p => s.byPlan[p]), [169, 66, 13, 16, 5]);
  assert.equal(ALL_STORES.length, 171); assert.equal(m.regions.length, 6); assert.equal(new Set(m.regionPairs.map(p => p.subregion)).size, 14); assert.equal(m.regionPairs.length, 16);
  assert.ok(s.byRegion.some(r => r.subregion === 'Happitat (Forestias-Bangna)'), 'single-store subregion is not dropped');
  assert.deepEqual([...collidingSubregions(m.regionPairs)].sort(), ['North Central', 'West Central']);
  assert.equal(s.byRegion.filter(r => r.subregion === 'North Central').length, 2, 'colliding names stay two separate composite keys');
});
test('AREA_HR dataset: its own smaller numbers, own recruiters, not derived from ADMIN', () => {
  const a = datasetFor('AREA_HR'), s = computeStock(a, EMPTY_FILTERS), adm = computeStock(datasetFor('ADMIN'), EMPTY_FILTERS);
  assert.equal(s.open, 7); assert.ok(s.budgetHc < adm.budgetHc); assert.equal(sum(PLANS.map(p => s.byPlan[p])), 7);
  assert.deepEqual(a.recruiters, ['Recruiter D', 'Recruiter E']); assert.ok(a.stores.every(x => x.group === 'North'));
  assert.ok(!datasetFor('ADMIN').recruiters.some(r => a.recruiters.includes(r)));
});
test('Fixtures are deterministic (same seed, same data) and the fixed clock is used', () => {
  const again = JSON.stringify(computeStock(datasetFor('ADMIN'), EMPTY_FILTERS)); assert.equal(again, JSON.stringify(computeStock(datasetFor('ADMIN'), EMPTY_FILTERS)));
  const src = readFileSync(new URL('../src/dashboard-v2/fixtures.ts', import.meta.url), 'utf8'); assert.ok(!/Math\.random|Date\.now|new Date\(\)/.test(src.replace(/\/\/.*$/gm, '')));
});
test('Edge fixtures: Placement > Closed in a period; zero / small / enough TTF samples; empty scope; missing data is never 0', () => {
  const ds = datasetFor('ADMIN');
  const week = computeFlow(ds, EMPTY_FILTERS, presetRange('thisWeek', MOCK_TODAY));
  assert.ok(week.placement.external + week.placement.internal > week.closed, `Placement ${week.placement.external + week.placement.internal} > Closed ${week.closed}`);
  const today = computeFlow(ds, EMPTY_FILTERS, presetRange('today', MOCK_TODAY));
  assert.equal(today.ttf.external.n, 0); assert.equal(today.ttf.internal.n, 0); assert.ok(today.newlyOpened >= 1);
  assert.ok(week.ttf.external.n >= 1 && week.ttf.external.n < TTF_MIN_SAMPLE, 'small external sample this week'); assert.equal(week.ttf.internal.n, 0);
  const month = computeFlow(ds, EMPTY_FILTERS, RANGE); assert.ok(month.ttf.external.n >= TTF_MIN_SAMPLE, 'external >= 10 this month');
  const ytd = computeFlow(ds, EMPTY_FILTERS, presetRange('ytd', MOCK_TODAY)); assert.ok(ytd.ttf.internal.n >= TTF_MIN_SAMPLE);
  assert.ok(week.placement.awaiting >= 1, 'closed placements awaiting a confirmed start-work event exist');
  const none = datasetFor('EMPTY'); assert.equal(computeStock(none, EMPTY_FILTERS).open, 0); assert.equal(computeStock(none, EMPTY_FILTERS).vacancyRate, null, 'no budget -> rate is null, not 0');
  const smallInternal = datasetFor('AREA_HR'); const sm = computeFlow(smallInternal, EMPTY_FILTERS, presetRange('thisQuarter', MOCK_TODAY)); assert.ok(sm.ttf.internal.n < TTF_MIN_SAMPLE);
});
test('TTF contract (mirrors V1 TTF_MIN_SAMPLE = 10): 0 -> not enough data; 1-9 -> value + small-sample warning; >= 10 -> value', () => {
  assert.equal(TTF_MIN_SAMPLE, 10);
  for (const g of ['External', 'Internal']) {
    assert.deepEqual(ttfView(null, 0), { kind: 'none', avgDays: null, n: 0 }, `${g}: 0 cycles`);
    assert.deepEqual(ttfView(0, 0), { kind: 'none', avgDays: null, n: 0 }, `${g}: 0 is never shown as 0 days`);
    assert.deepEqual(ttfView(31.5, 1), { kind: 'small', avgDays: 31.5, n: 1 }); assert.deepEqual(ttfView(40, 9), { kind: 'small', avgDays: 40, n: 9 });
    assert.deepEqual(ttfView(40, 10), { kind: 'ok', avgDays: 40, n: 10 }); assert.deepEqual(ttfView(40, 250), { kind: 'ok', avgDays: 40, n: 250 });
  }
});
test('Isolation: V2 sources never fetch / open streams / import api, and V1 dashboard files are not imported by name-mutation', () => {
  const root = new URL('../src/dashboard-v2/', import.meta.url).pathname; const files: string[] = [];
  const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(f) && files.push(p); } }; walk(root);
  assert.ok(files.length > 5);
  for (const f of files) {
    const src = readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/\bfetch\s*\(|XMLHttpRequest|EventSource|WebSocket|sendBeacon|['"`]\/api\//.test(src), `${f}: no network access`);
    assert.ok(!/from\s+['"][^'"]*apps\/api|from\s+['"](\.\.\/)+api\//.test(src), `${f}: no apps/api import`);
    assert.ok(!/from\s+['"]@\/(api|dashboard)(\/|['"])|from\s+['"]\.\.\/(api|dashboard)\//.test(src), `${f}: V1 api / dashboard modules are not imported`);
  }
});
test('Mock adapter: contract shape, errors only when told to, Retry (second call) succeeds', async () => {
  const a = createMockAdapter({ latencyMs: 0 });
  const stock = await a.getStock({ role: 'ADMIN', filters: EMPTY_FILTERS }); assert.equal(stock.status, 'ok');
  a.failNext(1); await assert.rejects(a.getStock({ role: 'ADMIN', filters: EMPTY_FILTERS }));
  assert.equal((await a.getStock({ role: 'ADMIN', filters: EMPTY_FILTERS })).status, 'ok', 'retry works');
  await assert.rejects(a.getFlow({ role: 'ADMIN', filters: EMPTY_FILTERS, range: RANGE, preview: 'error' }));
  assert.equal((await a.getFlow({ role: 'ADMIN', filters: EMPTY_FILTERS, range: RANGE, preview: 'empty' })).status, 'empty');
  assert.equal((await a.getFlow({ role: 'ADMIN', filters: EMPTY_FILTERS, range: RANGE, preview: 'insufficient' })).status, 'insufficient');
  assert.equal((await a.getStock({ role: 'ADMIN', filters: { region: 'No Such Region', store: '', department: '' } })).status, 'empty', 'empty scoped dataset');
});
import { wantsV2 } from '../src/dashboard-v2/gate';
test('Entry gate: V2 only with the explicit flag AND (dev server OR preview build flag); never by default', () => {
  assert.equal(wantsV2('', '', { DEV: true }), false); assert.equal(wantsV2('?ui=v2', '', { DEV: false }), false, 'production build: flag alone is not enough');
  assert.equal(wantsV2('?ui=v2', '', { DEV: true }), true); assert.equal(wantsV2('', '#/dashboard-v2', { DEV: true }), true);
  assert.equal(wantsV2('?ui=v2', '', { DEV: false, VITE_DASHBOARD_V2_PREVIEW: '1' }), true); assert.equal(wantsV2('?ui=v1', '', { DEV: true }), false);
  assert.equal(wantsV2('?ui=v2', '', { DEV: false, VITE_DASHBOARD_V2_PREVIEW: '0' }), false);
});

import { L } from '../src/dashboard-v2/labels';
test('Bank-approved Thai labels (V2 localization module only)', () => {
  const th = (b: { th: string }) => b.th;
  assert.deepEqual(['overview', 'pipeline', 'drill', 'position', 'aging', 'workload', 'trend', 'quality'].map(k => th(L.pages[k])), ['ภาพรวม', 'ความคืบหน้าการสรรหา', 'รายละเอียดตำแหน่งงาน', 'วิเคราะห์รายตำแหน่ง', 'ระยะเวลาตำแหน่งว่าง', 'ภาระงานสรรหา', 'แนวโน้มการสรรหา', 'คุณภาพข้อมูล']);
  assert.deepEqual([L.secA.title, L.secB.title, L.cards.budget, L.cards.open, L.cards.rate, L.cards.opened, L.cards.closed, L.cards.net, L.cards.placement, L.cards.ttf, L.ttf.small, L.state.insufficient, L.range.presets.thisQuarter, L.range.presets.ytd].map(th),
    ['สถานะตำแหน่งว่างปัจจุบัน', 'ผลการสรรหา', 'กรอบอัตรากำลัง', 'ตำแหน่งว่าง', 'อัตราตำแหน่งว่าง', 'ตำแหน่งเปิดใหม่', 'ตำแหน่งที่ปิดแล้ว', 'การเปลี่ยนแปลงสุทธิ', 'การเติมตำแหน่งสำเร็จ', 'ระยะเวลาสรรหา', 'จำนวนข้อมูลตัวอย่างน้อย', 'ข้อมูลไม่เพียงพอ', 'ไตรมาสนี้', 'ตั้งแต่ต้นปี']);
  assert.equal(L.cards.net.en, 'Net Vacancy Movement'); assert.equal(L.net.up.en, 'Backlog increasing'); assert.equal(L.net.down.en, 'Backlog decreasing'); assert.equal(L.net.zero.en, 'No net change');
});
