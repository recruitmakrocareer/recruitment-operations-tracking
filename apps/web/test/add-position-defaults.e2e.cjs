// Playwright mock: ADMIN "Add position" form defaults. "Create a Vacancy" ticked, "Also add to the Budget" NOT ticked, "Budget HC (to add)" hidden until Budget is ticked.
// Checks the POST payload (mocked, nothing is created) and that a re-opened drawer returns to the defaults. All API calls are mocked.
// Run (vite preview on :4173): NODE_PATH=$(npm root -g) node apps/web/test/add-position-defaults.e2e.cjs
const { chromium } = require('playwright');
const base = { store_code: '001', store_name: 'Ladprao', department: 'Bakery', level: 'Section Manager', row_version: '1', headcount: 1, has_budget: true, recruiter_unlisted: false };
const open = { ...base, vacancy_id: 1, vacancy_no: 'VAC-000001', position_title: 'Baker', is_open: true, row_type: 'open', cycle_no: 1, cycle_closed_at: null, fulfillment_plan: 'External Recruit', recruitment_status: 'Recruiting', recruiter: 'Somchai', vacancy_reason: 'Resignation', incumbent_effective_date: '2026-12-01', requested_start_date: '2026-12-15', requested: 1, dq: [] };
const lk = { domains: { fulfillment_plan: [{ code: 'External Recruit', label: 'External Recruit' }], recruitment_status: [{ code: 'Recruiting', label: 'Recruiting' }], internal_progress: [{ code: 'In Progress', label: 'In Progress' }], hold_status: [{ code: 'Hold', label: 'Hold' }], vacancy_reason: [{ code: 'Resignation', label: 'Resignation' }] }, stores: [{ code: '001', name: 'Ladprao', last_confirmed_on: null }], departments: ['Bakery'], levels: ['Section Manager'], recruiters: ['Somchai'], facets: { levels: ['Section Manager'], regions: ['BKK'], recruiters: ['Somchai'] } };
const kpi = { budget_positions_total: 1, total: 1, open: 1, dq_rate: 0, dq_rows: 0, confirmed_7d: 0, time_to_fill: { cycles: 0, avg_days: 0 }, aging: {}, pipeline: {}, pipeline_internal: {}, by_region: {}, by_plan: {}, workload: [] };
const ADMIN = { stores: null, editable: ['fulfillment_plan', 'recruiter'], can_report_vacancy: true, can_add_position: true, can_comment: true, can_config_owners: true, can_reopen: true, can_void: true, status_edit: { external: true, internal: true } };
let failed = 0; const check = (n, ok, extra = '') => { console.log(ok ? 'ok  ' : 'FAIL', n, extra); if (!ok) failed++; };
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1440, height: 900 } }); const posts = []; let realWrites = 0;
  await pg.route('**/api/**', async r => { const u = new URL(r.request().url()); const m = r.request().method(); const j = o => r.fulfill({ json: o }); if (u.pathname.endsWith('/events')) return r.abort();
    if (m !== 'GET') { if (u.pathname === '/api/vacancies' && m === 'POST') { posts.push(r.request().postDataJSON()); return r.fulfill({ status: 201, json: { vacancy_id: 9, row_version: '1', headcount: 1, store_code: '001' } }); } realWrites++; return j({}); }
    if (u.pathname === '/api/me') return j({ email: 'admin@demo.local', name: 'ADMIN', role: 'ADMIN', ...ADMIN }); if (u.pathname === '/api/lookups') return j(lk); if (u.pathname === '/api/kpi') return j(kpi);
    if (u.pathname === '/api/vacancies') return j({ rows: [open], total: 1, truncated: false }); return j({ rows: [] }); });
  await pg.goto('http://localhost:4173/'); await pg.waitForSelector('td[data-label]', { timeout: 8000 });
  const D = pg.locator('.drawer'); const mk = () => D.getByLabel(/Create a Vacancy/), bud = () => D.getByLabel(/Also add to the Budget/), hc = () => D.getByText('Budget HC (to add)', { exact: true });
  const openForm = async () => { await pg.getByRole('button', { name: /^\+ Add position$/ }).click(); await D.waitFor(); await pg.waitForTimeout(150); };
  const closeForm = async () => { await pg.keyboard.press('Escape'); await pg.waitForTimeout(250); if (await pg.getByRole('alertdialog').count()) await pg.getByRole('button').filter({ hasText: /Discard|ทิ้ง|ไม่บันทึก/ }).first().click().catch(() => {}); await D.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {}); };
  const defaults = async tag => { check(`${tag}: "Create a Vacancy" is ticked`, await mk().isChecked()); check(`${tag}: "Also add to the Budget" is NOT ticked`, !(await bud().isChecked())); check(`${tag}: "Budget HC (to add)" is hidden`, (await hc().count()) === 0); };
  const fill = async () => { await D.locator('select').nth(0).selectOption('001'); await D.locator('select').nth(1).selectOption('__other__'); await D.locator('select').nth(2).selectOption('__other__');
    await D.locator('input[maxlength="80"]').nth(0).fill('QA Dept'); await D.locator('input[maxlength="80"]').nth(1).fill('QA Level'); await D.locator('label', { hasText: 'Position title' }).locator('xpath=following-sibling::input[1]').fill('QA Position');
    await D.locator('.infobox select').selectOption('Resignation'); await D.locator('#f-effective').fill('2026-12-01'); await D.locator('#f-start').fill('2026-12-15'); };
  const save = async () => { await D.getByRole('button', { name: /^Save$/ }).click(); await pg.getByRole('alertdialog').waitFor({ timeout: 3000 }); await pg.getByRole('button', { name: /^(Confirm report|ยืนยันแจ้งตำแหน่งว่าง)$/ }).click(); await pg.waitForSelector('[data-testid=reported]', { timeout: 4000 }); };
  // 1. defaults on first open
  await openForm(); await defaults('first open');
  // 2. ticking Budget shows the field (default value 1); unticking hides it again
  await bud().check(); check('Budget ticked: "Budget HC (to add)" is shown', (await hc().count()) === 1 && (await D.locator('input[type=number]').inputValue()) === '1');
  await bud().uncheck(); check('Budget unticked again: field hidden', (await hc().count()) === 0);
  check('no-Budget hint (noBudgetHint) still shown, no extra warning dialog', (await D.getByText(/shows as "No Budget"/).count()) === 1 && (await pg.getByRole('alertdialog').count()) === 0);
  // 3. a re-opened drawer returns to the defaults even after the previous one was changed
  await bud().check(); await mk().uncheck(); await closeForm(); await openForm(); await defaults('re-opened after changing both boxes');
  // 4. POST with defaults
  await fill(); await save(); const p1 = posts[0];
  check('POST (defaults): add_to_budget = false', p1 && p1.add_to_budget === false, JSON.stringify({ add_to_budget: p1?.add_to_budget })); check('POST (defaults): create_vacancy = true', p1 && p1.create_vacancy === true);
  check('POST (defaults): no budget_hc sent', p1 && !('budget_hc' in p1));
  await pg.getByTestId('reported').getByRole('button').first().click(); await D.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});
  // 5. POST with Budget ticked
  await openForm(); await defaults('re-opened after a save'); await fill(); await bud().check(); await D.locator('input[type=number]').fill('3'); await save(); const p2 = posts[1];
  check('POST (Budget ticked): add_to_budget = true', p2 && p2.add_to_budget === true); check('POST (Budget ticked): budget_hc = 3', p2 && p2.budget_hc === 3); check('POST (Budget ticked): create_vacancy = true', p2 && p2.create_vacancy === true);
  check('exactly 2 POSTs, all mocked; no other write call reached the (mock) API', posts.length === 2 && realWrites === 0, `posts=${posts.length} otherWrites=${realWrites}`);
  await b.close(); console.log(failed ? `\n${failed} FAILED` : '\nall ok'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
