// Playwright mock: Dashboard C2b (filter bar). Checks the UI and the requests it sends; it does NOT verify what the API returns for a filter or its scope
// (that is apps/api/test/dashboard-filters.int.test.ts, run on vacancy_test).
// Run (vite preview on :4173): NODE_PATH=$(npm root -g) node apps/web/test/dashboard-c2b.e2e.cjs
const { chromium } = require('playwright');
const THAI = /[฀-๿]/;
const perms = { can_report_vacancy: false, can_add_position: false, can_comment: true, can_config_owners: false, can_reopen: false, can_void: false, status_edit: { external: false, internal: false } };
const LK_ALL = { domains: { fulfillment_plan: [], recruitment_status: [], internal_progress: [], hold_status: [], vacancy_reason: [] }, stores: [{ code: '001', name: 'ลาดพร้าว', name_en: 'Ladprao', last_confirmed_on: null }, { code: '002', name: 'ปิ่นเกล้า', name_en: 'Pinklao', last_confirmed_on: null }, { code: '003', name: 'ระยอง', name_en: null, last_confirmed_on: null }],
  departments: ['Fresh', 'Frozen', 'Grocery'], levels: ['SGM'], recruiters: [], facets: { levels: ['SGM'], regions: ['BKK and Greater', 'North', 'South', 'Empty Land'], recruiters: [] } };
const LK_AREA = { ...LK_ALL, stores: LK_ALL.stores.slice(0, 2), departments: ['Fresh', 'Frozen'], facets: { levels: ['SGM'], regions: ['BKK and Greater'], recruiters: [] } };
const BY_PLAN = (open) => ({ 'External Recruit': open, 'Internal Promote': 0, 'Internal Transfer': 0, Hold: 0, __none__: 0, __closed__: 5 });
// every region answers with its own totals, so a screen that mixes two answers is visible
const TOTAL = { '': 323, North: 1111, South: 2222, 'BKK and Greater': 333, 'Empty Land': 0 };
const BUDGET = { '': 3008, North: 1001, South: 2002, 'BKK and Greater': 303, 'Empty Land': 0 };
const kpiOf = (region) => { const t = TOTAL[region] ?? 7; return { budget_positions_total: BUDGET[region] ?? 70, total: t, open: t === 0 ? 0 : t - 5, dq_rate: 0, dq_rows: 0, confirmed_7d: 0, time_to_fill: { cycles: 4, avg_days: 10.9 }, time_to_fill_by_group: { external: { cycles: 3, avg_days: 12.5 }, internal: { cycles: 1, avg_days: 6 } }, aging: {}, pipeline: {}, pipeline_internal: {}, by_region: region ? { [region]: t } : { North: 300 }, workload: [], by_plan: BY_PLAN(t === 0 ? 0 : t - 5) }; };
const budOf = (region) => ({ budget_hc: BUDGET[region] ?? 70, open_vacancy_hc: 5, no_budget_hc: 0, vacancy_rate: 0.1, over_budget_groups: 0, by_level: [] });
let failed = 0; const check = (n, ok, extra = '') => { console.log(ok ? 'ok  ' : 'FAIL', n, extra); if (!ok) failed++; };
const sameSet = (a, b) => JSON.stringify([...new URLSearchParams(a).entries()].sort()) === JSON.stringify([...new URLSearchParams(b).entries()].sort());

