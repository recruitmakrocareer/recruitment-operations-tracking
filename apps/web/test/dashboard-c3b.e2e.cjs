// Playwright mock: Dashboard C3b (Drill Down table, Workload table, error state that must not follow the user to another page).
// It checks the UI and the requests it sends; it does NOT verify what the API returns for a filter or its scope (apps/api/test/*.int.test.ts on vacancy_test).
// Run (vite preview on :4173, or BASE=http://localhost:PORT): NODE_PATH=$(npm root -g) node apps/web/test/dashboard-c3b.e2e.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:4173';
const THAI = /[฀-๿]/;
const perms = { can_report_vacancy: false, can_add_position: false, can_comment: true, can_config_owners: false, can_reopen: false, can_void: false, status_edit: { external: false, internal: false } };
const LK = { domains: { fulfillment_plan: [], recruitment_status: [], internal_progress: [], hold_status: [], vacancy_reason: [] }, stores: [{ code: '001', name: 'ลาดพร้าว', name_en: 'Ladprao', last_confirmed_on: null }, { code: '002', name: 'ปิ่นเกล้า', name_en: 'Pinklao', last_confirmed_on: null }],
  departments: ['Fresh', 'Frozen'], levels: ['SGM'], recruiters: [], facets: { levels: ['SGM'], regions: ['BKK and Greater', 'North', 'South'], recruiters: [] } };
const NO_STATUS = 'ยังไม่ระบุสถานะ';
const MULT = { '': 1, North: 10, South: 100, 'BKK and Greater': 1000 };
const kpiOf = (region) => { const m = MULT[region] ?? 7; return { budget_positions_total: 3008 * m, total: 323 * m, open: 269 * m, dq_rate: 0.015, dq_rows: 5, confirmed_7d: 0, time_to_fill: { cycles: 4, avg_days: 10.9 }, time_to_fill_by_group: { external: { cycles: 3, avg_days: 12.5 }, internal: { cycles: 1, avg_days: 4 } },
  pipeline: { [NO_STATUS]: m, Recruiting: 2 * m }, pipeline_internal: { 'In Progress': m, 'Done (รอมีผล)': m, Done: m }, aging: { '0-30': m, '31-60': m, '61-90': m, '>90': m, 'ยังไม่เริ่มสรรหา': m }, by_region: { North: m, '-': m },
  by_plan: { 'External Recruit': 269 * m, 'Internal Promote': 0, 'Internal Transfer': 0, Hold: 0, __none__: 0, __closed__: 54 },
  workload: [{ recruiter: 'Somchai', open: 2 * m, avg_aging: null, aging_n: 0 }, { recruiter: 'Mali', open: 3 * m, avg_aging: 12.5, aging_n: 3 }, { recruiter: 'Anan', open: 7 * m, avg_aging: 30.25, aging_n: 5, unlisted: true }, { recruiter: null, open: 1 * m, avg_aging: null, aging_n: 0 }] }; };
const budOf = (region) => ({ budget_hc: 3008 * (MULT[region] ?? 7), open_vacancy_hc: 5, no_budget_hc: 0, vacancy_rate: 0.1, over_budget_groups: 0, by_level: [] });
// positions: every region answers with its own rows so a screen that mixes two answers is visible
const R = (id, store, dept, title, level, plan, status, recruiter, open = true, extra = {}) => ({ vacancy_id: id, store_code: store, store_name: store === '001' ? 'ลาดพร้าว' : 'ปิ่นเกล้า', department: dept, position_title: title, level, fulfillment_plan: plan, recruitment_status: status, recruiter, is_open: open, dq: [], row_version: '1', headcount: 1, recruiter_unlisted: false, ...extra });
const ROWS = {
  '': [R(1, '001', 'Fresh', 'Butcher', 'SGM', 'External Recruit', 'Recruiting', 'Mali'), R(2, '002', 'Frozen', 'Cashier', 'SGM', 'Internal Promote', 'In Progress', 'Anan', true, { recruiter_unlisted: true }), R(3, '001', 'Fresh', 'Baker', 'SGM', 'Hold', null, null)],
  North: [R(11, '001', 'Fresh', 'North Butcher', 'SGM', 'External Recruit', 'Interview', 'Mali')],
  South: [R(21, '002', 'Frozen', 'South Cashier', 'SGM', 'External Recruit', 'Hiring', 'Somchai')],
  'BKK and Greater': [],
};
const CLOSED = [R(91, '001', 'Fresh', 'Closed Clerk', 'SGM', 'External Recruit', 'Closed', 'Mali', false), R(92, '002', 'Frozen', 'Closed Packer', 'SGM', 'External Recruit', 'Closed', null, false)];
let failed = 0; const check = (n, ok, extra = '') => { console.log(ok ? 'ok  ' : 'FAIL', n, extra); if (!ok) failed++; };

