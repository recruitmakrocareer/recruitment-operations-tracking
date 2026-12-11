// Playwright mock: Dashboard C3c (Data Quality page). It checks the UI, the state precedence and the requests it sends.
// It does NOT verify what the API returns for a filter or a scope, and it is NOT proof of server-side authorization:
// real authorization / cross-scope negative tests and the kpi.dq_rows vs vacancy-rows reconciliation run against the real API (Codespace checklist).
// Run (vite preview on :4173, or BASE=http://localhost:PORT): NODE_PATH=$(npm root -g) node apps/web/test/dashboard-c3c.e2e.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:4173';
const THAI = /[฀-๿]/;
const perms = { can_report_vacancy: false, can_add_position: false, can_comment: true, can_config_owners: false, can_reopen: false, can_void: false, status_edit: { external: false, internal: false } };
const LK = { domains: { fulfillment_plan: [], recruitment_status: [], internal_progress: [], hold_status: [], vacancy_reason: [] }, stores: [{ code: '001', name: 'ลาดพร้าว', name_en: 'Ladprao', last_confirmed_on: null }, { code: '002', name: 'ปิ่นเกล้า', name_en: 'Pinklao', last_confirmed_on: null }],
  departments: ['Fresh', 'Frozen'], levels: ['SGM'], recruiters: [], facets: { levels: ['SGM'], regions: ['BKK and Greater', 'North', 'South'], recruiters: [] } };
const NO_STATUS = 'ยังไม่ระบุสถานะ';
const kpiBase = (o = {}) => ({ budget_positions_total: 3008, total: 323, open: 269, dq_rows: 3, dq_rate: 3 / 323, confirmed_7d: 0, time_to_fill: { cycles: 4, avg_days: 10.9 }, time_to_fill_by_group: { external: { cycles: 3, avg_days: 12.5 }, internal: { cycles: 1, avg_days: 4 } },
  pipeline: { [NO_STATUS]: 1, Recruiting: 2 }, pipeline_internal: { 'In Progress': 1, 'Done (รอมีผล)': 1, Done: 1 }, aging: { '0-30': 1, '31-60': 1, '61-90': 1, '>90': 1, 'ยังไม่เริ่มสรรหา': 1 }, by_region: { North: 1, '-': 1 },
  by_plan: { 'External Recruit': 269, 'Internal Promote': 0, 'Internal Transfer': 0, Hold: 0, __none__: 0, __closed__: 54 }, workload: [{ recruiter: 'Mali', open: 3, avg_aging: 12.5, aging_n: 3 }], ...o });
const budBase = { budget_hc: 3008, open_vacancy_hc: 5, no_budget_hc: 0, vacancy_rate: 0.1, over_budget_groups: 0, by_level: [] };
const mk = (id, store, title, dq, extra = {}) => ({ row_type: 'open', row_key: `v:${id}`, vacancy_id: id, store_code: store, store_name: store === '001' ? 'ลาดพร้าว' : 'ปิ่นเกล้า', department: store === '001' ? 'Fresh' : 'Frozen', position_title: title, level: 'SGM',
  fulfillment_plan: 'External Recruit', recruitment_status: 'Recruiting', recruiter: 'Mali', recruiter_unlisted: false, is_open: true, headcount: 1, row_version: '1', dq, ...extra });
const A = mk(1, '001', 'Butcher', [{ code: 'NO_PLAN', message_th: 'ยังไม่ระบุแผนการเติมอัตรา' }, { code: 'STATUS_MISMATCH', message_th: 'สถานะไม่ตรงกับ Plan' }], { fulfillment_plan: null });
const B = mk(2, '002', 'Cashier', [{ code: 'HEADCOUNT', message_th: 'Headcount ต้องมากกว่า 0' }]);
const C = mk(3, '001', 'Baker', []);
const D = mk(4, '001', 'Packer', [{ code: 'ZZZ_NEW', message_th: 'ข้อความไทยลับ' }]);
const DQROWS = [A, B, C, D, { ...A }]; // 3 vacancies with issues (the last row repeats vacancy 1: it must be shown once)
let failed = 0; const check = (n, ok, extra = '') => { console.log(ok ? 'ok  ' : 'FAIL', n, extra); if (!ok) failed++; };