async function open(b, role, { vp = { width: 1440, height: 900 }, lk, url = '/', kpiDelay = {}, kpiStatus = {}, budStatus = {}, stores } = {}) {
  const pg = await b.newPage({ viewport: vp }); const log = { kpi: [], bud: [], voids: [], aborted: [], other: [] }; const mode = { kpiStatus, budStatus };
  pg.log = log; pg.mode = mode;
  pg.on('requestfailed', r => { if (/\/api\/(kpi|budget\/summary)/.test(r.url())) log.aborted.push(new URL(r.url()).pathname + new URL(r.url()).search); });
  await pg.route('**/api/**', async r => { const u = new URL(r.request().url()); const j = (o, status = 200) => r.fulfill({ status, json: o }).catch(() => undefined); const region = u.searchParams.get('region') ?? '';
    if (u.pathname.endsWith('/events')) return r.abort();
    if (u.pathname === '/api/me') return j({ email: 'u@x.co', name: role, role, editable: [], ...perms, stores: stores === undefined ? (role === 'AREA_HR' ? ['001', '002'] : role === 'HR_STORE' ? ['001'] : null) : stores });
    if (u.pathname === '/api/lookups') return j(lk ?? (role === 'AREA_HR' ? LK_AREA : LK_ALL));
    if (u.pathname === '/api/kpi') { log.kpi.push(u.search.replace(/^\?/, '')); if (mode.kpiStatus[region]) return j(mode.kpiStatus[region].body, mode.kpiStatus[region].status); if (kpiDelay[region]) await new Promise(x => setTimeout(x, kpiDelay[region])); return j(kpiOf(region)); }
    if (u.pathname === '/api/budget/summary') { log.bud.push(u.search.replace(/^\?/, '')); if (mode.budStatus[region]) return j({ error: 'boom' }, mode.budStatus[region]); return j(budOf(region)); }
    if (u.pathname === '/api/admin/voids') { log.voids.push(u.search.replace(/^\?/, '')); return j({ days: 90, total: 3, by_store: [{ store_code: '001', store_name: 'Ladprao', count: 3 }], recent: [{ vacancy_id: 1, store_code: '001', store_name: 'Ladprao', department: 'Fresh', level: 'SGM', position_title: 'Cashier', cycle_no: 1, voided_by: 'someone', voided_at: '2026-01-01T00:00:00Z', void_note: null }] }); }
    if (u.pathname === '/api/budget/no-budget') return j({ rows: [], groups: 0, open_vacancy_hc: 0 });
    if (u.pathname === '/api/vacancies') return j({ rows: [], total: 0, truncated: false });
    return j({ rows: [] }); });
  await pg.goto('http://localhost:4173' + url); return pg;
}
const toDash = async (pg) => { await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด|ภาพรวม)/ }).first().click(); await pg.waitForSelector('[data-testid=dash-filters]'); };
const pick = async (pg, field, value, { en = true } = {}) => {
  await pg.getByRole('button', { name: en ? 'Add filter' : 'เพิ่มตัวกรอง' }).click();
  await pg.getByRole('menuitem', { name: new RegExp(`^${field}`) }).click(); await pg.getByRole('menuitemradio', { name: value }).click();
};
const tileText = async (pg, re) => (await pg.locator('.tile', { hasText: re }).first().innerText());

