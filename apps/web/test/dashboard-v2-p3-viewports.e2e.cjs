// Dashboard V2-P3: Workload + Aging across the FULL eight-viewport matrix (EN + TH). Needs a flagged build on :4173.
// Run: NODE_PATH=$(npm root -g) node apps/web/test/dashboard-v2-p3-viewports.e2e.cjs
const { chromium } = require('playwright');
const VPS = [[1920, 1080], [1440, 900], [1280, 503], [1366, 768], [1024, 600], [768, 1024], [375, 667], [375, 812]];
let failed = 0, total = 0; const check = (n, ok, extra = '') => { total++; console.log(ok ? 'ok  ' : 'FAIL', n, extra); if (!ok) failed++; };
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of VPS) for (const lang of ['en', 'th']) for (const page of ['workload', 'aging']) {
    const L = `[${w}x${h} ${lang} ${page}]`, c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w <= 768 }), pg = await c.newPage(), reqs = [], errs = [];
    pg.on('request', r => reqs.push({ u: r.url(), t: r.resourceType() })); pg.on('pageerror', e => errs.push(String(e)));
    await pg.goto(`http://localhost:4173/?ui=v2&page=${page}`); await pg.waitForSelector(page === 'workload' ? '[data-testid=v-w-open]' : '[data-testid=dist-body]');
    if (lang === 'th') { await pg.click('[data-testid=devtools-toggle]'); await pg.click('[data-lang-btn=th]'); await pg.waitForTimeout(250); await pg.click('[data-testid=devtools-toggle]'); }
    const ov = await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); check(`${L} no horizontal page overflow`, ov <= 0, `overflow=${ov}`);
    check(`${L} 0 /api/*, 0 SSE, no page errors; Mock indicator visible`, reqs.filter(r => /\/api\//.test(r.u) || r.t === 'eventsource').length === 0 && errs.length === 0 && (await pg.locator('[data-testid=mock-badge]').isVisible()));
    const clip = await pg.evaluate(() => [...document.querySelectorAll('[data-testid=v2-main] h2, [data-testid=v2-main] h3, [data-testid=v2-main] h4, [data-testid=v2-main] b, [data-testid=v2-main] button')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible').length);
    check(`${L} no clipped headings / numbers / buttons`, clip === 0, `clipped=${clip}`);
    const inView = sel => pg.evaluate(s => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return r.left >= -0.5 && r.right <= innerWidth + 0.5; }, sel);
    if (page === 'workload') {
      check(`${L} view = ${w <= 900 ? 'cards' : 'table'}`, (await pg.locator('[data-view]').first().getAttribute('data-view')) === (w <= 900 ? 'cards' : 'table'));
      for (const id of ['card-w-recruiters', 'card-w-open', 'card-w-avg']) if (!(await inView(`[data-testid=${id}]`))) { check(`${L} KPI card ${id} inside viewport`, false); }
      check(`${L} all three KPI cards inside the viewport width, values + grain readable`, (await pg.locator('[data-testid=card-w-recruiters], [data-testid=card-w-open], [data-testid=card-w-avg]').evaluateAll(l => l.every(e => { const r = e.getBoundingClientRect(); return r.left >= -0.5 && r.right <= innerWidth + 0.5; }))) && (await pg.locator('[data-testid^=grain-]').count()) === 3);
      const nRows = w <= 900 ? '[data-testid=w-card]' : '[data-testid=w-row]'; check(`${L} 3 recruiters + No Recruiter + footer present, reconcile text visible`, (await pg.locator(nRows).count()) === 3 && (await pg.locator('[data-testid=w-recon]').isVisible()) && (await pg.locator('[data-testid=w-row-none], [data-testid=w-card-none]').count()) === 1 && (await pg.locator('[data-testid=w-row-foot], [data-testid=w-card-foot]').count()) === 1);
      const bh = await pg.locator('[data-testid=w-drill]').first().evaluate(e => e.getBoundingClientRect().height), bw = await pg.locator('[data-testid=w-drill]').first().evaluate(e => e.getBoundingClientRect().width);
      check(`${L} recruiter drill button ${w <= 1024 ? '>= 44x44' : '>= 36'} px`, w <= 1024 ? bh >= 43.5 && bw >= 43.5 : bh >= 35.5, `${Math.round(bw)}x${Math.round(bh)}`);
      if (w > 900) { const sc = await pg.evaluate(() => { const e = document.querySelector('[data-testid=w-scroll]'); return { page: document.documentElement.scrollWidth <= innerWidth, ok: e.scrollWidth >= e.clientWidth }; }); check(`${L} table scrolls inside its own region only (page does not scroll sideways)`, sc.page && sc.ok); }
      else { const sh = await pg.locator('[data-testid=w-sort]').evaluate(e => e.getBoundingClientRect().height); check(`${L} card sort select >= 44px`, sh >= 43.5, `h=${Math.round(sh)}`); }
      await pg.keyboard.press('Shift'); await pg.locator('[data-testid=w-drill]').first().focus(); const ring = await pg.locator('[data-testid=w-drill]').first().evaluate(e => { const s = getComputedStyle(e); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 || s.boxShadow !== 'none'; }); check(`${L} keyboard focus ring visible on the drill button`, ring);
      await pg.locator('[data-testid=def-w-avg]').scrollIntoViewIfNeeded(); await pg.focus('[data-testid=def-w-avg]'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(250);
      check(`${L} Avg Open per Recruiter help opens fully inside the viewport`, await pg.evaluate(() => { const e = document.querySelector('[data-testid=def-w-avg-content]'); if (!e) return false; const r = e.getBoundingClientRect(); return r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= innerHeight + 0.5; }));
    } else {
      check(`${L} six buckets, five+five stage rows... (6 + 11) and Top 5 lists present`, (await pg.locator('[data-testid=dist-list] > li').count()) === 6 && (await pg.locator('[data-testid^="sa-ext."], [data-testid^="sa-int."]').count()) >= 11 && (await pg.locator('[data-testid=top-item]').count()) === 10);
      const minH = await pg.locator('[data-testid^=bucket-], [data-testid=top-open]').evaluateAll(l => Math.min(...l.map(e => e.getBoundingClientRect().height))); check(`${L} bucket + Top 5 buttons are >= 44px high`, minH >= 43.5, `min=${Math.round(minH)}`);
      check(`${L} Section A fixed label + Section B Date Range control inside viewport`, (await inView('[data-testid=sec-a-fixed]')) && (await inView('[data-testid=range-trigger]')));
      await pg.locator('[data-testid=range-trigger]').scrollIntoViewIfNeeded(); await pg.click('[data-testid=range-trigger]'); await pg.waitForTimeout(300);
      check(`${L} Date Range popover / dialog opens fully inside the viewport`, await pg.evaluate(() => { const e = document.querySelector('[data-testid=range-popover], [data-testid=range-dialog]'); if (!e) return false; const r = e.getBoundingClientRect(); return r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= innerHeight + 0.5; })); await pg.keyboard.press('Escape');
      await pg.locator('[data-testid=top-open]').first().scrollIntoViewIfNeeded(); await pg.locator('[data-testid=top-open]').first().click(); await pg.waitForSelector('[data-testid=d-vacancy-chip]');
      { const cb = await pg.locator('[data-testid=d-vacancy-clear]').evaluate(e => { const r = e.getBoundingClientRect(); return { h: r.height, w: r.width }; }); check(`${L} Drill vacancy chip: inside viewport, clear button ${w <= 1024 ? '>= 44x44' : '>= 36'} px, count 1`, (await inView('[data-testid=d-vacancy-chip]')) && (w <= 1024 ? cb.h >= 43.5 && cb.w >= 43.5 : cb.h >= 35.5) && (await pg.getAttribute('[data-testid=drill-count]', 'data-total')) === '1', `${Math.round(cb.w)}x${Math.round(cb.h)}`); const ov2 = await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); check(`${L} Drill (vacancy) no horizontal page overflow`, ov2 <= 0, `overflow=${ov2}`); }
      await pg.click('[data-nav=aging]').catch(async () => { await pg.click('[data-testid=hamburger]'); await pg.click('[data-nav=aging]'); }); await pg.waitForSelector('[data-testid=dist-body]');
      await pg.locator('[data-testid=def-ag-dist]').scrollIntoViewIfNeeded(); await pg.focus('[data-testid=def-ag-dist]'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(250);
      check(`${L} Vacancy Aging help opens fully inside the viewport`, await pg.evaluate(() => { const e = document.querySelector('[data-testid=def-ag-dist-content]'); if (!e) return false; const r = e.getBoundingClientRect(); return r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= innerHeight + 0.5; }));
    }
    await c.close();
  }
  console.log(`\nTOTAL ${total} FAILED ${failed}`); await b.close(); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
