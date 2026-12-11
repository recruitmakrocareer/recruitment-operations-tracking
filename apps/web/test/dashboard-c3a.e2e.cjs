// Playwright mock: Dashboard C3a (shared provider above the tabs, Pipeline / Aging / Workload pages, d_page in the URL, bilingual Pipeline labels).
// It checks the UI and the requests it sends; it does NOT verify what the API returns for a filter or its scope (that is apps/api/test/*.int.test.ts on vacancy_test).
// Run (vite preview on :4173): NODE_PATH=$(npm root -g) node apps/web/test/dashboard-c3a.e2e.cjs
const { chromium } = require('playwright');
const THAI = /[฀-๿]/;
const perms = { can_report_vacancy: false, can_add_position: false, can_comment: true, can_config_owners: false, can_reopen: false, can_void: false, status_edit: { external: false, internal: false } };
const LK = { domains: { fulfillment_plan: [], recruitment_status: [], internal_progress: [], hold_status: [], vacancy_reason: [] }, stores: [{ code: '001', name: 'ลาดพร้าว', name_en: 'Ladprao', last_confirmed_on: null }, { code: '002', name: 'ปิ่นเกล้า', name_en: 'Pinklao', last_confirmed_on: null }],
  departments: ['Fresh', 'Frozen'], levels: ['SGM'], recruiters: [], facets: { levels: ['SGM'], regions: ['BKK and Greater', 'North', 'South'], recruiters: [] } };
const NO_STATUS = 'ยังไม่ระบุสถานะ', NOT_STARTED = 'ยังไม่เริ่มสรรหา';
// every Region answers with its own numbers, so a screen that mixes two answers is visible. The mock carries EVERY pipeline / aging key the API sends.
const MULT = { '': 1, North: 10, South: 100, 'BKK and Greater': 1000 };
const kpiOf = (region) => { const m = MULT[region] ?? 7; return { budget_positions_total: 3008 * m, total: 323 * m, open: 269 * m, dq_rate: 0.015, dq_rows: 5, confirmed_7d: 0, time_to_fill: { cycles: 4, avg_days: 10.9 }, time_to_fill_by_group: { external: { cycles: 3, avg_days: 12.5 }, internal: { cycles: 1, avg_days: 4 } },
  pipeline: { [NO_STATUS]: 1 * m, Recruiting: 2 * m, 'Review CV': 3 * m, Interview: 4 * m, Hiring: 5 * m, Onboarding: 6 * m }, pipeline_internal: { 'In Progress': 7 * m, 'Done (รอมีผล)': 8 * m, Done: 9 * m },
  aging: { '0-30': 11 * m, '31-60': 12 * m, '61-90': 13 * m, '>90': 14 * m, [NOT_STARTED]: 15 * m }, by_region: { North: 1 * m, '-': 2 * m }, by_plan: { 'External Recruit': 269 * m, 'Internal Promote': 0, 'Internal Transfer': 0, Hold: 0, __none__: 0, __closed__: 54 },
  workload: [{ recruiter: 'Somchai', open: 2 * m, avg_aging: null, aging_n: 0 }, { recruiter: 'Mali', open: 3 * m, avg_aging: 12.5, aging_n: 3 }] }; };
const budOf = (region) => ({ budget_hc: 3008 * (MULT[region] ?? 7), open_vacancy_hc: 5, no_budget_hc: 0, vacancy_rate: 0.1, over_budget_groups: 0, by_level: [] });
let failed = 0; const check = (n, ok, extra = '') => { console.log(ok ? 'ok  ' : 'FAIL', n, extra); if (!ok) failed++; };
const sameSet = (a, b) => JSON.stringify([...new URLSearchParams(a).entries()].sort()) === JSON.stringify([...new URLSearchParams(b).entries()].sort());

