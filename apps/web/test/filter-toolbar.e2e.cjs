// Playwright mock: filter toolbar (ported arc-library filter-toolbar): keyboard flow, Escape, chip removal focus, announcements, URL/API params, role scope.
// Run (vite preview on :4173): NODE_PATH=$(npm root -g) node apps/web/test/filter-toolbar.e2e.cjs
const { chromium } = require('playwright');
const row = { vacancy_id: 1, store_code: '001', store_name: 'ลาดพร้าว', department: 'Bakery', position_title: 'Bakery Manager', level: 'Section Manager', row_version: '1', dq: [], is_open: true, row_type: 'open', has_budget: true, fulfillment_plan: 'External Recruit', recruitment_status: null, recruiter: null };
const lk = { domains: { fulfillment_plan: [{ code: 'External Recruit', label: 'External Recruit' }, { code: 'Hold', label: 'Hold' }], recruitment_status: [{ code: 'Recruiting', label: 'Recruiting' }], internal_progress: [], hold_status: [], vacancy_reason: [] }, stores: [{ code: '001', name: 'ลาดพร้าว' }, { code: '002', name: 'รังสิต' }], recruiters: ['Somchai'], facets: { levels: ['Section Manager'], regions: ['BKK and Greater'], recruiters: ['Somchai'] } };
const perms = { ADMIN: { stores: null, can_add_position: true }, TA: { stores: null, can_add_position: false }, EXEC: { stores: null, can_add_position: false }, AREA_HR: { stores: ['001', '002'], can_add_position: false }, HR_STORE: { stores: ['001'], can_add_position: false } };
let failed = 0; const check = (n, ok) => { console.log(ok ? 'ok  ' : 'FAIL', n); if (!ok) failed++; };
async function open(b, role, w = 1440) {
  const pg = await b.newPage({ viewport: { width: w, height: 900 } }); pg.urls = [];
  await pg.route('**/api/**', r => { const u = new URL(r.request().url()); const j = o => r.fulfill({ json: o });
    if (u.pathname.endsWith('/events')) return r.abort();
    if (u.pathname === '/api/me') return j({ email: 'u@x.co', name: role, role, editable: [], can_report_vacancy: false, can_comment: true, can_config_owners: false, can_reopen: false, status_edit: { external: false, internal: false }, ...perms[role] });
    if (u.pathname === '/api/lookups') return j(lk);
    if (u.pathname === '/api/vacancies') { pg.urls.push(u.search); return j({ rows: [row] }); }
    return j({ rows: [] }); });
  await pg.addInitScript(() => localStorage.setItem('actingName:u@x.co', JSON.stringify({ name: 'Test User' })));
  await pg.goto('http://localhost:4173/'); await pg.waitForSelector('td[data-label]'); return pg;
}
(async () => {
  const b = await chromium.launch();
  for (const role of ['ADMIN', 'TA', 'EXEC', 'AREA_HR', 'HR_STORE']) {
    for (const w of [1440, 820, 390]) {
      const pg = await open(b, role, w);
      const trig = pg.locator('[data-filter-trigger]'); await trig.click();
      const fields = (await pg.getByRole('menuitem').allInnerTexts()).join('|');
      if (w === 1440) {
        check(`${role}: fields = ${fields.replace(/\n/g, ' ')}`, fields.includes('แผนการเติมอัตรา') && fields.includes('Region') && fields.includes('สาขา') === (role !== 'HR_STORE'));
      }
      await pg.keyboard.press('Escape');
      if (w === 1440 && role === 'ADMIN') {
        check('Escape closes the panel and returns focus to the trigger', await pg.getByRole('dialog').count() === 0 && await trig.evaluate(e => e === document.activeElement));
        // keyboard only: ArrowDown opens on first item, Right drills, Enter picks
        await trig.press('ArrowDown'); await pg.waitForTimeout(100);
        check('ArrowDown opens the menu with focus on the first field', await pg.getByRole('menuitem').first().evaluate(e => e === document.activeElement));
        await pg.keyboard.type('Reg'); await pg.waitForTimeout(50);
        check('type-ahead jumps to "Region"', (await pg.evaluate(() => document.activeElement.dataset.text)) === 'Region'); await pg.keyboard.press('Home'); await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('ArrowDown'); check('Home + 2x ArrowDown reaches แผนการเติมอัตรา', (await pg.evaluate(() => document.activeElement.dataset.text)) === 'แผนการเติมอัตรา');
        await pg.keyboard.press('ArrowRight'); await pg.waitForTimeout(100);
        check('ArrowRight drills into values', await pg.getByRole('menuitemradio').count() === 2);
        await pg.keyboard.press('ArrowLeft'); await pg.waitForTimeout(100);
        check('ArrowLeft goes back to the field list', await pg.getByRole('menuitem').count() >= 5);
        await pg.keyboard.press('ArrowRight'); await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(500);
        const chip = pg.getByRole('listitem').filter({ hasText: 'แผนการเติมอัตรา' });
        check('value picked -> chip shown and panel closed', await chip.count() === 1 && await pg.getByRole('dialog').count() === 0);
        check('API called with plan=Hold', pg.urls.some(u => u.includes('plan=Hold')));
        check('screen-reader announcement', (await pg.getByRole('status').filter({ hasText: 'เพิ่มตัวกรอง' }).count()) === 1);
        check('URL keeps the filter', (await pg.evaluate(() => location.search)).includes('plan=Hold'));
        // remove chip with keyboard: focus goes to the Add filter trigger (list becomes empty besides open=1 default which is not a chip)
        await pg.locator('[data-chip-remove="plan"]').focus(); await pg.keyboard.press('Enter'); await pg.waitForTimeout(300);
        check('removing the last chip hands focus to the Add filter trigger', await trig.evaluate(e => e === document.activeElement));
        check('announcement of the removal', (await pg.getByRole('status').filter({ hasText: 'ลบตัวกรอง' }).count()) === 1);
      }
      if (w === 390) { const sw = await pg.evaluate(() => document.documentElement.scrollWidth); check(`${role}: no horizontal page overflow at 390 (${sw})`, sw <= 392); }
      if (role === 'TA' && w === 1440) check('TA quick chips still present', await pg.getByRole('group', { name: 'รายการที่ต้องดำเนินการ' }).count() === 1);
      await pg.close();
    }
  }
  await b.close(); console.log(failed ? `${failed} FAILED` : 'all ok'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ERROR', e.message); process.exit(1); });