async function open(b, role, { vp = { width: 1440, height: 900 }, url = '/', kpiDelay = {}, kpiFailures = 0, budStatus = {}, vacDelay = {}, vacStatus = 0, truncAll = false } = {}) {
  const pg = await b.newPage({ viewport: vp }); const log = { kpi: [], bud: [], vac: [], voids: [], aborted: [] }; pg.log = log; let kf = kpiFailures; let vs = vacStatus;
  pg.setVacStatus = n => { vs = n; }; pg.setKpiFailures = n => { kf = n; };
  pg.on('requestfailed', r => { if (/\/api\/vacancies/.test(r.url())) log.aborted.push(new URL(r.url()).search.replace(/^\?/, '')); });
  await pg.route('**/api/**', async r => { const u = new URL(r.request().url()); const j = (o, status = 200) => r.fulfill({ status, json: o }).catch(() => undefined); const region = u.searchParams.get('region') ?? '';
    if (u.pathname.endsWith('/events')) return r.abort();
    if (u.pathname === '/api/me') return j({ email: 'u@x.co', name: role, role, editable: [], ...perms, stores: role === 'AREA_HR' ? ['001', '002'] : null });
    if (u.pathname === '/api/lookups') return j(LK);
    if (u.pathname === '/api/kpi') { log.kpi.push(u.search.replace(/^\?/, '')); if (kpiDelay[region]) await new Promise(x => setTimeout(x, kpiDelay[region])); if (kf > 0) { kf--; return j({ error: 'boom' }, 500); } return j(kpiOf(region)); }
    if (u.pathname === '/api/budget/summary') { log.bud.push(u.search.replace(/^\?/, '')); if (budStatus[region]) return j({ error: 'boom' }, budStatus[region]); return j(budOf(region)); }
    if (u.pathname.startsWith('/api/budget/')) { log.bud.push(u.pathname + u.search); return j({ rows: [], groups: 0, open_vacancy_hc: 0 }); }
    if (u.pathname === '/api/admin/voids') { log.voids.push(u.search.replace(/^\?/, '')); return j({ days: 90, total: 0, by_store: [], recent: [] }); }
    if (u.pathname === '/api/vacancies') { log.vac.push(u.search.replace(/^\?/, '')); if (vacDelay[region]) await new Promise(x => setTimeout(x, vacDelay[region])); if (vs) return j({ error: 'boom' }, vs);
      if (truncAll) return j({ rows: ROWS[''], total: 12000, truncated: true });
      if (region === 'South') return j({ rows: ROWS.South, total: 12000, truncated: true });
      const base = ROWS[region] ?? []; const all = u.searchParams.get('open') === '1' ? base : [...base, ...(region === '' ? CLOSED : [])]; return j({ rows: all, total: all.length, truncated: false }); }
    return j({ rows: [] }); });
  await pg.goto(BASE + url); return pg;
}
const toDash = async (pg) => { await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด)/ }).first().click(); await pg.waitForSelector('[data-testid=dash-filters]'); };
const TH_TAB = { Overview: 'ภาพรวม', Pipeline: 'ความคืบหน้าการสรรหา', 'Drill Down': 'รายละเอียดตำแหน่งงาน', Aging: 'ระยะเวลาตำแหน่งว่าง', Workload: 'ภาระงานสรรหา', 'Data Quality': 'คุณภาพข้อมูล' };   // Gate 1: the tab names in Thai
const tabOf = (pg, name) => pg.getByRole('tab', { name, exact: true }).or(pg.getByRole('tab', { name: TH_TAB[name] ?? name, exact: true }));
const pick = async (pg, field, value, th = false) => { await pg.getByRole('button', { name: th ? 'เพิ่มตัวกรอง' : 'Add filter' }).click(); await pg.getByRole('menuitem', { name: new RegExp(`^${field}`) }).click(); await pg.getByRole('menuitemradio', { name: value }).click(); };
const heads = (pg, tid) => pg.locator(`[data-testid=${tid}] thead th`).allInnerTexts();
const cellTexts = (pg, tid, label) => pg.locator(`[data-testid=${tid}] tbody tr:not(.vspace) td[data-label="${label}"]`).allInnerTexts();
const statusBadges = (pg, label) => pg.locator(`[data-testid=drill-page] tbody tr:not(.vspace) td[data-label="${label}"]`).evaluateAll(tds => tds.map(td => { const b = td.querySelector('[title]'); return { text: td.innerText.replace(/\s+/g, ' ').trim(), title: b ? b.getAttribute('title') : '' }; }));
// Gate 1: master data is never translated. Expected values come from the fixture constants ROWS[''] / LK (written in this file), never read back from the UI.
const masterCheck = async (pg, who, th) => {
  const H = th ? { store: 'สาขา', dept: 'แผนก', pos: 'ตำแหน่ง', rec: 'ผู้รับผิดชอบ' } : { store: 'Store', dept: 'Department', pos: 'Position', rec: 'Recruiter' };
  const fx = ROWS[''], storeName = r => { const st = LK.stores.find(x => x.code === r.store_code); return th ? st.name : st.name_en; };
  const got = { store: await cellTexts(pg, 'drill-page', H.store), dept: await cellTexts(pg, 'drill-page', H.dept), pos: await cellTexts(pg, 'drill-page', H.pos), rec: await cellTexts(pg, 'drill-page', H.rec) };
  const each = (cells, want) => cells.length === want.length && want.every(w => cells.filter(c => c.includes(w)).length === want.filter(x => x === w).length);
  check(`${who}: store names equal the fixture (${th ? 'Thai name' : 'name_en'}), unchanged by the label change`, each(got.store, fx.map(storeName)), JSON.stringify([got.store, fx.map(storeName)]));
  check(`${who}: departments equal the fixture exactly (${fx.map(r => r.department).join(', ')}), never translated`, JSON.stringify([...got.dept].map(x => x.trim()).sort()) === JSON.stringify(fx.map(r => r.department).sort()), JSON.stringify(got.dept));
  check(`${who}: position titles equal the fixture exactly (${fx.map(r => r.position_title).join(', ')}), never translated`, JSON.stringify([...got.pos].map(x => x.trim()).sort()) === JSON.stringify(fx.map(r => r.position_title).sort()), JSON.stringify(got.pos));
  const recs = fx.map(r => r.recruiter).filter(Boolean);
  check(`${who}: recruiter names equal the fixture (${recs.join(', ')}), never translated`, got.rec.length === fx.length && recs.every(n => got.rec.filter(c => c.includes(n)).length === 1) && got.rec.filter(c => recs.some(n => c.includes(n))).length === recs.length, JSON.stringify(got.rec));
  if (!th) check(`${who}: no Thai in store / department / position / recruiter cells`, ![...got.store, ...got.dept, ...got.pos, ...got.rec].some(x => THAI.test(x)));
};
const keysOf = (q) => [...new URLSearchParams(q).keys()].sort().join(',');
const ALLOWED = ['region', 'store', 'department', 'open'];

