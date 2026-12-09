import React from 'react'; void React;
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup as html } from 'react-dom/server';
import { sortRows } from '../src/gridSort';
import { DataGrid, VIRTUALIZE_FROM, type GridColumn } from '../src/components/DataGrid';

const open = (id: number, level: string, dept: string) => ({ vacancy_id: id, is_open: true, row_type: 'open', level, department: dept });
const closed = (id: number) => ({ vacancy_id: id, is_open: false, level: 'SGM', department: 'A' });
const filled = (id: number) => ({ vacancy_id: null, row_type: 'filled', row_key: `f${id}`, level: 'SGM', department: 'A' });

test('open rows stay above closed and not-vacant rows for every sort', () => {
  const rows: any[] = [filled(1), closed(2), open(3, 'Section Manager', 'Z'), open(4, 'SGM', 'B'), closed(5)];
  for (const sort of [{ key: '', dir: 'asc' }, { key: 'department', dir: 'desc' }, { key: 'level', dir: 'asc' }, { key: 'store', dir: 'desc' }] as const) {
    const ids = sortRows(rows, sort).map(r => r.row_type === 'filled' ? 'f' : r.is_open === false ? 'c' : 'o').join('');
    assert.match(ids, /^o+c+f$/, `${sort.key}/${sort.dir}: ${ids}`);
  }
});
test('default order = LEVEL_ORDER then department', () => {
  const rows: any[] = [open(1, 'Section Manager', 'A'), open(2, 'SGM', 'Z'), open(3, 'SGM', 'B'), open(4, 'ASGM', 'A')];
  assert.deepEqual(sortRows(rows, { key: '', dir: 'asc' }).map(r => r.vacancy_id), [3, 2, 4, 1]);
});
const cols: GridColumn<any>[] = [{ id: 'a', header: 'ชื่อ', sortKey: 'department', cell: r => r.department }];
test('DataGrid: header is sortable with aria-sort, cells carry data-label for the mobile card', () => {
  const h = html(<DataGrid label="x" rows={[{ id: 1, department: 'Bakery' }]} columns={cols} getKey={r => String(r.id)} sort={{ key: 'department', dir: 'desc' }} onSort={() => undefined} />);
  assert.match(h, /aria-sort="descending"/); assert.match(h, /data-label="ชื่อ"/); assert.match(h, />Bakery</);
});
test('DataGrid: short lists are rendered completely (no virtual spacer)', () => {
  const rows = Array.from({ length: VIRTUALIZE_FROM - 1 }, (_, i) => ({ id: i, department: `d${i}` }));
  const h = html(<DataGrid label="x" rows={rows} columns={cols} getKey={r => String(r.id)} sort={{ key: '', dir: 'asc' }} onSort={() => undefined} />);
  assert.equal((h.match(/<tr [^>]*class="row/g) ?? []).length, rows.length); assert.ok(!h.includes('vspace'));
});
