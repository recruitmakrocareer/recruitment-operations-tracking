// Playwright mock: Dashboard C1 (page frame, card states, Overview). Checks the UI only; the data limits of the API are NOT verified here (see apps/api/test/dashboard-scope.int.test.ts).
// Run (vite preview on :4173): NODE_PATH=$(npm root -g) node apps/web/test/dashboard-c1.e2e.cjs
const { chromium } = require('playwright');
const lk = { domains: { fulfillment_plan: [], recruitment_status: [], internal_progress: [], hold_status: [], vacancy_reason: [] }, stores: [{ code: '001', name: 'Ladprao', last_confirmed_on: null }, { code: '002', name: 'Pinklao', last_confirmed_on: null }], departments: [], levels: [], recruiters: [], facets: { levels: [], regions: [], recruiters: [] } };
const BY_PLAN = { 'External Recruit': 150, 'Internal Promote': 40, 'Internal Transfer': 20, Hold: 10, __none__: 49, __closed__: 54 }; // open groups add up to 269, closed 54, total 323
const kpi = (o = {}) => ({ budget_positions_total: 3008, total: 323, open: 269, dq_rate: 5 / 323, dq_rows: 5, confirmed_7d: 0, time_to_fill: { cycles: 4, avg_days: 10.9 }, aging: {}, pipeline: {}, pipeline_internal: {}, by_region: { East: 20, 'BKK and Greater': 120, North: 60, South: 123 }, by_plan: BY_PLAN, workload: [], ...o });
const bud = { budget_hc: 3008, open_vacancy_hc: 260, no_budget_hc: 0, vacancy_rate: 0.0864, over_budget_groups: 2, by_level: [] };
const perms = { can_report_vacancy: false, can_add_position: false, can_comment: true, can_config_owners: false, can_reopen: false, can_void: false, status_edit: { external: false, internal: false } };
const THAI = /[฀-๿]/;
let failed = 0; const check = (n, ok, extra = '') => { console.log(ok ? 'ok  ' : 'FAIL', n, extra); if (!ok) failed++; };
async function open(b, role, { vp = { width: 1440, height: 900 }, k = kpi(), budget = bud, budFail = null, kpiDelay = 0, kpiFail = false, stores } = {}) {
  const pg = await b.newPage({ viewport: vp }); const st = { budFail, kpiFail, k, budget };
  await pg.route('**/api/**', async r => { const u = new URL(r.request().url()); const j = (o, status = 200) => r.fulfill({ status, json: o });
    if (u.pathname.endsWith('/events')) return r.abort();
    if (u.pathname === '/api/me') return j({ email: 'u@x.co', name: role, role, editable: [], ...perms, stores: stores === undefined ? (role === 'AREA_HR' ? ['001', '002'] : role === 'HR_STORE' ? ['001'] : null) : stores });
    if (u.pathname === '/api/lookups') return j(lk);
    if (u.pathname === '/api/kpi') { if (kpiDelay) await new Promise(x => setTimeout(x, kpiDelay)); return st.kpiFail ? j({ error: 'boom' }, 500) : j(st.k); }
    if (u.pathname === '/api/budget/summary') { if (kpiDelay) await new Promise(x => setTimeout(x, kpiDelay)); return st.budFail ? j({ error: 'boom' }, 500) : j(st.budget); }
    if (u.pathname === '/api/admin/voids') return j({ days: 90, total: 0, by_store: [], recent: [] });
    if (u.pathname === '/api/budget/no-budget') return j({ rows: [], groups: 0, open_vacancy_hc: 0 });
    if (u.pathname === '/api/vacancies') return j({ rows: [], total: 0, truncated: false });
    return j({ rows: [] }); });
  pg.st = st; await pg.goto('http://localhost:4173/'); return pg;
}
const toDash = async (pg, role) => { if (role === 'AREA_HR') await pg.getByRole('button', { name: '001 Ladprao' }).click().catch(() => {}); await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด)/ }).click(); };
const tile = (pg, re) => pg.locator('.tile', { hasText: re }).first();
const PAGES = { en: ['Overview', 'Pipeline', 'Drill Down', 'Aging', 'Workload', 'Data Quality'], th: ['ภาพรวม', 'ความคืบหน้าการสรรหา', 'รายละเอียดตำแหน่งงาน', 'ระยะเวลาตำแหน่งว่าง', 'ภาระงานสรรหา', 'คุณภาพข้อมูล'] };

