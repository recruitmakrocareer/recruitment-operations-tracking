import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ERROR_CODES, Problems, clip, detail, isErrorCode, noteFault, noteFaultFor, outOfBudgetBody, single, textFault } from '../src/errors.ts';

describe('errors: Problems keeps errors[] and error_details[] paired', () => {
  it('same length and order; body keeps the old keys', () => {
    const p = new Problems().add('a', detail('field_required', 'department')).add('b', detail('date_invalid', 'requested_start_date'));
    assert.deepEqual(p.errors, ['a', 'b']);
    assert.deepEqual(p.error_details.map(d => d.code), ['field_required', 'date_invalid']);
    const b = p.body({ message: 'a' }) as any;
    assert.equal(b.error, 'validation'); assert.equal(b.message, 'a'); assert.equal(b.errors.length, b.error_details.length);
  });
  it('addAll appends in order', () => {
    const a = new Problems().add('1', detail('field_required', 'x')); const b = new Problems().add('2', detail('pick_one'));
    a.addAll(b); assert.deepEqual(a.errors, ['1', '2']); assert.deepEqual(a.error_details.map(d => d.code), ['field_required', 'pick_one']); assert.equal(a.length, 2);
  });
  it('single / outOfBudgetBody carry one detail and keep message + errors[]', () => {
    const s = single('m', detail('text_too_long', 'note', { max: 300 }));
    assert.deepEqual(s, { error: 'validation', message: 'm', errors: ['m'], error_details: [{ code: 'text_too_long', field: 'note', params: { max: 300 } }] });
    const o = outOfBudgetBody('over');
    assert.equal(o.error, 'out_of_budget'); assert.equal(o.message, 'over'); assert.deepEqual(o.errors, ['over']); assert.equal(o.error_details[0].code, 'out_of_budget');
  });
});

describe('errors: helpers', () => {
  it('detail omits empty field / params; clip cuts at 60', () => {
    assert.deepEqual(detail('conflict'), { code: 'conflict' });
    assert.equal(clip('x'.repeat(100)).length, 60);
  });
  it('isErrorCode only accepts known codes; no duplicates', () => {
    assert.ok(isErrorCode('field_required')); assert.ok(!isErrorCode('nope')); assert.ok(!isErrorCode(undefined));
    assert.equal(new Set(ERROR_CODES).size, ERROR_CODES.length);
  });
  it('textFault: old message + code per issue; null when fine', () => {
    assert.equal(textFault('okay text', 'Note', 'note'), null);
    assert.equal(textFault('a', 'Note', 'note')?.[1].code, 'text_too_short');
    assert.equal(textFault('12345', 'Note', 'note')?.[1].code, 'text_few_letters');
    assert.equal(textFault('a'.repeat(3), 'Note', 'note')?.[1].field, 'note');
  });
  it('noteFault: cap keeps the old Thai message and gives max', () => {
    const r = noteFault('a valid note'.repeat(40), 300)!;
    assert.equal(r[0], 'Note ยาวเกิน 300 ตัวอักษร'); assert.deepEqual(r[1], { code: 'text_too_long', field: 'note', params: { max: 300 } });
    assert.equal(noteFault('fine note', 300), null);
  });
});

describe('errors: noteFaultFor (Hold plan / Promote-Transfer Done)', () => {
  it('empty Note -> note_required with the params; other problems keep their own code + params', () => {
    assert.deepEqual(noteFaultFor('', 1800, { plan: 'Hold' })?.[1], { code: 'note_required', field: 'note', params: { plan: 'Hold' } });
    assert.deepEqual(noteFaultFor('   ', 1800, { status: 'Promote Done' })?.[1], { code: 'note_required', field: 'note', params: { status: 'Promote Done' } });
    assert.deepEqual(noteFaultFor('a', 1800, { plan: 'Hold' })?.[1], { code: 'text_too_short', field: 'note', params: { min: 2, plan: 'Hold' } });
    assert.equal(noteFaultFor('12345', 1800, { plan: 'Hold' })?.[1].code, 'text_few_letters');
    assert.equal(noteFaultFor('asdfasdfasdf', 1800, { plan: 'Hold' })?.[1].code, 'text_invalid');
    assert.deepEqual(noteFaultFor('a valid note '.repeat(200), 1800, { status: 'Transfer Done' })?.[1], { code: 'text_too_long', field: 'note', params: { max: 1800, status: 'Transfer Done' } });
    assert.equal(noteFaultFor('a fine note', 1800, { plan: 'Hold' }), null);
  });
});

describe('errors: source scan of app.ts (every response with errors[] carries error_details[])', () => {
  const src = readFileSync(new URL('../src/app.ts', import.meta.url), 'utf8');
  /** the text of every `.send( ... )` call (balanced parentheses) */
  const sends: string[] = [];
  for (let i = src.indexOf('.send('); i >= 0; i = src.indexOf('.send(', i + 6)) {
    let depth = 0, j = i + 5;
    for (; j < src.length; j++) { if (src[j] === '(') depth++; else if (src[j] === ')' && --depth === 0) break; }
    sends.push(src.slice(i, j + 1));
  }
  it('finds the response sites', () => { assert.ok(sends.length > 40, `found ${sends.length}`); });
  it('the void route responses are scanned (forbidden / too long / cycle_closed / already_voided)', () => {
    for (const k of ['VOID_MSG.forbidden', 'VOID_MSG.noteTooLong', 'VOID_MSG.closed', 'VOID_MSG.already']) assert.ok(sends.some(x => x.includes(k)), k);
    const lit = sends.filter(x => /VOID_MSG\.(closed|already|forbidden)/.test(x)).map(x => /error: '([a-z_]+)'/.exec(x)?.[1]);
    assert.deepEqual(lit.sort(), ['already_voided', 'cycle_closed', 'forbidden']);
  });
  it('every send() that carries errors[] also carries error_details (directly or through Problems.body / single / outOfBudgetBody)', () => {
    const bad = sends.filter(s => /\berrors\b/.test(s) && !/error_details|\.body\(|single\(|outOfBudgetBody\(/.test(s));
    assert.deepEqual(bad.map(s => s.slice(0, 140)), []);
  });
  it('every literal `error: \'code\'` is a known code, or carries its own error_details', () => {
    const bad = sends.filter(s => { const m = /error: '([a-z_]+)'/.exec(s); return !!m && !isErrorCode(m[1]) && !/error_details/.test(s); });
    assert.deepEqual(bad.map(s => s.slice(0, 140)), []);
  });
  it('no raw errors: [..] response is built outside send() (reply.send / return { errors })', () => {
    const outside = src.split('\n').filter(l => /\berrors:\s*\[/.test(l) && !/\.send\(/.test(l) && !/error_details/.test(l));
    assert.deepEqual(outside.map(l => l.trim().slice(0, 140)), []);
  });
});
