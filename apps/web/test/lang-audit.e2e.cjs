// Playwright mock: language audit. Opens every page / card / drawer / dialog as ADMIN, TA and EXEC and fails on any Thai text that is not
// (a) data from the mock (the store name below), or (b) the allowed "EN · TH" form (status / plan names, tooltips). Store HR keeps Thai: checked for the main headings.
// Run (vite preview on :4173): NODE_PATH=$(npm root -g) node apps/web/test/lang-audit.e2e.cjs
const { chromium } = require('playwright');
const STORE = 'ลาดพร้าว', REASON_TH = 'พนักงานลาออก (Resignation)'; // data: store name; lookup label of a reason
const base = { store_code: '001', store_name: STORE, department: 'Bakery', level: 'Section Manager', row_version: '1', headcount: 1, has_budget: true, recruiter_unlisted: false };
const open = { ...base, vacancy_id: 1, vacancy_no: 'VAC-000001', position_title: 'Bakery Manager', is_open: true, row_type: 'open', cycle_no: 1, cycle_closed_at: null, fulfillment_plan: 'External Recruit', recruitment_status: 'Recruiting', recruiter: null, vacancy_reason: 'Resignation', incumbent_effective_date: '2026-12-01', requested_start_date: '2026-12-15', requested: 1,
  dq: [{ code: 'NO_PLAN', message_th: 'ยังไม่ระบุแผนการเติมอัตรา' }], recruitment_status_changed_at: '2026-12-02T03:00:00Z', recruitment_status_changed_by: 'Somchai' };
const open2 = { ...open, vacancy_id: 2, vacancy_no: 'VAC-000002', department: 'Dairy', position_title: 'Dairy Lead', fulfillment_plan: 'Internal Promote', recruitment_status: 'Promote Done', effective_date: '2026-12-20', dq: [] };
const closed = { ...base, vacancy_id: 3, vacancy_no: 'VAC-000003', department: 'Frozen', position_title: 'Frozen Lead', is_open: false, row_type: 'closed', cycle_no: 1, cycle_closed_at: '2026-01-01T00:00:00Z', fulfillment_plan: 'External Recruit', recruitment_status: 'Closed', recruiter: 'Somchai', dq: [] };
const filled = { row_type: 'filled', row_key: 'f:1', vacancy_id: null, ...base, department: 'Produce', position_title: 'Produce Lead', filled_hc: 1, budget_hc: 1, closed_vacancy_id: null, dq: [] };
const lk = { domains: { fulfillment_plan: ['External Recruit', 'Internal Promote', 'Internal Transfer', 'Hold'].map(c => ({ code: c, label: c })), recruitment_status: ['Recruiting', 'Review CV', 'Interview', 'Hiring', 'Onboarding', 'Closed'].map(c => ({ code: c, label: c })), internal_progress: ['In Progress', 'Promote Done', 'Transfer Done'].map(c => ({ code: c, label: c })), hold_status: [{ code: 'Hold', label: 'Hold' }],
  vacancy_reason: [{ code: 'Resignation', label: REASON_TH }, { code: 'Transfer Out', label: 'โอนย้าย (Transfer Out)' }, { code: 'Promotion', label: 'ปรับตำแหน่ง/เลื่อนตำแหน่ง (Promotion)' }, { code: 'Other', label: 'อื่นๆ (ระบุ)' }] },
  stores: [{ code: '001', name: STORE, last_confirmed_on: null }], departments: ['Bakery'], levels: ['Section Manager'], recruiters: ['Somchai'], facets: { levels: ['Section Manager'], regions: ['BKK'], recruiters: ['Somchai'] } };
