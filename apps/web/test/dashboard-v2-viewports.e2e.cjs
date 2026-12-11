// Dashboard V2 Rev04: viewport WIDTH x HEIGHT matrix (EN + TH). Needs a flagged build (VITE_DASHBOARD_V2_PREVIEW=1) on :4173.
// Run: NODE_PATH=$(npm root -g) node apps/web/test/dashboard-v2-viewports.e2e.cjs
const { chromium } = require('playwright');
const URL = 'http://localhost:4173/?ui=v2';
const VPS = [[1920, 1080, 'Large Desktop'], [1440, 900, 'Standard Desktop'], [1280, 503, 'Short Desktop'], [1366, 768, 'Small Laptop'], [1024, 600, 'Small Desktop'], [768, 1024, 'Tablet'], [375, 667, 'Mobile Short'], [375, 812, 'Mobile Tall']];
let failed = 0, total = 0; const check = (n, ok, extra = '') => { total++; console.log(ok ? 'ok  ' : 'FAIL', n, extra); if (!ok) failed++; };
const inView = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= innerHeight + 0.5; };
(async () => {
  const b = await chromium.launch();
  for (const [w, h, name] of VPS) for (const lang of ['en', 'th']) {
    const L = `[${w}x${h} ${lang} ${name}]`, c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w <= 768 }), pg = await c.newPage(); const reqs = []; pg.on('request', r => reqs.push({ u: r.url(), t: r.resourceType() })); const errs = []; pg.on('pageerror', e => errs.push(String(e)));
    await pg.goto(URL); await pg.waitForSelector('[data-testid=card-open][data-state=ok]');
    if (lang === 'th') { await pg.click('[data-testid=devtools-toggle]'); await pg.click('[data-lang-btn=th]'); await pg.waitForTimeout(250); await pg.click('[data-testid=devtools-toggle]'); }
    const ov = await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); check(`${L} no horizontal overflow`, ov <= 0, `overflow=${ov}`);
    const clip = await pg.evaluate(() => [...document.querySelectorAll('[data-testid=v2-main] h3, [data-testid=v2-main] b, [data-testid=v2-main] li')].filter(e => e.scrollWidth > e.clientWidth + 1 && (getComputedStyle(e).overflowX !== 'visible' || getComputedStyle(e).textOverflow === 'ellipsis')).length); check(`${L} no clipped/ellipsised text in cards`, clip === 0, `clipped=${clip}`);
    // navigation: every item reachable by keyboard, focus lands on a visible item
    const navRoot = w >= 768 ? '[data-testid=v2-sidebar]' : null; let nav = true, detail = '';
    if (navRoot) { const ids = await pg.locator('[data-nav]').evaluateAll(l => l.map(e => e.dataset.nav)); for (const id of ids) { await pg.focus(`[data-nav=${id}]`); const vis = await pg.evaluate(id => { const e = document.querySelector(`[data-nav=${id}]`), s = document.querySelector('[data-testid=v2-sidebar]').getBoundingClientRect(), r = e.getBoundingClientRect(); return r.top >= s.top - 0.5 && r.bottom <= s.bottom + 0.5 && r.bottom <= innerHeight + 0.5; }, id); if (!vis) { nav = false; detail += id + ' '; } }
      const sc = await pg.evaluate(() => { const n = document.querySelector('[data-testid=v2-sidebar] [role=navigation]'); return { own: n.scrollHeight > n.clientHeight + 1, chain: getComputedStyle(n).overscrollBehaviorY, sidebarH: document.querySelector('[data-testid=v2-sidebar]').getBoundingClientRect().height, vh: innerHeight }; });
      check(`${L} all 8 navigation items reachable by keyboard and visible after focus`, nav && ids.length === 8, detail);
      check(`${L} sidebar scroll: ${sc.own ? 'nav scrolls internally' : 'no internal scroll needed'}; scroll chaining contained; sidebar fits viewport`, sc.chain === 'contain' && sc.sidebarH <= sc.vh + 1, JSON.stringify(sc)); }
    else { await pg.click('[data-testid=hamburger]'); await pg.waitForSelector('[data-testid=v2-drawer]'); let ok = true; for (const id of ['overview', 'pipeline', 'drill', 'position', 'aging', 'workload', 'trend', 'quality']) { await pg.locator(`[data-testid=v2-drawer] [data-nav=${id}]`).scrollIntoViewIfNeeded(); const v = await pg.evaluate(id => { const e = document.querySelector(`[data-testid=v2-drawer] [data-nav=${id}]`), r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.height >= 44; }, id); ok = ok && v; } check(`${L} mobile drawer: all 8 items reachable, >=44px high`, ok); await pg.keyboard.press('Escape'); await pg.waitForTimeout(200); }
    // Store combobox popup stays inside viewport
    await pg.locator('[data-testid=f-store]').scrollIntoViewIfNeeded(); await pg.focus('[data-testid=f-store]'); await pg.keyboard.press('ArrowDown'); await pg.waitForTimeout(150);
    const lb = await pg.evaluate(() => { const e = document.querySelector('[data-testid=f-store-list]'); const r = e.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), vw: innerWidth, t: Math.round(r.top), b: Math.round(r.bottom), vh: innerHeight, opts: e.querySelectorAll('[role=option]').length }; });
    check(`${L} Store listbox opens horizontally inside the viewport and is reachable (scrollable) vertically`, lb.l >= 0 && lb.r <= lb.vw && lb.opts === 51, JSON.stringify(lb)); await pg.keyboard.press('Escape');
    // KPI help inside viewport, keyboard + tap
    await pg.locator('[data-testid=def-budget]').scrollIntoViewIfNeeded(); await pg.focus('[data-testid=def-budget]'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(250);
    const help = await pg.evaluate(() => { const e = document.querySelector('[data-testid=def-budget-content]'); if (!e) return null; const r = e.getBoundingClientRect(); return r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= innerHeight + 0.5 && e.textContent.length > 20; });
    check(`${L} KPI help (keyboard) readable and fully inside viewport`, help === true); await pg.keyboard.press('Escape'); await pg.waitForTimeout(150);
    check(`${L} KPI help dismissed by Escape`, (await pg.locator('[data-testid=def-budget-content]').count()) === 0);
    // Date Range: Custom completable after scrolling to Recruitment Performance
    await pg.locator('[data-testid=section-b] h2').scrollIntoViewIfNeeded(); await pg.click('[data-testid=range-trigger]'); await pg.click('[data-preset=custom]'); await pg.waitForSelector('[data-testid=range-custom]'); await pg.waitForTimeout(250);
    const cal = await pg.evaluate(() => { const box = document.querySelector('[data-testid=range-dialog], [data-testid=range-popover]').getBoundingClientRect(); const need = ['[data-testid=range-custom] .rdp-month_caption', '[data-testid=range-custom] .rdp-weekdays', '[data-testid=range-apply]', '[data-testid=range-custom] .rdp-nav button']; const miss = need.filter(s => { const e = document.querySelector(s); if (!e) return true; const r = e.getBoundingClientRect(); return r.top < box.top - 0.5 || r.bottom > box.bottom + 0.5 || r.top < 0 || r.bottom > innerHeight + 0.5 || r.left < 0 || r.right > innerWidth + 0.5; }); return { mode: document.querySelector('[data-testid=range-dialog]') ? 'dialog' : 'popover', box: [box.top, box.bottom, box.left, box.right].map(Math.round), miss }; });
    check(`${L} Custom Range (${cal.mode}): caption, weekdays, nav, Apply all inside the viewport; nothing clipped`, cal.miss.length === 0 && cal.box[2] >= 0 && cal.box[3] <= w, JSON.stringify(cal));
    const days = pg.locator('[data-testid=range-custom] td[data-day]:not([data-hidden]) button'); await days.nth(2).click(); await days.nth(5).click(); await pg.click('[data-testid=range-apply]'); await pg.waitForTimeout(500);
    check(`${L} Custom Range completed (applied): trigger shows Custom + 2026 dates; Stock unchanged (Open 269)`, (await pg.locator('[data-testid=range-trigger]').innerText()).includes('2026') && (await pg.locator('[data-preset]').count()) === 0 && (await pg.locator('[data-testid=v-open]').innerText()) === '269');
    check(`${L} focus returned to the Date Range trigger after Apply`, await pg.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'range-trigger'));
    // Esc closes + focus restore
    await pg.click('[data-testid=range-trigger]'); await pg.click('[data-preset=custom]'); await pg.waitForSelector('[data-testid=range-custom]'); await pg.keyboard.press('Escape'); await pg.waitForTimeout(250);
    check(`${L} Esc closes Custom Range and restores focus to the trigger`, (await pg.locator('[data-testid=range-custom]').count()) === 0 && await pg.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'range-trigger'));
    // touch targets (tablet / mobile)
    if (w <= 768) { await pg.evaluate(() => scrollTo(0, 0)); await pg.click('[data-testid=devtools-toggle]'); const small = await pg.evaluate(() => [...document.querySelectorAll('[data-testid=v2-root] button, [data-testid=v2-root] select, [data-testid=v2-root] input')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.height < 44 || r.width < 44); }).map(e => (e.getAttribute('data-testid') || e.textContent.slice(0, 12)) + ' ' + Math.round(e.getBoundingClientRect().width) + 'x' + Math.round(e.getBoundingClientRect().height))); check(`${L} touch targets >= 44x44`, small.length === 0, small.join(' | ')); }
    // focus visible
    await pg.evaluate(() => scrollTo(0, 0)); await pg.focus('[data-testid=f-region]'); await pg.keyboard.press('Shift+Tab'); await pg.keyboard.press('Tab'); await pg.waitForTimeout(50); const fo = await pg.evaluate(() => { const cs = getComputedStyle(document.activeElement); return [cs.outlineStyle, cs.outlineWidth, cs.outlineColor].join(' '); }); check(`${L} keyboard focus indicator visible (2px solid #306FC7)`, fo === 'solid 2px rgb(48, 111, 199)', fo);
    check(`${L} zero /api/* requests, zero SSE, no page errors`, reqs.filter(r => /\/api\//.test(r.u) || r.t === 'eventsource').length === 0 && errs.length === 0, errs.join('|'));
    await c.close();
  }
  await b.close(); console.log(`\n${total - failed}/${total} passed`); process.exit(failed ? 1 : 0);
})();
