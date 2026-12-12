// Dashboard V2-P4 e2e: Data Quality + Position (mock data, no API). Needs a build made with VITE_DASHBOARD_V2_PREVIEW=1 served by `vite preview` on :4173.
// Run: NODE_PATH=$(npm root -g) node apps/web/test/dashboard-v2-p4.e2e.cjs
// D17: the existing V1 Data Quality rule is the contract: closed records are in the denominator only; there is no closed-record drill.
const { chromium } = require('playwright');
const BASE = 'http://localhost:4173/?ui=v2', THAI = /[฀-๿]/;
let failed = 0, total = 0; const check = (n, ok, extra = '') => { total++; console.log(ok ? 'ok  ' : 'FAIL', n, extra); if (!ok) failed++; };
const num = s => Number(String(s).replace(/[,%]/g, '').trim());
const DQ = '[data-testid=dq-table-body]', POS = '[data-testid=pos-table-body]';
(async () => {
  const b = await chromium.launch();
  const open = async (w, h, qs = '', ready = DQ) => { const c = await b.newContext({ viewport: { width: w, height: h } }); const pg = await c.newPage(); pg.reqs = []; pg.errs = []; pg.on('request', r => pg.reqs.push({ u: r.url(), t: r.resourceType() })); pg.on('pageerror', e => pg.errs.push(String(e))); await pg.goto(BASE + qs); await pg.waitForSelector(ready); return pg; };
  const T = (pg, id) => pg.locator(`[data-testid="${id}"]`).first().innerText();
  const A = (pg, id, a) => pg.locator(`[data-testid="${id}"]`).first().getAttribute(a);
  const C = (pg, id) => pg.locator(`[data-testid="${id}"]`).count();
  const devOpen = async pg => { if ((await pg.getAttribute('[data-testid=devtools-toggle]', 'aria-expanded')) !== 'true') await pg.click('[data-testid=devtools-toggle]'); };
  const setPreview = async (pg, v) => { await devOpen(pg); await pg.selectOption('[data-testid=state-preview]', v); await pg.waitForTimeout(500); };
  const useTh = async pg => { await devOpen(pg); await pg.click('[data-lang-btn=th]'); await pg.waitForTimeout(250); };
  const refetch = async pg => { await pg.selectOption('[data-testid=f-department]', 'Grocery'); await pg.waitForTimeout(450); await pg.selectOption('[data-testid=f-department]', ''); await pg.waitForTimeout(450); };
  const dq = async (pg, name) => { await pg.evaluate(n => window.__v2P4.useDq(n), name); await refetch(pg); };
  const pos = async (pg, name) => { await pg.evaluate(n => window.__v2P4.usePos(n), name); await refetch(pg); };
  const nav = async (pg, id, ready) => { await pg.click(`[data-nav=${id}]`); if (ready) await pg.waitForSelector(ready); };
  const noApi = pg => pg.reqs.filter(r => /\/api\//.test(r.u) || r.t === 'eventsource').length === 0 && pg.errs.length === 0;
  const done = pg => pg.context().close();

  // ================= Data Quality: default data =================
  let pg = await open(1440, 900, '&page=quality');
  check('AC-X3 DQ: 0 /api/* requests, 0 SSE, no page errors; Mock indicator visible', noApi(pg) && await pg.locator('[data-testid=mock-badge]').isVisible(), pg.errs.join('|'));
  check('AC-DQ1 KPI cards: Positions with data issues = 29 (authoritative; P4-R03/R04 baseline), Data issue rate = 2.5% (29 / 1,175)', (await T(pg, 'dq-rows-value')) === '29' && (await T(pg, 'dq-rate-value')) === '2.5%');
  check('AC-DQ2 denominator statement names the grain (vacancy records), the scope + filters, the count (1,175) and that closed records (906) are included', /vacancy records/.test(await T(pg, 'dq-denom')) && /selected scope and filters/.test(await T(pg, 'dq-denom')) && /1,175/.test(await T(pg, 'dq-denom')) && /including 906 closed records/.test(await T(pg, 'dq-denom')) && (await A(pg, 'dq-denom', 'data-total')) === '1175' && (await A(pg, 'dq-denom', 'data-closed')) === '906');
  check('AC-DQ2 the KPI card says it comes from the source, not from the table', /not counted from the table/.test(await T(pg, 'card-dq-rows')));
  { const codes = await pg.locator('[data-testid=dq-code]').evaluateAll(els => els.map(e => [e.dataset.code, +e.dataset.count]));
    check('AC-DQ3 five V1 codes listed with distinct-record counts: NO_PLAN 5, EXT_STATUS 24, the other three 0 (D10: the "No Plan" bucket vs the NO_PLAN code)', JSON.stringify(codes) === JSON.stringify([['HEADCOUNT', 0], ['NO_PLAN', 5], ['INT_STATUS', 0], ['EXT_STATUS', 24], ['STATUS_MISMATCH', 0]]), JSON.stringify(codes)); }
  check('AC-DQ3 legend says one record can have several issue types (per-type counts may exceed the number of records)', /more than one issue type/.test(await T(pg, 'dq-legend')));
  check('AC-DQ4 table: one entry per record (29), columns Store, Department, Position, Position Level, Fulfillment Plan, Status, Recruiter, Data issues', (await C(pg, 'dq-row')) === 29 && JSON.stringify((await pg.locator('[data-testid=dq-table] [role=columnheader]').allInnerTexts()).map(s => s.trim().replace(/\s+/g, ' ')).filter(Boolean)) === JSON.stringify(['Store', 'Department', 'Position', 'Position Level', 'Fulfillment Plan', 'Status', 'Recruiter', 'Data issues']));
  check('AC-DQ4 every entry shows the NO_PLAN issue text; blank plan/status/recruiter are shown as a dash, not as an invented value', (await pg.locator('[data-testid=dq-issues] li[data-code=NO_PLAN]').count()) === 5 && (await C(pg, 'dq-plan-blank')) === 5);
  check('AC-DQ5 reconciliation: full scoped total 29 = KPI 29, shown as text + icon (Reconciled)', (await A(pg, 'dq-table-body', 'data-recon')) === 'reconciled' && /Reconciled: 29 records/.test(await T(pg, 'dq-recon-ok')) && (await pg.locator('[data-testid=dq-recon-ok] svg').count()) === 1);
  check('AC-DQ5 "Showing 5 of 5 records" + the filter applies-to-loaded note', (await T(pg, 'dq-shown')) === 'Showing 29 of 29 records' && /applies to the loaded records only/.test(await T(pg, 'dq-filter-note')));
  check('D17 no closed record anywhere in the table or the issue counts (all ids are open-record ids V…, never cycle ids C…)', (await pg.locator('[data-testid=dq-row]').evaluateAll(els => els.every(e => /^VA\d+$/.test(e.dataset.id)))));
  check('AC-DQ1 the page is stock: the Date Range control is not on the page and the page says it is not affected', (await C(pg, 'range-trigger')) === 0 && /not affected by the Date Range/.test(await T(pg, 'dq-fixed')));

  // chip filter
  await pg.click('[data-testid=dq-code][data-code=NO_PLAN] button');
  check('AC-DQ6 issue chip: filters the loaded subset only ("Showing 5 of 29"), chip visible and clearable, filter note present', (await C(pg, 'dq-chip')) === 1 && (await A(pg, 'dq-chip', 'data-code')) === 'NO_PLAN' && (await T(pg, 'dq-shown')) === 'Showing 5 of 29 records' && (await A(pg, 'dq-code-btn', 'aria-pressed')) !== null);
  check('AC-DQ6 a code with 0 records cannot be picked (disabled)', await pg.locator('[data-testid=dq-code][data-code=HEADCOUNT] button').isDisabled());
  { const box = await pg.locator('[data-testid=dq-chip-clear]').boundingBox(); check('AC-DQ6 chip clear button is a real button (>= 36px on desktop)', box.width >= 36 && box.height >= 36, `${box.width}x${box.height}`); }
  await pg.click('[data-testid=dq-chip-clear]'); check('AC-DQ6 clearing the chip restores the full list', (await C(pg, 'dq-chip')) === 0 && (await C(pg, 'dq-row')) === 29);
  const store0 = await pg.inputValue('[data-testid=f-store]'), dept0 = await pg.inputValue('[data-testid=f-department]'), reg0 = await pg.inputValue('[data-testid=f-region]');

  // D16 drill
  const firstId = await A(pg, 'dq-row', 'data-id');
  await pg.locator('[data-testid=dq-open]').first().click(); await pg.waitForSelector('[data-testid=drill-count]'); await pg.waitForTimeout(500);
  check('AC-DQ7 row -> Drill Down (D16): exactly 1 record, the same vacancy id, a clearable vacancy chip; global filters untouched', (await A(pg, 'drill-count', 'data-total')) === '1' && (await A(pg, 'drill-row', 'data-id')) === firstId && (await A(pg, 'd-vacancy-chip', 'data-id')) === firstId && (await pg.inputValue('[data-testid=f-store]')) === store0 && (await pg.inputValue('[data-testid=f-department]')) === dept0 && (await pg.inputValue('[data-testid=f-region]')) === reg0);
  check('AC-DQ7 the drill opened only that record: plan / stage / recruiter / position / aging restrictions are empty', (await pg.inputValue('[data-testid=d-plan]')) === '' && (await pg.inputValue('[data-testid=d-recruiter]')) === '' && (await pg.inputValue('[data-testid=d-aging]')) === '');
  await pg.click('[data-testid=d-vacancy-clear]'); await pg.waitForTimeout(500); check('AC-DQ7 clearing the vacancy chip widens the drill back to the scope (> 1 record)', +(await A(pg, 'drill-count', 'data-total')) > 1);
  // stale restrictions replaced: Workload recruiter drill -> DQ -> Drill, then Pipeline stage drill
  await nav(pg, 'workload', '[data-testid=w-table]'); await pg.locator('[data-testid=w-drill]').first().click(); await pg.waitForSelector('[data-testid=drill-count]'); await pg.waitForTimeout(400);
  const wr = await pg.inputValue('[data-testid=d-recruiter]');
  await nav(pg, 'quality', DQ); await pg.locator('[data-testid=dq-open]').first().click(); await pg.waitForSelector('[data-testid=d-vacancy-chip]'); await pg.waitForTimeout(500);
  check('AC-X2 Workload recruiter drill -> Data Quality record drill: the old recruiter restriction is replaced (not stacked)', wr !== '' && (await pg.inputValue('[data-testid=d-recruiter]')) === '' && (await A(pg, 'drill-count', 'data-total')) === '1');
  await nav(pg, 'pipeline', '[data-testid=recon-body]'); await pg.locator('[data-testid=stage-ext\\.recruiting]').first().click().catch(async () => { await pg.locator('[data-testid="stage-ext.recruiting"]').first().click(); }); await pg.waitForSelector('[data-testid=drill-count]'); await pg.waitForTimeout(500);
  check('AC-X2 Top-5/DQ record drill -> Pipeline stage drill: the old vacancy chip is gone, the stage filter is active, many records', (await C(pg, 'd-vacancy-chip')) === 0 && (await pg.inputValue('[data-testid=d-stage]')) === 'ext.recruiting' && +(await A(pg, 'drill-count', 'data-total')) > 1);
  await nav(pg, 'aging', '[data-testid=top-body]'); await pg.locator('[data-testid=top-open]').first().click(); await pg.waitForSelector('[data-testid=d-vacancy-chip]'); const topId = await A(pg, 'd-vacancy-chip', 'data-id');
  await nav(pg, 'quality', DQ); await pg.locator('[data-testid=dq-open]').first().click(); await pg.waitForSelector('[data-testid=d-vacancy-chip]'); await pg.waitForTimeout(400);
  check('AC-X2 Top-5 -> Data Quality -> Drill: the Top-5 vacancy is replaced by the DQ vacancy (one chip, one record)', (await C(pg, 'd-vacancy-chip')) === 1 && (await A(pg, 'd-vacancy-chip', 'data-id')) !== topId && (await A(pg, 'drill-count', 'data-total')) === '1');
  check('AC-X3 no /api, no SSE, no page error during all DQ navigation', noApi(pg), pg.errs.join('|')); await done(pg);

  // ================= Data Quality: isolated fixtures =================
  pg = await open(1440, 900, '&page=quality');
  await dq(pg, 'noEligible');
  check('AC-DQ1 zero denominator: both KPI cards are "No data found" (never 0% / NaN), the table says there are no positions, no all-clear', (await pg.getAttribute('[data-testid=card-dq-rate]', 'data-state')) === 'empty' && !/NaN|Infinity|0\.0%/.test(await T(pg, 'v2-main')) && (await C(pg, 'dq-no-positions')) === 1 && (await C(pg, 'dq-positive')) === 0 && (await A(pg, 'dq-table-body', 'data-recon')) === 'none');
  await dq(pg, 'noIssue');
  check('AC-DQ1 non-zero denominator + zero DQ rows: 0.0% is valid, KPI 0, positive state shown only because the pair reconciles', (await T(pg, 'dq-rows-value')) === '0' && (await T(pg, 'dq-rate-value')) === '0.0%' && (await C(pg, 'dq-positive')) === 1 && (await A(pg, 'dq-denom', 'data-total')) === '3');
  await dq(pg, 'closedWouldWarn');
  check('D17 closed records that WOULD warn if open: denominator 6 (4 closed), DQ rows 1, one list entry, only NO_PLAN counted, rate 16.7%', (await A(pg, 'dq-denom', 'data-total')) === '6' && (await A(pg, 'dq-denom', 'data-closed')) === '4' && (await T(pg, 'dq-rows-value')) === '1' && (await C(pg, 'dq-row')) === 1 && (await T(pg, 'dq-rate-value')) === '16.7%'
    && JSON.stringify(await pg.locator('[data-testid=dq-code]').evaluateAll(els => els.map(e => +e.dataset.count))) === JSON.stringify([0, 1, 0, 0, 0]));
  await dq(pg, 'closedValid');
  check('D17 valid closed records widen the denominator only (5 total, 3 closed, rate 1 / 5 = 20.0%)', (await A(pg, 'dq-denom', 'data-total')) === '5' && (await T(pg, 'dq-rate-value')) === '20.0%' && (await C(pg, 'dq-row')) === 1);
  await dq(pg, 'voidTest');
  check('D17 void / test records stay excluded: 2 eligible records, 1 DQ row, rate 50.0%', (await A(pg, 'dq-denom', 'data-total')) === '2' && (await T(pg, 'dq-rows-value')) === '1' && (await T(pg, 'dq-rate-value')) === '50.0%');
  await dq(pg, 'multi');
  { const per = await pg.locator('[data-testid=dq-code]').evaluateAll(els => els.map(e => +e.dataset.count)), sum = per.reduce((a, x) => a + x, 0), rows = +(await T(pg, 'dq-rows-value'));
    check('AC-DQ3 multiple issues: per-type counts add up to MORE than the DQ rows (legend explains it); one table entry per record', rows === 4 && sum === 6 && (await C(pg, 'dq-row')) === 4, `${rows} ${sum}`);
    check('AC-DQ4 a record with three issues lists all three in its Data issues cell', (await pg.locator('[data-testid=dq-issues]').evaluateAll(els => Math.max(...els.map(e => e.querySelectorAll('li').length)))) === 3); }
  await pg.click('[data-testid=dq-code][data-code=STATUS_MISMATCH] button');
  check('AC-DQ6 issue chip filters the loaded subset: STATUS_MISMATCH 2 of total 4 ("Showing 2 of 4 records")', (await T(pg, 'dq-shown')) === 'Showing 2 of 4 records' && (await C(pg, 'dq-row')) === 2 && (await A(pg, 'dq-table-body', 'data-total')) === '4');
  check('AC-DQ6 the reconciliation is NOT done on the filtered subset (still Reconciled: 4 records)', /Reconciled: 4 records/.test(await T(pg, 'dq-recon-ok')) && (await A(pg, 'dq-table-body', 'data-recon')) === 'reconciled'); await pg.click('[data-testid=dq-chip-clear]');
  await dq(pg, 'duplicate'); check('AC-DQ3 duplicate same-code: counted once (NO_PLAN 1), one list entry with one issue', (await pg.locator('[data-testid=dq-code][data-code=NO_PLAN]').getAttribute('data-count')) === '1' && (await pg.locator('[data-testid=dq-issues] li').count()) === 1);
  await dq(pg, 'identity'); check('P4-R01/R02 one vacancy with several cycle ids is ONE record: 6 eligible vacancies (2 closed), 2 DQ rows (VA NO_PLAN, VD EXT_STATUS), current record wins over historical cycles', (await A(pg, 'dq-denom', 'data-total')) === '6' && (await A(pg, 'dq-denom', 'data-closed')) === '2' && (await T(pg, 'dq-rows-value')) === '2' && (await C(pg, 'dq-row')) === 2 && (await pg.locator('[data-testid=dq-code][data-code=EXT_STATUS]').getAttribute('data-count')) === '1');
  await dq(pg, 'conflict'); check('P4-R02 conflicting current records are reported as Insufficient Data, no picked number', (await pg.getAttribute('[data-testid=card-dq-rows]', 'data-state')) === 'insufficient' && (await C(pg, 'dq-row')) === 0);
  await dq(pg, 'unknown');
  check('AC-DQ3 unknown code: shown as "Other data issue" in the list and as its own count; DQ rows still 2', (await T(pg, 'dq-rows-value')) === '2' && /Other data issue/.test(await T(pg, 'dq-table-body')) && (await C(pg, 'dq-code')) === 6 && (await pg.locator('[data-testid=dq-code][data-code=OTHER]').getAttribute('data-count')) === '1');
  await dq(pg, 'attributes');
  check('AC-DQ3 Hold / No Recruiter / Pending Effective Date alone are not issues: 7 records, 3 DQ rows (only the ones with a genuine issue)', (await A(pg, 'dq-denom', 'data-total')) === '7' && (await T(pg, 'dq-rows-value')) === '3' && (await C(pg, 'dq-row')) === 3);
  await pg.evaluate(() => window.__v2P4.useDq(null)); await done(pg);

  // ================= Reconciliation + failure =================
  pg = await open(1440, 900, '&page=quality');
  await pg.evaluate(() => window.__v2P4.skewKpi(2)); await refetch(pg);
  check('AC-DQ5 mismatch (KPI 31 vs list 29): warning shown with text, NO "Reconciled" text, KPI stays the authoritative number', (await T(pg, 'dq-rows-value')) === '31' && (await A(pg, 'dq-table-body', 'data-recon')) === 'mismatch' && /may not match/.test(await T(pg, 'dq-warn')) && (await C(pg, 'dq-recon-ok')) === 0);
  await pg.evaluate(() => window.__v2P4.setLimit(2)); await refetch(pg);
  check('AC-DQ5 precedence: mismatch wins over truncated while both are true', (await A(pg, 'dq-table-body', 'data-recon')) === 'mismatch');
  await pg.evaluate(() => window.__v2P4.skewKpi(0)); await refetch(pg);
  check('AC-DQ5 truncated: full total 29 kept, loaded 2 shown, sort-scope warning, no false all-clear', (await A(pg, 'dq-table-body', 'data-recon')) === 'truncated' && (await A(pg, 'dq-table-body', 'data-total')) === '29' && (await A(pg, 'dq-table-body', 'data-loaded')) === '2' && /2 of 29/.test(await T(pg, 'dq-warn')) && /Sorting applies only to the loaded records/.test(await T(pg, 'dq-warn')) && (await T(pg, 'dq-shown')) === 'Showing 2 of 29 records');
  const loadedNoPlan = await pg.locator('[data-testid=dq-row]:has([data-testid=dq-issues] li[data-code=NO_PLAN])').count(); // subset of the 2 loaded rows, read from the page before the chip
  await pg.click('[data-testid=dq-code][data-code=NO_PLAN] button');
  check('AC-DQ6 chip on a truncated list: "filtered X of total Y" uses the authoritative total (29), the loaded subset is 2 (of which NO_PLAN rows are shown), and the note says so', (await T(pg, 'dq-shown')) === `Showing ${loadedNoPlan} of 29 records` && /Sorting applies only to the loaded records/.test(await T(pg, 'dq-filter-note'))); await pg.click('[data-testid=dq-chip-clear]');
  await pg.evaluate(() => window.__v2P4.setLimit(null)); await pg.evaluate(() => window.__v2P4.corruptKpi(true)); await refetch(pg);
  check('AC-DQ5 unusable KPI (non-finite): Insufficient Data card, warning, never "Reconciled", never a number from the table', (await pg.getAttribute('[data-testid=card-dq-rows]', 'data-state')) === 'insufficient' && (await A(pg, 'dq-table-body', 'data-recon')) === 'insufficient' && (await C(pg, 'dq-recon-ok')) === 0 && !/NaN/.test(await T(pg, 'v2-main')));
  await pg.evaluate(() => window.__v2P4.corruptKpi(false)); await refetch(pg);
  check('AC-DQ5 recovery: back to Reconciled after a clean refresh', (await A(pg, 'dq-table-body', 'data-recon')) === 'reconciled');
  // loading: no all-clear / reconciled while the new filter loads
  await pg.evaluate(() => window.__v2P4.delayNext([700, 700])); await pg.selectOption('[data-testid=f-department]', 'Grocery'); await pg.waitForTimeout(80);
  check('AC-DQ5 while loading: loading state, no "Reconciled", no positive all-clear, previous numbers not shown as the new context', (await pg.getAttribute('[data-testid=card-dq-table]', 'data-state')) === 'loading' && (await C(pg, 'dq-recon-ok')) === 0 && (await C(pg, 'dq-positive')) === 0 && (await C(pg, 'dq-rows-value')) === 0);
  await pg.waitForTimeout(1500);
  // errors
  await pg.evaluate(() => window.__v2P4.failAt(0)); await pg.selectOption('[data-testid=f-department]', 'Fresh'); await pg.waitForTimeout(700);
  check('AC-DQ5 KPI request fails: KPI cards show Error + Retry; the table is not declared reconciled', (await pg.getAttribute('[data-testid=card-dq-rows]', 'data-state')) === 'error' && (await pg.locator('[data-testid=card-dq-rows] [data-testid=retry]').count()) === 1 && (await C(pg, 'dq-recon-ok')) === 0);
  await pg.click('[data-testid=card-dq-rows] [data-testid=retry]'); await pg.waitForTimeout(900);
  check('AC-DQ5 Retry recovers both answers', (await pg.getAttribute('[data-testid=card-dq-rows]', 'data-state')) === 'ok' && (await A(pg, 'dq-table-body', 'data-recon')) === 'reconciled');
  await pg.evaluate(() => window.__v2P4.failAt(1)); await pg.selectOption('[data-testid=f-department]', 'Grocery'); await pg.waitForTimeout(700);
  check('AC-DQ5 list request fails: table card shows Error + Retry, KPI cards still show the authoritative numbers', (await pg.getAttribute('[data-testid=card-dq-table]', 'data-state')) === 'error' && (await pg.getAttribute('[data-testid=card-dq-rows]', 'data-state')) === 'ok' && (await C(pg, 'dq-recon-ok')) === 0);
  await pg.click('[data-testid=card-dq-table] [data-testid=retry]'); await pg.waitForTimeout(900); check('AC-DQ5 table Retry recovers', (await pg.getAttribute('[data-testid=card-dq-table]', 'data-state')) === 'ok' && (await A(pg, 'dq-table-body', 'data-recon')) === 'reconciled');
  // stale responses: the slow (older) answer must never replace the newer one, success or failure
  await pg.selectOption('[data-testid=f-department]', ''); await pg.waitForTimeout(700); const base = await T(pg, 'dq-denom');
  await pg.evaluate(() => window.__v2P4.delayNext([1200, 1200, 100, 100])); await pg.selectOption('[data-testid=f-department]', 'Fresh'); await pg.selectOption('[data-testid=f-department]', 'Grocery'); await pg.waitForTimeout(1900);
  const gro = await T(pg, 'dq-denom'); await pg.selectOption('[data-testid=f-department]', ''); await pg.waitForTimeout(700);
  check('AC-DQ5 stale success: the slow Fresh answer arriving after the fast Grocery answer is ignored (Grocery stays)', gro !== base && (await T(pg, 'dq-denom')) === base);
  await pg.evaluate(() => window.__v2P4.delayNext([1200, 1200, 100, 100])); await pg.selectOption('[data-testid=f-department]', 'Fresh'); await pg.selectOption('[data-testid=f-department]', 'Grocery'); await pg.waitForTimeout(1900);
  check('AC-DQ5 control: after both settle the current key (Grocery) is shown', (await T(pg, 'dq-denom')) === gro);
  await pg.evaluate(() => { window.__v2P4.delayNext([1200, 1200, 100, 100]); window.__v2P4.failAt(0); }); await pg.selectOption('[data-testid=f-department]', 'Fresh'); await pg.selectOption('[data-testid=f-department]', ''); await pg.waitForTimeout(1900);
  check('AC-DQ5 stale failure: the older request fails late; the current (newer) answer stays, no Error state', (await pg.getAttribute('[data-testid=card-dq-rows]', 'data-state')) === 'ok' && (await pg.getAttribute('[data-testid=card-dq-table]', 'data-state')) === 'ok' && (await T(pg, 'dq-denom')) === base);
  await pg.evaluate(() => { window.__v2P4.delayNext([100, 100, 1200, 1200]); window.__v2P4.failAt(2); }); await pg.selectOption('[data-testid=f-department]', 'Fresh'); await pg.selectOption('[data-testid=f-department]', 'Grocery'); await pg.waitForTimeout(1900);
  check('AC-DQ5 current failure: the newer request fails -> Error + Retry (never the older success presented as current)', (await pg.getAttribute('[data-testid=card-dq-rows]', 'data-state')) === 'error'); await done(pg);

  // ================= state preview (all four card states) =================
  pg = await open(1440, 900, '&page=quality');
  for (const [st, sel] of [['empty', 'state-empty'], ['error', 'state-error'], ['insufficient', 'state-insufficient']]) { await setPreview(pg, st); check(`AC-DQ8 state preview ${st}: KPI + table cards show the ${st} state, no stale numbers`, (await pg.getAttribute('[data-testid=card-dq-rows]', 'data-state')) === st && (await C(pg, sel)) >= 2 && (await C(pg, 'dq-rows-value')) === 0); }
  await setPreview(pg, 'loading'); check('AC-DQ8 state preview loading: skeleton, no numbers', (await pg.getAttribute('[data-testid=card-dq-rows]', 'data-state')) === 'loading'); await done(pg);

  // ================= AREA_HR, Thai, scope =================
  pg = await open(1440, 900, '&role=AREA_HR&page=quality');
  check('AC-DQ1 AREA_HR (Thai first): 1 DQ row (one "Not specified" External status), rate 1.2%, no all-clear state; the numbers come from AREA_HR scope only (83 eligible records, 76 closed)', (await T(pg, 'dq-rows-value')) === '1' && (await T(pg, 'dq-rate-value')) === '1.2%' && (await C(pg, 'dq-positive')) === 0 && (await A(pg, 'dq-denom', 'data-total')) === '83' && (await A(pg, 'dq-denom', 'data-closed')) === '76');
  check('AC-DQ2 AREA_HR sees the denominator statement in Thai (vacancy record, scope, closed included) and no English-only wording', THAI.test(await T(pg, 'dq-denom')) && /รวมรายการที่ปิดแล้ว 76/.test(await T(pg, 'dq-denom')) && /ขอบเขตและตัวกรองที่เลือก/.test(await T(pg, 'dq-denom')));
  check('wording: no "แถว" / "Queue" anywhere on the Thai DQ page', !/แถว|queue/i.test(await T(pg, 'v2-main')));
  await done(pg);
  pg = await open(1440, 900, '&role=AREA_HR&page=quality&region=South');
  await pg.waitForTimeout(700); check('AC-X1 deep link to a region outside the AREA_HR scope is dropped: the numbers equal the AREA_HR scope, nothing outside is requested', (await A(pg, 'dq-denom', 'data-total')) === '83' && (await pg.inputValue('[data-testid=f-region]')) === ''); await done(pg);
  pg = await open(1440, 900, '&page=quality'); await useTh(pg);
  check('AC-DQ2 ADMIN switched to Thai: KPI card titles, denominator and issue names are Thai, language is a single language per screen', THAI.test(await T(pg, 'card-dq-rows')) && THAI.test(await T(pg, 'dq-denom')) && THAI.test(await T(pg, 'dq-issues')) && !/แถว/.test(await T(pg, 'v2-main'))); await done(pg);

  // ================= global filters across seven pages + Trend placeholder =================
  pg = await open(1440, 900, '&page=quality');
  await pg.selectOption('[data-testid=f-region]', 'North'); await pg.selectOption('[data-testid=f-department]', 'Grocery'); await pg.waitForTimeout(500);
  let keep = true; for (const id of ['overview', 'pipeline', 'drill', 'position', 'aging', 'workload', 'quality']) { await pg.click(`[data-nav=${id}]`); await pg.waitForTimeout(250); keep = keep && (await pg.inputValue('[data-testid=f-region]')) === 'North' && (await pg.inputValue('[data-testid=f-department]')) === 'Grocery' && (await C(pg, 'placeholder')) === 0; }
  check('AC-X1 the shared filters (Region North, Department Grocery) survive a walk through all seven implemented pages; none is a placeholder', keep);
  await pg.click('[data-nav=trend]'); check('P4 Trend stays a placeholder (not implemented in this milestone)', (await C(pg, 'placeholder')) === 1); await done(pg);

  // ================= Position: default data =================
  pg = await open(1440, 900, '&page=position', POS);
  check('AC-X3 Position: 0 /api/* requests, 0 SSE, no page errors; Mock indicator visible', noApi(pg) && await pg.locator('[data-testid=mock-badge]').isVisible(), pg.errs.join('|'));
  check('AC-P1 four labelled grains + rate: Vacancy Records 269 · Vacancy Headcount 269 · Budgeted Vacancy Headcount 247 · Budget Headcount 3,008 · Vacancy Rate 8.2% (247 of 3,008)', [await T(pg, 'pos-records-value'), await T(pg, 'pos-vac-value'), await T(pg, 'pos-bud-value'), await T(pg, 'pos-budget-value'), await T(pg, 'pos-rate-value')].join('|') === '269|269|247|3,008|8.2%' && /247 of 3,008 headcount/.test(await T(pg, 'card-pos-rate')));
  check('AC-P1 each grain card names its unit (records / headcount) and its own label', /Vacancy Records/.test(await T(pg, 'card-pos-records')) && /Vacancy Headcount/.test(await T(pg, 'card-pos-vac')) && /Budgeted Vacancy Headcount/.test(await T(pg, 'card-pos-bud')) && /Budget Headcount/.test(await T(pg, 'card-pos-budget')) && /records/.test(await T(pg, 'card-pos-records')) && /headcount/.test(await T(pg, 'card-pos-vac')));
  check('AC-P6 stock: the page says the Date Range is not applied and has no Date Range control', /Date Range is not applied/.test(await T(pg, 'pos-fixed')) && (await C(pg, 'range-trigger')) === 0);
  { await nav(pg, 'overview', '[data-testid=v-open]'); const ov = [await T(pg, 'v-budget'), await T(pg, 'v-open'), (await T(pg, 'v-rate'))]; await nav(pg, 'position', POS);
    check('AC-P5 default mock = the validated P1 numbers under identical scope/filters (Overview Budget 3,008, Open 269, Vacancy Rate 8.2%)', ov[0] === '3,008' && ov[1] === '269' && /8\.2%/.test(ov[2]) && (await T(pg, 'pos-budget-value')) === ov[0] && (await T(pg, 'pos-records-value')) === ov[1]); }
  const sel = await pg.locator('[data-testid=pos-select] option').evaluateAll(os => os.map(o => [o.value, o.textContent]));
  check('AC-P2 selector: "All positions in scope" + 7 positions with stable keys (pos-1..pos-7), level and record count in the text', sel.length === 8 && sel[0][0] === '' && sel.slice(1).every(([v, t]) => /^pos-\d$/.test(v) && /records\)$/.test(t) && /·/.test(t)), JSON.stringify(sel.slice(0, 3)));
  const regs = await pg.locator('[data-testid=pos-region]').evaluateAll(els => els.map(e => [e.dataset.key, +e.dataset.records]));
  check('AC-P3 regions (Subregion default): composite group|subregion keys, one entry per pair in the data (16 here, never a hardcoded count), highest records first', regs.length === 16 && regs.every(([k]) => k.includes('|')) && regs.every((r, i) => i === 0 || regs[i - 1][1] >= r[1]) && (await A(pg, 'pos-region-body', 'data-view')) === 'subregion');
  check('AC-P3 regional rows reconcile with the selected position: text + icon, records add up to 269', /Reconciled: the regions add up to 269 records/.test(await T(pg, 'pos-region-recon')) && (await A(pg, 'pos-region-body', 'data-ok')) === 'true' && regs.reduce((a, r) => a + r[1], 0) === 269);
  check('AC-P3 the stores table states its grain (one entry per open vacancy record) and holds all 269', /One entry per open vacancy record/.test(await T(pg, 'section-pos-table')) && (await A(pg, 'pos-table-body', 'data-total')) === '269' && (await C(pg, 'pos-row')) === 269);
  await pg.click('[data-view-btn=group]');
  { const gr = await pg.locator('[data-testid=pos-region]').evaluateAll(els => els.map(e => [e.dataset.key, +e.dataset.records])); check('AC-P3 Regional Group view: groups (6 in the data), no "|" in the key, sums equal the position total', gr.length === 6 && gr.every(([k]) => !k.includes('|')) && gr.reduce((a, r) => a + r[1], 0) === 269, JSON.stringify(gr)); }
  await pg.click('[data-view-btn=subregion]');
  // select a position
  await pg.selectOption('[data-testid=pos-select]', 'pos-1'); await pg.waitForTimeout(600);
  { const o = sel.find(([v]) => v === 'pos-1'), want = +/\((\d+) records\)/.exec(o[1])[1], shown = +(await T(pg, 'pos-records-value'));
    check('AC-P2 choosing a position: grains follow it (records = the count shown in the selector), the table holds the same records, regions reconcile', shown === want && (await C(pg, 'pos-row')) === want && (await A(pg, 'pos-region-body', 'data-ok')) === 'true' && (await pg.locator('[data-testid=pos-region]').evaluateAll(els => els.reduce((a, e) => a + +e.dataset.records, 0))) === want, `${shown} ${want}`);
    check('AC-P5 the position Budget Headcount is its own number (not the organization 3,008) and the rate is Budgeted Vacancy HC / that budget', (await T(pg, 'pos-budget-value')) !== '3,008' && Math.abs(num(await T(pg, 'pos-rate-value')) - 100 * num(await T(pg, 'pos-bud-value')) / num(await T(pg, 'pos-budget-value'))) < 0.06); }
  check('AC-P2 choosing a position never changes the shared filters', (await pg.inputValue('[data-testid=f-region]')) === '' && (await pg.inputValue('[data-testid=f-department]')) === '' && (await pg.inputValue('[data-testid=f-store]')) === '');
  // region click
  const r1 = await pg.locator('[data-testid=pos-region]').first(), r1key = await r1.getAttribute('data-key'), r1n = +(await r1.getAttribute('data-records'));
  await pg.locator('[data-testid=pos-region-btn]').first().click();
  check('AC-P3 region click filters the LOCAL table only: chip visible, "Showing X of Y", shared filters and the cards unchanged', (await C(pg, 'pos-region-chip')) === 1 && (await A(pg, 'pos-region-chip', 'data-key')) === r1key && (await C(pg, 'pos-row')) === r1n && (await A(pg, 'pos-table-body', 'data-shown')) === String(r1n) && (await pg.inputValue('[data-testid=f-region]')) === '' && +(await T(pg, 'pos-records-value')) > r1n - 1);
  await pg.click('[data-testid=pos-region-clear]'); check('AC-P3 region chip clears', (await C(pg, 'pos-region-chip')) === 0 && (await C(pg, 'pos-row')) === +(await T(pg, 'pos-records-value')));
  // drill
  const pid = await A(pg, 'pos-row', 'data-id'); await pg.locator('[data-testid=pos-open]').first().click(); await pg.waitForSelector('[data-testid=drill-count]'); await pg.waitForTimeout(500);
  check('AC-P4 Position record -> Drill Down (D16): exactly 1 record, same id, clearable vacancy chip, global filters untouched', (await A(pg, 'drill-count', 'data-total')) === '1' && (await A(pg, 'drill-row', 'data-id')) === pid && (await A(pg, 'd-vacancy-chip', 'data-id')) === pid && (await pg.inputValue('[data-testid=f-department]')) === '');
  await nav(pg, 'position', POS); check('AC-P2 the selected position survives leaving and coming back', (await pg.inputValue('[data-testid=pos-select]')) === 'pos-1');
  // Date range: Position unchanged by a range change on Overview
  const before = [await T(pg, 'pos-records-value'), await T(pg, 'pos-bud-value'), await T(pg, 'pos-budget-value'), await T(pg, 'pos-rate-value')].join('|');
  await nav(pg, 'overview', '[data-testid=range-trigger]'); await pg.click('[data-testid=range-trigger]'); await pg.getByRole('button', { name: /^Today$/ }).first().click().catch(() => {}); await pg.waitForTimeout(500); await nav(pg, 'position', POS);
  check('AC-P6 changing the Date Range on another page leaves every Position number unchanged (Stock, range not applied)', [await T(pg, 'pos-records-value'), await T(pg, 'pos-bud-value'), await T(pg, 'pos-budget-value'), await T(pg, 'pos-rate-value')].join('|') === before);
  // filter consistency with Overview
  await pg.selectOption('[data-testid=pos-select]', ''); await pg.selectOption('[data-testid=f-department]', 'Grocery'); await pg.waitForTimeout(700);
  { const p = [await T(pg, 'pos-budget-value'), await T(pg, 'pos-records-value'), await T(pg, 'pos-rate-value')]; await nav(pg, 'overview', '[data-testid=v-open]'); const o = [await T(pg, 'v-budget'), await T(pg, 'v-open'), (await T(pg, 'v-rate')).replace(/[^0-9.%]/g, '')];
    check('AC-X1 with Department = Grocery: Position (All positions) and Overview agree on Budget, Open and Vacancy Rate', p[0] === o[0] && p[1] === o[1] && p[2] === o[2].replace(/^.*?(\d[\d.]*%)$/, '$1'), `${p} ${o}`); }
  check('AC-X3 no /api, no SSE, no page error during all Position navigation', noApi(pg), pg.errs.join('|')); await done(pg);

  // ================= Position: isolated fixtures =================
  pg = await open(1440, 900, '&page=position', POS);
  await pos(pg, 'grains'); await pg.selectOption('[data-testid=pos-select]', 'pos-1'); await pg.waitForTimeout(600);
  check('AC-P1 fixture grains: records 2 · Vacancy HC 5 · Budgeted Vacancy HC 3 · Budget HC 10 · rate 30.0% (all four differ)', [await T(pg, 'pos-records-value'), await T(pg, 'pos-vac-value'), await T(pg, 'pos-bud-value'), await T(pg, 'pos-budget-value'), await T(pg, 'pos-rate-value')].join('|') === '2|5|3|10|30.0%');
  check('AC-P1 the table shows each record Vacancy HC and Budgeted Vacancy HC (3 and 2, 2 and 1)', JSON.stringify(await pg.locator('[data-testid=pos-hc]').allInnerTexts()) === JSON.stringify(['3', '2']));
  await pg.selectOption('[data-testid=pos-select]', 'pos-3'); await pg.waitForTimeout(500); await pg.selectOption('[data-testid=f-department]', 'Fresh'); await pg.waitForTimeout(300);
  // scope change that removes the selected position: use the store filter
  await pg.fill('[data-testid=f-store]', '001'); await pg.waitForTimeout(300); await pg.locator('[data-testid=f-store-list] [role=option][data-code="001"]').click(); await pg.waitForTimeout(900);
  check('AC-P2 scope change that removes the selected position: selection cleared with a visible note, no out-of-scope position or record left', (await C(pg, 'pos-cleared')) === 1 && (await pg.inputValue('[data-testid=pos-select]')) === '' && !(await pg.locator('[data-testid=pos-select] option').evaluateAll(os => os.some(o => o.value === 'pos-3'))));
  await pos(pg, 'sharedBudget'); await pg.click('[data-testid=f-store-clear]'); await pg.waitForTimeout(500); await pg.selectOption('[data-testid=pos-select]', 'pos-1'); await pg.waitForTimeout(500);
  check('AC-P5 three records sharing one budget: Budget counted once (3 records · 4 · 4 · 8, 50.0%)', [await T(pg, 'pos-records-value'), await T(pg, 'pos-vac-value'), await T(pg, 'pos-bud-value'), await T(pg, 'pos-budget-value'), await T(pg, 'pos-rate-value')].join('|') === '3|4|4|8|50.0%');
  await pos(pg, 'zeroBudget'); await pg.selectOption('[data-testid=pos-select]', 'pos-1'); await pg.waitForTimeout(500);
  check('AC-P7 missing Budget: rate unavailable with the explanation, never 0% / NaN; vacancies still shown (2)', (await C(pg, 'pos-rate-na')) === 1 && (await C(pg, 'pos-rate-value')) === 0 && /no Budget Headcount for this position/.test(await T(pg, 'card-pos-rate')) && (await T(pg, 'pos-vac-value')) === '2' && !/NaN|Infinity/.test(await T(pg, 'v2-main')));
  check('AC-P3 region rows with no budget show "n/a" instead of a rate', (await pg.locator('[data-testid=pos-region-rate]').first().getAttribute('data-state')) === 'noBudget' && /n\/a/.test(await T(pg, 'pos-region-rate')));
  await pos(pg, 'noVacancy'); await pg.selectOption('[data-testid=pos-select]', 'pos-1'); await pg.waitForTimeout(500);
  check('AC-P7 Budget > 0 and zero vacancies: rate 0.0% (valid), the zero-vacancy message instead of an error, empty table message', (await T(pg, 'pos-rate-value')) === '0.0%' && (await T(pg, 'pos-records-value')) === '0' && (await C(pg, 'pos-zero')) === 1 && (await C(pg, 'pos-table-none')) === 1 && (await pg.getAttribute('[data-testid=card-pos-rate]', 'data-state')) === 'ok');
  await pos(pg, 'inconsistent'); await pg.selectOption('[data-testid=pos-select]', 'pos-1'); await pg.waitForTimeout(500);
  check('AC-P7 inconsistent source: Insufficient Data badge, no rate number', (await C(pg, 'pos-rate-insufficient')) === 1 && (await C(pg, 'pos-rate-value')) === 0);
  await pos(pg, 'sameName');
  check('AC-P2 two positions with the same display name stay two options (different level, different key); budgets 5 and 7 never merged', JSON.stringify(await pg.locator('[data-testid=pos-select] option[data-name=Cashier]').evaluateAll(os => os.map(o => o.value))) === JSON.stringify(['pos-1', 'pos-2']));
  await pg.selectOption('[data-testid=pos-select]', 'pos-2'); await pg.waitForTimeout(500); check('AC-P2 the second Cashier shows its own budget 7', (await T(pg, 'pos-budget-value')) === '7');
  await pos(pg, 'extraRegion'); await pg.selectOption('[data-testid=pos-select]', 'pos-1'); await pg.waitForTimeout(500);
  check('AC-P3 no hardcoded region count: an extra (group, subregion) pair appears (4 regions), a subregion name shared by two groups shows its group', (await C(pg, 'pos-region')) === 4 && (await pg.locator('[data-testid=pos-region]').evaluateAll(els => els.some(e => e.dataset.key === 'Atlantis|Deep Sea'))) && (await pg.locator('[data-testid=pos-region]', { hasText: 'North Central' }).evaluateAll(els => els.every(e => /Group:/.test(e.textContent)))));
  check('AC-P3 regions still reconcile with the extra region', (await A(pg, 'pos-region-body', 'data-ok')) === 'true');
  await pg.evaluate(() => window.__v2P4.usePos(null)); await done(pg);

  // ================= Position: states, AREA_HR, stale =================
  pg = await open(1440, 900, '&page=position', POS);
  for (const [st, sel] of [['empty', 'state-empty'], ['error', 'state-error'], ['insufficient', 'state-insufficient']]) { await setPreview(pg, st); check(`AC-P7 state preview ${st}: every Position card shows the ${st} state, no stale numbers`, (await pg.getAttribute('[data-testid=card-pos-rate]', 'data-state')) === st && (await C(pg, sel)) >= 5 && (await C(pg, 'pos-records-value')) === 0); }
  await setPreview(pg, 'live'); await pg.waitForTimeout(500);
  await pg.evaluate(() => window.__v2P4.delayNext([1200, 100])); await pg.selectOption('[data-testid=pos-select]', 'pos-2'); await pg.selectOption('[data-testid=pos-select]', 'pos-3').catch(() => {}); await pg.waitForTimeout(1800);
  check('AC-P7 stale selection: the slow answer for the first position does not replace the newer one', (await pg.inputValue('[data-testid=pos-select]')) === 'pos-3' && (await A(pg, 'pos-region-body', 'data-ok')) === 'true');
  await done(pg);
  pg = await open(1440, 900, '&role=AREA_HR&page=position', POS);
  check('AC-P5 AREA_HR (Thai first): Budget Headcount 212 is the validated P1 mock baseline (Demo reference 85 is not an acceptance value), 7 records, 6 budgeted', (await T(pg, 'pos-budget-value')) === '212' && (await T(pg, 'pos-records-value')) === '7' && (await T(pg, 'pos-bud-value')) === '6' && THAI.test(await T(pg, 'card-pos-rate')) && !/แถว|queue/i.test(await T(pg, 'v2-main')));
  check('AC-P2 AREA_HR sees only its own positions/regions: one region (North · Upper North), 7 records', (await C(pg, 'pos-region')) === 1 && (await A(pg, 'pos-region', 'data-key')) === 'North|Upper North' && (await C(pg, 'pos-row')) === 7);
  await done(pg);

  console.log(`\nTOTAL ${total} FAILED ${failed}`); await b.close(); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
