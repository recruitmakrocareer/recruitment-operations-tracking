// Playwright mock: responsive check. 4 widths x 3 roles (HR_STORE, AREA_HR, ADMIN). Screenshots go to apps/web/test-results/responsive/ (git-ignored, never committed).
// Page-level screens are full-page shots taken after scrollTo(0,0); overlays (drawer, dialogs, tooltips, menus) are viewport shots (they are position:fixed).
// Measured per screen: horizontal overflow; touch targets (<=768px: all >= 44x44 hard check; >=1280px: >= 24x24 hard check, count below 44 reported);
// spacing between targets (<=768px: touching / overlapping targets fail, gaps < 8px are listed); tooltips stay inside the viewport and open by tap and by hover.
// New states (<=768px only): report-vacancy form, confirm dialog, saved panel (HR_STORE / AREA_HR); Add position form (ADMIN); cancel-report dialog; filter menu; dashboard tooltips; Positions tooltip.
// Run (vite preview on :4173): NODE_PATH=$(npm root -g) node apps/web/test/responsive.e2e.cjs
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const OUT = path.join(__dirname, '..', 'test-results', 'responsive'); fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (f.endsWith('.png')) fs.unlinkSync(path.join(OUT, f));
const LONG_STORE = 'สาขาที่มีชื่อยาวมากๆๆๆ ลาดพร้าวพระราม9ถนนรัชดาภิเษกกรุงเทพมหานคร';
const LONG_POS = 'Assistant Fresh & Frozen Department Manager (Trainee) of the Very Long Position Title Example';
const base = { store_code: '001', store_name: LONG_STORE, department: 'Bakery', level: 'Section Manager', row_version: '1', headcount: 1, has_budget: true, recruiter_unlisted: false };
const open = { ...base, vacancy_id: 1, vacancy_no: 'VAC-000001', position_title: LONG_POS, is_open: true, row_type: 'open', cycle_no: 1, cycle_closed_at: null, fulfillment_plan: 'External Recruit', recruitment_status: 'Recruiting', recruiter: 'Somchai', vacancy_reason: 'Resignation', incumbent_effective_date: '2026-12-01', requested_start_date: '2026-12-15', requested: 1, dq: [] };
const filled = { row_type: 'filled', row_key: 'f:1', vacancy_id: null, ...base, department: 'Produce', level: 'Section Manager', position_title: 'Produce Lead', filled_hc: 1, budget_hc: 1, closed_vacancy_id: null, dq: [] };
const rows = [open, { ...open, vacancy_id: 2, vacancy_no: 'VAC-000002', position_title: 'Dairy Lead', department: 'Dairy', recruiter: null }, filled];
const lk = { domains: { fulfillment_plan: ['External Recruit', 'Internal Promote', 'Internal Transfer', 'Hold'].map(c => ({ code: c, label: c })), recruitment_status: ['Recruiting', 'Review CV', 'Interview', 'Hiring', 'Onboarding', 'Closed'].map(c => ({ code: c, label: c })), internal_progress: [{ code: 'In Progress', label: 'In Progress' }], hold_status: [{ code: 'Hold', label: 'Hold' }], vacancy_reason: [{ code: 'Resignation', label: 'พนักงานลาออก (Resignation)' }, { code: 'Other', label: 'อื่นๆ (ระบุ)' }] }, stores: [{ code: '001', name: LONG_STORE, last_confirmed_on: null }], departments: ['Bakery', 'Dairy'], levels: ['Section Manager'], recruiters: ['Somchai'], facets: { levels: ['Section Manager'], regions: ['BKK'], recruiters: ['Somchai'] } };
const kpi = { budget_positions_total: 3008, total: 323, open: 120, dq_rate: 0.1, dq_rows: 3, confirmed_7d: 1, time_to_fill: { cycles: 4, avg_days: 10.9 }, aging: { '0-30': 1, '31-60': 0, '61-90': 0, '>90': 0, 'ยังไม่เริ่มสรรหา': 1 }, pipeline: { Recruiting: 1 }, pipeline_internal: { 'In Progress': 1 }, by_region: { BKK: 2 }, by_plan: { 'External Recruit': 1 }, workload: [{ recruiter: 'Somchai', open: 1, avg_aging: 5, aging_n: 1 }] };
const owners = { rows: Array.from({ length: 6 }, (_, i) => ({ department: 'Department with a rather long name number ' + i, recruiter: null, vacancies: 3, unassigned: 1 })), recruiters: ['Somchai'] };
const master = { rows: [{ recruiter_id: 1, display_name: 'Somchai', email: 'somchai.very.long.address@cpaxtra.co.th', is_active: 1, vacancies: 3, open_vacancies: 2, owner_departments: 1 }, { recruiter_id: 2, display_name: 'Old', email: 'o@x.co', is_active: 0, vacancies: 1, open_vacancies: 0, owner_departments: 0 }], unlisted: [] };
const ROLES = { HR_STORE: { stores: ['001'], editable: [], can_report_vacancy: true, can_add_position: false, can_comment: true, can_config_owners: false, can_reopen: true, can_void: true, status_edit: { external: false, internal: true } },
  AREA_HR: { stores: ['001'], editable: [], can_report_vacancy: true, can_add_position: false, can_comment: true, can_config_owners: false, can_reopen: true, can_void: true, status_edit: { external: false, internal: true } },
  ADMIN: { stores: null, editable: ['fulfillment_plan', 'recruiter'], can_report_vacancy: true, can_add_position: true, can_comment: true, can_config_owners: true, can_reopen: true, can_void: true, status_edit: { external: true, internal: true } },
  TA: { stores: null, editable: ['recruiter'], can_report_vacancy: false, can_add_position: false, can_comment: true, can_config_owners: false, can_reopen: true, can_void: true, status_edit: { external: true, internal: true } },
  EXEC: { stores: null, editable: [], can_report_vacancy: false, can_add_position: false, can_comment: false, can_config_owners: false, can_reopen: false, can_void: false, status_edit: { external: false, internal: false } } };
