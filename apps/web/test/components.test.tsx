import React from 'react'; void React;
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup as html } from 'react-dom/server';
import { StatusBadge, ClosedBadge } from '../src/components/StatusBadge';
import { KpiCard } from '../src/components/KpiCard';
import { EmptyState } from '../src/components/EmptyState';
import { SkeletonTable } from '../src/components/Skeleton';
import { Skeleton } from '../src/components/ui/skeleton';
import { ConfirmDialog } from '../src/components/ConfirmDialog';
import { TH, T, KPI, FRESH, AREA, TTF_MIN_SAMPLE, biParts, setViewerRole, cellLabel, optLabel } from '../src/labels';
import { TooltipProvider } from '../src/components/ui/tooltip';
import { DataStatus } from '../src/components/DataStatus';
import { canShowVoid, taStarted } from '../src/voidCycle';

const text = (h: string) => h.replace(/<[^>]+>/g, '');

test('StatusBadge always carries text (never colour only), in both viewer languages', () => {
  for (const code of Object.keys(TH)) {
    for (const role of ['ADMIN', 'TA', 'EXEC', 'HR_STORE', 'AREA_HR']) {
      const t = text(html(<StatusBadge code={code} role={role} />));
      assert.ok(t.trim().length > 0, `${code}/${role}`);
      assert.ok(t.includes(code) && t.includes(TH[code]), `${code}/${role} shows English + Thai: ${t}`);
    }
  }
  // store HR: Thai is the main (first) line, English small; others the opposite
  const hr = text(html(<StatusBadge code="Interview" role="HR_STORE" />)); assert.ok(hr.indexOf('สัมภาษณ์') < hr.indexOf('Interview'), hr);
  const ta = text(html(<StatusBadge code="Interview" role="TA" />)); assert.ok(ta.indexOf('Interview') < ta.indexOf('สัมภาษณ์'), ta);
  assert.ok(text(html(<StatusBadge code={null} />)).trim() === '-' && html(<StatusBadge code={null} />).includes('aria-label'));
  assert.ok(text(html(<ClosedBadge />)).includes('ไม่ว่าง'));
});

test('KpiCard: loading shows a skeleton and never a 0; missing value says "ข้อมูลไม่เพียงพอ"', () => {
  const loading = html(<KpiCard label="ตำแหน่ง" value={0} loading />);
  assert.ok(loading.includes('aria-busy="true"') && loading.includes('aria-hidden="true"') && !/>0</.test(loading) && !loading.includes('ข้อมูลไม่เพียงพอ'), loading);
  assert.ok(html(<KpiCard label="Time to Fill" value={null} unit="วัน" />).includes('ข้อมูลไม่เพียงพอ'));
  const ok = html(<KpiCard label="ตำแหน่ง" value={12} unit="รายการ" basis="สูตร" onClick={() => undefined} />);
  assert.ok(ok.includes('12') && ok.includes('รายการ') && ok.includes('สูตร') && ok.includes('ดูรายการ →') && ok.includes('role="button"'));
});

test('EmptyState: filtered -> ล้างตัวกรอง button, error -> ลองใหม่ button, plain empty -> no button', () => {
  assert.ok(html(<EmptyState kind="filtered" onClear={() => undefined} />).includes('ล้างตัวกรอง'));
  assert.ok(html(<EmptyState kind="error" onRetry={() => undefined} />).includes('ลองใหม่'));
  assert.ok(!html(<EmptyState kind="empty" />).includes('<button'));
  assert.ok(html(<EmptyState kind="unconfigured" />).includes('ยังไม่ได้ตั้งค่าข้อมูล'));
});

test('Skeletons are hidden from screen readers but announce loading', () => {
  assert.ok(html(<Skeleton />).includes('aria-hidden="true"'));
  assert.ok(html(<SkeletonTable />).includes('กำลังโหลดข้อมูล'));
});

test('EmptyState "ok" kind shows the all-good message without any button', () => {
  const h = html(<EmptyState kind="ok" message="ทุกตำแหน่งมี Budget รองรับแล้ว" />);
  assert.ok(h.includes('ทุกตำแหน่งมี Budget รองรับแล้ว') && !h.includes('<button'));
});
test('StatusBadge: every plan / status value from the spec renders text and an icon', () => {
  for (const code of ['External Recruit', 'Internal Promote', 'Internal Transfer', 'Hold', 'Recruiting', 'Review CV', 'Interview', 'Hiring', 'Onboarding', 'Closed', 'In Progress', 'Promote Done', 'Transfer Done']) {
    const h = html(<StatusBadge code={code} />);
    assert.ok(h.includes('<svg') && text(h).trim().length > 0, code);
  }
  assert.ok(html(<ClosedBadge />).includes('<svg'));
});

