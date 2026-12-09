import React from 'react'; void React;
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup as html } from 'react-dom/server';
import { Button } from '../src/components/ui/button';
import { Badge } from '../src/components/ui/badge';
import { Checkbox } from '../src/components/ui/checkbox';
import { Skeleton } from '../src/components/ui/skeleton';

test('Button defaults to type=button and keeps its label; disabled is a real attribute', () => {
  const h = html(<Button disabled>บันทึก</Button>);
  assert.match(h, /type="button"/); assert.match(h, /disabled/); assert.match(h, />บันทึก</);
});
test('Button variants differ (primary vs secondary vs destructive)', () => {
  const c = (v: 'default' | 'secondary' | 'destructive') => html(<Button variant={v}>x</Button>).match(/class="([^"]+)"/)![1];
  assert.notEqual(c('default'), c('secondary')); assert.notEqual(c('default'), c('destructive'));
});
test('Badge always renders its text', () => assert.match(html(<Badge variant="success">ปิดแล้ว</Badge>), />ปิดแล้ว</));
test('Checkbox is an accessible checkbox role', () => assert.match(html(<Checkbox aria-label="แสดงตำแหน่งที่ไม่ว่าง" />), /role="checkbox"/));
test('Skeleton is hidden from assistive tech', () => assert.match(html(<Skeleton />), /aria-hidden="true"/));
