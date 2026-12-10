import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canVoid, parseSnapshot, snapshotText } from '../src/voidCycle.ts';

test('snapshotText <-> parseSnapshot round trip (what a void restores)', () => {
  const s = { plan: 'External Recruit', status: 'Interview', recruiter: 'Somchai J', headcount: 2, startDate: '2026-07-01' };
  assert.deepEqual(parseSnapshot(snapshotText(s)), s);
  assert.deepEqual(parseSnapshot(snapshotText({ plan: null, status: null, recruiter: null, headcount: null, startDate: null })), { plan: null, status: null, recruiter: null, headcount: null, startDate: null });
});
test('parseSnapshot reads the older REOPEN audit text (plan / status / recruiter only) and survives garbage', () => {
  assert.deepEqual(parseSnapshot('แผนการเติมอัตรา=Hold; สถานะ=Hold; Recruiter=-'), { plan: 'Hold', status: 'Hold', recruiter: null, headcount: null, startDate: null });
  assert.deepEqual(parseSnapshot(null), { plan: null, status: null, recruiter: null, headcount: null, startDate: null });
  assert.equal(parseSnapshot('HC=abc').headcount, null);
});
test('canVoid: HR_STORE, AREA_HR, TA, ADMIN yes; EXEC no', () => {
  for (const r of ['HR_STORE', 'AREA_HR', 'TA', 'ADMIN']) assert.equal(canVoid(r), true, r);
  for (const r of ['EXEC', '', 'X']) assert.equal(canVoid(r), false, r);
});
