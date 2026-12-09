// Playwright mock: 2,900 positions -> only the visible rows are in the DOM; sticky header; edit state; scrolling reaches the last row.
// Run (vite preview on :4173): NODE_PATH=$(npm root -g) node apps/web/test/grid-perf.e2e.cjs
const { chromium } = require('playwright');
const N = 2900;
const rows = Array.from({ length: N }, (_, i) => ({ vacancy_id: i + 1, store_code: '001', store_name: 'ลาดพร้าว', department: `Dept ${String(i).padStart(4, '0')}`, position_title: `Pos ${i + 1}`, level: 'Section Manager', row_version: '1', headcount: 1, dq: [], is_open: true, row_type: 'open', has_budget: true, fulfillment_plan: 'External Recruit', recruitment_status: null, recruiter: null, recruiter_unlisted: false }));
const lk = { domains: { fulfillment_plan: [{ code: 'External Recruit', label: 'External Recruit' }, { code: 'Hold', label: 'Hold' }], recruitment_status: [{ code: 'Recruiting', label: 'Recruiting' }], internal_progress: [], hold_status: [], vacancy_reason: [] }, stores: [{ code: '001', name: 'ลาดพร้าว' }], recruiters: ['Somchai'], facets: { levels: [], regions: [], recruiters: [] }, departments: [], levels: [] };
let failed = 0; const check = (n, ok) => { console.log(ok ? 'ok  ' : 'FAIL', n); if (!ok) failed++; };
(async () => {
  const b = await chromium.launch();
  for (const [sz, w, h] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
    const pg = await b.newPage({ viewport: { width: w, height: h } }); let patched = 0;
    await pg.route('**/api/**', r => { const u = new URL(r.request().url()); const j = o => r.fulfill({ json: o });
      if (u.pathname.endsWith('/events')) return r.abort();
      if (u.pathname === '/api/me') return j({ email: 'u@x.co', name: 'TA', role: 'TA', stores: null, editable: ['recruiter'], can_report_vacancy: false, can_add_position: false, can_comment: true, can_config_owners: false, can_reopen: false, status_edit: { external: true, internal: false } });
      if (u.pathname === '/api/lookups') return j(lk);
      if (u.pathname === '/api/vacancies') return j({ rows });
      if (/\/api\/vacancies\/\d+$/.test(u.pathname) && r.request().method() === 'PATCH') { patched++; const id = +u.pathname.split('/').pop(); const body = JSON.parse(r.request().postData()); return j({ ...rows[id - 1], ...body.changes, row_version: '2' }); }
      return j({ rows: [] }); });
    await pg.addInitScript(() => localStorage.setItem('actingName:u@x.co', JSON.stringify({ name: 'Test User' })));
    await pg.goto('http://localhost:4173/'); await pg.waitForSelector('td[data-label]'); await pg.waitForTimeout(500);
    const count = await pg.locator('tbody tr.row').count();
    check(`${sz}: only visible rows rendered (${count} of ${N})`, count > 5 && count < 80);
    if (sz === 'desktop') {
      const top = await pg.locator('thead th').first().evaluate(e => e.getBoundingClientRect().top);
      await pg.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await pg.waitForTimeout(600);
      const last = await pg.locator('tbody tr.row').last().innerText();
      check('desktop: scrolling to the bottom shows the last position', last.includes(`Pos ${N}`));
      const t2 = await pg.locator('thead th').first().evaluate(e => e.getBoundingClientRect().top);
      check(`desktop: header stays pinned under the app header (${top}→${t2})`, t2 > 40 && t2 < 80);
      await pg.evaluate(() => window.scrollTo(0, 0)); await pg.waitForTimeout(400);
      const trig = pg.locator('tbody tr.row').first().locator('.qe').nth(1); await trig.click();
      await pg.getByRole('option', { name: 'Somchai' }).click(); await pg.waitForTimeout(400);
      check('desktop: inline Recruiter edit saved (PATCH sent, Saved state shown)', patched === 1 && (await pg.locator('tbody tr.row').first().innerText()).includes('บันทึกแล้ว'));
      // scroll position: Drawer close restores it; opening the list always starts at the top
      await pg.evaluate(() => window.scrollTo(0, 3000)); await pg.waitForTimeout(500);
      const y0 = await pg.evaluate(() => window.scrollY);
      await pg.mouse.click(300, 400); await pg.waitForSelector('.drawer'); await pg.waitForTimeout(300);
      await pg.keyboard.press('Escape'); await pg.waitForTimeout(700);
      const y1 = await pg.evaluate(() => window.scrollY);
      check(`desktop: closing the Drawer restores scroll (${y0}→${y1})`, Math.abs(y1 - y0) < 5 && y0 > 1000);
      await pg.evaluate(() => window.scrollTo(0, 2500)); await pg.reload(); await pg.waitForSelector('td[data-label]'); await pg.waitForTimeout(600);
      check('desktop: list opens at the top after reload', (await pg.evaluate(() => window.scrollY)) === 0);
    } else {
      await pg.evaluate(() => window.scrollTo(0, 20000)); await pg.waitForTimeout(500);
      const cnt = await pg.locator('tbody tr.row').count(); check(`mobile: cards virtualised after scroll (${cnt})`, cnt > 3 && cnt < 80);
    }
    await pg.close();
  }
  await b.close(); console.log(failed ? `${failed} FAILED` : 'all ok'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ERROR', e.message); process.exit(1); });
