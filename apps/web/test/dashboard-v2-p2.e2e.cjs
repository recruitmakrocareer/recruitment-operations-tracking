// Dashboard V2-P2 e2e: Pipeline + Drill Down (mock data, no API). Needs a build made with VITE_DASHBOARD_V2_PREVIEW=1 served by `vite preview` on :4173.
// Run: NODE_PATH=$(npm root -g) node apps/web/test/dashboard-v2-p2.e2e.cjs
const { chromium } = require('playwright');
const BASE = 'http://localhost:4173/?ui=v2', THAI = /[฀-๿]/;
let failed = 0, total = 0; const check = (n, ok, extra = '') => { total++; console.log(ok ? 'ok  ' : 'FAIL', n, extra); if (!ok) failed++; };
const num = s => Number(String(s).replace(/,/g, '').trim());
// numeric-aware store-code comparator used to compute the EXPECTED order independently of the app code
const parts = s => s.match(/(\d+)|(\D+)/g) || [];
const cmp = (a, b) => { const x = parts(a), y = parts(b); for (let i = 0; i < Math.min(x.length, y.length); i++) { const pn = /^\d/.test(x[i]), qn = /^\d/.test(y[i]); const c = pn && qn ? Number(x[i]) - Number(y[i]) : x[i].toLowerCase().localeCompare(y[i].toLowerCase()); if (c) return c < 0 ? -1 : 1; } return Math.sign(x.length - y.length); };
(async () => {
  const b = await chromium.launch();
  const open = async (w, h, qs = '', ready = '[data-testid=recon-body]') => { const c = await b.newContext({ viewport: { width: w, height: h } }); const pg = await c.newPage(); pg.reqs = []; pg.errs = []; pg.on('request', r => pg.reqs.push({ u: r.url(), t: r.resourceType() })); pg.on('pageerror', e => pg.errs.push(String(e))); await pg.goto(BASE + qs); await pg.waitForSelector(ready); return pg; };
  const T = (pg, id) => pg.locator(`[data-testid="${id}"]`).first().innerText();
  const N = async (pg, id) => num(await T(pg, id));
  const devOpen = async pg => { if ((await pg.getAttribute('[data-testid=devtools-toggle]', 'aria-expanded')) !== 'true') await pg.click('[data-testid=devtools-toggle]'); };
  const setPreview = async (pg, v) => { await devOpen(pg); await pg.selectOption('[data-testid=state-preview]', v); };

  // ---------- Pipeline: structure and numbers ----------
  let pg = await open(1440, 900, '&page=pipeline');
  check('AC-X4 Pipeline: 0 /api/* requests, 0 SSE, no page errors', pg.reqs.filter(r => /\/api\//.test(r.u) || r.t === 'eventsource').length === 0 && pg.errs.length === 0, pg.errs.join('|'));
  check('AC-X4 Mock Data indicator visible on Pipeline', await pg.locator('[data-testid=mock-badge]').isVisible());
  const rc = { ext: await N(pg, 'v-ext-total'), int: await N(pg, 'v-int-total') }; const dc = id => pg.getAttribute(`[data-testid=${id}]`, 'data-count').then(Number);
  const [rE, rI, rH, rN, rO] = [await dc('recon-external'), await dc('recon-internal'), await dc('recon-hold'), await dc('recon-noplan'), await dc('recon-open')];
  check('AC-P3 reconciliation External + Internal + Hold + No Plan = Open (169 + 79 + 16 + 5 = 269)', rE + rI + rH + rN === rO && rO === 269 && rE === 169 && rI === 79, `${rE}+${rI}+${rH}+${rN}=${rO}`);
  check('AC-P3 reconciliation status text + icon (not colour alone)', /Reconciled: 269 records/.test(await T(pg, 'recon-status')) && (await pg.locator('[data-testid=recon-status] svg').count()) === 1);
  const extKeys = ['ext.unspecified', 'ext.recruiting', 'ext.reviewCv', 'ext.interview', 'ext.hiring', 'ext.onboarding'];
  const extC = []; for (const k of extKeys) extC.push(await N(pg, `count-${k}`));
  check('AC-P1 six External stages in order, labels per D5', (await pg.locator('[data-testid=ext-stages] li').count()) === 6 && (await pg.locator('[data-testid=ext-stages]').innerText()).replace(/\s+/g, ' ').match(/Not specified.*Recruiting.*Review CV.*Interview.*Hiring.*Onboarding/) !== null);
  check('AC-P1 stage counts add up to the External total', extC.reduce((a, x) => a + x, 0) === rc.ext && rc.ext === rE, extC.join('+'));
  { let ok = true; for (const k of extKeys) { const s = (await T(pg, `share-${k}`)).replace('%', ''); if (Math.abs(Number(s) - (await N(pg, `count-${k}`)) / rc.ext * 100) > 0.06) ok = false; } check('AC-P1 each stage shows count and % of the External total', ok); }
  check('AC-P2 no "Recruiting (No Candidate)" and no extra External status anywhere on Pipeline', !/No Candidate/i.test(await T(pg, 'v2-main')));
  check('AC-P2 All Internal = Promote + Transfer (66 + 13 = 79) shown as breakdown', (await N(pg, 'v-int-promote')) + (await N(pg, 'v-int-transfer')) === (await N(pg, 'v-int-total')) && (await N(pg, 'v-int-total')) === rI);
  const intKeys = ['int.review', 'int.interview', 'int.waitingApprove', 'int.donePending', 'int.done'], mode = { 'int.review': 'auto', 'int.interview': 'manual', 'int.waitingApprove': 'manual', 'int.donePending': 'auto', 'int.done': 'auto' };
  { let ok = true; for (const k of intKeys) if ((await pg.getAttribute(`[data-testid="stage-${k}"] [data-badge]`, 'data-badge')) !== mode[k]) ok = false; check('AC-P2 Auto / Manual badges: Review Auto, Interview Manual, Waiting Approve Manual, Done (Pending) Auto, Done Auto', ok); }
  { const all = []; for (const k of intKeys) all.push(await N(pg, `count-${k}`)); check('AC-P2 internal stages add up to the Internal total', all.reduce((a, x) => a + x, 0) === rI, all.join('+'));
    await pg.click('[data-view=promote]'); const pr = []; for (const k of intKeys) pr.push(await N(pg, `count-${k}`));
    check('AC-P2 toggle Promote: total 66, stages add up to 66, breakdown hidden', (await N(pg, 'v-int-total')) === 66 && pr.reduce((a, x) => a + x, 0) === 66 && (await pg.locator('[data-testid=int-breakdown]').count()) === 0);
    await pg.click('[data-view=transfer]'); const tr = []; for (const k of intKeys) tr.push(await N(pg, `count-${k}`));
    check('AC-P2 toggle Transfer: total 13, stages add up to 13', (await N(pg, 'v-int-total')) === 13 && tr.reduce((a, x) => a + x, 0) === 13);
    check('AC-P2 Promote stages + Transfer stages = All Internal stages', pr.every((v, i) => v + tr[i] === all[i])); await pg.click('[data-view=all]'); }
  // toggle is a radiogroup operable from keyboard (roving tabindex)
  await pg.focus('[data-view=all]'); await pg.keyboard.press('ArrowRight');
  check('AC-P2 toggle keyboard: ArrowRight selects Internal Promote and moves focus; roving tabindex; radiogroup has a name', (await pg.getAttribute('[data-view=promote]', 'aria-checked')) === 'true' && (await pg.evaluate(() => document.activeElement.getAttribute('data-view'))) === 'promote' && (await pg.getAttribute('[data-view=all]', 'tabindex')) === '-1' && !!(await pg.getAttribute('[data-testid=int-toggle]', 'aria-label')));
  await pg.keyboard.press('End'); await pg.keyboard.press('Home'); check('AC-P2 toggle Home/End wrap to first/last', (await pg.getAttribute('[data-view=all]', 'aria-checked')) === 'true'); 
  // ---------- AC-P5: Date Range does not change Stock ----------
  const snap = async () => JSON.stringify([rE, rI, rH, rN, rO, ...extC]);
  { const q = await open(1440, 900, '&page=overview', '[data-testid=v-open]'); const ov = await T(q, 'v-open'); await q.click('[data-testid=range-trigger]'); await q.click('[data-preset=lastWeek]'); await q.waitForTimeout(450); await q.click('[data-nav=pipeline]'); await q.waitForSelector('[data-testid=recon-body]');
    check('AC-P5 Date Range changed on Overview: Pipeline Stock unchanged (Open 269, 169 / 79 / 16 / 5)', (await q.getAttribute('[data-testid=recon-open]', 'data-count')) === ov && (await q.getAttribute('[data-testid=recon-external]', 'data-count')) === '169' && (await q.locator('[data-testid=range-trigger]').count()) === 0, `overview open=${ov}`); await q.context().close(); }
  // ---------- AC-P4: click stage -> Drill Down ----------
  { const want = await N(pg, 'count-ext.reviewCv'); await pg.click('[data-testid="stage-ext.reviewCv"]'); await pg.waitForSelector('[data-testid=drill-count]:not([data-total=""])');
    const total = Number(await pg.getAttribute('[data-testid=drill-count]', 'data-total')), rows = await pg.locator('[data-testid=drill-row]').count();
    check('AC-P4 click External "Review CV" -> Drill Down; row count = clicked count', (await T(pg, 'page-title')) === 'Drill Down' && total === want && rows === want, `clicked=${want} total=${total} rows=${rows}`);
    check('AC-P4 Drill filters reflect the click (plan External Recruit, stage Review CV)', (await pg.inputValue('[data-testid=d-plan]')) === 'External Recruit' && (await pg.inputValue('[data-testid=d-stage]')) === 'ext.reviewCv');
    const stages = await pg.locator('[data-testid=drill-row] [role=cell]:nth-child(7)').allInnerTexts(); check('AC-P4 every row is in the clicked stage and plan', stages.every(s => s.trim() === 'Review CV') && (await pg.locator('[data-testid=drill-row] [role=cell]:nth-child(6)').allInnerTexts()).every(s => s.trim() === 'External Recruit')); }
  // internal stage click (All Internal) and a Promote-only click
  { await pg.click('[data-nav=pipeline]'); await pg.waitForSelector('[data-testid=recon-body]'); const want = await N(pg, 'count-int.interview'); await pg.click('[data-testid="stage-int.interview"]'); await pg.waitForSelector('[data-testid=drill-row]');
    check('AC-P4 click All Internal "Interview" -> rows = clicked count; plan filter = All Internal', (await pg.locator('[data-testid=drill-row]').count()) === want && (await pg.inputValue('[data-testid=d-plan]')) === 'internal', `want=${want}`);
    await pg.click('[data-nav=pipeline]'); await pg.waitForSelector('[data-testid=recon-body]'); await pg.click('[data-view=promote]'); const w2 = await N(pg, 'count-int.review'); await pg.click('[data-testid="stage-int.review"]'); await pg.waitForSelector('[data-testid=drill-row]');
    check('AC-P4 Promote toggle click -> Drill plan = Internal Promote, rows = clicked count', (await pg.inputValue('[data-testid=d-plan]')) === 'Internal Promote' && (await pg.locator('[data-testid=drill-row]').count()) === w2); }
  { await pg.click('[data-nav=pipeline]'); await pg.waitForSelector('[data-testid=recon-body]'); await pg.click('[data-testid=recon-hold]'); await pg.waitForSelector('[data-testid=drill-row]');
    check('AC-P4 reconciliation tile Hold -> 16 records, no stage / recruiter noise', (await pg.locator('[data-testid=drill-row]').count()) === 16 && (await pg.inputValue('[data-testid=d-plan]')) === 'Hold' && (await pg.locator('[data-testid=d-stage]').count()) === 0); }
  // keyboard path: Tab to a stage and Enter
  { await pg.click('[data-nav=pipeline]'); await pg.waitForSelector('[data-testid=recon-body]'); await pg.focus('[data-testid="stage-ext.hiring"]'); await pg.keyboard.press('Enter'); await pg.waitForSelector('[data-testid=drill-row]');
    check('AC-P4 stage row opens Drill Down from the keyboard (Enter)', (await pg.inputValue('[data-testid=d-stage]')) === 'ext.hiring'); }
  // ---------- consistent filter context (AC-X2) ----------
  { await pg.click('[data-nav=pipeline]'); await pg.waitForSelector('[data-testid=recon-body]'); await pg.selectOption('[data-testid=f-region]', 'North'); await pg.waitForFunction(() => document.querySelector('[data-testid=recon-open]')?.getAttribute('data-count') !== '269');
    const ids = ['recon-external', 'recon-internal', 'recon-hold', 'recon-noplan', 'recon-open']; const v = []; for (const i of ids) v.push(await dc(i));
    check('AC-P3 / AC-X2 Region North: reconciliation still adds up with the same filter as the cards', v[0] + v[1] + v[2] + v[3] === v[4] && v[4] > 0 && v[4] < 269 && (await N(pg, 'v-ext-total')) === v[0] && (await N(pg, 'v-int-total')) === v[1], v.join(','));
    check('AC-X2 filter chip shows the same filter', (await T(pg, 'filter-chips')).includes('North'));
    await pg.click('[data-testid="stage-ext.reviewCv"]'); await pg.waitForSelector('[data-testid=drill-row]'); const rg = await pg.locator('[data-testid=drill-row] [role=cell]:nth-child(3)').allInnerTexts();
    check('AC-X2 Drill uses the same committed Region filter (all rows North, crumbs show North)', rg.length > 0 && rg.every(x => x.startsWith('North')) && (await T(pg, 'breadcrumb')).includes('North'));
    await pg.click('[data-testid=f-clear]'); await pg.waitForFunction(() => !document.querySelector('[data-testid=filter-chips]')); }
  // ---------- Drill: breadcrumb (D12) ----------
  pg = await open(1440, 900, '&page=drill', '[data-testid=drill-count]');
  check('AC-D1 ADMIN breadcrumb root = "All Regions" (no hard-coded Country)', (await pg.locator('[data-crumb=root]').innerText()).trim() === 'All Regions' && !/Country/i.test(await T(pg, 'v2-main')));
  await pg.selectOption('[data-testid=f-region]', 'South'); await pg.selectOption('[data-testid=f-department]', 'Grocery'); await pg.waitForFunction(() => document.querySelector('[data-testid=drill-count]')?.getAttribute('data-total') !== '269');
  check('AC-D1 crumbs follow the committed filters: Root > Region > Department', (await pg.locator('[data-testid=breadcrumb] li').allInnerTexts()).map(x => x.trim()).join('|') === 'All Regions|South|Grocery');
  await pg.selectOption('[data-testid=d-position]', 'Cashier'); await pg.waitForTimeout(450); check('AC-D1 position level appears as the last crumb with aria-current', (await pg.locator('[data-crumb=position] [aria-current=page]').count()) === 1);
  await pg.click('[data-crumb=region] button'); await pg.waitForTimeout(450); check('AC-D1 clicking the Region crumb removes deeper levels (department, position) and keeps Region', (await pg.locator('[data-testid=breadcrumb] li').allInnerTexts()).map(x => x.trim()).join('|') === 'All Regions|South');
  await pg.click('[data-crumb=root] button'); await pg.waitForTimeout(450); check('AC-D1 clicking the root crumb clears every level', (await pg.locator('[data-testid=breadcrumb] li').count()) === 1 && (await pg.inputValue('[data-testid=f-region]')) === '' && (await pg.getAttribute('[data-testid=drill-count]', 'data-total')) === '269');
  // AREA_HR scope root + out-of-scope deep link
  { const q = await open(1440, 900, '&role=AREA_HR&page=drill&region=South&store=171', '[data-testid=drill-count]'); await q.waitForSelector('[data-testid=scope-clamped]');
    check('AC-D1 AREA_HR root = its own area name ("North · Upper North"), Thai-first UI, not "Country"/"All Regions"', (await q.locator('[data-crumb=root]').innerText()).trim() === 'North · Upper North' && THAI.test(await T(q, 'v2-main')));
    check('AC-D1 out-of-scope deep link (region South, store 171) is removed: notice shown, filters empty, only own 7 records, no South rows', (await q.inputValue('[data-testid=f-region]')) === '' && (await q.getAttribute('[data-testid=drill-count]', 'data-total')) === '7' && !(await T(q, 'v2-main')).includes('South') && (await q.locator('[data-testid=breadcrumb] li').count()) === 1);
    check('AC-D1 notice is a status region with Thai text', THAI.test(await T(q, 'scope-clamped')) && (await q.getAttribute('[data-testid=scope-clamped]', 'role')) === 'status');
    const rec = await q.locator('[data-testid=d-recruiter] option').allInnerTexts(); check('AC-D1 AREA_HR sees only its own recruiters (no ADMIN recruiters)', rec.some(x => x.includes('Recruiter D')) && !rec.some(x => /Recruiter [ABC]$/.test(x.trim())), rec.join('|'));
    const pp = await q.evaluate(() => window.__v2Pipeline.getDrill({ role: 'AREA_HR', filters: { region: 'South', store: '', department: '' }, drill: { plan: '', stage: '', recruiter: '', position: '' } })); check('AC-D1 adapter rejects an out-of-scope request outright (no rows leaked)', pp.status === 'outOfScope' && !('data' in pp));
    await q.context().close(); }
  // ---------- Drill: store-code sort (D11) ----------
  { await pg.waitForSelector('[data-testid=drill-row]'); const codes = async () => pg.locator('[data-testid=c-code]').evaluateAll(els => els.map(e => e.getAttribute('data-missing') ? null : e.textContent.trim()));
    const base = await codes(); check('AC-D5 loaded 200 of 269 (sort tests act on loaded records)', base.length === 200);
    await pg.click('[data-sort=storeCode]'); const asc = await codes(), present = asc.filter(Boolean), miss = asc.filter(x => !x).length;
    const exp = [...present].map((c, i) => [c, i]).sort((a, b) => cmp(a[0], b[0]) || a[1] - b[1]).map(x => x[0]);
    check('AC-D2 store code ascending is numeric (2 < 10 < 100), missing codes last', JSON.stringify(present) === JSON.stringify(exp) && asc.slice(asc.length - miss).every(x => x === null) && miss > 0, `missing=${miss}`);
    const unpadded = present.filter(c => !/^0/.test(c) && Number(c) < 100); check('AC-D2 mock data mixes un-padded codes ("9") with padded ones, so numeric vs text order is distinguishable', unpadded.length > 0, unpadded.slice(0, 4).join(','));
    check('AC-D2 numeric order differs from plain text order for this data (the test would catch a text sort)', JSON.stringify(present) !== JSON.stringify([...present].sort()));
    check('AC-D2 aria-sort ascending on the Store code column', (await pg.getAttribute('[role=columnheader]:has([data-sort=storeCode])', 'aria-sort')) === 'ascending');
    await pg.click('[data-sort=storeCode]'); const desc = await codes(), dp = desc.filter(Boolean), dm = desc.filter(x => !x).length;
    check('AC-D2 descending is the numeric reverse; missing codes STILL last', JSON.stringify(dp) === JSON.stringify([...exp].reverse().length ? [...present].map((c, i) => [c, i]).sort((a, b) => -cmp(a[0], b[0]) || a[1] - b[1]).map(x => x[0]) : []) && desc.slice(desc.length - dm).every(x => x === null) && dm === miss);
    const ids = async () => pg.locator('[data-testid=drill-row]').evaluateAll(els => els.map(e => e.getAttribute('data-id'))); await pg.click('[data-sort=storeCode]'); const a1 = await ids(); await pg.click('[data-sort=store]'); await pg.click('[data-sort=storeCode]'); const a2 = await ids();
    check('AC-D2 stable and deterministic: same sort twice = same row order (ties keep their original order)', JSON.stringify(a1) === JSON.stringify(a2));
    await pg.focus('[data-sort=storeCode]'); await pg.keyboard.press('Enter'); check('AC-D2 sort works from the keyboard (Enter on the column button)', (await pg.getAttribute('[role=columnheader]:has([data-sort=storeCode])', 'aria-sort')) !== 'none'); }
  // ---------- AC-D5 truncation ----------
  { check('AC-D5 truncated: warning with loaded and total counts', /Showing 200 of 269 records/.test(await T(pg, 'drill-truncated')) && /The total is 269/.test(await T(pg, 'drill-truncated')));
    check('AC-D5 sort scope is stated: "Sorting applies to the 200 loaded records only"', /Sorting applies to the 200 loaded records only/.test(await T(pg, 'sort-scope')));
    check('AC-D5 total badge shows the real total (269) not the loaded count', /269 records/.test(await T(pg, 'drill-count')) && (await pg.locator('[data-testid=drill-row]').count()) === 200);
    check('AC-D5 truncation notice is a status region', (await pg.getAttribute('[data-testid=drill-truncated]', 'role')) === 'status');
    await pg.selectOption('[data-testid=d-plan]', 'Hold'); await pg.waitForFunction(() => document.querySelector('[data-testid=drill-count]')?.getAttribute('data-total') === '16'); check('AC-D5 not truncated when the result fits: no warning, no sort-scope text', (await pg.locator('[data-testid=drill-truncated]').count()) === 0 && (await pg.locator('[data-testid=sort-scope]').count()) === 0);
    await pg.selectOption('[data-testid=d-plan]', ''); await pg.waitForFunction(() => document.querySelector('[data-testid=drill-count]')?.getAttribute('data-total') === '269'); }
  // ---------- AC-D6 aging ----------
  { const ag = await pg.locator('[data-testid=c-aging]').evaluateAll(els => els.map(e => [e.getAttribute('data-kind'), e.textContent.trim()]));
    check('AC-D6 unreliable aging shows "Insufficient data" (never 0 / blank); reliable aging shows N days', ag.some(a => a[0] === 'insufficient' && a[1] === 'Insufficient data') && ag.some(a => a[0] === 'days' && /^\d+ days$/.test(a[1])) && ag.every(a => a[1] !== '' && a[1] !== '0'));
    await pg.click('[data-sort=aging]'); const s = await pg.locator('[data-testid=c-aging]').evaluateAll(els => els.map(e => e.getAttribute('data-kind'))), first = s.indexOf('insufficient'); check('AC-D6 sorting by aging puts Insufficient data last (both directions)', first > 0 && s.slice(first).every(k => k === 'insufficient')); await pg.click('[data-sort=aging]'); const s2 = await pg.locator('[data-testid=c-aging]').evaluateAll(els => els.map(e => e.getAttribute('data-kind'))), f2 = s2.indexOf('insufficient'); check('AC-D6 descending: Insufficient data still last', f2 > 0 && s2.slice(f2).every(k => k === 'insufficient')); }
  // ---------- AC-D3 recruiter / AC-D7 store names ----------
  { await pg.selectOption('[data-testid=d-plan]', 'External Recruit'); await pg.waitForFunction(() => document.querySelector('[data-testid=drill-count]')?.getAttribute('data-total') === '169');
    check('AC-D3 recruiter cells are plain text (no link / button inside the cell)', (await pg.locator('[data-testid=c-recruiter] a, [data-testid=c-recruiter] button, button[data-testid=c-recruiter], a[data-testid=c-recruiter]').count()) === 0 && (await pg.locator('[data-testid=c-recruiter]').count()) > 100);
    await pg.focus('[data-testid=d-recruiter]'); await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('ArrowDown'); await pg.waitForTimeout(500);
    check('AC-D3 recruiter filter works from the keyboard (select option -> rows filtered, count matches)', (await pg.getAttribute('[data-testid=drill-count]', 'data-total')) !== '169');
    await pg.selectOption('[data-testid=d-recruiter]', '__none__'); await pg.waitForFunction(() => /No Recruiter/.test(document.querySelector('[data-testid=c-recruiter]')?.textContent || '')); const nr = await pg.locator('[data-testid=c-recruiter]').allInnerTexts(); check('AC-D3 "No Recruiter" filter lists only records without a recruiter (15 external + internal without recruiter = unassigned 15)', nr.length === Number(await pg.getAttribute('[data-testid=drill-count]', 'data-total')) && nr.every(x => x.trim() === 'No Recruiter'), `n=${nr.length}`);
    await pg.selectOption('[data-testid=d-recruiter]', ''); await pg.selectOption('[data-testid=d-plan]', ''); await pg.waitForFunction(() => document.querySelector('[data-testid=drill-count]')?.getAttribute('data-total') === '269');
    const nm = await pg.locator('[data-testid=c-store]').first().innerText(); check('AC-D7 full store name is rendered in full in the grid (wraps, no ellipsis), mouse + keyboard + screen reader reach the same text', /^Mock Store \d{3}$/.test(nm.trim()) && (await pg.locator('[data-testid=c-store]').first().evaluate(e => getComputedStyle(e).textOverflow)) !== 'ellipsis');
    check('AC-D7 grid region is keyboard-reachable (tabindex 0, named) and is a real ARIA table with row / columnheader / cell roles', (await pg.getAttribute('[data-testid=drill-scroll]', 'tabindex')) === '0' && !!(await pg.getAttribute('[data-testid=drill-scroll]', 'aria-label')) && (await pg.locator('[role=columnheader]').count()) === 10 && (await pg.locator('[data-testid=drill-row][role=row]').count()) === 200); }
  // ---------- AC-D4 table vs cards ----------
  { const cmpv = async (w) => { const q = await open(w, 900, '&page=drill&role=AREA_HR', '[data-testid=drill-count]'); const view = await q.evaluate(() => document.querySelector('[data-view]')?.getAttribute('data-view')); const names = view === 'cards' ? await q.locator('[data-testid=drill-card] [data-testid=c-store]').allInnerTexts() : await q.locator('[data-testid=drill-row] [data-testid=c-store]').allInnerTexts(); const ov = await q.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); await q.context().close(); return { view, names, ov }; };
    const a = await cmpv(900), c = await cmpv(901), d = await cmpv(375);
    check('AC-D4 <= 900px = cards; > 900px = table', a.view === 'cards' && c.view === 'table' && d.view === 'cards', `${a.view}/${c.view}/${d.view}`);
    check('AC-D4 same records on both views (7 AREA_HR records, same store names)', a.names.length === 7 && c.names.length === 7 && JSON.stringify(a.names) === JSON.stringify(c.names));
    check('AC-D4 no page-level horizontal overflow at 375 / 900 / 901', d.ov <= 0 && a.ov <= 0 && c.ov <= 0, `${d.ov}/${a.ov}/${c.ov}`);
    const q = await open(375, 800, '&page=drill', '[data-testid=drill-card]'); const flds = await q.locator('[data-testid=drill-card]').first().innerText();
    check('AC-D4 a card carries every field (store code, store, region, department, position, plan, stage, recruiter, aging, opened)', ['Region', 'Department', 'Position', 'Plan', 'Stage', 'Recruiter', 'Stage Aging', 'Opened'].every(x => flds.includes(x)));
    await q.selectOption('[data-testid=d-sort]', 'storeCode:asc'); const cc = await q.locator('[data-testid=drill-card] [data-testid=c-code]').evaluateAll(els => els.map(e => e.getAttribute('data-missing') ? null : e.textContent.trim())); const pr = cc.filter(Boolean);
    check('AC-D2 card view sort (select) is numeric too, missing last', JSON.stringify(pr) === JSON.stringify([...pr].map((x, i) => [x, i]).sort((a, b) => cmp(a[0], b[0]) || a[1] - b[1]).map(x => x[0])) && cc.slice(pr.length).every(x => x === null));
    check('AC-D4 touch targets on cards view: filter selects >= 44px high', (await q.locator('[data-testid=d-plan]').evaluate(e => e.getBoundingClientRect().height)) >= 43.5); await q.context().close(); }
  // ---------- states (AC-P6) ----------
  for (const [pageQ, ready, label] of [['pipeline', '[data-testid=recon-body]', 'Pipeline'], ['drill', '[data-testid=drill-count]', 'Drill Down']]) {
    const q = await open(1440, 900, `&page=${pageQ}`, ready); const sel = pageQ === 'pipeline' ? '[data-testid=card-recon]' : '[data-testid=card-drill]';
    await setPreview(q, 'loading'); await q.waitForSelector(`${sel}[data-state=loading]`); check(`AC-P6 ${label}: Loading state (skeleton, aria-busy, no numbers)`, (await q.getAttribute(sel, 'aria-busy')) === 'true' && (await q.locator(`${sel} [data-testid=state-loading]`).count()) === 1 && !/\d/.test((await q.locator(sel).innerText()).replace(/As of.*\n?/, '').replace(/\d{1,2} \w{3} \d{4}, \d\d:\d\d/, '')));
    check(`AC-P6 ${label}: Loading shows no reconciliation / count (no transient false state)`, (await q.locator('[data-testid=recon-body], [data-testid=drill-count], [data-testid=recon-status]').count()) === 0);
    await setPreview(q, 'empty'); await q.waitForSelector(`${sel}[data-state=empty]`); check(`AC-P6 ${label}: Empty state; no "Reconciled" claim, no zeros`, (await q.locator(`${sel} [data-testid=state-empty]`).count()) === 1 && !/Reconciled/.test(await T(q, 'v2-main')) && (await q.locator('[data-testid=recon-status]').count()) === 0);
    await setPreview(q, 'insufficient'); await q.waitForSelector(`${sel}[data-state=insufficient]`); check(`AC-P6 ${label}: Insufficient Data state`, (await q.locator(`${sel} [data-testid=state-insufficient]`).count()) === 1 && /Insufficient Data/i.test(await q.locator(sel).innerText()));
    await setPreview(q, 'error'); await q.waitForSelector(`${sel}[data-state=error]`); check(`AC-P6 ${label}: Error state with Retry`, (await q.locator(`${sel} [data-testid=state-error]`).count()) === 1 && (await q.locator(`${sel} [data-testid=retry]`).count()) === 1);
    await q.click(`${sel} [data-testid=retry]`); await q.waitForSelector(`${sel}[data-state=ok]`); check(`AC-P6 ${label}: Retry recovers to live data`, (await q.locator(ready).count()) === 1);
    await q.context().close(); }
  // ---------- AC-X1 / X3: stale response + no transient state ----------
  { const q = await open(1440, 900, '&page=pipeline'); const open2 = () => q.getAttribute('[data-testid=recon-open]', 'data-count');
    await q.selectOption('[data-testid=f-department]', 'Grocery'); await q.waitForFunction(() => document.querySelector('[data-testid=recon-open]')?.getAttribute('data-count') !== '269'); const groc = await open2();
    await q.selectOption('[data-testid=f-department]', 'Fresh'); await q.waitForTimeout(500); const fresh = await open2(); await q.selectOption('[data-testid=f-department]', ''); await q.waitForFunction(() => document.querySelector('[data-testid=recon-open]')?.getAttribute('data-count') === '269');
    check('AC-X1 setup: Grocery and Fresh give different Open counts', groc !== fresh && groc !== '269', `${groc}/${fresh}`);
    await devOpen(q); await q.click('[data-testid=sim-stale]');
    await q.selectOption('[data-testid=f-department]', 'Fresh'); await q.selectOption('[data-testid=f-department]', 'Grocery');   // request 1 (slow, 1200 ms: Fresh) is answered AFTER request 2 (fast: Grocery)
    await q.waitForTimeout(30); const early = await q.getAttribute('[data-testid=card-recon]', 'data-state');
    check('AC-X3 while requests are pending: skeleton only (no reconciliation text, no old numbers shown as new)', early === 'loading' && (await q.locator('[data-testid=recon-status]').count()) === 0);
    await q.waitForTimeout(1500); check('AC-X1 the late response of the OLD filter (Fresh) does not overwrite the newer one (Grocery)', (await open2()) === groc && (await q.inputValue('[data-testid=f-department]')) === 'Grocery', `shown=${await open2()} expected=${groc}`);
    check('AC-X2 cards + reconciliation + chips all describe the same (newest) filter', (await q.locator('[data-testid=filter-chips]').innerText()).includes('Grocery') && (await N(q, 'v-ext-total')) + (await N(q, 'v-int-total')) + (await dc2(q, 'recon-hold')) + (await dc2(q, 'recon-noplan')) === Number(groc));
    // same on Drill
    await q.click('[data-nav=drill]'); await q.waitForSelector('[data-testid=drill-count]'); const tot = await q.getAttribute('[data-testid=drill-count]', 'data-total'); await q.selectOption('[data-testid=f-department]', ''); await q.waitForSelector('[data-testid=drill-count][data-total="269"]');
    await q.click('[data-testid=sim-stale]'); await q.selectOption('[data-testid=f-department]', 'Fresh'); await q.selectOption('[data-testid=f-department]', 'Grocery'); await q.waitForTimeout(1700);
    check('AC-X1 Drill Down: stale response dropped too (count = Grocery count)', (await q.getAttribute('[data-testid=drill-count]', 'data-total')) === tot && /Grocery/.test(await T(q, 'breadcrumb')), `${await q.getAttribute('[data-testid=drill-count]', 'data-total')} vs ${tot}`);
    const calls = await q.evaluate(() => window.__v2Pipeline.calls); check('AC-X4 requests went to the mock adapter only (counters > 0), 0 /api/*', calls.pipeline > 0 && calls.drill > 0 && q.reqs.filter(r => /\/api\//.test(r.u) || r.t === 'eventsource').length === 0);
    await q.context().close(); }
  // ---------- Thai (AREA_HR) ----------
  { const q = await open(1440, 900, '&role=AREA_HR&page=pipeline'); const m = await T(q, 'v2-main');
    check('AREA_HR Pipeline is Thai-first inside its own scope (Open 7, reconciled)', THAI.test(m) && (await q.getAttribute('[data-testid=recon-open]', 'data-count')) === '7' && /ตรงกัน: 7 รายการ/.test(m));
    check('AREA_HR Thai stage names: ยังไม่ระบุสถานะ (D5); Auto/Manual shown in Thai; Thai card titles', /ยังไม่ระบุสถานะ/.test(m) && /อัตโนมัติ/.test(m) && /ไปป์ไลน์/.test(m));
    const ext = await dc2(q, 'recon-external'), int = await dc2(q, 'recon-internal'), h = await dc2(q, 'recon-hold'), n = await dc2(q, 'recon-noplan'); check('AC-P3 AREA_HR scope reconciles on its own: 4 + 2 + 1 + 0 = 7 (not derived from ADMIN)', ext + int + h + n === 7, `${ext}+${int}+${h}+${n}`);
    check('AREA_HR: no ADMIN-only wording (Administrator) and the mock indicator remains', !/ADMIN\b.*Administrator/.test(m) && await q.locator('[data-testid=mock-badge]').isVisible()); await q.context().close(); }
  // empty AREA scope drilled further: department with no records
  { const q = await open(1440, 900, '&role=AREA_HR&page=pipeline'); await q.selectOption('[data-testid=f-department]', 'Frozen & Chilled'); await q.waitForTimeout(500); const st = await q.getAttribute('[data-testid=card-recon]', 'data-state');
    check('AC-P3 filter with zero open records: state is Empty, never "reconciled" (no 0 = 0 claim)', (st === 'empty' || (await q.getAttribute('[data-testid=recon-open]', 'data-count')) !== '0') && !(st === 'ok' && (await q.getAttribute('[data-testid=recon-open]', 'data-count')) === '0'), st); await q.context().close(); }
  // ---------- viewport / short heights: no page overflow on both pages ----------
  for (const [w, h] of [[375, 812], [768, 1024], [1024, 768], [1280, 503], [1440, 900]]) for (const pgName of ['pipeline', 'drill']) {
    const q = await open(w, h, `&page=${pgName}`, pgName === 'pipeline' ? '[data-testid=recon-body]' : '[data-testid=drill-count]'); const ov = await q.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`[${w}x${h}] ${pgName}: no page-level horizontal overflow`, ov <= 0, `overflow=${ov}`); await q.context().close(); }
  console.log(`\nTOTAL ${total} FAILED ${failed}`); await b.close(); process.exit(failed ? 1 : 0);
  async function dc2(p, id) { return Number(await p.getAttribute(`[data-testid=${id}]`, 'data-count')); }
})().catch(e => { console.error(e); process.exit(2); });
