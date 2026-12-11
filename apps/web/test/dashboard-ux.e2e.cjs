// Playwright mock: Dashboard definitions (ⓘ tooltips, bilingual by role), Time to Fill sample warning, Recruiter age card, data status + refresh, AREA_HR store picker.
// Run (vite preview on :4173): NODE_PATH=$(npm root -g) node apps/web/test/dashboard-ux.e2e.cjs
const { chromium } = require('playwright');
const lk = { domains: { fulfillment_plan: [], recruitment_status: [], internal_progress: [], hold_status: [], vacancy_reason: [] }, stores: [{ code: '001', name: 'ลาดพร้าว', last_confirmed_on: null }, { code: '002', name: 'พระราม 2', last_confirmed_on: null }], departments: [], levels: [], recruiters: [], facets: { levels: [], regions: [], recruiters: [] } };
const mkKpi = (ttf, workload) => ({ budget_positions_total: 3008, total: 322, open: 250, dq_rate: 0, dq_rows: 0, confirmed_7d: 0, time_to_fill: ttf, aging: {}, pipeline: {}, pipeline_internal: {}, by_region: {}, by_plan: {}, workload });
const bud = { budget_hc: 3008, open_vacancy_hc: 260, no_budget_hc: 0, vacancy_rate: 0.086, over_budget_groups: 0, by_level: [] };
const perms = { can_report_vacancy: false, can_add_position: false, can_comment: true, can_config_owners: false, can_reopen: false, can_void: false, status_edit: { external: false, internal: false } };
const row = (store, n) => ({ vacancy_id: n, store_code: store, store_name: 'x', department: 'Bakery', level: 'Section Manager', position_title: 'Pos ' + store, row_version: '1', headcount: 1, dq: [], is_open: true, row_type: 'open', has_budget: true, fulfillment_plan: 'External Recruit', recruitment_status: 'Recruiting', recruiter: null });
let failed = 0; const check = (n, ok) => { console.log(ok ? 'ok  ' : 'FAIL', n); if (!ok) failed++; };
async function page(b, role, stores, kpi, reqs) {
  const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await pg.route('**/api/**', async r => { const u = new URL(r.request().url()); const j = o => r.fulfill({ json: o });
    if (u.pathname.endsWith('/events')) return r.abort();
    reqs && reqs.push(u.pathname + u.search);
    if (u.pathname === '/api/me') return j({ email: 'u@x.co', name: role, role, editable: [], ...perms, stores });
    if (u.pathname === '/api/lookups') return j(lk); if (u.pathname === '/api/kpi') return j(kpi); if (u.pathname === '/api/budget/summary') return j(bud);
    if (u.pathname === '/api/admin/voids') return j({ days: 90, total: 0, by_store: [], recent: [] });
    if (u.pathname === '/api/vacancies') { const st = u.searchParams.get('store'); return j({ rows: [row(st || '001', 1)], total: 1, truncated: false }); }
    return j({ rows: [] }); });
  return pg;
}
(async () => {
  const b = await chromium.launch();
  for (const [role, thai] of [['TA', false], ['AREA_HR', true]]) {
    const reqs = []; const pg = await page(b, role, role === 'TA' ? null : ['001', '002'], mkKpi({ cycles: 4, avg_days: 10.9 }, [{ recruiter: 'Somchai', open: 2, avg_aging: null, aging_n: 0 }, { recruiter: 'Mali', open: 3, avg_aging: 12.5, aging_n: 3 }]), reqs);
    await pg.goto('http://localhost:4173/'); if (role === 'AREA_HR') { await pg.getByRole('button', { name: '001 ลาดพร้าว' }).click(); }
    await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด)/ }).click(); await pg.waitForSelector('.tile');
    const t = await pg.locator('main').innerText();
    check(`${role}: Time to Fill line + small-sample warning in the viewer's language`, thai ? t.includes('เฉลี่ย 10.9 วัน (วันปฏิทิน) จาก 4 รอบ') && t.includes('ตัวอย่างน้อย') : t.includes('Average 10.9 calendar days from 4 cycles') && t.includes('Small sample'));
    check(`${role}: total card shows the Budget positions (from the API)`, t.includes('3,008'));
    check(`${role}: scope line`, thai ? t.includes('นับจากสาขาในสิทธิ์ของคุณ') : t.includes('Counted across all stores'));
    await pg.getByRole('tab', { name: thai ? 'ภาระงานสรรหา' : 'Workload' }).click(); await pg.waitForSelector('[data-testid=workload-page]'); const tw = await pg.locator('main').innerText(); // the Recruiter card lives on the Workload page since C3a
    const avgCol = await pg.locator('[data-testid=workload-page] tbody tr.row td[data-label="' + (thai ? 'อายุเฉลี่ย (วัน)' : 'Average age (days)') + '"]').allInnerTexts(); const cycCol = await pg.locator('[data-testid=workload-page] tbody tr.row td[data-label="' + (thai ? 'จำนวนรอบที่ใช้คำนวณ' : 'Cycles counted') + '"]').allInnerTexts();
    check(`${role}: Workload table is the age of open positions; "-" (not 0) when none started, average + cycles in their own columns`, (thai ? tw.includes('อายุเฉลี่ยของตำแหน่งที่ยังเปิด') : tw.includes('Average age of open positions')) && JSON.stringify(avgCol) === JSON.stringify(['12.5', '-']) && JSON.stringify(cycCol) === JSON.stringify(['3', '0']) && !/avg 0 days|เฉลี่ย 0 วัน/.test(tw), JSON.stringify([avgCol, cycCol]));
    await pg.getByRole('tab').first().click(); await pg.waitForSelector('.tile');
    const infos = pg.locator('.tile button[aria-label]'); const n = await infos.count();
    check(`${role}: every KPI card has an ⓘ button (${n})`, n >= 8);
    await infos.first().focus(); await pg.waitForSelector('[role=tooltip]');
    const tip = await pg.locator('[role=tooltip]').first().innerText();
    check(`${role}: keyboard focus opens the tooltip with both languages + scope`, /Every position ever reported vacant/.test(tip) && /ตำแหน่งที่เคยแจ้งว่าง/.test(tip) && /Counted|นับจาก/.test(tip));
    const hdr = await pg.locator('header').innerText();
    check(`${role}: data status = snapshot with time + refresh button (no stream in the mock)`, (thai ? /ข้อมูล ณ \d\d:\d\d \(snapshot\)/.test(hdr) : /Data as of \d\d:\d\d \(snapshot\)/.test(hdr)) && await pg.locator('header').getByRole('button', { name: thai ? 'รีเฟรช' : 'Refresh' }).count() === 1);
    const before = reqs.filter(x => x.startsWith('/api/kpi')).length; await pg.locator('header').getByRole('button', { name: thai ? 'รีเฟรช' : 'Refresh' }).click(); await pg.waitForTimeout(500);
    check(`${role}: refresh reloads the Dashboard`, reqs.filter(x => x.startsWith('/api/kpi')).length > before);
    const b2 = reqs.filter(x => x.startsWith('/api/kpi')).length; await pg.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await pg.waitForTimeout(500);
    check(`${role}: coming back to the tab reloads`, reqs.filter(x => x.startsWith('/api/kpi')).length > b2);
    await pg.close();
  }
  { const pg = await page(b, 'ADMIN', null, mkKpi({ cycles: 12, avg_days: 8.2 }, [])); await pg.goto('http://localhost:4173/'); await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด)/ }).click(); await pg.waitForSelector('.tile'); const t = await pg.locator('main').innerText();
    check('12 cycles: no small-sample warning', t.includes('Average 8.2 calendar days from 12 cycles') && !t.includes('Small sample')); await pg.getByRole('tab', { name: 'Workload' }).click(); await pg.waitForSelector('[data-testid=workload-page]'); check('no open positions: empty text (Workload page)', (await pg.locator('main').innerText()).includes('No open positions')); await pg.close(); }
  { const pg = await page(b, 'ADMIN', null, mkKpi({ cycles: 0, avg_days: null }, [])); await pg.goto('http://localhost:4173/'); await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด)/ }).click(); await pg.waitForSelector('.tile'); const t = await pg.locator('main').innerText();
    check('no closed cycle: "-"-style insufficient text, never 0', t.includes('No closed cycle yet') && t.includes('Not enough data')); await pg.close(); }
  // AREA_HR: store first, no table until chosen, remembered, "all my stores" secondary
  { const reqs = []; const pg = await page(b, 'AREA_HR', ['001', '002'], mkKpi({ cycles: 4, avg_days: 10.9 }, []), reqs); await pg.goto('http://localhost:4173/'); await pg.waitForSelector('.areapick');
    check('AREA_HR: picker on top with code + name', (await pg.locator('.areapick').innerText()).includes('001') && (await pg.locator('.areapick').innerText()).includes('พระราม 2'));
    await pg.waitForTimeout(500);
    check('AREA_HR: no store chosen -> no table, EmptyState "เลือกสาขาเพื่อดูรายการ", no list request', (await pg.locator('td[data-label]').count()) === 0 && (await pg.locator('main').innerText()).includes('เลือกสาขาเพื่อดูรายการ') && !reqs.some(x => x.startsWith('/api/vacancies')));
    await pg.getByRole('button', { name: '002 พระราม 2' }).click(); await pg.waitForSelector('td[data-label]');
    check('AREA_HR: choosing a store loads only that store', reqs.filter(x => x.startsWith('/api/vacancies')).every(x => x.includes('store=002')) && await pg.evaluate(() => localStorage.getItem('taconnect.areaStore')) === '002');
    await pg.reload(); await pg.waitForSelector('td[data-label]'); const r2 = []; 
    check('AREA_HR: last store remembered after reload', (await pg.getByRole('button', { name: '002 พระราม 2' }).getAttribute('aria-pressed')) === 'true'); void r2;
    const nBefore = reqs.length; await pg.getByRole('button', { name: 'ดูรวมทุกสาขาของฉัน' }).click(); await pg.waitForSelector('td[data-label]'); await pg.waitForTimeout(400);
    const all = reqs.slice(nBefore).filter(x => x.startsWith('/api/vacancies'));
    check('AREA_HR: "all my stores" asks without a store (the API still limits to the user\'s stores) and shows the list', all.length > 0 && all.every(x => !x.includes('store=')));
    await pg.close(); }

  // ================= Gate 2 (UX Polish): recruiter name styling on Workload + store-code sorting (Drill Down, Data Quality) =================
  const G2_LK = { ...lk, stores: [{ code: '001', name: 'ซีตา', name_en: 'Zeta', last_confirmed_on: null }, { code: '002', name: 'มะม่วง', name_en: 'Mango', last_confirmed_on: null }, { code: '010', name: 'แอปเปิล', name_en: 'Apple', last_confirmed_on: null }, { code: '100', name: 'กล้วย', name_en: 'Banana', last_confirmed_on: null }] };
  // API order is shuffled on purpose. By code: 001 002 010 100. By English name: 010 (Apple) 100 (Banana) 002 (Mango) 001 (Zeta). By Thai name: 100 001 002 010.
  const G2_NAME = { '001': 'ซีตา', '002': 'มะม่วง', '010': 'แอปเปิล', '100': 'กล้วย' };
  const g2row = (id, code) => ({ vacancy_id: id, store_code: code, store_name: G2_NAME[code], department: 'Bakery', level: 'SGM', position_title: 'Pos ' + code, row_version: '1', headcount: 1, dq: [{ code: 'NO_PLAN', message_th: 'ยังไม่ระบุแผนการเติมอัตรา' }], is_open: true, row_type: 'open', has_budget: true, fulfillment_plan: 'External Recruit', recruitment_status: 'Recruiting', recruiter: 'Somchai' });
  const G2_ROWS = [g2row(1, '010'), g2row(2, '100'), g2row(3, '001'), g2row(4, '002')];
  const G2_WL = [{ recruiter: 'Somchai', open: 2, avg_aging: null, aging_n: 0 }, { recruiter: 'Mali', open: 3, avg_aging: 12.5, aging_n: 3, unlisted: true }, { recruiter: null, open: 1, avg_aging: null, aging_n: 0 }];
  const G2_KPI = { ...mkKpi({ cycles: 4, avg_days: 10.9 }, G2_WL), total: 4, open: 4, dq_rows: 4, dq_rate: 1 };
  async function g2page(role, { vp = { width: 1440, height: 900 }, touch = false, stores = role === 'AREA_HR' ? ['001', '002', '010', '100'] : null, url = '/' } = {}) {
    const ctx = await b.newContext(touch ? { viewport: vp, hasTouch: true, isMobile: true } : { viewport: vp }); const pg = await ctx.newPage(); pg.ctx = ctx; pg.reqs = [];
    await pg.route('**/api/**', async r => { const u = new URL(r.request().url()); const j = o => r.fulfill({ json: o });
      if (u.pathname.endsWith('/events')) return r.abort(); pg.reqs.push(u.pathname + u.search);
      if (u.pathname === '/api/me') return j({ email: 'u@x.co', name: role, role, editable: [], ...perms, stores });
      if (u.pathname === '/api/lookups') return j(G2_LK); if (u.pathname === '/api/kpi') return j(G2_KPI); if (u.pathname === '/api/budget/summary') return j(bud);
      if (u.pathname === '/api/admin/voids') return j({ days: 90, total: 0, by_store: [], recent: [] });
      if (u.pathname === '/api/vacancies') return j({ rows: G2_ROWS, total: 4, truncated: false });
      return j({ rows: [] }); });
    await pg.goto('http://localhost:4173' + url); if (role === 'AREA_HR') await pg.getByRole('button', { name: '001 ซีตา' }).click().catch(() => {}); return pg;
  }
  const g2workload = async pg => { await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด)/ }).first().click(); await pg.getByRole('tab', { name: /^(Workload|ภาระงานสรรหา)$/ }).click(); await pg.waitForSelector('[data-testid=workload-page] tbody tr.row'); };
  const g2codes = (pg, tid, label) => pg.locator(`[data-testid=${tid}] tbody tr:not(.vspace) td[data-label="${label}"]`).allInnerTexts().then(a => a.map(t => (/\d{3}/.exec(t) ?? [''])[0]));
  const g2storeHead = (pg, tid, label) => pg.locator(`[data-testid=${tid}] thead th`, { hasText: label }).getByRole('button');
  // --- G2-A recruiter styling
  for (const [role, w] of [['ADMIN', 1440], ['ADMIN', 768], ['ADMIN', 375], ['AREA_HR', 1440]]) {
    const pg = await g2page(role, { vp: { width: w, height: 900 } }); await g2workload(pg);
    const m = await pg.evaluate(() => { const btn = [...document.querySelectorAll('[data-testid=workload-page] tbody td button')].find(x => /Somchai/.test(x.textContent)), td = btn.closest('td'), cb = getComputedStyle(btn), ct = getComputedStyle(td); return { bc: cb.color, tc: ct.color, bw: cb.fontWeight, tw: ct.fontWeight, cur: cb.cursor, tag: btn.tagName, type: btn.type, title: btn.title, h: Math.round(btn.getBoundingClientRect().height) }; });
    check(`G2 ${role}/${w}: recruiter name has the same colour (${m.bc}) and weight (${m.bw}) as the surrounding cell (${m.tc}, ${m.tw})`, m.bc === m.tc && m.bw === m.tw && m.bw === '400');
    check(`G2 ${role}/${w}: still a native <button type=button> with a title and >= 24px high (${m.h}px); cursor ${m.cur}`, m.tag === 'BUTTON' && m.type === 'button' && m.title.length > 0 && m.h >= 24 && m.cur === 'pointer', JSON.stringify(m));
    await pg.ctx.close();
  }
  { const pg = await g2page('ADMIN'); await g2workload(pg); const btn = pg.getByRole('button', { name: 'Somchai', exact: true });
    check('G2 accessible name of the recruiter control is exactly the recruiter name; title = "Click to see the list"', (await btn.count()) === 1 && (await btn.getAttribute('title')) === 'Click to see the list');
    await btn.hover(); await pg.waitForTimeout(80); const hv = await btn.evaluate(x => { const c = getComputedStyle(x); return { line: c.textDecorationLine, off: c.textUnderlineOffset }; });
    check('G2 hover shows an underline (offset kept)', /underline/.test(hv.line) && hv.off !== 'auto', JSON.stringify(hv));
    await pg.mouse.move(0, 0); const nu = await btn.evaluate(x => getComputedStyle(x).textDecorationLine); check('G2 no underline when not hovered', nu === 'none', nu);
    await pg.keyboard.press('Tab'); await btn.focus(); await pg.keyboard.press('Shift+Tab'); await pg.keyboard.press('Tab'); const fv = await btn.evaluate(x => { const c = getComputedStyle(x); return { vis: x.matches(':focus-visible'), shadow: c.boxShadow, outline: c.outlineStyle, active: document.activeElement === x }; });
    check('G2 keyboard focus-visible ring is shown on the recruiter name', fv.active && fv.vis && fv.shadow !== 'none', JSON.stringify(fv));
    const unl = await pg.locator('[data-testid=workload-page] tbody tr.row', { hasText: 'Mali' }).innerText(); check('G2 the "Not in the list" badge is still shown for an unlisted recruiter', /Not in the list/.test(unl), unl);
    await pg.ctx.close(); }
  { const pg = await g2page('AREA_HR'); await g2workload(pg); check('G2 AREA_HR: the workload scope note is intact and the recruiter control still exists', (await pg.getByTestId('workload-scope').count()) === 1 && (await pg.getByRole('button', { name: 'Somchai', exact: true }).count()) === 1); await pg.ctx.close(); }
  for (const [label, press] of [['Enter', 'Enter'], ['Space', ' ']]) { const pg = await g2page('ADMIN'); await g2workload(pg); const btn = pg.getByRole('button', { name: 'Somchai', exact: true }); await btn.focus(); await pg.keyboard.press(press); await pg.waitForTimeout(250);
    const q = new URL(pg.url()).searchParams; check(`G2 ${label} alone opens the list filtered by that recruiter (open=1 + recruiter=Somchai)`, q.get('open') === '1' && q.get('recruiter') === 'Somchai' && (await pg.getByTestId('workload-page').count()) === 0, pg.url()); await pg.ctx.close(); }
  { const pg = await g2page('ADMIN'); await g2workload(pg); await pg.getByRole('button', { name: 'No recruiter yet', exact: false }).first().click().catch(async () => { await pg.locator('[data-testid=workload-page] tbody td button').last().click(); }); await pg.waitForTimeout(250);
    const q = new URL(pg.url()).searchParams; check('G2 the "no recruiter" row opens the list with recruiter=__none__ and open=1', q.get('recruiter') === '__none__' && q.get('open') === '1', pg.url()); await pg.ctx.close(); }
  { const pg = await g2page('ADMIN', { vp: { width: 375, height: 812 }, touch: true }); await g2workload(pg); await pg.getByRole('button', { name: 'Mali', exact: true }).tap(); await pg.waitForTimeout(300);
    const q = new URL(pg.url()).searchParams; check('G2 touch (hasTouch + isMobile 375px): tapping a recruiter name opens the list (open=1 + recruiter=Mali)', q.get('open') === '1' && q.get('recruiter') === 'Mali', pg.url()); await pg.ctx.close(); }
  // --- G2-B store-code sorting
  const CODE_ASC = ['001', '002', '010', '100'], CODE_DESC = ['100', '010', '002', '001'];
  for (const [tid, tab, tabTh] of [['drill-page', 'Drill Down', 'รายละเอียดตำแหน่งงาน'], ['quality-page', 'Data Quality', 'คุณภาพข้อมูล']]) for (const [role, th] of [['ADMIN', false], ['AREA_HR', true]]) {
    const pg = await g2page(role); await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด)/ }).first().click(); await pg.getByRole('tab', { name: th ? tabTh : tab, exact: true }).click(); await pg.waitForSelector(`[data-testid=${tid}] tbody tr:not(.vspace)`);
    const SL = th ? 'สาขา' : 'Store'; await pg.waitForTimeout(900); const n0 = pg.reqs.length, head = g2storeHead(pg, tid, SL);
    const before = await g2codes(pg, tid, SL); await head.click(); await pg.waitForTimeout(700); const asc = await g2codes(pg, tid, SL); const n1 = pg.reqs.length;
    const names = await pg.locator(`[data-testid=${tid}] tbody tr:not(.vspace) td[data-label="${SL}"]`).allInnerTexts();
    await head.click(); await pg.waitForTimeout(700); const desc = await g2codes(pg, tid, SL); const sortReqs = pg.reqs.slice(n0).filter(x => /^\/api\/(vacancies|kpi|budget)/.test(x));
    check(`G2 ${tab} ${role} (${th ? 'TH' : 'EN'}): Store ASC by code ${CODE_ASC} (API order was ${before}), DESC by code ${CODE_DESC}`, JSON.stringify(asc) === JSON.stringify(CODE_ASC) && JSON.stringify(desc) === JSON.stringify(CODE_DESC), JSON.stringify({ before, asc, desc }));
    check(`G2 ${tab} ${role}: Store cell text is unchanged (${th ? 'Thai' : 'English'} name + code), not reordered by name`, names.length === 4 && (th ? names[0].includes('ซีตา') && !/Zeta/.test(names.join()) : names[0].includes('Zeta') && !/ซีตา/.test(names.join())), JSON.stringify(names));
    check(`G2 ${tab} ${role}: the sort click sends no request (counted after loading settled: ${n1 - n0} requests caused by the first click, ${sortReqs.length} data requests over both clicks)`, n1 === n0 && sortReqs.length === 0, JSON.stringify(pg.reqs.slice(n0)));
    check(`G2 ${tab} ${role}: aria-sort follows the click (descending now)`, (await pg.locator(`[data-testid=${tid}] thead th`, { hasText: SL }).getAttribute('aria-sort')) === 'descending');
    if (role === 'ADMIN') { const dk = await g2codes(pg, tid, SL); await pg.setViewportSize({ width: 375, height: 812 }); await pg.waitForTimeout(400); const mob = await g2codes(pg, tid, SL);
      check(`G2 ${tab}: mobile card order (375px) == desktop grid order for the same sort state (${dk})`, JSON.stringify(mob) === JSON.stringify(dk) && mob.length === 4, JSON.stringify({ dk, mob })); }
    await pg.ctx.close();
  }
  { const pg = await g2page('ADMIN'); await pg.waitForSelector('td[data-label="Store"]'); const SLn = 'Store', head = pg.locator('thead th', { hasText: SLn }).getByRole('button'), th = pg.locator('thead th', { hasText: SLn });
    const nm = async () => (await pg.locator('tbody tr:not(.vspace) td[data-label="Store"]').allInnerTexts()).map(t => t.split('\n')[0].trim());
    await head.click(); await pg.waitForTimeout(150); const a = await nm(), as = await th.getAttribute('aria-sort'); await head.click(); await pg.waitForTimeout(150); const d = await nm(), ds = await th.getAttribute('aria-sort'); await head.click(); await pg.waitForTimeout(150); const off = await th.getAttribute('aria-sort');
    check('G2 Vacancy Management: Store sort is still by NAME (not code) and toggles asc -> desc -> off', JSON.stringify(a) === JSON.stringify([...a].sort((x, y) => x.localeCompare(y, 'th'))) && JSON.stringify(d) === JSON.stringify([...a].reverse()) && as === 'ascending' && ds === 'descending' && off === 'none', JSON.stringify({ a, d, as, ds, off }));
    await pg.ctx.close(); }
  // HR_STORE still has no Dashboard and no picker
  { const pg = await page(b, 'HR_STORE', ['001'], mkKpi({ cycles: 4, avg_days: 1 }, [])); await pg.goto('http://localhost:4173/'); await pg.waitForSelector('td[data-label]');
    check('HR_STORE: no Dashboard tab, no AREA picker', (await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด)/ }).count()) === 0 && (await pg.locator('.areapick').count()) === 0); await pg.close(); }
  await b.close(); console.log(failed ? `${failed} FAILED` : 'all ok'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ERROR', e.message); process.exit(1); });
