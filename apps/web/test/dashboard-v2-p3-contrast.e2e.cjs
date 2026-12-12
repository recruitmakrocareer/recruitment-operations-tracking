// WCAG AA scan of the V2-P3 pages (Workload, Aging): text AA (4.5:1 / 3:1 large) for every visible text style, EN + TH, desktop + mobile, all states, opened help, sorted, fixtures; non-text 3:1 for aging bars + focus ring.
// Reuses the scan() function of dashboard-v2-contrast.e2e.cjs (extracted, not copied). Run: NODE_PATH=$(npm root -g) node apps/web/test/dashboard-v2-p3-contrast.e2e.cjs
const { chromium } = require('playwright'), fs = require('fs');
const src = fs.readFileSync(__dirname + '/dashboard-v2-contrast.e2e.cjs', 'utf8'), a = src.indexOf('const scan = () => {'), z = src.indexOf('\n};\n(async', a);
const scan = eval(src.slice(a + 'const scan = '.length, z + 3));
const BASE = 'http://localhost:4173/?ui=v2';
(async () => {
  const b = await chromium.launch(); let bad = 0, n = 0;
  const report = (label, res) => { const f = res.filter(r => !r.ok); n += res.length; bad += f.length; console.log(`${f.length ? 'FAIL' : 'ok  '} contrast ${label}: ${res.length} text styles, ${f.length} below AA`); f.forEach(x => console.log('     ', JSON.stringify(x))); };
  const ready = { workload: '[data-testid=v-w-open]', aging: '[data-testid=dist-body]' };
  for (const page of ['workload', 'aging']) for (const [w, lang, state] of [[1440, 'en', 'live'], [1440, 'th', 'live'], [375, 'en', 'live'], [375, 'th', 'live'], [1440, 'en', 'error'], [1440, 'en', 'insufficient'], [1440, 'en', 'empty'], [1440, 'en', 'loading'], [768, 'en', 'live']]) {
    const pg = await b.newPage({ viewport: { width: w, height: 900 } }); await pg.goto(`${BASE}&page=${page}`); await pg.waitForSelector(ready[page]);
    if (lang === 'th' || state !== 'live') await pg.click('[data-testid=devtools-toggle]'); if (lang === 'th') { await pg.click('[data-lang-btn=th]'); await pg.waitForTimeout(250); }
    if (state !== 'live') { await pg.selectOption('[data-testid=state-preview]', state); await pg.waitForTimeout(700); }
    let res = await pg.evaluate(scan); if (w === 375) { await pg.click('[data-testid=hamburger]'); await pg.waitForSelector('[data-testid=v2-drawer]'); res = res.concat(await pg.evaluate(scan)); }
    report(`${page} ${lang} ${w} ${state}`, res); await pg.close();
  }
  // opened help, sorted Workload, fixtures (all unassigned -> Insufficient Avg; alias; mixed), scrolled to the bottom
  for (const lang of ['en', 'th']) { const pg = await b.newPage({ viewport: { width: 1440, height: 900 } }); await pg.goto(`${BASE}&page=workload`); await pg.waitForSelector(ready.workload); if (lang === 'th') { await pg.click('[data-testid=devtools-toggle]'); await pg.click('[data-lang-btn=th]'); await pg.waitForTimeout(250); }
    let res = []; for (const id of ['def-w-recruiters', 'def-w-open', 'def-w-avg']) { await pg.locator(`[data-testid=${id}]`).scrollIntoViewIfNeeded(); await pg.click(`[data-testid=${id}]`); await pg.waitForSelector(`[data-testid=${id}-content]`); res = res.concat(await pg.evaluate(scan)); await pg.keyboard.press('Escape'); await pg.waitForTimeout(150); }
    await pg.click('[data-sort=aging]'); await pg.click('[data-sort=open]'); res = res.concat(await pg.evaluate(scan)); await pg.locator('[data-testid=w-drill]').first().focus(); res = res.concat(await pg.evaluate(scan));
    for (const fx of ['allUnassigned', 'alias', 'mixed', 'zeroOpen']) { await pg.evaluate(f => window.__v2P3.useFixture(f), fx); await pg.selectOption('[data-testid=f-department]', 'Grocery'); await pg.waitForTimeout(400); await pg.selectOption('[data-testid=f-department]', ''); await pg.waitForTimeout(500); res = res.concat(await pg.evaluate(scan)); }
    report(`workload ${lang} opened help + sorted + focused + fixtures (all unassigned / alias / mixed / zero)`, res); await pg.close(); }
  for (const lang of ['en', 'th']) { const pg = await b.newPage({ viewport: { width: 1440, height: 900 } }); await pg.goto(`${BASE}&page=aging`); await pg.waitForSelector(ready.aging); if (lang === 'th') { await pg.click('[data-testid=devtools-toggle]'); await pg.click('[data-lang-btn=th]'); await pg.waitForTimeout(250); }
    let res = []; for (const id of ['def-ag-dist', 'def-ag-stage', 'def-ag-top', 'def-ttf']) { await pg.locator(`[data-testid=${id}]`).scrollIntoViewIfNeeded(); await pg.click(`[data-testid=${id}]`); await pg.waitForSelector(`[data-testid=${id}-content]`); res = res.concat(await pg.evaluate(scan)); await pg.keyboard.press('Escape'); await pg.waitForTimeout(150); }
    await pg.click('[data-testid=range-trigger]'); await pg.waitForSelector('[data-testid=range-popover], [data-testid=range-dialog]'); res = res.concat(await pg.evaluate(scan)); await pg.keyboard.press('Escape');
    await pg.locator('[data-testid=bucket-b90p]').focus(); res = res.concat(await pg.evaluate(scan)); await pg.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); res = res.concat(await pg.evaluate(scan));
    for (const fx of ['allUnassigned', 'alias']) { await pg.evaluate(f => window.__v2P3.useFixture(f), fx); await pg.selectOption('[data-testid=f-department]', 'Grocery'); await pg.waitForTimeout(400); await pg.selectOption('[data-testid=f-department]', ''); await pg.waitForTimeout(500); res = res.concat(await pg.evaluate(scan)); }
    await pg.evaluate(() => window.__v2P3.useFixture(null)); await pg.selectOption('[data-testid=f-department]', 'Grocery'); await pg.waitForTimeout(300); await pg.selectOption('[data-testid=f-department]', ''); await pg.waitForTimeout(500); await pg.locator('[data-testid=top-open]').first().click(); await pg.waitForSelector('[data-testid=d-vacancy-chip]'); await pg.waitForTimeout(300); res = res.concat(await pg.evaluate(scan)); await pg.locator('[data-testid=d-vacancy-clear]').focus(); res = res.concat(await pg.evaluate(scan));
    report(`aging ${lang} opened help + Date Range + focused + scrolled + fixtures`, res); await pg.close(); }
  // non-text 3:1: the aging bar fills vs their track, and the focus ring
  { const pg = await b.newPage(); await pg.goto(`${BASE}&page=aging`); await pg.waitForSelector(ready.aging);
    const nt = await pg.evaluate(() => { const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }; const cr = (x, y) => { const a = lum(x), b = lum(y); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); };
      const hex = rgb => '#' + rgb.match(/\d+/g).slice(0, 3).map(v => (+v).toString(16).padStart(2, '0')).join(''); const out = [];
      for (const k of ['b0_30', 'b31_60', 'b61_90', 'b90p', 'notStarted', 'insufficient']) { const bar = document.querySelector(`[data-testid=bucket-${k}] span[aria-hidden] > span`), track = bar.parentElement; const cs = getComputedStyle(bar), tr = hex(getComputedStyle(track).backgroundColor), fill = cr(hex(cs.backgroundColor), tr), edge = parseFloat(cs.borderTopWidth) >= 1 ? cr(hex(cs.borderTopColor), tr) : 0; out.push({ n: `bar ${k} fill ${hex(cs.backgroundColor)} (${fill.toFixed(2)}) / 1px edge ${hex(cs.borderTopColor)} vs track ${tr}`, ratio: Math.max(fill, edge) }); }
      out.push({ n: 'focus ring #306FC7 vs white', ratio: cr('#306FC7', '#ffffff') }); return out; });
    const f = nt.filter(x => x.ratio < 3); n += nt.length; bad += f.length; console.log(`${f.length ? 'FAIL' : 'ok  '} non-text contrast: ${nt.map(x => x.n + '=' + x.ratio.toFixed(2)).join('; ')}`); await pg.close(); }
  await b.close(); console.log(`\n${n - bad}/${n} checks pass (text AA + non-text 3:1)`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