(async () => {
  const b = await chromium.launch();
  // 1) ADMIN: a filter goes to BOTH endpoints with the same query; no level / subregion; clear removes it from both
  { const pg = await open(b, 'ADMIN'); await toDash(pg); await pg.waitForSelector('.tile[data-state=ok]');
    check('ADMIN: first load sends no filter to either endpoint', pg.log.kpi.at(-1) === '' && pg.log.bud.at(-1) === '', JSON.stringify([pg.log.kpi, pg.log.bud]));
    const sel0 = (await pg.locator('[data-testid=dash-filters] [role=listitem]').count());
    check('ADMIN: no chip before any filter, "no filters" hint is shown', sel0 === 0 && (await pg.getByTestId('dash-filters').innerText()).includes('No filters'));
    await pick(pg, 'Region', 'North'); await pg.waitForFunction(() => document.body.innerText.includes('1111'));
    const k1 = pg.log.kpi.at(-1), b1 = pg.log.bud.at(-1);
    check('ADMIN: Region sent to /api/kpi AND /api/budget/summary, same query', k1 === 'region=North' && b1 === 'region=North' && sameSet(k1, b1), JSON.stringify([k1, b1]));
    check('ADMIN: the URL carries the filter (shareable), not localStorage', /[?&]d_region=North\b/.test(pg.url()) && (await pg.evaluate(() => Object.keys(localStorage).filter(k => /filter|region/i.test(k)).length)) === 0, pg.url());
    await pick(pg, 'Store', '001'); await pg.waitForFunction(() => document.body.innerText.includes('1111'));
    await pick(pg, 'Department', 'Fresh'); await pg.waitForTimeout(250);
    const k2 = pg.log.kpi.at(-1), b2 = pg.log.bud.at(-1);
    check('ADMIN: Region + Store + Department go to both endpoints, identical set', sameSet(k2, 'region=North&store=001&department=Fresh') && sameSet(k2, b2), JSON.stringify([k2, b2]));
    check('ADMIN: level and subregion are never sent', ![...pg.log.kpi, ...pg.log.bud].some(q => /level|subregion/.test(q)));
    const chips = await pg.locator('[data-testid=dash-filters] [role=listitem]').allInnerTexts();
    check('ADMIN: 3 chips (Region · North, Store · 001, Department · Fresh), English only', chips.length === 3 && chips.every(c => !THAI.test(c)) && chips.join('|').includes('North') && chips.join('|').includes('001') && chips.join('|').includes('Fresh'), JSON.stringify(chips));
    check('ADMIN: cards show the server numbers (Positions 1111; Budget 1,001)', (await tileText(pg, /Positions in the system/)).includes('1111') && (await tileText(pg, /Budget HC/)).includes('1,001'));
    await pg.getByRole('button', { name: 'Clear all filters' }).click(); await pg.waitForFunction(() => document.body.innerText.includes('323'));
    check('ADMIN: Clear removes the filters from the next request of BOTH endpoints', pg.log.kpi.at(-1) === '' && pg.log.bud.at(-1) === '', JSON.stringify([pg.log.kpi.at(-1), pg.log.bud.at(-1)]));
    check('ADMIN: Clear empties the URL and the chips', !/d_/.test(pg.url()) && (await pg.locator('[data-testid=dash-filters] [role=listitem]').count()) === 0, pg.url());
    // "no Region" uses the server value __none__
    await pick(pg, 'Region', 'No Region'); await pg.waitForTimeout(250);
    check('ADMIN: "No Region" is sent as region=__none__ to both endpoints', pg.log.kpi.at(-1) === 'region=__none__' && pg.log.bud.at(-1) === 'region=__none__', pg.log.kpi.at(-1));
    // chip remove
    await pg.getByRole('button', { name: /^Remove filter Region/ }).click(); await pg.waitForTimeout(250);
    check('ADMIN: removing a chip drops it from both requests', pg.log.kpi.at(-1) === '' && pg.log.bud.at(-1) === '');
    await pg.close(); }

  // 2) rapid changes: the old pair is aborted and only the latest answer is on screen
  { const pg = await open(b, 'ADMIN', { kpiDelay: { North: 1500 } }); await toDash(pg); await pg.waitForSelector('.tile[data-state=ok]');
    const samples = []; let go = true; const sampler = (async () => { while (go) { samples.push(await pg.locator('main').innerText().catch(() => '')); await new Promise(x => setTimeout(x, 40)); } })();
    await pick(pg, 'Region', 'North'); await pick(pg, 'Region', 'South'); await pg.waitForFunction(() => /2222/.test(document.body.innerText)); await pg.waitForTimeout(1800); go = false; await sampler;
    check('rapid change: the first (North) kpi request was aborted', pg.log.aborted.some(u => u.includes('/api/kpi?region=North')), JSON.stringify(pg.log.aborted));
    check('rapid change: its budget request was aborted too (or finished before the switch; never shown)', !samples.some(t => /1111|1,001/.test(t)), 'samples=' + samples.length);
    const final = await pg.locator('main').innerText();
    check('rapid change: only the latest set is shown (Positions 2222 with Budget 2,002)', /2222/.test(final) && /2,002/.test(final) && !/1111|1,001/.test(final));
    check('rapid change: no sample ever mixed numbers of two filters', !samples.some(t => (/2222/.test(t) && /\b3,008\b|1,001/.test(t)) || (/1111/.test(t))));
    await pg.close(); }

  // 3) one endpoint fails: one error for the whole set, with Try again; no half numbers
  { const pg = await open(b, 'ADMIN', { budStatus: { South: 500 } }); await toDash(pg); await pg.waitForSelector('.tile[data-state=ok]');
    await pick(pg, 'Region', 'South'); await pg.waitForSelector('[role=alert]'); const t = await pg.locator('main').innerText();
    check('one endpoint fails: a single error with "Try again", NO card, NO number of the other endpoint', (await pg.locator('.tile').count()) === 0 && !/2222/.test(t) && !/323/.test(t) && t.includes('Could not load the Dashboard') && (await pg.getByRole('button', { name: 'Try again' }).count()) === 1);
    check('one endpoint fails: the filter bar stays so the user can change or clear the filter', (await pg.getByTestId('dash-filters').count()) === 1);
    pg.mode.budStatus = {}; await pg.getByRole('button', { name: 'Try again' }).click(); await pg.waitForSelector('.tile[data-state=ok]');
    check('one endpoint fails: Try again reloads BOTH endpoints and shows the set', (await tileText(pg, /Positions in the system/)).includes('2222') && (await tileText(pg, /Budget HC/)).includes('2,002') && (await pg.locator('[role=alert]').count()) === 0);
    await pg.close(); }
  { const pg = await open(b, 'ADMIN', { kpiStatus: { North: { status: 422, body: { error: 'validation', errors: ['x'], error_details: [{ code: 'invalid_value', field: 'department' }] } } } }); await toDash(pg); await pg.waitForSelector('.tile[data-state=ok]');
    await pick(pg, 'Region', 'North'); await pg.waitForSelector('[role=alert]'); const d = await pg.getByTestId('dash-error-detail').innerText();
    check('422: readable message (no HTTP code, no raw text), English for ADMIN, Try again offered', d.length > 5 && !/HTTP|422|invalid_value/.test(d) && !THAI.test(d) && (await pg.getByRole('button', { name: 'Try again' }).count()) === 1, d);
    await pg.close(); }

  // 4) empty (200, zeros) is "no data for the filters", not an error
  { const pg = await open(b, 'ADMIN'); await toDash(pg); await pg.waitForSelector('.tile[data-state=ok]'); await pick(pg, 'Region', 'Empty Land'); await pg.waitForSelector('text=No data for the selected filters');
    check('empty: "No data for the selected filters" with a clear button, not an error alert, no card with 0', (await pg.locator('[role=alert]').count()) === 0 && (await pg.locator('.tile').count()) === 0 && (await pg.getByRole('button', { name: 'Clear filters' }).count()) === 1);
    await pg.getByRole('button', { name: 'Clear filters' }).first().click(); await pg.waitForSelector('.tile[data-state=ok]');
    check('empty: the clear button brings the data back', (await tileText(pg, /Positions in the system/)).includes('323'));
    await pg.close(); }

  // 5) Time to Fill by group: indicative only, no SLA
  { const pg = await open(b, 'TA'); await toDash(pg); await pg.waitForSelector('[data-testid=ttf-groups]'); const g = pg.getByTestId('ttf-groups'); const t = await g.innerText();
    check('TTF groups: External 12.5 (3 cycles) and Internal 6 (1 cycle) exactly as sent, "Indicative only"', (await g.locator('[data-group=external]').innerText()).includes('12.5') && (await g.locator('[data-group=internal]').innerText()).includes('6') && (await g.getByTestId('ttf-indicative').count()) === 1 && /Indicative only/.test(t));
    check('TTF groups: no SLA / target / pass-fail wording, no Thai in the English view', !/SLA|target|pass|fail|threshold/i.test(t) && !THAI.test(t), t.replace(/\s+/g, ' '));
    await pg.close(); }

  // 6) AREA_HR: only the options of its lookups; a shared link with a value outside them is cut; Thai first
  { const pg = await open(b, 'AREA_HR', { url: '/?d_store=003&d_region=North&d_department=Fresh' }); await pg.waitForSelector('[data-testid=dash-filters]'); await pg.waitForSelector('.tile[data-state=ok]');
    check('AREA_HR: a link with values outside its lookups opens the Dashboard and only the valid one (department Fresh) is sent', pg.log.kpi.every(q => !/store|region/.test(q)) && pg.log.kpi.at(-1) === 'department=Fresh' && pg.log.bud.at(-1) === 'department=Fresh', JSON.stringify([pg.log.kpi, pg.log.bud]));
    check('AREA_HR: the URL is cleaned (store / region dropped)', !/d_store|d_region/.test(pg.url()) && /d_department=Fresh/.test(pg.url()), pg.url());
    await pg.getByRole('button', { name: 'เพิ่มตัวกรอง' }).click(); await pg.getByRole('menuitem', { name: /^สาขา/ }).click();
    const stores = await pg.getByRole('menuitemradio').allInnerTexts();
    check('AREA_HR: Store options are exactly the 2 stores in scope ("code · Thai name"), 003 is not offered', stores.length === 2 && stores.includes('001 · ลาดพร้าว') && stores.includes('002 · ปิ่นเกล้า') && !stores.some(s => s.includes('003')), JSON.stringify(stores));
    await pg.keyboard.press('Escape'); await pg.getByRole('button', { name: 'เพิ่มตัวกรอง' }).click(); await pg.getByRole('menuitem', { name: /^Region/ }).click();
    const regs = await pg.getByRole('menuitemradio').allInnerTexts();
    check('AREA_HR: Region options are only the scope lookups (+ "ไม่ระบุ Region"), no North / South', regs.some(r => r.includes('BKK')) && !regs.some(r => /North|South|Empty/.test(r)), JSON.stringify(regs));
    await pg.keyboard.press('Escape');
    const bar = await pg.getByTestId('dash-filters').innerText(); check('AREA_HR: filter bar is Thai first', THAI.test(bar) && bar.includes('ตัวกรอง'), bar.replace(/\s+/g, ' ').slice(0, 120));
    await pg.close(); }
  // shared link for ADMIN opens the Dashboard directly with the chip
  { const pg = await open(b, 'ADMIN', { url: '/?d_region=North&d_store=001' }); await pg.waitForSelector('.tile[data-state=ok]');
    check('ADMIN: a shared link opens the Dashboard with both filters in the request and as chips', pg.log.kpi.at(-1) === 'region=North&store=001' && sameSet(pg.log.kpi.at(-1), pg.log.bud.at(-1)) && (await pg.locator('[data-testid=dash-filters] [role=listitem]').count()) === 2, pg.log.kpi.at(-1));
    // a drill-down keeps the Dashboard filters
    await pg.locator('.tile', { hasText: /Open positions/ }).first().click(); await pg.waitForTimeout(250);
    check('ADMIN: a card opens the list with the same Region / Store (list filters)', /region=North/.test(pg.url()) && /store=001/.test(pg.url()) && /open=1/.test(pg.url()), pg.url());
    await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด)/ }).click(); await pg.waitForSelector('.tile[data-state=ok]');
    check('ADMIN: back on the Dashboard the filters are still there (memory, no localStorage)', (await pg.locator('[data-testid=dash-filters] [role=listitem]').count()) === 2 && /d_region=North/.test(pg.url()), pg.url());
    await pg.close(); }
  // 7) HR_STORE still has no Dashboard (even from a link)
  { const pg = await open(b, 'HR_STORE', { url: '/?d_region=North' }); await pg.waitForSelector('nav');
    check('HR_STORE: no Dashboard menu, a Dashboard link falls back to the list, no /api/kpi call', (await pg.getByRole('button', { name: /Dashboard/ }).count()) === 0 && (await pg.getByTestId('dash-filters').count()) === 0 && pg.log.kpi.length === 0 && pg.log.bud.length === 0);
    await pg.close(); }
  // 8) responsive: 375 folds into a panel, 768 shows the bar; no horizontal overflow; tap targets >= 24
  for (const w of [375, 768]) for (const role of ['ADMIN', 'AREA_HR']) {
    const pg = await open(b, role, { vp: { width: w, height: 900 } }); await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด)/ }).first().click().catch(async () => { await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด)/ }).click(); }); await pg.waitForSelector('.tile[data-state=ok]');
    const toggle = pg.getByTestId('dash-filters-toggle'); const visible = await toggle.isVisible(); const add = pg.getByRole('button', { name: role === 'ADMIN' ? 'Add filter' : 'เพิ่มตัวกรอง' });
    if (w === 375) {
      check(`${role}@${w}: the filter bar is folded (toggle shown, "Add filter" hidden)`, visible && !(await add.isVisible()) && (await toggle.getAttribute('aria-expanded')) === 'false');
      await toggle.click(); check(`${role}@${w}: the toggle opens the panel`, (await toggle.getAttribute('aria-expanded')) === 'true' && (await add.isVisible()));
    } else check(`${role}@${w}: the bar is open without a toggle`, !visible && (await add.isVisible()));
    await pick(pg, role === 'ADMIN' ? 'Region' : 'Region', role === 'ADMIN' ? 'North' : 'BKK and Greater', { en: role === 'ADMIN' }); await pg.waitForTimeout(300);
    const m = await pg.evaluate(() => { const bad = [...document.querySelectorAll('[data-testid=dash-filters] button, [data-testid=dash-filters] [role=menuitem]')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.width < 24 || r.height < 24); }).map(e => `${e.getAttribute('aria-label') ?? e.innerText.slice(0, 20)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`);
      return { over: document.documentElement.scrollWidth - document.documentElement.clientWidth, bad }; });
    check(`${role}@${w}: no horizontal overflow, every filter control >= 24x24 px`, m.over <= 0 && m.bad.length === 0, JSON.stringify(m));
    await pg.close(); }

  // 9) C2b.1: store labels by language; name_en null = code alone (never the Thai name in the English view)
  { const pg = await open(b, 'ADMIN'); await toDash(pg); await pg.waitForSelector('.tile[data-state=ok]');
    await pg.getByRole('button', { name: 'Add filter' }).click(); await pg.getByRole('menuitem', { name: /^Store/ }).click();
    const opts = await pg.getByRole('menuitemradio').allInnerTexts();
    check('EN: store options are "code · English name"; name_en null shows the code alone; no Thai', JSON.stringify(opts) === JSON.stringify(['001 · Ladprao', '002 · Pinklao', '003']) && !opts.some(o => THAI.test(o)), JSON.stringify(opts));
    await pg.getByRole('menuitemradio', { name: '001 · Ladprao' }).click(); await pg.waitForTimeout(250);
    check('EN: the chip reads "Store · 001 · Ladprao" and the request still carries the 3-character code', (await pg.locator('[data-testid=dash-filters] [role=listitem]').first().innerText()).replace(/\s+/g, ' ').includes('Store · 001 · Ladprao') && pg.log.kpi.at(-1) === 'store=001' && pg.log.bud.at(-1) === 'store=001', pg.log.kpi.at(-1));
    await pick(pg, 'Store', '003'); await pg.waitForTimeout(250);
    check('EN: a store without name_en gives the chip "Store · 003" (no Thai fallback)', (await pg.locator('[data-testid=dash-filters] [role=listitem]').first().innerText()).replace(/\s+/g, ' ').includes('Store · 003') && !THAI.test(await pg.getByTestId('dash-filters').innerText()));
    await pg.close(); }
  { const pg = await open(b, 'AREA_HR'); await toDash(pg); await pg.waitForSelector('.tile[data-state=ok]');
    await pg.getByRole('button', { name: 'เพิ่มตัวกรอง' }).click(); await pg.getByRole('menuitem', { name: /^สาขา/ }).click(); await pg.getByRole('menuitemradio', { name: '001 · ลาดพร้าว' }).click(); await pg.waitForTimeout(250);
    check('TH: the chip reads "สาขา · 001 · ลาดพร้าว"', (await pg.locator('[data-testid=dash-filters] [role=listitem]').first().innerText()).replace(/\s+/g, ' ').includes('สาขา · 001 · ลาดพร้าว') && pg.log.kpi.at(-1) === 'store=001');
    await pg.close(); }
  // 10) C2b.1: the scope line follows the filters (every role that has the Dashboard)
  for (const [role, none, withFilter, thai] of [['ADMIN', 'Counted across all stores', 'Counted for the selected filters', false], ['TA', 'Counted across all stores', 'Counted for the selected filters', false], ['EXEC', 'Counted across all stores', 'Counted for the selected filters', false], ['AREA_HR', 'นับจากสาขาในสิทธิ์ของคุณ', 'นับตามตัวกรองที่เลือก', true]]) {
    const pg = await open(b, role); await toDash(pg); await pg.waitForSelector('.tile[data-state=ok]'); const sc = () => pg.getByTestId('scopeline').innerText();
    const before = await sc(); await pick(pg, thai ? 'Region' : 'Region', thai ? 'BKK and Greater' : 'North', { en: !thai }); await pg.waitForSelector('.tile[data-state=ok]'); await pg.waitForTimeout(200); const during = await sc();
    await pg.getByRole('button', { name: thai ? 'ล้างตัวกรองทั้งหมด' : 'Clear all filters' }).click(); await pg.waitForTimeout(300); const after = await sc();
    check(`${role}: scope line "${none}" without a filter, "${withFilter}" with one, back after clear`, before === none && during === withFilter && after === none, JSON.stringify([before, during, after]));
    await pg.close(); }

  // 11) C2b.1: "Cancelled reports" card (ADMIN / TA): data without a filter, a "does not support filters" note with any filter, and no request to /api/admin/voids then
  for (const role of ['ADMIN', 'TA']) {
    const pg = await open(b, role); await toDash(pg); await pg.waitForSelector('.tile[data-state=ok]'); await pg.waitForSelector('[data-testid=void-card]');
    check(`${role}: no filter: the card shows its data and /api/admin/voids was called (without any Dashboard filter)`, (await pg.getByTestId('void-card').innerText()).includes('Ladprao') && pg.log.voids.length >= 1 && pg.log.voids.every(q => q === ''), JSON.stringify(pg.log.voids));
    await pg.locator('[data-testid=void-card] tr.row').first().click(); await pg.waitForTimeout(300);
    check(`${role}: no filter: clicking a store row still narrows the latest list (store=001 is the card's own row selection)`, pg.log.voids.at(-1) === 'store=001', JSON.stringify(pg.log.voids));
    await pg.locator('[data-testid=void-card] tr.row').first().click(); await pg.waitForTimeout(300);
    let n = pg.log.voids.length;
    for (const [what, fn] of [['Store', () => pick(pg, 'Store', '001')], ['Region', () => pick(pg, 'Region', 'North')], ['Department', () => pick(pg, 'Department', 'Fresh')]]) {
      await fn(); await pg.waitForSelector('.tile[data-state=ok]'); await pg.waitForTimeout(300);
      const card = pg.getByTestId('void-unsupported'); const txt = await card.innerText();
      check(`${role}: with ${what} (and the ones before it) the card stays and says "This item does not support filters yet"`, (await card.count()) === 1 && txt.includes('This item does not support filters yet') && txt.includes('Cancelled reports'), txt.replace(/\s+/g, ' '));
      check(`${role}: with ${what} there is NO request to /api/admin/voids, no 0 on the card, the data card is gone`, pg.log.voids.length === n && (await pg.getByTestId('void-card').count()) === 0 && !/\b0\b/.test(txt));
      check(`${role}: with ${what} the note is announced (role=status, labelled by the card title) and is not an error or empty state`, (await card.locator('[role=status]').count()) === 1 && !!(await card.getAttribute('aria-labelledby')) && (await card.locator('[role=alert]').count()) === 0 && (await card.getAttribute('data-state')) === 'unsupported');
    }
    await pg.getByRole('button', { name: 'Clear all filters' }).click(); await pg.waitForSelector('[data-testid=void-card]');
    check(`${role}: clearing the filters brings the data back and calls /api/admin/voids again`, pg.log.voids.length === n + 1 && (await pg.getByTestId('void-unsupported').count()) === 0 && (await pg.getByTestId('void-card').innerText()).includes('Ladprao'), JSON.stringify(pg.log.voids));
    await pg.close(); }
  for (const role of ['EXEC', 'AREA_HR']) { const pg = await open(b, role); await toDash(pg); await pg.waitForSelector('.tile[data-state=ok]'); await pg.waitForTimeout(300);
    check(`${role}: has no Cancelled reports card at all and never calls /api/admin/voids`, (await pg.getByTestId('void-card').count()) === 0 && (await pg.getByTestId('void-unsupported').count()) === 0 && pg.log.voids.length === 0);
    await pg.close(); }
  await b.close(); console.log(failed ? `\n${failed} FAILED` : '\nall ok'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