test('EmptyState: heading only for empty / error / unconfigured; filtered and ok show the description alone', () => {
  const hasTitle = (h: string) => /data-slot="empty-title"/.test(h);
  for (const k of ['empty', 'error', 'unconfigured'] as const) assert.ok(hasTitle(html(<EmptyState kind={k} />)), k);
  assert.ok(!hasTitle(html(<EmptyState kind="filtered" />)) && !hasTitle(html(<EmptyState kind="ok" message="x" />)));
  assert.ok(!html(<EmptyState kind="ok" message="x" />).includes('ดำเนินการครบแล้ว'));
});

test('EmptyState: filtered text names positions + hint; no-data text differs', () => {
  const f = html(<EmptyState kind="filtered" onClear={() => undefined} />); const e = html(<EmptyState kind="empty" />);
  assert.ok(f.includes('ไม่พบตำแหน่งตามตัวกรองที่เลือก') && f.includes('ล้างตัวกรองเพื่อดูตำแหน่งทั้งหมด'));
  assert.ok(e.includes('ไม่มีข้อมูล') && !e.includes('ตัวกรอง') && !f.includes('แถว') && !e.includes('แถว'));
});

test('cellLabel: short single-language plan names by role; optLabel stays full', () => {
  assert.equal(cellLabel('External Recruit', 'HR_STORE'), 'สรรหาภายนอก');
  assert.equal(cellLabel('Internal Promote', 'AREA_HR'), 'เลื่อนตำแหน่งภายใน');
  assert.equal(cellLabel('Internal Transfer', 'HR_STORE'), 'โยกย้ายภายใน');
  assert.equal(cellLabel('Hold', 'HR_STORE'), 'ชะลอ');
  for (const r of ['ADMIN', 'TA', 'EXEC']) assert.equal(cellLabel('External Recruit', r), 'External Recruit');
  assert.equal(optLabel('External Recruit', 'ADMIN'), 'External Recruit · สรรหาจากภายนอก');
});

test('ยกเลิกการแจ้ง button: shown by role (can_void) and by cycle state, never on a closed / filled / read-only position', () => {
  const open = { is_open: true, cycle_closed_at: null, row_type: 'open' };
  const roles: Record<string, boolean> = { HR_STORE: true, AREA_HR: true, TA: true, ADMIN: true, EXEC: false }; // can_void comes from /api/me
  for (const [r, can] of Object.entries(roles)) assert.equal(canShowVoid({ can_void: can }, open), can, r);
  assert.equal(canShowVoid({ can_void: true }, { ...open, cycle_closed_at: '2026-01-01T00:00:00Z' }), false, 'closed cycle');
  assert.equal(canShowVoid({ can_void: true }, { ...open, is_open: false }), false, 'closed vacancy');
  assert.equal(canShowVoid({ can_void: true }, { ...open, row_type: 'filled' }), false, 'not-vacant Budget row');
  assert.equal(canShowVoid({ can_void: true }, open, true), false, 'read-only drawer');
  assert.equal(canShowVoid({ can_void: true }, null), false);
});
test('ยกเลิกการแจ้ง: TA-started warning when a recruiter is assigned or the status is beyond Recruiting (warn only)', () => {
  assert.equal(taStarted({ recruiter: null, recruitment_status: 'Recruiting' }), false);
  assert.equal(taStarted({ recruiter: '  ', recruitment_status: null }), false);
  assert.equal(taStarted({ recruiter: 'Somchai', recruitment_status: 'Recruiting' }), true);
  for (const st of ['Review CV', 'Interview', 'Hiring', 'Onboarding', 'In Progress']) assert.equal(taStarted({ recruiter: null, recruitment_status: st }), true, st);
});
test('ยกเลิกการแจ้ง labels: title / description / note / warning wording, no "แถว" / "Queue" (the dialog itself is checked in confirm-flows.e2e)', () => {
  assert.equal(T.voidCycle.title, 'ยกเลิกการแจ้งตำแหน่งงานว่าง?');
  assert.equal(T.voidCycle.message, 'ใช้เมื่อแจ้งผิด ตำแหน่งจะกลับเป็นสถานะก่อนแจ้ง และระบบจะบันทึกว่าสาขาใดเป็นผู้ยกเลิก');
  assert.equal(T.voidCycle.button, 'ยกเลิกการแจ้ง'); assert.equal(T.voidCycle.noteLabel, 'หมายเหตุ (ไม่บังคับ)'); assert.equal(T.voidCycle.taStarted, 'TA เริ่มดำเนินการแล้ว');
  assert.ok(!/แถว|Queue/.test(JSON.stringify(T.voidCycle) + JSON.stringify(T.dash)));
});

