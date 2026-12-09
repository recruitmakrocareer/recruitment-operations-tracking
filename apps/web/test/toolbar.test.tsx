import React from 'react'; void React;
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup as html } from 'react-dom/server';
import { FilterToolbar, describeChange } from '../src/components/FilterToolbar';

test('describeChange announces add / change / remove / clear in Thai', () => {
  const a = { id: 'plan', label: 'Fulfillment Plan', value: 'Hold' }, b = { id: 'level', label: 'Position Level', value: 'SGM' };
  assert.match(describeChange([], [a]), /เพิ่มตัวกรอง Fulfillment Plan: Hold/);
  assert.match(describeChange([a], [{ ...a, value: 'External Recruit' }]), /เปลี่ยนเป็น External Recruit/);
  assert.match(describeChange([a, b], [b]), /ลบตัวกรอง Fulfillment Plan: Hold/);
  assert.equal(describeChange([a, b], []), 'ล้างตัวกรองทั้งหมดแล้ว');
});
test('FilterToolbar: group + list roles, removable chips with labels, status region, clear button only when allowed', () => {
  const chip = { id: 'plan', label: 'Fulfillment Plan', value: 'Hold' };
  const h = html(<FilterToolbar filters={[chip]} onRemove={() => undefined} onClearAll={() => undefined} count="1 รายการ" addFilter={{ fields: [{ id: 'plan', label: 'Fulfillment Plan', options: [{ value: 'Hold' }] }], onAdd: () => undefined }} />);
  assert.ok(h.includes('role="group"') && h.includes('role="list"') && h.includes('role="status"'));
  assert.ok(h.includes('aria-label="ลบตัวกรอง Fulfillment Plan: Hold"') && h.includes('ล้างตัวกรอง') && h.includes('aria-haspopup="dialog"'));
  assert.ok(html(<FilterToolbar filters={[]} onRemove={() => undefined} onClearAll={() => undefined} />).includes('ยังไม่ได้ใช้ตัวกรอง'));
  assert.ok(!html(<FilterToolbar filters={[]} onRemove={() => undefined} onClearAll={() => undefined} />).includes('>ล้างตัวกรอง<'));
});
