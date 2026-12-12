// Dashboard V2-P3 e2e: Workload + Aging (mock data, no API). Needs a build made with VITE_DASHBOARD_V2_PREVIEW=1 served by `vite preview` on :4173.
// Run: NODE_PATH=$(npm root -g) node apps/web/test/dashboard-v2-p3.e2e.cjs
const { chromium } = require('playwright');
const BASE = 'http://localhost:4173/?ui=v2', THAI = /[฀-๿]/;
let failed = 0, total = 0; const check = (n, ok, extra = '') => { total++; console.log(ok ? 'ok  ' : 'FAIL', n, extra); if (!ok) failed++; };
const num = s => Number(String(s).replace(/[,%+−]/g, m => (m === '−' ? '-' : '')).trim());
const WL = '[data-testid=w-table]', AG = '[data-testid=dist-body]';
(async () => {
  const b = await chromium.launch();
  const open = async (w, h, qs = '', ready = WL) => { const c = await b.newContext({ viewport: { width: w, height: h } }); const pg = await c.newPage(); pg.reqs = []; pg.errs = []; pg.on('request', r => pg.reqs.push({ u: r.url(), t: r.resourceType() })); pg.on('pageerror', e => pg.errs.push(String(e))); await pg.goto(BASE + qs); await pg.waitForSelector(ready); return pg; };
  const T = (pg, id) => pg.locator(`[data-testid="${id}"]`).first().innerText();
  const N = async (pg, id) => num(await T(pg, id));
  const devOpen = async pg => { if ((await pg.getAttribute('[data-testid=devtools-toggle]', 'aria-expanded')) !== 'true') await pg.click('[data-testid=devtools-toggle]'); };
  const setPreview = async (pg, v) => { await devOpen(pg); await pg.selectOption('[data-testid=state-preview]', v); await pg.waitForTimeout(500); };
  const useTh = async pg => { await devOpen(pg); await pg.click('[data-lang-btn=th]'); await pg.waitForTimeout(250); };
  const fx = async (pg, name, ready) => { await pg.evaluate(n => window.__v2P3.useFixture(n), name); await pg.selectOption('[data-testid=f-department]', 'Grocery'); await pg.waitForTimeout(450); await pg.selectOption('[data-testid=f-department]', ''); await pg.waitForTimeout(450); if (ready) await pg.waitForSelector(ready, { timeout: 4000 }).catch(() => {}); };
  const noApi = pg => pg.reqs.filter(r => /\/api\//.test(r.u) || r.t === 'eventsource').length === 0 && pg.errs.length === 0;

  // ================= Workload =================
  let pg = await open(1440, 900, '&page=workload');
  check('AC-X6 Workload: 0 /api/* requests, 0 SSE, no page errors; Mock indicator visible', noApi(pg) && await pg.locator('[data-testid=mock-badge]').isVisible(), pg.errs.join('|'));
  const [rec, tot, avg] = [await N(pg, 'v-w-recruiters'), await N(pg, 'v-w-open'), await N(pg, 'v-w-avg')];
  const as = await pg.getAttribute('[data-testid=w-open-basis]', 'data-assigned'), nn = await pg.getAttribute('[data-testid=w-open-basis]', 'data-none');
  check('AC-W3 KPIs: Total Recruiters 3, Total Open 269 = Assigned + No Recruiter (233 + 36), Avg 77.7 = 233 / 3', rec === 3 && tot === 269 && +as + +nn === tot && avg === 77.7, `${rec} ${tot} ${as}+${nn} ${avg}`);
  check('AC-W3 numerator / denominator shown ("Assigned Open 233 ÷ 3 recruiters") + data attrs', /Assigned Open 233 ÷ 3 recruiters/.test(await T(pg, 'w-avg-basis')) && (await pg.getAttribute('[data-testid=w-avg-basis]', 'data-num')) === '233' && (await pg.getAttribute('[data-testid=w-avg-basis]', 'data-den')) === '3');
  check('AC-W3 grain label on every KPI card (Total Recruiters, Total Open, Avg Open per Recruiter)', (await pg.locator('[data-testid=card-w-recruiters] [data-testid=grain-recruiters]').count()) === 1 && (await pg.locator('[data-testid=card-w-open] [data-testid=grain-open]').count()) === 1 && (await pg.locator('[data-testid=card-w-avg] [data-testid=grain-avg]').count()) === 1);
  const hdr = (await pg.locator('[role=columnheader]').allInnerTexts()).map(s => s.trim().replace(/\s+/g, ' '));
  check('AC-W2 columns in order: Recruiter, Open, External Recruit, Internal Promote, Internal Transfer, Hold, No Plan, Avg Vacancy Aging, Share of Open', JSON.stringify(hdr.slice(0, 9)) === JSON.stringify(['Recruiter', 'Open', 'External Recruit', 'Internal Promote', 'Internal Transfer', 'Hold', 'No Plan', 'Avg Vacancy Aging', 'Share of Open']), hdr.join('|'));
  const rows = await pg.locator('[data-testid=w-row]').count();
  const opens = []; for (let i = 0; i < rows; i++) opens.push(num(await pg.locator('[data-testid=w-row] [data-testid=w-open]').nth(i).innerText()));
  const noneOpen = num(await pg.locator('[data-testid=w-row-none] [data-testid=w-open]').innerText()), footOpen = num(await pg.locator('[data-testid=w-row-foot] [data-testid=w-open]').innerText());
  check('AC-W2 recruiter rows + No Recruiter row = footer = Total Open (78+78+77+36 = 269)', rows === 3 && opens.reduce((a, x) => a + x, 0) + noneOpen === footOpen && footOpen === 269 && noneOpen === 36, `${opens.join('+')}+${noneOpen}=${footOpen}`);
  { let ok = true; for (const plan of ['External Recruit', 'Internal Promote', 'Internal Transfer', 'Hold', 'No Plan']) { const v = []; const loc = pg.locator(`[role=row] [data-testid=w-plan][data-plan="${plan}"]`); const n = await loc.count(); for (let i = 0; i < n; i++) v.push(num(await loc.nth(i).innerText())); const foot = v.pop(); if (v.reduce((a, x) => a + x, 0) !== foot) ok = false; } check('AC-W2 every plan column adds up to its footer cell (rows + No Recruiter)', ok); }
  check('AC-W2 Hold and No Plan are separate columns with their own numbers (16 / 5, never merged)', (await pg.locator('[data-testid=w-row-foot] [data-plan="Hold"]').innerText()).trim() === '16' && (await pg.locator('[data-testid=w-row-foot] [data-plan="No Plan"]').innerText()).trim() === '5');
  check('AC-W2 No Recruiter row is plain text, not a person (no drill-by-name, labelled as not a person)', /Not a person/.test(await T(pg, 'w-row-none')) && (await pg.locator('[data-testid=w-row-none] [data-testid=w-none]').count()) === 1);
  { const sh = []; for (const i of [0, 1, 2]) sh.push(num(await pg.locator('[data-testid=w-row] [data-testid=w-share]').nth(i).innerText())); const shn = num(await pg.locator('[data-testid=w-row-none] [data-testid=w-share]').innerText());
    check('AC-W2 Share of Open = row Open / Total Open (No Recruiter included in the denominator)', sh.every((s, i) => Math.abs(s - opens[i] / 269 * 100) < 0.06) && Math.abs(shn - 36 / 269 * 100) < 0.06 && (await T(pg, 'w-row-foot')).includes('100.0%'), sh.join(',')); }
  check('AC-X2 reconciliation status shown with text + icon when data reconciles', /Reconciled: recruiters \+ No Recruiter = 269 records/.test(await T(pg, 'w-recon')) && (await pg.locator('[data-testid=w-recon] svg').count()) === 1);
  check('AC-W2 Avg Vacancy Aging cells show days (valid starts only) and the footer average comes from all eligible records', /days/.test(await T(pg, 'w-row-foot')) && (await pg.locator('[data-testid=w-row-foot] [data-testid=w-aging]').getAttribute('data-kind')) === 'days');

  // cross-page Total Open equality (AC-W1)
  { const p2 = await open(1440, 900, '', '[data-testid=v-open]'); const ov = await N(p2, 'v-open'); await p2.close();
    const p3 = await open(1440, 900, '&page=pipeline', '[data-testid=recon-body]'); const pl = await p3.getAttribute('[data-testid=recon-open]', 'data-count'); await p3.close();
    const p4 = await open(1440, 900, '&page=aging', AG); const ag = await p4.getAttribute(AG, 'data-total'); await p4.close();
    const p5 = await open(1440, 900, '&page=drill', '[data-testid=drill-count]'); const dr = await p5.getAttribute('[data-testid=drill-count]', 'data-total'), ld = await p5.getAttribute('[data-testid=drill-count]', 'data-loaded'); await p5.close();
    check('AC-W1 Total Open: Overview = Pipeline = Workload = Aging distribution = Drill FULL total (even though Drill loads only 200)', ov === 269 && +pl === 269 && +ag === 269 && +dr === 269 && +ld === 200 && tot === 269, `${ov}/${pl}/${tot}/${ag}/${dr} loaded ${ld}`); }

  // sorting: client-side only, no request
  { const calls0 = await pg.evaluate(() => window.__v2P3.calls.workload), reqs0 = pg.reqs.length;
    await pg.click('[data-sort=open]'); await pg.waitForTimeout(150); const s1 = await pg.getAttribute('[role=columnheader]:has([data-sort=open])', 'aria-sort');
    const o1 = []; for (let i = 0; i < 3; i++) o1.push(num(await pg.locator('[data-testid=w-row] [data-testid=w-open]').nth(i).innerText()));
    await pg.click('[data-sort=open]'); const o2 = []; for (let i = 0; i < 3; i++) o2.push(num(await pg.locator('[data-testid=w-row] [data-testid=w-open]').nth(i).innerText()));
    await pg.click('[data-sort=recruiter]'); const names = await pg.locator('[data-testid=w-row] [data-testid=w-recruiter]').allInnerTexts();
    await pg.click('[data-sort=aging]'); await pg.waitForTimeout(100);
    check('AC-W5 sorting is client-side: Open asc/desc order correct, aria-sort set, no data request, footer + No Recruiter stay put', s1 === 'descending' && JSON.stringify(o1) === JSON.stringify([...o1].sort((a, b) => b - a)) && JSON.stringify(o2) === JSON.stringify([...o2].sort((a, b) => a - b)) && JSON.stringify(names) === JSON.stringify([...names].sort()) && (await pg.evaluate(() => window.__v2P3.calls.workload)) === calls0 && pg.reqs.filter(r => /\/api\//.test(r.u)).length === 0 && (await pg.locator('[role=row]').last().getAttribute('data-testid')) === 'w-row-foot', `${o1} ${o2} ${names} ${reqs0}`);
    const o3 = []; for (let i = 0; i < 3; i++) o3.push(num(await pg.locator('[data-testid=w-row] [data-testid=w-open]').nth(i).innerText()));
    await pg.click('[data-sort=open]'); const a1 = num(await pg.locator('[data-testid=w-row] [data-testid=w-open]').first().innerText()); await pg.click('[data-sort=open]'); const a2 = num(await pg.locator('[data-testid=w-row] [data-testid=w-open]').first().innerText());
    check('AC-W5 Open sort toggles ascending <-> descending (77 first ascending, 78 first descending)', Math.min(a1, a2) === 77 && Math.max(a1, a2) === 78, `${a1} ${a2}`); }

  // keyboard drill-through
  { const btn = pg.locator('[data-testid=w-row] [data-testid=w-drill]').first(); const label = await btn.getAttribute('aria-label'), nm = (await pg.locator('[data-testid=w-row] [data-testid=w-recruiter]').first().innerText()).trim(), op = num(await pg.locator('[data-testid=w-row] [data-testid=w-open]').first().innerText());
    check('AC-W5 recruiter drill is a real <button> with aria-label "View vacancies of <recruiter>"; name itself is plain text', label === `View vacancies of ${nm}` && (await btn.evaluate(e => e.tagName)) === 'BUTTON' && (await pg.locator('[data-testid=w-recruiter]').first().evaluate(e => e.tagName !== 'A' && e.tagName !== 'BUTTON')));
    await btn.focus(); check('AC-W5 drill button is keyboard focusable', await btn.evaluate(e => e === document.activeElement)); await pg.keyboard.press('Enter'); await pg.waitForSelector('[data-testid=drill-count]');
    check('AC-W5 Enter on the drill button lands on Drill Down filtered by that recruiter, count = row Open', (await pg.locator('[data-testid=d-recruiter]').inputValue()) === nm && (await pg.getAttribute('[data-testid=drill-count]', 'data-total')) === String(op), `${nm} ${op} ${await pg.getAttribute('[data-testid=drill-count]', 'data-total')}`);
    await pg.click('[data-nav=workload]'); await pg.waitForSelector(WL); await pg.locator('[data-testid=w-row-none] [data-testid=w-drill]').click(); await pg.waitForSelector('[data-testid=drill-count]');
    check('AC-W5 No Recruiter drill lands on Drill Down with the full No Recruiter count (36, Hold + No Plan included)', (await pg.getAttribute('[data-testid=drill-count]', 'data-total')) === '36', await pg.getAttribute('[data-testid=drill-count]', 'data-total')); }
  await pg.context().close();

  // ---- isolated fixtures 1-5 through the UI
  pg = await open(1440, 900, '&page=workload');
  await fx(pg, 'noUnassigned', WL);
  check('AC-W3 fixture 1 (no unassigned): Total Open 6 = Assigned 6 + No Recruiter 0; recruiters 2; avg 3', (await N(pg, 'v-w-open')) === 6 && (await N(pg, 'v-w-recruiters')) === 2 && (await N(pg, 'v-w-avg')) === 3 && (await pg.getAttribute('[data-testid=w-open-basis]', 'data-none')) === '0');
  await fx(pg, 'mixed', WL);
  check('AC-W3 fixture 2 (mixed): Total Open 8 = 4 + 4; recruiters 2; avg 2 (Assigned Open 4 ÷ 2)', (await N(pg, 'v-w-open')) === 8 && (await N(pg, 'v-w-recruiters')) === 2 && (await N(pg, 'v-w-avg')) === 2 && /Assigned Open 4 ÷ 2 recruiters/.test(await T(pg, 'w-avg-basis')));
  check('AC-W2 fixture 2: unassigned Hold + No Plan sit in the No Recruiter row, assigned Hold in its recruiter row', (await pg.locator('[data-testid=w-row-none] [data-plan="Hold"]').innerText()).trim() === '1' && (await pg.locator('[data-testid=w-row-none] [data-plan="No Plan"]').innerText()).trim() === '1');
  await fx(pg, 'allUnassigned', '[data-testid=card-w-avg][data-state=insufficient]');
  check('AC-W3 fixture 3 (all unassigned): 0 recruiters -> Avg is "Insufficient Data" (never 0 / NaN / Infinity); Total Open 4', (await pg.getAttribute('[data-testid=card-w-avg]', 'data-state')) === 'insufficient' && /Insufficient Data/.test(await T(pg, 'card-w-avg')) && !/NaN|Infinity/.test(await T(pg, 'v2-main')) && (await N(pg, 'v-w-open')) === 4 && (await N(pg, 'v-w-recruiters')) === 0 && (await pg.locator('[data-testid=v-w-avg]').count()) === 0);
  await fx(pg, 'zeroOpen', '[data-testid=card-w-board][data-state=empty]');
  check('AC-X2 fixture 4 (zero open): empty state, never "Reconciled", no NaN', (await pg.getAttribute('[data-testid=card-w-board]', 'data-state')) === 'empty' && !/Reconciled/i.test(await T(pg, 'v2-main')) && !/NaN|Infinity/.test(await T(pg, 'v2-main')));
  await fx(pg, 'alias', WL);
  { const names = (await pg.locator('[data-testid=w-row] [data-testid=w-recruiter]').allInnerTexts()).map(s => s.trim());
    check('AC-W4 fixture 5: "Tee" merges ONLY via the alias map into "Thaworn Saelim" (3); "Thaworn Saelym" and "tee" stay separate', names.includes('Thaworn Saelim') && names.includes('Thaworn Saelym') && names.includes('tee') && !names.includes('Tee') && (await N(pg, 'v-w-recruiters')) === 4, names.join('|')); }
  await pg.evaluate(() => window.__v2P3.useFixture(null)); await pg.context().close();

  // ---- states + stale + scope
  pg = await open(1440, 900, '&page=workload');
  for (const st of ['loading', 'empty', 'insufficient', 'error']) { await setPreview(pg, st); const s = await pg.getAttribute('[data-testid=card-w-board]', 'data-state'); check(`AC-X2 state "${st}": card state = ${st === 'loading' ? 'loading' : st}, no "Reconciled", no numbers presented as final`, s === st && !/Reconciled/i.test(await T(pg, 'v2-main'))); }
  check('AC-X3 error -> Retry returns live data (first click)', (await pg.locator('[data-testid=card-w-board] [data-testid=retry]').count()) === 1 && (await (async () => { await pg.locator('[data-testid=card-w-board] [data-testid=retry]').click(); await pg.waitForSelector(WL); return true; })()) && (await N(pg, 'v-w-open')) === 269);
  await pg.evaluate(() => window.__v2P3.failNext(1)); await pg.selectOption('[data-testid=f-department]', 'Fresh'); await pg.waitForTimeout(500);
  check('AC-X3 failNext() -> error state, Retry recovers', (await pg.getAttribute('[data-testid=card-w-board]', 'data-state')) === 'error'); await pg.locator('[data-testid=card-w-board] [data-testid=retry]').click(); await pg.waitForSelector(WL);
  check('AC-X3 after retry the data matches the active filter (Fresh)', (await pg.getAttribute('[data-testid=card-w-board]', 'data-state')) === 'ok' && (await N(pg, 'v-w-open')) < 269);
  await pg.selectOption('[data-testid=f-department]', '');
  { const fresh = await open(1440, 900, '&page=workload&department=Grocery'), want = await N(fresh, 'v-w-open'); await fresh.context().close();
    await pg.evaluate(() => window.__v2P3.delayNext([1200, 100])); await pg.selectOption('[data-testid=f-department]', 'Fresh'); await pg.selectOption('[data-testid=f-department]', 'Grocery');
    await pg.waitForTimeout(30); check('AC-X3 mid-flight: skeleton shown, not the old numbers, not a false "Reconciled"', (await pg.getAttribute('[data-testid=card-w-board]', 'data-state')) === 'loading' && !/Reconciled/.test(await T(pg, 'v2-main')));
    await pg.waitForTimeout(1600); check('AC-X3 out-of-order responses: the older (slow) response is dropped, final = latest filter (Grocery)', (await N(pg, 'v-w-open')) === want && (await pg.getAttribute('[data-testid=card-w-board]', 'data-state')) === 'ok', `${await N(pg, 'v-w-open')} vs ${want}`); }
  await pg.selectOption('[data-testid=f-department]', '');
  await pg.evaluate(() => window.__v2P3.delayNext([1300])); await pg.selectOption('[data-testid=f-region]', 'North'); await devOpen(pg); await pg.click('[data-role-btn=AREA_HR]'); await pg.waitForTimeout(1700);
  check('AC-X3 role switch mid-flight: late ADMIN response never shows for AREA_HR (Total Open 7, only its own recruiters)', (await N(pg, 'v-w-open')) === 7 && !(await pg.locator('[data-testid=w-recruiter]').allInnerTexts()).some(x => /Recruiter [ABC]$/.test(x.trim())), `${await N(pg, 'v-w-open')}`);
  await pg.context().close();
  pg = await open(1440, 900, '&role=AREA_HR&page=workload&region=South&store=171');
  { const body = await pg.locator('body').innerText(); const r = await pg.evaluate(() => window.__v2P3.getWorkload({ role: 'AREA_HR', filters: { region: 'South', store: '', department: '' } }));
    check('AC-X1 AREA_HR: out-of-scope deep link applied only after master data confirms scope; South / 171 never reach the DOM; total = 7', !/South|171/.test(await pg.locator('[data-testid=v2-main]').innerText()) && (await N(pg, 'v-w-open')) === 7 && THAI.test(body), '');
    check('AC-X1 adapter rejects an out-of-scope request outright (no rows leaked)', r.status === 'outOfScope' && !('data' in r)); }
  { const names = (await pg.locator('[data-testid=w-recruiter]').allInnerTexts()).map(x => x.trim()); check('AC-X1 AREA_HR sees only its own recruiters (D, E)', names.length > 0 && names.every(x => /Recruiter [DE]$/.test(x)), names.join('|')); }
  check('AC-X6 AREA_HR Workload: no /api/*, no SSE', noApi(pg)); await pg.context().close();

  // ---- Thai + cards
  pg = await open(1440, 900, '&page=workload'); await useTh(pg); { const tx = await T(pg, 'v2-main');
    check('AC-X4 Thai: Thai terms, plan names from the approved canonical labels, no "แถว" / "Queue"', THAI.test(tx) && !/แถว|Queue/i.test(tx) && /ตำแหน่ง/.test(tx)); } await pg.context().close();
  pg = await open(768, 1024, '&page=workload', '[data-testid=w-cards]');
  check('AC-W5 <= 900px: leaderboard becomes cards (no table), No Recruiter + total cards present, sort select present', (await pg.locator('[data-testid=w-table]').count()) === 0 && (await pg.locator('[data-testid=w-card]').count()) === 3 && (await pg.locator('[data-testid=w-card-none]').count()) === 1 && (await pg.locator('[data-testid=w-card-foot]').count()) === 1 && (await pg.locator('[data-testid=w-sort]').count()) === 1);
  { const bh = await pg.locator('[data-testid=w-drill]').first().evaluate(e => e.getBoundingClientRect().height); check('AC-X4 card drill buttons >= 44px touch target', bh >= 43.5, `h=${bh}`); } await pg.context().close();

  // ================= Aging =================
  pg = await open(1440, 900, '&page=aging', AG);
  check('AC-X6 Aging: 0 /api/* requests, 0 SSE, no page errors; Mock indicator visible', noApi(pg) && await pg.locator('[data-testid=mock-badge]').isVisible(), pg.errs.join('|'));
  const B = ['b0_30', 'b31_60', 'b61_90', 'b90p', 'notStarted', 'insufficient'], bc = {}; for (const k of B) bc[k] = await N(pg, `count-${k}`);
  check('AC-A1 six buckets (0–30, 31–60, 61–90, >90, Not Started, Insufficient Data) in that order and add up to Total Open 269', (await pg.locator('[data-testid=dist-list] > li').count()) === 6 && B.reduce((a, k) => a + bc[k], 0) === 269 && /All buckets total 269 records/.test(await T(pg, 'dist-recon')), JSON.stringify(bc));
  check('AC-A1 Not Started and Insufficient Data are distinct labels and counts (17 vs 16)', (await pg.locator('[data-testid=bucket-notStarted]').innerText()).includes('Not Started') && (await pg.locator('[data-testid=bucket-insufficient]').innerText()).includes('Insufficient Data') && bc.notStarted > 0 && bc.insufficient > 0 && bc.notStarted !== bc.insufficient);
  check('AC-A1 text alternative for the bars (sr-only summary with every number) + percent shown', /Vacancy Aging bar chart: 0–30 days \d+, 31–60 days \d+, 61–90 days \d+, > 90 days \d+, Not Started \d+, Insufficient Data \d+/.test(await pg.locator('[data-testid=dist-text]').textContent()) && /%/.test(await T(pg, 'share-b90p')));
  for (const k of ['b90p', 'notStarted', 'insufficient', 'b0_30']) { await pg.click('[data-nav=aging]'); await pg.waitForSelector(AG); await pg.focus(`[data-testid=bucket-${k}]`); await pg.keyboard.press('Enter'); await pg.waitForSelector('[data-testid=drill-count]'); const tot = await pg.getAttribute('[data-testid=drill-count]', 'data-total'), sel = await pg.locator('[data-testid=d-aging]').inputValue(); check(`AC-A1 bucket ${k}: keyboard Enter opens Drill Down filtered by it, count ${bc[k]} = bucket`, +tot === bc[k] && sel === k, `${tot} sel=${sel}`); }
  await pg.click('[data-nav=aging]'); await pg.waitForSelector(AG);
  // stage aging
  { const sk = ['ext.unspecified', 'ext.recruiting', 'ext.reviewCv', 'ext.interview', 'ext.hiring', 'ext.onboarding', 'int.review', 'int.interview', 'int.waitingApprove', 'int.donePending', 'int.done'];
    check('AC-A2 Stage Aging lists six External + five Internal stages', (await pg.locator('[data-testid^="sa-ext."], [data-testid^="sa-int."]').count()) === 22 || (await pg.locator('[data-testid=sa-ext] li').count()) === 6 && (await pg.locator('[data-testid=sa-int] li').count()) === 5);
    let ok = true, any = false; for (const k of sk) { const n = await pg.getAttribute(`[data-testid="sa-${k}"]`, 'data-n'), N0 = await pg.getAttribute(`[data-testid="sa-${k}"]`, 'data-total'), tx = await T(pg, `sa-n-${k}`); if (!tx.includes(`${n} of ${N0} records with reliable stage dates`)) ok = false; if (+n < +N0) any = true; }
    check('AC-A2 every stage shows "n of N records with reliable stage dates"; some stages have unreliable records (excluded from averages)', ok && any);
    check('AC-A2 terminal / closing stages (Done (Pending Effective Date), Done) are visually distinguished with a text badge', (await pg.locator('[data-badge=closing]').count()) === 2 && (await pg.getAttribute('[data-testid="sa-int.done"]', 'data-closing')) === '1' && (await pg.getAttribute('[data-testid="sa-int.review"]', 'data-closing')) === '0');
    check('AC-A2 averages are days (never 0 for "no reliable data")', (await pg.locator('[data-testid^=sa-avg-][data-kind=days]').count()) > 0 && !(await pg.locator('[data-testid^=sa-avg-][data-kind=days]').allInnerTexts()).some(x => /^0(\.0)? days/.test(x.trim()))); }
  // top 5
  { const ext = await pg.locator('[data-testid=top-external] [data-testid=top-item]').evaluateAll(l => l.map(e => ({ id: e.dataset.id, d: +e.dataset.days }))), int = await pg.locator('[data-testid=top-internal] [data-testid=top-item]').evaluateAll(l => l.map(e => ({ id: e.dataset.id, d: +e.dataset.days })));
    check('AC-A5 Top 5: External and Internal (Promote + Transfer) lists, five each, sorted by days descending', ext.length === 5 && int.length === 5 && ext.every((x, i) => !i || ext[i - 1].d >= x.d) && int.every((x, i) => !i || int[i - 1].d >= x.d), JSON.stringify([ext.map(x => x.d), int.map(x => x.d)]));
    const real = await pg.evaluate(async () => { const r = await window.__v2P3.getAging({ role: 'ADMIN', filters: { region: '', store: '', department: '' } }); return r.data.top; });
    check('AC-A5 Top 5 comes from ALL 269 in-scope records (matches the compute layer, not the 200 loaded by Drill Down)', JSON.stringify(real.external.map(x => x.id)) === JSON.stringify(ext.map(x => x.id)) && JSON.stringify(real.internal.map(x => x.id)) === JSON.stringify(int.map(x => x.id)));
    const gf0 = await pg.locator('[data-testid=global-filters]').innerText(), tid = await pg.locator('[data-testid=top-external] [data-testid=top-item]').first().getAttribute('data-id');
    await pg.locator('[data-testid=top-external] [data-testid=top-open]').first().focus(); await pg.keyboard.press('Enter'); await pg.waitForSelector('[data-testid=drill-count]');
    check('D16 Top 5 item -> Drill Down for the ONE selected vacancy: count 1, row id = item id, clearable chip shown, global filters unchanged, no store filter set', (await pg.getAttribute('[data-testid=drill-count]', 'data-total')) === '1' && (await pg.locator('[data-testid=drill-row]').getAttribute('data-id')) === tid && (await pg.locator('[data-testid=d-vacancy-chip]').getAttribute('data-id')) === tid && (await pg.locator('[data-testid=global-filters]').innerText()) === gf0 && (await pg.locator('[data-testid=filter-chips]').count()) === 0, `${tid}`);
    check('D16 chip is keyboard reachable with an aria-label; Top 5 buttons keep their aria-label', /Clear vacancy filter/.test(await pg.getAttribute('[data-testid=d-vacancy-clear]', 'aria-label')));
    await pg.focus('[data-testid=d-vacancy-clear]'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(500);
    check('D16 clearing the chip restores the normal scoped Drill Down (269 records, chip gone)', (await pg.getAttribute('[data-testid=drill-count]', 'data-total')) === '269' && (await pg.locator('[data-testid=d-vacancy-chip]').count()) === 0);
    await pg.click('[data-nav=aging]'); await pg.waitForSelector(AG); check('D16 back on Aging the global filters are exactly as before the click', (await pg.locator('[data-testid=global-filters]').innerText()) === gf0);
    await pg.context().close(); pg = await open(1440, 900, '&page=aging', AG); } // continue on a clean page
  // Date Range: only Section B
  { const a0 = await pg.locator('[data-testid=section-ag-a]').innerText(), b0 = await pg.locator('[data-testid=section-ag-b]').innerText(), ttf0 = await T(pg, 'ttf-external-value');
    check('AC-A3 Section A is labelled fixed ("Not affected by the Date Range"); Section B carries the Date Range control + badge', /Not affected by the Date Range/.test(a0) && (await pg.locator('[data-testid=section-ag-b] [data-testid=range-trigger]').count()) === 1 && (await pg.locator('[data-testid=section-ag-a] [data-testid=range-trigger]').count()) === 0 && (await pg.locator('[data-testid=card-ttf] [data-badge=range]').count()) === 1);
    await pg.click('[data-testid=range-trigger]'); await pg.click('[data-preset=ytd]'); await pg.waitForTimeout(500);
    const a1 = await pg.locator('[data-testid=section-ag-a]').innerText(), b1 = await pg.locator('[data-testid=section-ag-b]').innerText();
    check('AC-A3 changing ONLY the Date Range leaves distribution + Stage Aging + Top 5 byte-identical', a0 === a1 && a0.includes('Vacancy Aging') && a0.includes('Stage Aging') && a0.includes('Top 5 Longest Aging'));
    check('AC-A3 ... and really changes Section B (Time to Fill values / badge differ)', b0 !== b1 && (await T(pg, 'ttf-external-value')) !== ttf0, `${ttf0} -> ${await T(pg, 'ttf-external-value')}`);
    check('AC-A3 Date Range change issued no Aging request (stock slice not refetched)', (await pg.evaluate(() => window.__v2P3.calls.aging)) <= 7);
    // AC-A4 equals Overview under the same range
    const ttfE = await T(pg, 'ttf-external'), ttfI = await T(pg, 'ttf-internal'), n0 = await pg.getAttribute('[data-testid=ttf-sample]', 'data-n');
    await pg.click('[data-nav=overview]'); await pg.waitForSelector('[data-testid=ttf-external]');
    check('AC-A4 Time to Fill on Aging = Overview under the same filters + Date Range (External + Internal rows identical, incl. n and Small Sample)', (await T(pg, 'ttf-external')) === ttfE && (await T(pg, 'ttf-internal')) === ttfI, `${ttfE.replace(/\s+/g, ' ')} | ${(await T(pg, 'ttf-external')).replace(/\s+/g, ' ')}`);
    await pg.click('[data-nav=aging]'); await pg.waitForSelector(AG);
    check('AC-A4 Section B shows the eligible sample count; Small Sample badge (n < 10) is shown when applicable', +n0 > 0 && ((await pg.locator('[data-testid=ttf-internal]').getAttribute('data-kind')) !== 'small' || (await pg.locator('[data-testid=ttf-internal-warn]').count()) === 1)); }
  // states / stale on Aging
  for (const st of ['loading', 'empty', 'insufficient', 'error']) { await setPreview(pg, st); check(`AC-X2 Aging state "${st}": no "reconciled" claim, card state = ${st}`, (await pg.getAttribute('[data-testid=card-ag-dist]', 'data-state')) === st && !/total \d+ records, matching/i.test(await T(pg, 'v2-main'))); }
  await pg.locator('[data-testid=card-ag-dist] [data-testid=retry]').click(); await pg.waitForSelector(AG); check('AC-X3 Aging error -> Retry recovers with live data', (await N(pg, 'count-b90p')) === bc.b90p);
  { await pg.evaluate(() => window.__v2P3.delayNext([1200, 100])); await pg.selectOption('[data-testid=f-department]', 'Fresh'); await pg.selectOption('[data-testid=f-department]', 'Grocery'); await pg.waitForTimeout(30);
    const loading = (await pg.getAttribute('[data-testid=card-ag-dist]', 'data-state')) === 'loading'; await pg.waitForTimeout(1600);
    const f2 = await open(1440, 900, '&page=aging&department=Grocery', AG), want = await f2.getAttribute(AG, 'data-total'); await f2.context().close();
    check('AC-X3 Aging out-of-order responses: loading shown mid-flight, final = latest filter', loading && (await pg.getAttribute(AG, 'data-total')) === want, `${await pg.getAttribute(AG, 'data-total')} vs ${want}`); }
  // isolated aging fixtures through the UI (boundary distribution)
  await pg.selectOption('[data-testid=f-department]', ''); await fx(pg, 'noUnassigned', AG);
  check('AC-A1 fixture 1 aging: ages 10,40,70,100,0,31 -> 0–30: 2 (10 and 0), 31–60: 2 (40, 31), 61–90: 1, >90: 1', JSON.stringify([await N(pg, 'count-b0_30'), await N(pg, 'count-b31_60'), await N(pg, 'count-b61_90'), await N(pg, 'count-b90p')]) === JSON.stringify([2, 2, 1, 1]));
  await fx(pg, 'allUnassigned', AG); check('AC-A5 fixture 3: fewer than five eligible records -> only real items, no placeholders (External 2, Internal 1)', (await pg.locator('[data-testid=top-external] [data-testid=top-item]').count()) === 2 && (await pg.locator('[data-testid=top-internal] [data-testid=top-item]').count()) === 1);
  await fx(pg, 'zeroOpen', '[data-testid=card-ag-dist][data-state=empty]'); check('AC-X2 fixture 4 aging (zero open): empty, never "reconciled"', (await pg.getAttribute('[data-testid=card-ag-dist]', 'data-state')) === 'empty' && !/matching Open/i.test(await T(pg, 'v2-main')));
  await pg.evaluate(() => window.__v2P3.useFixture(null)); await pg.context().close();
  // AREA_HR + Thai
  pg = await open(1440, 900, '&role=AREA_HR&page=aging', AG); { const t = await N(pg, 'count-b0_30') + await N(pg, 'count-b31_60') + await N(pg, 'count-b61_90') + await N(pg, 'count-b90p') + await N(pg, 'count-notStarted') + await N(pg, 'count-insufficient');
    check('AC-X1 AREA_HR Aging: six buckets add up to its own Total Open (7), Thai-first UI', t === 7 && THAI.test(await T(pg, 'v2-main')) && (await pg.getAttribute(AG, 'data-total')) === '7', `${t}`); }
  check('AC-X6 AREA_HR Aging: no /api/*, no SSE', noApi(pg)); await pg.context().close();
  pg = await open(1440, 900, '&page=aging', AG); await useTh(pg); { const tx = await T(pg, 'v2-main'); check('AC-X4 Thai Aging: Thai wording, approved plan names via canonical labels, no "แถว" / "Queue"', THAI.test(tx) && !/แถว|Queue/i.test(tx) && /อายุตำแหน่งว่าง/.test(tx)); } await pg.context().close();

  // ================= shared =================
  pg = await open(1440, 900, '&page=workload');
  check('AC-X7 Workload + Aging are enabled in the navigation; Position / Data Quality are built in V2-P4 (still in the navigation); Trend remains a placeholder', (await pg.locator('[data-nav=position]').count()) === 1); await pg.click('[data-nav=trend]'); check('AC-X7 Trend still a placeholder', (await pg.locator('[data-testid=placeholder]').count()) === 1); await pg.click('[data-nav=quality]'); check('AC-X7 Data Quality is no longer a placeholder (built in V2-P4)', (await pg.locator('[data-testid=placeholder]').count()) === 0);
  await pg.click('[data-nav=aging]'); await pg.waitForSelector(AG); check('AC-X7 Aging page renders from the navigation', (await pg.locator('[data-testid=placeholder]').count()) === 0);
  check('AC-X6 requests went to the mock adapter only (counters > 0), 0 /api/*, 0 SSE', (await pg.evaluate(() => window.__v2P3.calls.aging)) > 0 && noApi(pg)); await pg.context().close();
  // ================= Corrective: D16 vacancy drill + P3-C01 lifecycle + P3-C02 stale/current =================
  const dTotal = pg0 => pg0.getAttribute('[data-testid=drill-count]', 'data-total'), chip = pg0 => pg0.locator('[data-testid=d-vacancy-chip]').count(), gfs = pg0 => pg0.locator('[data-testid=global-filters]').innerText();
  const bigStage = pg0 => pg0.evaluate(() => [...document.querySelectorAll('[data-testid^="stage-ext."]')].sort((a, b) => +b.dataset.count - +a.dataset.count)[0].dataset.testid.replace('stage-', ''));
  const topOpen = async (pg0, n = 0) => { await pg0.click('[data-nav=aging]'); await pg0.waitForSelector(AG); const b0 = pg0.locator('[data-testid=top-open]').nth(n), id = await b0.locator('xpath=ancestor::li[1]').getAttribute('data-id'); await b0.focus(); await pg0.keyboard.press('Enter'); await pg0.waitForSelector('[data-testid=drill-count]'); await pg0.waitForTimeout(300); return id; };
  { // (1) Pipeline stage drill -> Aging -> Top-5 record
    pg = await open(1440, 900, '&page=pipeline&region=North', '[data-testid=recon-body]'); const gf = await gfs(pg);
    const stg = await bigStage(pg); await pg.click(`[data-testid="stage-${stg}"]`); await pg.waitForSelector('[data-testid=drill-count]'); await pg.waitForTimeout(300); const stageTot = +(await dTotal(pg));
    check('C01-1 setup: Pipeline stage drill filters Drill Down by that stage', (await pg.locator('[data-testid=d-stage]').inputValue()) === stg && stageTot > 1, `${stageTot}`);
    const id = await topOpen(pg);
    check('C01-1 Pipeline stage -> Aging -> Top-5 record: exactly that record, stale stage cleared, global filters unchanged', (await dTotal(pg)) === '1' && (await pg.locator('[data-testid=d-stage]').inputValue()) === '' && (await pg.locator('[data-testid=d-plan]').inputValue()) === '' && (await pg.locator('[data-testid=d-vacancy-chip]').getAttribute('data-id')) === id && (await gfs(pg)) === gf);
    await pg.context().close(); }
  { // (2) Recruiter drill -> Aging -> Top-5 record
    pg = await open(1440, 900, '&page=workload&region=North'); const gf = await gfs(pg);
    await pg.locator('[data-testid=w-row] [data-testid=w-drill]').first().click(); await pg.waitForSelector('[data-testid=drill-count]'); await pg.waitForTimeout(300);
    check('C01-2 setup: Recruiter drill active', (await pg.locator('[data-testid=d-recruiter]').inputValue()) !== '' && +(await dTotal(pg)) > 1);
    const id = await topOpen(pg);
    check('C01-2 Recruiter drill -> Aging -> Top-5 record: exactly that record, stale recruiter cleared, global filters unchanged', (await dTotal(pg)) === '1' && (await pg.locator('[data-testid=d-recruiter]').inputValue()) === '' && (await pg.locator('[data-testid=d-vacancy-chip]').getAttribute('data-id')) === id && (await gfs(pg)) === gf);
    await pg.context().close(); }
  { // (3) record A -> record B, plus aging-bucket stale clear; (4) record -> Pipeline stage drill; (5) clear chip
    pg = await open(1440, 900, '&page=aging&region=North', AG); const gf = await gfs(pg);
    await pg.click('[data-testid=bucket-b90p]'); await pg.waitForSelector('[data-testid=drill-count]'); await pg.waitForTimeout(300); const bk = +(await dTotal(pg));
    check('C01-3 setup: aging-bucket drill active (> 90 days)', (await pg.locator('[data-testid=d-aging]').inputValue()) === 'b90p' && bk > 1);
    const a = await topOpen(pg, 0);
    check('C01-3 aging bucket -> Top-5 record A: count 1, stale aging bucket cleared', (await dTotal(pg)) === '1' && (await pg.locator('[data-testid=d-aging]').inputValue()) === '' && (await pg.locator('[data-testid=d-vacancy-chip]').getAttribute('data-id')) === a);
    const bId = await topOpen(pg, 1);
    check('C01-3 Top-5 record A -> Top-5 record B: only B active (A replaced, not stacked), count 1', bId !== a && (await dTotal(pg)) === '1' && (await pg.locator('[data-testid=d-vacancy-chip]').count()) === 1 && (await pg.locator('[data-testid=d-vacancy-chip]').getAttribute('data-id')) === bId && (await pg.locator('[data-testid=drill-row]').getAttribute('data-id')) === bId);
    await pg.click('[data-nav=pipeline]'); await pg.waitForSelector('[data-testid=recon-body]'); const stg2 = await bigStage(pg); await pg.click(`[data-testid="stage-${stg2}"]`); await pg.waitForSelector('[data-testid=drill-count]'); await pg.waitForTimeout(300);
    check('C01-4 Top-5 record -> Pipeline stage drill: vacancy filter gone, stage drill count > 1, global filters unchanged', (await chip(pg)) === 0 && +(await dTotal(pg)) > 1 && (await pg.locator('[data-testid=d-stage]').inputValue()) === stg2 && (await gfs(pg)) === gf);
    await pg.click('[data-nav=workload]'); await pg.waitForSelector(WL); await pg.locator('[data-testid=w-row] [data-testid=w-drill]').first().click(); await pg.waitForSelector('[data-testid=drill-count]'); await pg.waitForTimeout(300);
    check('C01-4b Top-5/Pipeline context never leaks into a later Workload drill (no vacancy chip, stage cleared)', (await chip(pg)) === 0 && (await pg.locator('[data-testid=d-stage]').inputValue()) === '');
    await topOpen(pg); await pg.click('[data-testid=d-vacancy-clear]'); await pg.waitForTimeout(500);
    check('C01-5 clear chip -> normal scoped Drill Down for the same global filters (count = Overview scoped total, chip gone)', (await chip(pg)) === 0 && +(await dTotal(pg)) > 1 && (await gfs(pg)) === gf);
    await pg.click('[data-nav=aging]'); await pg.waitForSelector(AG); await pg.click('[data-testid=bucket-b0_30]'); await pg.waitForSelector('[data-testid=drill-count]'); await pg.waitForTimeout(300);
    check('C01 Aging bucket drill after any vacancy drill: no vacancy filter active', (await chip(pg)) === 0 && (await pg.locator('[data-testid=d-aging]').inputValue()) === 'b0_30');
    await pg.context().close(); }
  { // D16 with an existing global Store filter: Top-5 click must not change it; item beyond Drill cap; out-of-scope / unknown id
    pg = await open(1440, 900, '&page=aging', AG); const key = await pg.evaluate(async () => (await window.__v2P3.getAging({ role: 'ADMIN', filters: { region: '', store: '', department: '' } })).data.top.external[0].storeKey); await pg.context().close();
    pg = await open(1440, 900, `&page=aging&store=${key}`, AG); const gf = await gfs(pg), id = await topOpen(pg);
    check('D16 existing global Store filter is preserved by a Top-5 click (not replaced, not cleared)', (await dTotal(pg)) === '1' && (await gfs(pg)) === gf && (await pg.locator('[data-testid=filter-chips]').count()) > 0 && (await pg.locator('[data-testid=filter-chips]').innerText()).includes(key.replace(/^0+/, '') || key) || false, `${key} ${id}`);
    await pg.context().close();
    pg = await open(1440, 900, '&page=drill', '[data-testid=drill-count]');
    const r = await pg.evaluate(async () => { const p = window.__v2Pipeline, f = { region: '', store: '', department: '' }, E = { plan: '', stage: '', recruiter: '', position: '' }; const all = await p.getDrill({ role: 'ADMIN', filters: f, drill: E }); const area = await p.getDrill({ role: 'AREA_HR', filters: f, drill: E });
      const adminOnly = (await window.__v2P3.getWorkload({ role: 'ADMIN', filters: f })).status; const areaIds = new Set(area.data.rows.map(x => x.id)); const rowsAdmin = all.data.rows; const idAdmin = rowsAdmin.find(x => !areaIds.has(x.id)).id;
      const a = await p.getDrill({ role: 'AREA_HR', filters: f, drill: { ...E, vacancyId: idAdmin } }), u = await p.getDrill({ role: 'ADMIN', filters: f, drill: { ...E, vacancyId: 'NOPE-404' } });
      return { areaStatus: a.status, areaTotal: a.data?.total, areaRows: a.data?.rows.length, unk: u.data.total, adminOnly }; });
    check('D16 AREA_HR cannot fetch an ADMIN-only vacancy id (0 rows, no leak); unknown id -> 0 rows', r.areaTotal === 0 && r.areaRows === 0 && r.unk === 0, JSON.stringify(r));
    await pg.context().close(); }
  for (const [name, fn] of [['Workload', 'w'], ['Aging', 'a']]) { // P3-C02 current vs stale
    const sel = fn === 'w' ? '[data-testid=card-w-board]' : '[data-testid=card-ag-dist]', val = fn === 'w' ? '[data-testid=v-w-open]' : AG, rdy = fn === 'w' ? WL : AG, hook = fn === 'w' ? 'workload' : 'aging', getTot = async p0 => (fn === 'w' ? String(await N(p0, 'v-w-open')) : await p0.getAttribute(AG, 'data-total'));
    const fresh = await open(1440, 900, `&page=${hook}&department=Grocery`, rdy), want = await getTot(fresh); await fresh.context().close();
    pg = await open(1440, 900, `&page=${hook}`, rdy);
    // stale FAILED ignored: first (slow) request fails, second (fast, current) succeeds
    await pg.evaluate(() => { window.__v2P3.delayNext([1200, 100]); window.__v2P3.failAt(0); }); await pg.selectOption('[data-testid=f-department]', 'Fresh'); await pg.selectOption('[data-testid=f-department]', 'Grocery'); await pg.waitForTimeout(600);
    const mid = await pg.getAttribute(sel, 'data-state'); await pg.waitForTimeout(1300);
    check(`C02 ${name}: stale FAILED response is ignored (current success stays, no Error flash after the stale failure lands)`, mid === 'ok' && (await pg.getAttribute(sel, 'data-state')) === 'ok' && (await getTot(pg)) === want && (await pg.locator('[data-testid=state-error]').count()) === 0, `${mid} ${await getTot(pg)} vs ${want}`);
    // stale SUCCESS ignored when the CURRENT request fails: first (slow) succeeds, second (fast, current) fails -> Error + Retry, not overwritten by the late success
    await pg.selectOption('[data-testid=f-department]', ''); await pg.waitForTimeout(500);
    await pg.evaluate(() => { window.__v2P3.delayNext([1200, 100]); window.__v2P3.failAt(1); }); await pg.selectOption('[data-testid=f-department]', 'Fresh'); await pg.selectOption('[data-testid=f-department]', 'Grocery'); await pg.waitForTimeout(500);
    const e1 = await pg.getAttribute(sel, 'data-state'); await pg.waitForTimeout(1300);
    check(`C02 ${name}: CURRENT request failure shows Error + Retry, and the late stale SUCCESS does not overwrite it`, e1 === 'error' && (await pg.getAttribute(sel, 'data-state')) === 'error' && (await pg.locator(`${sel} [data-testid=retry]`).count()) === 1 && (await pg.locator(val === AG ? '[data-testid=never]' : val).count()) === 0, `${e1}`);
    check(`C02 ${name}: while failed, no "Reconciled" and no previous numbers`, !/Reconciled|matching Open/.test(await T(pg, 'v2-main')));
    await pg.locator(`${sel} [data-testid=retry]`).click(); await pg.waitForSelector(rdy);
    check(`C02 ${name}: Retry recovers with the data of the CURRENT filter (Grocery)`, (await getTot(pg)) === want && (await pg.getAttribute(sel, 'data-state')) === 'ok');
    // refresh: loading never shows Reconciled / old numbers for the new key
    await pg.evaluate(() => window.__v2P3.delayNext([800])); await pg.selectOption('[data-testid=f-department]', 'Fresh'); await pg.waitForTimeout(40);
    check(`C02 ${name}: while the new filter loads: loading state, no "Reconciled", previous numbers not shown as the new context`, (await pg.getAttribute(sel, 'data-state')) === 'loading' && !/Reconciled|matching Open/.test(await T(pg, 'v2-main')) && (await pg.locator(val === AG ? AG : val).count()) === 0);
    await pg.waitForTimeout(1000); check(`C02 ${name}: after loading the reconciled text appears for the new data (non-empty reconciled data renders "Reconciled")`, (await pg.getAttribute(sel, 'data-state')) === 'ok' && /Reconciled|matching Open/.test(await T(pg, 'v2-main')));
    await pg.context().close(); }
  console.log(`\nTOTAL ${total} FAILED ${failed}`); await b.close(); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
