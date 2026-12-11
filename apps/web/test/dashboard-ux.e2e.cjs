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
  // HR_STORE still has no Dashboard and no picker
  { const pg = await page(b, 'HR_STORE', ['001'], mkKpi({ cycles: 4, avg_days: 1 }, [])); await pg.goto('http://localhost:4173/'); await pg.waitForSelector('td[data-label]');
    check('HR_STORE: no Dashboard tab, no AREA picker', (await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด)/ }).count()) === 0 && (await pg.locator('.areapick').count()) === 0); await pg.close(); }
  await b.close(); console.log(failed ? `${failed} FAILED` : 'all ok'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ERROR', e.message); process.exit(1); });
