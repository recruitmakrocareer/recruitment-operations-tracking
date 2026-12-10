// Playwright mock: ADMIN "Add position" sticky footer (Save + Close, errors inside it) at 375x667 and 768, and proof that editing a position / HR report vacancy are unchanged.
// Run (vite preview on :4173): NODE_PATH=$(npm root -g) node apps/web/test/add-position-footer.e2e.cjs   (SHOT=1 OUT=<dir> also saves images)
const { chromium } = require('playwright');
const base = { store_code: '001', store_name: 'Ladprao', department: 'Bakery', level: 'Section Manager', row_version: '1', headcount: 1, has_budget: true, recruiter_unlisted: false };
const open = { ...base, vacancy_id: 1, vacancy_no: 'VAC-000001', position_title: 'Baker', is_open: true, row_type: 'open', cycle_no: 1, cycle_closed_at: null, fulfillment_plan: 'External Recruit', recruitment_status: 'Recruiting', recruiter: 'Somchai', vacancy_reason: 'Resignation', incumbent_effective_date: '2026-12-01', requested_start_date: '2026-12-15', requested: 1, dq: [] };
const lk = { domains: { fulfillment_plan: [{ code: 'External Recruit', label: 'External Recruit' }], recruitment_status: [{ code: 'Recruiting', label: 'Recruiting' }], internal_progress: [{ code: 'In Progress', label: 'In Progress' }], hold_status: [{ code: 'Hold', label: 'Hold' }], vacancy_reason: [{ code: 'Resignation', label: 'Resignation' }] }, stores: [{ code: '001', name: 'Ladprao', last_confirmed_on: null }], departments: ['Bakery'], levels: ['Section Manager'], recruiters: ['Somchai'], facets: { levels: ['Section Manager'], regions: ['BKK'], recruiters: ['Somchai'] } };
const kpi = { budget_positions_total: 1, total: 1, open: 1, dq_rate: 0, dq_rows: 0, confirmed_7d: 0, time_to_fill: { cycles: 0, avg_days: 0 }, aging: {}, pipeline: {}, pipeline_internal: {}, by_region: {}, by_plan: {}, workload: [] };
const ADMIN = { stores: null, editable: ['fulfillment_plan', 'recruiter'], can_report_vacancy: true, can_add_position: true, can_comment: true, can_config_owners: true, can_reopen: true, can_void: true, status_edit: { external: true, internal: true } };
const HR = { stores: ['001'], editable: ['fulfillment_plan'], can_report_vacancy: true, can_add_position: false, can_comment: true, can_config_owners: false, can_reopen: true, can_void: false, status_edit: { external: false, internal: false } };
const filled = { row_type: 'filled', row_key: 'f:1', vacancy_id: null, store_code: '001', store_name: 'Ladprao', department: 'Bakery', level: 'Section Manager', position_title: 'Bakery Manager', filled_hc: 1, budget_hc: 1, closed_vacancy_id: null, has_budget: true, dq: [] };
const SIX = ['department', 'level', 'position_title', 'requested_start_date', 'incumbent_effective_date', 'note'].map(f => ({ code: 'text_too_long', field: f, params: { max: 1000 } }));
let failed = 0; const check = (n, ok, extra = '') => { console.log(ok ? 'ok  ' : 'FAIL', n, extra); if (!ok) failed++; };
const rect = (loc) => loc.evaluate(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, b: r.bottom, r: r.right }; });
(async () => {
  const b = await chromium.launch(); const only = process.env.SHOT === '1';
  for (const vp of [{ width: 375, height: 667 }, { width: 768, height: 1024 }]) {
    for (const role of ['ADMIN', 'HR_STORE', 'ADMIN-edit']) {
      const R = role === 'HR_STORE' ? 'HR_STORE' : 'ADMIN';
      const pg = await b.newPage({ viewport: vp, deviceScaleFactor: 1 }); const tag = `${role} @${vp.width}`; let err500 = false;
      await pg.route('**/api/**', async r => { const u = new URL(r.request().url()); const m = r.request().method(); const j = o => r.fulfill({ json: o }); if (u.pathname.endsWith('/events')) return r.abort();
        if (u.pathname === '/api/vacancies/export.xlsx') return r.fulfill({ status: 500, json: { error: 'x', message: 'ภาษาไทย' } });
        if (u.pathname === '/api/vacancies' && m === 'POST') return r.fulfill({ status: 422, json: { error: 'validation', errors: SIX.map(() => 'ข้อความภาษาไทย'), error_details: SIX } });
        if (m !== 'GET') return j({});
        if (u.pathname === '/api/me') return j({ email: 'u@demo.local', name: R, role: R, ...(R === 'ADMIN' ? ADMIN : HR) }); if (u.pathname === '/api/lookups') return j(lk); if (u.pathname === '/api/kpi') return j(kpi);
        if (u.pathname.match(/^\/api\/vacancies\/\d+$/)) return j(open);
        if (u.pathname === '/api/vacancies') return j({ rows: [R === 'ADMIN' ? open : filled], total: 1, truncated: false }); return j({ rows: [] }); });
      await pg.goto('http://localhost:4173/'); await pg.waitForSelector('td[data-label]', { timeout: 8000 }); const D = pg.locator('.drawer'); const foot = pg.getByTestId('dfoot');
      if (role === 'ADMIN') {
        await pg.getByRole('button', { name: /^\+ Add position$/ }).click(); await D.waitFor(); await pg.waitForTimeout(200);
        const f = await rect(foot), save = D.getByRole('button', { name: /^Save$/ }), close = D.getByRole('button', { name: /^Close$/ });
        check(`${tag}: footer exists once, Save + Close inside it`, (await foot.count()) === 1 && (await foot.getByRole('button').count()) === 2 && (await close.count()) === 1);
        check(`${tag}: footer is at the bottom edge of the viewport, fully visible without scrolling`, Math.abs(f.b - vp.height) <= 1 && f.y >= 0 && f.h > 0, JSON.stringify(f));
        const s = await rect(save), c = await rect(close);
        check(`${tag}: Save and Close are on one row, each >= 44px high and wide, >= 8px apart`, Math.abs(s.y - c.y) <= 1 && s.h >= 44 && c.h >= 44 && s.w >= 44 && c.w >= 44 && (c.x - s.r >= 8 || s.x - c.r >= 8), JSON.stringify({ s, c }));
        check(`${tag}: Save is disabled on an empty form`, await save.isDisabled());
        check(`${tag}: footer has a white background and a top border`, await foot.evaluate(e => { const cs = getComputedStyle(e); return cs.backgroundColor === 'rgb(255, 255, 255)' && cs.borderTopWidth !== '0px' && cs.position === 'sticky'; }));
        check(`${tag}: no horizontal overflow (page and drawer)`, await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('.drawer').scrollWidth <= document.querySelector('.drawer').clientWidth));
        check(`${tag}: viewport meta has viewport-fit=cover; footer pads for the safe area`, (await pg.locator('meta[name=viewport]').getAttribute('content')).includes('viewport-fit=cover') && (await foot.evaluate(e => getComputedStyle(e).paddingBottom)) === '12px');
        // fields are never covered: focus the last field of the form after scrolling to the top
        await D.evaluate(e => { e.scrollTop = 0; }); const last = D.locator('#f-start'); await last.focus(); await pg.waitForTimeout(150);
        const lr = await rect(last), f2 = await rect(foot); check(`${tag}: the focused last field is not covered by the footer`, lr.b <= f2.y + 0.5 && lr.y >= 0, JSON.stringify({ field: lr.b, footer: f2.y }));
        check(`${tag}: scroll-padding-bottom equals the footer height`, await D.evaluate(e => parseFloat(getComputedStyle(e).scrollPaddingBottom) === Math.ceil(document.querySelector('[data-testid=dfoot]').getBoundingClientRect().height)));
        await D.evaluate(e => { e.scrollTop = e.scrollHeight; }); const f3 = await rect(foot); check(`${tag}: footer still at the bottom after scrolling to the end`, Math.abs(f3.b - vp.height) <= 1);
        if (only) await pg.screenshot({ path: `${process.env.OUT}/${tag.replace(/[ @]/g, '_')}_empty.png` });
        // some fields filled, then the 6-line server error
        await D.locator('select').nth(0).selectOption('001'); await D.locator('select').nth(1).selectOption('__other__'); await D.locator('select').nth(2).selectOption('__other__');
        await D.locator('input[maxlength="80"]').nth(0).fill('QA Dept'); await D.locator('input[maxlength="80"]').nth(1).fill('QA Level'); await D.locator('label', { hasText: 'Position title' }).locator('xpath=following-sibling::input[1]').fill('QA Position');
        await D.locator('.infobox select').selectOption('Resignation'); await D.locator('#f-effective').fill('2026-12-01'); await D.locator('#f-start').fill('2026-12-15');
        check(`${tag}: Save is enabled once something is filled`, await save.isEnabled());
        if (only) { await D.evaluate(e => { e.scrollTop = 0; }); await pg.screenshot({ path: `${process.env.OUT}/${tag.replace(/[ @]/g, '_')}_filled.png` }); }
        await save.click(); await pg.getByRole('alertdialog').waitFor(); await pg.getByRole('button', { name: /^Confirm report$/ }).click(); await foot.locator('.err').first().waitFor(); await pg.waitForTimeout(150);
        const nErr = await foot.locator('.err').count(), ef = await rect(foot), errBox = await rect(foot.locator('.dfoot-errs')), sv = await rect(save);
        check(`${tag}: 6 server errors are rendered inside the footer`, nErr === 6, `n=${nErr}`);
        check(`${tag}: error area is capped at 30% of the viewport height, footer stays on screen`, errBox.h <= vp.height * 0.3 + 1 && ef.b <= vp.height + 1 && ef.y >= 0, JSON.stringify({ errBox: errBox.h, cap: vp.height * 0.3 }));
        check(`${tag}: Save is still clickable (nothing on top of it)`, await pg.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return !!e && !!e.closest('button') && /Save/.test(e.textContent); }, [sv.x + sv.w / 2, sv.y + sv.h / 2]));
        // a toast raised while the drawer is open sits above the footer
        await pg.evaluate(() => { [...document.querySelectorAll('button')].find(x => /Export/i.test(x.textContent))?.click(); }); await pg.waitForSelector('[data-sonner-toast][data-type=error]', { timeout: 3000 }); await pg.waitForTimeout(500);
        let tr = null; for (let k = 0; k < 20 && !tr; k++) { tr = await pg.evaluate(() => { const e = document.querySelector('[data-sonner-toast][data-type=error]'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, b: r.bottom, r: r.right }; }); if (!tr) await pg.waitForTimeout(150); }
        check(`${tag}: an error toast is on screen to measure`, !!tr); tr = tr ?? { x: 0, y: 0, w: 0, h: 0, b: 0, r: 0 };
        const f4 = await rect(foot), cl = await rect(close), sv2 = await rect(save);
        const hit = (a, z) => !(a.r <= z.x || z.r <= a.x || a.b <= z.y || z.b <= a.y);
        check(`${tag}: the toast does not cover the footer, Save or Close`, !hit(tr, f4) && !hit(tr, sv2) && !hit(tr, cl), JSON.stringify({ toast: tr, footer: f4 }));
        if (only) await pg.screenshot({ path: `${process.env.OUT}/${tag.replace(/[ @]/g, '_')}_error.png` });
        // validation summary: empty reason / dates
        await pg.keyboard.press('Escape').catch(() => {});
      } else if (role === 'ADMIN-edit') {
        await pg.locator('td[data-label]').first().click(); await D.waitFor(); await pg.waitForTimeout(200);
        check(`${tag}: editing an existing position has NO sticky footer, Close stays at the top`, (await foot.count()) === 0 && (await D.evaluate(e => e.className)) === 'drawer' && (await D.locator('> button:first-child').innerText()) === 'Close');
        await pg.keyboard.press('Escape'); await D.waitFor({ state: 'hidden' }).catch(() => {});
        await pg.evaluate(() => { document.documentElement.style.removeProperty('--dfoot-h'); });
      } else {
        await pg.locator('tbody').getByRole('button', { name: 'แจ้งตำแหน่งว่าง' }).click(); await D.waitFor(); await pg.waitForTimeout(200);
        check(`${tag}: report vacancy (HR) has NO sticky footer; class unchanged; Close at the top`, (await foot.count()) === 0 && (await D.evaluate(e => e.className)) === 'drawer' && (await D.locator('> button:first-child').innerText()) === 'ปิด');
        check(`${tag}: drawer bottom padding unchanged (${vp.width <= 900 ? '96px' : '20px'})`, (await D.evaluate(e => getComputedStyle(e).paddingBottom)) === (vp.width <= 900 ? '96px' : '20px'));
      }
      await pg.close();
    }
  }
  await b.close(); console.log(failed ? `\n${failed} FAILED` : '\nall ok'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
