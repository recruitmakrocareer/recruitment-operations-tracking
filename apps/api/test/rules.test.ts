import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FULFILLMENT_PLANS, allowedStatuses, defaultStatus, dqIssues, isActiveStatus, isDoneStatus, isInternalDone, normalizeLegacyVacancy, statusGroup, type VacancyRules } from '../src/rules.ts';

// tiny CSV reader (seed files are simple; quoted fields handled)
function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = []; let cur: string[] = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { cur.push(f); f = ''; }
    else if (c === '\n') { cur.push(f.replace(/\r$/, '')); rows.push(cur); cur = []; f = ''; }
    else f += c;
  }
  if (f || cur.length) { cur.push(f); rows.push(cur); }
  const [h, ...b] = rows; return b.filter(r => r.length === h.length).map(r => Object.fromEntries(h.map((k, i) => [k, r[i]])));
}
const nz = (s: string) => (s === '' ? null : s);
const seed = parseCsv(readFileSync(new URL('../../../db/seed/vacancy.csv', import.meta.url), 'utf8'));
const toRules = (r: Record<string, string>): VacancyRules => ({
  headcount: Number(r.headcount), fulfillment_plan: nz(r.fulfillment_plan), internal_status: nz(r.internal_status), recruitment_status: nz(r.recruitment_status),
});

test('seed has 322 rows', () => assert.equal(seed.length, 322));

test('plans: exactly 4 in lookup.csv (no Cancel / Parallel), Hold status listed', () => {
  const lk = parseCsv(readFileSync(new URL('../../../db/seed/lookup.csv', import.meta.url), 'utf8'));
  assert.deepEqual(lk.filter(r => r.domain === 'fulfillment_plan').map(r => r.code), [...FULFILLMENT_PLANS]);
  assert.ok(lk.some(r => r.domain === 'hold_status' && r.code === 'Hold'));
});

test('dq: blank plan (open only), internal without Promote/Transfer status', () => {
  const base: VacancyRules = { headcount: 1, fulfillment_plan: null, internal_status: null, recruitment_status: null };
  assert.deepEqual(dqIssues(base).map(i => i.code), ['NO_PLAN']);
  assert.deepEqual(dqIssues({ ...base, is_open: true }).map(i => i.code), ['NO_PLAN']);
  assert.deepEqual(dqIssues({ ...base, is_open: false }), [], 'a closed row without plan is not a DQ problem');
  assert.ok(dqIssues({ ...base, fulfillment_plan: 'Internal Promote' }).some(i => i.code === 'INT_STATUS'));
  // Internal with a status (In Progress / Done) is fine; closed rows never warn, whatever the plan
  for (const [plan, st] of [['Internal Transfer', 'In Progress'], ['Internal Transfer', 'Transfer Done'], ['Internal Promote', 'Promote Done']])
    assert.deepEqual(dqIssues({ ...base, fulfillment_plan: plan, recruitment_status: st }), [], `${plan}/${st}`);
  assert.deepEqual(dqIssues({ ...base, fulfillment_plan: 'Internal Transfer', recruitment_status: 'Transfer Done', is_open: false }), []);
  assert.deepEqual(dqIssues({ ...base, fulfillment_plan: 'Internal Transfer', is_open: false }), [], 'closed Internal row: no INT_STATUS');
  // External Recruit without a status is a DQ issue (open only); with any allowed status it is fine
  assert.deepEqual(dqIssues({ ...base, fulfillment_plan: 'External Recruit' }).map(i => i.code), ['EXT_STATUS']);
  assert.deepEqual(dqIssues({ ...base, fulfillment_plan: 'External Recruit', is_open: false }), [], 'closed External row: no warning');
  assert.deepEqual(dqIssues({ ...base, fulfillment_plan: 'External Recruit', recruitment_status: 'Recruiting' }), []);
  assert.deepEqual(dqIssues({ ...base, headcount: 0, fulfillment_plan: 'Hold', recruitment_status: 'Hiring', is_open: false }), [], 'closed: no warnings at all');
  assert.ok(dqIssues({ ...base, headcount: 0, fulfillment_plan: 'Hold' }).some(i => i.code === 'HEADCOUNT'));
});

test('status groups, allowed statuses and defaults follow the plan', () => {
  assert.equal(statusGroup('External Recruit'), 'external');
  assert.equal(statusGroup('Internal Promote'), 'internal'); assert.equal(statusGroup('Internal Transfer'), 'internal');
  assert.equal(statusGroup('Hold'), 'hold');
  for (const none of ['Parallel Search', 'Cancel / No Replacement', null]) { assert.equal(statusGroup(none), 'none'); assert.deepEqual(allowedStatuses(none), []); }
  assert.deepEqual(allowedStatuses('Hold'), ['Hold']);
  assert.deepEqual(allowedStatuses('Internal Promote'), ['In Progress', 'Promote Done']);
  assert.deepEqual(allowedStatuses('Internal Transfer'), ['In Progress', 'Transfer Done']);
  assert.ok(allowedStatuses('External Recruit').includes('Review CV'));
  assert.deepEqual(['External Recruit', 'Internal Promote', 'Internal Transfer', 'Hold', null].map(defaultStatus), ['Recruiting', 'In Progress', 'In Progress', 'Hold', null]);
  assert.ok(isDoneStatus('Closed') && isDoneStatus('Promote Done') && isDoneStatus('Transfer Done') && !isDoneStatus('Hiring'));
  assert.ok(isInternalDone('Promote Done') && isInternalDone('Transfer Done') && !isInternalDone('Closed') && !isInternalDone('In Progress'));
  assert.ok(isActiveStatus('In Progress') && isActiveStatus('Recruiting') && !isActiveStatus('Hold') && !isActiveStatus('Closed') && !isActiveStatus(null));
});