test('KPI definitions are bilingual: viewer language first (Thai for store HR, English for ADMIN / EXEC / TA), the other language as the second line', () => {
  const defs = [KPI.total(3008), KPI.open, KPI.openHc, KPI.dq, KPI.ttf(10.9, 4), KPI.ttf(null, 0), KPI.ttfSmall, KPI.budgetHc, KPI.rate, KPI.overBudget, KPI.scope(true), KPI.scope(false), KPI.workloadTitle, KPI.workloadNote(12.5, 3), KPI.workloadNote(null, 0), FRESH.live('14:05'), FRESH.snapshot('14:05'), FRESH.refresh, AREA.pickEmpty, AREA.all];
  for (const d of defs) { assert.ok(d.th.trim() && d.en.trim()); assert.ok(/[ก-๙]/.test(d.th) && !/[ก-๙]/.test(d.en.replace(/Vacancy|HC/g, '')), d.en); for (const r of ['HR_STORE', 'AREA_HR']) assert.equal(biParts(d, r).main, d.th, r); for (const r of ['ADMIN', 'EXEC', 'TA']) assert.equal(biParts(d, r).main, d.en, r); }
  assert.equal(KPI.ttf(10.9, 4).th, 'เฉลี่ย 10.9 วัน (วันปฏิทิน) จาก 4 รอบ'); assert.equal(KPI.ttf(10.9, 4).en, 'Average 10.9 calendar days from 4 cycles');
  assert.ok(KPI.rate.th.includes('อัตราว่างที่มี Budget ÷ อัตรา Budget') && KPI.rate.en.includes('Vacancy Rate') && KPI.total(3008).th.includes('3,008') && KPI.openHc.th.includes('จำนวนคน') && KPI.open.th.includes('รายการ'));
  assert.equal(TTF_MIN_SAMPLE, 10); assert.ok(KPI.workloadNote(null, 0).th.includes('ยังไม่มี'));
});
test('KpiCard info: an ⓘ button with an accessible name carries the tooltip; no button without info; class "tile" stays', () => {
  const withInfo = html(<TooltipProvider><KpiCard label="Time to Fill" value={10.9} info="def" infoLabel="คำอธิบายตัวเลข" /></TooltipProvider>);
  assert.ok(withInfo.includes('aria-label="คำอธิบายตัวเลข"') && withInfo.includes('<button') && /class="[^"]*\btile\b/.test(withInfo));
  assert.ok(!html(<TooltipProvider><KpiCard label="x" value={1} /></TooltipProvider>).includes('<button'));
});
test('DataStatus: auto-updating when live, "ข้อมูล ณ <time> (snapshot)" otherwise; time and a refresh button always shown; language by role', () => {
  setViewerRole('HR_STORE'); const at = new Date('2026-12-09T07:05:00Z'); // 14:05 Bangkok
  const live = html(<DataStatus live at={at} onRefresh={() => undefined} />); const snap = html(<DataStatus live={false} at={at} onRefresh={() => undefined} />);
  assert.ok(text(live).includes('อัปเดตอัตโนมัติ') && text(live).includes('14:05') && live.includes('<button') && text(live).includes('รีเฟรช'));
  assert.ok(text(snap).includes('ข้อมูล ณ 14:05 (snapshot)') && snap.includes('<button') && !text(snap).includes('อัปเดตอัตโนมัติ'));
  setViewerRole('TA'); assert.ok(text(html(<DataStatus live={false} at={at} onRefresh={() => undefined} />)).includes('Data as of 14:05 (snapshot)')); setViewerRole('');
});
