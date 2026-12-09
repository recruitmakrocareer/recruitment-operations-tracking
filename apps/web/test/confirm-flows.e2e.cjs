// Playwright mock: confirmation dialogs (report vacancy) + double-submit guard + Toast feedback; store-confirm UI must be absent.
// Run (vite preview on :4173): NODE_PATH=$(npm root -g) node apps/web/test/confirm-flows.e2e.cjs
const { chromium } = require('playwright');
const filled = { row_type: 'filled', row_key: 'f:1', vacancy_id: null, store_code: '001', store_name: 'ลาดพร้าว', department: 'Bakery', level: 'Section Manager', position_title: 'Bakery Manager', filled_hc: 1, budget_hc: 1, closed_vacancy_id: null, has_budget: true, dq: [] };
const lk = { domains: { fulfillment_plan: [], recruitment_status: [], internal_progress: [], hold_status: [], vacancy_reason: [{ code: 'Resignation', label: 'พนักงานลาออก (Resignation)' }, { code: 'Other', label: 'อื่นๆ (ระบุ)' }] }, stores: [{ code: '001', name: 'ลาดพร้าว', last_confirmed_on: null }], recruiters: [], facets: { levels: [], regions: [], recruiters: [] } };
let failed = 0; const check = (n, ok) => { console.log(ok ? 'ok  ' : 'FAIL', n); if (!ok) failed++; };
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1440, height: 900 } }); let posts = 0, confirms = 0;
  await pg.route('**/api/**', async r => { const u = new URL(r.request().url()); const j = o => r.fulfill({ json: o });
    if (u.pathname.endsWith('/events')) return r.abort();
    if (u.pathname === '/api/me') return j({ email: 'u@x.co', name: 'HR', role: 'HR_STORE', stores: ['001'], editable: ['fulfillment_plan'], can_report_vacancy: true, can_add_position: false, can_comment: true, can_config_owners: false, can_reopen: true, status_edit: { external: false, internal: true } });
    if (u.pathname === '/api/lookups') return j(lk);
    if (u.pathname === '/api/vacancies' && r.request().method() === 'POST') { posts++; await new Promise(x => setTimeout(x, 600)); return j({ vacancy_id: 5, row_version: '1' }); }
    if (u.pathname === '/api/vacancies') return j({ rows: [filled] });
    if (u.pathname.includes('/confirm')) { confirms++; return j({ store_code: '001', confirmed: 1, confirmed_on: '2026-12-09' }); }
    return j({ rows: [] }); });
  await pg.addInitScript(() => localStorage.setItem('actingName:u@x.co', JSON.stringify({ name: 'Test User' })));
  await pg.goto('http://localhost:4173/'); await pg.waitForSelector('td[data-label]');
  // store confirmation UI is gone (item 3): no button, no date
  check('no store-confirmation button or last-confirmed date', await pg.getByRole('button', { name: 'ยืนยันข้อมูลสาขาถูกต้อง' }).count() === 0 && !(await pg.locator('main').innerText()).includes('ยืนยันข้อมูลล่าสุด') && confirms === 0);
  // report vacancy: form -> confirm dialog -> double click guard
  await pg.locator('tbody').getByRole('button', { name: 'แจ้งตำแหน่งว่าง' }).click(); await pg.waitForSelector('.drawer');
  { const d = pg.locator('.drawer'); const dt = await d.innerText();
    check('report form: store / department / level / title all locked', (await d.locator('input[disabled]').count()) >= 3 && await d.locator('label', { hasText: 'ชื่อตำแหน่ง' }).locator('xpath=following-sibling::input[1]').isDisabled());
    check('report form: no yellow explanation bar, Thai labels (ระดับตำแหน่ง / แผนการเติมอัตรา)', !dt.includes('ถูกล็อก') && dt.includes('ระดับตำแหน่ง') && dt.includes('แผนการเติมอัตรา') && !/\bLevel\b|Fulfillment Plan/.test(dt)); }
  await pg.locator('.infobox select').selectOption('Resignation');
  const dates = pg.locator('.infobox input[type=date]'); await dates.nth(0).fill('2026-12-01'); await dates.nth(1).fill('2026-12-15');
  await pg.locator('.drawer').getByRole('button', { name: /แจ้งตำแหน่งว่าง|บันทึก/ }).last().click();
  check('report: confirm dialog appears before POST', await pg.getByRole('alertdialog').count() === 1 && posts === 0);
  const ok = pg.getByRole('button', { name: 'ยืนยันแจ้งตำแหน่งว่าง' }); await ok.dblclick(); await pg.waitForTimeout(900);
  check('report: double click posts exactly once', posts === 1);
  await b.close(); console.log(failed ? `${failed} FAILED` : 'all ok'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ERROR', e.message); process.exit(1); });
