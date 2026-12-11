// Playwright mock check: every role sees / does not see the controls its permissions allow, and screenshots at 1440 / 820 / 390.
// Run (after `npm run build -w @taw/web` and `npx vite preview --port 4173` in apps/web):
//   NODE_PATH=$(npm root -g) node apps/web/test/roles.e2e.cjs [outDir]
const { chromium } = require('playwright');
const out = process.argv[2] || null;
const base = { store_code: '001', store_name: 'ลาดพร้าว', department: 'Butchery', level: 'Section Manager', row_version: '1', headcount: 1, dq: [], is_open: true, cycle_closed_at: null, has_budget: true, row_type: 'open', recruiter_unlisted: false };
const rows = [
  { ...base, vacancy_id: 1, position_title: 'Butchery Manager', fulfillment_plan: 'External Recruit', recruitment_status: null, recruiter: null, vacancy_reason: 'Resignation', requested_start_date: '2026-12-15' },
  { ...base, vacancy_id: 2, department: 'Bakery', position_title: 'Bakery Manager', fulfillment_plan: 'External Recruit', recruitment_status: 'Interview', recruiter: 'Somchai' },
  { ...base, vacancy_id: 3, department: 'Frozen', position_title: 'Frozen Manager', fulfillment_plan: 'Internal Promote', recruitment_status: 'In Progress', recruiter: 'Somchai' },
  { ...base, vacancy_id: 4, department: 'HR', position_title: 'HR Manager', fulfillment_plan: null, recruitment_status: null, recruiter: null, dq: [{ code: 'NO_PLAN', message_th: 'ยังไม่ระบุ Fulfillment Plan' }] },
  { ...base, row_type: 'filled', row_key: 'f:1', vacancy_id: null, department: 'Fish & Seafood', position_title: 'Fish Manager', filled_hc: 1, budget_hc: 2, closed_vacancy_id: 77, is_open: null },
];
const lk = { domains: { fulfillment_plan: ['External Recruit', 'Internal Promote', 'Internal Transfer', 'Hold'].map(code => ({ code, label: code })), recruitment_status: ['Recruiting', 'Review CV', 'Interview', 'Hiring', 'Onboarding', 'Closed'].map(code => ({ code, label: code })), internal_progress: ['In Progress', 'Promote Done', 'Transfer Done'].map(code => ({ code, label: code })), hold_status: [{ code: 'Hold', label: 'Hold' }], vacancy_reason: [{ code: 'Resignation', label: 'พนักงานลาออก (Resignation)' }, { code: 'Other', label: 'อื่นๆ (ระบุ)' }] },
  stores: [{ code: '001', name: 'ลาดพร้าว', last_confirmed_on: '2026-12-01' }, { code: '002', name: 'รังสิต' }], recruiters: ['Somchai'], facets: { levels: ['Section Manager'], regions: ['BKK and Greater'], recruiters: ['Somchai'] }, departments: ['Butchery'], levels: ['Section Manager'] };
