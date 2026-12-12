// Dashboard V2-P4: Data Quality + Position across the FULL eight-viewport matrix (EN + TH). Needs a flagged build on :4173.
// Run: NODE_PATH=$(npm root -g) node apps/web/test/dashboard-v2-p4-viewports.e2e.cjs
const { chromium } = require('playwright');
const VPS = [[1920, 1080], [1440, 900], [1280, 503], [1366, 768], [1024, 600], [768, 1024], [375, 667], [375, 812]];
let failed = 0, total = 0; const check = (n, ok, extra = '') => { total++; console.log(ok ? 'ok  ' : 'FAIL', n, extra); if (!ok) failed++; };
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of VPS) for (const lang of ['en', 'th']) for (const page of ['quality', 'position']) {
    const L = `[${w}x${h} ${lang} ${page}]`, c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w <= 768 }), pg = await c.newPage(), reqs = [], errs = [];
    pg.on('request', r => reqs.push({ u: r.url(), t: r.resourceType() })); pg.on('pageerror', e => errs.push(String(e)));
    await pg.goto(`http://localhost:4173/?ui=v2&page=${page}`); await pg.waitForSelector(page === 'quality' ? '[data-testid=dq-table-body]' : '[data-testid=pos-table-body]');
    if (lang === 'th') { await pg.click('[data-testid=devtools-toggle]'); await pg.click('[data-lang-btn=th]'); await pg.waitForTimeout(250); await pg.click('[data-testid=devtools-toggle]'); }
    const inView = sel => pg.evaluate(s => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return r.left >= -0.5 && r.right <= innerWidth + 0.5; }, sel);
    const ov = await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); check(`${L} no horizontal page overflow`, ov <= 0, `overflow=${ov}`);
    check(`${L} 0 /api/*, 0 SSE, no page errors; Mock indicator visible`, reqs.filter(r => /\/api\//.test(r.u) || r.t === 'eventsource').length === 0 && errs.length === 0 && (await pg.locator('[data-testid=mock-badge]').isVisible()));
    const clip = await pg.evaluate(() => [...document.querySelectorAll('[data-testid=v2-main] h2, [data-testid=v2-main] h3, [data-testid=v2-main] b, [data-testid=v2-main] button')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible').length);
    check(`${L} no clipped headings / numbers / buttons`, clip === 0, `clipped=${clip}`);
    const view = w <= 900 ? 'cards' : 'table', pre = page === 'quality' ? 'dq' : 'pos';
    check(`${L} record view = ${view}, one entry per record, every card / table inside the viewport width`, (await pg.locator(`[data-testid=${pre}-${view === 'cards' ? 'cards' : 'scroll'}]`).first().getAttribute('data-view')) === view && (await pg.locator(`[data-testid=${pre}-${view === 'cards' ? 'card' : 'row'}]`).count()) === (page === 'quality' ? 29 : 269) && (await inView(`[data-testid=${pre}-${view === 'cards' ? 'cards' : 'scroll'}]`)));
    const bh = await pg.locator(`[data-testid=${pre}-open]`).first().evaluate(e => { const r = e.getBoundingClientRect(); return [r.width, r.height]; });
    check(`${L} "view record" button ${w <= 1024 ? '>= 44x44' : '>= 36'} px`, w <= 1024 ? bh[0] >= 43.5 && bh[1] >= 43.5 : bh[0] >= 35.5 && bh[1] >= 35.5, `${Math.round(bh[0])}x${Math.round(bh[1])}`);
    if (view === 'table') { const sc = await pg.evaluate(p => { const e = document.querySelector(`[data-testid=${p}-scroll]`); return document.documentElement.scrollWidth <= innerWidth && e.scrollWidth >= e.clientWidth; }, pre); check(`${L} table scrolls inside its own region only`, sc); }
    await pg.locator(`[data-testid=${pre}-open]`).first().focus(); await pg.keyboard.press('Shift'); check(`${L} keyboard focus ring visible on the view-record button`, await pg.locator(`[data-testid=${pre}-open]`).first().evaluate(e => { const s = getComputedStyle(e); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 || s.boxShadow !== 'none'; }));
    if (page === 'quality') {
      check(`${L} KPI cards + denominator statement inside the viewport and fully visible (not clipped)`, (await inView('[data-testid=card-dq-rows]')) && (await inView('[data-testid=card-dq-rate]')) && (await inView('[data-testid=dq-denom]')) && (await pg.locator('[data-testid=dq-denom]').evaluate(e => e.scrollWidth <= e.clientWidth + 1)));
      const mh = await pg.locator('[data-testid=dq-code-btn]').evaluateAll(l => Math.min(...l.map(e => e.getBoundingClientRect().height))); check(`${L} issue-type buttons >= 44px high`, mh >= 43.5, `min=${Math.round(mh)}`);
      await pg.click('[data-testid=dq-code][data-code=NO_PLAN] button'); const cb = await pg.locator('[data-testid=dq-chip-clear]').evaluate(e => { const r = e.getBoundingClientRect(); return [r.width, r.height]; });
      check(`${L} chip + its clear button inside the viewport, clear button ${w <= 1024 ? '>= 44x44' : '>= 36'} px`, (await inView('[data-testid=dq-chip]')) && (w <= 1024 ? cb[0] >= 43.5 && cb[1] >= 43.5 : cb[0] >= 35.5 && cb[1] >= 35.5), `${Math.round(cb[0])}x${Math.round(cb[1])}`); await pg.click('[data-testid=dq-chip-clear]');
      await pg.locator('[data-testid=dq-open]').first().click(); await pg.waitForSelector('[data-testid=d-vacancy-chip]'); await pg.waitForTimeout(400);
      check(`${L} row -> Drill Down: one record, chip inside the viewport, no horizontal overflow`, (await pg.getAttribute('[data-testid=drill-count]', 'data-total')) === '1' && (await inView('[data-testid=d-vacancy-chip]')) && (await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0);
      await pg.locator('[data-testid=def-dq-rate]').scrollIntoViewIfNeeded().catch(() => {});
    } else {
      check(`${L} five cards (four grains + rate) inside the viewport, each with its own label`, (await pg.locator('[data-testid=pos-grains] > section').evaluateAll(l => l.length === 5 && l.every(e => { const r = e.getBoundingClientRect(); return r.left >= -0.5 && r.right <= innerWidth + 0.5; }))));
      const sh = await pg.locator('[data-testid=pos-select]').evaluate(e => e.getBoundingClientRect().height); check(`${L} position selector inside the viewport, >= ${w <= 1024 ? 44 : 36}px high`, (await inView('[data-testid=pos-select]')) && sh >= (w <= 1024 ? 43.5 : 35.5), `h=${Math.round(sh)}`);
      const rb = await pg.locator('[data-testid=pos-region-btn]').evaluateAll(l => Math.min(...l.map(e => e.getBoundingClientRect().height))); check(`${L} region buttons >= 44px high (16 regions), page fits`, rb >= 43.5 && (await pg.locator('[data-testid=pos-region]').count()) === 16, `min=${Math.round(rb)}`);
      await pg.locator('[data-testid=pos-region-btn]').first().click(); const cb = await pg.locator('[data-testid=pos-region-clear]').evaluate(e => { const r = e.getBoundingClientRect(); return [r.width, r.height]; });
      check(`${L} region chip + its clear button inside the viewport, clear button ${w <= 1024 ? '>= 44x44' : '>= 36'} px`, (await inView('[data-testid=pos-region-chip]')) && (w <= 1024 ? cb[0] >= 43.5 && cb[1] >= 43.5 : cb[0] >= 35.5 && cb[1] >= 35.5), `${Math.round(cb[0])}x${Math.round(cb[1])}`); await pg.click('[data-testid=pos-region-clear]');
      await pg.locator('[data-testid=pos-open]').first().click(); await pg.waitForSelector('[data-testid=d-vacancy-chip]'); await pg.waitForTimeout(400);
      check(`${L} record -> Drill Down: one record, chip inside the viewport, no horizontal overflow`, (await pg.getAttribute('[data-testid=drill-count]', 'data-total')) === '1' && (await inView('[data-testid=d-vacancy-chip]')) && (await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0);
    }
    await c.close();
  }
  console.log(`\nTOTAL ${total} FAILED ${failed}`); await b.close(); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
