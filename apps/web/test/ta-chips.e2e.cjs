// Playwright mock: TA quick chips show a count per status (from the API facets), 0 is dimmed but clickable, chips keep the other filters, "Clear all filters" appears with any filter.
// Run (vite preview on :4173): NODE_PATH=$(npm root -g) node apps/web/test/ta-chips.e2e.cjs
const { chromium } = require('playwright');
const mk = (id, status, store = '001') => ({ vacancy_id: id, store_code: store, store_name: 'x', department: 'Bakery', level: 'Section Manager', position_title: 'P' + id, row_version: '1', headcount: 1, dq: [], is_open: true, row_type: 'open', has_budget: true, fulfillment_plan: 'External Recruit', recruitment_status: status, recruiter: null, recruiter_unlisted: false });
const lk = { domains: { fulfillment_plan: [{ code: 'External Recruit', label: 'External Recruit' }], recruitment_status: ['Recruiting', 'Review CV', 'Interview', 'Hiring', 'Onboarding'].map(c => ({ code: c, label: c })), internal_progress: [], hold_status: [], vacancy_reason: [] }, stores: [{ code: '001', name: 'A', last_confirmed_on: null }, { code: '002', name: 'B', last_confirmed_on: null }], departments: [], levels: [], recruiters: [], facets: { levels: [], regions: [], recruiters: [] } };
const perms = { stores: null, editable: [], can_report_vacancy: false, can_add_position: false, can_comment: true, can_config_owners: false, can_reopen: false, can_void: false, status_edit: { external: true, internal: false } };
let failed = 0; const check = (n, ok) => { console.log(ok ? 'ok  ' : 'FAIL', n); if (!ok) failed++; };
// facets as the API would compute them: by_status ignores the status filter itself, everything else (store ...) applies
const facetsFor = sp => { const st = sp.get('store'); return st === '002' ? { total: 3, by_status: { Recruiting: 3 }, no_recruiter: 3 } : { total: 342, by_status: { Recruiting: 166, 'Review CV': 70, Interview: 60, Hiring: 40, Onboarding: 0, __none__: 6 }, no_recruiter: 21 }; };
(async () => {
  const b = await chromium.launch(); const reqs = [];
  const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await pg.route('**/api/**', r => { const u = new URL(r.request().url()); const j = o => r.fulfill({ json: o });
    if (u.pathname.endsWith('/events')) return r.abort();
    if (u.pathname === '/api/me') return j({ email: 'u@x.co', name: 'TA', role: 'TA', ...perms });
    if (u.pathname === '/api/lookups') return j(lk);
    if (u.pathname === '/api/vacancies') { reqs.push(u.searchParams); return j({ rows: [mk(1, 'Recruiting')], total: 1, truncated: false, ...(u.searchParams.get('facets') === '1' ? { facets: facetsFor(u.searchParams) } : {}) }); }
    return j({ rows: [] }); });
  await pg.goto('http://localhost:4173/'); await pg.waitForSelector('td[data-label]'); await pg.waitForTimeout(400);
  const chip = name => pg.getByRole('group', { name: 'Needs action' }).getByRole('button', { name: new RegExp('^' + name) });
  check('list request asks for facets', reqs.some(p => p.get('facets') === '1'));
  const txt = async name => (await chip(name).innerText()).replace(/\s+/g, ' ').trim();
  check('chip shows "Recruiting 166"', (await txt('Recruiting')) === 'Recruiting 166');
  check('other chips carry their count', (await txt('Review CV')) === 'Review CV 70' && (await txt('Interview')) === 'Interview 60' && (await txt('Hiring')) === 'Hiring 40' && (await txt('No Recruiter')) === 'No Recruiter 21');
  check('6 chips: No Recruiter + the 5 statuses', (await pg.getByRole('group', { name: 'Needs action' }).getByRole('button').count()) === 6);
  check('0 is dimmed (opacity) but the chip stays enabled', (await chip('Onboarding').evaluate(e => getComputedStyle(e).opacity)) !== '1' && (await chip('Onboarding').isEnabled()) && (await txt('Onboarding')) === 'Onboarding 0');
  check('no "Clear all filters" without a filter', (await pg.getByRole('button', { name: 'Clear all filters' }).count()) === 0);
  // pick a store through the filter menu, then a chip: both filters are sent; counts follow the store
  await pg.locator('[data-filter-trigger]').click(); await pg.getByRole('menuitem', { name: /^Store/ }).click(); await pg.getByRole('menuitemradio', { name: /002/ }).click(); await pg.waitForTimeout(500);
  check('store filter -> counts follow it (Recruiting 3, No Recruiter 3)', (await txt('Recruiting')) === 'Recruiting 3' && (await txt('No Recruiter')) === 'No Recruiter 3');
  check('"Clear all filters" shows with a filter', (await pg.getByRole('button', { name: 'Clear all filters' }).count()) === 1);
  await chip('Recruiting').click(); await pg.waitForTimeout(500);
  const last = () => reqs[reqs.length - 1];
  check('chip keeps the store filter and adds status', last().get('store') === '002' && last().get('status') === 'Recruiting' && (await chip('Recruiting').getAttribute('aria-pressed')) === 'true');
  await chip('No Recruiter').click(); await pg.waitForTimeout(500);
  check('another chip adds its own filters without dropping status or store', last().get('store') === '002' && last().get('status') === 'Recruiting' && last().get('recruiter') === '__none__' && last().get('open') === '1');
  // status menu shows counts as hints
  await pg.locator('[data-filter-trigger]').click(); await pg.getByRole('menuitem', { name: /Progress Status/ }).click();
  const opts = (await pg.getByRole('menuitemradio').allInnerTexts()).join('|').replace(/\s+/g, ' ');
  check('status dropdown shows counts per status', /Recruiting.*3/.test(opts)); await pg.keyboard.press('Escape');
  await pg.getByRole('button', { name: 'Clear all filters' }).click(); await pg.waitForTimeout(500);
  check('Clear all filters removes every filter (request without filters, counts back)', ![...last().keys()].some(k => ['store', 'status', 'recruiter', 'open'].includes(k)) && (await txt('Recruiting')) === 'Recruiting 166' && (await pg.getByRole('button', { name: 'Clear all filters' }).count()) === 0);
  await pg.close();
  // ADMIN: no chips, no facets requested
  { const r2 = []; const p2 = await b.newPage({ viewport: { width: 1440, height: 900 } });
    await p2.route('**/api/**', r => { const u = new URL(r.request().url()); const j = o => r.fulfill({ json: o }); if (u.pathname.endsWith('/events')) return r.abort();
      if (u.pathname === '/api/me') return j({ email: 'u@x.co', name: 'A', role: 'ADMIN', ...perms }); if (u.pathname === '/api/lookups') return j(lk); if (u.pathname === '/api/vacancies') { r2.push(u.search); return j({ rows: [mk(1, 'Recruiting')] }); } return j({ rows: [] }); });
    await p2.goto('http://localhost:4173/'); await p2.waitForSelector('td[data-label]'); await p2.waitForTimeout(300);
    check('ADMIN: no quick chips and no facets request', (await p2.getByRole('group', { name: 'Needs action' }).count()) === 0 && !r2.some(x => x.includes('facets'))); await p2.close(); }
  await b.close(); console.log(failed ? `${failed} FAILED` : 'all ok'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ERROR', e.message); process.exit(1); });
