// Playwright mock: Recruiter list numbers ("116 open · 118 total" + ⓘ), inactive status, Default Owner search, "Save all changes" with a result per row.
// Run (vite preview on :4173): NODE_PATH=$(npm root -g) node apps/web/test/owners.e2e.cjs
const { chromium } = require('playwright');
const lk = { domains: { fulfillment_plan: [], recruitment_status: [], internal_progress: [], hold_status: [], vacancy_reason: [] }, stores: [], departments: [], levels: [], recruiters: ['Somchai', 'Mali'], facets: { levels: [], regions: [], recruiters: [] } };
const perms = { stores: null, editable: [], can_report_vacancy: false, can_add_position: true, can_comment: true, can_config_owners: true, can_reopen: true, can_void: true, status_edit: { external: true, internal: true } };
const master = { rows: [
  { recruiter_id: 1, display_name: 'Somchai', email: 's@x.co', is_active: 1, vacancies: 118, open_vacancies: 116, owner_departments: 2 },
  { recruiter_id: 2, display_name: 'Mali', email: null, is_active: 0, vacancies: 4, open_vacancies: 0, owner_departments: 0 }], unlisted: [] };
const depts = ['Bakery', 'Butchery', 'Dairy', 'Frozen', 'Produce'].map(d => ({ department: d, recruiter: null, vacancies: 10, unassigned: 3 }));
let failed = 0; const check = (n, ok) => { console.log(ok ? 'ok  ' : 'FAIL', n); if (!ok) failed++; };
(async () => {
  const b = await chromium.launch(); const puts = [];
  const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await pg.route('**/api/**', async r => { const u = new URL(r.request().url()); const j = (o, status = 200) => r.fulfill({ status, json: o });
    if (u.pathname.endsWith('/events')) return r.abort();
    if (u.pathname === '/api/me') return j({ email: 'u@x.co', name: 'Admin', role: 'ADMIN', ...perms });
    if (u.pathname === '/api/lookups') return j(lk);
    if (u.pathname === '/api/admin/recruiters') return j(master);
    if (u.pathname === '/api/admin/owners' && r.request().method() === 'PUT') { const body = r.request().postDataJSON(); puts.push(body);
      if (body.department === 'Dairy') return j({ error: 'validation', errors: [`Recruiter "${body.recruiter}" ไม่อยู่ในรายชื่อ Recruiter ที่ใช้งานอยู่`], error_details: [{ code: 'recruiter_unknown', field: 'recruiter', params: { value: body.recruiter } }] }, 422);
      await new Promise(x => setTimeout(x, 80)); return j({ department: body.department, recruiter: body.recruiter || null, filled: 3 }); }
    if (u.pathname === '/api/admin/owners') return j({ rows: depts, recruiters: ['Somchai', 'Mali'] });
    if (u.pathname === '/api/vacancies') return j({ rows: [] });
    return j({ rows: [] }); });
  await pg.goto('http://localhost:4173/'); await pg.getByRole('button', { name: 'Owner / Recruiter settings' }).click(); await pg.waitForSelector('table');
  const t = await pg.locator('main').innerText();
  check('English page (ADMIN): no Thai text in the settings page', !/[฀-๿]/.test(t));
  check('usage cell reads "116 open · 118 total" (two labelled values)', t.includes('116 open · 118 total') && t.includes('0 open · 4 total'));
  const info = pg.getByRole('button', { name: 'What this column means' }); await info.focus(); await pg.waitForSelector('[role=tooltip]');
  const tip = await pg.locator('[role=tooltip]').first().innerText();
  check('ⓘ on the column header explains open / total (keyboard focus)', /open = positions still open that this Recruiter holds/.test(tip) && /total = every position using this name, closed ones included/.test(tip));
  const row2 = pg.locator('tbody tr', { hasText: 'Mali' }).first();
  check('inactive Recruiter shows an "Inactive" badge (and the Activate action)', (await row2.innerText()).includes('Inactive') && (await row2.getByRole('button', { name: 'Activate' }).count()) === 1);
  check('active Recruiter shows "Active"', (await pg.locator('tbody tr', { hasText: 'Somchai' }).first().innerText()).includes('Active'));
  // Default Owner table
  check('no unsaved changes at first, Save all disabled', (await pg.getByText('No unsaved changes').count()) === 1 && await pg.getByRole('button', { name: 'Save all changes' }).isDisabled());
  await pg.getByLabel('Search departments').fill('ry'); await pg.waitForTimeout(100);
  const shown = await pg.locator('tr[data-dept]').evaluateAll(rs => rs.map(r => r.dataset.dept));
  check('search filters the department table', shown.join(',') === 'Bakery,Butchery,Dairy');
  await pg.getByLabel('Search departments').fill('zzz'); check('no match message', (await pg.getByText('No department matches the search').count()) === 1);
  await pg.getByLabel('Search departments').fill('');
  const sel = d => pg.locator(`tr[data-dept="${d}"] select`);
  await sel('Bakery').selectOption('Somchai'); await sel('Dairy').selectOption('Mali'); await sel('Produce').selectOption('Somchai');
  check('counter says "3 unsaved changes"', (await pg.getByText('3 unsaved changes').count()) === 1);
  await pg.getByLabel('Search departments').fill('bak'); check('edits survive a search; counter still counts hidden rows', (await pg.getByText('3 unsaved changes').count()) === 1); await pg.getByLabel('Search departments').fill('');
  await pg.getByRole('button', { name: 'Save all changes' }).click(); await pg.waitForSelector('text=Saved 2 · failed 1');
  check('only the 3 edited rows were sent (not all 5)', puts.length === 3 && puts.map(p => p.department).sort().join() === 'Bakery,Dairy,Produce');
  const msg = d => pg.locator(`tr[data-dept="${d}"] .rowmsg`).innerText();
  check('success rows show a per-row result', (await msg('Bakery')).includes('Saved') && (await msg('Produce')).includes('Saved'));
  check('failed row shows its reason, is highlighted and keeps the typed value', (await msg('Dairy')).includes('Failed: This name is not in the Recruiter list · Check: Recruiter') && !/[฀-๿]/.test(await msg('Dairy')) && (await pg.locator('tr[data-dept="Dairy"]').getAttribute('class')).includes('rowfail') && (await sel('Dairy').inputValue()) === 'Mali');
  check('counter now "1 unsaved change"; summary line; no single combined toast', (await pg.getByText('1 unsaved change', { exact: true }).count()) === 1 && (await pg.getByText('Saved 2 · failed 1').count()) === 1);
  check('failed row can be saved again on its own', await pg.locator('tr[data-dept="Dairy"]').getByRole('button', { name: 'Save' }).isEnabled());
  await pg.getByRole('button', { name: 'Discard edits' }).click(); check('Discard edits clears the counter', (await pg.getByText('No unsaved changes').count()) === 1);
  await pg.close();
  // Thai reader would not see this page (ADMIN only); the labels test covers the Thai wording
  await b.close(); console.log(failed ? `${failed} FAILED` : 'all ok'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ERROR', e.message); process.exit(1); });