const kpi = { budget_positions_total: 3008, total: 3, open: 2, dq_rate: 0.1, dq_rows: 1, confirmed_7d: 0, time_to_fill: { cycles: 4, avg_days: 10.9 }, aging: { '0-30': 1, '31-60': 0, '61-90': 0, '>90': 0, 'ยังไม่เริ่มสรรหา': 1 }, pipeline: { Recruiting: 1, 'ยังไม่ระบุสถานะ': 1 }, pipeline_internal: { 'In Progress': 1, 'Done (รอมีผล)': 1, Done: 0 }, by_region: { BKK: 2, '-': 1 }, by_plan: { 'External Recruit': 1, __closed__: 1, '__none__': 1 }, workload: [{ recruiter: 'Somchai', open: 1, avg_aging: 5, aging_n: 1 }, { recruiter: null, open: 1, avg_aging: null, aging_n: 0 }] };
const bud = { budget_hc: 10, open_vacancy_hc: 4, no_budget_hc: 1, vacancy_rate: 0.4, over_budget_groups: 1, by_level: [{ key: 'Section Manager', budget_hc: 10, vacancy_hc: 4, no_budget_hc: 1, vacancy_rate: 0.4 }] };
const nb = { groups: 1, open_vacancy_hc: 1, rows: [{ store_code: '001', store_name: STORE, department: 'Bakery', level: 'Section Manager', vacancy_hc: 1, vacancy_rows: 1 }] };
const voids = { days: 90, total: 1, by_store: [{ store_code: '001', store_name: STORE, count: 1 }], recent: [{ vacancy_id: 9, cycle_no: 1, store_code: '001', store_name: STORE, position_title: 'Bakery Manager', voided_by: 'HR One', voided_at: '2026-12-03T03:00:00Z', void_note: 'typo' }] };
const cycles = [{ cycle_no: 1, opened_at: '2026-12-01T03:00:00Z', recruiting_started_at: null, closed_at: null, days: null, vacancy_reason: 'Resignation', incumbent_effective_date: '2026-12-01', requested_start_date: '2026-12-15' }, { cycle_no: 2, opened_at: '2026-12-05T03:00:00Z', voided_at: '2026-12-06T03:00:00Z', voided_by: 'HR One' }];
const audit = [{ at_utc: '2026-12-02T03:00:00Z', acting_name: 'Somchai', action: 'UPDATE', field: 'recruitment_status', old_value: 'Recruiting', new_value: 'Interview' }, { at_utc: '2026-12-03T03:00:00Z', acting_name: 'HR One', action: 'VOID', field: 'cycle', old_value: 'x', new_value: 'y' }, { at_utc: '2026-12-04T03:00:00Z', acting_name: 'HR One', action: 'CREATE', field: null, new_value: null }];
const owners = { rows: [{ department: 'Bakery', recruiter: null, vacancies: 3, unassigned: 1 }], recruiters: ['Somchai'] };
const master = { rows: [{ recruiter_id: 1, display_name: 'Somchai', email: 's@x.co', is_active: 1, vacancies: 3, open_vacancies: 2, owner_departments: 1 }], unlisted: [{ display_name: 'Legacy', vacancies: 1 }] };
const ROLES = { ADMIN: { stores: null, editable: ['fulfillment_plan', 'recruiter'], can_report_vacancy: true, can_add_position: true, can_comment: true, can_config_owners: true, can_reopen: true, can_void: true, status_edit: { external: true, internal: true } },
  TA: { stores: null, editable: ['recruiter'], can_report_vacancy: false, can_add_position: false, can_comment: true, can_config_owners: false, can_reopen: false, can_void: true, status_edit: { external: true, internal: false } },
  EXEC: { stores: null, editable: [], can_report_vacancy: false, can_add_position: false, can_comment: false, can_config_owners: false, can_reopen: false, can_void: false, status_edit: { external: false, internal: false } } };
