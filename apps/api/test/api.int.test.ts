// Integration test: needs SQL Server + migrated + seeded DB (CI provides). AUTH_MODE=dev.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import type { FastifyInstance } from 'fastify';
import { createApp } from '../src/app.js';
import { closePool, getPool } from '../src/db.js';

let app: FastifyInstance; let hrEmail = ''; let hrStore = ''; let otherStore = '';
const as = (u: string) => ({ 'x-dev-user': u });

before(async () => {
  app = await createApp();
  const r = await (await getPool()).request().query(`SELECT TOP 2 s.store_code, s.hrm_email FROM core.store s WHERE EXISTS (SELECT 1 FROM vm.vacancy v WHERE v.store_code = s.store_code AND v.queue_group <> 'CLOSED') AND s.hrm_email IS NOT NULL ORDER BY s.store_code`);
  hrStore = r.recordset[0].store_code.trim(); hrEmail = r.recordset[0].hrm_email; otherStore = r.recordset[1].store_code.trim();
  await (await getPool()).request().input('e', 'admin.test@cpaxtra.co.th').query(`IF NOT EXISTS (SELECT 1 FROM core.app_user WHERE email=@e) INSERT INTO core.app_user (email, display_name, role) VALUES (@e, 'Admin Test', 'ADMIN')`);
  await (await getPool()).request().input('e', 'exec.test@cpaxtra.co.th').query(`IF NOT EXISTS (SELECT 1 FROM core.app_user WHERE email=@e) INSERT INTO core.app_user (email, display_name, role) VALUES (@e, 'EXEC Test', 'EXEC')`);
  await (await getPool()).request().input('e', 'ta.test@cpaxtra.co.th').query(`IF NOT EXISTS (SELECT 1 FROM core.app_user WHERE email=@e) INSERT INTO core.app_user (email, display_name, role) VALUES (@e, 'TA Test', 'TA')`);
});
/** make sure a name is an active Recruiter in the master list (tests register their own names) */
async function ensureRecruiter(name: string) {
  const A = as('admin.test@cpaxtra.co.th');
  const add = await app.inject({ method: 'POST', url: '/api/admin/recruiters', headers: A, payload: { acting_name: 'Test Admin', display_name: name } });
  assert.ok(add.statusCode === 201 || add.statusCode === 422, add.body);
  const row = ((await app.inject({ url: '/api/admin/recruiters', headers: A })).json().rows as any[]).find(r => r.display_name.toLowerCase() === name.toLowerCase());
  if (!row.is_active) await app.inject({ method: 'PATCH', url: `/api/admin/recruiters/${row.recruiter_id}`, headers: A, payload: { acting_name: 'Test Admin', is_active: true } });
  return row.recruiter_id as number;
}
after(async () => { await app.close(); await closePool(); });