const EMAIL = { TA: 'ta@demo.local', EXEC: 'exec@demo.local' }; // mock identities only, no real login

const WIDTHS = [375, 768, 1280, 1920];
const out = []; let failed = 0; let shots = 0;

/** in-page measurement: overflow, targets (size + spacing) */
const probe = () => {
  const de = document.documentElement; const over = de.scrollWidth - de.clientWidth;
  // with an overlay open (drawer / dialog / menu) only its own targets count: the page behind it is covered, not tappable
  const ov = [...document.querySelectorAll('.drawer, [role=alertdialog], [role=dialog], [role=menu]')].filter(e => e.getBoundingClientRect().width > 0).pop();
  const els = [...(ov || document).querySelectorAll('button, a[href], select, input:not([type=hidden]), [role=button], [role=tab], [role=menuitem], summary, textarea')].filter(e => {
    const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.display === 'none') return false; const r = e.getBoundingClientRect();
    if (!r.width || !r.height) return false; if (e.type === 'checkbox' || e.type === 'radio' || e.closest('.sr-only') || e.classList.contains('sr-only')) return false;
    if (e.closest('[aria-hidden=true]')) return false; return true; });
  const t = els.filter(e => !els.some(o => o !== e && e.contains(o))).map(e => ({ n: ((e.getAttribute('aria-label') || e.textContent || e.tagName).trim().replace(/\s+/g, ' ')).slice(0, 28), r: e.getBoundingClientRect(), menu: e.getAttribute('role') === 'menuitem', el: e }));
  // sticky footer (ADMIN Add position): a control that sits behind it right now is NOT skipped. It is scrolled into view (scroll-padding keeps it clear of the footer) and measured again there;
  // against the footer buttons only that scrolled position counts. `behind` = controls that were under the footer before scrolling, `still` = controls still under it afterwards.
  const foot = document.querySelector('.dfoot'); let behind = 0, still = 0;
  if (foot) { const f = foot.getBoundingClientRect(); const hit = r => r.bottom > f.top && r.top < f.bottom;
    for (const x of t) { x.foot = !!x.el.closest('.dfoot'); x.rf = x.r; if (x.foot || !hit(x.r)) continue; behind++; x.el.scrollIntoView({ block: 'center' }); x.rf = x.el.getBoundingClientRect(); if (hit(x.rf)) still++; }
    ov?.scrollTo?.(0, 0); }
  const small = t.filter(x => x.r.width < 43.5 || x.r.height < 43.5).map(x => `${x.n} ${Math.round(x.r.width)}x${Math.round(x.r.height)}`);
  const tiny = t.filter(x => x.r.width < 23.5 || x.r.height < 23.5).map(x => `${x.n} ${Math.round(x.r.width)}x${Math.round(x.r.height)}`);
  const minW = Math.round(Math.min(...t.map(x => x.r.width), 9999)), minH = Math.round(Math.min(...t.map(x => x.r.height), 9999));
  const touching = [], close = [];
  for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) {
    // list items of an open menu are stacked full-width rows that are each >= 44px tall: a 2px line between them is not a mis-tap risk (WCAG 2.5.8: targets >= 24px need no spacing)
    if (t[i].menu && t[j].menu) continue;
    const a = t[j].foot ? t[i].rf ?? t[i].r : t[i].r, b = t[i].foot ? t[j].rf ?? t[j].r : t[j].r; const dx = Math.max(b.left - a.right, a.left - b.right), dy = Math.max(b.top - a.bottom, a.top - b.bottom);
    const gap = Math.max(dx, dy); // negative on both axes = overlapping boxes
    const label = `${t[i].n} | ${t[j].n} (${Math.round(gap)}px)`;
    if (dx < 0 && dy < 0) touching.push('overlap: ' + label); else if (gap < 4) touching.push('touching: ' + label); else if (gap < 8) close.push(label);
  }
  return { over, small, tiny, touching, close, n: t.length, minW, minH, behind, still, hasFoot: !!foot };
};

