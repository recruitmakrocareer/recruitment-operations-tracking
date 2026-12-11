import React from 'react'; void React;
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup as html } from 'react-dom/server';
import { sortRows, compareStoreCode, storeCodeOf } from '../src/gridSort';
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

// ---- Gate 2: Store column sorted by store code (Drill Down + Data Quality pass { storeBy: 'code' }; everything else keeps sorting by name) ----
const sr = (id: number, code: string | null | undefined, name = `n${id}`, extra: Record<string, unknown> = {}) => ({ vacancy_id: id, is_open: true, row_type: 'open', level: 'SGM', department: 'A', store_code: code, store_name: name, ...extra });
const ids = (rows: any[], sort: { key: string; dir: 'asc' | 'desc' }, opts?: { storeBy?: 'code' }) => sortRows(rows, sort, opts).map(r => r.vacancy_id);
const ASC = { key: 'store', dir: 'asc' } as const, DESC = { key: 'store', dir: 'desc' } as const;
const BY = { storeBy: 'code' } as const;
test('G2 (1) store sort by code orders 2 < 10 < 100 numerically, not as text', () => {
  const rows: any[] = [sr(1, '100'), sr(2, '010'), sr(3, '002')]; assert.deepEqual(ids(rows, ASC, BY), [3, 2, 1]); assert.deepEqual(ids(rows, DESC, BY), [1, 2, 3]);
});
test('G2 (2) code order differs from name order: the code decides, the name is ignored', () => {
  const rows: any[] = [sr(1, '001', 'Zebra'), sr(2, '002', 'Apple'), sr(3, '003', 'Mango')];
  assert.deepEqual(ids(rows, ASC, BY), [1, 2, 3]); assert.deepEqual(ids(rows, ASC), [2, 3, 1], 'without the option the Store column still sorts by name');
});
test('G2 (3) DESC is the true opposite of ASC for distinct codes (not a reversed tie order)', () => {
  const rows: any[] = [sr(1, '004'), sr(2, '001'), sr(3, '003'), sr(4, '002')]; assert.deepEqual(ids(rows, DESC, BY), [...ids(rows, ASC, BY)].reverse());
});
test('G2 (4) a missing / empty / blank code is last in ASC and in DESC', () => {
  const rows: any[] = [sr(1, null), sr(2, '002'), sr(3, '  '), sr(4, '001'), sr(5, undefined), sr(6, '')];
  for (const sort of [ASC, DESC]) { const o = ids(rows, sort, BY); assert.deepEqual(o.slice(0, 2), sort.dir === 'asc' ? [4, 2] : [2, 4], sort.dir); assert.deepEqual(o.slice(2), [1, 3, 5, 6], `${sort.dir}: empty codes keep their original order, at the end`); }
});
test('G2 (5) the option changes nothing for other columns, nor for the default order', () => {
  const rows: any[] = [sr(1, '003', 'C', { department: 'B' }), sr(2, '001', 'A', { department: 'C' }), sr(3, '002', 'B', { department: 'A' })];
  assert.deepEqual(ids(rows, { key: 'department', dir: 'asc' }, BY), ids(rows, { key: 'department', dir: 'asc' })); assert.deepEqual(ids(rows, { key: '', dir: 'asc' }, BY), ids(rows, { key: '', dir: 'asc' }));
});
test('G2 (6) Store Name text is untouched: sorting does not change the row data', () => {
  const rows: any[] = [sr(1, '002', 'ปิ่นเกล้า'), sr(2, '001', 'ลาดพร้าว')]; const out = sortRows(rows, ASC, BY); assert.deepEqual(out.map(r => r.store_name), ['ลาดพร้าว', 'ปิ่นเกล้า']);
});
test('G2 (7) leading zeros stay in the data and codes of any length compare by value without Number()', () => {
  const rows: any[] = [sr(1, '9007199254740993'), sr(2, '9007199254740992'), sr(3, '0000000000000001')];
  assert.deepEqual(ids(rows, ASC, BY), [3, 2, 1]); assert.equal(sortRows(rows, ASC, BY)[0].store_code, '0000000000000001');
});
test('G2 (8) compareStoreCode: 0 only for identical strings, antisymmetric', () => {
  const codes = ['1', '01', '001', '2', '10', 'A1', 'A01', 'a1', 'B2', '9999999999999999999999'];
  for (const a of codes) for (const b of codes) { const x = compareStoreCode(a, b), y = compareStoreCode(b, a); assert.equal(Math.sign(x) + Math.sign(y), 0, `${a} vs ${b}`); assert.equal(x === 0, a === b, `${a} vs ${b}`); }
});
test('G2 (9) compareStoreCode is transitive: sorting any permutation gives the same order', () => {
  const codes = ['1', '01', '001', '2', '10', '100', 'A1', 'A01', 'a1', 'A10', 'B2'], want = [...codes].sort(compareStoreCode);
  for (let i = 0; i < 30; i++) { const p = [...codes].sort(() => Math.sin(i * 7.3 + codes.length) - 0.3); assert.deepEqual(p.sort(compareStoreCode), want); }
});
test('G2 (10) storeCodeOf trims surrounding whitespace and turns a missing code into the empty string', () => {
  assert.equal(storeCodeOf({ store_code: ' 021 ' }), '021'); assert.equal(storeCodeOf({}), ''); assert.equal(storeCodeOf({ store_code: null }), '');
});
test('G2 (11) group rank first, empty codes last INSIDE each group, ASC and DESC', () => {
  const rows: any[] = [filled(9), { ...closed(8), store_code: null }, { ...closed(7), store_code: '005' }, sr(6, null), sr(5, '003'), { ...closed(4), store_code: '001' }, sr(3, '001'), { ...filled(2), store_code: '002' }, sr(1, '  ')];
  const grp = (r: any) => (r.row_type === 'filled' ? 'f' : r.is_open === false ? 'c' : 'o');
  for (const sort of [ASC, DESC]) { const out = sortRows(rows, sort, BY); assert.match(out.map(grp).join(''), /^o+c+f+$/, `${sort.dir} group order`);
    const code = (r: any) => storeCodeOf(r); for (const g of ['o', 'c', 'f']) { const c = out.filter(r => grp(r) === g).map(code); const firstEmpty = c.indexOf(''); assert.ok(firstEmpty === -1 || c.slice(firstEmpty).every(x => x === ''), `${sort.dir}/${g}: empty codes last in the group: ${c}`); } }
  const lab = (o: any[]) => o.map(r => r.row_key ?? r.vacancy_id);   // filled rows have no vacancy_id: use their row_key
  assert.deepEqual(lab(sortRows(rows, ASC, BY)), [3, 5, 6, 1, 4, 7, 8, 'f2', 'f9']); assert.deepEqual(lab(sortRows(rows, DESC, BY)), [5, 3, 6, 1, 7, 4, 8, 'f2', 'f9']);
});
test('G2 (12) 1 / 01 / 001 (same value, different padding) get one deterministic order in both directions', () => {
  const base: any[] = [sr(1, '1'), sr(2, '001'), sr(3, '01')], ascOrder = ids(base, ASC, BY);
  assert.deepEqual(ascOrder, [2, 3, 1], 'raw-string tie-break: 001 < 01 < 1'); assert.deepEqual(ids(base, DESC, BY), [1, 3, 2]);
  for (const perm of [[0, 1, 2], [2, 1, 0], [1, 2, 0]]) { const rows = perm.map(i => base[i]); assert.deepEqual(ids(rows, ASC, BY), ascOrder); }
});
test('G2 (13) " 021 " and "021" are the same code: original order kept in both directions', () => {
  const a: any[] = [sr(1, ' 021 '), sr(2, '021'), sr(3, '020')], b: any[] = [sr(2, '021'), sr(1, ' 021 '), sr(3, '020')];
  assert.deepEqual(ids(a, ASC, BY), [3, 1, 2]); assert.deepEqual(ids(a, DESC, BY), [1, 2, 3]); assert.deepEqual(ids(b, ASC, BY), [3, 2, 1]); assert.deepEqual(ids(b, DESC, BY), [2, 1, 3]);
  assert.equal(sortRows(a, ASC, BY).find(r => r.vacancy_id === 1)!.store_code, ' 021 ', 'the data keeps its whitespace; only the comparison normalizes');
});
test('G2 (14) numeric and alphanumeric codes in one input: numeric first, then the others numeric-aware', () => {
  const rows: any[] = [sr(1, 'A10'), sr(2, '200'), sr(3, 'A2'), sr(4, '009'), sr(5, 'B1')];
  assert.deepEqual(ids(rows, ASC, BY), [4, 2, 3, 1, 5]); assert.deepEqual(ids(rows, DESC, BY), [5, 1, 3, 2, 4]);
});
test('G2 (15) two different alphanumeric strings that localeCompare calls equal are still ordered deterministically', () => {
  const x = '\u0041\u030a1', y = '\u00c51'; assert.equal(x.localeCompare(y, 'th', { numeric: true }), 0, 'precondition: canonically equivalent strings compare equal'); assert.notEqual(x, y);
  assert.notEqual(compareStoreCode(x, y), 0); assert.equal(Math.sign(compareStoreCode(x, y)), -Math.sign(compareStoreCode(y, x)));
  const rows: any[] = [sr(1, y), sr(2, x)], o = ids(rows, ASC, BY); assert.deepEqual(ids([...rows].reverse(), ASC, BY), o);
});
test('G2 (16) the input array and its row objects are not mutated', () => {
  const rows: any[] = [sr(1, '003'), sr(2, null), sr(3, ' 001 '), { ...closed(4), store_code: '002' }, filled(5)]; const snap = JSON.parse(JSON.stringify(rows)), refs = [...rows];
  for (const sort of [ASC, DESC, { key: '', dir: 'asc' } as const]) sortRows(rows, sort, BY);
  assert.deepEqual(rows, snap); assert.ok(rows.every((r, i) => r === refs[i]), 'same array order and same row objects'); assert.ok(Object.isFrozen(rows) === false);
});