test('dq: status that does not match the plan', () => {
  const base: VacancyRules = { headcount: 1, fulfillment_plan: 'Hold', internal_status: null, recruitment_status: 'Hiring' };
  assert.ok(dqIssues(base).some(i => i.code === 'STATUS_MISMATCH'));
  assert.ok(!dqIssues({ ...base, recruitment_status: 'Hold' }).some(i => i.code === 'STATUS_MISMATCH'));
  assert.ok(dqIssues({ ...base, fulfillment_plan: 'Internal Promote', internal_status: 'Approved', recruitment_status: 'Transfer Done' }).some(i => i.code === 'STATUS_MISMATCH'));
  assert.ok(!dqIssues({ ...base, fulfillment_plan: 'Internal Transfer', internal_status: 'Approved', recruitment_status: 'Transfer Done' }).some(i => i.code === 'STATUS_MISMATCH'));
  assert.ok(dqIssues({ ...base, fulfillment_plan: 'Parallel Search', recruitment_status: 'Review CV' }).some(i => i.code === 'STATUS_MISMATCH'), 'retired plan has no valid status');
  assert.ok(!dqIssues({ ...base, recruitment_status: null }).some(i => i.code === 'STATUS_MISMATCH'));
});

test('seed normalisation (V015 mapping): external + internal + hold + no plan + closed = 322', () => {
  const c = { external: 0, internal: 0, hold: 0, noPlan: 0, closed: 0 };
  for (const r of seed) {
    const n = normalizeLegacyVacancy(nz(r.fulfillment_plan), nz(r.recruitment_status));
    assert.ok(!['Parallel Search', 'Cancel / No Replacement'].includes(n.plan ?? ''), 'retired plans never survive');
    const dq = dqIssues({ headcount: 1, fulfillment_plan: n.plan, internal_status: nz(r.internal_status), recruitment_status: n.status, is_open: !n.closed });
    assert.ok(!dq.some(i => i.code === 'STATUS_MISMATCH' || i.code === 'NO_PLAN' && n.closed), `${r.source_key}: ${JSON.stringify(dq)}`);
    if (n.closed) { c.closed++; assert.equal(n.plan, null); continue; }
    switch (statusGroup(n.plan)) {
      case 'external': c.external++; break;
      case 'internal': c.internal++; assert.equal(n.status, 'In Progress'); break;
      case 'hold': c.hold++; assert.equal(n.status, 'Hold'); break;
      default: c.noPlan++;
    }
  }
  assert.deepEqual(c, { external: 167, internal: 82, hold: 16, noPlan: 6, closed: 51 });
  assert.equal(c.external + c.internal + c.hold + c.noPlan + c.closed, 322);
  // Parallel Search keeps its TA status (Recruiting) as External Recruit
  assert.deepEqual(normalizeLegacyVacancy('Parallel Search', 'Recruiting'), { plan: 'External Recruit', status: 'Recruiting', closed: false });
  assert.deepEqual(normalizeLegacyVacancy('Cancel / No Replacement', null), { plan: null, status: null, closed: true });
});

// ---- wording (apps/web/src/labels.ts is the single place for shared user-visible text) ----
import { readdirSync } from 'node:fs';
const webSrc = new URL('../../web/src/', import.meta.url);
const webFiles = readdirSync(webSrc).filter(f => /\.(tsx?|css)$/.test(f));

test('web wording: no "แถว" and no "Queue" anywhere in the web sources', () => {
  for (const f of webFiles) {
    const text = readFileSync(new URL(f, webSrc), 'utf8');
    assert.ok(!text.includes('แถว'), `${f} contains "แถว"`);
    assert.ok(!/queue/i.test(text), `${f} contains "Queue"`);
  }
});

test('labels.ts: every plan / status has a Thai text identical to the lookup.csv label ("EN · ไทย")', () => {
  const labels = readFileSync(new URL('labels.ts', webSrc), 'utf8');
  const th: Record<string, string> = {};
  for (const m of labels.matchAll(/^\s*'([^']+)':\s*'([^']+)',?\s*$/gm)) th[m[1]] = m[2];
  const lk = parseCsv(readFileSync(new URL('../../../db/seed/lookup.csv', import.meta.url), 'utf8'));
  const codes = lk.filter(r => ['fulfillment_plan', 'recruitment_status', 'internal_progress', 'hold_status'].includes(r.domain));
  assert.ok(codes.length >= 13);
  for (const r of codes) { assert.ok(th[r.code], `labels.ts has no Thai text for ${r.code}`); assert.equal(r.label, `${r.code} · ${th[r.code]}`, r.code); }
  assert.ok(labels.includes("progress: p('สถานะความคืบหน้า (Progress Status)', 'Progress Status')"));
  assert.ok(!labels.includes('Recruitment Status'));
});

test('store.csv: every store has a regional_group; 175 / 176 fixed', () => {
  const st = parseCsv(readFileSync(new URL('../../../db/seed/store.csv', import.meta.url), 'utf8'));
  assert.ok(st.length > 100);
  assert.deepEqual(st.filter(r => !r.regional_group?.trim()).map(r => r.store_code), []);
  const by = (c: string) => st.find(r => r.store_code === c)!;
  assert.equal(by('176').regional_group, 'South'); assert.equal(by('176').subregion, by('174').subregion);
  assert.equal(by('175').regional_group, 'BKK and Greater'); assert.equal(by('175').subregion, 'Happitat (Forestias-Bangna)');
});
