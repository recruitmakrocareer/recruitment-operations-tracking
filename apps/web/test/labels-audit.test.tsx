import React from 'react'; void React;
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup as html } from 'react-dom/server';
import { TB, T, KPI, FRESH, AREA, setViewerRole, roleName, scopeText, type Bi } from '../src/labels';
import { EmptyState } from '../src/components/EmptyState';
import { SkeletonTable } from '../src/components/Skeleton';
import { StatusBadge } from '../src/components/StatusBadge';
import { KpiCard } from '../src/components/KpiCard';
import { ConfirmDialog } from '../src/components/ConfirmDialog';
import { DataStatus } from '../src/components/DataStatus';
import { FilterToolbar } from '../src/components/FilterToolbar';
import { TooltipProvider } from '../src/components/ui/tooltip';
import { fmtDt, fmtDmy, fmtAsOf, actionName, fieldName } from '../src/format';
import { textProblem } from '../src/validate';

const THAI = /[฀-๿]/;
const EN_ROLES = ['ADMIN', 'TA', 'EXEC'], TH_ROLES = ['HR_STORE', 'AREA_HR'];
const isBi = (x: unknown): x is Bi => !!x && typeof x === 'object' && typeof (x as Bi).th === 'string' && typeof (x as Bi).en === 'string';

/** every Thai / English pair of the labels tree (functions are called with sample arguments) */
function leaves(node: unknown, path = ''): { path: string; bi: Bi }[] {
  if (isBi(node)) return [{ path, bi: node }];
  if (typeof node === 'function') { const fn = node as (...a: unknown[]) => Bi; return [{ path: `${path}()`, bi: fn(...['X', 'Y', 'Z'].slice(0, Math.max(1, fn.length))) }]; }
  if (node && typeof node === 'object') return Object.entries(node).flatMap(([k, v]) => leaves(v, path ? `${path}.${k}` : k));
  return [];
}
const ALL = [...leaves(TB), ...leaves(KPI, 'KPI'), ...leaves(FRESH, 'FRESH'), ...leaves(AREA, 'AREA')];

/** Thai kept on purpose in the English reading (ADMIN / TA / EXEC). Anything else with Thai in `en` fails the test. */
const ALLOW_BILINGUAL: { re: RegExp; why: string }[] = [
  { re: /^grid\.[a-z]+\.tip$/, why: 'column-header tooltip: "EN · TH" form, the Thai reading is the secondary language' },
];
/** Data and text that do not come from labels.ts, so they are not translated here (reported in the commit message). */
export const ALLOWLIST = [
  'names of stores, departments, positions, people and Recruiters (data)', 'Notes / Comments written by users (data)', 'audit-log rows written by the API at the time of the change (stored text)',
  'API validation / error messages (Thai, server side)', 'vacancy-reason and plan / status names of the lookup table (shown as "EN · TH" by optLabel)', 'keys sent by /api/kpi that are also shown through labels (e.g. "ยังไม่ระบุสถานะ")',
];

test(`labels: ${ALL.length} Thai / English pairs; English readers (ADMIN / TA / EXEC) never get a Thai string, except the allowlisted "EN · TH" tooltips`, () => {
  assert.ok(ALL.length > 300, `found ${ALL.length}`);
  const bad: string[] = [];
  for (const { path, bi } of ALL) {
    if (!bi.en.trim()) bad.push(`${path}: empty English`);
    if (THAI.test(bi.en)) {
      const allowed = ALLOW_BILINGUAL.find(a => a.re.test(path));
      if (!allowed || !/^[^฀-๿]+ · [฀-๿]/.test(bi.en)) bad.push(`${path}: ${bi.en}`);
    }
  }
  assert.deepEqual(bad, []);
  console.log(`# labels audit: ${ALL.length} pairs, allowlist = ${ALLOW_BILINGUAL.length} tooltip pattern(s) + ${ALLOWLIST.length} data categories`);
});

