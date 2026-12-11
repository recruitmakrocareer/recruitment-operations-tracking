// Playwright mock: default list = open vacancies only (ADMIN/TA/EXEC), HR sees Budget view; closed rows never above open rows; Dashboard drills; Vacancy Rate card shows one basis line.
// Run (vite preview on :4173): NODE_PATH=$(npm root -g) node apps/web/test/list-default.e2e.cjs
const { chromium } = require('playwright');
const base = { store_code: '001', store_name: 'ลาดพร้าว', department: 'Butchery', level: 'Section Manager', row_version: '1', headcount: 1, dq: [], cycle_closed_at: null, has_budget: true, recruiter_unlisted: false, recruiter: null, fulfillment_plan: 'External Recruit', recruitment_status: null };
const closedRow = { ...base, vacancy_id: 9, department: 'Aaa Closed', position_title: 'Closed SGM', is_open: false, recruitment_status: 'Promote Done', fulfillment_plan: 'Internal Promote' };
const openRow = { ...base, vacancy_id: 1, department: 'Zzz Open', position_title: 'Open SGM', is_open: true };
const lk = { domains: { fulfillment_plan: ['External Recruit', 'Internal Promote', 'Internal Transfer', 'Hold'].map(code => ({ code })), recruitment_status: [], internal_progress: [], hold_status: [], vacancy_reason: [] }, stores: [{ code: '001', name: 'ลาดพร้าว' }], recruiters: [], facets: { levels: [], regions: [], recruiters: [] }, departments: [], levels: [] };
const kpi = { total: 322, open: 250, dq_rate: 0, dq_rows: 0, confirmed_7d: 0, time_to_fill: { cycles: 0, avg_days: null }, aging: {}, pipeline: {}, pipeline_internal: {}, by_region: { 'BKK and Greater': 100 }, by_plan: {}, workload: [] };
const bud = { budget_hc: 3008, open_vacancy_hc: 260, no_budget_hc: 0, vacancy_rate: 0.086, over_budget_groups: 0, by_level: [] };
const roles = {
  ADMIN: { stores: null, editable: [], can_report_vacancy: true, can_add_position: true, can_comment: true, can_config_owners: true, can_reopen: true, status_edit: { external: true, internal: true } },
  TA: { stores: null, editable: ['recruiter'], can_report_vacancy: false, can_add_position: false, can_comment: true, can_config_owners: false, can_reopen: false, status_edit: { external: true, internal: false } },
  EXEC: { stores: null, editable: [], can_report_vacancy: false, can_add_position: false, can_comment: false, can_config_owners: false, can_reopen: false, status_edit: { external: false, internal: false } },
  HR_STORE: { stores: ['001'], editable: ['fulfillment_plan'], can_report_vacancy: true, can_add_position: false, can_comment: true, can_config_owners: false, can_reopen: true, status_edit: { external: false, internal: true } },
};
const hrRole = r => r === 'HR_STORE' || r === 'AREA_HR';
let failed = 0; const check = (n, ok) => { console.log(ok ? 'ok  ' : 'FAIL', n); if (!ok) failed++; };
(async () => {
  const b = await chromium.launch();
  for (const [role, perms] of Object.entries(roles)) {
    const pg = await b.newPage({ viewport: { width: 1440, height: 900 } }); const urls = [];
    await pg.route('**/api/**', r => { const u = new URL(r.request().url()); const j = o => r.fulfill({ json: o });
      if (u.pathname.endsWith('/events')) return r.abort();
      if (u.pathname === '/api/me') return j({ email: 'u@x.co', name: role, role, ...perms });
      if (u.pathname === '/api/lookups') return j(lk); if (u.pathname === '/api/kpi') return j(kpi);
      if (u.pathname === '/api/budget/summary') return j(bud); if (u.pathname.startsWith('/api/budget')) return j({ rows: [], groups: 0, open_vacancy_hc: 0 });
      if (u.pathname === '/api/vacancies') { urls.push(u.search); const sp = u.searchParams;
        // API without include_filled returns closed first by id (as the real one orders by store, vacancy_id)
        const all = [closedRow, openRow]; const rows = sp.get('open') === '1' ? all.filter(x => x.is_open) : all;
        return j({ rows: sp.get('include_filled') ? rows.map(x => ({ ...x, row_type: x.is_open ? 'open' : 'closed' })) : rows }); }
      return j({ rows: [] }); });
    await pg.goto('http://localhost:4173/'); await pg.waitForSelector('td[data-label]'); await pg.waitForTimeout(400);
    const heads = (await pg.locator('thead th').allInnerTexts()).map(t => t.trim()).join('|');
    check(`${role}: column headers in the reader's language`, heads === (hrRole(role) ? 'สาขา|แผนก|ตำแหน่ง|ระดับตำแหน่ง|แผนการเติมอัตรา|สถานะ|ผู้รับผิดชอบ' : 'Store|Department|Position|Position Level|Fulfillment Plan|Status|Recruiter'));
    await pg.getByRole('columnheader', { name: hrRole(role) ? 'สถานะ' : 'Status', exact: true }).getByRole('button').hover(); await pg.waitForTimeout(500);
    check(`${role}: header tooltip shows full name`, (await pg.getByRole('tooltip').first().innerText()).includes('Progress Status'));
    await pg.mouse.move(700, 800);
    const nQe = await pg.locator('tbody .qe').count(); const nChev = await pg.locator('tbody .qe svg').count();
    check(`${role}: editable cells (${nQe}) have a chevron, read-only cells none`, role === 'EXEC' ? nQe === 0 : nQe > 0 && nChev >= nQe);
    const planCell = (await pg.locator('tbody tr.row').first().locator('td[data-label="' + (hrRole(role) ? 'แผนการเติมอัตรา' : 'Fulfillment Plan') + '"]').innerText()).trim();
    check(`${role}: plan cell short, one language (${planCell})`, hrRole(role) ? planCell === 'สรรหาภายนอก' : planCell === 'External Recruit');
    const q = pg.locator('tbody tr.row').first().locator('td[data-label="' + (hrRole(role) ? 'แผนการเติมอัตรา' : 'Fulfillment Plan') + '"] .qe');
    if (await q.count()) { await q.click(); const opt = (await pg.getByRole('option').nth(1).innerText()).trim(); check(`${role}: dropdown keeps full "EN · ไทย" (${opt})`, opt.includes(' · ')); await pg.keyboard.press('Escape'); }
    const text = await pg.locator('tbody').innerText(); const hr = role === 'HR_STORE';
    const last = () => urls[urls.length - 1] || '';
    check(`${role}: no "แสดงตำแหน่งที่ไม่ว่าง" checkbox`, (await pg.getByLabel('แสดงตำแหน่งที่ไม่ว่าง').count()) === 0 && (await pg.getByRole('checkbox').count()) === 0);
    check(`${role}: every position always requested (include_filled=1, no open)`, last().includes('include_filled=1') && !last().includes('open='));
    check(`${role}: default list shows closed and open rows`, text.includes('Closed SGM') && text.includes('Open SGM'));
    const rowsTxt = await pg.locator('tbody tr').allInnerTexts();
    check(`${role}: open row above closed row`, rowsTxt.findIndex(t => t.includes('Open SGM')) < rowsTxt.findIndex(t => t.includes('Closed SGM')));
    await pg.getByRole('columnheader', { name: hrRole(role) ? 'แผนก' : 'Department', exact: true }).click(); await pg.waitForTimeout(150);
    const r2 = await pg.locator('tbody tr').allInnerTexts();
    check(`${role}: open row stays on top when sorted by department`, r2.findIndex(t => t.includes('Open SGM')) < r2.findIndex(t => t.includes('Closed SGM')));
    // new filter "สถานะตำแหน่ง" (open=1 / open=0) through the toolbar
    await pg.getByRole('button', { name: hrRole(role) ? 'เพิ่มตัวกรอง' : 'Add filter' }).click(); await pg.getByRole('menuitem', { name: /สถานะตำแหน่ง|Position state/ }).click(); await pg.getByRole('menuitemradio', { name: hrRole(role) ? 'ว่าง' : 'Vacant', exact: true }).click(); await pg.waitForTimeout(500);
    check(`${role}: filter สถานะตำแหน่ง=ว่าง -> open=1 + chip`, last().includes('open=1') && last().includes('include_filled=1') && (await pg.getByText(/สถานะตำแหน่ง|Position state/).count()) > 0 && !(await pg.locator('tbody').innerText()).includes('Closed SGM'));
    // legacy link ?filled=1 is ignored without an error
    await pg.goto('http://localhost:4173/?filled=1'); await pg.waitForSelector('td[data-label]'); await pg.waitForTimeout(400);
    check(`${role}: legacy ?filled=1 ignored (no param sent, no error)`, !/(^|&)filled=/.test(last()) && !(await pg.evaluate(() => location.search)).includes('filled=') && (await pg.locator('tbody tr').count()) === 2);
    if (!hr) {
      await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด)/ }).click(); await pg.waitForSelector('.tile');
      const dt = await pg.locator('main').innerText();
      check(`${role}: Vacancy Rate card shows basis once`, (dt.match(/open HC with a Budget ÷ Budget HC/g) || []).length === 1 && !dt.includes('อัตราว่าง (กลุ่มที่มี Budget)'));
      await pg.locator('.tile', { hasText: 'Positions in the system' }).first().click(); await pg.waitForSelector('td[data-label]'); await pg.waitForTimeout(400);
      check(`${role}: total card drill has no filled param`, last().includes('include_filled=1') && !(await pg.evaluate(() => location.search)).includes('filled='));
      await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด)/ }).click(); await pg.waitForSelector('.tile');
      await pg.locator('.tile', { hasText: 'Open positions' }).first().click(); await pg.waitForSelector('td[data-label]'); await pg.waitForTimeout(400);
      check(`${role}: open card drill -> open=1 chip "สถานะตำแหน่ง · ว่าง"`, last().includes('open=1') && /Position state/.test(await pg.locator('main').innerText()));
    }
    await pg.close();
  }
  await b.close(); console.log(failed ? `${failed} FAILED` : 'all ok'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ERROR', e.message); process.exit(1); });
