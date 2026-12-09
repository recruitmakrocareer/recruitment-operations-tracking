import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { queueGroup, dqIssues, isCriticalExposure, type VacancyRules } from '../src/rules.ts';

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
  headcount: Number(r.headcount), vacancy_confirmed: nz(r.vacancy_confirmed), fulfillment_plan: nz(r.fulfillment_plan),
  current_coverage: nz(r.current_coverage), internal_status: nz(r.internal_status), internal_decision_date: nz(r.internal_decision_date),
  hiring_priority: nz(r.hiring_priority), external_required: nz(r.external_required),
});

test('seed has 322 rows', () => assert.equal(seed.length, 322));

test('queueGroup matches the cleaned Excel for every seed row', () => {
  const bad = seed.filter(r => queueGroup(toRules(r)) !== expected[r.source_key]);
  assert.equal(bad.length, 0, `mismatch: ${bad.map(b => b.source_key).join(',')}`);
});

test('queue counts equal Excel dashboard of 27 Oct 2026', () => {
  const c: Record<string, number> = {};
  for (const r of seed) { const g = queueGroup(toRules(r)); c[g] = (c[g] ?? 0) + 1; }
  assert.deepEqual(c, { TA: 157, INT: 92, CLOSED: 51, HOLD: 16, PENDING: 5, UNCLASS: 1 });
});

test('critical exposure = 50', () => assert.equal(seed.filter(r => isCriticalExposure(toRules(r))).length, 50));

test('dq: confirmed unanswered, hold priority, internal without date', () => {
  const base: VacancyRules = { headcount: 1, vacancy_confirmed: null, fulfillment_plan: null, current_coverage: null, internal_status: null, internal_decision_date: null, hiring_priority: null, external_required: null };
  assert.deepEqual(dqIssues(base).map(i => i.code), ['NO_CONFIRM']);
  assert.ok(dqIssues({ ...base, vacancy_confirmed: 'Yes', fulfillment_plan: 'Hold', hiring_priority: 'Normal' }).some(i => i.code === 'HOLD_PRIORITY'));
  assert.ok(dqIssues({ ...base, vacancy_confirmed: 'Yes', fulfillment_plan: 'Internal Promote', internal_status: 'Under Assessment' }).some(i => i.code === 'INT_NO_DATE'));
  assert.ok(dqIssues({ ...base, headcount: 0, vacancy_confirmed: 'No' }).some(i => i.code === 'HEADCOUNT'));
});