test('labels: no pure-Thai string through T for ADMIN / TA / EXEC; store HR keeps Thai first', () => {
  const walk = (node: unknown, path: string, out: [string, string][]) => {
    if (typeof node === 'string') out.push([path, node]);
    else if (typeof node === 'function') return;
    else if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) walk(v, path ? `${path}.${k}` : k, out);
  };
  for (const role of EN_ROLES) {
    setViewerRole(role); const out: [string, string][] = []; walk(T, '', out);
    assert.ok(out.length > 250);
    const pure = out.filter(([p, s]) => THAI.test(s) && !/[A-Za-z]{2}/.test(s) && !ALLOW_BILINGUAL.some(a => a.re.test(p)));
    assert.deepEqual(pure, [], role);
  }
  setViewerRole('ADMIN'); assert.equal(T.nav.list, 'Vacancies'); assert.equal(T.nav.dash, 'Dashboard'); assert.equal(T.nav.owners, 'Owner / Recruiter settings'); assert.equal(T.filter.none, 'No filters applied'); assert.equal(T.filter.add, 'Add filter');
  assert.deepEqual(['overview', 'pipeline', 'drill', 'aging', 'workload', 'quality'].map(k => (T.dashPages as Record<string, string>)[k]), ['Overview', 'Pipeline', 'Drill Down', 'Aging', 'Workload', 'Data Quality'], 'EN dashboard tabs');
  assert.deepEqual(['In Progress', 'Done (รอมีผล)', 'Done'].map(k => (T.dash.internalKeys as Record<string, string>)[k]), ['In Progress', 'Done (pending effective date)', 'Done'], 'EN internal status labels');
  assert.equal(T.dashPages.menu, 'Dashboard pages', 'EN tablist accessible name');
  assert.equal(T.filter.clearAll, 'Clear all filters'); assert.equal(T.dash.voidTitle, 'Cancelled reports by store (90 days)'); assert.equal(T.dash.aging, 'Days since recruiting started · records still open');
  for (const role of TH_ROLES) {
    setViewerRole(role);
    assert.equal(T.nav.list, 'รายการตำแหน่ง'); assert.equal(T.nav.dash, 'แดชบอร์ด'); assert.equal(T.nav.owners, 'ตั้งค่า Owner / Recruiter');
    assert.deepEqual(['overview', 'pipeline', 'drill', 'aging', 'workload', 'quality'].map(k => (T.dashPages as Record<string, string>)[k]), ['ภาพรวม', 'ความคืบหน้าการสรรหา', 'รายละเอียดตำแหน่งงาน', 'ระยะเวลาตำแหน่งว่าง', 'ภาระงานสรรหา', 'คุณภาพข้อมูล'], `${role}: TH dashboard tabs`);
    assert.deepEqual(['In Progress', 'Done (รอมีผล)', 'Done'].map(k => (T.dash.internalKeys as Record<string, string>)[k]), ['อยู่ระหว่างดำเนินการ', 'เสร็จสิ้น (รอมีผล)', 'เสร็จสิ้น'], `${role}: TH internal status labels`);
    assert.equal(T.dashPages.menu, 'หน้าของแดชบอร์ด', `${role}: TH tablist accessible name`);
    assert.equal(T.filter.none, 'ยังไม่ได้ใช้ตัวกรอง'); assert.equal(T.filter.add, 'เพิ่มตัวกรอง'); assert.equal(T.grid.store.head, 'สาขา'); assert.equal(T.dash.aging, 'ระยะเวลาที่เปิดสรรหา (วัน) · รายการที่ยังไม่ปิด');
    assert.equal(T.titles.reportVacancy, 'แจ้งตำแหน่งว่าง'); assert.equal(T.voidCycle.button, 'ยกเลิกการแจ้ง'); assert.equal(roleName(role), role === 'HR_STORE' ? 'HR สาขา (HR_STORE)' : 'HR เขต (AREA_HR)');
  }
  setViewerRole('');
});

test('labels: role name, header scope line, audit words and dates follow the reader', () => {
  setViewerRole('ADMIN');
  assert.equal(roleName('ADMIN'), 'Administrator (ADMIN)'); assert.equal(scopeText(null), 'All stores'); assert.equal(scopeText(['001'], 'Rama'), 'Store 001 Rama'); assert.equal(scopeText(['001', '002']), '2 stores in your care');
  assert.equal(actionName('VOID'), 'Report cancelled'); assert.equal(fieldName('fulfillment_plan'), 'Fulfillment Plan');
  assert.equal(fmtDt('2026-12-09T07:56:00Z'), '9 Dec 2026 14:56'); assert.equal(fmtDmy('2026-12-09'), '09/12/2026'); assert.ok(!THAI.test(fmtAsOf(new Date('2026-12-09T07:56:00Z'))));
  assert.match(textProblem('a', 'Note') ?? '', /at least 2 characters/);
  setViewerRole('HR_STORE');
  assert.equal(roleName('ADMIN'), 'ผู้ดูแลระบบ (ADMIN)'); assert.equal(scopeText(null), 'ข้อมูลทุกสาขา'); assert.equal(actionName('VOID'), 'ยกเลิกการแจ้ง');
  assert.equal(fmtDt('2026-12-09T07:56:00Z'), '9 ธ.ค. 2569 14:56'); assert.equal(fmtDmy('2026-12-09'), '09/12/2569'); assert.ok(fmtAsOf(new Date('2026-12-09T07:56:00Z')).endsWith('น.'));
  assert.match(textProblem('a', 'Note') ?? '', /ต้องมีอย่างน้อย 2 ตัวอักษร/);
  setViewerRole('');
});