async function open(b, role, { vp = { width: 1440, height: 900 }, url = '/', st: st0 = {} } = {}) {
  const pg = await b.newPage({ viewport: vp }); const log = { kpi: [], bud: [], vac: [], voids: [], aborted: [] }; pg.log = log;
  // st = what the mock answers; a test can change it while the page is open
  const st = { kpiStatus: 0, vacStatus: 0, kpi: {}, vac: null, regionKpi: {}, regionVac: {}, kpiDelay: {}, vacDelay: {}, ...st0 }; pg.st = st;
  pg.on('requestfailed', r => { const u = new URL(r.url()); if (/\/api\/(vacancies|kpi)$/.test(u.pathname)) log.aborted.push(`${u.pathname.split('/').pop()}?${u.search.replace(/^\?/, '')}`); });
  await pg.route('**/api/**', async r => { const u = new URL(r.request().url()); const j = (o, status = 200) => r.fulfill({ status, json: o }).catch(() => undefined); const region = u.searchParams.get('region') ?? ''; const q = u.search.replace(/^\?/, '');
    if (u.pathname.endsWith('/events')) return r.abort();
    if (u.pathname === '/api/me') return j({ email: 'u@x.co', name: role, role, editable: [], ...perms, stores: role === 'AREA_HR' ? ['001', '002'] : role === 'HR_STORE' ? ['001'] : null });
    if (u.pathname === '/api/lookups') return j(LK);
    if (u.pathname === '/api/kpi') { log.kpi.push(q); if (st.kpiDelay[region]) await new Promise(x => setTimeout(x, st.kpiDelay[region])); if (st.kpiStatus) return j({ error: 'boom' }, st.kpiStatus); return j(kpiBase({ ...st.kpi, ...(st.regionKpi[region] ?? {}) })); }
    if (u.pathname === '/api/budget/summary') { log.bud.push(q); return j(budBase); }
    if (u.pathname.startsWith('/api/budget/')) { log.bud.push(u.pathname + u.search); return j({ rows: [], groups: 0, open_vacancy_hc: 0 }); }
    if (u.pathname === '/api/admin/voids') { log.voids.push(q); return j({ days: 90, total: 0, by_store: [], recent: [] }); }
    if (u.pathname === '/api/vacancies') { log.vac.push(q); if (st.vacDelay[region]) await new Promise(x => setTimeout(x, st.vacDelay[region])); if (st.vacStatus) return j({ error: 'boom' }, st.vacStatus);
      const o = st.regionVac[region] ?? st.vac ?? {}; const rows = o.rows ?? DQROWS; return j({ rows, total: o.total ?? rows.length, truncated: !!o.truncated }); }
    return j({ rows: [] }); });
  await pg.goto(BASE + url); return pg;
}
const toDash = async (pg) => { await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด)/ }).first().click(); await pg.waitForSelector('[data-testid=dash-filters]'); };
const TH_TAB = { Overview: 'ภาพรวม', Pipeline: 'ความคืบหน้าการสรรหา', 'Drill Down': 'รายละเอียดตำแหน่งงาน', Aging: 'ระยะเวลาตำแหน่งว่าง', Workload: 'ภาระงานสรรหา', 'Data Quality': 'คุณภาพข้อมูล' };   // Gate 1: the tab names in Thai
const tabOf = (pg, name) => pg.getByRole('tab', { name, exact: true }).or(pg.getByRole('tab', { name: TH_TAB[name] ?? name, exact: true }));
const pick = async (pg, field, value) => { await pg.getByRole('button', { name: 'Add filter' }).click(); await pg.getByRole('menuitem', { name: new RegExp(`^${field}`) }).click(); await pg.getByRole('menuitemradio', { name: value }).click(); };
const heads = (pg) => pg.locator('[data-testid=quality-page] thead th').allInnerTexts();
const cellTexts = (pg, label) => pg.locator(`[data-testid=quality-page] tbody tr:not(.vspace) td[data-label="${label}"]`).allInnerTexts();
const rowCount = (pg) => pg.locator('[data-testid=quality-page] tbody tr.row').count();
const card = (pg, label) => pg.locator('[data-testid=quality-page] .tile', { hasText: label });
const cardVal = async (pg, label) => (await card(pg, label).locator('b').first().innerText()).replace(/\s+/g, ' ').trim();
const waitRows = (pg) => pg.waitForSelector('[data-testid=quality-page] tbody tr.row');
const refreshBtn = (pg) => pg.locator('header').getByRole('button', { name: 'Refresh' });
const keysOf = (q) => [...new URLSearchParams(q).keys()].sort().join(',');
const ALLOWED = ['region', 'store', 'department', 'open'];
const MISMATCH_EN = /The table may not match the summary figures above/;
const ready = (pg) => pg.waitForSelector('[data-testid=quality-basis]');
const settled = async (pg) => { await ready(pg); await pg.waitForFunction(() => !document.querySelector('[data-testid=quality-table-loading]'), null, { timeout: 8000 }); };
const mainText = (pg) => pg.locator('main').innerText();

