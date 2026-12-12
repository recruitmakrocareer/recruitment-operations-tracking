// WCAG AA text-contrast scan of the V2-P4 pages (Data Quality, Position): every visible text style, EN + TH, desktop + mobile, all states, opened help, chips, fixtures, focus. No comprehensive WCAG claim.
// Reuses the scan() function of dashboard-v2-contrast.e2e.cjs (extracted, not copied). Run: NODE_PATH=$(npm root -g) node apps/web/test/dashboard-v2-p4-contrast.e2e.cjs
const { chromium } = require('playwright'), fs = require('fs');
const src = fs.readFileSync(__dirname + '/dashboard-v2-contrast.e2e.cjs', 'utf8'), a = src.indexOf('const scan = () => {'), z = src.indexOf('\n};\n(async', a);
const scan = eval(src.slice(a + 'const scan = '.length, z + 3));
const BASE = 'http://localhost:4173/?ui=v2';
(async () => {
  const b = await chromium.launch(); let bad = 0, n = 0;
  const report = (label, res) => { const f = res.filter(r => !r.ok); n += res.length; bad += f.length; console.log(`${f.length ? 'FAIL' : 'ok  '} contrast ${label}: ${res.length} text styles, ${f.length} below AA`); f.forEach(x => console.log('     ', JSON.stringify(x))); };
  const ready = { quality: '[data-testid=dq-table-body]', position: '[data-testid=pos-table-body]' };
  for (const page of ['quality', 'position']) for (const [w, lang, state] of [[1440, 'en', 'live'], [1440, 'th', 'live'], [375, 'en', 'live'], [375, 'th', 'live'], [1440, 'en', 'error'], [1440, 'en', 'insufficient'], [1440, 'en', 'empty'], [1440, 'en', 'loading'], [768, 'en', 'live']]) {
    const pg = await b.newPage({ viewport: { width: w, height: 900 } }); await pg.goto(`${BASE}&page=${page}`); await pg.waitForSelector(ready[page]);
    if (lang === 'th' || state !== 'live') await pg.click('[data-testid=devtools-toggle]'); if (lang === 'th') { await pg.click('[data-lang-btn=th]'); await pg.waitForTimeout(250); }
    if (state !== 'live') { await pg.selectOption('[data-testid=state-preview]', state); await pg.waitForTimeout(700); }
    let res = await pg.evaluate(scan); if (w === 375) { await pg.click('[data-testid=hamburger]'); await pg.waitForSelector('[data-testid=v2-drawer]'); res = res.concat(await pg.evaluate(scan)); }
    report(`${page} ${lang} ${w} ${state}`, res); await pg.close();
  }
  for (const lang of ['en', 'th']) { const pg = await b.newPage({ viewport: { width: 1440, height: 900 } }); await pg.goto(`${BASE}&page=quality`); await pg.waitForSelector(ready.quality); if (lang === 'th') { await pg.click('[data-testid=devtools-toggle]'); await pg.click('[data-lang-btn=th]'); await pg.waitForTimeout(250); }
    const refetch = async () => { await pg.selectOption('[data-testid=f-department]', 'Grocery'); await pg.waitForTimeout(400); await pg.selectOption('[data-testid=f-department]', ''); await pg.waitForTimeout(500); };
    let res = []; for (const id of ['def-dq-rows', 'def-dq-rate']) { await pg.locator(`[data-testid=${id}]`).scrollIntoViewIfNeeded(); await pg.click(`[data-testid=${id}]`); await pg.waitForSelector(`[data-testid=${id}-content]`); res = res.concat(await pg.evaluate(scan)); await pg.keyboard.press('Escape'); await pg.waitForTimeout(150); }
    await pg.click('[data-testid=dq-code][data-code=NO_PLAN] button'); res = res.concat(await pg.evaluate(scan)); await pg.locator('[data-testid=dq-chip-clear]').focus(); res = res.concat(await pg.evaluate(scan)); await pg.click('[data-testid=dq-chip-clear]'); await pg.locator('[data-testid=dq-open]').first().focus(); res = res.concat(await pg.evaluate(scan));
    for (const fx of ['multi', 'unknown', 'closedWouldWarn', 'noIssue', 'noEligible']) { await pg.evaluate(f => window.__v2P4.useDq(f), fx); await refetch(); res = res.concat(await pg.evaluate(scan)); }
    await pg.evaluate(() => { window.__v2P4.useDq(null); window.__v2P4.skewKpi(2); }); await refetch(); res = res.concat(await pg.evaluate(scan));
    await pg.evaluate(() => { window.__v2P4.skewKpi(0); window.__v2P4.setLimit(2); }); await refetch(); res = res.concat(await pg.evaluate(scan));
    await pg.evaluate(() => { window.__v2P4.setLimit(null); window.__v2P4.corruptKpi(true); }); await refetch(); res = res.concat(await pg.evaluate(scan)); await pg.evaluate(() => window.__v2P4.corruptKpi(false));
    await pg.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); res = res.concat(await pg.evaluate(scan));
    report(`quality ${lang} opened help + chip + focus + fixtures (multi / unknown / closed / no issue / no eligible / mismatch / truncated / insufficient)`, res); await pg.close(); }
  for (const lang of ['en', 'th']) { const pg = await b.newPage({ viewport: { width: 1440, height: 900 } }); await pg.goto(`${BASE}&page=position`); await pg.waitForSelector(ready.position); if (lang === 'th') { await pg.click('[data-testid=devtools-toggle]'); await pg.click('[data-lang-btn=th]'); await pg.waitForTimeout(250); }
    const refetch = async () => { await pg.selectOption('[data-testid=f-department]', 'Grocery'); await pg.waitForTimeout(400); await pg.selectOption('[data-testid=f-department]', ''); await pg.waitForTimeout(500); };
    let res = []; for (const id of ['def-pos-records', 'def-pos-vac', 'def-pos-bud', 'def-pos-budget', 'def-pos-rate']) { await pg.locator(`[data-testid=${id}]`).scrollIntoViewIfNeeded(); await pg.click(`[data-testid=${id}]`); await pg.waitForSelector(`[data-testid=${id}-content]`); res = res.concat(await pg.evaluate(scan)); await pg.keyboard.press('Escape'); await pg.waitForTimeout(150); }
    await pg.selectOption('[data-testid=pos-select]', 'pos-1'); await pg.waitForTimeout(500); res = res.concat(await pg.evaluate(scan)); await pg.click('[data-view-btn=group]'); res = res.concat(await pg.evaluate(scan)); await pg.click('[data-view-btn=subregion]');
    await pg.locator('[data-testid=pos-region-btn]').first().click(); res = res.concat(await pg.evaluate(scan)); await pg.locator('[data-testid=pos-region-clear]').focus(); res = res.concat(await pg.evaluate(scan)); await pg.click('[data-testid=pos-region-clear]');
    for (const fx of ['grains', 'zeroBudget', 'noVacancy', 'inconsistent', 'sameName', 'extraRegion']) { await pg.evaluate(f => window.__v2P4.usePos(f), fx); await refetch(); await pg.selectOption('[data-testid=pos-select]', 'pos-1').catch(() => {}); await pg.waitForTimeout(400); res = res.concat(await pg.evaluate(scan)); }
    await pg.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); res = res.concat(await pg.evaluate(scan));
    report(`position ${lang} opened help + selected + group view + chip + focus + fixtures (grains / no budget / no vacancy / inconsistent / same name / extra region)`, res); await pg.close(); }
  await b.close(); console.log(`\n${n - bad}/${n} checks pass (text AA)`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
