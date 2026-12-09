import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { allowedStatuses, dqIssues, isDoneStatus, queueGroup, statusGroup, type VacancyRules } from '../src/rules.ts';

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
const expected = Object.fromEntries(parseCsv(readFileSync(new URL('../../../db/seed/expected_queue_group.csv', import.meta.url), 'utf8')).map(r => [r.source_key ?? r.Source_Key ?? Object.values(r)[0], Object.values(r)[1]]));
const toRules = (r: Record<string, string>): VacancyRules => ({
  headcount: Number(r.headcount), fulfillment_plan: nz(r.fulfillment_plan), internal_status: nz(r.internal_status), recruitment_status: nz(r.recruitment_status),
});

test('seed has 322 rows', () => assert.equal(seed.length, 322));

test('queueGroup matches expected_queue_group.csv for every seed row', () => {
  const bad = seed.filter(r => queueGroup(toRules(r)) !== expected[r.source_key]);
  assert.equal(bad.length, 0, `mismatch: ${bad.map(b => b.source_key).join(',')}`);
});

test('queue counts (plan-based; closed = Cancel / No Replacement, blank plan = PENDING)', () => {
  const c: Record<string, number> = {};
  for (const r of seed) { const g = queueGroup(toRules(r)); c[g] = (c[g] ?? 0) + 1; }
  assert.deepEqual(c, { TA: 167, INT: 82, CLOSED: 51, HOLD: 16, PENDING: 6 });
});

test('Parallel Search routes to TA; blank plan is PENDING; Cancel is CLOSED', () => {
  assert.equal(queueGroup({ fulfillment_plan: 'Parallel Search' }), 'TA');
  assert.equal(queueGroup({ fulfillment_plan: null }), 'PENDING');
  assert.equal(queueGroup({ fulfillment_plan: 'Cancel / No Replacement' }), 'CLOSED');
});

test('dq: blank plan, internal without Promote/Transfer status', () => {
  const base: VacancyRules = { headcount: 1, fulfillment_plan: null, internal_status: null, recruitment_status: null };
  assert.deepEqual(dqIssues(base).map(i => i.code), ['NO_PLAN']);
  assert.ok(dqIssues({ ...base, fulfillment_plan: 'Internal Promote' }).some(i => i.code === 'INT_STATUS'));
  assert.ok(dqIssues({ ...base, fulfillment_plan: 'Internal Transfer', internal_status: 'No Candidate' }).some(i => i.code === 'INT_NO_CAND'));
  assert.deepEqual(dqIssues({ ...base, fulfillment_plan: 'Cancel / No Replacement' }), []);
  assert.ok(dqIssues({ ...base, headcount: 0, fulfillment_plan: 'Hold' }).some(i => i.code === 'HEADCOUNT'));
});

test('status groups and allowed statuses follow the plan', () => {
  assert.equal(statusGroup('External Recruit'), 'external'); assert.equal(statusGroup('Parallel Search'), 'external');
  assert.equal(statusGroup('Internal Promote'), 'internal'); assert.equal(statusGroup('Internal Transfer'), 'internal');
  for (const none of ['Hold', 'Cancel / No Replacement', null]) { assert.equal(statusGroup(none), 'none'); assert.deepEqual(allowedStatuses(none), []); }
  assert.deepEqual(allowedStatuses('Internal Promote'), ['In Progress', 'Promote Done']);
  assert.deepEqual(allowedStatuses('Internal Transfer'), ['In Progress', 'Transfer Done']);
  assert.ok(allowedStatuses('External Recruit').includes('Review CV'));
  assert.ok(isDoneStatus('Closed') && isDoneStatus('Promote Done') && isDoneStatus('Transfer Done') && !isDoneStatus('Hiring'));
});

test('dq: status that does not match the plan (e.g. Cancel + Hiring)', () => {
  const base: VacancyRules = { headcount: 1, fulfillment_plan: 'Cancel / No Replacement', internal_status: null, recruitment_status: 'Hiring' };
  assert.ok(dqIssues(base).some(i => i.code === 'STATUS_MISMATCH'));
  assert.ok(dqIssues({ ...base, fulfillment_plan: 'Internal Promote', internal_status: 'Approved', recruitment_status: 'Transfer Done' }).some(i => i.code === 'STATUS_MISMATCH'));
  assert.ok(!dqIssues({ ...base, fulfillment_plan: 'Internal Transfer', internal_status: 'Approved', recruitment_status: 'Transfer Done' }).some(i => i.code === 'STATUS_MISMATCH'));
  assert.ok(!dqIssues({ ...base, fulfillment_plan: 'Parallel Search', recruitment_status: 'Review CV' }).some(i => i.code === 'STATUS_MISMATCH'));
  assert.ok(!dqIssues({ ...base, recruitment_status: null }).some(i => i.code === 'STATUS_MISMATCH'));
});

test('seed rows never carry a status that mismatches the plan', () => {
  assert.equal(seed.filter(r => dqIssues(toRules(r)).some(i => i.code === 'STATUS_MISMATCH')).length, 0);
});
