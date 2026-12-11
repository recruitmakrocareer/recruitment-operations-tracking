import React from 'react'; void React;
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup as html } from 'react-dom/server';
import { EMPTY_DASH_FILTERS, FILTER_KEYS, NONE_REGION, countDashFilters, hasDashFilter, mergeDrill, parseDashFilters, sameFilters, sanitizeFilters, storeLabel, toApiQuery, toUrlQuery, urlWantsDashboard } from '../src/dashboard/filters';
import { dashFetchPlan } from '../src/dashboard/useDashData';
import { FilterBar } from '../src/dashboard/FilterBar';
import { TtfGroups } from '../src/dashboard/TtfGroups';
import { UnsupportedNote } from '../src/dashboard/UnsupportedNote';
import { BUILT_PAGES, DASH_PAGES, PAGE_URL_KEY, parseDashPage, voidCardMode } from '../src/dashboard/config';
import { KPI, T, biParts, setViewerRole } from '../src/labels';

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

const OPTS = { regions: OPT.regions, stores: [{ code: '001', name: 'ลาดพร้าว', name_en: 'Ladprao' }, { code: '002', name: 'ปิ่นเกล้า', name_en: null }], departments: OPT.departments };
test('FilterBar: group, chips with remove buttons, clear button, fold toggle; English reader gets store codes, Thai reader code + name', () => {
  setViewerRole('ADMIN');
  const on = html(<FilterBar value={{ region: 'North', store: '001', department: '' }} options={OPTS} onChange={() => undefined} />);
  assert.ok(on.includes('data-testid="dash-filters"') && on.includes('role="group"') && on.includes('aria-label="Dashboard filters"'));
  assert.ok(on.includes('aria-label="Remove filter Region: North"') && on.includes('aria-label="Remove filter Store: 001 · Ladprao"'));
  assert.ok(on.includes('>Clear all<') || /Clear/.test(on), 'clear button');
  assert.ok(on.includes('aria-expanded="false"') && on.includes('Filters (2)'));
  assert.ok(!/ลาดพร้าว/.test(on), 'no Thai store name in the English view');
  const off = html(<FilterBar value={{ region: '', store: '', department: '' }} options={OPTS} onChange={() => undefined} />);
  assert.ok(!/data-chip-remove/.test(off) && off.includes('Filters') && !off.includes('Filters ('));
  setViewerRole('AREA_HR');
  const th = html(<FilterBar value={{ region: '', store: '001', department: '' }} options={OPTS} onChange={() => undefined} />);
  assert.ok(th.includes('001 · ลาดพร้าว') && th.includes('ตัวกรอง'), 'Thai reader: code · store name');
  setViewerRole('ADMIN');
});

test('TtfGroups: shows the server numbers, "Indicative only", no SLA / target / pass-fail', () => {
  setViewerRole('ADMIN');
  const h = html(<TtfGroups groups={{ external: { cycles: 3, avg_days: 12.5 }, internal: { cycles: 0, avg_days: null } }} />);
  assert.ok(h.includes('data-group="external"') && h.includes('data-cycles="3"') && h.includes('12.5') && h.includes('data-testid="ttf-indicative"') && h.includes('Indicative only'));
  assert.ok(h.includes('data-group="internal"') && h.includes('No closed cycle yet') && h.includes('>-<'));
  assert.doesNotMatch(h, /SLA|target|pass|fail|threshold/i);
});

test('storeLabel: "code · English name" / "code · Thai name"; a missing name is the code alone, never the other language', () => {
  const s = { code: '001', name: 'ลาดพร้าว', name_en: 'Ladprao' };
  assert.equal(storeLabel(s, false), '001 · Ladprao'); assert.equal(storeLabel(s, true), '001 · ลาดพร้าว');
  assert.equal(storeLabel({ ...s, name_en: null }, false), '001', 'English view: no Thai fallback');
  assert.equal(storeLabel({ ...s, name_en: '   ' }, false), '001'); assert.equal(storeLabel({ ...s, name: '' }, true), '001'); assert.equal(storeLabel({ code: '009' }, true), '009');
  assert.equal(storeLabel({ ...s, name_en: ' Ladprao ' }, false), '001 · Ladprao', 'trimmed');
});

test('scope line text: unchanged without a filter, "selected filters" with one (both languages, every role)', () => {
  const t = (all: boolean, f: boolean, role: string) => biParts(KPI.scope(all, f), role).main;
  for (const role of ['ADMIN', 'TA', 'EXEC']) { assert.equal(t(true, false, role), 'Counted across all stores'); assert.equal(t(true, true, role), 'Counted for the selected filters'); }
  assert.equal(t(false, false, 'AREA_HR'), 'นับจากสาขาในสิทธิ์ของคุณ'); assert.equal(t(false, true, 'AREA_HR'), 'นับตามตัวกรองที่เลือก');
  assert.equal(biParts(KPI.scope(true), 'ADMIN').main, 'Counted across all stores', 'the one-argument call is unchanged');
});

