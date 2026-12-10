import React from 'react'; void React;
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup as html } from 'react-dom/server';
import { EMPTY_DASH_FILTERS, FILTER_KEYS, NONE_REGION, countDashFilters, hasDashFilter, mergeDrill, parseDashFilters, sameFilters, sanitizeFilters, toApiQuery, toUrlQuery, urlWantsDashboard } from '../src/dashboard/filters';
import { FilterBar } from '../src/dashboard/FilterBar';
import { TtfGroups } from '../src/dashboard/TtfGroups';
import { setViewerRole } from '../src/labels';

const OPT = { regions: ['BKK and Greater', 'North'], stores: ['001', '002'], departments: ['Fresh', 'Frozen'] };

test('state <-> URL query: only region / store / department, prefixed so the list filters are never touched', () => {
  const f = { region: 'BKK and Greater', store: '001', department: 'Fresh' };
  assert.equal(toUrlQuery(f), 'd_region=BKK+and+Greater&d_store=001&d_department=Fresh');
  assert.deepEqual(parseDashFilters(`?${toUrlQuery(f)}`), f);
  assert.equal(toUrlQuery(EMPTY_DASH_FILTERS), ''); assert.deepEqual(parseDashFilters(''), EMPTY_DASH_FILTERS);
  assert.deepEqual(parseDashFilters('?region=X&store=001&level=SGM'), EMPTY_DASH_FILTERS, 'the list keys are not Dashboard filters');
  assert.deepEqual(parseDashFilters('?d_store=001&d_store=002'), EMPTY_DASH_FILTERS, 'a repeated key is dropped, not guessed');
  assert.equal(urlWantsDashboard('?d_region=North'), true); assert.equal(urlWantsDashboard('?region=North&open=1'), false);
});

test('API query: the same string for both endpoints, three keys at most, never level / subregion', () => {
  assert.equal(toApiQuery(EMPTY_DASH_FILTERS), '');
  const q = toApiQuery({ region: NONE_REGION, store: '001', department: 'Fresh' });
  assert.equal(q, 'region=__none__&store=001&department=Fresh');
  assert.deepEqual([...new URLSearchParams(q).keys()].sort(), [...FILTER_KEYS].sort());
  assert.ok(!/level|subregion/.test(toApiQuery({ region: 'North', store: '', department: '' })));
  assert.equal(toApiQuery({ region: '', store: '', department: 'A & B' }), 'department=A+%26+B', 'values are encoded');
});

test('values that are not in the user lookups are cut (nothing outside the scope is sent)', () => {
  assert.deepEqual(sanitizeFilters({ region: 'North', store: '001', department: 'Fresh' }, OPT), { region: 'North', store: '001', department: 'Fresh' });
  assert.deepEqual(sanitizeFilters({ region: 'Atlantis', store: '999', department: 'Secret' }, OPT), EMPTY_DASH_FILTERS);
  assert.deepEqual(sanitizeFilters({ region: NONE_REGION, store: '', department: '' }, OPT), { region: NONE_REGION, store: '', department: '' }, '"no Region" is a valid choice');
  assert.deepEqual(sanitizeFilters({ region: 'North', store: '999', department: 'Fresh' }, OPT), { region: 'North', store: '', department: 'Fresh' }, 'only the bad one is cut');
  assert.deepEqual(sanitizeFilters({ region: 'North', store: '001', department: 'Fresh' }, { regions: [], stores: [], departments: [] }), EMPTY_DASH_FILTERS);
});

test('clear + counts + drill merge', () => {
  const f = { region: 'North', store: '', department: 'Fresh' };
  assert.equal(hasDashFilter(f), true); assert.equal(countDashFilters(f), 2); assert.equal(hasDashFilter(EMPTY_DASH_FILTERS), false);
  assert.equal(sameFilters(f, { ...f }), true); assert.equal(sameFilters(f, EMPTY_DASH_FILTERS), false);
  assert.equal(mergeDrill('open=1', f), 'open=1&region=North&department=Fresh');
  assert.equal(mergeDrill('region=South&open=1', f), 'region=South&open=1&department=Fresh', 'a key set by the card wins');
  assert.equal(mergeDrill('open=1', EMPTY_DASH_FILTERS), 'open=1', 'no filter: the drill link is unchanged');
});

const OPTS = { regions: OPT.regions, stores: [{ code: '001', name: 'ลาดพร้าว' }, { code: '002', name: 'ปิ่นเกล้า' }], departments: OPT.departments };
test('FilterBar: group, chips with remove buttons, clear button, fold toggle; English reader gets store codes, Thai reader code + name', () => {
  setViewerRole('ADMIN');
  const on = html(<FilterBar value={{ region: 'North', store: '001', department: '' }} options={OPTS} onChange={() => undefined} />);
  assert.ok(on.includes('data-testid="dash-filters"') && on.includes('role="group"') && on.includes('aria-label="Dashboard filters"'));
  assert.ok(on.includes('aria-label="Remove filter Region: North"') && on.includes('aria-label="Remove filter Store: 001"'));
  assert.ok(on.includes('>Clear all<') || /Clear/.test(on), 'clear button');
  assert.ok(on.includes('aria-expanded="false"') && on.includes('Filters (2)'));
  assert.ok(!/ลาดพร้าว/.test(on), 'no Thai store name in the English view');
  const off = html(<FilterBar value={{ region: '', store: '', department: '' }} options={OPTS} onChange={() => undefined} />);
  assert.ok(!/data-chip-remove/.test(off) && off.includes('Filters') && !off.includes('Filters ('));
  setViewerRole('AREA_HR');
  const th = html(<FilterBar value={{ region: '', store: '001', department: '' }} options={OPTS} onChange={() => undefined} />);
  assert.ok(th.includes('ลาดพร้าว') && th.includes('ตัวกรอง'), 'Thai reader: code + store name');
  setViewerRole('ADMIN');
});

test('TtfGroups: shows the server numbers, "Indicative only", no SLA / target / pass-fail', () => {
  setViewerRole('ADMIN');
  const h = html(<TtfGroups groups={{ external: { cycles: 3, avg_days: 12.5 }, internal: { cycles: 0, avg_days: null } }} />);
  assert.ok(h.includes('data-group="external"') && h.includes('data-cycles="3"') && h.includes('12.5') && h.includes('data-testid="ttf-indicative"') && h.includes('Indicative only'));
  assert.ok(h.includes('data-group="internal"') && h.includes('No closed cycle yet') && h.includes('>-<'));
  assert.doesNotMatch(h, /SLA|target|pass|fail|threshold/i);
});