describe('api', () => {
  it('401 without identity', async () => assert.equal((await app.inject('/api/me')).statusCode, 401));
  it('HR sees only own store', async () => {
    const res = await app.inject({ url: '/api/vacancies', headers: as(hrEmail) });
    const rows = res.json().rows as any[];
    assert.ok(rows.length > 0); assert.ok(rows.every(r => r.store_code.trim() === hrStore));
  });
  it('TA sees many stores', async () => {
    const rows = (await app.inject({ url: '/api/vacancies', headers: as('ta.test@cpaxtra.co.th') })).json().rows as any[];
    assert.ok(new Set(rows.map(r => r.store_code)).size > 1);
  });
  it('HR cannot read other store row', async () => {
    const id = (await (await getPool()).request().query(`SELECT TOP 1 vacancy_id FROM vm.vacancy WHERE store_code='${otherStore}'`)).recordset[0].vacancy_id;
    assert.equal((await app.inject({ url: `/api/vacancies/${id}`, headers: as(hrEmail) })).statusCode, 404);
  });
  it('HR editing TA field -> 403; own field ok; stale version -> 409', async () => {
    const rows = (await app.inject({ url: '/api/vacancies', headers: as(hrEmail) })).json().rows as any[];
    const r = rows[0];
    const bad = await app.inject({ method: 'PATCH', url: `/api/vacancies/${r.vacancy_id}`, headers: as(hrEmail), payload: { acting_name: 'Test HR', row_version: r.row_version, changes: { recruiter: 'x' } } });
    assert.equal(bad.statusCode, 403, bad.body);
    // independent of leftover data: always change to a value different from the current one
    const next = r.fulfillment_plan === 'Hold' ? 'External Recruit' : 'Hold';
    const other = next === 'Hold' ? 'External Recruit' : 'Hold';
    const patch = (row_version: string, changes: Record<string, unknown>) => app.inject({ method: 'PATCH', url: `/api/vacancies/${r.vacancy_id}`, headers: as(hrEmail), payload: { acting_name: 'Test HR', row_version, changes } });
    const ok = await patch(r.row_version, { fulfillment_plan: next });
    assert.equal(ok.statusCode, 200, ok.body);
    assert.deepEqual(ok.json().changed, ['fulfillment_plan']);
    const fresh = ok.json().row_version as string;
    assert.notEqual(fresh, r.row_version);
    // stale row_version -> 409 with current row, whether the change differs, equals the current value, or is empty
    for (const changes of [{ fulfillment_plan: other }, { fulfillment_plan: next }, {}]) {
      const stale = await patch(r.row_version, changes);
      assert.equal(stale.statusCode, 409, `${JSON.stringify(changes)}: ${stale.body}`);
      assert.equal(stale.json().current.row_version, fresh);
      assert.equal(stale.json().current.fulfillment_plan, next);
    }
    // current row_version + no change -> 200, nothing changed
    const same = await patch(fresh, { fulfillment_plan: next });
    assert.equal(same.statusCode, 200, same.body); assert.deepEqual(same.json().changed, []);
  });
  it('missing acting_name -> 400', async () => {
    const r = ((await app.inject({ url: '/api/vacancies', headers: as(hrEmail) })).json().rows as any[])[0];
    const res = await app.inject({ method: 'PATCH', url: `/api/vacancies/${r.vacancy_id}`, headers: as(hrEmail), payload: { row_version: r.row_version, changes: { fulfillment_plan: 'Hold' } } });
    assert.equal(res.statusCode, 400);
  });
  it('TA sets recruitment status -> change date and author recorded', async () => {
    const created = await app.inject({ method: 'POST', url: '/api/vacancies', headers: as(hrEmail), payload: { acting_name: 'Test HR', store_code: hrStore, department: 'Test Dept Cycle', level: 'Section Manager', position_title: 'Status Test ' + Date.now() } });
    const r = created.json();
    const plan = await app.inject({ method: 'PATCH', url: `/api/vacancies/${r.vacancy_id}`, headers: as(hrEmail), payload: { acting_name: 'Test HR', row_version: r.row_version, changes: { fulfillment_plan: 'External Recruit' } } });
    assert.equal(plan.statusCode, 200, plan.body);
    const res = await app.inject({ method: 'PATCH', url: `/api/vacancies/${r.vacancy_id}`, headers: as('ta.test@cpaxtra.co.th'), payload: { acting_name: 'Test TA', row_version: plan.json().row_version, changes: { recruitment_status: 'Interview' } } });
    assert.equal(res.statusCode, 200, res.body);
    assert.ok(res.json().recruitment_status_changed_at);
    assert.equal(res.json().recruitment_status_changed_by, 'Test TA');
  });
  it('notes: TA can add and read; EXEC cannot read or write', async () => {
    const r = ((await app.inject({ url: '/api/vacancies', headers: as('ta.test@cpaxtra.co.th') })).json().rows as any[])[0];
    const add = await app.inject({ method: 'POST', url: `/api/vacancies/${r.vacancy_id}/comments`, headers: as('ta.test@cpaxtra.co.th'), payload: { acting_name: 'Test TA', body: 'int-test note' } });
    assert.equal(add.statusCode, 201, add.body);
    const list = (await app.inject({ url: `/api/vacancies/${r.vacancy_id}/comments`, headers: as('ta.test@cpaxtra.co.th') })).json().rows as any[];
    assert.ok(list.some(c => c.body === 'int-test note' && c.author_name === 'Test TA'));
    assert.equal((await app.inject({ url: `/api/vacancies/${r.vacancy_id}/comments`, headers: as('exec.test@cpaxtra.co.th') })).statusCode, 403);
    assert.equal((await app.inject({ method: 'POST', url: `/api/vacancies/${r.vacancy_id}/comments`, headers: as('exec.test@cpaxtra.co.th'), payload: { acting_name: 'X Y', body: 'no' } })).statusCode, 403);
  });
  it('default recruiter owner: ADMIN only; fills empty open vacancies, never overwrites', async () => {
    const pool = await getPool(); const ADMIN_E = 'admin.test@cpaxtra.co.th';
    const dept = 'Test Dept Owner';
    const ownerOf = async () => ((await app.inject({ url: '/api/admin/owners', headers: as(ADMIN_E) })).json().rows as any[]).find(o => o.department === dept)?.recruiter ?? null;
    const setOwner = (recruiter: string) => app.inject({ method: 'PUT', url: '/api/admin/owners', headers: as(ADMIN_E), payload: { acting_name: 'Test Admin', department: dept, recruiter } });
    const originalOwner = await ownerOf();
    const created: number[] = [];
    try {
      // own data: this department has no Default Owner, and two open vacancies -- one with 'Existing Owner', one with recruiter NULL
      if (originalOwner) assert.equal((await setOwner('')).statusCode, 200);
      for (let i = 0; i < 2; i++) {
        const v = await app.inject({ method: 'POST', url: '/api/vacancies', headers: as(hrEmail), payload: { acting_name: 'Test HR', store_code: hrStore, department: dept, level: 'Test Level', position_title: `Owner Test Position ${i}` } });
        assert.equal(v.statusCode, 201, v.body); created.push(v.json().vacancy_id);
      }
      await pool.request().input('a', created[0]).input('b', created[1]).query(`UPDATE vm.vacancy SET recruiter = N'Existing Owner' WHERE vacancy_id = @a; UPDATE vm.vacancy SET recruiter = NULL WHERE vacancy_id = @b`);
      const nullBefore = (await pool.request().input('d', dept).query(`SELECT COUNT(*) n FROM vm.vacancy WHERE department = @d AND queue_group <> 'CLOSED' AND (recruiter IS NULL OR recruiter = N'')`)).recordset[0].n;
      assert.ok(nullBefore >= 1, 'prepared at least one open vacancy without recruiter');

      assert.equal((await app.inject({ url: '/api/admin/owners', headers: as(hrEmail) })).statusCode, 403);
      assert.equal((await app.inject({ method: 'PUT', url: '/api/admin/owners', headers: as('ta.test@cpaxtra.co.th'), payload: { acting_name: 'Test TA', department: dept, recruiter: 'X' } })).statusCode, 403);
      assert.equal((await app.inject({ method: 'PUT', url: '/api/admin/owners', headers: as(ADMIN_E), payload: { department: dept, recruiter: 'X' } })).statusCode, 400);
      await ensureRecruiter('Owner Test');
      const res = await setOwner('Owner Test');
      assert.equal(res.statusCode, 200, res.body); assert.ok(res.json().filled >= 1);
      const left = (await pool.request().input('d', dept).query(`SELECT COUNT(*) n FROM vm.vacancy WHERE department = @d AND queue_group <> 'CLOSED' AND (recruiter IS NULL OR recruiter = N'')`)).recordset[0].n;
      assert.equal(left, 0);
      assert.equal((await pool.request().input('a', created[0]).query(`SELECT recruiter FROM vm.vacancy WHERE vacancy_id = @a`)).recordset[0].recruiter, 'Existing Owner', 'existing recruiter kept');
      assert.equal((await pool.request().input('b', created[1]).query(`SELECT recruiter FROM vm.vacancy WHERE vacancy_id = @b`)).recordset[0].recruiter, 'Owner Test', 'empty one filled');
      assert.equal(await ownerOf(), 'Owner Test');
    } finally {
      // leave nothing behind: owner back to what it was, test vacancies back to "no recruiter"
      if (created.length) await pool.request().query(`UPDATE vm.vacancy SET recruiter = NULL WHERE vacancy_id IN (${created.map(Number).join(',')})`);
      if ((await ownerOf()) !== originalOwner) await setOwner(originalOwner ?? '');
    }
  });
  it('note without acting_name -> 400', async () => {
    const r = ((await app.inject({ url: '/api/vacancies', headers: as('ta.test@cpaxtra.co.th') })).json().rows as any[])[0];
    assert.equal((await app.inject({ method: 'POST', url: `/api/vacancies/${r.vacancy_id}/comments`, headers: as('ta.test@cpaxtra.co.th'), payload: { body: 'x' } })).statusCode, 400);
  });
  it('acting_name / note validation -> 422 with Thai message (missing -> 400)', async () => {
    const r = ((await app.inject({ url: '/api/vacancies', headers: as(hrEmail) })).json().rows as any[])[0];
    const patch = (acting_name: unknown) => app.inject({ method: 'PATCH', url: `/api/vacancies/${r.vacancy_id}`, headers: as(hrEmail), payload: { acting_name, row_version: r.row_version, changes: { fulfillment_plan: 'Hold' } } });
    for (const bad of ['a', ' ก ', 'กกกก', 'หกกหก', 'sdasd', 'asdfgh']) {
      const res = await patch(bad);
      assert.equal(res.statusCode, 422, `${bad}: ${res.body}`);
      assert.match(res.json().message, /[ก-๙]/, 'message is Thai');
    }
    assert.equal((await patch(undefined)).statusCode, 400);
    const ta = 'ta.test@cpaxtra.co.th';
    for (const bad of ['', 'ก', 'sdasd', 'หกกหก', 'aaaa']) {
      const res = await app.inject({ method: 'POST', url: `/api/vacancies/${r.vacancy_id}/comments`, headers: as(ta), payload: { acting_name: 'Test TA', body: bad } });
      assert.equal(res.statusCode, 422, `note ${JSON.stringify(bad)}: ${res.body}`);
      assert.match(res.json().message, /[ก-๙]/);
    }
    const badName = await app.inject({ method: 'POST', url: `/api/vacancies/${r.vacancy_id}/comments`, headers: as(ta), payload: { acting_name: 'sdasd', body: 'รอผลสัมภาษณ์' } });
    assert.equal(badName.statusCode, 422);
    const good = await app.inject({ method: 'POST', url: `/api/vacancies/${r.vacancy_id}/comments`, headers: as(ta), payload: { acting_name: 'Test TA', body: 'รอผลสัมภาษณ์ 2 คน' } });
    assert.equal(good.statusCode, 201, good.body);
  });
  it('store confirmation: HR own store ok + last date shown; validation, role and store scope enforced', async () => {
    const url = `/api/stores/${hrStore}/confirm`;
    assert.equal((await app.inject({ method: 'POST', url, headers: as(hrEmail), payload: {} })).statusCode, 400);
    assert.equal((await app.inject({ method: 'POST', url, headers: as(hrEmail), payload: { acting_name: 'sdasd' } })).statusCode, 422);
    assert.equal((await app.inject({ method: 'POST', url, headers: as('ta.test@cpaxtra.co.th'), payload: { acting_name: 'Test TA' } })).statusCode, 403);
    assert.equal((await app.inject({ method: 'POST', url: `/api/stores/${otherStore}/confirm`, headers: as(hrEmail), payload: { acting_name: 'Test HR' } })).statusCode, 403);
    const ok = await app.inject({ method: 'POST', url, headers: as(hrEmail), payload: { acting_name: 'Test HR' } });
    assert.equal(ok.statusCode, 200, ok.body);
    assert.ok(ok.json().confirmed >= 1);
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());
    assert.equal(ok.json().confirmed_on, today);
    const lk = (await app.inject({ url: '/api/lookups', headers: as(hrEmail) })).json();
    assert.equal(lk.stores.find((x: any) => x.code === hrStore).last_confirmed_on, today);
  });

  // ---- Recruitment Status by Fulfillment Plan, cycles, reopen (each test creates its own vacancy: independent of leftover data) ----
  const ADMIN = 'admin.test@cpaxtra.co.th', TA = 'ta.test@cpaxtra.co.th', EXEC = 'exec.test@cpaxtra.co.th';
  const newVacancy = async () => {
    const res = await app.inject({ method: 'POST', url: '/api/vacancies', headers: as(hrEmail), payload: { acting_name: 'Test HR', store_code: hrStore, department: 'Test Dept Cycle', level: 'Section Manager', position_title: 'Cycle Test ' + Date.now() } });
    assert.equal(res.statusCode, 201, res.body); return res.json().vacancy_id as number;
  };
  const getRow = async (id: number) => (await app.inject({ url: `/api/vacancies/${id}`, headers: as(ADMIN) })).json();
  const patchAs = async (who: string, id: number, changes: Record<string, unknown>) =>
    app.inject({ method: 'PATCH', url: `/api/vacancies/${id}`, headers: as(who), payload: { acting_name: 'Test User', row_version: (await getRow(id)).row_version, changes } });
  const cyclesOf = async (id: number) => (await app.inject({ url: `/api/vacancies/${id}/cycles`, headers: as(ADMIN) })).json().rows as any[];

  it('status must match plan -> 422 (Cancel/Hold have no status; Promote Done only for Promote, Transfer Done only for Transfer)', async () => {
    const id = await newVacancy();
    const bad: [string, string][] = [['Cancel / No Replacement', 'Hiring'], ['Hold', 'Recruiting'], ['Internal Promote', 'Transfer Done'], ['Internal Transfer', 'Promote Done'], ['External Recruit', 'In Progress'], ['Parallel Search', 'Promote Done']];
    for (const [plan, status] of bad) {
      const res = await patchAs(ADMIN, id, { fulfillment_plan: plan, recruitment_status: status });
      assert.equal(res.statusCode, 422, `${plan} + ${status}: ${res.body}`);
    }
    assert.equal((await getRow(id)).fulfillment_plan, null, 'nothing was saved');
    assert.equal((await patchAs(ADMIN, id, { recruitment_status: 'Recruiting' })).statusCode, 422, 'blank plan has no status');
  });

  it('status permissions: External -> TA/ADMIN, Internal -> HR/ADMIN, per plan', async () => {
    const id = await newVacancy();
    assert.equal((await patchAs(ADMIN, id, { fulfillment_plan: 'External Recruit' })).statusCode, 200);
    assert.equal((await patchAs(hrEmail, id, { recruitment_status: 'Recruiting' })).statusCode, 403, 'HR cannot edit external status');
    assert.equal((await patchAs(EXEC, id, { recruitment_status: 'Recruiting' })).statusCode, 403);
    const ta = await patchAs(TA, id, { recruitment_status: 'Recruiting' }); assert.equal(ta.statusCode, 200, ta.body);
    assert.equal(ta.json().recruitment_status, 'Recruiting');
    assert.equal((await patchAs(ADMIN, id, { fulfillment_plan: 'Internal Promote' })).statusCode, 200);
    assert.equal((await getRow(id)).recruitment_status, null, 'cross-group plan change cleared the external status');
    assert.equal((await patchAs(TA, id, { recruitment_status: 'In Progress' })).statusCode, 403, 'TA cannot edit internal status');
    const hr = await patchAs(hrEmail, id, { recruitment_status: 'In Progress' }); assert.equal(hr.statusCode, 200, hr.body);
    assert.equal((await patchAs(hrEmail, id, { recruitment_status: 'Promote Done' })).statusCode, 200);
    assert.equal((await patchAs(hrEmail, id, { recruitment_status: 'Transfer Done' })).statusCode, 422);
  });

  it('plan change clears the status in the same transaction and audits "ล้างเพราะเปลี่ยน Plan"', async () => {
    for (const target of ['Hold', 'Cancel / No Replacement', 'Internal Transfer']) {
      const id = await newVacancy();
      await patchAs(ADMIN, id, { fulfillment_plan: 'External Recruit' });
      assert.equal((await patchAs(TA, id, { recruitment_status: 'Interview' })).statusCode, 200);
      const res = await patchAs(hrEmail, id, { fulfillment_plan: target });
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(res.json().recruitment_status, null, `${target}: status cleared`);
      assert.ok(res.json().cleared.includes('recruitment_status'));
      const audit = (await app.inject({ url: `/api/vacancies/${id}/audit`, headers: as(hrEmail) })).json().rows as any[];
      const row = audit.find(a => a.field === 'recruitment_status' && a.new_value === null && a.old_value === 'Interview');
      assert.ok(row, `${target}: audit row`); assert.equal(row.note, 'ล้างเพราะเปลี่ยน Plan');
    }
  });

  it('cycle: started on first Recruiting, closed on Closed; reopen creates cycle 2 (HR/ADMIN only, reason required, only when closed)', async () => {
    const id = await newVacancy();
    assert.equal((await cyclesOf(id)).length, 1);
    assert.equal((await cyclesOf(id))[0].recruiting_started_at, null);
    await patchAs(ADMIN, id, { fulfillment_plan: 'External Recruit' });
    await ensureRecruiter('Recruiter Test');
    await patchAs(TA, id, { recruiter: 'Recruiter Test' });
    const reopen = (who: string, payload: Record<string, unknown>) => app.inject({ method: 'POST', url: `/api/vacancies/${id}/reopen`, headers: as(who), payload: { acting_name: 'Test User', ...payload } });
    assert.equal((await reopen(hrEmail, { reason: 'resign' })).statusCode, 409, 'cycle still open');
    assert.equal((await patchAs(TA, id, { recruitment_status: 'Recruiting' })).statusCode, 200);
    assert.ok((await cyclesOf(id))[0].recruiting_started_at, 'recruiting_started_at set');
    assert.equal((await cyclesOf(id))[0].closed_at, null);
    assert.equal((await patchAs(TA, id, { recruitment_status: 'Closed' })).statusCode, 200);
    const c1 = (await cyclesOf(id))[0]; assert.ok(c1.closed_at); assert.ok(c1.days >= 0);

    assert.equal((await reopen(TA, { reason: 'resign' })).statusCode, 403);
    assert.equal((await reopen(EXEC, { reason: 'resign' })).statusCode, 403);
    assert.equal((await reopen(hrEmail, {})).statusCode, 422, 'reason required');
    assert.equal((await reopen(hrEmail, { reason: 'other' })).statusCode, 422, 'other needs text');
    assert.equal((await reopen(hrEmail, { reason: 'other', reason_text: 'sdasd' })).statusCode, 422);
    assert.equal((await app.inject({ method: 'POST', url: `/api/vacancies/${id}/reopen`, headers: as(hrEmail), payload: { reason: 'resign' } })).statusCode, 400, 'acting_name required');

    // expected recruiter after reopen = the department's Default Owner (null when none); restore the owner afterwards
    const dept = (await app.inject({ url: `/api/vacancies/${id}`, headers: as(ADMIN) })).json().department as string;
    const ownerOf = async () => ((await app.inject({ url: '/api/admin/owners', headers: as(ADMIN) })).json().rows as any[]).find(o => o.department === dept)?.recruiter ?? null;
    const originalOwner = await ownerOf();
    try {
    const activeNames: string[] = (await app.inject({ url: '/api/lookups', headers: as(ADMIN) })).json().recruiters;
    const owner = await ownerOf();
    const expectedRecruiter = owner && activeNames.some(n => n.toLowerCase() === String(owner).toLowerCase()) ? activeNames.find(n => n.toLowerCase() === String(owner).toLowerCase()) : null; // only an active master name is applied
    const ok = await reopen(hrEmail, { reason: 'other', reason_text: 'ขยายทีมเพิ่มอัตรา' });
    assert.equal(ok.statusCode, 201, ok.body);
    const r = ok.json();
    assert.equal(r.fulfillment_plan, null); assert.equal(r.recruitment_status, null); assert.equal(r.recruiter, expectedRecruiter, 'recruiter = department Default Owner (or null)');
    assert.equal(r.cycle_no, 2); assert.equal(r.cycle_closed_at, null);
    const cycles = await cyclesOf(id);
    assert.deepEqual(cycles.map(c => c.cycle_no), [2, 1]);
    assert.equal(cycles[0].reopen_reason, 'อื่นๆ: ขยายทีมเพิ่มอัตรา'); assert.equal(cycles[0].reopened_by, 'Test User');
    assert.ok(cycles[1].closed_at, 'cycle 1 history kept');
    assert.equal((await app.inject({ url: `/api/vacancies/${id}/cycles`, headers: as(EXEC) })).json().rows[0].reopen_reason, 'เปิดหาทดแทน', 'free text hidden from EXEC');
    const audit = (await app.inject({ url: `/api/vacancies/${id}/audit`, headers: as(hrEmail) })).json().rows as any[];
    assert.ok(audit.some(a => a.action === 'REOPEN'));
    assert.equal((await reopen(hrEmail, { reason: 'resign' })).statusCode, 409, 'new cycle is open again');
    } finally {
      if ((await ownerOf()) !== originalOwner) await app.inject({ method: 'PUT', url: '/api/admin/owners', headers: as(ADMIN), payload: { department: dept, recruiter: originalOwner ?? '', acting_name: 'Test User' } });
    }
  });

  it('Cancel closes the cycle; Internal Promote Done closes it; dashboard KPI shape', async () => {
    const id = await newVacancy();
    await patchAs(hrEmail, id, { fulfillment_plan: 'Internal Promote' });
    assert.equal((await patchAs(hrEmail, id, { recruitment_status: 'In Progress' })).statusCode, 200);
    assert.ok((await cyclesOf(id))[0].recruiting_started_at, 'In Progress starts the cycle');
    await patchAs(hrEmail, id, { recruitment_status: 'Promote Done' });
    assert.ok((await cyclesOf(id))[0].closed_at);
    const id2 = await newVacancy();
    await patchAs(hrEmail, id2, { fulfillment_plan: 'Cancel / No Replacement' });
    assert.ok((await cyclesOf(id2))[0].closed_at, 'Cancel closes the cycle');

    const k = (await app.inject({ url: '/api/kpi', headers: as(ADMIN) })).json();
    assert.deepEqual(Object.keys(k.aging), ['0-30', '31-60', '61-90', '>90', 'ยังไม่เริ่มสรรหา']);
    assert.deepEqual(Object.keys(k.pipeline), ['ยังไม่ระบุสถานะ', 'Recruiting', 'Review CV', 'Interview', 'Hiring', 'Onboarding']);
    assert.deepEqual(Object.keys(k.pipeline_internal), ['ยังไม่ระบุสถานะ', 'In Progress', 'Done']);
    assert.ok(k.pipeline_internal.Done >= 1);
    assert.ok(k.time_to_fill.cycles >= 1 && typeof k.time_to_fill.avg_days === 'number');
  });
});