test('shared components show no Thai to ADMIN / TA / EXEC (empty states, skeleton, confirm, KPI defaults, data status, filter bar)', () => {
  const text = (h: string) => h.replace(/<[^>]+>/g, ' ');
  for (const role of EN_ROLES) {
    setViewerRole(role);
    const parts = [
      ...(['empty', 'filtered', 'error', 'unconfigured', 'ok'] as const).map(k => html(<EmptyState kind={k} onClear={() => undefined} onRetry={() => undefined} />)),
      html(<SkeletonTable />), html(<StatusBadge code={null} />), html(<KpiCard label="x" value={null} onClick={() => undefined} />),
      html(<ConfirmDialog opts={{ message: 'm', confirmLabel: 'ok', cancelLabel: 'no' }} onAnswer={() => undefined} />),
      html(<TooltipProvider><DataStatus live={false} at={new Date('2026-12-09T07:56:00Z')} onRefresh={() => undefined} /></TooltipProvider>),
      html(<FilterToolbar filters={[]} onRemove={() => undefined} onClearAll={() => undefined} canClear />),
      html(<FilterToolbar filters={[{ id: 'a', label: 'A', value: 'b' }]} onRemove={() => undefined} onClearAll={() => undefined} />),
    ];
    for (const h of parts) { const attrs = [...h.matchAll(/(?:aria-label|placeholder)="([^"]*)"/g)].map(m => m[1]).join(' '); assert.ok(!THAI.test(text(h)) && !THAI.test(attrs), `${role}: ${text(h).slice(0, 160)} | ${attrs}`); }
  }
  setViewerRole('HR_STORE');
  assert.ok(THAI.test(text(html(<EmptyState kind="filtered" onClear={() => undefined} />))), 'store HR still reads Thai');
  setViewerRole('');
});

test('Owner settings, helper text and report summary wording (both readers)', () => {
  setViewerRole('ADMIN');
  assert.equal(T.owners.usage(116, 118), '116 open · 118 total'); assert.equal(T.owners.unsaved(3), '3 unsaved changes'); assert.equal(T.owners.unsaved(1), '1 unsaved change'); assert.equal(T.owners.saveAll, 'Save all changes');
  assert.match(T.owners.usageTip, /open = positions still open that this Recruiter holds/); assert.match(T.owners.usageTip, /total = every position using this name, closed ones included/);
  setViewerRole('HR_STORE');
  assert.equal(T.form.effectiveHelp, 'วันที่พนักงานคนเดิมพ้นตำแหน่ง ย้าย หรือโอนมีผลจริง');
  assert.equal(T.form.startHelp, 'วันที่อยากให้ TA เริ่มสรรหา อาจเร็วกว่าวันที่มีผลเพื่อหาคนล่วงหน้า');
  assert.match(T.reported.next, /TA จะรับเรื่องและเริ่มสรรหา/); assert.match(T.reported.undo, /ยกเลิกการแจ้ง/); assert.ok(!/window\.confirm|แถว|Queue/.test(JSON.stringify(TB.reported) + JSON.stringify(TB.owners)));
  assert.ok(!/แถว|Queue/.test(JSON.stringify(ALL.map(l => l.bi))), 'no "แถว" / "Queue" anywhere in the labels');
  setViewerRole('AREA_HR'); assert.equal(T.reported.title, 'แจ้งตำแหน่งว่างเรียบร้อยแล้ว');
  setViewerRole('');
});

test('Budget units: records and people are named, never a ratio ("budgeted headcount" / "อัตรา Budget ... คน")', () => {
  const t = KPI.total(3008);
  assert.match(t.en, /out of 3,008 budgeted headcount/); assert.match(t.en, /counted as records/); assert.match(t.en, /counted as people/); assert.match(t.en, /not a ratio/);
  assert.match(t.th, /จากอัตรา Budget ทั้งหมด 3,008 คน/); assert.match(t.th, /นับเป็นรายการ/); assert.match(t.th, /ไม่ใช่สัดส่วน/);
  assert.ok(!/Budget positions|ตำแหน่ง Budget|มาจาก Budget ทั้งหมด/.test(JSON.stringify([TB, KPI, FRESH, AREA])));
});

test('quick chip count label', () => { setViewerRole('TA'); assert.equal(T.quick.countOf('Recruiting', 166), 'Recruiting 166'); setViewerRole(''); });
