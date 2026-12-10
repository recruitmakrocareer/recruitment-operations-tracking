// Playwright mock: "แจ้งตำแหน่งว่าง" form (HR_STORE / AREA_HR): helper texts under the two dates, validation unchanged, saved-summary panel with next steps + how to cancel (no window.confirm).
// Run (vite preview on :4173): NODE_PATH=$(npm root -g) node apps/web/test/report-vacancy.e2e.cjs
const { chromium } = require('playwright');
const filled = { row_type: 'filled', row_key: 'f:1', vacancy_id: null, store_code: '001', store_name: 'ลาดพร้าว', department: 'Bakery', level: 'Section Manager', position_title: 'Bakery Manager', filled_hc: 1, budget_hc: 1, closed_vacancy_id: null, has_budget: true, dq: [] };
const lk = { domains: { fulfillment_plan: [{ code: 'External Recruit', label: 'External Recruit' }], recruitment_status: [], internal_progress: [], hold_status: [], vacancy_reason: [{ code: 'Resignation', label: 'พนักงานลาออก (Resignation)' }, { code: 'Other', label: 'อื่นๆ (ระบุ)' }] }, stores: [{ code: '001', name: 'ลาดพร้าว', last_confirmed_on: null }], recruiters: [], facets: { levels: [], regions: [], recruiters: [] }, departments: [], levels: [] };
let failed = 0; const check = (n, ok) => { console.log(ok ? 'ok  ' : 'FAIL', n); if (!ok) failed++; };
(async () => {
  const b = await chromium.launch();
  for (const role of ['HR_STORE', 'AREA_HR']) {
    const pg = await b.newPage({ viewport: { width: 1440, height: 900 } }); let post = null, lists = 0, dialogs = 0; pg.on('dialog', d => { dialogs++; d.dismiss(); });
    await pg.route('**/api/**', async r => { const u = new URL(r.request().url()); const j = o => r.fulfill({ json: o });
      if (u.pathname.endsWith('/events')) return r.abort();
      if (u.pathname === '/api/me') return j({ email: 'u@x.co', name: 'HR', role, stores: ['001'], editable: ['fulfillment_plan'], can_report_vacancy: true, can_add_position: false, can_comment: true, can_config_owners: false, can_reopen: true, status_edit: { external: false, internal: true } });
      if (u.pathname === '/api/lookups') return j(lk);
      if (u.pathname === '/api/vacancies' && r.request().method() === 'POST') { post = r.request().postDataJSON(); return j({ vacancy_id: 5, row_version: '1', headcount: 1, store_code: '001' }); }
      if (u.pathname === '/api/vacancies') { lists++; return j({ rows: [filled] }); }
      return j({ rows: [] }); });
    await pg.goto('http://localhost:4173/'); if (role === 'AREA_HR') await pg.locator('.areapick button').first().click(); await pg.waitForSelector('td[data-label]');
    await pg.locator('tbody').getByRole('button', { name: 'แจ้งตำแหน่งว่าง' }).click(); await pg.waitForSelector('.drawer');
    const d = pg.locator('.drawer');
    const eff = d.getByLabel('วันที่มีผลของพนักงาน (จำเป็น)'), start = d.getByLabel('วันที่ต้องการให้เริ่มสรรหา (จำเป็น)');
    const H1 = 'วันที่พนักงานคนเดิมพ้นตำแหน่ง ย้าย หรือโอนมีผลจริง', H2 = 'วันที่อยากให้ TA เริ่มสรรหา อาจเร็วกว่าวันที่มีผลเพื่อหาคนล่วงหน้า';
    check(`${role}: helper text under the effective-date field`, (await d.locator('#f-effective-help').innerText()) === H1 && (await eff.getAttribute('aria-describedby')) === 'f-effective-help');
    check(`${role}: helper text under the recruiting-start field`, (await d.locator('#f-start-help').innerText()) === H2 && (await start.getAttribute('aria-describedby')) === 'f-start-help');
    check(`${role}: helper text sits right under its own field`, await d.evaluate(() => document.getElementById('f-effective').nextElementSibling.id === 'f-effective-help' && document.getElementById('f-start').nextElementSibling.id === 'f-start-help'));
    // validation is unchanged: all three facts are still required, nothing is posted
    await d.locator('.infobox select').selectOption('Resignation');
    await d.getByRole('button', { name: 'บันทึก' }).click(); await pg.waitForTimeout(200);
    const errs = await d.locator('.err').allInnerTexts();
    check(`${role}: still required (reason + both dates), no dialog, no POST`, errs.includes('กรุณาระบุวันที่มีผลของพนักงาน') && errs.includes('กรุณาระบุวันที่ต้องการให้เริ่มสรรหา') && (await pg.getByRole('alertdialog').count()) === 0 && post === null);
    await eff.fill('2026-12-01'); await start.fill('2026-12-15');
    await d.getByRole('button', { name: 'บันทึก' }).click(); await pg.getByRole('alertdialog').waitFor();
    await pg.getByRole('button', { name: 'ยืนยันแจ้งตำแหน่งว่าง' }).click(); await pg.waitForSelector('[data-testid=reported]');
    const t = await pg.getByTestId('reported').innerText();
    check(`${role}: panel title + summary (store, position, headcount, both dates, plan)`, t.includes('แจ้งตำแหน่งว่างเรียบร้อยแล้ว') && t.includes('001 ลาดพร้าว') && t.includes('Bakery Manager') && t.includes('1 คน') && t.includes('01/12/2569') && t.includes('15/12/2569') && t.includes('ยังไม่ระบุ (TA จะกำหนด)') && t.includes('พนักงานลาออก (Resignation)'));
    check(`${role}: next step + how to cancel ("ยกเลิกการแจ้ง")`, t.includes('TA จะรับเรื่องและเริ่มสรรหา') && t.includes('ยกเลิกการแจ้ง'));
    check(`${role}: request body unchanged (reason + both dates sent as before)`, post && post.vacancy_reason === 'Resignation' && post.incumbent_effective_date === '2026-12-01' && post.requested_start_date === '2026-12-15' && post.store_code === '001');
    check(`${role}: no window.confirm / alert used`, dialogs === 0);
    const before = lists; await pg.getByTestId('reported').getByRole('button', { name: 'เสร็จสิ้น' }).click(); await pg.waitForTimeout(500);
    check(`${role}: Done closes the drawer and reloads the list`, (await pg.locator('.drawer').count()) === 0 && lists > before);
    await pg.close();
  }
  await b.close(); console.log(failed ? `${failed} FAILED` : 'all ok'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ERROR', e.message); process.exit(1); });