describe('list filters, export.xlsx', () => {
  const ADMIN = 'admin.test@cpaxtra.co.th', TA = 'ta.test@cpaxtra.co.th', EXEC = 'exec.test@cpaxtra.co.th';
  const list = async (who: string, qs = '') => (await app.inject({ url: `/api/vacancies${qs ? `?${qs}` : ''}`, headers: as(who) })).json().rows as any[];
  const ids = (rows: any[]) => rows.map(r => r.vacancy_id).sort((a, b) => a - b);
  const enc = encodeURIComponent;
  const sheet = async (who: string, qs = '') => {
    const res = await app.inject({ url: `/api/vacancies/export.xlsx${qs ? `?${qs}` : ''}`, headers: as(who) });
    assert.equal(res.statusCode, 200, res.body.slice(0, 200));
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(res.rawPayload as any);
    return { res, ws: wb.worksheets[0] };
  };

  it('each filter returns exactly the matching rows (and "none" options)', async () => {
    const all = await list(TA);
    assert.ok(all.length > 5);
    const regionOf = new Map((await (await getPool()).request().query(`SELECT v.vacancy_id, s.regional_group FROM vm.vacancy v JOIN core.store s ON s.store_code = v.store_code`)).recordset.map(r => [r.vacancy_id, r.regional_group]));
    const cases: [string, string, (r: any) => boolean][] = [];
    const pick = (f: (r: any) => any) => all.map(f).find(v => v);
    const plan = pick(r => r.fulfillment_plan), status = pick(r => r.recruitment_status), rec = pick(r => r.recruiter), level = pick(r => r.level), region = pick(r => regionOf.get(r.vacancy_id));
    cases.push(['plan', plan, r => r.fulfillment_plan === plan], ['status', status, r => r.recruitment_status === status], ['status', '__none__', r => !r.recruitment_status],
      ['recruiter', rec, r => r.recruiter === rec], ['recruiter', '__none__', r => !r.recruiter], ['level', level, r => r.level === level], ['region', region, r => regionOf.get(r.vacancy_id) === region]);
    for (const [k, v, pred] of cases) {
      const got = await list(TA, `${k}=${enc(v)}`);
      assert.deepEqual(ids(got), ids(all.filter(pred)), `filter ${k}=${v}`);
    }
    // combined filters = intersection
    const both = await list(TA, `plan=${enc(plan)}&level=${enc(level)}`);
    assert.deepEqual(ids(both), ids(all.filter(r => r.fulfillment_plan === plan && r.level === level)));
    assert.equal((await list(TA, 'status=__none__')).filter(r => r.recruitment_status).length, 0);
  });

  it('lookups facets only list values the user may see', async () => {
    const f = (await app.inject({ url: '/api/lookups', headers: as(hrEmail) })).json().facets;
    const mine = await list(hrEmail);
    assert.deepEqual(f.levels, [...new Set(mine.map(r => r.level))].sort((a, b) => a.localeCompare(b, 'th')));
    assert.ok(f.recruiters.every((x: string) => mine.some(r => r.recruiter === x)));
    assert.ok(f.regions.length >= 1 && f.regions.length <= (await app.inject({ url: '/api/lookups', headers: as(TA) })).json().facets.regions.length);
  });

  it("special characters in filters/search never break the query (' % _ [ ; --)", async () => {
    const nasty = ["'", "''", "' OR 1=1 --", "'; DROP TABLE vm.vacancy; --", '%', '_', '[', '[a-z]', '\\', 'ไทย"<>&'];
    for (const v of nasty) for (const k of ['q', 'plan', 'status', 'recruiter', 'level', 'region', 'store', 'queue']) {
      const res = await app.inject({ url: `/api/vacancies?${k}=${enc(v)}`, headers: as(TA) });
      assert.equal(res.statusCode, 200, `${k}=${v}: ${res.body.slice(0, 120)}`);
      if (k !== 'q') assert.equal(res.json().rows.length, 0);
      const x = await app.inject({ url: `/api/vacancies/export.xlsx?${k}=${enc(v)}`, headers: as(TA) });
      assert.equal(x.statusCode, 200, `export ${k}=${v}`);
    }
    assert.equal((await list(TA, 'q=%25')).length, 0, '% is a literal, not a wildcard');
    assert.ok((await list(TA)).length > 5, 'table still intact');
  });

  it('export: HR gets only own store; xlsx format, real dates, audit row', async () => {
    const { res, ws } = await sheet(hrEmail);
    assert.match(String(res.headers['content-type']), /spreadsheetml\.sheet/);
    assert.match(String(res.headers['content-disposition']), /filename="Vacancy_\d{8}\.xlsx"/);
    const head = (ws.getRow(1).values as any[]).slice(1);
    assert.deepEqual(head, ['Vacancy No', 'Store Code', 'Store Name', 'Region', 'Department', 'Position', 'Position Level', 'Fulfillment Plan', 'Status', 'Recruiter', 'เปิดรอบ', 'เริ่มสรรหา', 'Aging (วัน)', 'Last Update', 'Updated By']);
    assert.equal((ws.getRow(1).getCell(1).fill as any).fgColor.argb, 'FF306FC7');
    assert.equal(ws.views[0].state, 'frozen'); assert.equal((ws.views[0] as any).ySplit, 1);
    const rows: any[][] = []; ws.eachRow((r, n) => { if (n > 1) rows.push((r.values as any[]).slice(1)); });
    const mine = await list(hrEmail);
    assert.equal(rows.length, mine.length);
    assert.ok(rows.every(r => String(r[1]).trim() === hrStore), 'only own store');
    const first = rows[0]; assert.ok(first[10] instanceof Date, 'เปิดรอบ is a real date'); assert.ok(first[13] instanceof Date, 'Last Update is a real date');
    const aud = (await (await getPool()).request().input('e', hrEmail).query(`SELECT TOP 1 new_value, action FROM vm.audit_log WHERE user_email = @e AND action = 'EXPORT' ORDER BY audit_id DESC`)).recordset[0];
    assert.equal(aud.new_value, String(mine.length));
  });

  it('export honours the current filters; EXEC export has no notes / hr_remark', async () => {
    const all = await list(TA); const plan = all.find(r => r.fulfillment_plan)!.fulfillment_plan;
    const { ws } = await sheet(TA, `plan=${enc(plan)}`);
    assert.equal(ws.rowCount - 1, (await list(TA, `plan=${enc(plan)}`)).length);
    const { ws: wsx } = await sheet(EXEC);
    const text = JSON.stringify(wsx.getSheetValues());
    assert.ok(!/note|comment|remark/i.test(JSON.stringify((wsx.getRow(1).values as any[]))), 'no note/remark columns');
    const noteBody = (await (await getPool()).request().query(`SELECT TOP 1 body FROM vm.vacancy_comment ORDER BY comment_id DESC`)).recordset[0]?.body;
    if (noteBody) assert.ok(!text.includes(noteBody), 'note text not exported');
    assert.equal((await app.inject({ url: '/api/vacancies/export.xlsx' })).statusCode, 401);
  });
});

