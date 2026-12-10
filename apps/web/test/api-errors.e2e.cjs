// Playwright mock: server errors (error_details[]) are shown through labels.ts in the viewer's language. ADMIN reads English, HR_STORE reads Thai;
// an unknown code or a missing error_details gives a generic message (naming the field when known); raw codes, API field names and the API's Thai text are never shown.
// Run (vite preview on :4173): NODE_PATH=$(npm root -g) node apps/web/test/api-errors.e2e.cjs
const { chromium } = require('playwright');
const base = { store_code: '001', store_name: 'Ladprao', department: 'Bakery', level: 'Section Manager', row_version: '1', headcount: 1, has_budget: true, recruiter_unlisted: false };
const open = { ...base, vacancy_id: 1, vacancy_no: 'VAC-000001', position_title: 'Baker', is_open: true, row_type: 'open', cycle_no: 1, cycle_closed_at: null, fulfillment_plan: 'External Recruit', recruitment_status: 'Recruiting', recruiter: 'Somchai', vacancy_reason: 'Resignation', incumbent_effective_date: '2026-12-01', requested_start_date: '2026-12-15', requested: 1, dq: [] };
const lk = { domains: { fulfillment_plan: [{ code: 'External Recruit', label: 'External Recruit' }], recruitment_status: [{ code: 'Recruiting', label: 'Recruiting' }], internal_progress: [{ code: 'In Progress', label: 'In Progress' }], hold_status: [{ code: 'Hold', label: 'Hold' }], vacancy_reason: [{ code: 'Resignation', label: 'Resignation' }] }, stores: [{ code: '001', name: 'Ladprao', last_confirmed_on: null }], departments: ['Bakery'], levels: ['Section Manager'], recruiters: ['Somchai'], facets: { levels: ['Section Manager'], regions: ['BKK'], recruiters: ['Somchai'] } };
const kpi = { budget_positions_total: 1, total: 1, open: 1, dq_rate: 0, dq_rows: 0, confirmed_7d: 0, time_to_fill: { cycles: 0, avg_days: 0 }, aging: {}, pipeline: {}, pipeline_internal: {}, by_region: {}, by_plan: {}, workload: [] };
const ADMIN = { stores: null, editable: ['fulfillment_plan', 'recruiter'], can_report_vacancy: true, can_add_position: true, can_comment: true, can_config_owners: true, can_reopen: true, can_void: true, status_edit: { external: true, internal: true } };
const HR = { stores: ['001'], editable: ['fulfillment_plan'], can_report_vacancy: true, can_add_position: false, can_comment: true, can_config_owners: false, can_reopen: true, can_void: false, status_edit: { external: false, internal: false } };
const THAI = /[฀-๿]/;
const modes = {
  details: { status: 422, json: { error: 'validation', errors: ['department จำเป็นต้องกรอก', 'วันที่ไม่ถูกต้อง', 'Budget HC ต้องเป็นจำนวนเต็ม 1–999', 'Note ยาวเกิน 300 ตัวอักษร'],
    error_details: [{ code: 'field_required', field: 'department' }, { code: 'date_invalid', field: 'requested_start_date', params: { format: 'YYYY-MM-DD' } }, { code: 'int_out_of_range', field: 'budget_hc', params: { min: 1, max: 999 } }, { code: 'text_too_long', field: 'note', params: { max: 300 } }] } },
  unknown: { status: 422, json: { error: 'validation', errors: ['กฎใหม่ที่เว็บยังไม่รู้จัก'], error_details: [{ code: 'zz_brand_new_rule', field: 'department' }] } },
  nodetails: { status: 422, json: { error: 'validation', errors: ['ข้อความภาษาไทยจาก API รุ่นเก่า'] } },
  forbidden: { status: 403, json: { error: 'forbidden', message: 'role นี้เพิ่มตำแหน่งไม่ได้', error_details: [{ code: 'forbidden' }] } },
  holdshort: { status: 422, json: { error: 'validation', message: 'แผนการเติมอัตรา Hold ต้องกรอก Note/Comment: Note ต้องมีอย่างน้อย 2 ตัวอักษร', errors: ['แผนการเติมอัตรา Hold ต้องกรอก Note/Comment: Note ต้องมีอย่างน้อย 2 ตัวอักษร'], error_details: [{ code: 'text_too_short', field: 'note', params: { min: 2, plan: 'Hold' } }] } },
  donelong: { status: 422, json: { error: 'validation', message: 'x', errors: ['Promote Done ต้องกรอก Note/Comment: Note ยาวเกิน 1800 ตัวอักษร'], error_details: [{ code: 'text_too_long', field: 'note', params: { max: 1800, status: 'Promote Done' } }] } },
  noterequired: { status: 422, json: { error: 'validation', message: 'x', errors: ['แผนการเติมอัตรา Hold ต้องกรอก Note/Comment: Note ต้องมีอย่างน้อย 2 ตัวอักษร'], error_details: [{ code: 'note_required', field: 'note', params: { plan: 'Hold' } }] } },
  rawfield: { status: 422, json: { error: 'validation', errors: ['x'], error_details: [{ code: 'field_required', field: 'some_internal_column' }] } },
};
const expect = {
  ADMIN: { details: ['This field is required · Check: Department', 'The date is not valid (use YYYY-MM-DD) · Check: Requested recruiting start date', 'Must be a whole number from 1 to 999 · Check: Budget HC', 'Longer than 300 characters · Check: Note'],
    unknown: ['Could not complete this. Please check the entries and try again · Check: Department'], nodetails: ['Could not complete this. Please check the entries and try again'], forbidden: ['You do not have permission to do this'], holdshort: ['Must have at least 2 characters · Check: Note'], donelong: ['Longer than 1800 characters · Check: Note'], noterequired: ['A Note is required · Check: Note'], rawfield: ['This field is required'] },
  HR_STORE: { details: ['ต้องกรอกช่องนี้ · ตรวจสอบ: แผนก', 'วันที่ไม่ถูกต้อง (รูปแบบ ปปปป-ดด-วว) · ตรวจสอบ: วันที่ต้องการให้เริ่มสรรหา', 'ต้องเป็นจำนวนเต็ม 1–999 · ตรวจสอบ: Budget HC', 'ยาวเกิน 300 ตัวอักษร · ตรวจสอบ: Note'],
    unknown: ['บันทึกไม่สำเร็จ กรุณาตรวจสอบข้อมูลแล้วลองใหม่ · ตรวจสอบ: แผนก'], nodetails: ['บันทึกไม่สำเร็จ กรุณาตรวจสอบข้อมูลแล้วลองใหม่'], forbidden: ['คุณไม่มีสิทธิ์ทำรายการนี้'], holdshort: ['ต้องมีอย่างน้อย 2 ตัวอักษร · ตรวจสอบ: Note'], donelong: ['ยาวเกิน 1800 ตัวอักษร · ตรวจสอบ: Note'], noterequired: ['ต้องกรอก Note · ตรวจสอบ: Note'], rawfield: ['ต้องกรอกช่องนี้'] },
};
let failed = 0; const check = (n, ok, extra = '') => { console.log(ok ? 'ok  ' : 'FAIL', n, extra); if (!ok) failed++; };
(async () => {
  const b = await chromium.launch();
  for (const role of ['ADMIN', 'HR_STORE']) {
    const pg = await b.newPage({ viewport: { width: 1440, height: 900 } }); let mode = 'details'; let posts = 0;
    await pg.route('**/api/**', async r => { const u = new URL(r.request().url()); const m = r.request().method(); const j = o => r.fulfill({ json: o }); if (u.pathname.endsWith('/events')) return r.abort();
      if (u.pathname === '/api/vacancies' && m === 'POST') { posts++; return r.fulfill(modes[mode]); }
      if (m !== 'GET') return j({});
      if (u.pathname === '/api/me') return j({ email: 'u@demo.local', name: role, role, ...(role === 'ADMIN' ? ADMIN : HR) }); if (u.pathname === '/api/lookups') return j(lk); if (u.pathname === '/api/kpi') return j(kpi);
      if (u.pathname === '/api/vacancies') return j({ rows: [role === 'ADMIN' ? open : { row_type: 'filled', row_key: 'f:1', vacancy_id: null, store_code: '001', store_name: 'Ladprao', department: 'Bakery', level: 'Section Manager', position_title: 'Bakery Manager', filled_hc: 1, budget_hc: 1, closed_vacancy_id: null, has_budget: true, dq: [] }], total: 1, truncated: false }); return j({ rows: [] }); });
    await pg.goto('http://localhost:4173/'); await pg.waitForSelector('td[data-label]', { timeout: 8000 });
    const D = pg.locator('.drawer');
    if (role === 'ADMIN') {
      await pg.getByRole('button', { name: /^\+ Add position$/ }).click(); await D.waitFor();
      await D.locator('select').nth(0).selectOption('001'); await D.locator('select').nth(1).selectOption('__other__'); await D.locator('select').nth(2).selectOption('__other__');
      await D.locator('input[maxlength="80"]').nth(0).fill('QA Dept'); await D.locator('input[maxlength="80"]').nth(1).fill('QA Level'); await D.locator('label', { hasText: 'Position title' }).locator('xpath=following-sibling::input[1]').fill('QA Position');
    } else { await pg.locator('tbody').getByRole('button', { name: 'แจ้งตำแหน่งว่าง' }).click(); await D.waitFor(); }
    await D.locator('.infobox select').selectOption('Resignation'); await D.locator('#f-effective').fill('2026-12-01'); await D.locator('#f-start').fill('2026-12-15');
    const saveName = role === 'ADMIN' ? /^Save$/ : 'บันทึก', confirmName = role === 'ADMIN' ? /^Confirm report$/ : 'ยืนยันแจ้งตำแหน่งว่าง';
    for (const m of Object.keys(modes)) {
      mode = m; const before = posts;
      await D.getByRole('button', { name: saveName }).click(); await pg.getByRole('alertdialog').waitFor({ timeout: 3000 }); await pg.getByRole('button', { name: confirmName }).click();
      await D.locator('.err').first().waitFor({ timeout: 3000 }); await pg.waitForTimeout(100);
      const lines = await D.locator('.err').allInnerTexts(); const all = lines.join('\n');
      check(`${role} / ${m}: one POST was sent`, posts === before + 1);
      check(`${role} / ${m}: shows the localized lines`, expect[role][m].every(t => lines.includes(t)) && (m !== 'details' || lines.length === 4), JSON.stringify(lines));
      check(`${role} / ${m}: no raw code, no API field name, no API text`, !/field_required|date_invalid|zz_brand_new_rule|some_internal_column|requested_start_date|int_out_of_range|text_too_long|forbidden\b|ไม่ถูกต้อง$|จำเป็นต้องกรอก|API รุ่นเก่า|เพิ่มตำแหน่งไม่ได้/.test(role === 'ADMIN' ? all : all.replace(/[฀-๿]+/g, '')));
      if (role === 'ADMIN') check(`ADMIN / ${m}: no Thai text at all`, !THAI.test(all));
      else check(`HR_STORE / ${m}: Thai text`, THAI.test(all) && !/[A-Za-z]{4,}/.test(all.replace(/Budget HC|Note/g, '')));
    }
    await pg.close();
  }
  await b.close(); console.log(failed ? `\n${failed} FAILED` : '\nall ok'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
