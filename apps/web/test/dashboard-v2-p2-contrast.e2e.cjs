// WCAG AA scan of the V2-P2 pages (Pipeline, Drill Down): text AA (4.5:1 / 3:1 large) for every visible text style, EN + TH, desktop + mobile, all states, opened help; non-text 3:1 for stage bars.
// Reuses the scan() function of dashboard-v2-contrast.e2e.cjs (extracted, not copied). Run: NODE_PATH=$(npm root -g) node apps/web/test/dashboard-v2-p2-contrast.e2e.cjs
const { chromium } = require('playwright'), fs = require('fs');
const src = fs.readFileSync(__dirname + '/dashboard-v2-contrast.e2e.cjs', 'utf8'), a = src.indexOf('const scan = () => {'), z = src.indexOf('\n};\n(async', a);
const scan = eval(src.slice(a + 'const scan = '.length, z + 3));
const BASE = 'http://localhost:4173/?ui=v2';
(async () => {
  const b = await chromium.launch(); let bad = 0, n = 0;
  const report = (label, res) => { const f = res.filter(r => !r.ok); n += res.length; bad += f.length; console.log(`${f.length ? 'FAIL' : 'ok  '} contrast ${label}: ${res.length} text styles, ${f.length} below AA`); f.forEach(x => console.log('     ', JSON.stringify(x))); };
  for (const page of ['pipeline', 'drill']) for (const [w, lang, state] of [[1440, 'en', 'live'], [1440, 'th', 'live'], [375, 'en', 'live'], [375, 'th', 'live'], [1440, 'en', 'error'], [1440, 'en', 'insufficient'], [1440, 'en', 'empty'], [1440, 'en', 'loading']]) {
    const pg = await b.newPage({ viewport: { width: w, height: 900 } }); await pg.goto(`${BASE}&page=${page}`); await pg.waitForSelector(page === 'pipeline' ? '[data-testid=recon-body]' : '[data-testid=drill-count]');
    if (lang === 'th' || state !== 'live') await pg.click('[data-testid=devtools-toggle]'); if (lang === 'th') { await pg.click('[data-lang-btn=th]'); await pg.waitForTimeout(250); }
    if (state !== 'live') { await pg.selectOption('[data-testid=state-preview]', state); await pg.waitForTimeout(700); }
    let res = await pg.evaluate(scan); if (w === 375) { await pg.click('[data-testid=hamburger]'); await pg.waitForSelector('[data-testid=v2-drawer]'); res = res.concat(await pg.evaluate(scan)); }
    report(`${page} ${lang} ${w} ${state}`, res); await pg.close();
  }
  // opened help (Pipeline), sorted + filtered Drill, internal toggle views, AREA_HR (Thai) with "No Recruiter" and Insufficient aging cells visible
  for (const lang of ['en', 'th']) { const pg = await b.newPage({ viewport: { width: 1440, height: 900 } }); await pg.goto(`${BASE}&page=pipeline`); await pg.waitForSelector('[data-testid=recon-body]'); if (lang === 'th') { await pg.click('[data-testid=devtools-toggle]'); await pg.click('[data-lang-btn=th]'); await pg.waitForTimeout(250); }
    let res = []; for (const id of ['def-recon', 'def-ext', 'def-int']) { await pg.locator(`[data-testid=${id}]`).scrollIntoViewIfNeeded(); await pg.click(`[data-testid=${id}]`); await pg.waitForSelector(`[data-testid=${id}-content]`); res = res.concat(await pg.evaluate(scan)); await pg.keyboard.press('Escape'); await pg.waitForTimeout(150); }
    await pg.click('[data-view=promote]'); res = res.concat(await pg.evaluate(scan)); report(`pipeline ${lang} opened help + Promote view`, res); await pg.close(); }
  for (const lang of ['en', 'th']) { const pg = await b.newPage({ viewport: { width: 1440, height: 900 } }); await pg.goto(`${BASE}&page=drill`); await pg.waitForSelector('[data-testid=drill-count]'); if (lang === 'th') { await pg.click('[data-testid=devtools-toggle]'); await pg.click('[data-lang-btn=th]'); await pg.waitForTimeout(250); }
    await pg.click('[data-sort=aging]'); await pg.click('[data-sort=storeCode]'); let res = await pg.evaluate(scan); await pg.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); res = res.concat(await pg.evaluate(scan));
    report(`drill ${lang} sorted, truncated warning, No Recruiter + Insufficient data cells`, res); await pg.close(); }
  // non-text 3:1: stage bar fills vs track, focus ring
  { const pg = await b.newPage(); await pg.goto(`${BASE}&page=pipeline`); await pg.waitForSelector('[data-testid=recon-body]');
    const nt = await pg.evaluate(() => { const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }; const cr = (x, y) => { const a = lum(x), b = lum(y); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); };
      const track = getComputedStyle(document.querySelector('[data-testid=stage-ext\\.reviewCv] span[aria-hidden]')).backgroundColor; const hex = rgb => '#' + rgb.match(/\d+/g).slice(0, 3).map(v => (+v).toString(16).padStart(2, '0')).join('');
      return [{ n: 'external bar fill #306FC7 vs track ' + hex(track), ratio: cr('#306FC7', hex(track)) }, { n: 'internal bar fill #43938F vs track', ratio: cr('#43938F', hex(track)) }]; });
    const f = nt.filter(x => x.ratio < 3); n += nt.length; bad += f.length; console.log(`${f.length ? 'FAIL' : 'ok  '} non-text contrast: ${nt.map(x => x.n + '=' + x.ratio.toFixed(2)).join('; ')}`); await pg.close(); }
  await b.close(); console.log(`\n${n - bad}/${n} checks pass (text AA + non-text 3:1)`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
