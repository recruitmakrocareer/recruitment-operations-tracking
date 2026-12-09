import { test } from 'node:test';
import assert from 'node:assert/strict';
import { textProblem } from '../src/validate.ts';

test('rejects too short / no letters / repeated / keyboard mash', () => {
  for (const bad of ['', ' a ', 'ก', 'aa', 'กกกก', 'นน', 'หกกหก', 'sdasd', 'asdfgh', 'qwerty', 'ฟหกดฟหก', '12', '--', 'ababab'])
    assert.ok(textProblem(bad, 'ชื่อ'), `should reject ${JSON.stringify(bad)}`);
  assert.equal(textProblem(undefined, 'ชื่อ') !== null, true);
});

test('accepts real names and notes', () => {
  for (const ok of ['สมชาย ใจดี', 'Bank T', 'John Smith', 'Anna', 'รอ GM Approve', 'ตามผู้สมัครแล้ว 2 คน', 'ok'])
    assert.equal(textProblem(ok, 'ชื่อ'), null, `should accept ${ok}`);
});
