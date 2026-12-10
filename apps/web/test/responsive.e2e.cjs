// Playwright mock: responsive check. 4 widths x 3 roles (HR_STORE, AREA_HR, ADMIN). Saves screenshots in apps/web/test-results/responsive/.
// Checks per page: no horizontal overflow of the document; wide tables scroll inside their own frame; touch targets >= 44x44 (<=768px);
// long text is ellipsised with a title. Run (vite preview on :4173): NODE_PATH=$(npm root -g) node apps/web/test/responsive.e2e.cjs
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const OUT = path.join(__dirname, '..', 'test-results', 'responsive'); fs.mkdirSync(OUT, { recursive: true });
const LONG_STORE = 'สาขาที่มีชื่อยาวมากๆๆๆ ลาดพร้าวพระราม9ถนนรัชดาภิเษกกรุงเทพมหานคร';
const LONG_POS = 'Assistant Fresh & Frozen Department Manager (Trainee) of the Very Long Position Title Example';
const base = { store_code: '001', store_name: LONG_STORE, department: 'Bakery', level: 'Section Manager', row_version: '1', headcount: 1, has_budget: true, recruiter_unlisted: false };
const open = { ...base, vacancy_id: 1, vacancy_no: 'VAC-000001', position_title: LONG_POS, is_open: true, row_type: 'open', cycle_no: 1, cycle_closed_at: null, fulfillment_plan: 'External Recruit', recruitment_status: 'Recruiting', recruiter: 'Somchai', vacancy_reason: 'Resignation', incumbent_effective_date: '2026-12-01', requested_start_date: '2026-12-15', requested: 1, dq: [] };
const rows = [open, { ...open, vacancy_id: 2, vacancy_no: 'VAC-000002', position_title: 'Dairy Lead', department: 'Dairy', recruiter: null }];
const lk = { domains: { fulfillment_plan: ['External Recruit', 'Internal Promote', 'Internal Transfer', 'Hold'].map(c => ({ code: c, label: c })), recruitment_status: ['Recruiting', 'Review CV', 'Interview', 'Hiring', 'Onboarding', 'Closed'].map(c => ({ code: c, label: c })), internal_progress: [{ code: 'In Progress', label: 'In Progress' }], hold_status: [{ code: 'Hold', label: 'Hold' }], vacancy_reason: [{ code: 'Resignation', label: 'พนักงานลาออก (Resignation)' }, { code: 'Other', label: 'อื่นๆ (ระบุ)' }] }, stores: [{ code: '001', name: LONG_STORE, last_confirmed_on: null }], departments: ['Bakery'], levels: ['Section Manager'], recruiters: ['Somchai'], facets: { levels: ['Section Manager'], regions: ['BKK'], recruiters: ['Somchai'] } };
const kpi = { budget_positions_total: 3008, total: 323, open: 120, dq_rate: 0.1, dq_rows: 3, confirmed_7d: 1, time_to_fill: { cycles: 4, avg_days: 10.9 }, aging: { '0-30': 1, '31-60': 0, '61-90': 0, '>90': 0, 'ยังไม่เริ่มสรรหา': 1 }, pipeline: { Recruiting: 1 }, pipeline_internal: { 'In Progress': 1 }, by_region: { BKK: 2 }, by_plan: { 'External Recruit': 1 }, workload: [{ recruiter: 'Somchai', open: 1, avg_aging: 5, aging_n: 1 }] };
const owners = { rows: Array.from({ length: 6 }, (_, i) => ({ department: 'Department with a rather long name number ' + i, recruiter: null, vacancies: 3, unassigned: 1 })), recruiters: ['Somchai'] };
const master = { rows: [{ recruiter_id: 1, display_name: 'Somchai', email: 'somchai.very.long.address@cpaxtra.co.th', is_active: 1, vacancies: 3, open_vacancies: 2, owner_departments: 1 }, { recruiter_id: 2, display_name: 'Old', email: 'o@x.co', is_active: 0, vacancies: 1, open_vacancies: 0, owner_departments: 0 }], unlisted: [] };
const ROLES = { HR_STORE: { stores: ['001'], editable: [], can_report_vacancy: true, can_add_position: false, can_comment: true, can_config_owners: false, can_reopen: true, can_void: true, status_edit: { external: false, internal: true } },
  AREA_HR: { stores: ['001'], editable: [], can_report_vacancy: true, can_add_position: false, can_comment: true, can_config_owners: false, can_reopen: true, can_void: true, status_edit: { external: false, internal: true } },
  ADMIN: { stores: null, editable: ['fulfillment_plan', 'recruiter'], can_report_vacancy: true, can_add_position: true, can_comment: true, can_config_owners: true, can_reopen: true, can_void: true, status_edit: { external: true, internal: true } } };