describe('recruiter master list + dashboard drill-down', () => {
  const ADMIN = 'admin.test@cpaxtra.co.th', TA = 'ta.test@cpaxtra.co.th', EXEC = 'exec.test@cpaxtra.co.th';
  const A = as(ADMIN);
  const run = Date.now().toString(36);
  const nm = (s: string) => `Zz ${s} ${run}`;
  const list = async (who: string, qs = '') => (await app.inject({ url: `/api/vacancies${qs ? `?${qs}` : ''}`, headers: as(who) })).json().rows as any[];
  const master = async () => (await app.inject({ url: '/api/admin/recruiters', headers: A })).json().rows as any[];
  const enc = encodeURIComponent;
  const newVac = async (dept = 'Test Dept Recruiter') => {
    const res = await app.inject({ method: 'POST', url: '/api/vacancies', headers: as(hrEmail), payload: { acting_name: 'Test HR', store_code: hrStore, department: dept, level: 'Test Level', position_title: 'Recruiter Test Position' } });
    assert.equal(res.statusCode, 201, res.body); return res.json();
  };
  const patch = (who: string, v: any, changes: Record<string, unknown>) => app.inject({ method: 'PATCH', url: `/api/vacancies/${v.vacancy_id}`, headers: as(who), payload: { acting_name: 'Test User', row_version: v.row_version, changes } });

  it('only ADMIN manages the list; names are validated; duplicates (any case) rejected', async () => {
    for (const who of [hrEmail, TA, EXEC]) {
      assert.equal((await app.inject({ url: '/api/admin/recruiters', headers: as(who) })).statusCode, 403);
      assert.equal((await app.inject({ method: 'POST', url: '/api/admin/recruiters', headers: as(who), payload: { acting_name: 'Test User', display_name: nm('x') } })).statusCode, 403);
      assert.equal((await app.inject({ method: 'PATCH', url: '/api/admin/recruiters/1', headers: as(who), payload: { acting_name: 'Test User', is_active: false } })).statusCode, 403);
      assert.equal((await app.inject({ method: 'DELETE', url: '/api/admin/recruiters/1', headers: as(who) })).statusCode, 403);
    }
    assert.equal((await app.inject({ method: 'POST', url: '/api/admin/recruiters', headers: A, payload: { display_name: nm('a') } })).statusCode, 400, 'acting_name required');
    assert.equal((await app.inject({ method: 'POST', url: '/api/admin/recruiters', headers: A, payload: { acting_name: 'Test Admin', display_name: 'x' } })).statusCode, 422, 'too short');
    assert.equal((await app.inject({ method: 'POST', url: '/api/admin/recruiters', headers: A, payload: { acting_name: 'Test Admin', display_name: nm('mail'), email: 'not-an-email' } })).statusCode, 422);
    const ok = await app.inject({ method: 'POST', url: '/api/admin/recruiters', headers: A, payload: { acting_name: 'Test Admin', display_name: nm('Dup') } });
    assert.equal(ok.statusCode, 201, ok.body);
    assert.equal((await app.inject({ method: 'POST', url: '/api/admin/recruiters', headers: A, payload: { acting_name: 'Test Admin', display_name: nm('dup').toUpperCase() } })).statusCode, 422, 'duplicate ignoring case');
    const id = ok.json().recruiter_id;
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/admin/recruiters/${id}`, headers: A })).statusCode, 200, 'unused name can be deleted');
  });

  it('vacancy recruiter must be an active master name (422); inactive names rejected; legacy names flagged', async () => {
    const name = nm('Pick'); const id = await ensureRecruiter(name);
    const v = await newVac();
    assert.equal((await patch(TA, v, { recruiter: nm('Nobody') })).statusCode, 422);
    const ok = await patch(TA, v, { recruiter: name.toLowerCase() });
    assert.equal(ok.statusCode, 200, ok.body); assert.equal(ok.json().recruiter, name, 'stored with the canonical master spelling'); assert.equal(ok.json().recruiter_unlisted, false);
    assert.ok((await app.inject({ url: '/api/lookups', headers: as(TA) })).json().recruiters.includes(name));
    // clearing is always allowed
    const cleared = await patch(TA, ok.json(), { recruiter: null }); assert.equal(cleared.statusCode, 200);
    // deactivate -> no longer accepted, gone from the picker; a vacancy that already has it is flagged "unlisted"
    const again = await patch(TA, cleared.json(), { recruiter: name }); assert.equal(again.statusCode, 200);
    assert.equal((await app.inject({ method: 'PATCH', url: `/api/admin/recruiters/${id}`, headers: A, payload: { acting_name: 'Test Admin', is_active: false } })).statusCode, 200);
    assert.equal((await patch(TA, again.json(), { recruiter: null })).statusCode, 200);
    assert.equal((await patch(TA, (await app.inject({ url: `/api/vacancies/${v.vacancy_id}`, headers: A })).json(), { recruiter: name })).statusCode, 422, 'inactive name rejected');
    assert.ok(!(await app.inject({ url: '/api/lookups', headers: as(TA) })).json().recruiters.includes(name));
    await (await getPool()).request().input('n', name).input('id', v.vacancy_id).query(`UPDATE vm.vacancy SET recruiter = @n WHERE vacancy_id = @id`);
    assert.equal((await app.inject({ url: `/api/vacancies/${v.vacancy_id}`, headers: A })).json().recruiter_unlisted, true, 'legacy / inactive name still shown but flagged');
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/admin/recruiters/${id}`, headers: A })).statusCode, 409, 'cannot delete while a vacancy uses the name');
    // default owner must also be an active name
    assert.equal((await app.inject({ method: 'PUT', url: '/api/admin/owners', headers: A, payload: { acting_name: 'Test Admin', department: 'Test Dept Recruiter', recruiter: nm('Nobody') } })).statusCode, 422);
    assert.equal((await app.inject({ method: 'PUT', url: '/api/admin/owners', headers: A, payload: { acting_name: 'Test Admin', department: 'Test Dept Recruiter', recruiter: name } })).statusCode, 422, 'inactive owner rejected');
  });

  it('renaming updates every vacancy using the name (with audit) and the department owner', async () => {
    const oldName = nm('Before'); const newName = nm('After'); const id = await ensureRecruiter(oldName);
    const v1 = await newVac(), v2 = await newVac();
    assert.equal((await patch(TA, v1, { recruiter: oldName })).statusCode, 200); assert.equal((await patch(TA, v2, { recruiter: oldName })).statusCode, 200);
    assert.equal((await app.inject({ method: 'PUT', url: '/api/admin/owners', headers: A, payload: { acting_name: 'Test Admin', department: 'Test Dept Recruiter', recruiter: oldName } })).statusCode, 200);
    const res = await app.inject({ method: 'PATCH', url: `/api/admin/recruiters/${id}`, headers: A, payload: { acting_name: 'Test Admin', display_name: newName } });
    assert.equal(res.statusCode, 200, res.body); assert.ok(res.json().renamed_vacancies >= 2);
    for (const v of [v1, v2]) {
      const got = (await app.inject({ url: `/api/vacancies/${v.vacancy_id}`, headers: A })).json();
      assert.equal(got.recruiter, newName); assert.equal(got.recruiter_unlisted, false);
      const audit = (await app.inject({ url: `/api/vacancies/${v.vacancy_id}/audit`, headers: A })).json().rows as any[];
      assert.ok(audit.some(a => a.field === 'recruiter' && a.old_value === oldName && a.new_value === newName && a.acting_name === 'Test Admin'), 'rename audited');
    }
    assert.equal(((await app.inject({ url: '/api/admin/owners', headers: A })).json().rows as any[]).find(o => o.department === 'Test Dept Recruiter').recruiter, newName);
    assert.equal((await list(TA, `recruiter=${enc(oldName)}`)).length, 0); assert.equal((await list(TA, `recruiter=${enc(newName)}`)).length, (await master()).find(m => m.recruiter_id === id).vacancies);
    assert.equal((await app.inject({ method: 'PATCH', url: `/api/admin/recruiters/${id}`, headers: A, payload: { acting_name: 'Test Admin', display_name: (await master()).find(m => m.is_active && m.recruiter_id !== id).display_name.toUpperCase() } })).statusCode, 422, 'rename onto an existing name');
    await app.inject({ method: 'PUT', url: '/api/admin/owners', headers: A, payload: { acting_name: 'Test Admin', department: 'Test Dept Recruiter', recruiter: '' } }); // leave no owner behind
  });

  it('Dashboard numbers == rows in the drill-down list (same filter as the web link)', async () => {
    const name = nm('Load'); await ensureRecruiter(name);
    // make sure the interesting buckets exist: an External vacancy being recruited, an Internal one, a recruiter workload
    const e = await newVac(); await patch(ADMIN, e, { fulfillment_plan: 'External Recruit' }); await patch(TA, (await app.inject({ url: `/api/vacancies/${e.vacancy_id}`, headers: A })).json(), { recruitment_status: 'Recruiting', recruiter: name });
    const i = await newVac(); await patch(hrEmail, i, { fulfillment_plan: 'Internal Promote' });
    const k = (await app.inject({ url: '/api/kpi', headers: as(TA) })).json();
    const count = async (qs: string) => (await list(TA, qs)).length;
    assert.equal(await count(''), k.total); assert.equal(await count('open=1'), k.open);
    for (const [key, n] of Object.entries(k.by_queue)) assert.equal(await count(`queue=${enc(key)}`), n, `queue ${key}`);
    for (const [key, n] of Object.entries(k.aging)) assert.equal(await count(`aging=${key === 'ยังไม่เริ่มสรรหา' ? 'not_started' : enc(key)}`), n, `aging ${key}`);
    for (const [key, n] of Object.entries(k.pipeline)) assert.equal(await count(`group=external&cycle=open&status=${key === 'ยังไม่ระบุสถานะ' ? '__none__' : enc(key)}`), n, `pipeline ${key}`);
    for (const [key, n] of Object.entries(k.pipeline_internal)) assert.equal(await count(`group=internal&status=${key === 'Done' ? '__done__' : key === 'ยังไม่ระบุสถานะ' ? '__none__' : enc(key)}`), n, `internal ${key}`);
    for (const [key, n] of Object.entries(k.by_region)) assert.equal(await count(`region=${key === '-' ? '__none__' : enc(key)}`), n, `region ${key}`);
    for (const [key, n] of Object.entries(k.by_plan)) assert.equal(await count(`plan=${enc(key)}`), n, `plan ${key}`);
    assert.equal(Object.values(k.by_plan).reduce((a: number, b: any) => a + b, 0), k.total, 'plan summary adds up to the total');
    for (const w of k.workload) assert.equal(await count(`open=1&recruiter=${enc(w.recruiter ?? '__none__')}`), w.open, `workload ${w.recruiter}`);
    assert.equal(k.workload.reduce((a: number, w: any) => a + w.open, 0), k.open, 'workload adds up to the open count');
    assert.ok(k.workload.some((w: any) => w.recruiter === name && w.open >= 1 && w.avg_aging !== null), 'new recruiter appears with an average aging');
    assert.ok(k.aging['0-30'] + k.aging['31-60'] + k.aging['61-90'] + k.aging['>90'] + k.aging['ยังไม่เริ่มสรรหา'] >= 1);
    // HR sees only own store: same equality inside the scope
    const kh = (await app.inject({ url: '/api/kpi', headers: as(hrEmail) })).json();
    assert.equal((await list(hrEmail, 'open=1')).length, kh.open); assert.equal((await list(hrEmail)).length, kh.total);
    for (const [key, n] of Object.entries(kh.aging)) assert.equal((await list(hrEmail, `aging=${key === 'ยังไม่เริ่มสรรหา' ? 'not_started' : enc(key)}`)).length, n, `HR aging ${key}`);
    // unknown drill values return nothing instead of everything
    for (const q of ['aging=zzz', 'group=zzz', 'cycle=zzz', 'open=0']) assert.equal(await count(q), 0, q);
  });
});