(async () => {
  const b = await chromium.launch();
  // (1) Drill Down, ADMIN (English): one call, open=1, columns in English, no Aging column, no Thai in the UI, English store names
  { const pg = await open(b, 'ADMIN', { url: '/?d_page=drill' }); await pg.waitForSelector('[data-testid=drill-count]');
    check('ADMIN: Drill Down calls /api/vacancies once with exactly open=1 (no include_filled, no level, no subregion)', pg.log.vac.length === 1 && pg.log.vac[0] === 'open=1', JSON.stringify(pg.log.vac));
    check('ADMIN: the provider asks for nothing on Drill Down (no /api/kpi, no /api/budget/*)', pg.log.kpi.length === 0 && pg.log.bud.length === 0, JSON.stringify(pg.log));
    const h = (await heads(pg, 'drill-page')).map(x => x.replace(/\s+/g, ' ').trim());
    check('ADMIN: columns = Store, Department, Position, Position Level, Fulfillment Plan, Status, Recruiter (no Aging, no DQ)', JSON.stringify(h) === JSON.stringify(['Store', 'Department', 'Position', 'Position Level', 'Fulfillment Plan', 'Status', 'Recruiter']), JSON.stringify(h));
    const stores = await cellTexts(pg, 'drill-page', 'Store'); check('ADMIN: store names are English (name_en), never the Thai name', stores.length === 3 && stores.every(s => !THAI.test(s)) && stores[0].includes('Ladprao'), JSON.stringify(stores));
    check('ADMIN: no Thai text anywhere on the Drill Down page', !THAI.test(await pg.getByTestId('drill-page').innerText()), (await pg.getByTestId('drill-page').innerText()).match(THAI)?.[0] ?? '');
    const sb = await statusBadges(pg, 'Status'); const sMain = sb.map(x => x.text);
    check('ADMIN: status text is English on the line (Recruiting, In Progress) and has no Thai', sMain.includes('Recruiting') && sMain.includes('In Progress') && sMain.every(x => !THAI.test(x)), JSON.stringify(sMain));
    check('ADMIN: the other language (Thai) is in the status tooltip', sb.some(x => x.text === 'Recruiting' && x.title === 'Recruiting · กำลังสรรหา') && sb.some(x => x.text === 'In Progress' && x.title === 'In Progress · กำลังดำเนินการ'), JSON.stringify(sb.map(x => x.title)));
    check('ADMIN: three open positions, count shown as records', (await pg.getByTestId('drill-count').getAttribute('data-n')) === '3' && (await pg.getByTestId('drill-count').innerText()).includes('3 records'));
    check('ADMIN: an unlisted recruiter carries the shared "not in the list" badge', (await pg.getByTestId('drill-page').innerText()).includes('Not in list') || (await pg.getByTestId('drill-page').innerText()).toLowerCase().includes('not in'), '');
    await masterCheck(pg, 'ADMIN', false);
    const u0 = pg.url(), n0 = pg.log.vac.length; await pg.locator('[data-testid=drill-page] tbody tr.row').first().click(); await pg.waitForTimeout(300);
    check('clicking a row does nothing (URL, requests and dialogs unchanged)', pg.url() === u0 && pg.log.vac.length === n0 && (await pg.getByRole('dialog').count()) === 0 && (await pg.locator('[data-testid=drill-page]').count()) === 1);
    await pg.close(); }
  // (2) AREA_HR (Thai first)
  { const pg = await open(b, 'AREA_HR', { url: '/' }); await pg.getByRole('button', { name: '001 ลาดพร้าว' }).click().catch(() => {}); await toDash(pg); await tabOf(pg, 'Drill Down').click(); await pg.waitForSelector('[data-testid=drill-count]');
    const h = (await heads(pg, 'drill-page')).map(x => x.replace(/\s+/g, ' ').trim());
    check('AREA_HR: the 7 column headers match the full Thai list exactly', JSON.stringify(h) === JSON.stringify(['สาขา', 'แผนก', 'ตำแหน่ง', 'ระดับตำแหน่ง', 'แผนการเติมอัตรา', 'สถานะ', 'ผู้รับผิดชอบ']), JSON.stringify(h));
    const stores = await cellTexts(pg, 'drill-page', 'สาขา'); check('AREA_HR: Thai store names', stores.length === 3 && stores[0].includes('ลาดพร้าว'), JSON.stringify(stores));
    const sbT = await statusBadges(pg, 'สถานะ'); const sT = sbT.map(x => x.text);
    check('AREA_HR: status text is Thai on the line (กำลังสรรหา, กำลังดำเนินการ), not the English code', sT.includes('กำลังสรรหา') && sT.includes('กำลังดำเนินการ') && !sT.includes('Recruiting') && !sT.includes('In Progress'), JSON.stringify(sT));
    check('AREA_HR: the other language (English) is in the status tooltip', sbT.some(x => x.text === 'กำลังสรรหา' && x.title === 'กำลังสรรหา · Recruiting') && sbT.some(x => x.text === 'กำลังดำเนินการ' && x.title === 'กำลังดำเนินการ · In Progress'), JSON.stringify(sbT.map(x => x.title)));
    check('AREA_HR: count in Thai', (await pg.getByTestId('drill-count').innerText()).includes('3 รายการ'));
    check('AREA_HR: the same single call with open=1', pg.log.vac.length === 1 && pg.log.vac[0] === 'open=1', JSON.stringify(pg.log.vac));
    await masterCheck(pg, 'AREA_HR', true);
    check('AREA_HR: the words "แถว" and "Queue" are not used', !/แถว|Queue/.test(await pg.getByTestId('drill-page').innerText())); await pg.close(); }
  // (3) filters + view toggle: same filter string as every page; "All" sends no open; rows change with the answer; sort is web-side
  { const pg = await open(b, 'ADMIN', { url: '/?d_page=drill' }); await pg.waitForSelector('[data-testid=drill-count]');
    await pick(pg, 'Region', 'North'); await pg.waitForFunction(() => document.querySelector('[data-testid=drill-count]')?.getAttribute('data-n') === '1');
    check('Region=North: /api/vacancies?region=North&open=1 and only North rows', pg.log.vac.at(-1) === 'region=North&open=1' && (await cellTexts(pg, 'drill-page', 'Position')).join() === 'North Butcher', pg.log.vac.at(-1));
    check('the URL carries d_region and d_page=drill', new URL(pg.url()).searchParams.get('d_region') === 'North' && new URL(pg.url()).searchParams.get('d_page') === 'drill', pg.url());
    await pg.getByRole('button', { name: 'Clear all filters' }).click(); await pg.waitForFunction(() => document.querySelector('[data-testid=drill-count]')?.getAttribute('data-n') === '3');
    await pg.getByRole('button', { name: 'All (open + closed)' }).click(); await pg.waitForFunction(() => document.querySelector('[data-testid=drill-count]')?.getAttribute('data-n') === '5');
    check('"All": the request carries no open parameter (and still no include_filled)', pg.log.vac.at(-1) === '', JSON.stringify(pg.log.vac.at(-1)));
    const allSt = await cellTexts(pg, 'drill-page', 'Status'); const allPos = await cellTexts(pg, 'drill-page', 'Position');
    check('"All": exactly 2 positions carry the "Not vacant" badge and they are the 2 closed ones (by name, not by position in the table); the 3 open ones have none', allSt.length === 5 && allSt.filter(x => /Not vacant/.test(x)).length === 2 && allPos.filter((_, i) => /Not vacant/.test(allSt[i])).sort().join() === 'Closed Clerk,Closed Packer' && allPos.filter((_, i) => !/Not vacant/.test(allSt[i])).sort().join() === 'Baker,Butcher,Cashier', JSON.stringify([allPos, allSt]));
    await pg.getByRole('button', { name: 'Open only' }).click(); await pg.waitForFunction(() => document.querySelector('[data-testid=drill-count]')?.getAttribute('data-n') === '3');
    check('back to "Open only": open=1 again', pg.log.vac.at(-1) === 'open=1');
    const n = pg.log.vac.length; const head = pg.locator('[data-testid=drill-page] thead th', { hasText: 'Position' }).first().getByRole('button');
    await head.click(); const asc = await cellTexts(pg, 'drill-page', 'Position'); await head.click(); const desc = await cellTexts(pg, 'drill-page', 'Position');
    check('sorting by Position works in the page (ascending, then descending) with NO new request', JSON.stringify(asc) === JSON.stringify([...asc].sort((x, y) => x.localeCompare(y))) && JSON.stringify(desc) === JSON.stringify([...asc].reverse()) && pg.log.vac.length === n, JSON.stringify([asc, desc]));
    check('every /api/vacancies request of the session used only region / store / department / open', pg.log.vac.every(q => keysOf(q).split(',').filter(Boolean).every(k => ALLOWED.includes(k))), JSON.stringify(pg.log.vac)); await pg.close(); }
  // (4) truncated warning, empty, error + retry, live refresh keeps the rows, race
  { const pg = await open(b, 'TA', { url: '/?d_page=drill&d_region=South' }); await pg.waitForSelector('[data-testid=drill-truncated]');
    const t = await pg.getByTestId('drill-truncated').innerText(); check('truncated: warning says how many are shown of the total (1 of 12,000), in English, with role=alert', /Showing 1 of 12,000/.test(t) && !THAI.test(t), t);
    check('truncated EN: full text, no Thai', t.trim() === 'Showing 1 of 12,000 records. Sorting applies only to the loaded records. Refine your filters to narrow the results.', t);
    check('truncated EN: role=alert', (await pg.getByTestId('drill-truncated').getAttribute('role')) === 'alert');
    const nv = pg.log.vac.length; const hd = pg.locator('[data-testid=drill-page] thead th', { hasText: 'Position' }).first().getByRole('button'); await hd.click(); await hd.click();
    check('truncated: sorting still works and sends no new request', pg.log.vac.length === nv && (await pg.getByTestId('drill-truncated').count()) === 1, String(pg.log.vac.length - nv)); await pg.close(); }
  { const pg = await open(b, 'ADMIN', { url: '/?d_page=drill&d_region=South' }); await pg.waitForSelector('[data-testid=drill-truncated]'); const t = await pg.getByTestId('drill-truncated').innerText();
    check('truncated EN (ADMIN): same full English text, no Thai', t.trim() === 'Showing 1 of 12,000 records. Sorting applies only to the loaded records. Refine your filters to narrow the results.' && !THAI.test(t), t); await pg.close(); }
  { const pg = await open(b, 'AREA_HR', { url: '/', truncAll: true }); await pg.getByRole('button', { name: '001 ลาดพร้าว' }).click().catch(() => {}); await toDash(pg); await tabOf(pg, 'Drill Down').click(); await pg.waitForSelector('[data-testid=drill-truncated]');
    const t = (await pg.getByTestId('drill-truncated').innerText()).trim();
    check('truncated TH (AREA_HR): full Thai text with Thai-formatted numbers', t === 'แสดง 3 จาก 12,000 รายการ การเรียงลำดับมีผลเฉพาะรายการที่แสดงอยู่ กรุณาปรับตัวกรองเพื่อจำกัดขอบเขตข้อมูล', t);
    check('truncated TH (AREA_HR): role=alert', (await pg.getByTestId('drill-truncated').getAttribute('role')) === 'alert'); await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/?d_page=drill' }); await pg.waitForSelector('[data-testid=drill-count]');
    check('not truncated: no warning shown', (await pg.getByTestId('drill-truncated').count()) === 0); await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/', truncAll: true }); await pg.getByText(/the list limit was reached/).first().waitFor({ timeout: 8000 }).catch(() => {});
    const body = await pg.locator('body').innerText();
    check('Vacancy list keeps its own T.list.truncated text (limit reached, add filters) and not the Drill Down text', /the list limit was reached/.test(body) && !/Sorting applies only/.test(body), body.slice(0, 200)); await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/?d_page=drill&d_region=BKK%20and%20Greater' }); await pg.waitForSelector('[data-testid=drill-page]'); await pg.getByText('No positions for the selected filters').waitFor();
    check('empty: a message and a way to clear the filter, never a table of other rows', (await pg.locator('[data-testid=drill-page] tbody tr.row').count()) === 0 && (await pg.getByRole('button', { name: /Clear/ }).count()) >= 1); await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/?d_page=drill', vacStatus: 500 }); await pg.getByTestId('dash-error-detail').waitFor();
    pg.setVacStatus(0); await pg.getByRole('button', { name: /Retry|Try again/ }).first().click(); await pg.waitForSelector('[data-testid=drill-count]');
    check('error: the retry button loads the rows', (await pg.getByTestId('drill-count').getAttribute('data-n')) === '3'); await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/?d_page=drill', vacDelay: { North: 1200 } }); await pg.waitForSelector('[data-testid=drill-count]');
    await pick(pg, 'Region', 'North'); await pg.waitForTimeout(150); await pg.getByRole('button', { name: /Remove|ลบ/ }).first().click().catch(() => {}); await pick(pg, 'Region', 'South').catch(() => {});
    await pg.waitForFunction(() => document.querySelector('[data-testid=drill-truncated]'), null, { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(1500);
    check('the slow North answer never replaces the South table', (await cellTexts(pg, 'drill-page', 'Position')).join() === 'South Cashier', (await cellTexts(pg, 'drill-page', 'Position')).join());
    check('the old North request was aborted', pg.log.aborted.includes('region=North&open=1'), JSON.stringify(pg.log.aborted)); await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/?d_page=drill', vacDelay: { '': 500 } }); await pg.waitForSelector('[data-testid=drill-count]'); const n0 = pg.log.vac.length;
    await pg.locator('header').getByRole('button', { name: 'Refresh' }).click(); await pg.waitForTimeout(200);
    check('Refresh keeps the rows on screen while the new answer loads', (await pg.locator('[data-testid=drill-page] tbody tr.row').count()) === 3 && (await pg.getByTestId('dash-loading').count()) === 0);
    await pg.waitForTimeout(700); check('Refresh = one new /api/vacancies call', pg.log.vac.length === n0 + 1, String(pg.log.vac.length - n0)); await pg.close(); }
  // (5) Workload table: sort, no crushed "avg X days (N cycles)" text, AREA_HR note, shared Unlisted
  for (const [role, thai] of [['TA', false], ['AREA_HR', true]]) {
    const pg = await open(b, role, { url: '/?d_page=workload' }); if (role === 'AREA_HR') { await pg.getByRole('button', { name: '001 ลาดพร้าว' }).click().catch(() => {}); await toDash(pg); await tabOf(pg, 'Workload').click(); }
    await pg.waitForSelector('[data-testid=workload-page] tbody tr.row');
    const h = (await heads(pg, 'workload-page')).map(x => x.replace(/\s+/g, ' ').trim());
    check(`${role}: Workload columns (Recruiter, open positions, average age, cycles)`, h.length === 4 && (thai ? h[1].includes('ตำแหน่งที่ยังเปิด') : h[1] === 'Open positions (records)'), JSON.stringify(h));
    const rec = await cellTexts(pg, 'workload-page', thai ? 'ผู้รับผิดชอบ' : 'Recruiter'); const open_ = await cellTexts(pg, 'workload-page', h[1]);
    check(`${role}: default order = most open positions first, "no Recruiter" row kept`, JSON.stringify(open_.map(Number)) === JSON.stringify([7, 3, 2, 1]), JSON.stringify([rec, open_]));
    const avg = await cellTexts(pg, 'workload-page', h[2]); check(`${role}: average age is a number, "-" (not 0) when no position started`, avg.includes('30.25') && avg.includes('12.5') && avg.filter(x => x === '-').length === 2 && !avg.includes('0'), JSON.stringify(avg));
    check(`${role}: the old "avg X days (N cycles)" sentence is gone`, !/avg \d|เฉลี่ย \d+(\.\d+)? วัน \(/.test(await pg.getByTestId('workload-page').innerText()));
    const n = pg.log.kpi.length; await pg.locator('[data-testid=workload-page] thead th').nth(0).getByRole('button').click(); const asc = (await cellTexts(pg, 'workload-page', h[0] === 'Recruiter' ? 'Recruiter' : h[0]));
    check(`${role}: sorting by Recruiter is done in the page (no new request), empty name last`, JSON.stringify(asc.map(x => x.replace(/Not in.*|ไม่อยู่.*/s, '').trim()).slice(0, 3)) === JSON.stringify(['Anan', 'Mali', 'Somchai']) && pg.log.kpi.length === n, JSON.stringify(asc));
    await pg.locator('[data-testid=workload-page] thead th').nth(1).getByRole('button').click(); const o1 = await cellTexts(pg, 'workload-page', h[1]);
    check(`${role}: a first click on open positions sorts descending (largest first)`, JSON.stringify(o1.map(Number)) === JSON.stringify([7, 3, 2, 1]), JSON.stringify(o1));
    await pg.locator('[data-testid=workload-page] thead th').nth(1).getByRole('button').click(); const o2 = await cellTexts(pg, 'workload-page', h[1]);
    check(`${role}: sorting by open positions ascending`, JSON.stringify(o2.map(Number)) === JSON.stringify([1, 2, 3, 7]), JSON.stringify(o2));
    check(`${role}: the unlisted recruiter has the shared badge`, /Not in|ไม่อยู่ใน/.test(await pg.getByTestId('workload-page').innerText()));
    check(`${role}: AREA_HR scope note only for AREA_HR`, (await pg.getByTestId('workload-scope').count()) === (thai ? 1 : 0));
    check(`${role}: Workload calls /api/kpi but never /api/budget/*`, pg.log.bud.length === 0 && pg.log.kpi.length >= 1);
    await pg.locator('[data-testid=workload-page] tbody tr.row').first().getByRole('button').first().click(); await pg.waitForTimeout(200);
    check(`${role}: the Recruiter name opens the list with open=1 and that recruiter (or __none__ for the row without one)`, new URL(pg.url()).searchParams.get('open') === '1' && ['Anan', 'Mali', 'Somchai', '__none__'].includes(new URL(pg.url()).searchParams.get('recruiter')), pg.url()); await pg.close(); }
  // (6) error state must not follow the user to another page
  { const pg = await open(b, 'TA', { kpiDelay: { '': 900 }, budStatus: { '': 500 } }); await toDash(pg); await pg.getByTestId('dash-error-detail').waitFor({ timeout: 8000 });
    const k0 = pg.log.kpi.length; await tabOf(pg, 'Pipeline').click(); await pg.waitForTimeout(250);
    check('Overview in error -> Pipeline: the old error is NOT shown while the new page loads (loading state instead)', (await pg.getByTestId('dash-error-detail').count()) === 0 && (await pg.getByTestId('dash-loading').count()) === 1);
    await pg.waitForSelector('[data-testid=pipeline-page]'); check('...and Pipeline then loads (a new /api/kpi, no budget)', pg.log.kpi.length === k0 + 1 && (await pg.locator('[data-testid=pipeline-page] button.w-full').count()) === 5, `${pg.log.kpi.length - k0}`); await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/?d_page=pipeline', kpiFailures: 1 }); await pg.getByTestId('dash-error-detail').waitFor(); const k0 = pg.log.kpi.length;
    await tabOf(pg, 'Aging').click(); await pg.waitForSelector('[data-testid=aging-page]');
    check('Pipeline in error -> Aging: asks /api/kpi again and shows the data', pg.log.kpi.length === k0 + 1 && (await pg.locator('[data-testid=aging-page] button.w-full').count()) === 5, `${pg.log.kpi.length - k0}`); await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/?d_page=pipeline', kpiFailures: 1 }); await pg.getByTestId('dash-error-detail').waitFor(); const k0 = pg.log.kpi.length;
    await tabOf(pg, 'Overview').click(); await pg.waitForSelector('.tile[data-state=ok]');
    check('Pipeline in error -> Overview: loads the full kpi + budget set', pg.log.kpi.length === k0 + 1 && pg.log.bud.filter(x => !x.startsWith('/')).length === 1, `${pg.log.kpi.length - k0}/${pg.log.bud.filter(x => !x.startsWith('/')).length}`); await pg.close(); }
  // (7) unsupported only where the endpoint cannot follow the filter (Cancelled reports); nothing outside the allowed keys is ever sent
  { const pg = await open(b, 'ADMIN'); await toDash(pg); await pg.waitForSelector('.tile[data-state=ok]'); const v0 = pg.log.voids.length;
    await pick(pg, 'Region', 'North'); await pg.waitForSelector('[data-testid=void-unsupported]'); await pg.waitForTimeout(300);
    check('Overview with a filter: the Cancelled-reports card says "does not support filters yet" and /api/admin/voids is NOT called again', (await pg.getByTestId('void-unsupported').innerText()).includes('This item does not support filters yet') && pg.log.voids.length === v0 && v0 === 1, `${v0}/${pg.log.voids.length}`);
    await tabOf(pg, 'Drill Down').click(); await pg.waitForSelector('[data-testid=drill-count]');
    check('Drill Down with the same filter: no "unsupported" card (its endpoint follows the filter) and the request is region=North&open=1', (await pg.getByTestId('void-unsupported').count()) === 0 && pg.log.vac.at(-1) === 'region=North&open=1', pg.log.vac.at(-1));
    check('no request of the session carried a key outside region / store / department (open on the list only)', [...pg.log.kpi, ...pg.log.bud.filter(x => !x.startsWith('/')), ...pg.log.vac, ...pg.log.voids].every(q => keysOf(q).split(',').filter(Boolean).every(k => ALLOWED.includes(k))));
    await pg.close(); }
  // (8) 375 / 768: no horizontal overflow, tap targets >= 24px
  for (const w of [375, 768]) for (const page of ['drill', 'workload']) {
    const pg = await open(b, 'TA', { vp: { width: w, height: 800 }, url: `/?d_page=${page}` }); await pg.waitForSelector(`[data-testid=${page}-page] tbody tr.row`);
    const m = await pg.evaluate((sel) => ({ ov: document.documentElement.scrollWidth - window.innerWidth,
      small: [...document.querySelectorAll(`${sel} button, [role=tab]`)].filter(x => { const r = x.getBoundingClientRect(); return r.width > 0 && (r.height < 24 || r.width < 24); }).map(x => x.textContent.trim().slice(0, 20)),
      cells: [...document.querySelectorAll(`${sel} tbody td`)].filter(td => td.getBoundingClientRect().height > 120).length }), `[data-testid=${page}-page]`);
    check(`${w}px ${page}: no horizontal overflow, buttons >= 24px, no oversized cell`, m.ov <= 0 && m.small.length === 0 && m.cells === 0, JSON.stringify(m)); await pg.close(); }
  await b.close(); console.log(failed ? `${failed} FAILED` : 'all ok'); process.exit(failed ? 1 : 0);
})();
