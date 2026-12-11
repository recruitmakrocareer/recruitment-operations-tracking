// Dashboard V2-P1 e2e (mock data, no API). Needs a build made with VITE_DASHBOARD_V2_PREVIEW=1 served by `vite preview` on :4173.
// Run: NODE_PATH=$(npm root -g) node apps/web/test/dashboard-v2.e2e.cjs
const { chromium } = require('playwright');
const URL = 'http://localhost:4173/?ui=v2', THAI = /[฀-๿]/;
let failed = 0, total = 0; const check = (n, ok, extra = '') => { total++; console.log(ok ? 'ok  ' : 'FAIL', n, extra); if (!ok) failed++; };
const txt = (pg, id) => pg.locator(`[data-testid=${id}]`).first().innerText();
(async () => {
  const b = await chromium.launch();
  const open = async (w, h, url = URL) => { const c = await b.newContext({ viewport: { width: w, height: h } }); const pg = await c.newPage(); pg.reqs = []; pg.errs = []; pg.on('request', r => pg.reqs.push({ u: r.url(), t: r.resourceType() })); pg.on('pageerror', e => pg.errs.push(String(e))); await pg.goto(url); await pg.waitForSelector('[data-testid=v-open]'); return pg; };
  // isolation
  for (const w of [375, 768, 1024, 1440, 1920]) {
    const pg = await open(w, 900); await pg.waitForTimeout(500);
    const api = pg.reqs.filter(r => /\/api\//.test(r.u)), sse = pg.reqs.filter(r => r.t === 'eventsource' || /events/.test(r.u));
    check(`[${w}] first page load: zero /api/* requests and no SSE`, api.length === 0 && sse.length === 0, `api=${api.length} sse=${sse.length}`);
    check(`[${w}] no page errors`, pg.errs.length === 0, pg.errs.join('|'));
    const ov = await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`[${w}] no horizontal overflow`, ov <= 0, `overflow=${ov}`);
    await pg.context().close();
  }
  // V1 default unchanged: no flag -> V1 App boots and asks /api/me; V2 absent
  { const c = await b.newContext(); const pg = await c.newPage(); const reqs = []; await pg.route('**/api/**', r => { reqs.push(new globalThis.URL(r.request().url()).pathname); return r.abort(); }); await pg.goto('http://localhost:4173/'); await pg.waitForTimeout(1200);
    check('V1 default entry (no ?ui=v2): V1 App runs (/api/me requested) and V2 is not mounted', reqs.includes('/api/me') && (await pg.locator('[data-testid=v2-root]').count()) === 0, reqs.join(',')); await c.close(); }
  // shell
  let pg = await open(1440, 900);
  check('badge + persistent Mock Data indicator (single header indicator, collapsed)', (await txt(pg, 'mock-badge')).includes('Prototype / Mock Data') && (await pg.locator('[data-testid=mock-badge]').isVisible()) && (await pg.locator('[data-testid=mock-badge]').count()) === 1 && (await pg.locator('[data-testid=v2-banner]').count()) === 0);
  check('Developer Tools collapsed by default (panel not rendered, aria-expanded=false)', (await pg.locator('[data-testid=proto-controls]').count()) === 0 && (await pg.getAttribute('[data-testid=devtools-toggle]', 'aria-expanded')) === 'false' && (await pg.locator('[data-role-btn]').count()) === 0);
  check('Developer Tools toggle is labelled and controls the panel', (await txt(pg, 'devtools-toggle')).includes('Developer Tools') && (await pg.getAttribute('[data-testid=devtools-toggle]', 'aria-controls')) === 'v2-devtools');
  await pg.focus('[data-testid=devtools-toggle]'); await pg.keyboard.press('Enter');
  check('Developer Tools opens from keyboard (Enter) and exposes the controls', (await pg.getAttribute('[data-testid=devtools-toggle]', 'aria-expanded')) === 'true' && (await pg.locator('[data-testid=proto-controls]').isVisible()) && (await pg.locator('[data-role-btn]').count()) === 2);
  check('Mock Data indicator still visible and single when Developer Tools expanded', (await pg.locator('[data-testid=mock-badge]').isVisible()) && (await pg.locator('[data-testid=mock-badge]').count()) === 1 && (await txt(pg, 'mock-badge')).includes('Prototype / Mock Data'));
  await pg.focus('[data-role-btn=ADMIN]'); await pg.keyboard.press('Space'); check('Developer Tools controls operate from keyboard (role button Space keeps ADMIN pressed)', (await pg.getAttribute('[data-role-btn=ADMIN]', 'aria-pressed')) === 'true');
  await pg.focus('[data-testid=devtools-toggle]'); await pg.keyboard.press('Space'); check('Developer Tools collapses from keyboard (Space)', (await pg.locator('[data-testid=proto-controls]').count()) === 0 && (await pg.locator('[data-testid=mock-badge]').isVisible())); await pg.keyboard.press('Space');
  check('role prototype note', (await txt(pg, 'role-note')).includes('Prototype control — not authorization'));
  check('nav has 8 pages; Overview aria-current=page', (await pg.locator('[data-nav]').count()) === 8 && (await pg.getAttribute('[data-nav=overview]', 'aria-current')) === 'page');
  const w0 = (await pg.locator('[data-testid=v2-sidebar]').boundingBox()).width;
  await pg.click('[data-testid=sidebar-toggle]'); const w1 = (await pg.locator('[data-testid=v2-sidebar]').boundingBox()).width;
  check('sidebar collapses (desktop)', w1 < w0 && (await pg.getAttribute('[data-testid=sidebar-toggle]', 'aria-expanded')) === 'false', `${w0}->${w1}`);
  await pg.focus('[data-testid=sidebar-toggle]'); await pg.keyboard.press('Enter'); check('collapse toggle works from keyboard (expand again)', (await pg.locator('[data-testid=v2-sidebar]').boundingBox()).width === w0);
  await pg.click('[data-nav=pipeline]'); check('placeholder page labelled Not implemented', (await txt(pg, 'placeholder')).includes('Not implemented in this milestone') && (await pg.getAttribute('[data-nav=pipeline]', 'aria-current')) === 'page'); await pg.click('[data-nav=overview]');
  await pg.focus('[data-nav=pipeline]'); await pg.keyboard.press('Shift+Tab'); await pg.keyboard.press('Tab');
  { const fo = await pg.evaluate(() => { const e = document.activeElement, cs = getComputedStyle(e); return [cs.outlineStyle, cs.outlineWidth, cs.outlineColor]; }); check('keyboard focus: 2px solid brand-blue outline', fo[0] === 'solid' && fo[1] === '2px' && fo[2] === 'rgb(48, 111, 199)', fo.join(' ')); }
  // role / language direction
  const mainTxt = () => txt(pg, 'v2-main');
  check('ADMIN: English UI, no Thai characters in the page', !THAI.test(await pg.locator('[data-testid=v2-root]').innerText()));
  await pg.click('[data-role-btn=AREA_HR]'); await pg.waitForSelector('[data-testid=v-open]'); await pg.waitForFunction(() => document.querySelector('[data-testid=v-open]')?.textContent === '7');
  check('AREA_HR: Thai first (own numbers: Open 7, Budget 212)', THAI.test(await mainTxt()) && (await txt(pg, 'v-open')) === '7' && (await txt(pg, 'v-budget')) === '212');
  { const navTh = await pg.locator('[data-nav]').allInnerTexts(); check('Thai nav = Bank-approved page labels', JSON.stringify(navTh.map(x => x.trim())) === JSON.stringify(['ภาพรวม', 'ความคืบหน้าการสรรหา', 'รายละเอียดตำแหน่งงาน', 'วิเคราะห์รายตำแหน่ง', 'ระยะเวลาตำแหน่งว่าง', 'ภาระงานสรรหา', 'แนวโน้มการสรรหา', 'คุณภาพข้อมูล']), navTh.join('|'));
    const mt = await mainTxt(); check('Thai KPI labels approved', ['สถานะตำแหน่งว่างปัจจุบัน', 'ผลการสรรหา', 'กรอบอัตรากำลัง', 'ตำแหน่งว่าง', 'อัตราตำแหน่งว่าง', 'ตำแหน่งเปิดใหม่', 'ตำแหน่งที่ปิดแล้ว', 'การเปลี่ยนแปลงสุทธิ', 'การเติมตำแหน่งสำเร็จ', 'ระยะเวลาสรรหา'].every(x => mt.includes(x))); }
  await pg.click('[data-lang-btn=en]'); check('EN/TH review toggle flips AREA_HR to English', /Open Vacancies/.test(await mainTxt()));
  await pg.click('[data-role-btn=ADMIN]'); await pg.waitForFunction(() => document.querySelector('[data-testid=v-open]')?.textContent === '269');
  // Stock vs Flow
  const stock = async () => [await txt(pg, 'v-budget'), await txt(pg, 'v-open'), await pg.locator('[data-testid=plan-bar] li').allInnerTexts().then(a => a.join()), await pg.locator('[data-testid=region-list] li').allInnerTexts().then(a => a.join())].join('|');
  const base = await stock(); const seen = new Set(); let stockSame = true;
  for (const p of ['today', 'thisWeek', 'lastWeek', 'thisMonth', 'lastMonth', 'thisQuarter', 'ytd']) {
    await pg.click('[data-testid=range-trigger]'); await pg.click(`[data-preset=${p}]`); await pg.waitForTimeout(450);
    seen.add(await txt(pg, 'v-opened') + '/' + await txt(pg, 'v-closed')); if ((await stock()) !== base) stockSame = false;
    const [o, c, n] = [await txt(pg, 'v-opened'), await txt(pg, 'v-closed'), await txt(pg, 'v-net')];
    check(`preset ${p}: Net = Opened - Closed`, Number(n.replace('+', '').replace('−', '-').replace(/,/g, '')) === Number(o.replace(/,/g, '')) - Number(c.replace(/,/g, '')), `${o}-${c}=${n}`);
    check(`preset ${p}: every Flow card carries the Date Range badge`, (await pg.locator('[data-testid^=card-][data-state=ok] [data-badge=range]').count()) === 5);
    { const k = await pg.getAttribute('[data-testid=net-body]', 'data-kind'), nt = await txt(pg, 'net-text'), nv = Number(n.replace('+', '').replace('−', '-').replace(/,/g, '')); check(`preset ${p}: Net movement shows icon-text + sign, not colour alone (${k})`, k === (nv > 0 ? 'up' : nv < 0 ? 'down' : 'zero') && nt === (nv > 0 ? 'Backlog increasing' : nv < 0 ? 'Backlog decreasing' : 'No net change') && (await pg.locator('[data-testid=net-body] svg').count()) === 1 && /^[+−]|^0/.test(n.trim())); }
    const pl = (k) => txt(pg, k); check(`preset ${p}: Internal = Promote + Transfer`, Number(await pl('v-pl-internal')) === Number(await pl('v-pl-promote')) + Number(await pl('v-pl-transfer')));
    if (p === 'thisWeek') { const ex = Number(await pl('v-pl-external')), inn = Number(await pl('v-pl-internal')); check('this week: Placement > Closed (allowed, fixture)', ex + inn > Number(c), `${ex + inn} > ${c}`); check('Week to Date label', /Week to Date/.test(await txt(pg, 'range-partial'))); }
    if (p === 'today') check('today: zero eligible TTF cycles -> "Not enough data", never 0 days', (await txt(pg, 'ttf-external-value')) === 'Not enough data' && (await txt(pg, 'ttf-internal-value')) === 'Not enough data' && (await pg.getAttribute('[data-testid=ttf-external]', 'data-kind')) === 'none');
    if (p === 'thisWeek') check('this week: External small sample -> value + warning; Internal none', (await pg.getAttribute('[data-testid=ttf-external]', 'data-kind')) === 'small' && (await pg.locator('[data-testid=ttf-external-warn]').count()) === 1 && /^\d/.test(await txt(pg, 'ttf-external-value')) && (await pg.getAttribute('[data-testid=ttf-internal]', 'data-kind')) === 'none');
    if (p === 'ytd') check('YTD: both groups >= 10 -> plain average, no warning', (await pg.getAttribute('[data-testid=ttf-external]', 'data-kind')) === 'ok' && (await pg.getAttribute('[data-testid=ttf-internal]', 'data-kind')) === 'ok' && (await pg.locator('[data-testid=ttf-external-warn]').count()) === 0);
  }
  check('Stock cards identical across all presets', stockSame); check('Flow cards DO change with the range', seen.size > 3, `${seen.size} distinct`);
  // custom range via calendar
  await pg.click('[data-testid=range-trigger]'); await pg.click('[data-preset=custom]'); await pg.waitForSelector('[data-testid=range-custom]');
  const days = pg.locator('[data-testid=range-custom] td[data-day]:not([data-hidden]) button'); const nd = await days.count();
  if (nd > 3) { await days.nth(2).click(); await days.nth(8).click(); await pg.click('[data-testid=range-apply]'); await pg.waitForTimeout(400); check('Custom range applies (label shows Custom)', /Custom/.test(await txt(pg, 'range-trigger'))); } else check('Custom range calendar renders day buttons', false, `days=${nd}`);
  // region
  await pg.click('[data-testid=range-trigger]').catch(() => {}); await pg.keyboard.press('Escape');
  const rows = await pg.locator('[data-testid=region-list] li').evaluateAll(l => l.map(e => [e.dataset.region, +e.dataset.count]));
  check('region: subregion default; 16 composite rows; sums to Open', rows.length === 16 && rows.reduce((a, r) => a + r[1], 0) === 269, `rows=${rows.length}`);
  check('region: Happitat present; North Central / West Central show their group', rows.some(r => r[0].includes('Happitat')) && (await pg.locator('[data-testid=region-list] li', { hasText: 'North Central' }).allInnerTexts()).every(t => /Group:/.test(t)));
  await pg.click('[data-view-btn=group]'); const g = await pg.locator('[data-testid=region-list] li').evaluateAll(l => l.map(e => +e.dataset.count)); check('region: Regional Group toggle = 6 groups, sums to Open', g.length === 6 && g.reduce((a, b) => a + b, 0) === 269);
  // filters
  await pg.selectOption('[data-testid=f-region]', 'North'); await pg.waitForTimeout(450); const openN = Number(await txt(pg, 'v-open'));
  check('Region filter changes Stock and still reconciles', openN > 0 && openN < 269 && (await txt(pg, 'region-total')).includes(`${openN} / ${openN}`), `open=${openN}`);
  await pg.click('[data-testid=f-clear]');
  // Rev03: Overview IA / filter toolbar / region / plan / date range
  for (const [w, h] of [[1440, 900], [1920, 1080]]) { const q = await open(w, h); const top = await q.evaluate(() => { const r = document.querySelector('[data-testid=section-b] h2').getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; });
    check(`[${w}x${h}] Developer Tools collapsed + default filters: "Recruitment Performance" heading visible without scrolling`, (await q.locator('[data-testid=section-b] h2').innerText()) === 'Recruitment Performance' && top[1] <= h, `top=${top[0]} bottom=${top[1]} viewport=${h}`); await q.context().close(); }
  { const sbox = pg.locator('[data-testid=f-store]');
    check('Store is a combobox with listbox popup (ARIA)', (await sbox.getAttribute('role')) === 'combobox' && (await sbox.getAttribute('aria-expanded')) === 'false' && (await sbox.getAttribute('aria-autocomplete')) === 'list');
    { const byRole = pg.getByRole('combobox', { name: 'Store' }); check('combobox is found by role + accessible name "Store" (label[for] association)', (await byRole.count()) === 1 && (await pg.locator('label[for=v2-f-store]').innerText()) === 'Store');
      check('collapsed: aria-controls and aria-activedescendant are absent (no dangling references), aria-expanded=false', (await sbox.getAttribute('aria-controls')) === null && (await sbox.getAttribute('aria-activedescendant')) === null && (await sbox.getAttribute('aria-expanded')) === 'false' && (await pg.locator('[role=listbox]').count()) === 0); }
    await sbox.focus(); await pg.keyboard.press('ArrowDown'); check('combobox opens with options (All stores + first 50 of 171)', (await sbox.getAttribute('aria-expanded')) === 'true' && (await pg.locator('[role=option]').count()) === 51, String(await pg.locator('[role=option]').count()));
    await pg.keyboard.type('Store 07'); const nOpt = await pg.locator('[role=option]').count(); check('type-to-filter narrows the 171 stores', nOpt > 1 && nOpt < 51, `options=${nOpt}`);
    const first = await pg.locator('[role=option]').nth(1).innerText(); await pg.keyboard.press('ArrowDown'); check('aria-activedescendant follows ArrowDown', (await sbox.getAttribute('aria-activedescendant')) === (await pg.locator('[role=option]').nth(1).getAttribute('id')));
    { const lb = await sbox.getAttribute('aria-controls'); check('expanded: aria-controls points to an existing role=listbox; options are role=option with unique ids; listbox children are options only', !!lb && (await pg.locator(`[id="${lb}"][role=listbox]`).count()) === 1 && (await pg.locator(`[id="${lb}"] > *`).evaluateAll(l => l.every(e => e.getAttribute('role') === 'option'))) && (await pg.locator('[role=option]').evaluateAll(l => new Set(l.map(e => e.id)).size === l.length && l.every(e => e.id))), String(lb));
      const ad = await sbox.getAttribute('aria-activedescendant'); check('aria-activedescendant references an existing option and exactly one option is highlighted', !!ad && (await pg.locator(`[id="${ad}"][role=option]`).count()) === 1);
      check('real keyboard: focus stays on the input while options are navigated (DOM focus never moves into the listbox)', await pg.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'f-store')); }
    await pg.keyboard.press('Enter'); const code = await sbox.getAttribute('data-value'); await pg.waitForTimeout(450); check('Enter selects the store; chip shows; page scope = 1 store', !!code && (await pg.locator('[data-chip=store]').count()) === 1 && (await sbox.inputValue()).includes(first.split(' · ')[0]), `code=${code}`);
    check('Store selection changes Stock and region total still reconciles', (await txt(pg, 'region-total')).split('/').map(x => x.replace(/[^0-9]/g, '')).reduce((a, b) => (a === b ? a : null)) !== null);
    await pg.click('[data-testid=f-store-clear]'); await pg.waitForTimeout(450); check('clear button resets the Store filter', !(await sbox.getAttribute('data-value')) && (await pg.locator('[data-chip=store]').count()) === 0);
    await sbox.focus(); await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('Escape'); check('Esc closes the listbox', (await sbox.getAttribute('aria-expanded')) === 'false');
    await sbox.fill('zzzz-none'); check('no match message', (await pg.locator('[data-testid=f-store-empty]').count()) === 1); await pg.keyboard.press('Escape'); await sbox.fill(''); await pg.keyboard.press('Escape');
    await pg.selectOption('[data-testid=f-region]', 'North'); await pg.waitForTimeout(400); await sbox.focus(); await pg.keyboard.press('ArrowDown'); const nN = await pg.locator('[role=option]').count();
    await pg.keyboard.press('Escape'); check('Store list depends on Region (dependent filters)', nN > 1 && nN <= 51);
    check('active-filter chip for Region + Clear filters button', (await pg.locator('[data-chip=region]').count()) === 1 && (await pg.locator('[data-testid=f-clear]').count()) === 1);
    await pg.click('[data-chip-remove=region]'); await pg.waitForTimeout(400); check('removing the chip clears that filter only', (await pg.inputValue('[data-testid=f-region]')) === '' && (await pg.locator('[data-chip]').count()) === 0); }
  { const ids = await pg.locator('[data-testid^=card-]').evaluateAll(l => l.map(e => e.getBoundingClientRect().height));
    check('KPI cards: every card has the same header (title + definition tooltip + unit chip)', (await pg.locator('[data-testid^=def-]').count()) === 9 && (await pg.locator('[data-badge=unit]').count()) === 9, `defs=${await pg.locator('[data-testid^=def-]').count()}`);
    await pg.focus('[data-testid=def-open]'); await pg.keyboard.press('Tab'); await pg.keyboard.press('Shift+Tab'); await pg.waitForTimeout(250);
    { const c = pg.locator('[data-testid=def-open-content]'); check('KPI help opens on keyboard focus: visible, readable definition text, inside viewport', (await c.count()) === 1 && (await c.isVisible()) && (await c.innerText()).includes('Vacancy records open right now') && (await c.evaluate(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; })));
      check('help trigger has an accessible name and aria-expanded/aria-controls match the content id', (await pg.getAttribute('[data-testid=def-open]', 'aria-label')) === 'About: Open Vacancies' && (await pg.getAttribute('[data-testid=def-open]', 'aria-expanded')) === 'true' && (await pg.getAttribute('[data-testid=def-open]', 'aria-controls')) === (await c.getAttribute('id')));
      await pg.keyboard.press('Escape'); await pg.waitForTimeout(200); check('Escape dismisses KPI help and focus stays on the trigger', (await c.count()) === 0 && (await pg.evaluate(() => document.activeElement?.getAttribute('data-testid'))) === 'def-open');
      await pg.keyboard.press('Enter'); await pg.waitForTimeout(200); check('Enter on the trigger opens KPI help (keyboard, no hover)', (await c.count()) === 1); await pg.keyboard.press('Enter'); await pg.waitForTimeout(150); check('Enter again closes it', (await c.count()) === 0);
      await pg.click('[data-testid=def-budget]'); await pg.waitForTimeout(200); check('click pins KPI help open (works without hover)', (await pg.locator('[data-testid=def-budget-content]').isVisible())); await pg.mouse.click(700, 20); await pg.waitForTimeout(200); check('outside click dismisses KPI help', (await pg.locator('[data-testid=def-budget-content]').count()) === 0); }
    check('flow cards keep the Date Range badge; stock cards keep the As-of badge', (await pg.locator('[data-testid=card-opened] [data-badge=range]').count()) === 1 && (await pg.locator('[data-testid=card-budget] [data-badge=stock]').count()) === 1 && (await pg.locator('[data-testid=card-opened] [data-badge=stock]').count()) === 0);
    const rows = await pg.locator('[data-testid^=card-]').evaluateAll(l => { const m = {}; l.forEach(e => { const r = e.getBoundingClientRect(); (m[Math.round(r.top)] ||= []).push(Math.round(r.height)); }); return Object.values(m); });
    check('KPI cards: cards in the same row render with identical height (measured geometry)', rows.length >= 3 && rows.every(r => new Set(r).size === 1) && ids.every(x => x >= 148), JSON.stringify(rows));
    const hdr = await pg.locator('[data-testid=card-budget] h3, [data-testid=card-open] h3').evaluateAll(l => l.map(e => Math.round(e.getBoundingClientRect().top))); check('stock row: Budget and Open titles share the same top (header alignment)', new Set(hdr).size === 1, hdr.join());
    const vt = await pg.locator('[data-testid=v-budget], [data-testid=v-open]').evaluateAll(l => l.map(e => Math.round(e.getBoundingClientRect().top))); check('stock row: primary values (3,008 / 269) are top-aligned', new Set(vt).size === 1, vt.join()); }
  { const items = await pg.locator('[data-testid=plan-bar] li[data-plan]').evaluateAll(l => l.map(e => +e.dataset.count)); const tot = Number(await pg.getAttribute('[data-testid=plan-total]', 'data-total'));
    check('Open by Fulfillment Plan: legend counts sum to Open (269) and the total line reconciles', items.reduce((a, b) => a + b, 0) === 269 && tot === 269 && (await txt(pg, 'plan-total')).includes('269') && (await txt(pg, 'plan-total')).includes('reconciled'));
    check('plan legend prints name + count + share (not colour-only)', (await pg.locator('[data-testid=plan-bar] li[data-plan=External\\ Recruit]').innerText()).replace(/\s+/g, ' ').includes('169') && (await pg.locator('[data-testid=plan-bar] li[data-plan=External\\ Recruit]').innerText()).includes('%'));
    await pg.locator('[data-testid=plan-bar] .recharts-wrapper').hover({ position: { x: 60, y: 18 } }); await pg.waitForTimeout(300); check('plan bar tooltip shows plan, count and share on hover', (await pg.locator('[data-testid=plan-tip]').count()) === 1 && (await txt(pg, 'plan-tip')).includes('169'));
    check('plan bar exposes a text alternative (role=img aria-label with counts)', ((await pg.locator('[data-testid=plan-bar] [role=img]').getAttribute('aria-label')) || '').includes('169')); }
  { const names = async () => pg.locator('[data-testid=region-list] li').evaluateAll(l => l.map(e => e.dataset.region));
    const c0 = await pg.locator('[data-testid=region-list] li').evaluateAll(l => l.map(e => +e.dataset.count)); check('region default view = Subregion, 16 composite rows sorted by Count desc', (await pg.getAttribute('[data-testid=region-list]', 'data-view')) === 'subregion' && c0.length === 16 && c0.every((x, i) => i === 0 || c0[i - 1] >= x) && new Set(await names()).size === 16);
    const dup = await pg.locator('[data-testid=region-list] li').evaluateAll(l => l.filter(e => /Group: /.test(e.innerText)).map(e => e.innerText.replace(/\s+/g, ' '))); check('colliding Subregion names show their Regional Group', dup.length >= 2 && dup.some(x => x.includes('West Central')) , dup.join(' / '));
    await pg.click('[data-sort-btn=name]'); const n1 = await pg.locator('[data-testid=region-list] li').evaluateAll(l => l.map(e => e.dataset.region.split('|')[1])); check('Sort by Name orders alphabetically', n1.every((x, i) => i === 0 || n1[i - 1].localeCompare(x) <= 0)); await pg.click('[data-sort-btn=count]');
    const cols = await pg.evaluate(() => getComputedStyle(document.querySelector('[data-testid=region-list] ul')).gridTemplateColumns.split(' ').length); check('region list uses 3 columns at 1440 wide', cols === 3, `cols=${cols}`);
    check('every region row exposes its full name, group and share as an accessible label', (await pg.locator('[data-testid=region-list] li[aria-label*=\"%\"]').count()) === 16); }
  { await pg.click('[data-testid=range-trigger]'); await pg.click('[data-preset=thisMonth]'); await pg.waitForTimeout(400); await pg.click('[data-testid=range-trigger]'); await pg.waitForSelector('[data-testid=range-popover]');
    check('Date Range trigger names the period, dates and shows an incomplete-period indicator (Month to Date)', (await txt(pg, 'range-trigger')).includes('Month to Date') && (await txt(pg, 'range-trigger')).includes('1 Dec 2026 – 11 Dec 2026') && (await pg.locator('[data-testid=range-partial]').count()) === 1);
    check('preset list marks the selected preset', (await pg.locator('[data-preset=thisMonth][aria-pressed=true]').count()) === 1);
    await pg.click('[data-preset=lastMonth]'); await pg.waitForTimeout(400); check('complete period: no incomplete indicator', (await pg.locator('[data-testid=range-partial]').count()) === 0 && (await txt(pg, 'range-trigger')).includes('Last Month'));
    await pg.click('[data-testid=range-trigger]'); await pg.click('[data-preset=thisQuarter]'); await pg.waitForTimeout(400); check('Quarter to Date: preset 1 Oct 2026 – 11 Dec 2026, chip "Quarter to Date", incomplete indicator present', (await txt(pg, 'range-trigger')).includes('This Quarter') && (await txt(pg, 'range-trigger')).includes('1 Oct 2026 – 11 Dec 2026') && (await txt(pg, 'range-partial')) === 'Quarter to Date');
    await pg.click('[data-testid=range-trigger]'); await pg.click('[data-preset=thisMonth]'); await pg.waitForTimeout(400); }
  { const w = pg.locator('[data-testid=ttf-internal-warn]'); check('Small Sample (n=4): visible label is concise; help trigger present and keyboard-focusable', (await w.count()) === 1 && (await w.innerText()).trim() === 'Small Sample');
    await w.focus(); await pg.keyboard.press('Enter'); await pg.waitForTimeout(250); const c = pg.locator('[data-testid=ttf-internal-warn-content]');
    check('Small Sample help (keyboard): states the limited-cycles caution in full', (await c.isVisible()) && (await c.innerText()).trim() === 'Small Sample — Interpret with caution due to limited completed recruitment cycles.');
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(200); check('Small Sample help: Esc closes, focus stays on trigger', (await c.count()) === 0 && (await pg.evaluate(() => document.activeElement?.getAttribute('data-testid'))) === 'ttf-internal-warn');
    await w.click(); await pg.waitForTimeout(200); check('Small Sample help (click/tap) opens', await c.isVisible()); await pg.keyboard.press('Escape');
    check('TTF behaviour unchanged: external n=12 shows a value and no warning; internal n=4 average + warning; TTF_MIN_SAMPLE=10', (await pg.locator('[data-testid=ttf-external][data-kind=ok]').count()) === 1 && (await pg.locator('[data-testid=ttf-external-warn]').count()) === 0 && (await pg.locator('[data-testid=ttf-internal][data-kind=small]').count()) === 1); }
  { const rows = await pg.locator('[data-testid=region-list] li').evaluateAll(l => l.map(e => { const r = e.getBoundingClientRect(); const bar = e.children[1].getBoundingClientRect(), val = e.children[2].getBoundingClientRect(); return { top: Math.round(r.top), h: Math.round(r.height), barMid: Math.round(bar.top + bar.height / 2 - r.top), valMid: Math.round(val.top + val.height / 2 - r.top), mid: Math.round(r.height / 2) }; }));
    check('Region rows: bar and value are vertically centred in every row, including rows with a Regional Group label', rows.every(r => Math.abs(r.barMid - r.mid) <= 2 && Math.abs(r.valMid - r.mid) <= 2), JSON.stringify(rows.filter(r => Math.abs(r.barMid - r.mid) > 2)));
    const byTop = {}; rows.forEach(r => (byTop[r.top] ||= []).push(r.h)); check('Region rows: all rows in one visual line have the same height', Object.values(byTop).every(a => Math.max(...a) - Math.min(...a) <= 1), JSON.stringify(Object.values(byTop).filter(a => Math.max(...a) - Math.min(...a) > 1)));
    check('Region rows: two same-named subregions stay separate rows (West Central x2, North Central x2)', (await pg.locator('[data-region$="|West Central"]').count()) === 2 && (await pg.locator('[data-region$="|North Central"]').count()) === 2); }
  { const th = await pg.locator('[data-testid=v2-root]').innerText(); check('EN: Gregorian year in dates (2026)', /2026/.test(th));
    await pg.click('[data-lang-btn=th]'); await pg.waitForTimeout(300); const t2 = await txt(pg, 'range-trigger'); check('TH: dates remain Gregorian (2026, not 2569)', /2026/.test(t2) && !/2569/.test(await pg.locator('[data-testid=v2-root]').innerText()), t2.replace(/\s+/g, ' '));
    check('TH: approved plan names (Gate 1)', (await pg.locator('[data-testid=plan-bar] li[data-plan]').allInnerTexts()).join('').includes('ยังไม่ระบุแผนการเติมอัตรา')); await pg.click('[data-lang-btn=en]'); }
  // card states
  for (const s of ['loading', 'empty', 'insufficient']) { await pg.selectOption('[data-testid=state-preview]', s); await pg.waitForTimeout(500); const cards = await pg.locator('[data-testid^=card-]').evaluateAll(l => l.map(e => e.dataset.state)); check(`state ${s}: all ${cards.length} data cards in that state`, cards.length === 9 && cards.every(x => x === s), cards.join(',')); if (s === 'loading') check('loading never shows 0 values', (await pg.locator('[data-testid=v-open]').count()) === 0); }
  await pg.selectOption('[data-testid=state-preview]', 'error'); await pg.waitForTimeout(500);
  check('state error: Retry visible on every card', (await pg.locator('[data-testid=retry]').count()) === 9);
  await pg.locator('[data-testid=retry]').first().click(); await pg.waitForSelector('[data-testid=v-open]'); check('Retry re-runs the adapter and recovers', (await txt(pg, 'v-open')) === '269' && (await pg.inputValue('[data-testid=state-preview]')) === 'live');
  await pg.context().close();
  // tablet + mobile
  pg = await open(768, 900); const tb = await pg.locator('[data-testid=v2-sidebar]').boundingBox(); check('tablet 768: sidebar auto-collapsed rail, no toggle', tb.width <= 72 && (await pg.locator('[data-testid=sidebar-toggle]').count()) === 0, `w=${tb.width}`); await pg.context().close();
  pg = await open(375, 800); check('mobile: no sidebar, hamburger visible (>=44px)', (await pg.locator('[data-testid=v2-sidebar]').count()) === 0 && (await pg.locator('[data-testid=hamburger]').boundingBox()).width >= 44);
  await pg.focus('[data-testid=hamburger]'); await pg.keyboard.press('Enter'); await pg.waitForSelector('[data-testid=v2-drawer]');
  check('drawer opens; focus moves inside', await pg.evaluate(() => !!document.activeElement?.closest('[data-testid=v2-drawer]')));
  for (let i = 0; i < 12; i++) await pg.keyboard.press('Tab'); check('focus trapped inside drawer', await pg.evaluate(() => !!document.activeElement?.closest('[data-testid=v2-drawer]')));
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(200); check('Esc closes drawer and restores focus to the hamburger', (await pg.locator('[data-testid=v2-drawer]').count()) === 0 && await pg.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'hamburger'));
  await pg.click('[data-testid=hamburger]'); await pg.click('[data-nav=trend]'); check('choosing a page closes the drawer and navigates', (await pg.locator('[data-testid=v2-drawer]').count()) === 0 && (await txt(pg, 'page-title')) === 'Trend');
  const small = await pg.evaluate(() => [...document.querySelectorAll('[data-testid=v2-root] button, [data-testid=v2-root] select, [data-testid=v2-root] input')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.height < 44) && !e.closest('[data-testid=proto-controls]'); }).map(e => e.getAttribute('data-nav') || e.getAttribute('data-testid') || e.textContent.slice(0, 20)));
  check('mobile touch targets >= 44px (outside prototype controls)', small.length === 0, small.join(','));
  // Rev03: touch targets >= 44x44 on tablet (768) and mobile (375) with Developer Tools open, combobox open, a filter chip and the Date Range popover; EN and TH
  for (const w of [768, 375]) for (const lang of ['en', 'th']) { const q = await open(w, 900); await q.click('[data-testid=devtools-toggle]'); if (lang === 'th') await q.click('[data-lang-btn=th]');
    await q.selectOption('[data-testid=f-region]', 'North'); await q.waitForTimeout(300); await q.focus('[data-testid=f-store]'); await q.keyboard.press('ArrowDown');
    const small = await q.evaluate(() => [...document.querySelectorAll('[data-testid=v2-root] button, [data-testid=v2-root] select, [data-testid=v2-root] input, [data-testid=v2-root] [role=option]')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.height < 44 || r.width < 44); }).map(e => (e.getAttribute('data-testid') || e.getAttribute('data-nav') || e.textContent.slice(0, 15)) + ' ' + Math.round(e.getBoundingClientRect().width) + 'x' + Math.round(e.getBoundingClientRect().height)));
    check(`[${w} ${lang}] all interactive targets >= 44x44 (Developer Tools open, combobox open, chip shown)`, small.length === 0, small.join(' | '));
    const ov = await q.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); check(`[${w} ${lang}] no horizontal overflow`, ov <= 0, `overflow=${ov}`);
    const api = q.reqs.filter(r => /\/api\//.test(r.u) || r.t === 'eventsource'); check(`[${w} ${lang}] zero /api/* and SSE after interaction`, api.length === 0); await q.context().close(); }
  for (const [w, lang] of [[1024, 'en'], [1440, 'th'], [1920, 'en'], [1920, 'th']]) { const q = await open(w, 900); if (lang === 'th') { await q.click('[data-testid=devtools-toggle]'); await q.click('[data-lang-btn=th]'); await q.waitForTimeout(300); }
    const ov = await q.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); check(`[${w} ${lang}] no horizontal overflow`, ov <= 0, `overflow=${ov}`);
    const r = await q.evaluate(() => [...document.querySelectorAll('[data-testid=v2-main] h3, [data-testid=v2-main] b')].filter(e => e.scrollWidth > e.clientWidth + 1 && (getComputedStyle(e).overflowX !== 'visible' || getComputedStyle(e).textOverflow === 'ellipsis')).length); check(`[${w} ${lang}] no clipped card titles / values`, r === 0, `clipped=${r}`); await q.context().close(); }
  await b.close(); console.log(`\n${total - failed}/${total} passed`); process.exit(failed ? 1 : 0);
})();