async function open(b, role, { vp = { width: 1440, height: 900 }, url = '/', kpiDelay = {}, budDelay = {}, budStatus = {} } = {}) {
  const pg = await b.newPage({ viewport: vp }); const log = { kpi: [], bud: [], aborted: [], vac: [] }; pg.log = log;
  pg.on('requestfailed', r => { if (/\/api\/kpi/.test(r.url())) log.aborted.push(new URL(r.url()).search.replace(/^\?/, '')); });
  await pg.route('**/api/**', async r => { const u = new URL(r.request().url()); const j = (o, status = 200) => r.fulfill({ status, json: o }).catch(() => undefined); const region = u.searchParams.get('region') ?? '';
    if (u.pathname.endsWith('/events')) return r.abort();
    if (u.pathname === '/api/me') return j({ email: 'u@x.co', name: role, role, editable: [], ...perms, stores: role === 'AREA_HR' ? ['001', '002'] : null });
    if (u.pathname === '/api/lookups') return j(LK);
    if (u.pathname === '/api/kpi') { log.kpi.push(u.search.replace(/^\?/, '')); if (kpiDelay[region]) await new Promise(x => setTimeout(x, kpiDelay[region])); return j(kpiOf(region)); }
    if (u.pathname === '/api/budget/summary') { log.bud.push(u.search.replace(/^\?/, '')); if (budDelay[region]) await new Promise(x => setTimeout(x, budDelay[region])); if (budStatus[region]) return j({ error: 'boom' }, budStatus[region]); return j(budOf(region)); }
    if (u.pathname === '/api/admin/voids') return j({ days: 90, total: 0, by_store: [], recent: [] });
    if (u.pathname === '/api/budget/no-budget') return j({ rows: [], groups: 0, open_vacancy_hc: 0 });
    if (u.pathname === '/api/vacancies') { log.vac.push(u.search.replace(/^\?/, '')); return j({ rows: [], total: 0, truncated: false }); }
    return j({ rows: [] }); });
  await pg.goto('http://localhost:4173' + url); return pg;
}
const toDash = async (pg) => { await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด)/ }).first().click(); await pg.waitForSelector('[data-testid=dash-filters]'); };
const TH_TAB = { Overview: 'ภาพรวม', Pipeline: 'ความคืบหน้าการสรรหา', 'Drill Down': 'รายละเอียดตำแหน่งงาน', Aging: 'ระยะเวลาตำแหน่งว่าง', Workload: 'ภาระงานสรรหา', 'Data Quality': 'คุณภาพข้อมูล' };   // Gate 1: the tab names in Thai
const tabOf = (pg, name) => pg.getByRole('tab', { name, exact: true }).or(pg.getByRole('tab', { name: TH_TAB[name] ?? name, exact: true }));
const pick = async (pg, field, value, th = false) => { await pg.getByRole('button', { name: th ? 'เพิ่มตัวกรอง' : 'Add filter' }).click(); await pg.getByRole('menuitem', { name: new RegExp(`^${field}`) }).click(); await pg.getByRole('menuitemradio', { name: value }).click(); };
const bars = (pg, testid) => pg.locator(`[data-testid=${testid}] button.w-full`);
const barLabels = (pg, testid) => pg.locator(`[data-testid=${testid}] button.w-full em`).evaluateAll(es => es.map(e => ({ text: e.textContent.trim(), title: e.getAttribute('title') ?? '' })));
const barValues = (pg, testid) => pg.locator(`[data-testid=${testid}] button.w-full`).evaluateAll(bs => bs.map(b => Number(b.querySelector('span.font-semibold').textContent)));
const ROLES = [['ADMIN', false], ['TA', false], ['EXEC', false], ['AREA_HR', true]];

