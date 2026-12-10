// Playwright mock: "ยกเลิกการแจ้ง" button (by role / cycle state), ConfirmDialog with optional note + TA-started warning, POST /void, Dashboard card (ADMIN/TA).
// Run (vite preview on :4173): NODE_PATH=$(npm root -g) node apps/web/test/void-cycle.e2e.cjs
const { chromium } = require('playwright');
const base = { store_code: '001', store_name: 'ลาดพร้าว', department: 'Bakery', level: 'Section Manager', position_title: 'Bakery Manager', row_version: '1', headcount: 1, dq: [], has_budget: true, recruiter_unlisted: false, vacancy_no: 'VAC-000001' };
const openRow = { ...base, vacancy_id: 1, is_open: true, row_type: 'open', cycle_no: 1, cycle_closed_at: null, fulfillment_plan: 'External Recruit', recruitment_status: 'Recruiting', recruiter: null };
const startedRow = { ...base, vacancy_id: 2, department: 'Dairy', is_open: true, row_type: 'open', cycle_no: 1, cycle_closed_at: null, fulfillment_plan: 'External Recruit', recruitment_status: 'Interview', recruiter: 'Somchai' };
const closedRow = { ...base, vacancy_id: 3, department: 'Frozen', is_open: false, row_type: 'closed', cycle_no: 1, cycle_closed_at: '2026-01-01T00:00:00Z', fulfillment_plan: 'External Recruit', recruitment_status: 'Closed', recruiter: null };
const lk = { domains: { fulfillment_plan: [], recruitment_status: [], internal_progress: [], hold_status: [], vacancy_reason: [] }, stores: [{ code: '001', name: 'ลาดพร้าว', last_confirmed_on: null }], departments: [], levels: [], recruiters: [], facets: { levels: [], regions: [], recruiters: [] } };
const kpi = { total: 3, open: 2, dq_rate: 0, dq_rows: 0, confirmed_7d: 0, time_to_fill: { cycles: 0, avg_days: null }, aging: {}, pipeline: {}, pipeline_internal: {}, by_region: {}, by_plan: {}, workload: [] };
const bud = { budget_hc: 3, open_vacancy_hc: 2, no_budget_hc: 0, vacancy_rate: 0.5, over_budget_groups: 0, by_level: [] };
const perms = { can_report_vacancy: false, can_add_position: false, can_comment: true, can_config_owners: false, can_reopen: false, status_edit: { external: false, internal: false } };
const roles = { HR_STORE: { stores: ['001'], can_void: true }, TA: { stores: null, can_void: true }, ADMIN: { stores: null, can_void: true }, EXEC: { stores: null, can_void: false, can_comment: false } };
let failed = 0; const check = (n, ok) => { console.log(ok ? 'ok  ' : 'FAIL', n); if (!ok) failed++; };
(async () => {
  const b = await chromium.launch();
  for (const [role, extra] of Object.entries(roles)) {
    const pg = await b.newPage({ viewport: { width: 1440, height: 900 } }); let voidBody = null; let voidsPayload = { days: 90, total: 0, by_store: [], recent: [] };
    await pg.route('**/api/**', async r => { const u = new URL(r.request().url()); const j = o => r.fulfill({ json: o });
      if (u.pathname.endsWith('/events')) return r.abort();
      if (u.pathname === '/api/me') return j({ email: 'u@x.co', name: role, role, editable: [], ...perms, ...extra });
      if (u.pathname === '/api/lookups') return j(lk); if (u.pathname === '/api/kpi') return j(kpi); if (u.pathname === '/api/budget/summary') return j(bud);
      if (u.pathname === '/api/admin/voids') return j(voidsPayload);
      if (u.pathname.endsWith('/void') && r.request().method() === 'POST') { voidBody = r.request().postDataJSON(); return j({ vacancy_id: 1, cycle_no: 1, restored: 'filled' }); }
      if (u.pathname === '/api/vacancies') return j({ rows: [openRow, startedRow, closedRow], total: 3, truncated: false });
      const m = u.pathname.match(/^\/api\/vacancies\/(\d)$/); if (m) return j([openRow, startedRow, closedRow][Number(m[1]) - 1]);
      return j({ rows: [] }); });
    await pg.goto('http://localhost:4173/'); await pg.waitForSelector('td[data-label]');
    const openIn = async name => { await pg.locator('tbody tr', { hasText: name }).first().click(); await pg.waitForSelector('.drawer'); };
    const btn = () => pg.locator('.drawer').getByRole('button', { name: 'ยกเลิกการแจ้ง', exact: true });
    await openIn('Bakery'); check(`${role}: button ${extra.can_void ? 'shown' : 'hidden'} on an open cycle`, (await btn().count()) === (extra.can_void ? 1 : 0));
    if (extra.can_void) {
      await btn().click(); const dlg = pg.getByRole('alertdialog'); await dlg.waitFor();
      const t = await dlg.innerText();
      check(`${role}: ConfirmDialog title + description + optional note`, t.includes('ยกเลิกการแจ้งตำแหน่งงานว่าง?') && t.includes('ใช้เมื่อแจ้งผิด ตำแหน่งจะกลับเป็นสถานะก่อนแจ้ง และระบบจะบันทึกว่าสาขาใดเป็นผู้ยกเลิก') && t.includes('หมายเหตุ (ไม่บังคับ)'));
      check(`${role}: no TA-started warning when nobody started`, !t.includes('TA เริ่มดำเนินการแล้ว'));
      await dlg.getByRole('button', { name: 'ยกเลิก', exact: true }).click(); await pg.waitForTimeout(200);
      check(`${role}: cancel posts nothing`, voidBody === null);
      await btn().click(); await pg.getByRole('alertdialog').locator('textarea').fill('แจ้งผิด'); await pg.getByRole('alertdialog').getByRole('button', { name: 'ยืนยันยกเลิกการแจ้ง' }).click(); await pg.waitForTimeout(500);
      check(`${role}: confirm posts the note once and the drawer closes`, voidBody && voidBody.note === 'แจ้งผิด' && (await pg.locator('.drawer').count()) === 0);
      await openIn('Dairy'); await btn().click();
      check(`${role}: warning shown when a recruiter is assigned / status is beyond Recruiting`, (await pg.getByRole('alertdialog').innerText()).includes('TA เริ่มดำเนินการแล้ว'));
      await pg.getByRole('alertdialog').getByRole('button', { name: 'ยกเลิก', exact: true }).click(); await pg.waitForTimeout(150); await pg.keyboard.press('Escape');
    }
    if (role === 'HR_STORE') { await pg.waitForTimeout(200); if (await pg.locator('.drawer').count() === 0) await openIn('Frozen'); else await pg.keyboard.press('Escape'); }
    await pg.close();
  }
  // a closed cycle never shows it
  { const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
    await pg.route('**/api/**', async r => { const u = new URL(r.request().url()); const j = o => r.fulfill({ json: o });
      if (u.pathname.endsWith('/events')) return r.abort(); if (u.pathname === '/api/me') return j({ email: 'u@x.co', name: 'HR', role: 'HR_STORE', editable: [], ...perms, stores: ['001'], can_void: true });
      if (u.pathname === '/api/lookups') return j(lk); if (u.pathname === '/api/vacancies') return j({ rows: [closedRow] }); if (u.pathname === '/api/vacancies/3') return j(closedRow); return j({ rows: [] }); });
    await pg.goto('http://localhost:4173/'); await pg.waitForSelector('td[data-label]'); await pg.locator('tbody tr').first().click(); await pg.waitForSelector('.drawer');
    check('closed cycle: no ยกเลิกการแจ้ง button', (await pg.locator('.drawer').getByRole('button', { name: 'ยกเลิกการแจ้ง', exact: true }).count()) === 0); await pg.close(); }
  // Dashboard card: empty state / data (ADMIN, TA only); HR_STORE has no Dashboard
  for (const role of ['TA', 'ADMIN']) for (const withData of [false, true]) {
    const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
    const payload = withData ? { days: 90, total: 3, by_store: [{ store_code: '001', store_name: 'ลาดพร้าว', count: 2 }, { store_code: '002', store_name: 'พระราม 2', count: 1 }], recent: [{ vacancy_id: 1, cycle_no: 1, store_code: '001', store_name: 'ลาดพร้าว', position_title: 'Bakery Manager', voided_by: 'HR Lat', voided_at: '2026-12-01T03:00:00Z', void_note: 'แจ้งผิด' }] } : { days: 90, total: 0, by_store: [], recent: [] };
    await pg.route('**/api/**', async r => { const u = new URL(r.request().url()); const j = o => r.fulfill({ json: o });
      if (u.pathname.endsWith('/events')) return r.abort(); if (u.pathname === '/api/me') return j({ email: 'u@x.co', name: role, role, editable: [], ...perms, stores: null, can_void: true });
      if (u.pathname === '/api/lookups') return j(lk); if (u.pathname === '/api/kpi') return j(kpi); if (u.pathname === '/api/budget/summary') return j(bud); if (u.pathname === '/api/admin/voids') return j(payload);
      if (u.pathname === '/api/vacancies') return j({ rows: [] }); return j({ rows: [] }); });
    await pg.goto('http://localhost:4173/'); await pg.getByRole('button', { name: 'Dashboard ภาพรวม' }).click(); await pg.waitForSelector('.tile');
    const card = pg.locator('.card', { hasText: 'ยกเลิกการแจ้งตามสาขา (90 วัน)' }); await card.waitFor();
    const t = await card.innerText();
    if (!withData) check(`${role}: Dashboard card shows the empty state`, t.includes('ยังไม่มีการยกเลิกการแจ้งใน 90 วันที่ผ่านมา') && (await card.locator('[role=status]').count()) === 1);
    else { check(`${role}: Dashboard card lists counts per store and the latest voids`, t.includes('ลาดพร้าว') && t.includes('พระราม 2') && t.includes('HR Lat') && t.includes('แจ้งผิด'));
      await card.locator('tbody tr').first().click(); check(`${role}: clicking a store filters the latest list`, (await card.innerText()).includes('· 001')); }
    await pg.close(); }
  await b.close(); console.log(failed ? `${failed} FAILED` : 'all ok'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ERROR', e.message); process.exit(1); });