async function run(role, perms, w) {
  const L = []; const res = []; const tag = `${role}@${w}`; const log = (ok, n, extra = '') => { L.push(`${ok ? 'ok  ' : 'FAIL'} ${tag} ${n}${extra ? ' :: ' + extra : ''}`); res.push({ role, w, ok, n, extra }); if (!ok) failed++; };
  const info = (n, extra) => L.push(`info ${tag} ${n} :: ${extra}`);
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 600 ? 800 : 900 }, hasTouch: w < 900 }); const pg = await ctx.newPage(); pg.setDefaultTimeout(6000);
  await pg.route('**/api/**', async r => { const u = new URL(r.request().url()); const j = o => r.fulfill({ json: o }); if (u.pathname.endsWith('/events')) return r.abort();
    if (u.pathname === '/api/me') return j({ email: EMAIL[role] || 'u@x.co', name: role, role, ...perms }); if (u.pathname === '/api/lookups') return j(lk); if (u.pathname === '/api/kpi') return j(kpi);
    if (u.pathname === '/api/admin/owners') return j(owners); if (u.pathname === '/api/admin/recruiters') return j(master);
    if (u.pathname === '/api/budget/summary') return j({ budget_hc: 10, open_vacancy_hc: 4, no_budget_hc: 1, vacancy_rate: 0.4, over_budget_groups: 0, by_level: [] }); if (u.pathname === '/api/budget/no-budget') return j({ groups: 0, open_vacancy_hc: 0, rows: [] });
    if (u.pathname === '/api/admin/voids') return j({ days: 90, total: 0, by_store: [], recent: [] });
    if (u.pathname === '/api/vacancies' && r.request().method() === 'POST') return j({ vacancy_id: 5, row_version: '1', headcount: 1, store_code: '001' });
    if (u.pathname === '/api/vacancies') return j({ rows, total: rows.length, truncated: false }); const m = u.pathname.match(/^\/api\/vacancies\/(\d)$/); if (m) return j(rows[Number(m[1]) - 1]);
    return j({ rows: [] }); });
  const top = () => pg.evaluate(() => { window.scrollTo(0, 0); document.querySelectorAll('.drawer, .tablewrap').forEach(e => { e.scrollTop = 0; }); });
  const snap = async (n, full) => { await top(); await pg.waitForTimeout(120); await pg.screenshot({ path: path.join(OUT, `${role}-${w}-${n}.png`), fullPage: !!full }); shots++; };
  const audit = async view => {
    const r = await pg.evaluate(probe); const mobile = w <= 768;
    log(r.over <= 0, `${view}: no horizontal overflow`, `scrollWidth - clientWidth = ${r.over}px`);
    if (r.hasFoot) log(r.still === 0, `${view}: sticky footer: no control stays behind it once scrolled into view`, `measured ${r.n} controls (old probe skipped ${r.behind} behind the footer, measured ${r.n - r.behind}); behind before scrolling ${r.behind}, still behind after ${r.still}`);
    if (mobile) { log(r.small.length === 0, `${view}: touch targets >= 44x44 (${r.n} checked)`, r.small.length ? r.small.slice(0, 6).join('; ') : `smallest ${r.minW}x${r.minH}`); log(r.touching.length === 0, `${view}: no touching (<4px) / overlapping targets`, r.touching.slice(0, 5).join('; ') || 'none'); if (r.close.length) info(`${view}: targets closer than 8px`, r.close.slice(0, 5).join('; ')); }
    else { log(r.tiny.length === 0, `${view}: pointer targets >= 24x24 (${r.n} checked)`, r.tiny.length ? r.tiny.slice(0, 6).join('; ') : `smallest ${r.minW}x${r.minH}`); info(`${view}: targets below 44x44 (desktop, measure only)`, `${r.small.length} of ${r.n}${r.small.length ? ' e.g. ' + r.small.slice(0, 4).join('; ') : ''}`);
      // desktop (fine pointer): targets are >= 24px, so WCAG 2.5.8 needs no extra spacing; touching / overlapping is reported, not failed
      if (r.touching.length) info(`${view}: touching / overlapping targets (desktop, measure only)`, r.touching.slice(0, 5).join('; ')); }
  };
  /** open a tooltip by tap or hover; measure it against the viewport */
  const tipBox = () => pg.evaluate(() => { const c = document.querySelector('[role=tooltip]'); if (!c) return null; const b = c.getBoundingClientRect(); const h = document.querySelector('header'); return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: innerWidth, h: innerHeight, hb: h ? h.getBoundingClientRect().bottom : 0 }; });
  const tip = async (btn, mode, name) => {
    await pg.keyboard.press('Escape'); await pg.mouse.move(1, 1); await pg.waitForTimeout(150);
    await btn.scrollIntoViewIfNeeded(); await pg.waitForTimeout(100); if (mode === 'tap') await btn.tap(); else await btn.hover();
    const opened = await pg.locator('[role=tooltip]').first().waitFor({ state: 'visible', timeout: 1800 }).then(() => true).catch(() => false);
    log(opened, `${name}: tooltip opens by ${mode}`, opened ? 'opened' : 'no tooltip appeared');
    if (opened) {
      await pg.waitForTimeout(150); const r = await tipBox();
      log(r.l >= -0.5 && r.r <= r.w + 0.5 && r.t >= -0.5 && r.b <= r.h + 0.5, `${name}: tooltip (${mode}) inside the screen`, `box x ${Math.round(r.l)}..${Math.round(r.r)} of ${r.w}, y ${Math.round(r.t)}..${Math.round(r.b)} of ${r.h}`);
      log(r.hb <= 0 || r.t >= r.hb - 0.5, `${name}: tooltip (${mode}) does not cover the header / tabs`, `tooltip top ${Math.round(r.t)} vs header bottom ${Math.round(r.hb)}`);
      await pg.screenshot({ path: path.join(OUT, `${role}-${w}-${name}-${mode}.png`) }); shots++;
      if (mode === 'tap') {
        await pg.keyboard.press('Escape'); await pg.waitForTimeout(200); log((await pg.locator('[role=tooltip]').count()) === 0, `${name}: Esc closes the tooltip`);
        await btn.tap(); await pg.locator('[role=tooltip]').first().waitFor({ state: 'visible', timeout: 1500 }).catch(() => {});
        { const pt = await pg.evaluate(() => { const h = document.querySelector('main h2, .pagehead h2'); const y = h ? Math.round(h.getBoundingClientRect().top + h.getBoundingClientRect().height / 2) : 120; const e = document.elementFromPoint(2, y); return { y, el: e ? e.tagName + '.' + (e.className || '').toString().slice(0, 30) : 'none' }; }); info(`${name}: outside tap point`, `x=2 y=${pt.y} -> ${pt.el}`); await pg.touchscreen.tap(2, pt.y); } await pg.waitForTimeout(250); log((await pg.locator('[role=tooltip]').count()) === 0, `${name}: a tap outside closes the tooltip`);
      }
    }
    await pg.keyboard.press('Escape'); await pg.mouse.move(1, 1); await pg.waitForTimeout(150);
  };
  const mobile = w <= 768;
  const closeDrawer = async () => { await pg.keyboard.press('Escape'); await pg.waitForTimeout(250); if (await pg.getByRole('alertdialog').count()) await pg.getByRole('button').filter({ hasText: /Discard|ทิ้ง|ไม่บันทึก/ }).first().click().catch(() => {}); await pg.waitForTimeout(200); };

  try {
    await pg.goto('http://localhost:4173/'); await pg.waitForSelector('td[data-label], .areapick, [data-testid=list]', { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(400);
    if (role === 'AREA_HR') { await audit('store picker'); await snap('picker', true); await pg.locator('.areapick button').first().click(); await pg.waitForSelector('td[data-label]', { timeout: 5000 }).catch(() => {}); await pg.waitForTimeout(300); }
    await audit('list'); await snap('list', true);
    // header tabs: the text stays inside every tab button (scrollWidth <= clientWidth), at every width, for every role
    { const tb = await pg.evaluate(() => [...document.querySelectorAll('header nav button')].map(b => ({ t: b.textContent.trim().slice(0, 14), w: Math.round(b.getBoundingClientRect().width * 10) / 10, over: b.scrollWidth - b.clientWidth })));
      log(tb.length > 0 && tb.every(x => x.over <= 0), 'header tabs: text inside each tab button (scrollWidth <= clientWidth)', tb.map(x => `${x.t} ${x.w}px over ${x.over}`).join('; ')); }
    // header tabs: no tab overlaps another, none crosses the screen edge, every tab is >= 44px high at <=768px (ADMIN: the settings tab may sit on a 2nd row)
    { const tr = await pg.evaluate(mobile => { const bs = [...document.querySelectorAll('header nav button')].map(b => ({ t: b.textContent.trim().slice(0, 14), r: b.getBoundingClientRect() })); const bad = [];
        bs.forEach((x, i) => { if (x.r.left < -0.5 || x.r.right > innerWidth + 0.5) bad.push(`${x.t} outside screen ${Math.round(x.r.left)}..${Math.round(x.r.right)} of ${innerWidth}`); if (mobile && x.r.height < 43.5) bad.push(`${x.t} height ${Math.round(x.r.height)}`);
          bs.slice(i + 1).forEach(y => { if (!(x.r.right <= y.r.left + 0.5 || y.r.right <= x.r.left + 0.5 || x.r.bottom <= y.r.top + 0.5 || y.r.bottom <= x.r.top + 0.5)) bad.push(`${x.t} overlaps ${y.t}`); }); });
        const rows = new Set(bs.map(x => Math.round(x.r.top))).size; return { bad, rows, over: document.documentElement.scrollWidth - document.documentElement.clientWidth }; }, mobile);
      log(tr.bad.length === 0 && tr.over <= 0, 'header tabs: no overlap, inside the screen, >= 44px high (<=768px), page not wider than the screen', `${tr.bad.join('; ') || 'ok'}; tab rows ${tr.rows}; page overflow ${tr.over}px`); }
    // header: sticky or not, height, store name on one line (ellipsis + title)
    const hd = await pg.evaluate(() => { const h = document.querySelector('header'); const sc = document.querySelector('header .scope'); const sb = document.querySelector('.storebox b'); const lh = e => parseFloat(getComputedStyle(e).lineHeight) || 18;
      return { pos: getComputedStyle(h).position, hh: Math.round(h.getBoundingClientRect().height), sch: sc ? Math.round(sc.getBoundingClientRect().height) : 0, scl: sc ? lh(sc) : 18, title: sc ? sc.title : '', sbh: sb ? Math.round(sb.getBoundingClientRect().height) : 0, sbl: sb ? lh(sb) : 18, sbt: sb ? sb.title : '' }; });
    info('header', `position=${hd.pos}, height ${hd.hh}px of ${w < 600 ? 800 : 900}px viewport`);
    if (mobile) { log(hd.sch <= hd.scl * 1.6 && hd.title.length > 0, 'header: store / scope text on one line with a title', `text height ${hd.sch}px (line ${Math.round(hd.scl)}px)`);
      if (hd.sbh) log(hd.sbh <= hd.sbl * 1.6 && hd.sbt.length > 0, 'store line under the tabs: one line with a title', `height ${hd.sbh}px (line ${Math.round(hd.sbl)}px)`); }
    if (w <= 480) log(hd.pos !== 'sticky', 'header is not sticky at <=480px (it scrolls away)', `position=${hd.pos}, height ${hd.hh}px`);
    // C1 / C2: in the card layout the store code sits on the same line as the store name, the reason text uses the full width
    if (w <= 900) { const c = await pg.evaluate(() => { const st = [...document.querySelectorAll('.cellval')].find(e => e.querySelector('small') && !e.querySelector('.opened-info')); const oi = document.querySelector('.cellval .opened-info');
        const q = e => e.getBoundingClientRect(); const out = {}; if (st) { const n = q(st.querySelector('.trunc')), k = q(st.querySelector('small')); out.sameLine = k.top >= n.top - 1 && k.bottom <= n.bottom + 2; out.codeW = Math.round(k.width); out.codeH = Math.round(k.height); }
        if (oi) { const cv = oi.closest('.cellval'), td = oi.closest('td'); out.oiW = Math.round(q(oi).width); out.cvW = Math.round(q(cv).width); out.tdW = Math.round(q(td).width); out.oiH = Math.round(q(oi).height); } return out; });
      log(!!c.sameLine && c.codeH <= 24, 'store code on the same line as the store name', `code ${c.codeW}x${c.codeH}px`);
      log(c.oiW !== undefined && c.oiW >= c.cvW * 0.95 && c.cvW >= c.tdW * 0.5 && c.oiH <= 60, 'reason text uses the full width under the position title', `reason ${c.oiW}px of value area ${c.cvW}px (cell ${c.tdW}px), height ${c.oiH}px`); }
    const longOk = await pg.evaluate(t => { const el = [...document.querySelectorAll('.trunc,[title]')].find(e => e.textContent.includes(t.slice(0, 20))); if (!el) return 'no element'; const r = el.getBoundingClientRect(); const par = el.closest('td,li,div,article'); const pr = par ? par.getBoundingClientRect() : { right: innerWidth }; return (r.right <= pr.right + 1 && (el.title || el.querySelector('[title]'))) ? 'ok' : 'bad ' + r.right + ' > ' + pr.right + ' title=' + el.title; }, LONG_POS);
    log(longOk === 'ok', 'list: long position title stays inside its cell and has a title', longOk);
    if (mobile) { await pg.locator('[data-filter-trigger]').click(); await pg.waitForSelector('[role=menu]', { timeout: 3000 }).catch(() => {}); await audit('filter menu'); await snap('filter-menu', false); await pg.keyboard.press('Escape'); await pg.waitForTimeout(200); }
    // drawer of an open position (+ cancel-report dialog)
    await pg.locator('tbody tr').filter({ hasText: 'Bakery' }).first().click().catch(() => {}); await pg.waitForSelector('.drawer', { timeout: 3000 }).catch(() => {}); await pg.waitForTimeout(300);
    if (await pg.locator('.drawer').count()) {
      await audit('drawer'); await snap('drawer', false);
      if (mobile && perms.can_void) { await pg.getByRole('button', { name: /^(Cancel report|ยกเลิกการแจ้ง)$/ }).first().click().catch(() => {}); if (await pg.getByRole('alertdialog').count()) { await audit('dialog: cancel report'); await snap('dialog-cancel', false); await pg.getByRole('button', { name: /^(Cancel|ยกเลิก)$/ }).last().click().catch(() => {}); await pg.waitForTimeout(200); } else log(false, 'dialog: cancel report opens', 'no alertdialog'); }
      await closeDrawer();
    }
    // "แจ้งตำแหน่งว่าง" form -> confirm dialog -> saved panel (store HR roles)
    if (mobile && (role === 'HR_STORE' || role === 'AREA_HR')) {
      await pg.getByRole('button', { name: /^(แจ้งตำแหน่งว่าง|Report a vacancy)$/ }).first().click(); await pg.waitForSelector('.drawer', { timeout: 3000 }); await pg.waitForTimeout(300);
      await audit('report-vacancy form'); await snap('report-form', false);
      await pg.locator('.drawer .infobox select').selectOption('Resignation'); await pg.locator('#f-effective').fill('2026-12-01'); await pg.locator('#f-start').fill('2026-12-15');
      await pg.locator('.drawer').getByRole('button', { name: /^(บันทึก|Save)$/ }).click(); await pg.getByRole('alertdialog').waitFor();
      await audit('dialog: confirm report'); await snap('dialog-confirm', false);
      await pg.getByRole('button', { name: /^(ยืนยันแจ้งตำแหน่งว่าง|Confirm report)$/ }).click(); await pg.waitForSelector('[data-testid=reported]');
      await audit('saved panel'); await snap('reported', false);
      { const done = pg.getByTestId('reported').getByRole('button').first(); await done.scrollIntoViewIfNeeded(); await pg.waitForTimeout(300);
        const t = await pg.evaluate(() => { const br = document.querySelector('[data-testid=reported] button').getBoundingClientRect(); const ts = [...document.querySelectorAll('[data-sonner-toast]')].map(e => e.getBoundingClientRect()); return { n: ts.length, hit: ts.some(r => !(r.right <= br.left || r.left >= br.right || r.bottom <= br.top || r.top >= br.bottom)), b: Math.round(br.bottom), h: innerHeight }; });
        log(!t.hit, 'saved panel: no toast over the Done button', `toasts on screen ${t.n}, Done bottom ${t.b} of ${t.h}px`); await snap('reported-scrolled', false); }
      await pg.getByTestId('reported').getByRole('button').first().click().catch(() => {}); await pg.waitForTimeout(300);
    }
    if (mobile && role === 'ADMIN') { await pg.getByRole('button', { name: /^\+ Add position$/ }).click(); await pg.waitForSelector('.drawer', { timeout: 3000 }); await pg.waitForTimeout(300); await audit('add-position form'); await snap('add-position', false); await closeDrawer(); }
    if (role !== 'HR_STORE') {
      await pg.getByRole('button', { name: /^(Dashboard|แดชบอร์ด)/ }).click(); await pg.waitForSelector('.tile', { timeout: 4000 }).catch(() => {}); await pg.waitForTimeout(500); await audit('dashboard'); await snap('dashboard', true);
      // C3: with the page at the very top, the first card must start below the sticky header (nothing hidden)
      const hid = await pg.evaluate(() => { window.scrollTo(0, 0); const h = document.querySelector('header'); const t = document.querySelector('.tile'); if (!h || !t) return 'no header/tile'; const hb = h.getBoundingClientRect().bottom, tb = t.getBoundingClientRect().top; return tb >= hb - 1 ? 'ok' : `first card top ${Math.round(tb)} < header bottom ${Math.round(hb)}`; });
      log(hid === 'ok', 'dashboard: at scroll 0 the first card is not covered by the header', hid);
      { const g = await pg.evaluate(() => { const ov = []; document.querySelectorAll('.tile').forEach(t => { const b = t.querySelector('button[aria-label]'), ti = t.querySelector('span.min-w-0'); if (!b || !ti) return; const x = b.getBoundingClientRect(), y = ti.getBoundingClientRect(); if (!(x.right <= y.left || x.left >= y.right || x.bottom <= y.top || x.top >= y.bottom)) ov.push(ti.textContent.trim().slice(0, 24)); });
          const bars = [...document.querySelectorAll('button.w-full')]; let min = 999; for (let i = 1; i < bars.length; i++) if (bars[i].parentElement === bars[i - 1].parentElement) min = Math.min(min, Math.round(bars[i].getBoundingClientRect().top - bars[i - 1].getBoundingClientRect().bottom)); return { ov, min, bars: bars.length }; });
        log(g.ov.length === 0, 'dashboard: the ⓘ hit area does not overlap its card title', g.ov.length ? g.ov.join('; ') : 'none');
        log(g.min >= 8, 'dashboard: bar buttons (aging etc.) are >= 8px apart', `smallest gap ${g.min}px over ${g.bars} buttons`); }
      { const btns = pg.locator('.tile button[aria-label]'); const n = await btns.count(); for (const mode of (mobile ? ['tap', 'hover'] : ['hover'])) { await tip(btns.first(), mode, 'tooltip-dashboard'); if (n > 1) await tip(btns.nth(Math.min(n - 1, 3)), mode, 'tooltip-dashboard-right'); } }
      await pg.getByRole('button', { name: /^Vacancies|^รายการตำแหน่ง/ }).first().click().catch(() => {});
    }
    if (role === 'ADMIN') {
      await pg.getByRole('button', { name: 'Owner / Recruiter settings' }).click(); await pg.waitForSelector('table', { timeout: 4000 }).catch(() => {}); await pg.waitForTimeout(300);
      await audit('owner settings'); await snap('owners', true);
      const inner = await pg.evaluate(() => [...document.querySelectorAll('table')].map(t => { const f = t.closest('.tablewrap,[style*=overflow],.overflow-x-auto'); return { w: t.scrollWidth, fw: f ? f.clientWidth : -1, sc: f ? getComputedStyle(f).overflowX : '' }; }));
      log(inner.every(x => x.w <= x.fw || ['auto', 'scroll'].includes(x.sc)), 'owners: tables overflow only inside their frame', JSON.stringify(inner));
      { const o = await pg.evaluate(() => { const q = e => e.getBoundingClientRect(); const r0 = document.querySelector('tr[data-dept]'); const sel = r0.querySelector('select'), btn = [...r0.querySelectorAll('button')].pop(), dept = r0.querySelector('.trunc'); const us = document.querySelector('td.usage');
          const gaps = []; document.querySelectorAll('td.rowbtns').forEach(td => { const b = [...td.querySelectorAll('button')]; for (let i = 1; i < b.length; i++) { const a = q(b[i - 1]), c = q(b[i]); gaps.push(Math.round(Math.max(c.left - a.right, a.left - c.right, c.top - a.bottom, a.top - c.bottom))); } });
          return { iw: innerWidth, selR: Math.round(q(sel).right), btnR: Math.round(q(btn).right), deptW: Math.round(q(dept).width), deptH: Math.round(q(dept).height), usR: us ? Math.round(q(us).right) : -1, gap: gaps.length ? Math.min(...gaps) : 999 }; });
        log(o.gap >= 8, 'owners: Edit / Deactivate / Delete buttons are >= 8px apart', `smallest gap ${o.gap}px`);
        if (w <= 600) { log(o.selR <= o.iw && o.btnR <= o.iw && o.btnR > 0, 'owners (phone): Default Owner select and Save are inside the screen without sideways scrolling', `select right ${o.selR}, Save right ${o.btnR} of ${o.iw}px`);
          log(o.deptW >= 120 && o.deptH <= 60, 'owners (phone): department name is not broken word by word', `name ${o.deptW}x${o.deptH}px`); log(o.usR > 0 && o.usR <= o.iw, 'owners (phone): the "open · total" usage column is inside the screen', `right ${o.usR} of ${o.iw}px`); } }
      { const pb = (w <= 600 ? pg.locator('td.usage .infobtn') : pg.locator('th .infobtn')).first(); /* header ⓘ, or the ⓘ next to the usage value when the table is shown as cards */ for (const mode of (mobile ? ['tap', 'hover'] : ['hover'])) await tip(pb, mode, 'tooltip-positions'); }
    }
  } catch (e) { log(false, 'script step', e.message.split('\n')[0] + ' @ ' + pg.url() + (process.env.DEBUG_SHOT ? await pg.screenshot({ path: path.join(OUT, `${role}-${w}-DEBUG.png`) }).then(() => ' (debug shot)') : '')); }
  await ctx.close(); return { L, res };
}

let browser;
(async () => {
  browser = await chromium.launch(); const jobs = []; for (const [role, perms] of Object.entries(ROLES)) for (const w of WIDTHS) if (!process.env.ONLY || process.env.ONLY.split(',').includes(`${role}@${w}`)) jobs.push([role, perms, w]); // ONLY=ADMIN@375,HR_STORE@375 runs just those
  const results = []; let next = 0; await Promise.all(Array.from({ length: 4 }, async () => { while (next < jobs.length) { const j = jobs[next++]; results.push(await run(...j)); } }));
  const order = Object.keys(ROLES); results.sort((a, b) => { const k = l => { const m = l[0]?.match(/(\w+)@(\d+)/) || []; return order.indexOf(m[1]) * 10000 + Number(m[2]); }; return k(a.L) - k(b.L); });
  for (const r of results) for (const l of r.L) console.log(l);
  // PASS / FAIL per role x viewport
  console.log('\nRole x viewport (PASS / FAIL checks):'); const all = results.flatMap(r => r.res);
  for (const role of order) console.log(`  ${role.padEnd(9)} ` + WIDTHS.map(w => { const x = all.filter(a => a.role === role && a.w === w); return `${w}px ${x.filter(a => a.ok).length} PASS / ${x.filter(a => !a.ok).length} FAIL`; }).join('   |   '));
  for (const f of all.filter(a => !a.ok)) console.log(`  FAIL ${f.role}@${f.w} ${f.n} :: ${f.extra}`);
  await browser.close(); console.log(`${shots} screenshots in ${OUT}`); console.log(failed ? `${failed} FAILED` : 'all ok'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ERROR', e.message); process.exit(1); });