(async () => {
  const b = await chromium.launch();
  // (1) Pipeline labels: one language on the line, the other in the tooltip, in all 4 roles; the mock has every pipeline key
  for (const [role, thai] of ROLES) {
    const pg = await open(b, role); if (role === 'AREA_HR') await pg.getByRole('button', { name: '001 ลาดพร้าว' }).click().catch(() => {});
    await toDash(pg); await tabOf(pg, 'Pipeline').click(); await pg.waitForSelector('[data-testid=pipeline-page]');
    const ext = await barLabels(pg, 'pipeline-page'); const txt = ext.map(x => x.text);
    const want = thai ? ['ยังไม่ระบุสถานะ', 'กำลังสรรหา', 'คัดกรองใบสมัคร', 'สัมภาษณ์', 'เสนอจ้าง', 'เตรียมเริ่มงาน', 'อยู่ระหว่างดำเนินการ', 'เสร็จสิ้น (รอมีผล)', 'เสร็จสิ้น'] : ['No status yet', 'Recruiting', 'Review CV', 'Interview', 'Hiring', 'Onboarding', 'In Progress', 'Done (pending effective date)', 'Done'];
    check(`${role}: Pipeline shows all 6 external + 3 internal stages in the viewer's language`, JSON.stringify(txt) === JSON.stringify(want), JSON.stringify(txt));
    check(`${role}: no "EN · TH" mixed label on a pipeline line`, !txt.some(x => x.includes(' · ')));
    if (!thai) check(`${role}: English UI has no Thai text on the Pipeline page`, !THAI.test(await pg.getByTestId('pipeline-page').innerText()), (await pg.getByTestId('pipeline-page').innerText()).match(THAI)?.[0] ?? '');
    const rec = ext[1];
    check(`${role}: the other language is the tooltip (${rec.title})`, thai ? /Recruiting/.test(rec.title) && rec.title.includes('กำลังสรรหา') : /กำลังสรรหา/.test(rec.title) && rec.title.includes('Recruiting'));
    await pg.close();
  }
  // (2) Overview lost the four moved cards but kept the rest; the DQ card states its denominator
  for (const [role, thai] of ROLES) {
    const pg = await open(b, role); if (role === 'AREA_HR') await pg.getByRole('button', { name: '001 ลาดพร้าว' }).click().catch(() => {});
    await toDash(pg); await pg.waitForSelector('.tile'); const t = await pg.locator('main').innerText();
    const moved = thai ? ['ระยะเวลาที่เปิดสรรหา', 'Pipeline (TA)', 'Internal (Promote / Transfer)', 'อายุเฉลี่ยของตำแหน่ง'] : ['Days since recruiting started', 'Pipeline (TA)', 'Internal (Promote / Transfer)', 'Average age of open positions'];
    check(`${role}: Overview no longer has the Aging / Pipeline / Internal / Workload cards`, moved.every(m => !t.includes(m)), moved.filter(m => t.includes(m)).join(','));
    check(`${role}: Overview still has Region bars, plan strip and TtfGroups`, (await pg.getByTestId('plan-strip').count()) === 1 && t.includes(thai ? 'ตำแหน่งตาม Region' : 'Positions by Region') && (await pg.getByText(/Time to Fill/).count()) > 0);
    const dq = await pg.locator('.tile', { hasText: thai ? 'รายการข้อมูลไม่ครบ' : 'Records with incomplete data' }).first().innerText();
    check(`${role}: DQ card says the denominator is every position including closed ones`, thai ? dq.includes('รวมตำแหน่งที่ปิดแล้ว') : /including closed ones/.test(dq), dq.replace(/\n/g, ' | '));
    check(`${role}: DQ card never calls it a rate of open positions`, thai ? !/(เฉพาะ|จาก)ตำแหน่งที่ยังเปิด(?!\))/.test(dq.replace('ไม่ใช่เฉพาะตำแหน่งที่ยังเปิด', '')) : !/of open positions|open positions only/.test(dq.replace('not only open positions', '')));
    await pg.close();
  }
  // (3) /api/budget/summary only on the Overview; other pages use /api/kpi only; a budget failure does not break Pipeline
  { const pg = await open(b, 'TA', { url: '/?d_page=pipeline', budStatus: { '': 500 } }); await pg.waitForSelector('[data-testid=pipeline-page]');
    check('opening on Pipeline: /api/kpi was called, /api/budget/summary was NOT', pg.log.kpi.length >= 1 && pg.log.bud.length === 0, JSON.stringify(pg.log));
    await tabOf(pg, 'Aging').click(); await pg.waitForSelector('[data-testid=aging-page]'); await tabOf(pg, 'Workload').click(); await pg.waitForSelector('[data-testid=workload-page]');
    check('Pipeline -> Aging -> Workload: still no budget request, no extra /api/kpi (same filters, same data)', pg.log.bud.length === 0 && pg.log.kpi.length === 1, JSON.stringify(pg.log));
    await tabOf(pg, 'Overview').click(); await pg.waitForSelector('[data-testid=dash-error-detail]');
    check('Overview: budget endpoint failing = ONE error for the whole set (never half the numbers)', pg.log.bud.length >= 1 && (await pg.locator('.tile').count()) === 0 && (await pg.getByTestId('dash-error-detail').count()) === 1);
    await tabOf(pg, 'Pipeline').click(); await pg.waitForSelector('[data-testid=pipeline-page]');
    check('...and Pipeline still works while the budget endpoint is failing', (await bars(pg, 'pipeline-page').count()) === 9); await pg.close(); }
  // (4) one set of filters shared by every page; the same query string to /api/kpi; never level / subregion; drill-down keeps the filters
  { const pg = await open(b, 'TA'); await toDash(pg); await tabOf(pg, 'Pipeline').click(); await pg.waitForSelector('[data-testid=pipeline-page]');
    await pick(pg, 'Region', 'North'); await pg.waitForFunction(() => document.querySelector('[data-testid=pipeline-page] span.font-semibold')?.textContent === '10');
    check('Pipeline: Region=North is sent to /api/kpi as exactly region=North', pg.log.kpi.at(-1) === 'region=North', pg.log.kpi.at(-1));
    check('Pipeline shows North numbers only (x10), not the unfiltered ones', JSON.stringify(await barValues(pg, 'pipeline-page')) === JSON.stringify([10, 20, 30, 40, 50, 60, 70, 80, 90]), JSON.stringify(await barValues(pg, 'pipeline-page')));
    const n = pg.log.kpi.length; await tabOf(pg, 'Aging').click(); await pg.waitForSelector('[data-testid=aging-page]');
    check('Aging: same filter, same data, no new request; North numbers (x10)', pg.log.kpi.length === n && JSON.stringify(await barValues(pg, 'aging-page')) === JSON.stringify([110, 120, 130, 140, 150]), JSON.stringify(await barValues(pg, 'aging-page')));
    check('the filter chip is still on screen on Aging (the bar is above the tabs)', (await pg.getByTestId('dash-filters').innerText()).includes('North'));
    check('URL carries the filter and the page: d_region=North&d_page=aging', sameSet(new URL(pg.url()).search, '?d_region=North&d_page=aging'), new URL(pg.url()).search);
    await tabOf(pg, 'Workload').click(); await pg.waitForSelector('[data-testid=workload-page]');
    const wlOpen = await pg.locator('[data-testid=workload-page] tbody tr.row td[data-label="Open positions (records)"]').allInnerTexts();
    check('Workload: North numbers (x10, table sorted by open positions) and the same query', JSON.stringify(wlOpen.map(Number)) === JSON.stringify([30, 20]) && pg.log.kpi.at(-1) === 'region=North', JSON.stringify(wlOpen));
    await tabOf(pg, 'Overview').click(); await pg.waitForSelector('.tile[data-state=ok]');
    check('Overview: the same region goes to /api/kpi AND /api/budget/summary, nothing else', pg.log.kpi.at(-1) === 'region=North' && pg.log.bud.at(-1) === 'region=North', `${pg.log.kpi.at(-1)} / ${pg.log.bud.at(-1)}`);
    check('every request of the session carried only region / store / department (no level, no subregion)', [...pg.log.kpi, ...pg.log.bud].every(q => [...new URLSearchParams(q).keys()].every(k => ['region', 'store', 'department'].includes(k))));
    await tabOf(pg, 'Pipeline').click(); await pg.waitForSelector('[data-testid=pipeline-page]');
    await bars(pg, 'pipeline-page').nth(1).click(); await pg.waitForSelector('main');
    const q = new URL(pg.url()).search; check('drill from a Pipeline bar opens the list with the stage AND the Dashboard filter', sameSet(q, '?group=external&cycle=open&status=Recruiting&region=North'), q);
    await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/?d_page=pipeline' }); await pg.waitForSelector('[data-testid=pipeline-page]'); await bars(pg, 'pipeline-page').nth(0).click(); await pg.waitForSelector('main');
    check('drill from the "No status yet" bar sends status=__none__', sameSet(new URL(pg.url()).search, '?group=external&cycle=open&status=__none__'), new URL(pg.url()).search);
    await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/?d_page=aging' }); await pg.waitForSelector('[data-testid=aging-page]'); await bars(pg, 'aging-page').nth(4).click(); await pg.waitForSelector('main');
    check('drill from the "not started" aging bar sends aging=not_started', sameSet(new URL(pg.url()).search, '?aging=not_started'), new URL(pg.url()).search); await pg.close(); }
  // (5) d_page: unknown / repeated -> Overview; known -> that page; Overview is not written to the URL
  for (const [url, label] of [['/?d_page=bogus', 'unknown value'], ['/?d_page=pipeline&d_page=aging', 'repeated key'], ['/?d_page=', 'empty value'], ['/?d_page=OVERVIEW', 'wrong case']]) {
    const pg = await open(b, 'TA', { url }); await pg.waitForSelector('.tile[data-state=ok]');
    check(`d_page ${label}: back to Overview (selected tab + URL without d_page)`, (await tabOf(pg, 'Overview').getAttribute('aria-selected')) === 'true' && !new URL(pg.url()).searchParams.has('d_page'), pg.url()); await pg.close(); }
  for (const [page, tid] of [['pipeline', 'pipeline-page'], ['aging', 'aging-page'], ['workload', 'workload-page']]) {
    const pg = await open(b, 'EXEC', { url: `/?d_page=${page}&d_region=North` }); await pg.waitForSelector(`[data-testid=${tid}]`);
    check(`d_page=${page} + d_region=North opens that page with the filter chip`, (await pg.getByRole('tab', { selected: true }).getAttribute('id')) === `dash-tab-${page}` && (await pg.getByTestId('dash-filters').innerText()).includes('North') && pg.log.kpi[0] === 'region=North', pg.log.kpi.join()); await pg.close(); }
  { const pg = await open(b, 'TA'); await toDash(pg); await tabOf(pg, 'Aging').click(); await pg.waitForSelector('[data-testid=aging-page]');
    check('clicking a tab writes d_page', new URL(pg.url()).searchParams.get('d_page') === 'aging', pg.url());
    await tabOf(pg, 'Overview').click(); await pg.waitForSelector('.tile[data-state=ok]');
    check('back to Overview: d_page is removed', !new URL(pg.url()).searchParams.has('d_page'), pg.url());
    await tabOf(pg, 'Aging').click(); await pg.getByRole('button', { name: /^Vacancies/ }).first().click(); await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด)/ }).first().click(); await pg.waitForSelector('[data-testid=aging-page]');
    check('list -> Dashboard again: the page is remembered in memory', (await tabOf(pg, 'Aging').getAttribute('aria-selected')) === 'true'); await pg.close(); }
  // (6) the old request is aborted when the filters change on a non-Overview page
  { const pg = await open(b, 'TA', { url: '/?d_page=pipeline', kpiDelay: { North: 1200 } }); await pg.waitForSelector('[data-testid=pipeline-page]');
    await pick(pg, 'Region', 'North'); await pg.waitForTimeout(150); await pg.getByRole('button', { name: /Remove|ลบ/ }).first().click().catch(() => {}); await pick(pg, 'Region', 'South').catch(() => {});
    await pg.waitForFunction(() => document.querySelector('[data-testid=pipeline-page] span.font-semibold')?.textContent === '100', null, { timeout: 8000 }).catch(() => {});
    await pg.waitForTimeout(1500);
    check('the slow North answer never replaces the South screen', JSON.stringify(await barValues(pg, 'pipeline-page')) === JSON.stringify([100, 200, 300, 400, 500, 600, 700, 800, 900]), JSON.stringify(await barValues(pg, 'pipeline-page')));
    check('the old North request was aborted', pg.log.aborted.includes('region=North'), JSON.stringify(pg.log.aborted)); await pg.close(); }
  // (7) Workload: scope note for AREA_HR only
  { const pg = await open(b, 'AREA_HR', { url: '/?d_page=workload' }); await pg.getByRole('button', { name: '001 ลาดพร้าว' }).click().catch(() => {}); await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด)/ }).first().click().catch(() => {}); await pg.waitForSelector('[data-testid=workload-page]');
    const note = pg.getByTestId('workload-scope'); check('AREA_HR: Workload says only work inside their own scope is shown (Thai first)', (await note.count()) === 1 && (await note.innerText()).includes('แสดงเฉพาะงานในขอบเขตสาขาของคุณ') && (await note.getAttribute('title')).includes('Shows only')); await pg.close(); }
  for (const role of ['ADMIN', 'TA', 'EXEC']) { const pg = await open(b, role, { url: '/?d_page=workload' }); await pg.waitForSelector('[data-testid=workload-page]'); check(`${role}: no AREA_HR scope note`, (await pg.getByTestId('workload-scope').count()) === 0); await pg.close(); }
  // (8) 375 / 768: no horizontal overflow, bar buttons >= 24px tall, on the new pages
  for (const w of [375, 768]) for (const page of ['pipeline', 'aging', 'workload']) {
    const pg = await open(b, 'TA', { vp: { width: w, height: 800 }, url: `/?d_page=${page}` }); await pg.waitForSelector(`[data-testid=${page}-page]`);
    const m = await pg.evaluate(() => ({ ov: document.documentElement.scrollWidth - window.innerWidth, h: Math.min(...[...document.querySelectorAll('[data-testid$="-page"] button.w-full')].map(x => x.getBoundingClientRect().height)), tab: Math.min(...[...document.querySelectorAll('[role=tab]')].map(x => x.getBoundingClientRect().height)) }));
    check(`${w}px ${page}: no horizontal overflow, bar buttons and tabs >= 24px`, m.ov <= 0 && m.h >= 24 && m.tab >= 24, JSON.stringify(m)); await pg.close(); }

  // (9) refresh / tick keeps the data on screen (no skeleton); Pipeline -> Overview never shows half a set
  const watchLoading = (pg) => pg.evaluate(() => { window.__loadSeen = 0; window.__mixed = 0; new MutationObserver(() => { if (document.querySelector('[data-testid=dash-loading]')) window.__loadSeen++; if (window.__badText && document.querySelector('main')?.innerText.includes(window.__badText)) window.__mixed++; }).observe(document.body, { childList: true, subtree: true, characterData: true }); });
  const refreshBtn = (pg) => pg.locator('header').getByRole('button', { name: 'Refresh' });
  { const pg = await open(b, 'TA', { kpiDelay: { '': 500 }, budDelay: { '': 500 } }); await toDash(pg); await pg.waitForSelector('.tile[data-state=ok]');
    const k0 = pg.log.kpi.length, b0 = pg.log.bud.length; await watchLoading(pg); await refreshBtn(pg).click(); await pg.waitForTimeout(250);
    check('Refresh on Overview: old numbers stay on screen while the new set loads', (await pg.locator('.tile[data-state=ok]').count()) >= 4 && (await pg.getByTestId('dash-loading').count()) === 0);
    await pg.waitForTimeout(900);
    check('Refresh on Overview: exactly one new /api/kpi and one new /api/budget/summary', pg.log.kpi.length - k0 === 1 && pg.log.bud.length - b0 === 1, `${pg.log.kpi.length - k0}/${pg.log.bud.length - b0}`);
    check('Refresh on Overview: dash-loading never appeared (MutationObserver)', (await pg.evaluate(() => window.__loadSeen)) === 0); await pg.close(); }
  { const pg = await open(b, 'TA', { url: '/?d_page=pipeline', kpiDelay: { '': 500 } }); await pg.waitForSelector('[data-testid=pipeline-page]');
    const k0 = pg.log.kpi.length, b0 = pg.log.bud.length; await watchLoading(pg); await refreshBtn(pg).click(); await pg.waitForTimeout(250);
    check('Refresh on Pipeline: old bars stay on screen while loading', (await bars(pg, 'pipeline-page').count()) === 9 && (await pg.getByTestId('dash-loading').count()) === 0);
    await pg.waitForTimeout(900);
    check('Refresh on Pipeline: one new /api/kpi, NO budget request, no dash-loading', pg.log.kpi.length - k0 === 1 && pg.log.bud.length - b0 === 0 && (await pg.evaluate(() => window.__loadSeen)) === 0, `${pg.log.kpi.length - k0}/${pg.log.bud.length - b0}`); await pg.close(); }
  { // Overview -> Pipeline with ready data: no request at all
    const pg = await open(b, 'TA'); await toDash(pg); await pg.waitForSelector('.tile[data-state=ok]'); const k0 = pg.log.kpi.length, b0 = pg.log.bud.length; await watchLoading(pg);
    await tabOf(pg, 'Pipeline').click(); await pg.waitForSelector('[data-testid=pipeline-page]'); await pg.waitForTimeout(300);
    check('Overview -> Pipeline: no new request and no skeleton', pg.log.kpi.length === k0 && pg.log.bud.length === b0 && (await pg.evaluate(() => window.__loadSeen)) === 0);
    await refreshBtn(pg).click(); await pg.waitForTimeout(400);
    check('...then Refresh on Pipeline calls /api/kpi once and never the budget endpoint', pg.log.kpi.length === k0 + 1 && pg.log.bud.length === b0); await pg.close(); }
  { // Pipeline -> Overview with Region=North: the budget half is slow; the screen shows the loading state, then the complete North set (never the kpi half, never the unfiltered numbers)
    const pg = await open(b, 'TA', { url: '/?d_page=pipeline&d_region=North', budDelay: { North: 700 } }); await pg.waitForSelector('[data-testid=pipeline-page]');
    const k0 = pg.log.kpi.length, b0 = pg.log.bud.length; await pg.evaluate(() => { window.__badText = '3,008'; }); await watchLoading(pg);
    await tabOf(pg, 'Overview').click(); await pg.waitForTimeout(350);
    check('Pipeline -> Overview: while the budget answer is pending the screen is the loading state (no cards from half a set)', (await pg.getByTestId('dash-loading').count()) === 1 && (await pg.locator('.tile').count()) === 0);
    await pg.waitForSelector('.tile[data-state=ok]'); const t = await pg.locator('main').innerText();
    check('Pipeline -> Overview: a new budget request (region=North) and a new kpi request', pg.log.bud.length - b0 === 1 && pg.log.bud.at(-1) === 'region=North' && pg.log.kpi.length - k0 === 1 && pg.log.kpi.at(-1) === 'region=North', `${pg.log.kpi.length - k0}/${pg.log.bud.length - b0}`);
    check('Pipeline -> Overview: both halves belong to North (3230 records, 30,080 Budget HC), never the unfiltered 3,008', /3230\s*records/.test(t) && t.includes('30,080') && !t.includes('3,008') && (await pg.evaluate(() => window.__mixed)) === 0, `mixed=${await pg.evaluate(() => window.__mixed)}`); await pg.close(); }
  await b.close(); console.log(failed ? `${failed} FAILED` : 'all ok'); process.exit(failed ? 1 : 0);
})();