const kpi = { total: 322, open: 250, dq_rate: 0.02, dq_rows: 6, confirmed_7d: 0.4, time_to_fill: { cycles: 0, avg_days: null }, aging: { '0-30': 10, 'ยังไม่เริ่มสรรหา': 3 }, pipeline: { 'ยังไม่ระบุสถานะ': 5, Recruiting: 4 }, pipeline_internal: { 'In Progress': 2, 'Done (รอมีผล)': 1, Done: 0 }, by_region: { 'BKK and Greater': 100, '-': 1 }, by_plan: { 'External Recruit': 100 }, workload: [{ recruiter: 'Somchai', open: 12, avg_aging: 20 }] };
const bud = { budget_hc: 3008, open_vacancy_hc: 260, no_budget_hc: 0, vacancy_rate: 0.086, over_budget_groups: 0, by_level: [{ key: 'Section Manager', budget_hc: 2000, vacancy_hc: 180, no_budget_hc: 0, vacancy_rate: 0.09 }] };
const roles = {
  ADMIN: { stores: null, editable: ['fulfillment_plan', 'recruiter', 'department', 'level', 'position_title', 'headcount'], can_report_vacancy: true, can_add_position: true, can_comment: true, can_config_owners: true, can_reopen: true, status_edit: { external: true, internal: true } },
  TA: { stores: null, editable: ['recruiter'], can_report_vacancy: false, can_add_position: false, can_comment: true, can_config_owners: false, can_reopen: false, status_edit: { external: true, internal: false } },
  EXEC: { stores: null, editable: [], can_report_vacancy: false, can_add_position: false, can_comment: false, can_config_owners: false, can_reopen: false, status_edit: { external: false, internal: false } },
  AREA_HR: { stores: ['001', '002'], editable: ['fulfillment_plan'], can_report_vacancy: true, can_add_position: false, can_comment: true, can_config_owners: false, can_reopen: true, status_edit: { external: false, internal: true } },
  HR_STORE: { stores: ['001'], editable: ['fulfillment_plan'], can_report_vacancy: true, can_add_position: false, can_comment: true, can_config_owners: false, can_reopen: true, status_edit: { external: false, internal: true } },
};
const sizes = { desktop: [1440, 900], tablet: [820, 1000], mobile: [390, 844] };
let failed = 0;
const check = (name, ok) => { console.log(ok ? 'ok  ' : 'FAIL', name); if (!ok) failed++; };
(async () => {
  const b = await chromium.launch();
  for (const [role, perms] of Object.entries(roles)) {
    for (const [sz, [w, h]] of Object.entries(sizes)) {
      const pg = await b.newPage({ viewport: { width: w, height: h } });
      pg.on('pageerror', e => { console.log('PAGEERROR', role, sz, e.message); failed++; });
      await pg.route('**/api/**', r => { const u = r.request().url(); const j = o => r.fulfill({ json: o });
        if (u.includes('/events')) return r.abort();
        if (u.includes('/api/me')) return j({ email: 'u@x.co', name: role, role, ...perms });
        if (u.includes('/api/lookups')) return j(lk); if (u.includes('/api/kpi')) return j(kpi);
        if (u.includes('/api/budget/summary')) return j(bud); if (u.includes('/api/budget/no-budget')) return j({ rows: [], groups: 0, open_vacancy_hc: 0 });
        if (u.includes('/api/budget')) return r.fulfill({ status: 404, json: {} });
        if (u.includes('/api/vacancies')) return j({ rows: role === 'EXEC' || role === 'TA' || role === 'ADMIN' ? rows : rows });
        return j({ rows: [] }); });
      await pg.goto('http://localhost:4173/'); if (role === 'AREA_HR') await pg.locator('.areapick button').first().click(); await pg.waitForSelector('td[data-label], .empty', { timeout: 5000 });
      const body = await pg.locator('body').innerText();
      // TA Connect clean-up: brand, no checkbox, no store confirmation, no acting name, Dashboard menu per role
      check(`${role}/${sz}: header brand = TA Connect logo (alt) + page title`, (await pg.locator('header img[alt="TA Connect"]').count()) === 1 && (await pg.title()).startsWith('TA Connect') && !(await pg.locator('body').innerText()).includes('Vacancy Management'));
      check(`${role}/${sz}: no show-filled checkbox, no store-confirm button/date, no acting name`, (await pg.getByRole('checkbox').count()) === 0 && !body.includes('ยืนยันข้อมูลสาขา') && !body.includes('ยืนยันข้อมูลล่าสุด') && !body.includes('ผู้ดำเนินการ') && !body.includes('งานของสาขา') && !body.includes('มีคนครบตาม Budget'));
      check(`${role}/${sz}: Dashboard menu ${role === 'HR_STORE' ? 'hidden' : 'present'}`, (await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด)/ }).count() > 0) === (role !== 'HR_STORE'));
      check(`${role}/${sz}: no "รอ TA" status anywhere`, !(await pg.locator('body').innerText()).includes('รอ TA'));
      if (sz === 'mobile') check(`${role}: mobile header shows icon + TA Connect text`, await pg.locator('header .brandname').isVisible());
      if (sz === 'desktop') {
        check(`${role}: header shows role`, /ADMIN|TA|EXEC|AREA_HR|HR_STORE/.test(body));
        check(`${role}: + เพิ่มตำแหน่ง only for ADMIN`, (await pg.getByText(/^\+ (เพิ่มตำแหน่ง|Add position)$/).count() > 0) === (role === 'ADMIN'));
        check(`${role}: แจ้งตำแหน่งว่าง button only when can_report_vacancy`, (await pg.getByRole('button', { name: /^(แจ้งตำแหน่งว่าง|Report a vacancy)$/ }).count() > 0) === perms.can_report_vacancy);
        check(`${role}: อ่านอย่างเดียว badge only for EXEC`, /อ่านอย่างเดียว|Read-only/.test(body) === (role === 'EXEC'));
        const sels = await pg.locator('.qe').count();
        check(`${role}: quick-edit selects ${sels > 0 ? 'present' : 'absent'}`, role === 'EXEC' ? sels === 0 : sels > 0);
        check(`${role}: TA quick chips only for TA`, (await pg.getByRole('group', { name: /รายการที่ต้องดำเนินการ|Needs action/ }).count() > 0) === (role === 'TA'));
        check(`${role}: store box for HR_STORE, store picker for AREA_HR, neither for the rest`, (await pg.locator('.storebox').count() > 0) === (role === 'HR_STORE') && (await pg.locator('.areapick').count() > 0) === (role === 'AREA_HR'));
        check(`${role}: Owners menu only for ADMIN`, (await pg.getByRole('button', { name: /ตั้งค่า Owner \/ Recruiter|Owner \/ Recruiter settings/ }).count() > 0) === (role === 'ADMIN'));
        if (role === 'HR_STORE') check('HR_STORE: no store selector (own store only)', !body.includes('ทุกสาขา') && body.includes('สาขา 001 ลาดพร้าว'));
        if (role === 'TA') { // TA can set Progress Status / Recruiter on an open External row
          const st = pg.locator('tbody tr', { hasText: 'Butchery Manager' }).locator('.qe');
          check('TA: Progress Status + Recruiter editable on External row', (await st.count()) === 2);
          check('TA: no "รอ TA" quick chip', (await pg.getByRole('button', { name: 'รอ TA' }).count()) === 0); await pg.getByRole('button', { name: /^(ยังไม่มี Recruiter|No Recruiter)/ }).click(); await pg.waitForTimeout(150);
        }
        // mobile-style labels exist for the card view
        check(`${role}: cells carry data-label for card view`, (await pg.locator('td[data-label]').count()) > 0);
        if (out && role !== 'HR_STORE') { await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด)/ }).click(); await pg.waitForSelector('.tile'); await pg.waitForTimeout(250);
          const dbody = await pg.locator('body').innerText();
          check(`${role}: dashboard has as-of time, units and "ข้อมูลไม่เพียงพอ" for Time to Fill`, /ข้อมูล ณ|Data as of/.test(dbody) && /ข้อมูลไม่เพียงพอ|Not enough data/.test(dbody) && /รายการ|records/.test(dbody) && !dbody.includes('แถว'));
          await pg.screenshot({ path: `${out}/${role}-dashboard-${sz}.png` }); await pg.getByRole('button', { name: /^(รายการตำแหน่ง|Vacancies)$/ }).click(); await pg.waitForSelector('td[data-label]'); }
      }
      if (out) await pg.screenshot({ path: `${out}/${role}-list-${sz}.png`, fullPage: sz !== 'desktop' ? false : false });
      if (sz === 'mobile') check(`${role}: mobile shows cards (thead hidden, td display:flex)`, await pg.evaluate(() => getComputedStyle(document.querySelector('table.dt td')).display === 'flex'));
      await pg.close();
    }
  }
  await b.close();
  console.log(failed ? `${failed} FAILED` : 'all ok'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ERROR', e.message); process.exit(1); });