const THAI = /[฀-๿]/;
/** Thai left in a text after removing mock data; "EN · TH" lines are the allowed bilingual form */
// Thai explanation of a plan/status code shown as the small second line under the English code (by design: "EN + ไทย")
const CODE_TH = ['สรรหาจากภายนอก','เลื่อนตำแหน่งพนักงานภายใน','โยกย้ายพนักงานภายใน','ชะลอการเติมอัตรา','กำลังสรรหา','คัดกรองใบสมัคร','สัมภาษณ์','เสนอจ้าง','เตรียมเริ่มงาน','ปิดการสรรหา','กำลังดำเนินการ','เลื่อนตำแหน่งเรียบร้อย','โยกย้ายเรียบร้อย'];
const residue = txt => txt.split('\n').map(l => l.replace(new RegExp(STORE, 'g'), '').replace(REASON_TH, '').replace(/โอนย้าย \(Transfer Out\)|ปรับตำแหน่ง\/เลื่อนตำแหน่ง \(Promotion\)|อื่นๆ \(ระบุ\)/g, '')).filter(l => !CODE_TH.includes(l.trim()) && THAI.test(l) && !/[A-Za-z][^\n·]*·\s*[฀-๿]/.test(l));
let failed = 0; const check = (n, ok, extra = '') => { console.log(ok ? 'ok  ' : 'FAIL', n, ok ? '' : extra); if (!ok) failed++; };
(async () => {
  const b = await chromium.launch();
  for (const [role, perms] of Object.entries(ROLES)) {
    const pg = await b.newPage({ viewport: { width: 1440, height: 1000 } });
    await pg.route('**/api/**', async r => { const u = new URL(r.request().url()); const j = o => r.fulfill({ json: o });
      if (u.pathname.endsWith('/events')) return r.abort();
      if (u.pathname === '/api/me') return j({ email: 'u@x.co', name: role, role, ...perms });
      if (u.pathname === '/api/lookups') return j(lk); if (u.pathname === '/api/kpi') return j(kpi); if (u.pathname === '/api/budget/summary') return j(bud); if (u.pathname === '/api/budget/no-budget') return j(nb);
      if (u.pathname.startsWith('/api/budget/store')) return j({ store_code: '001', rows: [{ department: 'Bakery', level: 'Section Manager', budget_hc: 2, vacancy_hc: 3, vacancy_rate: 1.5, no_budget: false }, { department: 'Dairy', level: 'Section Manager', budget_hc: 0, vacancy_hc: 1, vacancy_rate: null, no_budget: true }] });
      if (u.pathname === '/api/admin/voids') return j(voids); if (u.pathname === '/api/admin/owners') return j(owners); if (u.pathname === '/api/admin/recruiters') return j(master);
      if (/\/cycles$/.test(u.pathname)) return j({ rows: cycles }); if (/\/audit$/.test(u.pathname)) return j({ rows: audit }); if (/\/comments$/.test(u.pathname)) return j({ rows: [{ comment_id: 1, author_name: 'Somchai', author_role: 'TA', created_at: '2026-12-02T03:00:00Z', body: 'called the candidate' }] });
      if (u.pathname === '/api/vacancies') { const only = u.searchParams.get('q') === 'nothing'; return j({ rows: only ? [] : [open, open2, closed, filled], total: 4, truncated: false, ...(u.searchParams.get('facets') ? { facets: { total: 3, by_status: { Recruiting: 1 }, no_recruiter: 1 } } : {}) }); }
      const m = u.pathname.match(/^\/api\/vacancies\/(\d)$/); if (m) return j([open, open2, closed][Number(m[1]) - 1]);
      return j({ rows: [] }); });
    const seen = {}; const audit1 = async (view, extra = '') => {
      const t = await pg.evaluate(() => { const o = [document.body.innerText]; document.querySelectorAll('[aria-label],[placeholder],option').forEach(e => { o.push(e.getAttribute('aria-label') || '', e.getAttribute('placeholder') || '', e.tagName === 'OPTION' ? e.textContent : ''); }); return o.join('\n'); });
      const bad = residue(t + extra); seen[view] = bad; check(`${role} · ${view}: no Thai-only text`, bad.length === 0, JSON.stringify(bad.slice(0, 6)));
    };
    await pg.goto('http://localhost:4173/'); await pg.waitForSelector('td[data-label]'); await pg.waitForTimeout(300);
    await audit1('list (header, tabs, filter bar, table, badges)');
    check(`${role}: tabs in English`, (await pg.locator('nav').innerText()).startsWith('Vacancies') && /Dashboard/.test(await pg.locator('nav').innerText()) && !/ภาพรวม/.test(await pg.locator('nav').innerText()));
    await pg.locator('[data-filter-trigger]').click(); await audit1('filter menu (fields)'); await pg.getByRole('menuitem').nth(1).click(); await audit1('filter menu (values)'); await pg.keyboard.press('Escape'); await pg.keyboard.press('Escape');
    await pg.getByRole('textbox').first().fill('nothing'); await pg.waitForTimeout(500); await audit1('empty state (filtered)'); await pg.getByRole('button', { name: 'Clear filters' }).click(); await pg.waitForTimeout(400);
    await pg.locator('tbody tr', { hasText: 'Bakery Manager' }).first().click(); await pg.waitForSelector('.drawer'); await pg.waitForTimeout(300); await pg.locator('.drawer details.budget summary').click().catch(() => {});
    await audit1('drawer (open position: info, cycles, history, notes, budget)');
    if (perms.can_void) { await pg.getByRole('button', { name: 'Cancel report', exact: true }).click(); await pg.getByRole('alertdialog').waitFor(); await audit1('dialog: cancel report'); await pg.getByRole('button', { name: 'Cancel', exact: true }).click(); await pg.waitForTimeout(200); }
    if (role === 'ADMIN') {
      await pg.locator('.drawer select').filter({ has: pg.locator('option', { hasText: 'Hold' }) }).first().selectOption('Hold'); await pg.locator('.drawer').getByRole('button', { name: 'Save', exact: true }).click(); await pg.waitForSelector('[role=dialog]'); await audit1('dialog: Hold needs a note');
      await pg.getByRole('button', { name: 'Cancel', exact: true }).last().click(); await pg.waitForTimeout(200);
    }
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(300); if (await pg.getByRole('alertdialog').count()) { await pg.getByRole('button', { name: 'Discard' }).click(); await pg.waitForTimeout(200); }
    if (role === 'ADMIN') { await pg.getByRole('button', { name: '+ Add position' }).click(); await pg.waitForSelector('.drawer'); await pg.waitForTimeout(300); await audit1('add-position form'); await pg.keyboard.press('Escape'); await pg.waitForTimeout(300); if (await pg.getByRole('alertdialog').count()) await pg.getByRole('button', { name: 'Discard' }).click(); }
    await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด)/ }).click(); await pg.waitForSelector('.tile'); await pg.waitForTimeout(500); await audit1('Dashboard (cards, bars, tables, voids)');
    await pg.locator('.tile button[aria-label]').first().focus(); await pg.waitForSelector('[role=tooltip]'); const tip = await pg.locator('[role=tooltip]').first().innerText();
    check(`${role}: ⓘ tooltip leads with English`, /^Every position ever reported vacant/.test(tip.trim()));
    if (role === 'ADMIN') { await pg.getByRole('button', { name: 'Owner / Recruiter settings' }).click(); await pg.waitForSelector('table'); await pg.waitForTimeout(300); await audit1('Owner / Recruiter settings'); }
    await pg.close();
  }
  // store HR keeps Thai first
  { const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
    await pg.route('**/api/**', async r => { const u = new URL(r.request().url()); const j = o => r.fulfill({ json: o }); if (u.pathname.endsWith('/events')) return r.abort();
      if (u.pathname === '/api/me') return j({ email: 'u@x.co', name: 'HR', role: 'HR_STORE', stores: ['001'], editable: [], can_report_vacancy: true, can_add_position: false, can_comment: true, can_config_owners: false, can_reopen: true, can_void: true, status_edit: { external: false, internal: true } });
      if (u.pathname === '/api/lookups') return j(lk); if (u.pathname === '/api/vacancies') return j({ rows: [open, closed, filled] }); return j({ rows: [] }); });
    await pg.goto('http://localhost:4173/'); await pg.waitForSelector('td[data-label]');
    const nav = await pg.locator('nav').innerText(); const hd = (await pg.locator('thead th').allInnerTexts()).join('|');
    check('HR_STORE: Thai first (tabs, headers, filter bar)', nav.trim() === 'รายการตำแหน่ง' && hd.includes('สาขา') && hd.includes('ผู้รับผิดชอบ') && (await pg.locator('main').innerText()).includes('เพิ่มตัวกรอง') && (await pg.locator('main').innerText()).includes('ยังไม่ได้ใช้ตัวกรอง'));
    await pg.close(); }
  await b.close(); console.log(failed ? `${failed} FAILED` : 'all ok'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ERROR', e.message); process.exit(1); });