(async () => {
  const b = await chromium.launch();
  // (a) six pages, switched by role=tab buttons; Overview, Pipeline, Drill Down, Aging and Workload are built (C3a / C3b)
  for (const [role, lang] of [['TA', 'en'], ['AREA_HR', 'th']]) {
    const pg = await open(b, role); await toDash(pg, role); await pg.waitForSelector('.tile');
    const tabs = pg.getByRole('tab'); check(`${role}: Dashboard has exactly 6 tabs in a tablist`, (await tabs.count()) === 6 && (await pg.getByRole('tablist').count()) === 1);
    check(`${role}: tab names in the viewer's language`, JSON.stringify(await tabs.allInnerTexts()) === JSON.stringify(PAGES[lang]), JSON.stringify(await tabs.allInnerTexts()));
    check(`${role}: Overview is selected first (aria-selected) and shows the cards`, (await tabs.first().getAttribute('aria-selected')) === 'true' && (await pg.locator('.tile').count()) >= 4);
    for (let i = 1; i < 6; i++) {
      await tabs.nth(i).click(); await pg.waitForTimeout(60);
      const sel = await tabs.evaluateAll(ts => ts.map(t => t.getAttribute('aria-selected')));
      const dev = lang === 'en' ? 'Under development' : 'กำลังพัฒนา';
      await pg.waitForSelector(`[data-testid=${['', 'pipeline', 'drill', 'aging', 'workload', 'quality'][i]}-page]`); const panel = await pg.getByRole('tabpanel').innerText();
      check(`${role}: tab ${i + 1} is built: the only selected one, its page shows and does not say "${dev}"`, sel.filter(x => x === 'true').length === 1 && sel[i] === 'true' && !panel.includes(dev));
    }
    await tabs.nth(0).click(); await pg.keyboard.press('ArrowRight'); check(`${role}: ArrowRight moves to the next tab`, (await tabs.nth(1).getAttribute('aria-selected')) === 'true');
    await pg.close();
  }
  // Gate 1 (UX Polish): tab labels, heading, URL keys, ARIA and keyboard, on all 6 pages, EN roles (ADMIN / TA / EXEC) and TH (AREA_HR)
  const KEYS = ['overview', 'pipeline', 'drill', 'aging', 'workload', 'quality'];
  for (const [role, lang] of [['ADMIN', 'en'], ['TA', 'en'], ['EXEC', 'en'], ['AREA_HR', 'th']]) {
    const pg = await open(b, role); await toDash(pg, role); await pg.waitForSelector('.tile'); const tabs = pg.getByRole('tab'); const H = lang === 'en' ? 'Dashboard' : 'แดชบอร์ด';
    check(`G1 ${role}: the 6 tab labels are exactly ${PAGES[lang].join(' / ')}`, JSON.stringify(await tabs.allInnerTexts()) === JSON.stringify(PAGES[lang]), JSON.stringify(await tabs.allInnerTexts()));
    { const menu = await pg.locator('nav button', { hasText: /Dashboard|แดชบอร์ด/ }).allInnerTexts();
      check(`G1 ${role}: exactly 1 Dashboard menu button, and its text is exactly "${H}" (not "Dashboard ภาพรวม")`, menu.length === 1 && menu[0].trim() === H, JSON.stringify(menu)); }
    { const TL = lang === 'en' ? 'Dashboard pages' : 'หน้าของแดชบอร์ด', tl = pg.getByRole('tablist');
      check(`G1 ${role}: the tablist accessible name is exactly "${TL}"`, (await tl.count()) === 1 && (await tl.getAttribute('aria-label')) === TL && (await pg.getByRole('tablist', { name: TL, exact: true }).count()) === 1, await tl.getAttribute('aria-label')); }
    const bad = { h: [], url: [], aria: [], thai: [] };
    for (let i = 0; i < 6; i++) {
      await tabs.nth(i).click(); await pg.waitForSelector(i === 0 ? '.tile' : `[data-testid=${['', 'pipeline', 'drill', 'aging', 'workload', 'quality'][i]}-page]`);
      const heads = await pg.evaluate(() => [...document.querySelectorAll('h1, h2, h3, [role=heading]')].map(x => x.textContent.trim()));
      const h2 = (await pg.locator('.dashpanel .pagehead h2').allInnerTexts()).map(x => x.trim());
      if (JSON.stringify(h2) !== JSON.stringify([H]) || heads.some(x => /Dashboard ภาพรวม/.test(x))) bad.h.push(`${KEYS[i]}: ${JSON.stringify(h2)}`);
      const u = new URL(pg.url()).searchParams.get('d_page'); if (u !== (i === 0 ? null : KEYS[i])) bad.url.push(`${KEYS[i]}: ${u}`);
      const a = await tabs.evaluateAll((ts, k) => ts.map((t, j) => ({ id: t.id, sel: t.getAttribute('aria-selected'), ctl: t.getAttribute('aria-controls'), ti: t.tabIndex, ok: j === k })), i);
      const panel = await pg.getByRole('tabpanel').evaluate(x => ({ id: x.id, lb: x.getAttribute('aria-labelledby') }));
      if (!a.every((t, j) => t.id === `dash-tab-${KEYS[j]}` && t.ctl === `dash-panel-${KEYS[j]}` && t.sel === String(j === i) && t.ti === (j === i ? 0 : -1)) || panel.id !== `dash-panel-${KEYS[i]}` || panel.lb !== `dash-tab-${KEYS[i]}`) bad.aria.push(`${KEYS[i]}: ${JSON.stringify(a)} ${JSON.stringify(panel)}`);
      if (lang === 'en' && /[\u0E00-\u0E7F]/.test(await pg.getByRole('tabpanel').innerText())) bad.thai.push(KEYS[i]);
    }
    check(`G1 ${role}: <h2> is "${H}" on all 6 pages and no heading says "Dashboard ภาพรวม"`, bad.h.length === 0, bad.h.join(' | '));
    check(`G1 ${role}: d_page URL values unchanged (Overview writes none, the others overview/pipeline/drill/aging/workload/quality)`, bad.url.length === 0, bad.url.join(' | '));
    check(`G1 ${role}: ARIA tablist/tab/tabpanel, aria-selected, aria-controls, roving tabindex unchanged on all 6 pages`, bad.aria.length === 0, bad.aria.join(' | '));
    if (lang === 'en') check(`G1 ${role}: no Thai text on any of the 6 pages`, bad.thai.length === 0, bad.thai.join(','));
    await tabs.nth(0).click(); await tabs.nth(0).focus(); const sel = async () => (await tabs.evaluateAll(ts => ts.findIndex(t => t.getAttribute('aria-selected') === 'true')));
    const seq = []; for (const k of ['ArrowRight', 'End', 'ArrowRight', 'Home', 'ArrowLeft']) { await pg.keyboard.press(k); await pg.waitForTimeout(80); seq.push(await sel()); }
    check(`G1 ${role}: keyboard ArrowRight / End / wrap / Home / ArrowLeft-wrap = 1,5,0,0,5`, JSON.stringify(seq) === JSON.stringify([1, 5, 0, 0, 5]), JSON.stringify(seq));
    const foc = await pg.evaluate(() => { const e = document.activeElement, c = getComputedStyle(e); return { role: e.getAttribute('role'), vis: e.matches(':focus-visible'), outline: c.outlineStyle + ' ' + c.outlineWidth, shadow: c.boxShadow }; });
    check(`G1 ${role}: focus stays on the selected tab and is visible (outline or ring)`, foc.role === 'tab' && foc.vis && (!/^none/.test(foc.outline) || foc.shadow !== 'none'), JSON.stringify(foc));
    await pg.close();
  }
  // (b) menu by role
  { const pg = await open(b, 'HR_STORE'); await pg.waitForSelector('nav'); check('HR_STORE: no Dashboard menu', (await pg.getByRole('button', { name: /Dashboard|แดชบอร์ด/ }).count()) === 0 && (await pg.locator('nav button').count()) >= 1); await pg.close(); }
  { const pg = await open(b, 'AREA_HR'); await pg.waitForSelector('nav'); check('AREA_HR: sees the Dashboard menu', (await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด)/ }).count()) === 1); await pg.close(); }
  for (const role of ['ADMIN', 'EXEC']) { const pg = await open(b, role); await pg.waitForSelector('nav'); check(`${role}: sees the Dashboard menu`, (await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด)/ }).count()) === 1); await pg.close(); }
  // (c) plans: 5 open groups that add up to open; closed kept apart
  for (const [role, lang] of [['TA', 'en'], ['AREA_HR', 'th']]) {
    const pg = await open(b, role); await toDash(pg, role); await pg.waitForSelector('[data-testid=plan-strip]');
    const strip = pg.getByTestId('plan-strip'); const items = await strip.locator('li button').evaluateAll(bs => bs.map(x => ({ plan: x.dataset.plan, n: Number(x.querySelector('b').dataset.n) })));
    check(`${role}: 5 open plan groups in order (External, Promote, Transfer, Hold, no plan)`, JSON.stringify(items.map(i => i.plan)) === JSON.stringify(['External Recruit', 'Internal Promote', 'Internal Transfer', 'Hold', '__none__']), JSON.stringify(items));
    const sum = items.reduce((a, i) => a + i.n, 0); const open_ = await pg.getByTestId('plan-sum').getAttribute('data-open');
    check(`${role}: the 5 groups add up to the open total (${sum} = ${open_} = 269)`, sum === 269 && Number(open_) === 269 && (await pg.getByTestId('plan-sum').getAttribute('data-sum')) === '269');
    const closed = pg.getByTestId('plan-closed'); const ct = await closed.innerText();
    check(`${role}: closed (54) is separate: not one of the 5 groups, wording says it is not in the open total`, (await closed.getAttribute('data-closed')) === '54' && ct.includes('54') && !items.some(i => i.plan === '__closed__') && (lang === 'en' ? /not part of the open total/.test(ct) : /ไม่รวมในยอดที่ยังเปิดอยู่/.test(ct)), ct);
    check(`${role}: no mismatch warning when the groups add up`, (await strip.getByRole('alert').count()) === 0);
    if (role === 'TA') {
      await strip.locator('button[data-plan="Internal Promote"]').click(); await pg.waitForTimeout(150);
      check('TA: a plan row opens the list filtered by that plan (plan + open=1)', /plan=Internal\+Promote/.test(pg.url()) && /open=1/.test(pg.url()), pg.url());
    }
    await pg.close();
  }
  { const pg = await open(b, 'TA', { k: kpi({ by_plan: { ...BY_PLAN, Hold: 9 } }) }); await toDash(pg, 'TA'); await pg.waitForSelector('[data-testid=plan-strip]');
    check('TA: when the groups do not add up to open the strip says so (nothing is recomputed silently)', (await pg.getByTestId('plan-strip').getByRole('alert').count()) === 1); await pg.close(); }
  // Region bar: sorted most to least, still opens the list
  { const pg = await open(b, 'TA'); await toDash(pg, 'TA'); await pg.waitForSelector('.tile[data-state=ok]'); const card = pg.locator('.card, [data-slot=card], div').filter({ hasText: 'Positions by Region' }).last();
    const rows = await pg.locator('button', { hasText: /records$/ }).evaluateAll(bs => bs.map(x => x.innerText.replace(/\s+/g, ' ')));
    const reg = rows.filter(r => /^(South|BKK and Greater|North|East)\b/.test(r)).map(r => ({ n: r.split(' ')[0] === 'BKK' ? 'BKK' : r.split(' ')[0], v: Number((/ (\d+) records/.exec(r) ?? [])[1]) }));
    check('TA: Region bars are sorted from most to least', reg.length === 4 && reg.every((x, i) => i === 0 || reg[i - 1].v >= x.v), JSON.stringify(reg));
    await pg.locator('button', { hasText: /^South/ }).first().click(); await pg.waitForTimeout(150); check('TA: a Region bar still opens the list (region filter)', /region=South/.test(pg.url()), pg.url()); void card; await pg.close(); }
  // (d) four card states
  { const pg = await open(b, 'TA', { kpiDelay: 700 }); await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด)/ }).click(); await pg.waitForSelector('[aria-busy=true]', { timeout: 3000 });
    const t = await pg.locator('main').innerText(); check('state loading: skeletons, no number is shown (no 0, no 323)', (await pg.locator('[aria-busy=true]').count()) >= 1 && !/\b0\b/.test(t) && !t.includes('323'), t.replace(/\s+/g, ' ').slice(0, 120));
    await pg.waitForSelector('.tile[data-state=ok]'); await pg.close(); }
  { const pg = await open(b, 'TA', { k: kpi({ total: 0, open: 0, dq_rows: 0, dq_rate: 0, by_plan: { 'External Recruit': 0, 'Internal Promote': 0, 'Internal Transfer': 0, Hold: 0, __none__: 0, __closed__: 0 }, by_region: {} }) }); await toDash(pg, 'TA'); await pg.waitForSelector('.tile');
    const n = await pg.locator('.tile[data-state=empty]').count(); const txt = await pg.locator('.tile[data-state=empty]').allInnerTexts();
    check('state empty: total / open / data-quality cards say "No data found" (not 0)', n === 3 && txt.every(x => x.includes('No data found')) && (await pg.locator('.tile[data-state=empty] b.text-3xl').count()) === 0, JSON.stringify(txt)); await pg.close(); }
  { const pg = await open(b, 'AREA_HR', { k: kpi({ total: 0, open: 0, dq_rows: 0, dq_rate: 0, by_plan: {}, by_region: {} }) }); await toDash(pg, 'AREA_HR'); await pg.waitForSelector('.tile');
    check('state empty (Thai): "ไม่พบข้อมูล"', (await pg.locator('.tile[data-state=empty]').allInnerTexts()).every(x => x.includes('ไม่พบข้อมูล'))); await pg.close(); }
  // C2b: /api/kpi and /api/budget/summary are loaded as one set, so a Budget failure is an error for the whole set (never half the numbers)
  { const pg = await open(b, 'TA', { budFail: true }); await toDash(pg, 'TA'); await pg.waitForSelector('[role=alert]');
    const t = await pg.locator('main').innerText();
    check('state error: a Budget failure shows one error with "Try again" and NO number from the other endpoint', t.includes('Could not load the Dashboard') && (await pg.getByRole('button', { name: 'Try again' }).count()) === 1 && (await pg.locator('.tile').count()) === 0 && !t.includes('323'));
    pg.st.budFail = false; await pg.getByRole('button', { name: 'Try again' }).click(); await pg.waitForSelector('.tile[data-unit=people][data-state=ok]');
    check('state error: Try again reloads the whole set and the cards recover', (await pg.locator('[role=alert]').count()) === 0 && (await tile(pg, /Budget HC/).innerText()).includes('3,008') && (await tile(pg, /Positions in the system/).innerText()).includes('323')); await pg.close(); }
  { const pg = await open(b, 'TA', { kpiFail: true }); await toDash(pg, 'TA'); await pg.waitForSelector('[role=alert]'); const t = await pg.locator('main').innerText();
    check('state error (whole page): message + "Try again" button', t.includes('Could not load the Dashboard') && (await pg.getByRole('button', { name: 'Try again' }).count()) === 1); await pg.close(); }
  for (const [role, lang] of [['TA', 'en'], ['AREA_HR', 'th']]) {
    const lo = await open(b, role, { k: kpi({ time_to_fill: { cycles: 4, avg_days: 10.9 } }) }); await toDash(lo, role); await lo.waitForSelector('.tile');
    const badge = lang === 'en' ? 'Indicative only' : 'ใช้อ้างอิงเบื้องต้น'; const ttf = tile(lo, lang === 'en' ? /Time to Fill/ : /Time to Fill/);
    check(`${role}: low sample (4 cycles) shows the "${badge}" badge`, (await ttf.innerText()).includes(badge)); await lo.close();
    const hi = await open(b, role, { k: kpi({ time_to_fill: { cycles: 12, avg_days: 9.5 } }) }); await toDash(hi, role); await hi.waitForSelector('.tile');
    check(`${role}: 12 cycles: no badge`, !(await tile(hi, /Time to Fill/).innerText()).includes(badge)); await hi.close();
  }
  // (e) units match the kind of data
  { const pg = await open(b, 'TA'); await toDash(pg, 'TA'); await pg.waitForSelector('.tile[data-unit=groups]');
    const want = [[/Positions in the system/, 'records', /records/], [/Open positions/, 'records', /records/], [/Records with incomplete data/, 'percent', /%/], [/Time to Fill/, 'days', /days/], [/Budget HC/, 'people', /people/], [/Open Vacancy HC/, 'people', /people/], [/Vacancy Rate/, 'percent', /%/], [/Groups with open HC above Budget/, 'groups', /groups/]];
    for (const [re, kind, text] of want) { const t = tile(pg, re); check(`units: "${re.source}" counts ${kind}`, (await t.getAttribute('data-unit')) === kind && text.test(await t.innerText()), (await t.innerText()).replace(/\s+/g, ' ').slice(0, 90)); }
    const rate = await tile(pg, /Vacancy Rate/).innerText(); const dq = await tile(pg, /Records with incomplete data/).innerText();
    check('units: Vacancy Rate says people ÷ people (not records); data quality says records ÷ records', /people ÷ people \(not records\)/.test(rate) && /records ÷ records/.test(dq));
    check('units: Vacancy Rate stays open HC ÷ Budget HC (260 / 3,008 = 8.6%) from the API value', rate.includes('8.6%')); await pg.close(); }
  // (f) language by role
  { const pg = await open(b, 'TA', { k: kpi({ aging: {}, pipeline: {}, by_region: { East: 20 } }) }); await toDash(pg, 'TA'); await pg.waitForSelector('.tile'); const t = await pg.locator('main').innerText();
    check('TA (English reader): no Thai text anywhere on the Overview', !THAI.test(t), (t.match(/[฀-๿][^\n]{0,30}/) ?? [''])[0]);
    for (const i of [1, 3, 5]) { await pg.getByRole('tab').nth(i).click(); // wait for the REAL page (never a skeleton) before looking for Thai
      await pg.waitForSelector(`[data-testid=${['', 'pipeline', '', 'aging', '', 'quality'][i]}-page]`); await pg.waitForFunction(() => !document.querySelector('[data-testid=dash-loading],[data-testid=quality-table-loading],[aria-busy=true]'), null, { timeout: 8000 });
      if (i === 5) await pg.waitForSelector('[data-testid=quality-basis]');
      check(`TA: page ${i + 1} (Pipeline, Aging, Data Quality) has no Thai once its content has loaded`, !THAI.test(await pg.locator('main').innerText())); } await pg.close(); }
  { const pg = await open(b, 'AREA_HR'); await toDash(pg, 'AREA_HR'); await pg.waitForSelector('.tile'); const t = await pg.locator('main').innerText();
    check('AREA_HR (Thai reader): Thai main text on the cards and the plan strip', /ตำแหน่งในระบบ/.test(t) && /แยกตามแผนการเติมอัตรา/.test(t) && /ตำแหน่งที่ปิดแล้ว/.test(t)); await pg.close(); }
  // (g) 375 px
  for (const role of ['TA', 'AREA_HR']) {
    const pg = await open(b, role, { vp: { width: 375, height: 667 } }); await toDash(pg, role); await pg.waitForSelector('.tile');
    const over = () => pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`${role} @375: Overview has no horizontal scroll`, (await over()) <= 0, `${await over()}px`);
    const tabs = pg.getByRole('tab'); const boxes = await tabs.evaluateAll(ts => ts.map(t => { const r = t.getBoundingClientRect(); return { x: r.x, r: r.right, h: r.height, w: r.width }; }));
    check(`${role} @375: all 6 tabs are inside the screen, >= 44px high`, boxes.length === 6 && boxes.every(x => x.x >= 0 && x.r <= 375 && x.h >= 43.5 && x.w >= 43.5), JSON.stringify(boxes.map(x => [Math.round(x.x), Math.round(x.r), Math.round(x.h)])));
    let ok = true; for (let i = 0; i < 6; i++) { await tabs.nth(i).click(); await pg.waitForTimeout(40); if ((await tabs.nth(i).getAttribute('aria-selected')) !== 'true' || (await over()) > 0) ok = false; }
    check(`${role} @375: every page can be reached by tapping, none scrolls sideways`, ok); await pg.close();
  }
  await b.close(); console.log(failed ? `\n${failed} FAILED` : '\nall ok'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