const WIDTHS = [375, 768, 1280, 1920];
let failed = 0; const check = (n, ok, extra = '') => { console.log(ok ? 'ok  ' : 'FAIL', n, ok ? '' : extra); if (!ok) failed++; };
/** document overflow + visible interactive elements smaller than 44x44 */
const probe = () => {
  const de = document.documentElement; const over = de.scrollWidth - de.clientWidth;
  const small = []; document.querySelectorAll('button, a[href], select, input:not([type=hidden]), [role=button], [role=tab], [role=menuitem], summary, textarea').forEach(e => {
    const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.display === 'none') return; const r = e.getBoundingClientRect(); if (!r.width || !r.height) return;
    if (e.type === 'checkbox' || e.type === 'radio' || e.closest('.sr-only') || e.classList.contains('sr-only')) return;
    // a visible target counts when its box OR its label wrapper (.hit margin trick) is >= 44 in both directions
    if (r.width < 43.5 || r.height < 43.5) small.push((e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
  });
  return { over, small };
};
(async () => {
  const b = await chromium.launch(); let shots = 0;
  for (const [role, perms] of Object.entries(ROLES)) for (const w of WIDTHS) {
    const ctx = await b.newContext({ viewport: { width: w, height: w < 600 ? 800 : 900 }, hasTouch: w < 900 }); const pg = await ctx.newPage();
    await pg.route('**/api/**', async r => { const u = new URL(r.request().url()); const j = o => r.fulfill({ json: o }); if (u.pathname.endsWith('/events')) return r.abort();
      if (u.pathname === '/api/me') return j({ email: 'u@x.co', name: role, role, ...perms }); if (u.pathname === '/api/lookups') return j(lk); if (u.pathname === '/api/kpi') return j(kpi);
      if (u.pathname === '/api/admin/owners') return j(owners); if (u.pathname === '/api/admin/recruiters') return j(master);
      if (u.pathname === '/api/budget/summary') return j({ budget_hc: 10, open_vacancy_hc: 4, no_budget_hc: 1, vacancy_rate: 0.4, over_budget_groups: 0, by_level: [] }); if (u.pathname === '/api/budget/no-budget') return j({ groups: 0, open_vacancy_hc: 0, rows: [] });
      if (u.pathname === '/api/admin/voids') return j({ days: 90, total: 0, by_store: [], recent: [] });
      if (u.pathname === '/api/vacancies') return j({ rows, total: 2, truncated: false }); const m = u.pathname.match(/^\/api\/vacancies\/(\d)$/); if (m) return j(rows[Number(m[1]) - 1]);
      return j({ rows: [] }); });
    const tag = `${role}@${w}`; const snap = async n => { await pg.screenshot({ path: path.join(OUT, `${role}-${w}-${n}.png`), fullPage: false }); shots++; };
    const audit = async view => { const r = await pg.evaluate(probe); check(`${tag} ${view}: no horizontal overflow`, r.over <= 0, `scrollWidth exceeds by ${r.over}px`); if (w <= 768) check(`${tag} ${view}: touch targets >= 44x44`, r.small.length === 0, r.small.slice(0, 5).join('; ')); };
    await pg.goto('http://localhost:4173/'); await pg.waitForSelector('td[data-label], .tablewrap, [data-testid=list]', { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(400);
    if (role === 'AREA_HR') { await audit('store picker'); await snap('picker'); await pg.locator('.areapick button').first().click(); await pg.waitForSelector('td[data-label]', { timeout: 5000 }).catch(() => {}); await pg.waitForTimeout(300); }
    await audit('list'); await snap('list');
    // long text: ellipsis (or wrap inside card) and title on the position cell
    const longOk = await pg.evaluate(t => { const el = [...document.querySelectorAll('.trunc,[title]')].find(e => e.textContent.includes(t.slice(0, 20))); if (!el) return 'no element'; const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); const par = el.closest('td,li,div,article'); const pr = par ? par.getBoundingClientRect() : { right: innerWidth }; return (r.right <= pr.right + 1 && (el.title || el.querySelector('[title]')) ) ? 'ok' : 'bad ' + r.right + ' > ' + pr.right + ' title=' + el.title; }, LONG_POS);
    check(`${tag} list: long position title stays inside its cell and has a title`, longOk === 'ok', longOk);
    await pg.locator('tbody tr, [data-row]').first().click().catch(() => {}); await pg.waitForSelector('.drawer', { timeout: 3000 }).catch(() => {}); await pg.waitForTimeout(300);
    if (await pg.locator('.drawer').count()) { await audit('drawer'); await snap('drawer'); await pg.keyboard.press('Escape'); await pg.waitForTimeout(300); if (await pg.getByRole('alertdialog').count()) await pg.getByRole('button').filter({ hasText: /Discard|ทิ้ง|ไม่บันทึก/ }).first().click().catch(() => {}); }
    if (role !== 'HR_STORE') {
      const dash = pg.getByRole('button', { name: /Dashboard|ภาพรวม/ }); if (await dash.count()) { await dash.first().click(); await pg.waitForSelector('.tile', { timeout: 4000 }).catch(() => {}); await pg.waitForTimeout(400); await audit('dashboard'); await snap('dashboard'); await pg.getByRole('button', { name: /Vacancies|รายการตำแหน่ง/ }).first().click().catch(() => {}); }
    }
    if (role === 'ADMIN') {
      await pg.getByRole('button', { name: 'Owner / Recruiter settings' }).click(); await pg.waitForSelector('table', { timeout: 4000 }).catch(() => {}); await pg.waitForTimeout(300);
      await audit('owner settings'); await snap('owners');
      // wide tables must scroll inside their own frame, never push the page
      const inner = await pg.evaluate(() => [...document.querySelectorAll('table')].map(t => { const f = t.closest('.tablewrap,[style*=overflow],.overflow-x-auto') ; return { w: t.scrollWidth, fw: f ? f.clientWidth : -1, sc: f ? getComputedStyle(f).overflowX : '' }; }));
      check(`${tag} owners: tables overflow only inside their frame`, inner.every(x => x.w <= x.fw || ['auto', 'scroll'].includes(x.sc)), JSON.stringify(inner));
    }
    await ctx.close();
  }
  await b.close(); console.log(`${shots} screenshots in ${OUT}`); console.log(failed ? `${failed} FAILED` : 'all ok'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ERROR', e.message); process.exit(1); });