(async () => {
  const b = await chromium.launch();
  // (1) ADMIN, English: KPI cards, denominator, 8 columns, issue labels, fallback, dedupe, request set
  { const pg = await open(b, 'ADMIN', { url: '/?d_page=quality' }); await waitRows(pg);
    check('ADMIN: the Data Quality tab renders the page with the FilterBar', (await pg.getByTestId('quality-page').count()) === 1 && (await pg.getByTestId('dash-filters').count()) === 1 && (await pg.getByRole('tab', { name: 'Data Quality' }).getAttribute('aria-selected')) === 'true');
    check('ADMIN: KPI card "Positions with data issues" = kpi.dq_rows (3)', (await cardVal(pg, 'Positions with data issues')).startsWith('3'), await cardVal(pg, 'Positions with data issues'));
    check('ADMIN: KPI card "Data issue rate" = kpi.dq_rate to 1 decimal (3/323 = 0.9%)', (await cardVal(pg, 'Data issue rate')) === '0.9%', await cardVal(pg, 'Data issue rate'));
    check('ADMIN: the denominator text (all positions in scope, including closed) is shown', (await pg.getByTestId('quality-basis').innerText()).trim() === 'Calculated across all positions within the selected scope, including closed positions.');
    check('ADMIN: table heading "Positions requiring attention"', (await pg.locator('[data-testid=quality-page] h3', { hasText: 'Positions requiring attention' }).count()) === 1);
    const h = (await heads(pg)).map(x => x.trim());
    check('ADMIN: the 8 column headers, in order', JSON.stringify(h) === JSON.stringify(['Store', 'Department', 'Position', 'Position Level', 'Fulfillment Plan', 'Status', 'Recruiter', 'Data issues']), JSON.stringify(h));
    const pos = await cellTexts(pg, 'Position'); check('ADMIN: one row per vacancy with issues (3), the clean vacancy and the repeated vacancy are not extra rows', pos.length === 3 && new Set(pos).size === 3 && !pos.includes('Baker'), JSON.stringify(pos));
    const iss = await cellTexts(pg, 'Data issues'); const butcher = iss[pos.indexOf('Butcher')] ?? '';
    check('ADMIN: a vacancy with two issue codes keeps BOTH, in English', butcher.includes('No Fulfillment Plan yet') && butcher.includes('The status does not match the plan'), butcher);
    check('ADMIN: an unknown code gets the localized fallback; the Thai message_th is never shown; the row is kept', (iss[pos.indexOf('Packer')] ?? '').includes('Other data issue') && !(await mainText(pg)).includes('ข้อความไทยลับ'), JSON.stringify(iss));
    check('ADMIN: a known single code is English (Headcount must be above 0)', (iss[pos.indexOf('Cashier')] ?? '').includes('Headcount must be above 0'));
    const stores = await cellTexts(pg, 'Store'); check('ADMIN: English store names', stores.some(s => s.includes('Ladprao')) && stores.some(s => s.includes('Pinklao')), JSON.stringify(stores));
    const note = pg.getByTestId('quality-breakdown');
    check('ADMIN: "Breakdown by issue type" is an unsupported note (role=status), not a number', (await note.innerText()).includes('A breakdown by issue type is not available yet') && (await note.locator('[role=status]').count()) === 1);
    check('ADMIN: no Thai anywhere on the page (English reader)', !THAI.test(await mainText(pg)), (((await mainText(pg)).match(/[฀-๿][^\n]{0,30}/)) ?? [''])[0]);
    check('ADMIN: no /api/budget/summary, no budget calls on Quality', pg.log.bud.length === 0, JSON.stringify(pg.log.bud));
    check('ADMIN: exactly one /api/kpi and one /api/vacancies?open=1', pg.log.kpi.length === 1 && pg.log.kpi[0] === '' && pg.log.vac.length === 1 && pg.log.vac[0] === 'open=1', JSON.stringify([pg.log.kpi, pg.log.vac]));
    check('ADMIN: no mismatch / truncated warning when counts agree (X = Y = 3)', (await pg.getByTestId('quality-mismatch').count()) === 0 && (await pg.getByTestId('quality-truncated').count()) === 0);
    const n0 = pg.log.vac.length + pg.log.kpi.length; const hd = pg.locator('[data-testid=quality-page] thead th', { hasText: 'Position' }).first().getByRole('button');
    await hd.click(); const asc = await cellTexts(pg, 'Position'); await hd.click(); const desc = await cellTexts(pg, 'Position');
    const hi = pg.locator('[data-testid=quality-page] thead th', { hasText: 'Data issues' }).first().getByRole('button'); await hi.click(); const byIssue = await cellTexts(pg, 'Position'); await hi.click(); const byIssueDesc = await cellTexts(pg, 'Position');
    check('sorting by Position (asc, desc) and by Data issues (asc, desc) changes the order and sends NO new request', JSON.stringify(asc) === JSON.stringify([...asc].sort((x, y) => x.localeCompare(y))) && JSON.stringify(desc) === JSON.stringify([...asc].reverse()) && JSON.stringify(byIssue) === JSON.stringify([...byIssueDesc].reverse()) && pg.log.vac.length + pg.log.kpi.length === n0, JSON.stringify([asc, desc, byIssue, byIssueDesc]));
    check('every request used only region / store / department / open (no level, no subregion)', pg.log.vac.concat(pg.log.kpi).every(q => keysOf(q).split(',').filter(Boolean).every(k => ALLOWED.includes(k))), JSON.stringify(pg.log)); await pg.close(); }
  // (2) AREA_HR, Thai first, scoped response
  { const pg = await open(b, 'AREA_HR', { url: '/' }); await pg.getByRole('button', { name: '001 ลาดพร้าว' }).click().catch(() => {}); await toDash(pg); await tabOf(pg, 'Data Quality').click(); await waitRows(pg);
    const h = (await heads(pg)).map(x => x.trim());
    check('AREA_HR: the 8 Thai column headers, in order', JSON.stringify(h) === JSON.stringify(['สาขา', 'แผนก', 'ตำแหน่ง', 'ระดับตำแหน่ง', 'แผนการเติมอัตรา', 'สถานะ', 'ผู้รับผิดชอบ', 'ปัญหาข้อมูล']), JSON.stringify(h));
    check('AREA_HR: Thai KPI labels', (await card(pg, 'ตำแหน่งที่พบปัญหาข้อมูล').count()) >= 1 && (await card(pg, 'อัตราตำแหน่งที่พบปัญหาข้อมูล').count()) === 1);
    check('AREA_HR: Thai denominator text', (await pg.getByTestId('quality-basis').innerText()).trim() === 'คำนวณจากตำแหน่งทั้งหมดภายใต้ขอบเขตและตัวกรองที่เลือก รวมตำแหน่งที่ปิดแล้ว');
    check('AREA_HR: Thai unsupported note and table heading', (await pg.getByTestId('quality-breakdown').innerText()).includes('ยังไม่มีการแยกตามประเภทปัญหา') && (await pg.locator('[data-testid=quality-page] h3', { hasText: 'รายการที่ต้องตรวจสอบ' }).count()) === 1);
    const pos = await cellTexts(pg, 'ตำแหน่ง'); const iss = await cellTexts(pg, 'ปัญหาข้อมูล');
    check('AREA_HR: Thai issue labels and Thai fallback for an unknown code', (iss[pos.indexOf('Butcher')] ?? '').includes('ยังไม่ระบุแผนการเติมอัตรา') && (iss[pos.indexOf('Packer')] ?? '').includes('ปัญหาข้อมูลอื่น'), JSON.stringify(iss));
    const stores = await cellTexts(pg, 'สาขา'); check('AREA_HR: Thai store names; only the scoped stores (001, 002) are rendered', stores.length === 3 && stores.every(s => /001|002/.test(s)) && stores.some(s => s.includes('ลาดพร้าว')), JSON.stringify(stores));
    check('AREA_HR: the words "แถว" and "Queue" are not used', !/แถว|Queue/.test(await pg.getByTestId('quality-page').innerText())); await pg.close(); }
  // (3) filters: region goes to BOTH endpoints, no other keys
  { const pg = await open(b, 'TA', { url: '/?d_page=quality&d_region=North&d_department=Fresh' }); await waitRows(pg);
    check('filters: /api/kpi gets region + department; /api/vacancies gets the same + open=1; nothing else', pg.log.kpi.length === 1 && pg.log.kpi[0] === 'region=North&department=Fresh' && pg.log.vac.length === 1 && pg.log.vac[0] === 'region=North&department=Fresh&open=1', JSON.stringify([pg.log.kpi, pg.log.vac])); await pg.close(); }
  // (4) states 5 + 6 + zero denominator
  { const pg = await open(b, 'TA', { url: '/?d_page=quality', st: { kpi: { total: 0, dq_rows: 0, dq_rate: 0 }, vac: { rows: [] } } }); await ready(pg); await pg.getByText('There are no positions under the selected filters').waitFor();
    const t = await mainText(pg);
    check('zero total, both endpoints OK, nothing loaded: the "no positions" state (not an all-clear), no NaN / Infinity', /nothing to assess/.test(t) && !/No positions with data issues under/.test(t) && !/NaN|Infinity/.test(t) && (await pg.getByTestId('quality-positive').count()) === 0, t.slice(0, 300));
    const rt = (await card(pg, 'Data issue rate').locator('b').first().innerText()).trim();
    check('zero total (EN): the rate card shows exactly "No data found" (same as the Overview DQ card), not 0.0%, no NaN / Infinity', rt === 'No data found' && !/NaN|Infinity/.test(await card(pg, 'Data issue rate').innerText()), rt);
    const ov = await open(b, 'TA', { url: '/', st: { kpi: { total: 0, dq_rows: 0, dq_rate: 0 } } }); await toDash(ov); await ov.waitForSelector('.tile'); const ot = (await ov.locator('.tile', { hasText: 'Records with incomplete data' }).locator('b').first().innerText()).trim();
    check('convention check: with total 0 the Overview DQ card shows the same exact text as the Quality rate card', ot === rt, ot); await ov.close(); await pg.close(); }
  { const pg = await open(b, 'AREA_HR', { url: '/', st: { kpi: { total: 0, dq_rows: 0, dq_rate: 0 }, vac: { rows: [] } } }); await pg.getByRole('button', { name: '001 ลาดพร้าว' }).click().catch(() => {}); await toDash(pg); await tabOf(pg, 'Data Quality').click(); await pg.getByText('ไม่มีตำแหน่งภายใต้ตัวกรองที่เลือก').waitFor();
    const rt = (await card(pg, 'อัตราตำแหน่งที่พบปัญหาข้อมูล').locator('b').first().innerText()).trim();
    check('zero total (TH): the rate card shows exactly "ไม่พบข้อมูล", the no-positions message is shown, no NaN / Infinity', rt === 'ไม่พบข้อมูล' && !/NaN|Infinity/.test(await mainText(pg)) && (await pg.getByTestId('quality-positive').count()) === 0, rt); await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/?d_page=quality&d_region=North', st: { kpi: { total: 0, dq_rows: 0, dq_rate: null }, vac: { rows: [] } } }); await ready(pg); await pg.getByText('There are no positions under the selected filters').waitFor();
    check('filtered, zero total, rate null: the no-positions state with a way to clear the filter, no NaN', (await pg.getByRole('button', { name: /Clear/ }).count()) >= 1 && !/NaN|Infinity/.test(await mainText(pg))); await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/?d_page=quality', st: { kpi: { total: 100, dq_rows: 0, dq_rate: 0 }, vac: { rows: [C] } } }); await ready(pg); await pg.getByTestId('quality-positive').waitFor();
    check('total > 0, dq_rows = 0, list loaded, consistent, not truncated: the positive empty state, no table, no warning', (await pg.getByTestId('quality-positive').innerText()).includes('No positions with data issues') && (await rowCount(pg)) === 0 && (await pg.getByTestId('quality-mismatch').count()) === 0 && (await cardVal(pg, 'Data issue rate')) === '0.0%'); await pg.close(); }
  // (5) KPI ok + list fails (incl. KPI zero) ; list ok + KPI fails; Retry
  { const pg = await open(b, 'TA', { url: '/?d_page=quality', st: { vacStatus: 500 } }); await pg.getByTestId('quality-error-detail').waitFor();
    check('KPI ok + list fails: the KPI cards stay, the table shows its own error with Retry, no empty / all-clear state', (await cardVal(pg, 'Positions with data issues')).startsWith('3') && (await pg.getByRole('button', { name: /Retry|Try again/ }).count()) >= 1 && (await pg.getByTestId('quality-positive').count()) === 0 && (await mainText(pg)).includes('Could not load the positions requiring attention'));
    const k0 = pg.log.kpi.length, v0 = pg.log.vac.length; pg.st.vacStatus = 0; await pg.getByTestId('quality-page').getByRole('button', { name: /Retry|Try again/ }).first().click(); await waitRows(pg);
    check('table Retry recovers the rows and asks /api/vacancies only (+1), /api/kpi is not asked again', pg.log.vac.length - v0 === 1 && pg.log.kpi.length === k0 && (await rowCount(pg)) === 3, `vac+${pg.log.vac.length - v0} kpi+${pg.log.kpi.length - k0}`); await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/?d_page=quality', st: { kpi: { total: 100, dq_rows: 0, dq_rate: 0 }, vacStatus: 500 } }); await pg.getByTestId('quality-error-detail').waitFor();
    check('KPI zero + list fails: the table error with Retry, never the positive / all-clear message', (await pg.getByTestId('quality-positive').count()) === 0 && !/No positions with data issues/.test(await mainText(pg)) && (await cardVal(pg, 'Positions with data issues')).startsWith('0')); await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/?d_page=quality', st: { kpiStatus: 500 } }); await pg.getByTestId('dash-error-detail').waitFor();
    check('list ok + KPI fails: the dashboard error with Retry, no table, no cards', (await pg.getByTestId('quality-table-loading').count()) === 0 && (await rowCount(pg)) === 0 && (await pg.getByRole('button', { name: /Retry|Try again/ }).count()) >= 1);
    pg.st.kpiStatus = 0; await pg.getByRole('button', { name: /Retry|Try again/ }).first().click(); await waitRows(pg);
    check('KPI Retry recovers the whole page', (await cardVal(pg, 'Positions with data issues')).startsWith('3') && (await rowCount(pg)) === 3); await pg.close(); }
  // (6) race: slow North must never replace South; old requests aborted
  { const pg = await open(b, 'TA', { url: '/?d_page=quality', st: { kpiDelay: { North: 1200 }, vacDelay: { North: 1200 }, regionKpi: { North: { dq_rows: 1 }, South: { dq_rows: 2 } }, regionVac: { North: { rows: [A] }, South: { rows: [B, D] } } } }); await waitRows(pg);
    await pick(pg, 'Region', 'North'); await pg.waitForTimeout(150); await pg.getByRole('button', { name: /Remove|ลบ/ }).first().click().catch(() => {}); await pick(pg, 'Region', 'South').catch(() => {});
    await pg.waitForTimeout(2200); await settled(pg);
    check('out-of-order answers: the slow North answers never replace South (cards and rows are South)', (await cardVal(pg, 'Positions with data issues')).startsWith('2') && (await cellTexts(pg, 'Position')).sort().join() === 'Cashier,Packer', `${await cardVal(pg, 'Positions with data issues')} / ${(await cellTexts(pg, 'Position')).join()}`);
    check('the old North requests were aborted (kpi and vacancies)', pg.log.aborted.includes('kpi?region=North') && pg.log.aborted.includes('vacancies?region=North&open=1'), JSON.stringify(pg.log.aborted)); await pg.close(); }
  // (7) truncated / mismatch / consistency (Amendment 6.1-6.3)
  { const pg = await open(b, 'TA', { url: '/?d_page=quality', st: { kpi: { dq_rows: 10 }, vac: { rows: [A, B, D], total: 12000, truncated: true } } }); await pg.getByTestId('quality-truncated').waitFor();
    const t = (await pg.getByTestId('quality-truncated').innerText()).trim();
    check('truncated, fewer issue rows (3) than KPI (10): "Showing 3 of 10 ..." (EN, full text, role=alert), rows still shown', t === 'Showing 3 of 10 positions with data issues. The source list is limited. Sorting applies only to the loaded records. Refine your filters to narrow the results.' && (await pg.getByTestId('quality-truncated').getAttribute('role')) === 'alert' && (await rowCount(pg)) === 3 && !THAI.test(t), t);
    check('truncated: no mismatch warning and the KPI is not overwritten (10)', (await pg.getByTestId('quality-mismatch').count()) === 0 && (await cardVal(pg, 'Positions with data issues')).startsWith('10')); await pg.close(); }
  { const pg = await open(b, 'AREA_HR', { url: '/', st: { kpi: { dq_rows: 10 }, vac: { rows: [A, B, D], total: 12000, truncated: true } } }); await pg.getByRole('button', { name: '001 ลาดพร้าว' }).click().catch(() => {}); await toDash(pg); await tabOf(pg, 'Data Quality').click(); await pg.getByTestId('quality-truncated').waitFor();
    check('truncated TH: full Thai text with Thai-formatted numbers', (await pg.getByTestId('quality-truncated').innerText()).trim() === 'แสดง 3 จาก 10 ตำแหน่งที่พบปัญหาข้อมูล รายการต้นทางมีจำนวนจำกัด การเรียงลำดับมีผลเฉพาะรายการที่แสดงอยู่ กรุณาปรับตัวกรองเพื่อจำกัดขอบเขตข้อมูล'); await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/?d_page=quality', st: { kpi: { dq_rows: 5 }, vac: { rows: [C], total: 12000, truncated: true } } }); await pg.getByTestId('quality-truncated').waitFor();
    check('truncated, 0 issue rows but KPI 5: warning "Showing 0 of 5", NEVER an all-clear / positive / no-positions message', /Showing 0 of 5/.test(await pg.getByTestId('quality-truncated').innerText()) && (await pg.getByTestId('quality-positive').count()) === 0 && !/nothing to assess|No positions with data issues/.test(await mainText(pg))); await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/?d_page=quality', st: { kpi: { dq_rows: 0, dq_rate: 0 }, vac: { rows: [C], total: 12000, truncated: true } } }); await pg.getByTestId('quality-incomplete').waitFor();
    const t = (await pg.getByTestId('quality-incomplete').innerText()).trim();
    check('truncated, KPI 0, 0 issue rows: the neutral incomplete-list warning (EN, with the sorting sentence), NEVER "Showing 0 of 0", never an all-clear', t === 'The list may be incomplete because the source list is limited. Sorting applies only to the loaded records. Refine your filters to narrow the results.' && !/Showing/.test(t) && (await pg.getByTestId('quality-positive').count()) === 0 && (await pg.getByTestId('quality-truncated').count()) === 0 && !/nothing to assess/.test(await mainText(pg)), t); await pg.close(); }
  { const pg = await open(b, 'AREA_HR', { url: '/', st: { kpi: { dq_rows: 0, dq_rate: 0 }, vac: { rows: [C], total: 12000, truncated: true } } }); await pg.getByRole('button', { name: '001 ลาดพร้าว' }).click().catch(() => {}); await toDash(pg); await tabOf(pg, 'Data Quality').click(); await pg.getByTestId('quality-incomplete').waitFor();
    check('truncated, KPI 0, 0 issue rows (TH): exact Thai incomplete-list warning with the sorting sentence', (await pg.getByTestId('quality-incomplete').innerText()).trim() === 'รายการอาจไม่ครบ เนื่องจากรายการต้นทางมีจำนวนจำกัด การเรียงลำดับมีผลเฉพาะรายการที่แสดงอยู่ กรุณาปรับตัวกรองเพื่อจำกัดขอบเขตข้อมูล'); await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/?d_page=quality', st: { kpi: { dq_rows: 2, dq_rate: 2 / 323 }, vac: { rows: [A, B, D], total: 12000, truncated: true } } }); await pg.getByTestId('quality-incomplete').waitFor();
    check('truncated and loaded issue rows (3) > KPI (2): the neutral incomplete-list warning (no "X of Y"), rows shown, KPI not overwritten', (await rowCount(pg)) === 3 && !/Showing \d/.test(await mainText(pg)) && (await cardVal(pg, 'Positions with data issues')).startsWith('2')); await pg.close(); }
  // missing / unusable total (for example AREA_HR selects a store outside the scope): never 0, never an all-clear, never NaN
  for (const [name, kp] of [['total missing', { total: undefined, dq_rows: 0, dq_rate: 0 }], ['total null', { total: null, dq_rows: 0, dq_rate: null }], ['total and dq_rows missing', { total: undefined, dq_rows: undefined, dq_rate: undefined }]]) {
    const pg = await open(b, 'TA', { url: '/?d_page=quality&d_store=002', st: { kpi: kp, vac: { rows: [] } } }); await pg.getByTestId('quality-insufficient').waitFor(); const t = await mainText(pg);
    check(`EN ${name}: neutral "not available" warning (role=alert); no positive, no no-positions, no all-clear, no NaN / Infinity`, (await pg.getByTestId('quality-insufficient').innerText()).trim() === 'The summary figures are not available for the selected scope, so the list cannot be confirmed as complete. Use Refresh or adjust the filters.' && (await pg.getByTestId('quality-positive').count()) === 0 && !/nothing to assess|No positions with data issues/.test(t) && !/NaN|Infinity/.test(t) && !THAI.test(t), t.slice(0, 200));
    check(`EN ${name}: the rate card says "Not enough data", never 0 / 0.0%`, (await card(pg, 'Data issue rate').locator('b').first().innerText()).trim() === 'Not enough data'); await pg.close(); }
  { const pg = await open(b, 'AREA_HR', { url: '/', st: { kpi: { total: undefined, dq_rows: 0, dq_rate: 0 }, vac: { rows: [] } } }); await pg.getByRole('button', { name: '001 ลาดพร้าว' }).click().catch(() => {}); await toDash(pg); await tabOf(pg, 'Data Quality').click(); await pg.getByTestId('quality-insufficient').waitFor();
    const t = await mainText(pg);
    check('TH AREA_HR out-of-scope store (KPI without total, empty list): exact Thai warning, no all-clear, no NaN, rate card "ข้อมูลไม่เพียงพอ"', (await pg.getByTestId('quality-insufficient').innerText()).trim() === 'ข้อมูลสรุปของขอบเขตที่เลือกไม่ครบ จึงยืนยันไม่ได้ว่ารายการครบถ้วน กรุณากดรีเฟรชหรือปรับตัวกรอง' && (await pg.getByTestId('quality-positive').count()) === 0 && !/NaN|Infinity/.test(t) && (await card(pg, 'อัตราตำแหน่งที่พบปัญหาข้อมูล').locator('b').first().innerText()).trim() === 'ข้อมูลไม่เพียงพอ'); await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/?d_page=quality', st: { kpi: { total: undefined, dq_rows: 0, dq_rate: 0 }, vac: { rows: [A, B] } } }); await pg.getByTestId('quality-insufficient').waitFor();
    check('missing total but issue rows exist: rows are shown with the warning, nothing hidden', (await rowCount(pg)) === 2); await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/?d_page=quality', st: { kpi: { dq_rows: 5, dq_rate: 5 / 323 }, vac: { rows: [A, B, D] } } }); await pg.getByTestId('quality-mismatch').waitFor();
    check('A6.1 non-truncated mismatch (KPI 5, loaded 3): neutral mismatch warning, KPI stays 5, rows are not hidden, no "X of Y"', MISMATCH_EN.test(await pg.getByTestId('quality-mismatch').innerText()) && (await cardVal(pg, 'Positions with data issues')).startsWith('5') && (await rowCount(pg)) === 3 && (await pg.getByTestId('quality-truncated').count()) === 0 && !/Showing \d/.test(await mainText(pg))); await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/?d_page=quality', st: { kpi: { dq_rows: 5, dq_rate: 5 / 323 }, vac: { rows: [A, B, D, mk(5, '002', 'Driver', [{ code: 'HEADCOUNT' }])] } } }); await pg.getByTestId('quality-mismatch').waitFor();
    check('A6.1 (exact case) KPI 5, loaded issue rows 4, not truncated: neutral warning, KPI 5, 4 rows kept', (await cardVal(pg, 'Positions with data issues')).startsWith('5') && (await rowCount(pg)) === 4 && MISMATCH_EN.test(await pg.getByTestId('quality-mismatch').innerText())); await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/?d_page=quality', st: { kpi: { dq_rows: 2, dq_rate: 2 / 323 }, vac: { rows: [A, B, D] } } }); await pg.getByTestId('quality-mismatch').waitFor();
    check('A6.2 loaded issue rows (3) > KPI (2): mismatch warning, rows shown, no "Showing X of Y"', (await rowCount(pg)) === 3 && !/Showing \d/.test(await mainText(pg)) && (await cardVal(pg, 'Positions with data issues')).startsWith('2')); await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/?d_page=quality', st: { kpi: { total: 100, dq_rows: 0, dq_rate: 0 }, vac: { rows: [A, B] } } }); await pg.getByTestId('quality-mismatch').waitFor();
    check('A6.3 KPI zero but issue rows exist: rows shown + mismatch warning, no all-clear', (await rowCount(pg)) === 2 && (await pg.getByTestId('quality-positive').count()) === 0 && !/No positions with data issues/.test(await mainText(pg))); await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/?d_page=quality&d_region=North', st: { kpi: { total: 0, dq_rows: 0, dq_rate: 0 }, vac: { rows: [A, B] } } }); await pg.getByTestId('quality-mismatch').waitFor();
    check('A6.3 filtered, KPI total 0 but issue rows exist: the rows are NOT hidden behind the generic empty state', (await rowCount(pg)) === 2 && (await pg.getByTestId('quality-positive').count()) === 0); await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/?d_page=quality', st: { vac: { rows: DQROWS } } }); await waitRows(pg);
    check('normal reconciliation: kpi.dq_rows (3) = distinct loaded vacancies with issues (3), no warning of any kind', (await cardVal(pg, 'Positions with data issues')).startsWith('3') && (await rowCount(pg)) === 3 && (await pg.getByRole('alert').count()) === 0); await pg.close(); }
  // (8) Live Refresh: both sources, same filter, rows stay on screen
  { const pg = await open(b, 'TA', { url: '/?d_page=quality&d_region=North' }); await waitRows(pg); const k0 = pg.log.kpi.length, v0 = pg.log.vac.length;
    pg.st.kpi = { dq_rows: 4 }; pg.st.vac = { rows: [A, B, D, mk(9, '002', 'Driver', [{ code: 'HEADCOUNT', message_th: '' }])] }; pg.st.vacDelay = { North: 500 }; pg.st.kpiDelay = { North: 500 };
    await refreshBtn(pg).click(); await pg.waitForTimeout(150);
    check('Refresh: the old cards and rows stay on screen while the new answers load (no skeleton)', (await rowCount(pg)) === 3 && (await pg.getByTestId('dash-loading').count()) === 0 && (await pg.getByTestId('quality-table-loading').count()) === 0);
    await pg.waitForFunction(() => document.querySelectorAll('[data-testid=quality-page] tbody tr.row').length === 4, null, { timeout: 8000 });
    check('Refresh: BOTH sources are asked once more (kpi +1, vacancies +1) and both update (card 4, rows 4)', pg.log.kpi.length - k0 === 1 && pg.log.vac.length - v0 === 1 && (await cardVal(pg, 'Positions with data issues')).startsWith('4'), `kpi+${pg.log.kpi.length - k0} vac+${pg.log.vac.length - v0}`);
    check('Refresh keeps the filter: every new request still carries region=North (no stale cross-filter result)', pg.log.kpi.slice(k0).every(q => q.includes('region=North')) && pg.log.vac.slice(v0).every(q => q.includes('region=North')), JSON.stringify(pg.log)); await pg.close(); }
  // (9) switching pages: no leaked error / loading state, no unrelated requests
  { const pg = await open(b, 'TA', { url: '/?d_page=quality', st: { vacStatus: 500 } }); await pg.getByTestId('quality-error-detail').waitFor(); pg.st.vacStatus = 0;
    const k0 = pg.log.kpi.length, v0 = pg.log.vac.length;
    await tabOf(pg, 'Workload').click(); await pg.waitForSelector('[data-testid=workload-page]');
    check('Quality (list error) -> Workload: the error does not follow, and nothing is requested (the /api/kpi answer is reused)', (await pg.getByTestId('quality-error-detail').count()) === 0 && (await pg.getByTestId('dash-error-detail').count()) === 0 && pg.log.kpi.length === k0 && pg.log.vac.length === v0 && pg.log.bud.length === 0, JSON.stringify(pg.log));
    await tabOf(pg, 'Drill Down').click(); await pg.waitForSelector('[data-testid=drill-count]');
    check('-> Drill Down: shows its own rows (open=1 only), no Quality state, no /api/kpi, no budget', (await pg.getByTestId('quality-page').count()) === 0 && pg.log.vac.length === v0 + 1 && pg.log.vac[v0] === 'open=1' && pg.log.kpi.length === k0 && pg.log.bud.length === 0, JSON.stringify(pg.log));
    await tabOf(pg, 'Data Quality').click(); await waitRows(pg);
    check('-> back to Quality: loads fresh (kpi + vacancies once each), shows rows, no stale error', (await pg.getByTestId('quality-error-detail').count()) === 0 && (await rowCount(pg)) === 3 && pg.log.kpi.length === k0 + 1 && pg.log.vac.length === v0 + 2 && pg.log.bud.length === 0, JSON.stringify(pg.log));
    await tabOf(pg, 'Aging').click(); await pg.waitForSelector('[data-testid=aging-page]'); const k1 = pg.log.kpi.length, v1 = pg.log.vac.length;
    await tabOf(pg, 'Pipeline').click(); await pg.waitForSelector('[data-testid=pipeline-page]'); await tabOf(pg, 'Data Quality').click(); await waitRows(pg);
    check('Quality <-> Aging <-> Pipeline: no extra /api/kpi; only the Quality table asks /api/vacancies again; never /api/budget', pg.log.kpi.length === k1 && pg.log.vac.length === v1 + 1 && pg.log.bud.length === 0, JSON.stringify(pg.log));
    await tabOf(pg, 'Overview').click(); await pg.waitForSelector('.tile');
    const dq = pg.locator('.tile', { hasText: 'Records with incomplete data' });
    check('Overview DQ card is still not clickable (no role=button, no tabindex)', (await dq.count()) === 1 && (await dq.getAttribute('role')) === null && (await dq.getAttribute('tabindex')) === null); await dq.click(); await pg.waitForTimeout(150);
    check('clicking the Overview DQ card does nothing (still on the Overview)', (await pg.getByRole('tab', { name: 'Overview' }).getAttribute('aria-selected')) === 'true' && (await pg.getByTestId('quality-page').count()) === 0); await pg.close(); }
  // (10) Drill Down and Workload unchanged
  { const pg = await open(b, 'TA', { url: '/?d_page=drill' }); await pg.waitForSelector('[data-testid=drill-count]'); const h = (await pg.locator('[data-testid=drill-page] thead th').allInnerTexts()).map(x => x.trim());
    check('Drill Down unchanged: 7 columns, no "Data issues" column, one call open=1', JSON.stringify(h) === JSON.stringify(['Store', 'Department', 'Position', 'Position Level', 'Fulfillment Plan', 'Status', 'Recruiter']) && pg.log.vac.length === 1 && pg.log.vac[0] === 'open=1', JSON.stringify(h));
    await tabOf(pg, 'Workload').click(); await pg.waitForSelector('[data-testid=workload-page]'); check('Workload unchanged: the table renders', (await pg.locator('[data-testid=workload-page] tbody tr').count()) >= 1); await pg.close(); }
  // (11) RBAC evidence (mock only): HR_STORE cannot open the Dashboard from a link
  { const pg = await open(b, 'HR_STORE', { url: '/?d_page=quality' }); await pg.waitForSelector('nav');
    check('HR_STORE direct URL ?d_page=quality: no Dashboard menu, no Quality page, no filter bar, no /api/kpi, no budget call', (await pg.getByRole('button', { name: /Dashboard/ }).count()) === 0 && (await pg.getByTestId('quality-page').count()) === 0 && (await pg.getByTestId('dash-filters').count()) === 0 && pg.log.kpi.length === 0 && pg.log.bud.length === 0, JSON.stringify(pg.log)); await pg.close(); }
  // (12) language per role: English readers get no Thai on Quality even with a mismatch / truncated warning; keyboard tablist with 6 tabs
  for (const role of ['ADMIN', 'TA', 'EXEC']) { const pg = await open(b, role, { url: '/?d_page=quality', st: { kpi: { dq_rows: 10 }, vac: { rows: [A, B, D], total: 12000, truncated: true } } }); await pg.getByTestId('quality-truncated').waitFor();
    check(`${role}: English only (cards, warning, table, note), no Thai-only text, no raw codes`, !THAI.test(await mainText(pg)) && !/NO_PLAN|STATUS_MISMATCH|HEADCOUNT|ZZZ_NEW/.test(await mainText(pg)), (((await mainText(pg)).match(/[฀-๿][^\n]{0,30}/)) ?? [''])[0]); await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/' }); await toDash(pg); const tabs = pg.getByRole('tab'); await tabs.first().focus();
    check('keyboard: the tablist has 6 tabs', (await tabs.count()) === 6);
    for (let i = 0; i < 5; i++) await pg.keyboard.press('ArrowRight');
    await pg.waitForSelector('[data-testid=quality-page]'); check('keyboard: ArrowRight x5 reaches Data Quality, ArrowRight wraps to Overview, Home/End work', (await tabs.nth(5).getAttribute('aria-selected')) === 'true');
    await pg.keyboard.press('ArrowRight'); const wrapped = (await tabs.nth(0).getAttribute('aria-selected')) === 'true'; await pg.keyboard.press('End'); const end = (await tabs.nth(5).getAttribute('aria-selected')) === 'true'; await pg.keyboard.press('Home'); const home = (await tabs.nth(0).getAttribute('aria-selected')) === 'true';
    check('keyboard: wrap, End and Home', wrapped && end && home); await pg.close(); }
  // (13) 375 / 768 / 1440: no horizontal overflow, tap targets >= 24px, no oversized cell
  for (const w of [375, 768, 1440]) {
    const pg = await open(b, 'TA', { vp: { width: w, height: 800 }, url: '/?d_page=quality' }); await waitRows(pg);
    const m = await pg.evaluate(() => ({ ov: document.documentElement.scrollWidth - window.innerWidth,
      small: [...document.querySelectorAll('[data-testid=quality-page] button, [role=tab]')].filter(x => { const r = x.getBoundingClientRect(); return r.width > 0 && (r.height < 24 || r.width < 24); }).map(x => x.textContent.trim().slice(0, 20)),
      cells: [...document.querySelectorAll('[data-testid=quality-page] tbody td')].filter(td => td.getBoundingClientRect().height > 160).length }));
    check(`${w}px quality: no horizontal overflow, buttons >= 24px, no oversized cell`, m.ov <= 0 && m.small.length === 0 && m.cells === 0, JSON.stringify(m)); await pg.close(); }
  await b.close(); console.log(failed ? `${failed} FAILED` : 'all ok'); process.exit(failed ? 1 : 0);
})();