test('Cancelled reports card: data without a filter, "not supported" with any filter, nothing for other roles', () => {
  for (const role of ['ADMIN', 'TA']) { assert.equal(voidCardMode(role, false), 'data'); assert.equal(voidCardMode(role, true), 'unsupported'); }
  for (const role of ['EXEC', 'AREA_HR', 'HR_STORE']) { assert.equal(voidCardMode(role, false), 'none'); assert.equal(voidCardMode(role, true), 'none'); }
});
test('UnsupportedNote: its own state (not alert, not empty), announced as status and labelled by the title; text in both languages from labels', () => {
  setViewerRole('ADMIN'); const en = T.dash.fbar.unsupported; setViewerRole('AREA_HR'); const th = T.dash.fbar.unsupported; setViewerRole('ADMIN');
  assert.equal(en, 'This item does not support filters yet'); assert.equal(th, 'รายการนี้ยังไม่รองรับตัวกรอง');
  const h = html(<UnsupportedNote testId="x" title="Cancelled reports" message={en} />);
  assert.ok(h.includes('data-state="unsupported"') && h.includes('role="status"') && h.includes('aria-labelledby') && h.includes(en) && !h.includes('role="alert"'));
  assert.ok(!/[0-9]/.test(h.replace(/<[^>]*>/g, '')), 'no number in the text of the card');
});

test('d_page: known pages are kept, an unknown / repeated / empty value or a role without the Dashboard gives the Overview', () => {
  assert.equal(PAGE_URL_KEY, 'd_page');
  for (const pg of DASH_PAGES) assert.equal(parseDashPage(`?d_page=${pg}`, 'TA'), pg);
  for (const bad of ['?d_page=bogus', '?d_page=', '?d_page=PIPELINE', '?d_page=pipeline&d_page=aging', '?page=pipeline', '']) assert.equal(parseDashPage(bad, 'TA'), 'overview', bad);
  assert.equal(parseDashPage('?d_page=pipeline', 'HR_STORE'), 'overview'); assert.equal(parseDashPage('?d_page=pipeline', 'AREA_HR'), 'pipeline');
  assert.equal(urlWantsDashboard('?d_page=aging'), true); assert.equal(urlWantsDashboard('?page=aging'), false);
  assert.deepEqual([...BUILT_PAGES], ['overview', 'pipeline', 'drill', 'aging', 'workload', 'quality']);
  assert.deepEqual([...BUILT_PAGES], [...DASH_PAGES]); // every tab is a real page: no placeholder left
});
test('DQ text says the denominator is every position including closed ones, in both languages (never "of open positions")', () => {
  assert.ok(/including closed ones/.test(KPI.dq.en) && /รวมตำแหน่งที่ปิดแล้ว/.test(KPI.dq.th));
  assert.ok(/including closed/.test(T.dash.dqBasis) || /รวมที่ปิดแล้ว/.test(T.dash.dqBasis));
  assert.ok(/own scope/.test(KPI.workloadScope.en) && /ขอบเขตสาขาของคุณ/.test(KPI.workloadScope.th));
});

test('dashFetchPlan: refresh keeps the data, Overview -> page skips, page -> Overview loads, new filters load', () => {
  const base = { sameKey: true, withBudget: true, prevWithBudget: true, tickChanged: true, ready: true };
  assert.equal(dashFetchPlan(base), 'silent', 'Overview tick / Refresh: no loading state');
  assert.equal(dashFetchPlan({ ...base, withBudget: false, prevWithBudget: false }), 'silent', 'Pipeline tick / Refresh: no loading state');
  assert.equal(dashFetchPlan({ ...base, withBudget: false, tickChanged: false }), 'skip', 'Overview -> Pipeline, nothing new to fetch');
  assert.equal(dashFetchPlan({ ...base, withBudget: false, tickChanged: false, ready: false }), 'silent', 'Overview still loading when the page changes: the kpi request is made again, nothing is skipped');
  assert.equal(dashFetchPlan({ ...base, withBudget: false, tickChanged: true }), 'silent', 'a tick at the same moment still refreshes');
  assert.equal(dashFetchPlan({ ...base, withBudget: true, prevWithBudget: false, tickChanged: false }), 'load', 'Pipeline -> Overview: budget set is fetched, no half set shown');
  assert.equal(dashFetchPlan({ ...base, sameKey: false }), 'load', 'other filters');
  assert.equal(dashFetchPlan({ ...base, prevWithBudget: null, sameKey: false }), 'load', 'first run');
});

test('dashFetchPlan: a page change while the data is in error loads again; pages that share /api/kpi do not ask twice', () => {
  const base = { sameKey: true, withBudget: false, prevWithBudget: false, tickChanged: false, ready: false, errored: true, pageChanged: true };
  assert.equal(dashFetchPlan(base), 'load', 'Pipeline (error) -> Aging: loading + a new request, never the old error');
  assert.equal(dashFetchPlan({ ...base, withBudget: false, prevWithBudget: true }), 'load', 'Overview (error) -> Pipeline');
  assert.equal(dashFetchPlan({ ...base, withBudget: true, prevWithBudget: false }), 'load', 'Pipeline (error) -> Overview');
  assert.equal(dashFetchPlan({ ...base, pageChanged: false, tickChanged: true }), 'silent', 'a tick on the same page keeps the error panel while it retries (no flicker)');
  assert.equal(dashFetchPlan({ ...base, errored: false, ready: true }), 'skip', 'Pipeline -> Aging with data ready: no request');
  assert.equal(dashFetchPlan({ ...base, errored: false, ready: false }), 'silent', 'Pipeline -> Aging while still loading: the request is made again');
});
