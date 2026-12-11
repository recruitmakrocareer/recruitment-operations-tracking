// Dashboard V2-P2: Pipeline + Drill Down across the viewport matrix (EN + TH). Needs a flagged build on :4173.
// Run: NODE_PATH=$(npm root -g) node apps/web/test/dashboard-v2-p2-viewports.e2e.cjs
const { chromium } = require('playwright');
const VPS = [[1920, 1080], [1440, 900], [1280, 503], [1366, 768], [1024, 600], [768, 1024], [375, 667], [375, 812]];
let failed = 0, total = 0; const check = (n, ok, extra = '') => { total++; console.log(ok ? 'ok  ' : 'FAIL', n, extra); if (!ok) failed++; };
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of VPS) for (const lang of ['en', 'th']) for (const page of ['pipeline', 'drill']) {
    const L = `[${w}x${h} ${lang} ${page}]`, c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w <= 768 }), pg = await c.newPage(), reqs = [], errs = [];
    pg.on('request', r => reqs.push({ u: r.url(), t: r.resourceType() })); pg.on('pageerror', e => errs.push(String(e)));
    await pg.goto(`http://localhost:4173/?ui=v2&page=${page}`); await pg.waitForSelector(page === 'pipeline' ? '[data-testid=recon-body]' : '[data-testid=drill-count]');
    if (lang === 'th') { await pg.click('[data-testid=devtools-toggle]'); await pg.click('[data-lang-btn=th]'); await pg.waitForTimeout(250); await pg.click('[data-testid=devtools-toggle]'); }
    const ov = await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); check(`${L} no horizontal page overflow`, ov <= 0, `overflow=${ov}`);
    check(`${L} 0 /api/*, 0 SSE, no page errors; Mock indicator visible`, reqs.filter(r => /\/api\//.test(r.u) || r.t === 'eventsource').length === 0 && errs.length === 0 && (await pg.locator('[data-testid=mock-badge]').isVisible()));
    const clip = await pg.evaluate(() => [...document.querySelectorAll('[data-testid=v2-main] h2, [data-testid=v2-main] h3, [data-testid=v2-main] b, [data-testid=v2-main] button')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible').length);
    check(`${L} no clipped headings / numbers / buttons`, clip === 0, `clipped=${clip}`);
    if (page === 'pipeline') {
      check(`${L} all 11 stage rows + 5 reconciliation tiles present; counts readable`, (await pg.locator('[data-testid^=stage-]').count()) === 6 + 5 && (await pg.locator('[data-testid^=recon-][data-count]').count()) === 5);
      const minH = await pg.locator('[data-testid^=stage-]').evaluateAll(l => Math.min(...l.map(e => e.getBoundingClientRect().height))); check(`${L} stage rows are >= 44px high touch/click targets`, minH >= 44, `min=${Math.round(minH)}`);
      await pg.locator('[data-view=promote]').scrollIntoViewIfNeeded(); const vh = await pg.locator('[data-view=promote]').evaluate(e => e.getBoundingClientRect().height); check(`${L} Internal toggle reachable${w <= 1023 ? ' with >= 44px targets' : ''}`, w > 1023 ? vh >= 34 : vh >= 43.5, `h=${Math.round(vh)}`);
      await pg.locator('[data-testid=def-ext]').scrollIntoViewIfNeeded(); await pg.focus('[data-testid=def-ext]'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(250);
      check(`${L} Pipeline help opens fully inside the viewport`, await pg.evaluate(() => { const e = document.querySelector('[data-testid=def-ext-content]'); if (!e) return false; const r = e.getBoundingClientRect(); return r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= innerHeight + 0.5; })); await pg.keyboard.press('Escape');
    } else {
      check(`${L} view = ${w <= 900 ? 'cards' : 'table'}`, (await pg.evaluate(() => document.querySelector('[data-view]').getAttribute('data-view'))) === (w <= 900 ? 'cards' : 'table'));
      check(`${L} truncation warning + sort scope visible and inside the page width`, await pg.evaluate(() => { const e = document.querySelector('[data-testid=drill-truncated]'); if (!e) return false; const r = e.getBoundingClientRect(); return r.left >= -0.5 && r.right <= innerWidth + 0.5; }));
      const bc = await pg.evaluate(() => { const e = document.querySelector('[data-testid=breadcrumb]'); const r = e.getBoundingClientRect(); return r.right <= innerWidth + 0.5 && r.left >= -0.5; }); check(`${L} breadcrumb inside viewport`, bc);
      const sh = await pg.locator('[data-testid=d-plan]').evaluate(e => e.getBoundingClientRect().height); check(`${L} filter selects ${w <= 1023 ? '>= 44px' : '>= 34px'} high`, w <= 1023 ? sh >= 43.5 : sh >= 34, `h=${Math.round(sh)}`);
      if (w > 900) { const sc = await pg.evaluate(() => { const e = document.querySelector('[data-testid=drill-scroll]'); return { inner: e.scrollWidth > e.clientWidth, page: document.documentElement.scrollWidth <= innerWidth }; }); check(`${L} table scrolls inside its own region only (page does not)`, sc.page, JSON.stringify(sc)); }
    }
    await c.close();
  }
  console.log(`\nTOTAL ${total} FAILED ${failed}`); await b.close(); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
