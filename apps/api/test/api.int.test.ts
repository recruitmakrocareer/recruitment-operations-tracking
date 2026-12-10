// Integration test: needs SQL Server + migrated + seeded DB (CI provides). AUTH_MODE=dev.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { createApp } from '../src/app.js';
import { closePool, getPool } from '../src/db.js';
import { bangkokDay, closeDueCycles } from '../src/jobs.js';
import { VOID_MSG } from '../src/voidCycle.js';

let app: FastifyInstance; let base = { maxVac: 0, nVac: 0, maxAudit: 0, maxRecruiter: 0, nBudget: 0, nOwner: 0 };
let hrEmail = ''; let hrStore = ''; let otherStore = '';
const as = (u: string) => ({ 'x-dev-user': u });
// the DB survives between rounds: fixtures use a run-unique department so a closed vacancy of an older round is never reused by a new POST (same Budget group = same vacancy)
const RUN = Date.now().toString(36); let seq = 0; const uniq = () => `${RUN}${++seq}`;
/** the mandatory facts of every "open a position" call (reason + 2 dates) */
const INFO = { vacancy_reason: 'Resignation', incumbent_effective_date: '2026-12-01', requested_start_date: '2026-12-15' };

const scalar = async (text: string) => Number(Object.values((await (await getPool()).request().query(text)).recordset[0])[0] ?? 0);
before(async () => {
  app = await createApp();
  base = {
    maxVac: await scalar(`SELECT COALESCE(MAX(vacancy_id), 0) FROM vm.vacancy`), nVac: await scalar(`SELECT COUNT(*) FROM vm.vacancy`),
    maxAudit: await scalar(`SELECT COALESCE(MAX(audit_id), 0) FROM vm.audit_log`), maxRecruiter: await scalar(`SELECT COALESCE(MAX(recruiter_id), 0) FROM vm.recruiter`),
    nBudget: await scalar(`SELECT COUNT(*) FROM core.manpower_budget`), nOwner: await scalar(`SELECT COUNT(*) FROM vm.department_owner`),
  };
  const r = await (await getPool()).request().query(`SELECT TOP 2 s.store_code, s.hrm_email FROM core.store s WHERE EXISTS (SELECT 1 FROM vm.vacancy v WHERE v.store_code = s.store_code AND v.is_open = 1) AND s.hrm_email IS NOT NULL ORDER BY s.store_code`);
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
/** safety net: whatever this run created (vacancies, cycles, notes, audit, test Budget groups / owners / recruiters) is removed, so rounds never grow the DB
 *  (a growing DB crossed the list cap and made unrelated tests flaky). The assertions below then prove the data is back where it started. */
after(async () => {
  const pool = await getPool(); const run = (t: string) => pool.request().input('v', base.maxVac).input('a', base.maxAudit).input('r', base.maxRecruiter).query(t);
  await run(`DELETE FROM vm.vacancy_comment WHERE vacancy_id > @v; DELETE FROM vm.vacancy_cycle WHERE vacancy_id > @v;
             DELETE FROM vm.audit_log WHERE audit_id > @a AND (vacancy_id IS NULL OR vacancy_id > @v);
             DELETE FROM vm.vacancy WHERE vacancy_id > @v;
             DELETE FROM core.manpower_budget WHERE department LIKE N'Test Dept%';
             DELETE FROM vm.department_owner WHERE department LIKE N'Test Dept%';
             DELETE FROM vm.recruiter WHERE recruiter_id > @r;`);
  try {
    assert.equal(await scalar(`SELECT COUNT(*) FROM vm.vacancy`), base.nVac, 'vm.vacancy row count is unchanged after the whole suite');
    assert.equal(await scalar(`SELECT COUNT(*) FROM core.manpower_budget`), base.nBudget, 'core.manpower_budget row count is unchanged');
    assert.equal(await scalar(`SELECT COUNT(*) FROM vm.department_owner`), base.nOwner, 'vm.department_owner row count is unchanged');
  } finally { await app.close(); await closePool(); }
});

const audit0 = (res: { json(): any }) => res.json().rows as any[];
const audit0Has = (rows: any[], field: string) => rows.some(a => a.field === field);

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
    const r = rows.find(x => x.is_open && !x.cycle_closed_at)!; // a closed position cannot change plan
    const bad = await app.inject({ method: 'PATCH', url: `/api/vacancies/${r.vacancy_id}`, headers: as(hrEmail), payload: { acting_name: 'Test HR', row_version: r.row_version, changes: { recruiter: 'x' } } });
    assert.equal(bad.statusCode, 403, bad.body);
    // independent of leftover data: always change to a value different from the current one
    const next = r.fulfillment_plan === 'External Recruit' ? 'Internal Promote' : 'External Recruit';
    const other = next === 'Internal Promote' ? 'Internal Transfer' : 'Internal Promote';
    const patch = (row_version: string, changes: Record<string, unknown>) => app.inject({ method: 'PATCH', url: `/api/vacancies/${r.vacancy_id}`, headers: as(hrEmail), payload: { acting_name: 'Test HR', row_version, changes } });
    const ok = await patch(r.row_version, { fulfillment_plan: next });
    assert.equal(ok.statusCode, 200, ok.body);
    // new rule: the plan change sets the default status in the same transaction (Internal Promote -> In Progress, External Recruit -> Recruiting)
    const expectedStatus = next === 'Internal Promote' ? 'In Progress' : next === 'External Recruit' ? 'Recruiting' : null;
    assert.equal(ok.json().recruitment_status, expectedStatus);
    assert.deepEqual(ok.json().changed, ['fulfillment_plan', ...((r.recruitment_status ?? null) !== expectedStatus ? ['recruitment_status'] : [])]);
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
  it('acting_name is optional: without it the change saves (200) and audit records user_email + the logged-in display name', async () => {
    const r = ((await app.inject({ url: '/api/vacancies', headers: as(hrEmail) })).json().rows as any[]).find(x => x.is_open && !x.cycle_closed_at)!;
    const next = r.fulfillment_plan === 'Hold' ? 'Internal Promote' : 'Hold';
    const res = await app.inject({ method: 'PATCH', url: `/api/vacancies/${r.vacancy_id}`, headers: as(hrEmail), payload: { row_version: r.row_version, changes: { fulfillment_plan: next }, note: 'ทดสอบไม่มีชื่อผู้ดำเนินการ' } });
    assert.equal(res.statusCode, 200, res.body);
    const aud = ((await app.inject({ url: `/api/vacancies/${r.vacancy_id}/audit`, headers: as(hrEmail) })).json().rows as any[]).filter(a => a.field === 'fulfillment_plan');
    assert.ok(aud.length > 0 && aud[0].user_email === hrEmail && !!aud[0].acting_name && aud[0].acting_name !== 'undefined', JSON.stringify(aud[0]));
    // a stale / garbage acting_name from an old client is ignored, not rejected
    const again = await app.inject({ method: 'PATCH', url: `/api/vacancies/${r.vacancy_id}`, headers: as(hrEmail), payload: { acting_name: 'sdasd', row_version: res.json().row_version ?? (await app.inject({ url: `/api/vacancies/${r.vacancy_id}`, headers: as(hrEmail) })).json().row_version, changes: { fulfillment_plan: r.fulfillment_plan ?? 'Hold' }, note: 'ทดสอบชื่อเก่าถูกละไว้' } });
    assert.equal(again.statusCode, 200, again.body);
  });
  it('TA sets recruitment status -> change date and author recorded', async () => {
    const created = await app.inject({ method: 'POST', url: '/api/vacancies', headers: as('admin.test@cpaxtra.co.th'), payload: { acting_name: 'Test HR', store_code: hrStore, department: 'Test Dept Cycle ' + uniq(), level: 'Section Manager', position_title: 'Status Test ' + Date.now(), ...INFO } });
    const r = created.json();
    const plan = await app.inject({ method: 'PATCH', url: `/api/vacancies/${r.vacancy_id}`, headers: as(hrEmail), payload: { acting_name: 'Test HR', row_version: r.row_version, changes: { fulfillment_plan: 'External Recruit' } } });
    assert.equal(plan.statusCode, 200, plan.body);
    const res = await app.inject({ method: 'PATCH', url: `/api/vacancies/${r.vacancy_id}`, headers: as('ta.test@cpaxtra.co.th'), payload: { acting_name: 'Test TA', row_version: plan.json().row_version, changes: { recruitment_status: 'Interview' } } });
    assert.equal(res.statusCode, 200, res.body);
    assert.ok(res.json().recruitment_status_changed_at);
    const taName = (await app.inject({ url: '/api/me', headers: as('ta.test@cpaxtra.co.th') })).json().name;
    assert.ok(taName); assert.equal(res.json().recruitment_status_changed_by, taName, 'recorded under the logged-in display name, not a client-sent acting_name');
  });
  it('notes: TA can add and read; EXEC cannot read or write', async () => {
    const r = ((await app.inject({ url: '/api/vacancies', headers: as('ta.test@cpaxtra.co.th') })).json().rows as any[])[0];
    const add = await app.inject({ method: 'POST', url: `/api/vacancies/${r.vacancy_id}/comments`, headers: as('ta.test@cpaxtra.co.th'), payload: { acting_name: 'Test TA', body: 'int-test note' } });
    assert.equal(add.statusCode, 201, add.body);
    const list = (await app.inject({ url: `/api/vacancies/${r.vacancy_id}/comments`, headers: as('ta.test@cpaxtra.co.th') })).json().rows as any[];
    const taName = (await app.inject({ url: '/api/me', headers: as('ta.test@cpaxtra.co.th') })).json().name;
    assert.ok(taName); assert.ok(list.some(c => c.body === 'int-test note' && c.author_name === taName), 'note is stored under the logged-in display name');
    assert.equal((await app.inject({ url: `/api/vacancies/${r.vacancy_id}/comments`, headers: as('exec.test@cpaxtra.co.th') })).statusCode, 403);
    assert.equal((await app.inject({ method: 'POST', url: `/api/vacancies/${r.vacancy_id}/comments`, headers: as('exec.test@cpaxtra.co.th'), payload: { acting_name: 'X Y', body: 'no' } })).statusCode, 403);
  });
  it('default recruiter owner: ADMIN only; fills empty open vacancies, never overwrites', async () => {
    const pool = await getPool(); const ADMIN_E = 'admin.test@cpaxtra.co.th';
    const dept = 'Test Dept Owner ' + uniq();
    const ownerOf = async () => ((await app.inject({ url: '/api/admin/owners', headers: as(ADMIN_E) })).json().rows as any[]).find(o => o.department === dept)?.recruiter ?? null;
    const setOwner = (recruiter: string) => app.inject({ method: 'PUT', url: '/api/admin/owners', headers: as(ADMIN_E), payload: { acting_name: 'Test Admin', department: dept, recruiter } });
    const originalOwner = await ownerOf();
    const created: number[] = [];
    try {
      // own data: this department has no Default Owner, and two open vacancies -- one with 'Existing Owner', one with recruiter NULL
      if (originalOwner) assert.equal((await setOwner('')).statusCode, 200);
      for (let i = 0; i < 2; i++) {
        const v = await app.inject({ method: 'POST', url: '/api/vacancies', headers: as('admin.test@cpaxtra.co.th'), payload: { acting_name: 'Test HR', store_code: hrStore, department: dept, level: 'Test Level', position_title: `Owner Test Position ${i}`, ...INFO } });
        assert.equal(v.statusCode, 201, v.body); created.push(v.json().vacancy_id);
      }
      await pool.request().input('a', created[0]).input('b', created[1]).query(`UPDATE vm.vacancy SET recruiter = N'Existing Owner' WHERE vacancy_id = @a; UPDATE vm.vacancy SET recruiter = NULL WHERE vacancy_id = @b`);
      const nullBefore = (await pool.request().input('d', dept).query(`SELECT COUNT(*) n FROM vm.vacancy WHERE department = @d AND is_open = 1 AND (recruiter IS NULL OR recruiter = N'')`)).recordset[0].n;
      assert.ok(nullBefore >= 1, 'prepared at least one open vacancy without recruiter');

      assert.equal((await app.inject({ url: '/api/admin/owners', headers: as(hrEmail) })).statusCode, 403);
      assert.equal((await app.inject({ method: 'PUT', url: '/api/admin/owners', headers: as('ta.test@cpaxtra.co.th'), payload: { acting_name: 'Test TA', department: dept, recruiter: 'X' } })).statusCode, 403);
      assert.equal((await app.inject({ method: 'PUT', url: '/api/admin/owners', headers: as(ADMIN_E), payload: { department: dept, recruiter: 'X' } })).statusCode, 422, 'no acting_name needed; X is not an active recruiter');
      await ensureRecruiter('Owner Test');
      const res = await setOwner('Owner Test');
      assert.equal(res.statusCode, 200, res.body); assert.ok(res.json().filled >= 1);
      const left = (await pool.request().input('d', dept).query(`SELECT COUNT(*) n FROM vm.vacancy WHERE department = @d AND is_open = 1 AND (recruiter IS NULL OR recruiter = N'')`)).recordset[0].n;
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
  it('note without acting_name is validated on the note only (too short -> 422, valid -> 201)', async () => {
    const r = ((await app.inject({ url: '/api/vacancies', headers: as('ta.test@cpaxtra.co.th') })).json().rows as any[])[0];
    assert.equal((await app.inject({ method: 'POST', url: `/api/vacancies/${r.vacancy_id}/comments`, headers: as('ta.test@cpaxtra.co.th'), payload: { body: 'x' } })).statusCode, 422);
    assert.equal((await app.inject({ method: 'POST', url: `/api/vacancies/${r.vacancy_id}/comments`, headers: as('ta.test@cpaxtra.co.th'), payload: { body: 'รอผลสัมภาษณ์ 1 คน' } })).statusCode, 201);
  });
  it('note validation -> 422 with Thai message; acting_name no longer validated', async () => {
    const r = ((await app.inject({ url: '/api/vacancies', headers: as(hrEmail) })).json().rows as any[])[0];
    const ta = 'ta.test@cpaxtra.co.th';
    for (const bad of ['', 'ก', 'sdasd', 'หกกหก', 'aaaa']) {
      const res = await app.inject({ method: 'POST', url: `/api/vacancies/${r.vacancy_id}/comments`, headers: as(ta), payload: { body: bad } });
      assert.equal(res.statusCode, 422, `note ${JSON.stringify(bad)}: ${res.body}`);
      assert.match(res.json().message, /[ก-๙]/);
    }
    const oldClient = await app.inject({ method: 'POST', url: `/api/vacancies/${r.vacancy_id}/comments`, headers: as(ta), payload: { acting_name: 'sdasd', body: 'รอผลสัมภาษณ์' } });
    assert.equal(oldClient.statusCode, 201, oldClient.body);
    const good = await app.inject({ method: 'POST', url: `/api/vacancies/${r.vacancy_id}/comments`, headers: as(ta), payload: { body: 'รอผลสัมภาษณ์ 2 คน' } });
    assert.equal(good.statusCode, 201, good.body);
  });
  it('store confirmation: HR own store ok + last date shown; validation, role and store scope enforced', async () => {
    const url = `/api/stores/${hrStore}/confirm`;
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
    const res = await app.inject({ method: 'POST', url: '/api/vacancies', headers: as('admin.test@cpaxtra.co.th'), payload: { acting_name: 'Test HR', store_code: hrStore, department: 'Test Dept Cycle ' + uniq(), level: 'Section Manager', position_title: 'Cycle Test ' + Date.now(), add_to_budget: true, budget_hc: 1, ...INFO } });
    assert.equal(res.statusCode, 201, res.body); return res.json().vacancy_id as number;
  };
  const getRow = async (id: number) => (await app.inject({ url: `/api/vacancies/${id}`, headers: as(ADMIN) })).json();
  const patchAs = async (who: string, id: number, changes: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
    app.inject({ method: 'PATCH', url: `/api/vacancies/${id}`, headers: as(who), payload: { acting_name: 'Test User', row_version: (await getRow(id)).row_version, changes, ...extra } });
  const cyclesOf = async (id: number) => (await app.inject({ url: `/api/vacancies/${id}/cycles`, headers: as(ADMIN) })).json().rows as any[];

  it('status must match plan -> 422 (Hold has no editable status; Promote Done only for Promote, Transfer Done only for Transfer; plan + status together is refused)', async () => {
    const id = await newVacancy();
    const bad: [string, string][] = [['Hold', 'Recruiting'], ['Internal Promote', 'Transfer Done'], ['Internal Transfer', 'Promote Done'], ['External Recruit', 'In Progress']];
    for (const [plan, status] of bad) {
      const res = await patchAs(ADMIN, id, { fulfillment_plan: plan, recruitment_status: status }, { note: 'ทดสอบ ระบบ', effective_date: '2099-01-01' });
      assert.equal(res.statusCode, 422, `${plan} + ${status}: ${res.body}`);
    }
    assert.equal((await getRow(id)).fulfillment_plan, null, 'nothing was saved');
    assert.equal((await patchAs(ADMIN, id, { recruitment_status: 'Recruiting' })).statusCode, 422, 'blank plan has no status');
  });

  it('status permissions: External -> TA/ADMIN (HR read-only), Internal -> HR/ADMIN, Hold -> nobody', async () => {
    const id = await newVacancy();
    assert.equal((await patchAs(ADMIN, id, { fulfillment_plan: 'External Recruit' })).statusCode, 200);
    assert.equal((await patchAs(hrEmail, id, { recruitment_status: 'Recruiting' })).statusCode, 403, 'HR cannot edit external status');
    assert.equal((await patchAs(EXEC, id, { recruitment_status: 'Recruiting' })).statusCode, 403);
    const ta = await patchAs(TA, id, { recruitment_status: 'Recruiting' }); assert.equal(ta.statusCode, 200, ta.body);
    assert.equal(ta.json().recruitment_status, 'Recruiting');
    assert.equal((await patchAs(ADMIN, id, { fulfillment_plan: 'Internal Promote' })).statusCode, 200);
    assert.equal((await getRow(id)).recruitment_status, 'In Progress', 'cross-group plan change set the default status');
    assert.equal((await patchAs(TA, id, { recruitment_status: 'Promote Done' }, { note: 'ทดสอบ ระบบ', effective_date: '2099-01-01' })).statusCode, 403, 'TA cannot edit internal status');
    assert.equal((await patchAs(hrEmail, id, { recruitment_status: 'Transfer Done' }, { note: 'ทดสอบ ระบบ', effective_date: '2099-01-01' })).statusCode, 422, 'Transfer Done does not fit Promote');
    assert.equal((await patchAs(hrEmail, id, { recruitment_status: null })).statusCode, 422, 'Internal always has a status');
    assert.equal((await patchAs(ADMIN, id, { fulfillment_plan: 'Hold' }, { note: 'รอพิจารณางบประมาณ' })).statusCode, 200);
    for (const who of [ADMIN, TA, hrEmail]) assert.equal((await patchAs(who, id, { recruitment_status: 'Recruiting' })).statusCode, 422, `${who}: nobody edits a Hold status`);
  });

  it('plan change sets the default status in the same transaction and audits it', async () => {
    const id = await newVacancy();
    await patchAs(ADMIN, id, { fulfillment_plan: 'External Recruit' });
    assert.equal((await getRow(id)).recruitment_status, 'Recruiting', 'External defaults to Recruiting');
    assert.equal((await patchAs(TA, id, { recruitment_status: 'Interview' })).statusCode, 200);
    const toInt = await patchAs(hrEmail, id, { fulfillment_plan: 'Internal Transfer' });
    assert.equal(toInt.statusCode, 200, toInt.body); assert.equal(toInt.json().recruitment_status, 'In Progress');
    const audit = (await app.inject({ url: `/api/vacancies/${id}/audit`, headers: as(hrEmail) })).json().rows as any[];
    const row = audit.find(a => a.field === 'recruitment_status' && a.old_value === 'Interview' && a.new_value === 'In Progress');
    assert.ok(row, 'audit row'); assert.match(row.note, /ตั้งสถานะเริ่มต้นตามแผนการเติมอัตรา/);
    assert.ok((await cyclesOf(id))[0].recruiting_started_at, 'In Progress starts the cycle');
    const toPromote = await patchAs(hrEmail, id, { fulfillment_plan: 'Internal Promote' }); assert.equal(toPromote.json().recruitment_status, 'In Progress');
    const toExt = await patchAs(hrEmail, id, { fulfillment_plan: 'External Recruit' }); assert.equal(toExt.statusCode, 200); assert.equal(toExt.json().recruitment_status, 'Recruiting', 'back to External: default Recruiting');
    const toHold = await patchAs(hrEmail, id, { fulfillment_plan: 'Hold' }, { note: 'รอพิจารณางบประมาณ' }); assert.equal(toHold.statusCode, 200, toHold.body); assert.equal(toHold.json().recruitment_status, 'Hold');
    const cleared = await patchAs(hrEmail, id, { fulfillment_plan: null }); assert.equal(cleared.statusCode, 200); assert.equal(cleared.json().recruitment_status, null);
  });

  it('cycle: started on first Recruiting, closed on Closed; reopen creates cycle 2 (HR/ADMIN only, reason required, only when closed)', async () => {
    const id = await newVacancy();
    assert.equal((await cyclesOf(id)).length, 1);
    assert.equal((await cyclesOf(id))[0].recruiting_started_at, null);
    await patchAs(ADMIN, id, { fulfillment_plan: 'External Recruit' });
    await ensureRecruiter('Recruiter Test');
    await patchAs(TA, id, { recruiter: 'Recruiter Test' });
    const reopen = (who: string, payload: Record<string, unknown>) => app.inject({ method: 'POST', url: `/api/vacancies/${id}/reopen`, headers: as(who), payload: { acting_name: 'Test User', ...INFO, ...payload } });
    assert.equal((await reopen(hrEmail, {})).statusCode, 409, 'cycle still open (checked before the Budget cap)');
    assert.equal((await patchAs(TA, id, { recruitment_status: 'Recruiting' })).statusCode, 200);
    assert.ok((await cyclesOf(id))[0].recruiting_started_at, 'recruiting_started_at set');
    assert.equal((await cyclesOf(id))[0].closed_at, null);
    assert.equal((await patchAs(TA, id, { recruitment_status: 'Closed' })).statusCode, 200);
    const c1 = (await cyclesOf(id))[0]; assert.ok(c1.closed_at); assert.ok(c1.days >= 0);

    assert.equal((await reopen(TA, {})).statusCode, 403);
    assert.equal((await reopen(EXEC, {})).statusCode, 403);
    assert.equal((await app.inject({ method: 'POST', url: `/api/vacancies/${id}/reopen`, headers: as(hrEmail), payload: { acting_name: 'Test User' } })).statusCode, 422, 'empty body: reason + dates required');
    assert.equal((await reopen(hrEmail, { vacancy_reason: '' })).statusCode, 422, 'reason required');
    assert.equal((await reopen(hrEmail, { vacancy_reason: 'Nope' })).statusCode, 422, 'reason must be in the lookup');
    assert.equal((await reopen(hrEmail, { vacancy_reason: 'Other' })).statusCode, 422, 'other needs text');
    assert.equal((await reopen(hrEmail, { vacancy_reason: 'Other', vacancy_reason_note: 'sdasd' })).statusCode, 422, 'keyboard mash rejected');
    assert.equal((await reopen(hrEmail, { incumbent_effective_date: undefined })).statusCode, 422, 'employee effective date required');
    assert.equal((await reopen(hrEmail, { requested_start_date: '31/12/2026' })).statusCode, 422, 'start date format');
    assert.equal((await app.inject({ method: 'POST', url: `/api/vacancies/${id}/reopen`, headers: as(hrEmail), payload: { vacancy_reason: '' } })).statusCode, 422, 'acting_name no longer needed; the facts still are');

    // expected recruiter after reopen = the department's Default Owner (null when none); restore the owner afterwards
    const dept = (await app.inject({ url: `/api/vacancies/${id}`, headers: as(ADMIN) })).json().department as string;
    const ownerOf = async () => ((await app.inject({ url: '/api/admin/owners', headers: as(ADMIN) })).json().rows as any[]).find(o => o.department === dept)?.recruiter ?? null;
    const originalOwner = await ownerOf();
    try {
    const activeNames: string[] = (await app.inject({ url: '/api/lookups', headers: as(ADMIN) })).json().recruiters;
    const owner = await ownerOf();
    const expectedRecruiter = owner && activeNames.some(n => n.toLowerCase() === String(owner).toLowerCase()) ? activeNames.find(n => n.toLowerCase() === String(owner).toLowerCase()) : null; // only an active master name is applied
    const ok = await reopen(hrEmail, { vacancy_reason: 'Other', vacancy_reason_note: 'ขยายทีมเพิ่มอัตรา', incumbent_effective_date: '2026-12-05', requested_start_date: '2026-12-20' });
    assert.equal(ok.statusCode, 201, ok.body);
    const r = ok.json();
    assert.equal(r.fulfillment_plan, null); assert.equal(r.recruitment_status, null); assert.equal(r.recruiter, expectedRecruiter, 'recruiter = department Default Owner (or null)');
    assert.equal(r.cycle_no, 2); assert.equal(r.cycle_closed_at, null);
    const cycles = await cyclesOf(id);
    assert.deepEqual(cycles.map(c => c.cycle_no), [2, 1]);
    assert.equal(cycles[0].reopen_reason, 'อื่นๆ: ขยายทีมเพิ่มอัตรา'); assert.equal(cycles[0].reopened_by, (await app.inject({ url: '/api/me', headers: as(hrEmail) })).json().name, 'reopened_by = logged-in display name');
    assert.deepEqual([cycles[0].vacancy_reason, cycles[0].vacancy_reason_note, cycles[0].incumbent_effective_date, cycles[0].requested_start_date], ['Other', 'ขยายทีมเพิ่มอัตรา', '2026-12-05', '2026-12-20'], 'reason + dates stored on the new cycle');
    assert.equal(cycles[1].vacancy_reason, 'Resignation', 'cycle 1 keeps its own reason');
    assert.equal(r.vacancy_reason, 'Other'); assert.equal(r.requested_start_date, '2026-12-20');
    assert.ok(cycles[1].closed_at, 'cycle 1 history kept');
    const exCycle = (await app.inject({ url: `/api/vacancies/${id}/cycles`, headers: as(EXEC) })).json().rows[0];
    assert.equal(exCycle.reopen_reason, 'เปิดหาทดแทน', 'free text hidden from EXEC'); assert.equal(exCycle.vacancy_reason_note, null, 'reason note hidden from EXEC');
    assert.equal((await app.inject({ url: `/api/vacancies/${id}`, headers: as(EXEC) })).json().vacancy_reason_note, null);
    assert.ok(audit0Has(audit0(await app.inject({ url: `/api/vacancies/${id}/audit`, headers: as(hrEmail) })), 'vacancy_info'), 'reason + dates are audited');
    const audit = (await app.inject({ url: `/api/vacancies/${id}/audit`, headers: as(hrEmail) })).json().rows as any[];
    assert.ok(audit.some(a => a.action === 'REOPEN'));
    assert.equal((await reopen(hrEmail, {})).statusCode, 409, 'new cycle is open again');
    } finally {
      if ((await ownerOf()) !== originalOwner) await app.inject({ method: 'PUT', url: '/api/admin/owners', headers: as(ADMIN), payload: { department: dept, recruiter: originalOwner ?? '', acting_name: 'Test User' } });
    }
  });

  it('dashboard KPI shape (no queue; Internal = In Progress / Done pending / Done; plans + closed add up)', async () => {
    const id = await newVacancy();
    await patchAs(hrEmail, id, { fulfillment_plan: 'Internal Promote' });
    assert.equal((await getRow(id)).recruitment_status, 'In Progress');
    assert.equal((await patchAs(hrEmail, id, { recruitment_status: 'Promote Done' }, { note: 'อนุมัติแล้ว ทดสอบ', effective_date: '2000-01-01' })).statusCode, 200);
    assert.ok((await cyclesOf(id))[0].closed_at, 'a past effective date closes at once');
    const k = (await app.inject({ url: '/api/kpi', headers: as(ADMIN) })).json();
    assert.ok(!('by_queue' in k)); assert.ok(!JSON.stringify(k).includes('queue'));
    assert.deepEqual(Object.keys(k.aging), ['0-30', '31-60', '61-90', '>90', 'ยังไม่เริ่มสรรหา']);
    assert.deepEqual(Object.keys(k.pipeline), ['ยังไม่ระบุสถานะ', 'Recruiting', 'Review CV', 'Interview', 'Hiring', 'Onboarding']);
    assert.deepEqual(Object.keys(k.pipeline_internal), ['In Progress', 'Done (รอมีผล)', 'Done']);
    assert.ok(k.pipeline_internal.Done >= 1);
    assert.deepEqual(Object.keys(k.by_plan), ['External Recruit', 'Internal Promote', 'Internal Transfer', 'Hold', '__none__', '__closed__']);
    assert.equal(Object.values(k.by_plan).reduce((a: number, b: any) => a + b, 0), k.total);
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
    for (const v of nasty) for (const k of ['q', 'plan', 'status', 'recruiter', 'level', 'region', 'store']) {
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
    assert.match(String(res.headers['content-disposition']), /filename="TA-Connect_Vacancy_\d{8}\.xlsx"/);
    const head = (ws.getRow(1).values as any[]).slice(1);
    assert.deepEqual(head, ['Vacancy No', 'Store Code', 'Store Name', 'Region', 'Department', 'Position', 'Position Level', 'แผนการเติมอัตรา (Fulfillment Plan)', 'สถานะความคืบหน้า (Progress Status)', 'Recruiter', 'เปิดรอบ', 'เริ่มสรรหา', 'Aging (วัน)', 'Last Update', 'Updated By', 'สาเหตุที่ว่าง', 'วันที่มีผลของพนักงาน', 'วันที่ต้องการเริ่มสรรหา']);
    assert.equal((ws.getRow(1).getCell(1).fill as any).fgColor.argb, 'FF306FC7');
    assert.equal(ws.views[0].state, 'frozen'); assert.equal((ws.views[0] as any).ySplit, 1);
    const rows: any[][] = []; ws.eachRow((r, n) => { if (n > 1) rows.push((r.values as any[]).slice(1)); });
    const mine = await list(hrEmail);
    assert.equal(rows.length, mine.length);
    assert.ok(rows.every(r => String(r[1]).trim() === hrStore), 'only own store');
    assert.ok(rows.filter(r => r[7]).every(r => / · /.test(String(r[7]))), 'plan exported as "EN · ไทย"');
    assert.ok(rows.filter(r => r[8]).every(r => / · /.test(String(r[8]))), 'status exported as "EN · ไทย"');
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
  const newVac = async (dept = 'Test Dept Recruiter ' + uniq()) => {
    const res = await app.inject({ method: 'POST', url: '/api/vacancies', headers: as('admin.test@cpaxtra.co.th'), payload: { acting_name: 'Test HR', store_code: hrStore, department: dept, level: 'Test Level', position_title: 'Recruiter Test Position', ...INFO } });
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
      assert.ok(audit.some(a => a.field === 'recruiter' && a.old_value === oldName && a.new_value === newName && !!a.user_email && !!a.acting_name), 'rename audited');
    }
    assert.equal(((await app.inject({ url: '/api/admin/owners', headers: A })).json().rows as any[]).find(o => o.department === 'Test Dept Recruiter').recruiter, newName);
    assert.equal((await list(TA, `recruiter=${enc(oldName)}`)).length, 0); assert.equal((await list(TA, `recruiter=${enc(newName)}`)).length, (await master()).find(m => m.recruiter_id === id).vacancies);
    assert.equal((await app.inject({ method: 'PATCH', url: `/api/admin/recruiters/${id}`, headers: A, payload: { acting_name: 'Test Admin', display_name: (await master()).find(m => m.is_active && m.recruiter_id !== id).display_name.toUpperCase() } })).statusCode, 422, 'rename onto an existing name');
    await app.inject({ method: 'PUT', url: '/api/admin/owners', headers: A, payload: { acting_name: 'Test Admin', department: 'Test Dept Recruiter', recruiter: '' } }); // leave no owner behind
  });

  it('list cap: past LIST_CAP the answer says truncated + the real total (never a silent cut); under it truncated=false', async () => {
    const full = (await app.inject({ url: '/api/vacancies', headers: as(TA) })).json();
    assert.equal(full.truncated, false); assert.equal(full.total, full.rows.length);
    const prev = process.env.LIST_CAP; process.env.LIST_CAP = '5';
    try {
      const cut = (await app.inject({ url: '/api/vacancies', headers: as(TA) })).json();
      assert.equal(cut.truncated, true); assert.equal(cut.rows.length, 5); assert.equal(cut.total, full.total, 'total is the true size, not the cut');
      const cutF = (await app.inject({ url: '/api/vacancies?include_filled=1', headers: as(TA) })).json();
      assert.equal(cutF.truncated, true); assert.ok(cutF.total > cutF.rows.filter((r: any) => r.row_type !== 'filled').length);
    } finally { if (prev === undefined) delete process.env.LIST_CAP; else process.env.LIST_CAP = prev; }
  });
  it('Dashboard numbers == rows in the drill-down list (same filter as the web link)', async () => {
    const name = nm('Load'); await ensureRecruiter(name);
    // make sure the interesting buckets exist: an External vacancy being recruited, an Internal one, a recruiter workload
    const e = await newVac(); await patch(ADMIN, e, { fulfillment_plan: 'External Recruit' }); await patch(TA, (await app.inject({ url: `/api/vacancies/${e.vacancy_id}`, headers: A })).json(), { recruitment_status: 'Recruiting', recruiter: name });
    const i = await newVac(); await patch(hrEmail, i, { fulfillment_plan: 'Internal Promote' });
    const k = (await app.inject({ url: '/api/kpi', headers: as(TA) })).json();
    const count = async (qs: string) => (await list(TA, qs)).length;
    assert.equal(await count(''), k.total); assert.equal(await count('open=1'), k.open);
    for (const [key, n] of Object.entries(k.aging)) assert.equal(await count(`aging=${key === 'ยังไม่เริ่มสรรหา' ? 'not_started' : enc(key)}`), n, `aging ${key}`);
    for (const [key, n] of Object.entries(k.pipeline)) assert.equal(await count(`group=external&cycle=open&status=${key === 'ยังไม่ระบุสถานะ' ? '__none__' : enc(key)}`), n, `pipeline ${key}`);
    const internalQs: Record<string, string> = { 'In Progress': 'group=internal&status=In%20Progress', 'Done (รอมีผล)': 'group=internal&status=__done__&cycle=open', Done: 'group=internal&status=__done__&open=0' };
    for (const [key, n] of Object.entries(k.pipeline_internal)) assert.equal(await count(internalQs[key]), n, `internal ${key}`);
    for (const [key, n] of Object.entries(k.by_region)) assert.equal(await count(`region=${key === '-' ? '__none__' : enc(key)}`), n, `region ${key}`);
    for (const [key, n] of Object.entries(k.by_plan)) assert.equal(await count(key === '__closed__' ? 'open=0' : `plan=${enc(key)}&open=1`), n, `plan ${key}`);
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
    for (const q of ['aging=zzz', 'group=zzz', 'cycle=zzz', 'open=zzz']) assert.equal(await count(q), 0, q);
  });
});

describe('manpower budget', () => {
  const ADMIN = 'admin.test@cpaxtra.co.th', TA = 'ta.test@cpaxtra.co.th', EXEC = 'exec.test@cpaxtra.co.th';
  const enc = encodeURIComponent;
  const csv = readFileSync(fileURLToPath(new URL('../../../db/seed/manpower_budget.csv', import.meta.url)), 'utf8').trim().split(/\r?\n/).slice(1).map(l => l.split(','));
  const summary = async (who: string, qs = '') => { const r = await app.inject({ url: `/api/budget/summary${qs ? `?${qs}` : ''}`, headers: as(who) }); assert.equal(r.statusCode, 200, r.body); return r.json(); };
  const list = async (who: string, qs: string) => (await app.inject({ url: `/api/vacancies?${qs}`, headers: as(who) })).json().rows as any[];
  const sum = (rows: any[], f: (r: any) => number) => rows.reduce((a, r) => a + f(r), 0);
  const q = async (text: string, inputs: Record<string, unknown> = {}) => { const r = (await getPool()).request(); for (const [k, v] of Object.entries(inputs)) r.input(k, v as any); return (await r.query(text)).recordset; };

  it('seed: budget table matches the CSV, re-running the seed changes nothing, same-phase leftovers are removed, other phases are kept', async () => {
    const dbRows = await q(`SELECT COUNT(*) n, SUM(budget_hc) hc, COUNT(DISTINCT store_code) stores FROM core.manpower_budget WHERE budget_phase = 'Phase 38'`);
    assert.equal(dbRows[0].n, csv.length); assert.equal(dbRows[0].hc, csv.reduce((a, c) => a + Number(c[3]), 0)); assert.equal(dbRows[0].stores, new Set(csv.map(c => c[0])).size);
    // a duplicate key is rejected; negative HC is rejected
    await assert.rejects(q(`INSERT INTO core.manpower_budget (store_code, department, level, budget_hc, budget_phase) SELECT TOP 1 store_code, department, level, 1, 'Phase 38' FROM core.manpower_budget`));
    await assert.rejects(q(`INSERT INTO core.manpower_budget (store_code, department, level, budget_hc, budget_phase) VALUES ('001', N'Zz Neg', N'Section Manager', -1, 'Phase 38')`));
    const vacBefore = (await q(`SELECT COUNT(*) n, SUM(CAST(row_version AS bigint)) rv FROM vm.vacancy`))[0];
    await q(`INSERT INTO core.manpower_budget (store_code, department, level, budget_hc, budget_phase) VALUES ('001', N'Zz Gone', N'Section Manager', 1, 'Phase 38'), ('001', N'Zz Other Phase', N'Section Manager', 1, 'Phase 99')`);
    const cwd = fileURLToPath(new URL('../', import.meta.url));
    try {
      const out1 = execFileSync('npx', ['tsx', 'scripts/seed.ts'], { cwd, env: process.env, encoding: 'utf8' });
      assert.match(out1, new RegExp(`budget: ${csv.length} rows in file; inserted 0, updated 0, deleted 1`), out1);
      const out2 = execFileSync('npx', ['tsx', 'scripts/seed.ts'], { cwd, env: process.env, encoding: 'utf8' });
      assert.match(out2, new RegExp(`budget: ${csv.length} rows in file; inserted 0, updated 0, deleted 0`), out2);
      assert.equal((await q(`SELECT COUNT(*) n FROM core.manpower_budget WHERE department = N'Zz Gone'`))[0].n, 0, 'same phase, not in file -> deleted');
      assert.equal((await q(`SELECT COUNT(*) n FROM core.manpower_budget WHERE department = N'Zz Other Phase'`))[0].n, 1, 'other phase is left alone');
      const vacAfter = (await q(`SELECT COUNT(*) n, SUM(CAST(row_version AS bigint)) rv FROM vm.vacancy`))[0];
      assert.deepEqual(vacAfter, vacBefore, 'vacancies untouched by the budget seed');
    } finally { await q(`DELETE FROM core.manpower_budget WHERE department IN (N'Zz Gone', N'Zz Other Phase')`); }
  });

  it('summary: totals, by level / region / subregion add up and equal the drill-down lists', async () => {
    const s = await summary(ADMIN);
    assert.equal(s.budget_hc, (await q(`SELECT SUM(budget_hc) hc FROM core.manpower_budget`))[0].hc);
    for (const key of ['by_level', 'by_region', 'by_subregion']) {
      assert.equal(sum(s[key], r => r.budget_hc), s.budget_hc, `${key} budget adds up`); assert.equal(sum(s[key], r => r.vacancy_hc), s.open_vacancy_hc, `${key} open HC adds up`);
    }
    const open = await list(TA, 'open=1');
    assert.equal(s.open_vacancy_hc, sum(open, r => r.headcount), 'Open Vacancy HC = sum of headcount of open vacancies (Dashboard "open")');
    assert.equal(s.vacancy_hc_budgeted + s.no_budget_hc, s.open_vacancy_hc);
    assert.ok(Math.abs(s.vacancy_rate - s.vacancy_hc_budgeted / s.budget_hc) < 1e-9);
    for (const l of s.by_level) assert.equal(l.vacancy_hc, sum(await list(TA, `level=${enc(l.key)}&open=1`), r => r.headcount), `level ${l.key} == list`);
    // filters narrow the numbers consistently
    const lvl = s.by_level[0]; const f = await summary(ADMIN, `level=${enc(lvl.key)}`);
    assert.equal(f.budget_hc, lvl.budget_hc); assert.equal(f.open_vacancy_hc, lvl.vacancy_hc); assert.equal(f.by_level.length, 1);
    const reg = s.by_region.find((r: any) => r.key !== '-'); const fr = await summary(ADMIN, `region=${enc(reg.key)}`);
    assert.equal(fr.budget_hc, reg.budget_hc); assert.equal(fr.open_vacancy_hc, reg.vacancy_hc);
    const sub = s.by_subregion.find((r: any) => r.key !== '-'); assert.equal((await summary(ADMIN, `subregion=${enc(sub.key)}`)).budget_hc, sub.budget_hc);
    // special characters never break it
    for (const v of ["'", "' OR 1=1 --", '%', '[']) for (const k of ['store', 'region', 'subregion', 'level', 'department']) assert.equal((await summary(ADMIN, `${k}=${enc(v)}`)).budget_hc, 0);
  });

  it('no_budget groups = vacancy seed groups that have no budget row (derived from the two CSV files); none over budget', async () => {
    const s = await summary(ADMIN); assert.equal(s.over_budget_groups, 0, 'no vacancy group exceeds its Budget HC');
    const budgetKeys = new Set(csv.map(c => `${c[0]}|${c[1]}|${c[2]}`));
    const vacCsv = readFileSync(fileURLToPath(new URL('../../../db/seed/vacancy.csv', import.meta.url)), 'utf8').trim().split(/\r?\n/);
    const head = vacCsv[0].split(','); const ix = (n: string) => head.indexOf(n);
    const expected = new Set(vacCsv.slice(1).map(l => l.split(',')).map(c => `${c[ix('store_code')]}|${c[ix('department')]}|${c[ix('level')]}`).filter(k => !budgetKeys.has(k)));
    const r = await app.inject({ url: '/api/budget/no-budget', headers: as(ADMIN) }); assert.equal(r.statusCode, 200);
    const rows = (r.json().rows as any[]).filter(x => !x.department.startsWith('Test Dept')); // other tests create vacancies in "Test Dept ..."
    assert.deepEqual(new Set(rows.map(x => `${x.store_code}|${x.department}|${x.level}`)), expected, 'exactly the seed groups without a budget row');
    assert.ok(rows.every(x => x.no_budget === true && x.budget_hc === 0));
    assert.equal((await app.inject({ url: '/api/budget/no-budget', headers: as(TA) })).statusCode, 200);
  });

  it('RBAC: HR sees only own store; no-budget list is ADMIN/TA only; EXEC can read the summary', async () => {
    const hr = await summary(hrEmail);
    assert.equal(hr.budget_hc, (await q(`SELECT COALESCE(SUM(budget_hc), 0) hc FROM core.manpower_budget WHERE store_code = @s`, { s: hrStore }))[0].hc);
    assert.equal(hr.open_vacancy_hc, sum(await list(hrEmail, 'open=1'), r => r.headcount));
    const all = await summary(ADMIN); assert.ok(hr.budget_hc < all.budget_hc, 'narrower than the company total');
    assert.equal((await summary(hrEmail, `store=${otherStore}`)).budget_hc, 0, 'cannot widen scope with the store filter');
    const own = await app.inject({ url: `/api/budget/store/${hrStore}`, headers: as(hrEmail) }); assert.equal(own.statusCode, 200);
    assert.ok(own.json().rows.length > 0 && own.json().rows.every((r: any) => r.store_code === hrStore));
    assert.equal((await app.inject({ url: `/api/budget/store/${otherStore}`, headers: as(hrEmail) })).statusCode, 404);
    assert.equal((await app.inject({ url: `/api/budget/store/${otherStore}`, headers: as(TA) })).statusCode, 200);
    assert.equal((await app.inject({ url: '/api/budget/no-budget', headers: as(hrEmail) })).statusCode, 403);
    assert.equal((await app.inject({ url: '/api/budget/no-budget', headers: as(EXEC) })).statusCode, 403);
    const ex = await app.inject({ url: '/api/budget/summary', headers: as(EXEC) }); assert.equal(ex.statusCode, 200);
    assert.ok(!/remark|comment|note/i.test(ex.body), 'no notes / hr_remark in budget responses');
    assert.equal((await app.inject({ url: '/api/budget/summary' })).statusCode, 401);
  });
});

describe('list include_filled (Manpower Budget positions that are not vacant)', () => {
  const ADMIN = 'admin.test@cpaxtra.co.th', TA = 'ta.test@cpaxtra.co.th', EXEC = 'exec.test@cpaxtra.co.th';
  const enc = encodeURIComponent;
  const get = async (who: string, qs = '') => { const r = await app.inject({ url: `/api/vacancies${qs ? `?${qs}` : ''}`, headers: as(who) }); assert.equal(r.statusCode, 200, r.body); return r.json().rows as any[]; };
  const q = async (text: string, inputs: Record<string, unknown> = {}) => { const r = (await getPool()).request(); for (const [k, v] of Object.entries(inputs)) r.input(k, v as any); return (await r.query(text)).recordset; };
  const rank = (r: any) => (r.row_type === 'open' ? 0 : r.row_type === 'closed' ? 1 : 2);
  /** store with a budget and the user that belongs to it (hrm01 = store 001 when it has a budget) */
  const budgetStore = async () => {
    const r = await q(`SELECT TOP 1 s.store_code, s.hrm_email FROM core.store s WHERE s.hrm_email IS NOT NULL AND EXISTS (SELECT 1 FROM core.manpower_budget b WHERE b.store_code = s.store_code) ORDER BY CASE WHEN s.store_code = '001' THEN 0 ELSE 1 END, s.store_code`);
    return { store: String(r[0].store_code).trim(), email: r[0].hrm_email as string };
  };

  it('HR + include_filled=1: one "ไม่ว่าง" row per budget group (closed vacancies merged), filled_hc = budget - OPEN vacancies, open first', async () => {
    const { store, email } = await budgetStore();
    const rows = await get(email, 'include_filled=1');
    assert.ok(rows.length > 0 && rows.every(r => r.store_code === store), 'only the HR\'s own store');
    for (let i = 1; i < rows.length; i++) assert.ok(rank(rows[i - 1]) <= rank(rows[i]), 'open, then closed, then filled');
    const groups = await q(`SELECT b.department, b.level, b.budget_hc,
        COALESCE((SELECT SUM(v.headcount) FROM vm.vacancy v WHERE v.store_code = b.store_code AND v.department = b.department AND v.level = b.level AND v.is_open = 1), 0) AS open_hc,
        (SELECT MAX(v.vacancy_id) FROM vm.vacancy v WHERE v.store_code = b.store_code AND v.department = b.department AND v.level = b.level AND v.is_open = 0) AS closed_id
      FROM core.manpower_budget b WHERE b.store_code = @s`, { s: store });
    assert.ok(groups.length > 0);
    const filled = rows.filter(r => r.row_type === 'filled');
    for (const g of groups) {
      const f = filled.filter(r => r.department === g.department && r.level === g.level);
      const closedRows = rows.filter(r => r.row_type === 'closed' && r.department === g.department && r.level === g.level);
      if (g.budget_hc - g.open_hc > 0) {
        assert.equal(f.length, 1, `exactly one not-vacant row for ${g.department}/${g.level}`);
        assert.equal(f[0].filled_hc, g.budget_hc - g.open_hc, 'X = budget_hc - open vacancy HC'); assert.equal(f[0].budget_hc, g.budget_hc);
        assert.equal(f[0].vacancy_id, null); assert.equal(f[0].recruitment_status, null);
        assert.equal(f[0].closed_vacancy_id ?? null, g.closed_id ?? null, 'points at the latest closed vacancy of the group');
        assert.equal(closedRows.length, 0, 'closed vacancies of the group are merged into the not-vacant row');
      } else {
        assert.equal(f.length, 0, `no not-vacant row when the group is fully open: ${g.department}/${g.level}`);
        assert.equal(closedRows.length, await q(`SELECT 1 x FROM vm.vacancy WHERE store_code = @s AND department = @d AND level = @l AND is_open = 0`, { s: store, d: g.department, l: g.level }).then(r => r.length), 'nothing is hidden when no not-vacant row is shown');
      }
      assert.ok(f.length + rows.filter(r => r.row_type !== 'filled' && r.department === g.department && r.level === g.level).length > 0 || g.budget_hc - g.open_hc <= 0, `group ${g.department}/${g.level} is shown`);
    }
    assert.equal(filled.reduce((a, r) => a + r.filled_hc, 0), groups.reduce((a, g) => a + Math.max(0, g.budget_hc - g.open_hc), 0));
    // every open vacancy is still listed; vacancy rows carry their type
    const plain = await get(email);
    const openIds = (xs: any[]) => xs.filter(r => r.is_open).map(r => r.vacancy_id).sort((a, b) => a - b);
    assert.deepEqual(openIds(rows.filter(r => r.row_type !== 'filled')), openIds(plain));
    for (const r of rows.filter(x => x.row_type !== 'filled')) assert.equal(r.row_type, r.is_open ? 'open' : 'closed');
  });

  it('scope: HR cannot widen to another store; TA sees the same rows for that store', async () => {
    const { store, email } = await budgetStore();
    const other = String((await q(`SELECT TOP 1 store_code FROM core.manpower_budget WHERE store_code <> @s`, { s: store }))[0].store_code).trim();
    assert.ok((await get(email, `include_filled=1&store=${other}`)).length === 0, 'store filter cannot reach another store');
    assert.ok((await get(email, 'include_filled=1')).every(r => r.store_code === store));
    const ta = await get(TA, `include_filled=1&store=${store}`); const hr = await get(email, 'include_filled=1');
    assert.deepEqual(ta.map(r => r.row_key), hr.map(r => r.row_key), 'same rows, same order');
    assert.ok((await get(TA, 'include_filled=1')).some(r => r.store_code !== store), 'TA sees more than one store');
    assert.equal((await app.inject({ url: '/api/vacancies?include_filled=1', headers: as(EXEC) })).statusCode, 200);
    assert.ok(!/remark|comment/i.test((await app.inject({ url: '/api/vacancies?include_filled=1', headers: as(EXEC) })).body.replace(/"comments?_[a-z_]+"/g, '')), 'no notes / remarks for EXEC');
  });

  it('vacancy-only filters hide filled rows; dimension filters and search apply to every row', async () => {
    const { store, email } = await budgetStore();
    const all = await get(email, 'include_filled=1'); assert.ok(all.some(r => r.row_type === 'filled'));
    for (const f of ['plan=External%20Recruit', 'status=Recruiting', 'status=__none__', 'recruiter=__none__', 'open=0', 'open=1', 'aging=0-30', 'group=external', 'cycle=open'])
      assert.ok((await get(email, `include_filled=1&${f}`)).every(r => r.row_type !== 'filled'), `${f} hides filled rows`);
    const f1 = all.find(r => r.row_type === 'filled')!;
    for (const [k, v] of [['department', f1.department], ['level', f1.level]] as const) {
      const rows = await get(email, `include_filled=1&${k}=${enc(v)}`); assert.ok(rows.length > 0 && rows.every(r => r[k] === v), `${k} filter applies to every row`);
      assert.ok(rows.some(r => r.row_type === 'filled'));
    }
    const sub = String((await q(`SELECT subregion FROM core.store WHERE store_code = @s`, { s: store }))[0].subregion);
    assert.ok((await get(email, `include_filled=1&subregion=${enc(sub)}`)).length === all.length); assert.equal((await get(email, `include_filled=1&subregion=${enc(sub + 'x')}`)).length, 0);
    const byText = await get(email, `include_filled=1&q=${enc(f1.position_title)}`); assert.ok(byText.some(r => r.row_key === f1.row_key));
    assert.ok(byText.every(r => `${r.position_title}|${r.department}|${r.store_name}`.toLowerCase().includes(f1.position_title.toLowerCase()) || `${r.department}|${r.store_name}`.toLowerCase().includes(f1.position_title.toLowerCase())));
    for (const v of ["'", "' OR 1=1 --", '%', '[', '_']) for (const k of ['q', 'department', 'level', 'region', 'subregion', 'store'])
      assert.equal((await app.inject({ url: `/api/vacancies?include_filled=1&${k}=${enc(v)}`, headers: as(TA) })).statusCode, 200, `${k}=${v}`);
    assert.equal((await get(TA, 'include_filled=1&q=%25')).length, 0, '% is literal');
  });

  it('without include_filled the list is exactly as before; export stays vacancy-only', async () => {
    const { email } = await budgetStore();
    const plain = await get(email); const off = await get(email, 'include_filled=0');
    assert.deepEqual(off, plain, 'include_filled=0 == absent');
    assert.ok(plain.every(r => r.vacancy_id !== null && !('row_type' in r) && !('row_key' in r)));
    const ex = async (qs: string) => { const r = await app.inject({ url: `/api/vacancies/export.xlsx${qs}`, headers: as(email) }); assert.equal(r.statusCode, 200); const wb = new ExcelJS.Workbook(); await wb.xlsx.load(r.rawPayload as any); return wb.worksheets[0].rowCount; };
    assert.equal(await ex('?include_filled=1'), await ex('')); assert.equal((await ex('')) - 1, plain.length, 'export = vacancies only');
  });
});

describe('create from a "not vacant" Budget row / new position outside the Budget', () => {
  const ADMIN = 'admin.test@cpaxtra.co.th';
  const enc = encodeURIComponent;
  const q = async (text: string, inputs: Record<string, unknown> = {}) => { const r = (await getPool()).request(); for (const [k, v] of Object.entries(inputs)) r.input(k, v as any); return (await r.query(text)).recordset; };
  const create = (payload: Record<string, unknown>, who = hrEmail) => app.inject({ method: 'POST', url: '/api/vacancies', headers: as(who), payload: { acting_name: 'Test User', store_code: hrStore, ...INFO, ...payload } });
  const dept = 'Test Dept Budget Form ' + uniq(), level = 'Test Level Budget';

  it('POST for a store x department x level that is in the Budget: filled_hc drops, the new row is open; same group outside the Budget is accepted as no_budget', async () => {
    const made: number[] = [];
    // a private budget group (3 HC) so the real Budget is never consumed
    await q(`DELETE FROM core.manpower_budget WHERE store_code = @s AND department = @d AND level = @l`, { s: hrStore, d: dept, l: level });
    await q(`INSERT INTO core.manpower_budget (store_code, department, level, budget_hc, budget_phase, updated_by) VALUES (@s, @d, @l, 3, 'Test', N'test')`, { s: hrStore, d: dept, l: level });
    try {
      const filledOf = async () => ((await app.inject({ url: `/api/vacancies?include_filled=1&department=${enc(dept)}`, headers: as(hrEmail) })).json().rows as any[]);
      const before = (await filledOf()).filter(r => r.row_type === 'filled'); assert.equal(before.length, 1); assert.equal(before[0].filled_hc, 3); assert.equal(before[0].level, level);
      // title and plan come from the form; store / department / level are exactly what the filled row carried
      const res = await create({ department: dept, level, position_title: 'Budget Form Position', fulfillment_plan: 'External Recruit' });
      assert.equal(res.statusCode, 201, res.body); made.push(res.json().vacancy_id);
      assert.equal(res.json().fulfillment_plan, 'External Recruit'); assert.equal(res.json().store_code.trim(), hrStore); assert.equal(res.json().department, dept); assert.equal(res.json().level, level);
      const after = await filledOf();
      assert.equal(after.filter(r => r.row_type === 'filled')[0].filled_hc, 2, 'one HC moved from "not vacant" to vacant');
      assert.equal(after.filter(r => r.row_type === 'open').length, 1);
      const grp = ((await app.inject({ url: `/api/budget/store/${hrStore}`, headers: as(hrEmail) })).json().rows as any[]).find(r => r.department === dept && r.level === level);
      assert.equal(grp.budget_hc, 3); assert.equal(grp.vacancy_hc, 1); assert.equal(grp.no_budget, false);
      // outside the Budget: HR is blocked, ADMIN is not and the position is reported as no_budget by the existing views
      assert.equal((await create({ department: dept, level: level + ' Other', position_title: 'Outside Budget Position' })).statusCode, 422);
      const other = await create({ department: dept, level: level + ' Other', position_title: 'Outside Budget Position' }, ADMIN);
      assert.equal(other.statusCode, 201, other.body); made.push(other.json().vacancy_id);
      const nb = ((await app.inject({ url: '/api/budget/no-budget', headers: as(ADMIN) })).json().rows as any[]).find(r => r.store_code === hrStore && r.department === dept && r.level === level + ' Other');
      assert.ok(nb && nb.no_budget === true && nb.vacancy_hc === 1, 'shown as no_budget');
      const grp2 = ((await app.inject({ url: `/api/budget/store/${hrStore}`, headers: as(hrEmail) })).json().rows as any[]).find(r => r.level === level + ' Other');
      assert.equal(grp2.no_budget, true);
      // a brand-new department / level typed by hand: ADMIN only
      const typed = await create({ department: 'Test Dept Typed ' + Date.now(), level: 'Typed Level', position_title: 'Typed Position' }, ADMIN); assert.equal(typed.statusCode, 201, typed.body); made.push(typed.json().vacancy_id);
      // validation is unchanged: missing fields still 422
      assert.equal((await create({ department: dept, level }, ADMIN)).statusCode, 422, 'position_title required');
    } finally {
      if (made.length) {
        const ids = made.map(Number).join(',');
        await q(`DELETE FROM vm.vacancy_comment WHERE vacancy_id IN (${ids}); DELETE FROM vm.vacancy_cycle WHERE vacancy_id IN (${ids}); DELETE FROM vm.audit_log WHERE vacancy_id IN (${ids}); DELETE FROM vm.vacancy WHERE vacancy_id IN (${ids});`);
      }
      await q(`DELETE FROM core.manpower_budget WHERE store_code = @s AND department = @d AND level = @l`, { s: hrStore, d: dept, l: level });
    }
  });

  it('the store Budget supplies department / level suggestions (HR may only read their own store)', async () => {
    const r = await app.inject({ url: `/api/budget/store/${hrStore}`, headers: as(hrEmail) }); assert.equal(r.statusCode, 200);
    const rows = r.json().rows as any[]; assert.ok(rows.every(x => x.store_code === hrStore));
    assert.ok(new Set(rows.map(x => x.department)).size >= 1 && new Set(rows.map(x => x.level)).size >= 1);
    assert.equal((await app.inject({ url: `/api/budget/store/${otherStore}`, headers: as(hrEmail) })).statusCode, 404);
  });
});

describe('position structure is locked to the Manpower Budget', () => {
  const ADMIN = 'admin.test@cpaxtra.co.th', TA = 'ta.test@cpaxtra.co.th', EXEC = 'exec.test@cpaxtra.co.th';
  const MSG = 'ตำแหน่งนี้ไม่อยู่ใน Budget หรือว่างครบตาม Budget แล้ว กรุณาติดต่อ Admin';
  const dept = 'Test Dept Lock ' + uniq();
  const q = async (text: string, inputs: Record<string, unknown> = {}) => { const r = (await getPool()).request(); for (const [k, v] of Object.entries(inputs)) r.input(k, v as any); return (await r.query(text)).recordset; };
  const post = (who: string, payload: Record<string, unknown>) => app.inject({ method: 'POST', url: '/api/vacancies', headers: as(who), payload: { acting_name: 'Test User', store_code: hrStore, ...INFO, ...payload } });
  const made: number[] = [];
  const mk = async (who: string, payload: Record<string, unknown>) => { const r = await post(who, payload); if (r.statusCode === 201 && r.json().vacancy_id) made.push(r.json().vacancy_id); return r; };

  it('/api/me: can_report_vacancy for HR / ADMIN, can_add_position for ADMIN only', async () => {
    const me = async (who: string) => (await app.inject({ url: '/api/me', headers: as(who) })).json();
    for (const [who, report, add] of [[hrEmail, true, false], [ADMIN, true, true], [TA, false, false], [EXEC, false, false]] as const) {
      const m = await me(who); assert.equal(m.can_report_vacancy, report, `${who} can_report_vacancy`); assert.equal(m.can_add_position, add, `${who} can_add_position`); assert.ok(!('can_create' in m));
    }
  });

  it('HR: outside the Budget or over budget_hc -> 422 (Thai message); inside -> 201; TA / EXEC -> 403; ADMIN outside the Budget -> 201', async () => {
    await q(`DELETE FROM core.manpower_budget WHERE store_code = @s AND department = @d`, { s: hrStore, d: dept });
    await q(`INSERT INTO core.manpower_budget (store_code, department, level, budget_hc, budget_phase, updated_by) VALUES (@s, @d, N'Test Level Lock', 2, 'Test', N'test')`, { s: hrStore, d: dept });
    try {
      const base = { department: dept, level: 'Test Level Lock', position_title: 'Lock Test Position' };
      const out = await post(hrEmail, { ...base, level: 'Not In Budget' }); assert.equal(out.statusCode, 422); assert.equal(out.json().message, MSG); assert.deepEqual(out.json().errors, [MSG]);
      assert.equal((await post(hrEmail, { ...base, department: 'Test Dept Nowhere' })).statusCode, 422, 'department outside the Budget');
      assert.equal((await post(hrEmail, { ...base, headcount: 3 })).statusCode, 422, 'headcount above budget_hc');
      assert.equal((await mk(hrEmail, base)).statusCode, 201, 'report a vacancy inside the Budget (1/2)');
      assert.equal((await post(hrEmail, { ...base, headcount: 2 })).statusCode, 422, '1 open + 2 > 2');
      assert.equal((await mk(hrEmail, base)).statusCode, 201, '2/2');
      const full = await post(hrEmail, base); assert.equal(full.statusCode, 422, 'group fully vacant'); assert.equal(full.json().message, MSG);
      // flags that only ADMIN may use
      for (const f of [{ add_to_budget: true, budget_hc: 1 }, { create_vacancy: false }, { budget_hc: 1 }]) assert.equal((await post(hrEmail, { ...base, ...f })).statusCode, 403, JSON.stringify(f));
      // roles without the right
      assert.equal((await post(TA, base)).statusCode, 403); assert.equal((await post(EXEC, base)).statusCode, 403);
      // ADMIN is not restricted by the Budget (shows up as no_budget)
      const adm = await mk(ADMIN, { ...base, level: 'Admin Outside' }); assert.equal(adm.statusCode, 201, adm.body);
      const nb = ((await app.inject({ url: '/api/budget/no-budget', headers: as(ADMIN) })).json().rows as any[]).find(r => r.store_code === hrStore && r.department === dept && r.level === 'Admin Outside');
      assert.ok(nb && nb.no_budget === true);
      // a closed vacancy no longer counts against the budget: close one of the two (Promote Done, effective in the past) and report again
      const first = (await app.inject({ url: `/api/vacancies/${made[0]}`, headers: as(hrEmail) })).json();
      assert.equal((await app.inject({ method: 'PATCH', url: `/api/vacancies/${made[0]}`, headers: as(hrEmail), payload: { acting_name: 'Test HR', row_version: first.row_version, changes: { fulfillment_plan: 'Internal Promote' } } })).statusCode, 200);
      const inprog = (await app.inject({ url: `/api/vacancies/${made[0]}`, headers: as(hrEmail) })).json();
      assert.equal((await app.inject({ method: 'PATCH', url: `/api/vacancies/${made[0]}`, headers: as(hrEmail), payload: { acting_name: 'Test HR', row_version: inprog.row_version, changes: { recruitment_status: 'Promote Done' }, note: 'ย้ายตำแหน่งแล้ว', effective_date: '2000-01-01' } })).statusCode, 200);
      assert.equal((await mk(hrEmail, base)).statusCode, 201, 'closed vacancy frees the slot');
    } finally {
      if (made.length) { const ids = made.map(Number).join(','); await q(`DELETE FROM vm.vacancy_comment WHERE vacancy_id IN (${ids}); DELETE FROM vm.vacancy_cycle WHERE vacancy_id IN (${ids}); DELETE FROM vm.audit_log WHERE vacancy_id IN (${ids}); DELETE FROM vm.vacancy WHERE vacancy_id IN (${ids});`); made.length = 0; }
      await q(`DELETE FROM core.manpower_budget WHERE store_code = @s AND department = @d`, { s: hrStore, d: dept });
    }
  });

  it('ADMIN adds a position to the Budget (Manual row, audited, optional vacancy); the seed keeps Manual rows', async () => {
    const row = async (level: string) => (await q(`SELECT budget_hc, budget_phase, src_pos, updated_by FROM core.manpower_budget WHERE store_code = @s AND department = @d AND level = @l`, { s: hrStore, d: dept, l: level }))[0];
    const csvRow = (await q(`SELECT TOP 1 store_code, department, level, budget_hc, src_dept, src_pos, budget_phase FROM core.manpower_budget WHERE budget_phase = 'Phase 38' ORDER BY store_code, department, level`))[0];
    const cleanup = async () => {
      if (made.length) { const ids = made.map(Number).join(','); await q(`DELETE FROM vm.vacancy_comment WHERE vacancy_id IN (${ids}); DELETE FROM vm.vacancy_cycle WHERE vacancy_id IN (${ids}); DELETE FROM vm.audit_log WHERE vacancy_id IN (${ids}); DELETE FROM vm.vacancy WHERE vacancy_id IN (${ids});`); made.length = 0; }
      await q(`DELETE FROM core.manpower_budget WHERE department = @d`, { d: dept }); await q(`DELETE FROM vm.audit_log WHERE action = 'BUDGET' AND note LIKE N'%' + @d + N'%'`, { d: dept });
    };
    await cleanup();
    try {
      const body = { department: dept, level: 'Admin Added', add_to_budget: true, budget_hc: 2, create_vacancy: false };
      for (const bad of [{ budget_hc: 0 }, { budget_hc: 'x' }, { budget_hc: 1000 }]) assert.equal((await post(ADMIN, { ...body, ...bad })).statusCode, 422, JSON.stringify(bad));
      assert.equal((await post(ADMIN, { department: dept, level: 'Admin Added', create_vacancy: false })).statusCode, 422, 'nothing selected');
      assert.equal((await post(ADMIN, { ...body, store_code: 'ZZZ' })).statusCode, 422, 'unknown store');
      const r = await post(ADMIN, body); assert.equal(r.statusCode, 201, r.body); assert.equal(r.json().budget.budget_hc, 2); assert.ok(!('vacancy_id' in r.json()), 'budget only: no vacancy');
      const added = await row('Admin Added'); assert.equal(added.budget_hc, 2); assert.equal(added.budget_phase, 'Manual'); assert.equal(added.src_pos, 'Added by Admin'); assert.equal(added.updated_by, ADMIN);
      // the position shows up as a "not vacant" row for the store's HR
      const filled = ((await app.inject({ url: `/api/vacancies?include_filled=1&department=${encodeURIComponent(dept)}`, headers: as(hrEmail) })).json().rows as any[]).filter(x => x.row_type === 'filled');
      assert.equal(filled.length, 1); assert.equal(filled[0].filled_hc, 2);
      // same group again: budget_hc increases (and a vacancy is created in the same call)
      const again = await mk(ADMIN, { department: dept, level: 'Admin Added', position_title: 'Admin Added Position', add_to_budget: true, budget_hc: 1 });
      assert.equal(again.statusCode, 201, again.body); assert.equal(again.json().budget.budget_hc, 3); assert.ok(again.json().vacancy_id);
      assert.equal((await row('Admin Added')).budget_hc, 3);
      // every change is in the audit log
      const aud = await q(`SELECT old_value, new_value, user_email, acting_name, role FROM vm.audit_log WHERE action = 'BUDGET' AND note LIKE N'%' + @d + N'%' ORDER BY audit_id`, { d: dept });
      assert.deepEqual(aud.map(a => [a.old_value, a.new_value]), [[null, '2'], ['2', '3']]); assert.ok(aud.every(a => a.user_email === ADMIN && a.role === 'ADMIN' && !!a.acting_name));
      // an existing CSV group raised by ADMIN becomes a Manual row and the seed does not overwrite it
      if (csvRow) {
        const r2 = await app.inject({ method: 'POST', url: '/api/vacancies', headers: as(ADMIN), payload: { acting_name: 'Test User', store_code: String(csvRow.store_code).trim(), department: csvRow.department, level: csvRow.level, add_to_budget: true, budget_hc: 1, create_vacancy: false } });
        assert.equal(r2.statusCode, 201, r2.body);
      }
      const out = execFileSync('npx', ['tsx', 'scripts/seed.ts'], { cwd: fileURLToPath(new URL('../', import.meta.url)), env: process.env, encoding: 'utf8' });
      assert.match(out, /deleted 0/, out);
      assert.equal((await row('Admin Added')).budget_hc, 3, 'Manual row survives the seed'); assert.equal((await row('Admin Added')).budget_phase, 'Manual');
      if (csvRow) {
        const kept = (await q(`SELECT budget_hc, budget_phase FROM core.manpower_budget WHERE store_code = @s AND department = @d AND level = @l`, { s: csvRow.store_code, d: csvRow.department, l: csvRow.level }))[0];
        assert.equal(kept.budget_hc, csvRow.budget_hc + 1, 'Manual increase over a CSV group is not reset by the seed'); assert.equal(kept.budget_phase, 'Manual');
      }
    } finally {
      await cleanup();
      if (csvRow) await q(`UPDATE core.manpower_budget SET budget_hc = @hc, budget_phase = @ph, src_pos = @sp, src_dept = @sd WHERE store_code = @s AND department = @d AND level = @l`, { hc: csvRow.budget_hc, ph: csvRow.budget_phase, sp: csvRow.src_pos, sd: csvRow.src_dept, s: csvRow.store_code, d: csvRow.department, l: csvRow.level });
      await q(`DELETE FROM vm.audit_log WHERE action = 'BUDGET' AND user_email = @e AND acting_name = @n`, { e: ADMIN, n: (await app.inject({ url: '/api/me', headers: as(ADMIN) })).json().name });
    }
  });
});


describe('Plan / Status v2: 4 plans, Done with effective date, Hold note, no Queue', () => {
  const ADMIN = 'admin.test@cpaxtra.co.th', TA = 'ta.test@cpaxtra.co.th';
  const DEPT = 'Test Dept Plan2 ' + uniq(); const NOTE = 'บันทึกทดสอบระบบ';
  const made: number[] = [];
  const q = async (text: string, inputs: Record<string, unknown> = {}) => { const r = (await getPool()).request(); for (const [k, v] of Object.entries(inputs)) r.input(k, v as any); return (await r.query(text)).recordset; };
  /** Bangkok date `n` days from today (the clock the app uses) */
  const day = (n: number) => bangkokDay(new Date(Date.now() + n * 86400_000));
  const post = (payload: Record<string, unknown>) => app.inject({ method: 'POST', url: '/api/vacancies', headers: as(ADMIN), payload: { acting_name: 'Test User', store_code: hrStore, department: DEPT, level: 'Test Level ' + uniq(), position_title: 'Plan2 Test ' + Date.now(), ...INFO, ...payload } });
  const newVac = async (plan?: string, extra: Record<string, unknown> = {}) => { const r = await post({ ...(plan ? { fulfillment_plan: plan } : {}), ...extra }); assert.equal(r.statusCode, 201, r.body); made.push(r.json().vacancy_id); return r.json().vacancy_id as number; };
  const row = async (id: number) => (await app.inject({ url: `/api/vacancies/${id}`, headers: as(ADMIN) })).json();
  const patch = async (who: string, id: number, changes: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
    app.inject({ method: 'PATCH', url: `/api/vacancies/${id}`, headers: as(who), payload: { acting_name: 'Test User', row_version: (await row(id)).row_version, changes, ...extra } });
  const kpi = async () => (await app.inject({ url: '/api/kpi', headers: as(ADMIN) })).json();
  const typeOf = async (id: number) => ((await app.inject({ url: `/api/vacancies?include_filled=1&department=${encodeURIComponent(DEPT)}&store=${hrStore}`, headers: as(ADMIN) })).json().rows as any[]).find(r => r.vacancy_id === id)?.row_type;
  const cleanup = async () => {
    if (made.length) { const ids = made.map(Number).join(','); await q(`DELETE FROM vm.vacancy_comment WHERE vacancy_id IN (${ids}); DELETE FROM vm.vacancy_cycle WHERE vacancy_id IN (${ids}); DELETE FROM vm.audit_log WHERE vacancy_id IN (${ids}); DELETE FROM vm.vacancy WHERE vacancy_id IN (${ids});`); made.length = 0; }
  };
  after(cleanup);

  it('lookup has exactly 4 plans; Cancel / Parallel are refused with 422 (patch and create)', async () => {
    const lk = (await app.inject({ url: '/api/lookups', headers: as(ADMIN) })).json();
    assert.deepEqual(lk.domains.fulfillment_plan.map((o: any) => o.code), ['External Recruit', 'Internal Promote', 'Internal Transfer', 'Hold']);
    assert.ok(lk.domains.hold_status.some((o: any) => o.code === 'Hold'));
    const id = await newVac();
    for (const plan of ['Cancel / No Replacement', 'Parallel Search']) {
      assert.equal((await patch(ADMIN, id, { fulfillment_plan: plan })).statusCode, 422, plan);
      assert.equal((await post({ fulfillment_plan: plan })).statusCode, 422, `create with ${plan}`);
    }
    assert.equal((await row(id)).fulfillment_plan, null);
  });

  it('V017 / rule: no open External Recruit without a status; new External, plan change and reopen all default to Recruiting', async () => {
    const left = await q(`SELECT COUNT(*) AS n FROM vm.vacancy WHERE is_open = 1 AND fulfillment_plan = N'External Recruit' AND (recruitment_status IS NULL OR recruitment_status = N'')`);
    assert.equal(left[0].n, 0, 'V017 backfilled every open External Recruit without a status');
    const id = await newVac('External Recruit'); assert.equal((await row(id)).recruitment_status, 'Recruiting');
    assert.equal((await patch(TA, id, { recruitment_status: 'Closed' })).statusCode, 200);
    const re = await app.inject({ method: 'POST', url: `/api/vacancies/${id}/reopen`, headers: as(ADMIN), payload: { ...INFO } }); // ADMIN: this fixture group has no Budget, so the HR Budget cap would answer out_of_budget assert.equal(re.statusCode, 200, re.body);
    assert.equal((await row(id)).recruitment_status, null, 'reopen clears plan and status; the plan chosen next sets the default');
    assert.equal((await patch(ADMIN, id, { fulfillment_plan: 'External Recruit' })).statusCode, 200);
    const again = await row(id); assert.equal(again.recruitment_status, 'Recruiting'); assert.ok(again.recruiting_started_at);
    assert.equal((await patch(hrEmail, id, { recruitment_status: 'Interview' })).statusCode, 403, 'HR still cannot edit the External status');
    assert.equal((await patch(TA, id, { recruitment_status: 'Interview' })).statusCode, 200, 'TA moves it on');
  });

  it('a plan chosen at creation gets its default status; Hold needs a Note', async () => {
    const i = await row(await newVac('Internal Promote')); assert.equal(i.recruitment_status, 'In Progress'); assert.ok(i.recruiting_started_at, 'In Progress starts recruiting');
    { const e = await row(await newVac('External Recruit')); assert.equal(e.recruitment_status, 'Recruiting', 'External defaults to Recruiting'); assert.ok(e.recruiting_started_at, 'Recruiting starts the cycle'); }
    const noNote = await post({ fulfillment_plan: 'Hold' }); assert.equal(noNote.statusCode, 422, noNote.body);
    assert.equal((await post({ fulfillment_plan: 'Hold', note: 'sdasd' })).statusCode, 422, 'Note goes through the usual validation');
    const id = await newVac('Hold', { note: NOTE }); const h = await row(id);
    assert.equal(h.recruitment_status, 'Hold'); assert.equal(h.recruiting_started_at, null, 'Hold is not recruiting');
    const notes = (await app.inject({ url: `/api/vacancies/${id}/comments`, headers: as(ADMIN) })).json().rows as any[];
    assert.ok(notes.some(n => n.body.includes(NOTE)), 'the Hold note is in the notes');
  });

  it('plan -> Hold without a valid Note is 422 and changes nothing; with a Note it sets Hold + saves the note + audit', async () => {
    const id = await newVac('External Recruit');
    assert.equal((await patch(ADMIN, id, { fulfillment_plan: 'Hold' })).statusCode, 422);
    assert.equal((await patch(ADMIN, id, { fulfillment_plan: 'Hold' }, { note: 'aaaa' })).statusCode, 422);
    assert.equal((await row(id)).fulfillment_plan, 'External Recruit');
    const ok = await patch(ADMIN, id, { fulfillment_plan: 'Hold' }, { note: NOTE }); assert.equal(ok.statusCode, 200, ok.body);
    assert.equal(ok.json().recruitment_status, 'Hold');
    const notes = (await app.inject({ url: `/api/vacancies/${id}/comments`, headers: as(ADMIN) })).json().rows as any[]; assert.ok(notes.some(n => n.body === `Hold: ${NOTE}`));
    const audit = (await app.inject({ url: `/api/vacancies/${id}/audit`, headers: as(ADMIN) })).json().rows as any[];
    assert.ok(audit.some(a => a.field === 'recruitment_status' && a.new_value === 'Hold' && /ตั้งสถานะเริ่มต้น/.test(a.note)));
  });

  it('External status: HR cannot change it (403), TA can; HR sees it read-only', async () => {
    const id = await newVac('External Recruit');
    assert.equal((await patch(hrEmail, id, { recruitment_status: 'Recruiting' })).statusCode, 403);
    assert.equal((await patch(TA, id, { recruitment_status: 'Recruiting' })).statusCode, 200);
    assert.equal((await patch(ADMIN, id, { recruitment_status: 'Interview' })).statusCode, 200);
  });

  it('Promote / Transfer Done without a valid effective date or Note -> 422 and nothing changes', async () => {
    for (const [plan, done] of [['Internal Promote', 'Promote Done'], ['Internal Transfer', 'Transfer Done']] as const) {
      const id = await newVac(plan);
      for (const extra of [{}, { note: NOTE }, { effective_date: day(1) }, { note: NOTE, effective_date: '2026-13-40' }, { note: NOTE, effective_date: 'tomorrow' }, { note: 'sdasd', effective_date: day(1) }, { note: '', effective_date: day(1) }]) {
        const res = await patch(hrEmail, id, { recruitment_status: done }, extra); assert.equal(res.statusCode, 422, `${done} ${JSON.stringify(extra)}: ${res.body}`);
      }
      const r = await row(id); assert.equal(r.recruitment_status, 'In Progress'); assert.equal(r.effective_date, null); assert.equal(r.cycle_closed_at, null);
    }
  });

  it('Done with a future date stays vacant until the job runs after that date (simulated clock), then the row is closed ("ไม่ว่าง")', async () => {
    const id = await newVac('Internal Promote'); const eff = day(3);
    const before = await kpi();
    const res = await patch(hrEmail, id, { recruitment_status: 'Promote Done' }, { note: NOTE, effective_date: eff });
    assert.equal(res.statusCode, 200, res.body);
    const r = res.json(); assert.equal(r.recruitment_status, 'Promote Done'); assert.equal(r.effective_date, eff); assert.equal(r.cycle_closed_at, null); assert.equal(r.is_open, true, 'still counts as vacant');
    assert.equal(await typeOf(id), 'open');
    const mid = await kpi();
    assert.equal(mid.open, before.open, 'open count unchanged'); assert.equal(mid.pipeline_internal['Done (รอมีผล)'], before.pipeline_internal['Done (รอมีผล)'] + 1, 'shown as Done (รอมีผล)');
    assert.equal(mid.pipeline_internal['In Progress'], before.pipeline_internal['In Progress'] - 1);
    const notes = (await app.inject({ url: `/api/vacancies/${id}/comments`, headers: as(ADMIN) })).json().rows as any[];
    assert.ok(notes.some(n => n.body.includes(NOTE) && n.body.includes('Promote Done')), 'note saved in the notes system');
    const audit = (await app.inject({ url: `/api/vacancies/${id}/audit`, headers: as(ADMIN) })).json().rows as any[];
    assert.ok(audit.some(a => a.field === 'effective_date' && a.new_value === eff), 'effective date audited');
    // the job before the date: nothing happens
    for (const today of [undefined, day(0), day(2)]) assert.ok(!(await closeDueCycles(today)).some(c => c.vacancy_id === id), `not closed on ${today ?? 'today'}`);
    assert.equal((await row(id)).is_open, true);
    // after the date (simulated): closed, solid "ไม่ว่าง" row, audit by 'system'; idempotent
    assert.ok((await closeDueCycles(day(4))).some(c => c.vacancy_id === id), 'closed by the job');
    const after = await row(id); assert.equal(after.is_open, false); assert.ok(after.cycle_closed_at); assert.equal(after.closed_on, eff);
    assert.equal(await typeOf(id), 'closed');
    const aud = (await app.inject({ url: `/api/vacancies/${id}/audit`, headers: as(ADMIN) })).json().rows as any[];
    assert.ok(aud.some(a => a.user_email === 'system' && a.field === 'cycle' && a.new_value === 'closed'));
    assert.ok(!(await closeDueCycles(day(4))).some(c => c.vacancy_id === id), 'second run changes nothing');
    const end = await kpi(); assert.equal(end.pipeline_internal.Done, before.pipeline_internal.Done + 1); assert.equal(end.open, before.open - 1);
    assert.equal((await patch(hrEmail, id, { recruitment_status: 'In Progress' })).statusCode, 422, 'closed: use reopen');
  });

  it('Done dated today (or earlier) closes at once; before the date HR can switch back to In Progress (effective date cleared, audited)', async () => {
    const now = await newVac('Internal Transfer');
    assert.equal((await patch(hrEmail, now, { recruitment_status: 'Transfer Done' }, { note: NOTE, effective_date: day(0) })).statusCode, 200);
    const a = await row(now); assert.equal(a.is_open, false); assert.ok(a.cycle_closed_at); assert.equal(a.closed_on, day(0)); assert.equal(await typeOf(now), 'closed');
    const later = await newVac('Internal Promote');
    assert.equal((await patch(hrEmail, later, { recruitment_status: 'Promote Done' }, { note: NOTE, effective_date: day(5) })).statusCode, 200);
    assert.equal((await row(later)).effective_date, day(5));
    const back = await patch(hrEmail, later, { recruitment_status: 'In Progress' }); assert.equal(back.statusCode, 200, back.body);
    assert.equal(back.json().recruitment_status, 'In Progress'); assert.equal(back.json().effective_date, null); assert.equal(back.json().is_open, true);
    const audit = (await app.inject({ url: `/api/vacancies/${later}/audit`, headers: as(ADMIN) })).json().rows as any[];
    assert.ok(audit.some(x => x.field === 'effective_date' && x.old_value === day(5) && x.new_value === null), 'clearing is audited');
    assert.ok(!(await closeDueCycles(day(30))).some(c => c.vacancy_id === later), 'nothing to close any more');
    // reopen after a closed Done starts a new cycle
    assert.equal((await app.inject({ method: 'POST', url: `/api/vacancies/${now}/reopen`, headers: as(ADMIN), payload: { acting_name: 'Test User', ...INFO } })).statusCode, 201);
    assert.equal((await row(now)).effective_date, null);
  });

  it('no Queue in rows, KPI, filters or export', async () => {
    const rows = (await app.inject({ url: '/api/vacancies?include_filled=1', headers: as(ADMIN) })).json().rows as any[];
    assert.ok(rows.length > 0 && rows.every(r => !('queue_group' in r)));
    const plain = (await app.inject({ url: '/api/vacancies', headers: as(ADMIN) })).json().rows.length;
    assert.equal((await app.inject({ url: '/api/vacancies?queue=TA', headers: as(ADMIN) })).json().rows.length, plain, 'a queue filter no longer exists (ignored)');
    assert.ok(!JSON.stringify(await kpi()).toLowerCase().includes('queue'));
    const res = await app.inject({ url: '/api/vacancies/export.xlsx', headers: as(ADMIN) }); const wb = new ExcelJS.Workbook(); await wb.xlsx.load(res.rawPayload as any);
    assert.ok(!/queue/i.test(JSON.stringify(wb.worksheets[0].getRow(1).values)));
    assert.equal((await q(`SELECT COUNT(*) n FROM sys.columns WHERE object_id = OBJECT_ID('vm.vacancy') AND name = 'queue_group'`))[0].n, 0, 'queue_group column is gone');
  });

  it('after V015: no retired plans; external + internal + hold + no plan + closed = total; invariants of the migrated data', async () => {
    const n = async (where: string) => (await q(`SELECT COUNT(*) n FROM vm.vacancy v WHERE ${where}`))[0].n as number;
    const total = await n('1=1');
    assert.equal(await n(`v.fulfillment_plan IN (N'Cancel / No Replacement', N'Parallel Search')`), 0);
    const parts = [await n(`v.is_open = 1 AND v.fulfillment_plan = N'External Recruit'`), await n(`v.is_open = 1 AND v.fulfillment_plan IN (N'Internal Promote', N'Internal Transfer')`),
      await n(`v.is_open = 1 AND v.fulfillment_plan = N'Hold'`), await n(`v.is_open = 1 AND v.fulfillment_plan IS NULL`), await n('v.is_open = 0')];
    assert.equal(parts.reduce((a, b) => a + b, 0), total, `parts ${parts.join('+')} = ${total}`);
    assert.equal(await n(`v.is_open = 1 AND v.fulfillment_plan IN (N'Internal Promote', N'Internal Transfer') AND v.recruitment_status IS NULL`), 0, 'open Internal rows always have a status');
    assert.equal(await n(`v.fulfillment_plan = N'Hold' AND (v.recruitment_status IS NULL OR v.recruitment_status <> N'Hold')`), 0, 'Hold rows have status Hold');
    assert.equal(await n(`v.is_open = 0 AND v.closed_on IS NULL`), 0);
    assert.equal(await n(`v.recruitment_status IN (N'Promote Done', N'Transfer Done') AND NOT EXISTS (SELECT 1 FROM vm.vacancy_cycle c WHERE c.vacancy_id = v.vacancy_id AND c.cycle_no = (SELECT MAX(cycle_no) FROM vm.vacancy_cycle WHERE vacancy_id = v.vacancy_id) AND c.effective_date IS NOT NULL)`), 0, 'every Done has an effective date');
    assert.equal((await q(`SELECT COUNT(*) n FROM rpt.v_vacancy_dq d JOIN vm.vacancy v ON v.vacancy_id = d.vacancy_id WHERE v.is_open = 0 AND v.fulfillment_plan IS NULL AND d.dq_plan = 1`))[0].n, 0, 'a closed row without plan is not a DQ problem');
    assert.equal((await q(`SELECT COUNT(*) n FROM ref.lookup WHERE domain = 'fulfillment_plan' AND is_active = 1`))[0].n, 4);
  });
});

describe('Vacancy info on opening (reason + dates), one not-vacant row per Budget group, no DQ warning on closed rows', () => {
  const ADMIN = 'admin.test@cpaxtra.co.th', TA = 'ta.test@cpaxtra.co.th', EXEC = 'exec.test@cpaxtra.co.th';
  const DEPT = 'Test Dept Info ' + uniq(); const NOTE = 'บันทึกทดสอบระบบ';
  const q = async (text: string, inputs: Record<string, unknown> = {}) => { const r = (await getPool()).request(); for (const [k, v] of Object.entries(inputs)) r.input(k, v as any); return (await r.query(text)).recordset; };
  const post = (who: string, payload: Record<string, unknown>) => app.inject({ method: 'POST', url: '/api/vacancies', headers: as(who), payload: { acting_name: 'Test User', store_code: hrStore, department: DEPT, position_title: 'Info Test Position', ...payload } });
  const row = async (id: number) => (await app.inject({ url: `/api/vacancies/${id}`, headers: as(ADMIN) })).json();
  const patch = async (who: string, id: number, changes: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
    app.inject({ method: 'PATCH', url: `/api/vacancies/${id}`, headers: as(who), payload: { acting_name: 'Test User', row_version: (await row(id)).row_version, changes, ...extra } });
  const list = async (who: string, level: string) => (await app.inject({ url: `/api/vacancies?include_filled=1&department=${encodeURIComponent(DEPT)}&store=${hrStore}&level=${encodeURIComponent(level)}`, headers: as(who) })).json().rows as any[];
  const cycles = async (id: number) => (await app.inject({ url: `/api/vacancies/${id}/cycles`, headers: as(ADMIN) })).json().rows as any[];
  const budget = (level: string, hc: number) => q(`INSERT INTO core.manpower_budget (store_code, department, level, budget_hc, budget_phase, updated_by) VALUES (@s, @d, @l, @hc, 'Test', N'test')`, { s: hrStore, d: DEPT, l: level, hc });
  after(async () => {
    const ids = (await q(`SELECT vacancy_id FROM vm.vacancy WHERE department = @d`, { d: DEPT })).map(r => r.vacancy_id).join(',');
    if (ids) await q(`DELETE FROM vm.vacancy_comment WHERE vacancy_id IN (${ids}); DELETE FROM vm.vacancy_cycle WHERE vacancy_id IN (${ids}); DELETE FROM vm.audit_log WHERE vacancy_id IN (${ids}); DELETE FROM vm.vacancy WHERE vacancy_id IN (${ids});`);
    await q(`DELETE FROM core.manpower_budget WHERE department = @d`, { d: DEPT });
  });

  it('lookup vacancy_reason has the 4 reasons', async () => {
    const lk = (await app.inject({ url: '/api/lookups', headers: as(ADMIN) })).json();
    assert.deepEqual(lk.domains.vacancy_reason.map((o: any) => o.code), ['Resignation', 'Transfer Out', 'Promotion', 'Other']);
  });

  it('report without reason / dates -> 422; "Other" without (valid) text -> 422; complete data -> 201 and stored on that cycle', async () => {
    const level = 'Info Level A'; const base = { level };
    const bad = async (payload: Record<string, unknown>, why: string) => { const r = await post(ADMIN, { ...base, ...payload }); assert.equal(r.statusCode, 422, `${why}: ${r.body}`); };
    await bad({}, 'nothing'); await bad({ ...INFO, vacancy_reason: undefined }, 'no reason'); await bad({ ...INFO, vacancy_reason: 'Retired' }, 'reason not in lookup');
    await bad({ ...INFO, vacancy_reason: 'Other' }, 'Other without text'); await bad({ ...INFO, vacancy_reason: 'Other', vacancy_reason_note: 'sdasd' }, 'Other with keyboard mash');
    await bad({ ...INFO, incumbent_effective_date: undefined }, 'no employee date'); await bad({ ...INFO, requested_start_date: undefined }, 'no start date');
    await bad({ ...INFO, requested_start_date: '2026-02-30' }, 'impossible date'); await bad({ ...INFO, incumbent_effective_date: '01/12/2026' }, 'wrong format');
    assert.equal((await q(`SELECT COUNT(*) n FROM vm.vacancy WHERE department = @d AND level = @l`, { d: DEPT, l: level }))[0].n, 0, 'nothing was created');
    const ok = await post(ADMIN, { ...base, vacancy_reason: 'Other', vacancy_reason_note: 'ขยายทีมเพิ่มอัตรา', incumbent_effective_date: '2026-12-05', requested_start_date: '2026-12-20' });
    assert.equal(ok.statusCode, 201, ok.body); const id = ok.json().vacancy_id as number;
    assert.equal(ok.json().reopened, false);
    const c = await cycles(id); assert.equal(c.length, 1);
    assert.deepEqual([c[0].vacancy_reason, c[0].vacancy_reason_note, c[0].incumbent_effective_date, c[0].requested_start_date], ['Other', 'ขยายทีมเพิ่มอัตรา', '2026-12-05', '2026-12-20']);
    const r = await row(id); assert.equal(r.vacancy_reason, 'Other'); assert.equal(r.requested_start_date, '2026-12-20'); assert.equal(r.incumbent_effective_date, '2026-12-05');
    const hit = (await list(ADMIN, level)).find(x => x.vacancy_id === id); assert.equal(hit.vacancy_reason, 'Other', 'list rows carry the info');
    assert.equal((await app.inject({ url: `/api/vacancies/${id}`, headers: as(EXEC) })).json().vacancy_reason_note, null, 'free text hidden from EXEC');
    const audit = (await app.inject({ url: `/api/vacancies/${id}/audit`, headers: as(ADMIN) })).json().rows as any[];
    assert.ok(audit.some(a => a.field === 'vacancy_info' && String(a.new_value).includes('ขยายทีมเพิ่มอัตรา')), 'audited');
    assert.ok(!(await app.inject({ url: `/api/vacancies/${id}/audit`, headers: as(EXEC) })).body.includes('ขยายทีมเพิ่มอัตรา'), 'audit text hidden from EXEC');
    // HR (not just ADMIN) must send it too
    await budget('Info Level HR', 1);
    assert.equal((await post(hrEmail, { level: 'Info Level HR' })).statusCode, 422);
    const hr = await post(hrEmail, { level: 'Info Level HR', ...INFO }); assert.equal(hr.statusCode, 201, hr.body);
    // an ADMIN Budget-only add needs no reason
    const bo = await post(ADMIN, { level: 'Info Level BudgetOnly', add_to_budget: true, budget_hc: 1, create_vacancy: false }); assert.equal(bo.statusCode, 201, bo.body);
  });

  it('export has the 3 new columns (Gregorian dates, no free text)', async () => {
    const r = await app.inject({ url: '/api/vacancies/export.xlsx', headers: as(ADMIN) }); assert.equal(r.statusCode, 200);
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(r.rawPayload as any); const ws = wb.worksheets[0];
    const head = (ws.getRow(1).values as any[]).slice(1).map(String); assert.deepEqual(head.slice(-3), ['สาเหตุที่ว่าง', 'วันที่มีผลของพนักงาน', 'วันที่ต้องการเริ่มสรรหา']);
    const rows: any[][] = []; ws.eachRow((x, i) => { if (i > 1) rows.push((x.values as any[]).slice(1)); });
    const iEff = head.indexOf('วันที่มีผลของพนักงาน');
    const mine = rows.find(x => x[5] === 'Info Test Position' && x[iEff] instanceof Date && (x[iEff] as Date).toISOString().slice(0, 10) === '2026-12-05'); assert.ok(mine, 'row with info exported');
    assert.equal(mine![head.indexOf('วันที่ต้องการเริ่มสรรหา')].toISOString().slice(0, 10), '2026-12-20');
    assert.ok(!JSON.stringify(rows).includes('ขยายทีมเพิ่มอัตรา'), 'free text not exported');
  });

  it('a Budget group with a closed vacancy shows ONE not-vacant row (X/Y); reporting reuses the closed vacancy as a new cycle', async () => {
    const level = 'Info Level B'; await budget(level, 2);
    const v1 = await post(hrEmail, { level, fulfillment_plan: 'External Recruit', ...INFO }); assert.equal(v1.statusCode, 201, v1.body); const id1 = v1.json().vacancy_id as number;
    assert.equal((await patch(TA, id1, { recruitment_status: 'Closed' })).statusCode, 200);
    assert.equal((await row(id1)).is_open, false);
    // closed vacancy + 2 budget, 0 open -> exactly one row for the group, X = 2 (budget - open HC), Y = 2
    let rows = await list(hrEmail, level); assert.equal(rows.length, 1, JSON.stringify(rows.map(r => r.row_type)));
    assert.equal(rows[0].row_type, 'filled'); assert.equal(rows[0].filled_hc, 2); assert.equal(rows[0].budget_hc, 2); assert.equal(rows[0].closed_vacancy_id, id1);
    assert.equal((await app.inject({ url: `/api/vacancies/${id1}`, headers: as(hrEmail) })).statusCode, 200, 'history of the closed vacancy is still readable');
    // report from that group: no new vacancy, cycle 2 of the same vacancy
    assert.equal((await post(hrEmail, { level })).statusCode, 422, 'info still required');
    const again = await post(hrEmail, { level, fulfillment_plan: 'Internal Transfer', vacancy_reason: 'Transfer Out', incumbent_effective_date: '2027-01-10', requested_start_date: '2027-01-02' });
    assert.equal(again.statusCode, 201, again.body); assert.equal(again.json().vacancy_id, id1, 'same vacancy'); assert.equal(again.json().reopened, true);
    assert.equal(again.json().cycle_no, 2); assert.equal(again.json().is_open, true); assert.equal(again.json().fulfillment_plan, 'Internal Transfer'); assert.equal(again.json().recruitment_status, 'In Progress');
    assert.equal((await q(`SELECT COUNT(*) n FROM vm.vacancy WHERE department = @d AND level = @l`, { d: DEPT, l: level }))[0].n, 1, 'no second vacancy');
    const cy = await cycles(id1); assert.deepEqual(cy.map(c => c.cycle_no), [2, 1]); assert.equal(cy[0].vacancy_reason, 'Transfer Out'); assert.equal(cy[1].vacancy_reason, 'Resignation', 'history kept');
    rows = await list(hrEmail, level);
    assert.deepEqual(rows.map(r => r.row_type), ['open', 'filled']); assert.equal(rows[1].filled_hc, 1, 'X = budget 2 - open 1'); assert.equal(rows[1].closed_vacancy_id ?? null, null);
    // second report: nothing closed any more -> a new vacancy, group is now full -> no not-vacant row; third is over budget
    const v2 = await post(hrEmail, { level, ...INFO }); assert.equal(v2.statusCode, 201, v2.body); assert.notEqual(v2.json().vacancy_id, id1); assert.equal(v2.json().reopened, false);
    assert.deepEqual((await list(hrEmail, level)).map(r => r.row_type), ['open', 'open']);
    const over = await post(hrEmail, { level, ...INFO }); assert.equal(over.statusCode, 422); assert.equal(over.json().error, 'out_of_budget');
  });

  it('"เปิดหาทดแทน" (reopen) obeys the Budget cap for HR and a closed vacancy outside the Budget stays a closed row', async () => {
    const level = 'Info Level C'; await budget(level, 1);
    const a = await post(hrEmail, { level, fulfillment_plan: 'External Recruit', ...INFO }); const idA = a.json().vacancy_id as number;
    assert.equal((await patch(TA, idA, { recruitment_status: 'Closed' })).statusCode, 200);
    // ADMIN reports the same group: the closed vacancy is reused too
    const b = await post(ADMIN, { level, ...INFO }); assert.equal(b.statusCode, 201, b.body);
    assert.equal(b.json().reopened, true, 'ADMIN report also reuses the closed vacancy');
    assert.equal((await q(`SELECT COUNT(*) n FROM vm.vacancy WHERE department = @d AND level = @l`, { d: DEPT, l: level }))[0].n, 1);
    // closed vacancy of a group without Budget: stays visible as its own closed row (no merged row exists)
    const lv = 'Info Level NoBudget'; const nb = await post(ADMIN, { level: lv, fulfillment_plan: 'External Recruit', ...INFO }); const idN = nb.json().vacancy_id as number;
    assert.equal((await patch(TA, idN, { recruitment_status: 'Closed' })).statusCode, 200);
    assert.deepEqual((await list(ADMIN, lv)).map(r => r.row_type), ['closed']);
    // reopen endpoint: HR cannot exceed the Budget (no group = out of budget), ADMIN can
    const noInfo = await app.inject({ method: 'POST', url: `/api/vacancies/${idN}/reopen`, headers: as(hrEmail), payload: { acting_name: 'Test User' } }); assert.equal(noInfo.statusCode, 422);
    const hr = await app.inject({ method: 'POST', url: `/api/vacancies/${idN}/reopen`, headers: as(hrEmail), payload: { acting_name: 'Test User', ...INFO } }); assert.equal(hr.statusCode, 422); assert.equal(hr.json().error, 'out_of_budget');
    const ad = await app.inject({ method: 'POST', url: `/api/vacancies/${idN}/reopen`, headers: as(ADMIN), payload: { acting_name: 'Test User', ...INFO } }); assert.equal(ad.statusCode, 201, ad.body);
  });

  it('DQ: no warning on a closed row, none on an Internal row that has a status; open Internal without status still warns', async () => {
    const level = 'Info Level D'; const today = bangkokDay(new Date());
    const c = await post(ADMIN, { level, fulfillment_plan: 'Internal Transfer', ...INFO }); const id = c.json().vacancy_id as number;
    const open = await row(id); assert.equal(open.recruitment_status, 'In Progress'); assert.deepEqual(open.dq, [], 'Internal + In Progress: no warning');
    const done = await patch(hrEmail, id, { recruitment_status: 'Transfer Done' }, { note: NOTE, effective_date: today }); assert.equal(done.statusCode, 200, done.body);
    const closed = await row(id); assert.equal(closed.is_open, false); assert.deepEqual(closed.dq, [], 'closed Internal row: no warning');
    assert.equal((await q(`SELECT d.dq_headcount + d.dq_plan + d.dq_int_status + d.dq_status_mismatch AS n FROM rpt.v_vacancy_dq d WHERE d.vacancy_id = @id`, { id }))[0].n, 0, 'SQL view agrees');
    // legacy row: Internal plan, no status, still open -> warning; once closed -> none
    const l = await post(ADMIN, { level: 'Info Level D2', ...INFO }); const idL = l.json().vacancy_id as number;
    await q(`UPDATE vm.vacancy SET fulfillment_plan = N'Internal Promote', recruitment_status = NULL WHERE vacancy_id = @id`, { id: idL });
    assert.deepEqual((await row(idL)).dq.map((x: any) => x.code), ['INT_STATUS']);
    await q(`UPDATE vm.vacancy SET closed_on = CONVERT(date, SYSDATETIME()) WHERE vacancy_id = @id`, { id: idL });
    assert.deepEqual((await row(idL)).dq, []);
    assert.equal((await q(`SELECT d.dq_int_status AS n FROM rpt.v_vacancy_dq d WHERE d.vacancy_id = @id`, { id: idL }))[0].n, 0);
  });
});

describe('Demo AREA_HR (seed, AUTH_MODE=dev)', () => {
  const AREA = 'areahr@demo.local';
  it('areahr@demo.local is seeded as AREA_HR with 3-5 stores and only sees those', async () => {
    const me = await app.inject({ method: 'GET', url: '/api/me', headers: as(AREA) });
    assert.equal(me.statusCode, 200, me.body);
    const m = me.json(); assert.equal(m.role, 'AREA_HR');
    assert.ok(Array.isArray(m.stores) && m.stores.length >= 3 && m.stores.length <= 5, `stores ${m.stores}`);
    const list = await app.inject({ method: 'GET', url: '/api/vacancies?include_filled=1', headers: as(AREA) });
    const rows = list.json().rows as { store_code: string }[];
    assert.ok(rows.length > 0, 'has rows');
    assert.ok(rows.every(r => m.stores.includes(String(r.store_code).trim())), 'rows only from own stores');
    const dev = await app.inject({ method: 'GET', url: '/api/dev-users' });
    assert.ok((dev.json().users as { email: string }[]).some(u => u.email === AREA), 'listed in the dev login picker');
  });
  it('"all my stores" (no store param) and an explicit store outside the scope never show a store outside the AREA_HR scope', async () => {
    const m = (await app.inject({ method: 'GET', url: '/api/me', headers: as(AREA) })).json(); const mine = new Set<string>(m.stores);
    const all = (await app.inject({ method: 'GET', url: '/api/vacancies?include_filled=1', headers: as(AREA) })).json().rows as { store_code: string }[];
    assert.ok(all.length > 0 && all.every(r => mine.has(String(r.store_code).trim())), 'all-my-stores stays inside the scope');
    const outside = (await (await getPool()).request().query(`SELECT TOP 1 store_code FROM core.store WHERE is_active = 1 AND store_code NOT IN (${[...mine].map(x => `'${x}'`).join(',')}) AND EXISTS (SELECT 1 FROM core.manpower_budget b WHERE b.store_code = core.store.store_code) ORDER BY store_code`)).recordset[0].store_code.trim();
    for (const qs of [`store=${outside}`, `store=${outside}&include_filled=1`]) assert.equal(((await app.inject({ method: 'GET', url: `/api/vacancies?${qs}`, headers: as(AREA) })).json().rows as unknown[]).length, 0, qs);
    const k = (await app.inject({ url: '/api/kpi', headers: as(AREA) })).json();
    const bp = (await (await getPool()).request().query(`SELECT COALESCE(SUM(budget_hc), 0) n FROM core.manpower_budget WHERE store_code IN (${[...mine].map(x => `'${x}'`).join(',')})`)).recordset[0].n;
    assert.equal(k.budget_positions_total, bp, 'Budget positions are counted over the stores in scope only');
  });
  it('default (open only) list: open=1 returns no closed vacancy for ADMIN', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/vacancies?open=1', headers: as('admin@demo.local') });
    const rows = r.json().rows as { is_open: boolean }[]; assert.ok(rows.length > 0);
    assert.ok(rows.every(x => x.is_open === true));
  });
});

describe('ยกเลิกการแจ้ง (void a cycle reported by mistake)', () => {
  const ADMIN = 'admin.test@cpaxtra.co.th', TA = 'ta.test@cpaxtra.co.th', EXEC = 'exec.test@cpaxtra.co.th';
  const DEPT = 'Test Dept Void ' + uniq();
  const q = async (text: string, inputs: Record<string, unknown> = {}) => { const r = (await getPool()).request(); for (const [k, v] of Object.entries(inputs)) r.input(k, v as any); return (await r.query(text)).recordset; };
  const get = async (id: number) => (await app.inject({ url: `/api/vacancies/${id}`, headers: as(ADMIN) })).json();
  const kpi = async () => (await app.inject({ url: '/api/kpi', headers: as(ADMIN) })).json();
  const summary = async () => (await app.inject({ url: `/api/budget/summary?department=${encodeURIComponent(DEPT)}`, headers: as(ADMIN) })).json();
  const cycles = async (id: number) => (await app.inject({ url: `/api/vacancies/${id}/cycles`, headers: as(ADMIN) })).json().rows as any[];
  const voidIt = (who: string, id: number, payload: Record<string, unknown> = {}) => app.inject({ method: 'POST', url: `/api/vacancies/${id}/void`, headers: as(who), payload });
  const budget = async (level: string) => { const r = await app.inject({ method: 'POST', url: '/api/vacancies', headers: as(ADMIN), payload: { store_code: hrStore, department: DEPT, level, add_to_budget: true, budget_hc: 1, create_vacancy: false } }); assert.equal(r.statusCode, 201, r.body); };
  const report = (level: string, who = ADMIN, extra: Record<string, unknown> = {}) => app.inject({ method: 'POST', url: '/api/vacancies', headers: as(who), payload: { store_code: hrStore, department: DEPT, level, position_title: 'Void Test ' + level, ...INFO, ...extra } });
  const voidAudit = (id: number) => q(`SELECT action, role, user_email, acting_name, old_value, new_value, note FROM vm.audit_log WHERE vacancy_id = @id AND action = 'VOID'`, { id });
  const listRows = async (who: string, qs: string) => (await app.inject({ url: `/api/vacancies?include_filled=1&${qs}`, headers: as(who) })).json().rows as any[];

  it('HR voids an open cycle: no KPI / Budget summary / Vacancy Rate / aging / Time to Fill counts it; audit VOID; the group is "not vacant" again and can be reported again (cycle_no continues)', async () => {
    const level = 'Test Level V1 ' + uniq(); await budget(level);
    const s0 = await summary(); const k0 = await kpi(); const hrName = (await app.inject({ url: '/api/me', headers: as(hrEmail) })).json().name;
    const created = await report(level, ADMIN, { fulfillment_plan: 'External Recruit' }); assert.equal(created.statusCode, 201, created.body);
    const id = created.json().vacancy_id as number; assert.equal(created.json().cycle_no, 1);
    const k1 = await kpi(); assert.equal(k1.open, k0.open + 1); assert.equal(k1.total, k0.total + 1); assert.equal((await summary()).open_vacancy_hc, s0.open_vacancy_hc + 1);
    const res = await voidIt(hrEmail, id, { note: 'แจ้งผิดตำแหน่ง' }); assert.equal(res.statusCode, 200, res.body);
    assert.equal(res.json().cycle_no, 1); assert.equal(res.json().restored, 'filled');
    const k2 = await kpi(); const s2 = await summary();
    assert.equal(k2.open, k0.open, 'open count'); assert.equal(k2.total, k0.total, 'total'); assert.deepEqual(k2.aging, k0.aging, 'aging buckets'); assert.deepEqual(k2.pipeline, k0.pipeline, 'pipeline');
    assert.deepEqual(k2.time_to_fill, k0.time_to_fill, 'Time to Fill'); assert.deepEqual(k2.by_plan, k0.by_plan, 'plan summary'); assert.deepEqual(k2.workload, k0.workload, 'workload');
    assert.equal(s2.open_vacancy_hc, s0.open_vacancy_hc, 'Budget summary open HC'); assert.equal(s2.vacancy_rate, s0.vacancy_rate, 'Vacancy Rate'); assert.equal(s2.budget_hc, s0.budget_hc);
    const aud = await voidAudit(id); assert.equal(aud.length, 1);
    assert.equal(aud[0].role, 'HR_STORE'); assert.equal(aud[0].user_email, hrEmail); assert.equal(aud[0].acting_name, hrName); assert.equal(aud[0].note, 'แจ้งผิดตำแหน่ง');
    assert.ok(/External Recruit/.test(aud[0].old_value) && /Recruiting/.test(aud[0].old_value), aud[0].old_value); assert.ok(aud[0].new_value.includes(hrStore));
    const cy = await cycles(id); assert.equal(cy.length, 1); assert.ok(cy[0].voided_at && cy[0].voided_by === hrName && cy[0].void_note === 'แจ้งผิดตำแหน่ง');
    // the vacancy is gone from the list; its Budget group is a "not vacant" row again, with no closed vacancy to show
    const rows = await listRows(TA, `department=${encodeURIComponent(DEPT)}&store=${hrStore}`);
    assert.ok(!rows.some(r => r.vacancy_id === id), 'voided-only vacancy is not listed'); const filled = rows.find(r => r.level === level); assert.equal(filled?.row_type, 'filled'); assert.ok(!filled.closed_vacancy_id);
    assert.equal((await q(`SELECT COUNT(*) n FROM rpt.v_vacancy WHERE vacancy_id = @id`, { id }))[0].n, 0, 'report view skips it');
    assert.equal((await q(`SELECT vacancy_rows FROM rpt.v_budget_vs_vacancy WHERE store_code = @s AND department = @d AND level = @l`, { s: hrStore, d: DEPT, l: level }))[0].vacancy_rows, 0);
    // report again: same vacancy, next cycle number (the voided number is not reused)
    const again = await report(level, ADMIN, { fulfillment_plan: 'External Recruit' }); assert.equal(again.statusCode, 201, again.body);
    assert.equal(again.json().vacancy_id, id); assert.equal(again.json().cycle_no, 2); assert.equal(again.json().reopened, true);
    assert.deepEqual((await cycles(id)).map(c => [c.cycle_no, !!c.voided_at]), [[2, false], [1, true]]);
    assert.equal((await kpi()).open, k0.open + 1);
  });

  it('void of cycle 2+: back to closed as the previous cycle left it; the earlier cycle is not touched; next report is cycle 3', async () => {
    const level = 'Test Level V2 ' + uniq(); await budget(level);
    const id = (await report(level, ADMIN, { fulfillment_plan: 'External Recruit' })).json().vacancy_id as number;
    assert.equal((await app.inject({ method: 'PATCH', url: `/api/vacancies/${id}`, headers: as(TA), payload: { row_version: (await get(id)).row_version, changes: { recruitment_status: 'Closed' } } })).statusCode, 200);
    const before = (await cycles(id))[0]; const closedRow = await get(id); assert.equal(closedRow.is_open, false); assert.ok(before.closed_at);
    const k1 = await kpi();
    assert.equal((await app.inject({ method: 'POST', url: `/api/vacancies/${id}/reopen`, headers: as(ADMIN), payload: { ...INFO } })).statusCode, 201);
    assert.equal((await get(id)).cycle_no, 2); assert.equal((await get(id)).fulfillment_plan, null, 'a new cycle starts without plan');
    assert.equal((await voidIt(hrEmail, id)).statusCode, 200);
    const back = await get(id);
    assert.equal(back.is_open, false, 'closed again'); assert.equal(back.cycle_no, 1, 'current cycle is the earlier one'); assert.ok(back.cycle_closed_at);
    assert.equal(back.fulfillment_plan, 'External Recruit'); assert.equal(back.recruitment_status, 'Closed'); assert.equal(back.closed_on, closedRow.closed_on);
    const cy = await cycles(id); const c1 = cy.find(c => c.cycle_no === 1); const c2 = cy.find(c => c.cycle_no === 2);
    assert.deepEqual([c1.opened_at, c1.recruiting_started_at, c1.closed_at, c1.voided_at], [before.opened_at, before.recruiting_started_at, before.closed_at, null], 'cycle 1 untouched');
    assert.ok(c2.voided_at); assert.equal(c2.closed_at, null);
    const k2 = await kpi(); assert.equal(k2.open, k1.open); assert.equal(k2.total, k1.total); assert.deepEqual(k2.time_to_fill, k1.time_to_fill);
    assert.equal((await voidIt(hrEmail, id)).statusCode, 409, 'the cycle left now is closed');
    const third = await app.inject({ method: 'POST', url: `/api/vacancies/${id}/reopen`, headers: as(ADMIN), payload: { ...INFO } }); assert.equal(third.statusCode, 201, third.body);
    assert.equal(third.json().cycle_no, 3);
  });

  it('who may void: other store HR / EXEC 403; TA and ADMIN ok; closed cycle and a second void 409; note too long 422', async () => {
    const level = 'Test Level V3 ' + uniq(); await budget(level); await budget(level + 'b');
    const other = (await q(`SELECT hrm_email FROM core.store WHERE store_code = @s`, { s: otherStore }))[0].hrm_email as string;
    const id = (await report(level)).json().vacancy_id as number;
    assert.equal((await voidIt(other, id)).statusCode, 403, 'HR of another store'); assert.equal((await voidIt(EXEC, id)).statusCode, 403, 'EXEC');
    assert.equal((await voidIt(hrEmail, id, { note: 'x'.repeat(301) })).statusCode, 422);
    assert.equal((await voidIt(hrEmail, 2147483000)).statusCode, 404);
    assert.equal((await voidIt(TA, id)).statusCode, 200, 'TA'); assert.equal((await voidIt(TA, id)).statusCode, 409, 'second void'); assert.equal((await voidIt(ADMIN, id)).statusCode, 409);
    assert.equal((await voidIt(ADMIN, id)).json().message, 'รอบนี้ถูกยกเลิกการแจ้งไปแล้ว');
    const id2 = (await report(level + 'b', ADMIN, { fulfillment_plan: 'External Recruit' })).json().vacancy_id as number;
    assert.equal((await app.inject({ method: 'PATCH', url: `/api/vacancies/${id2}`, headers: as(TA), payload: { row_version: (await get(id2)).row_version, changes: { recruitment_status: 'Closed' } } })).statusCode, 200);
    const closed = await voidIt(hrEmail, id2); assert.equal(closed.statusCode, 409); assert.equal(closed.json().message, 'รอบนี้ปิดแล้ว ยกเลิกการแจ้งไม่ได้');
  });

  it('GET /api/admin/voids: HR / EXEC 403; TA and ADMIN see counts per store (90 days) and the latest list', async () => {
    const level = 'Test Level V4 ' + uniq(); await budget(level);
    const base = (await app.inject({ url: '/api/admin/voids', headers: as(TA) })); assert.equal(base.statusCode, 200);
    const n0 = (base.json().by_store as any[]).find(r => r.store_code === hrStore)?.count ?? 0;
    for (const who of [hrEmail, EXEC]) assert.equal((await app.inject({ url: '/api/admin/voids', headers: as(who) })).statusCode, 403, who);
    for (let i = 0; i < 2; i++) { const id = (await report(level)).json().vacancy_id as number; assert.equal((await voidIt(hrEmail, id, { note: `ทดสอบ ${i}` })).statusCode, 200); }
    for (const who of [TA, ADMIN]) {
      const r = (await app.inject({ url: '/api/admin/voids', headers: as(who) })).json();
      assert.equal(r.days, 90); assert.equal(r.by_store.find((x: any) => x.store_code === hrStore).count, n0 + 2, who);
      assert.equal(r.total, r.by_store.reduce((a: number, x: any) => a + x.count, 0)); assert.ok(r.recent.length >= 2 && r.recent[0].voided_by && r.recent[0].position_title);
    }
    const one = (await app.inject({ url: `/api/admin/voids?store=${hrStore}`, headers: as(TA) })).json(); assert.ok(one.recent.every((x: any) => x.store_code === hrStore));
  });
});

describe('is_test flag (V019): flagged cycles / audit rows are hidden from everybody but ADMIN; nothing is deleted', () => {
  const ADMIN = 'admin.test@cpaxtra.co.th', TA = 'ta.test@cpaxtra.co.th';
  const DEPT = 'Test Dept Flag ' + uniq();
  const q = async (text: string, inputs: Record<string, unknown> = {}) => { const r = (await getPool()).request(); for (const [k, v] of Object.entries(inputs)) r.input(k, v as any); return (await r.query(text)).recordset; };
  const budget = async (level: string) => { const r = await app.inject({ method: 'POST', url: '/api/vacancies', headers: as(ADMIN), payload: { store_code: hrStore, department: DEPT, level, add_to_budget: true, budget_hc: 1, create_vacancy: false } }); assert.equal(r.statusCode, 201, r.body); };
  const report = async (level: string) => { const r = await app.inject({ method: 'POST', url: '/api/vacancies', headers: as(ADMIN), payload: { store_code: hrStore, department: DEPT, level, position_title: 'Flag Test ' + level, fulfillment_plan: 'External Recruit', ...INFO } }); assert.equal(r.statusCode, 201, r.body); return r.json().vacancy_id as number; };
  const voidIt = (who: string, id: number) => app.inject({ method: 'POST', url: `/api/vacancies/${id}/void`, headers: as(who), payload: { note: 'ทดสอบ' } });
  const voids = async (who = TA) => (await app.inject({ url: '/api/admin/voids', headers: as(who) })).json();
  const cnt = (v: any) => (v.by_store as any[]).find(r => r.store_code === hrStore)?.count ?? 0;

  it('a flagged void is not counted in /api/admin/voids (total, per store, latest list); history hides it from non-ADMIN, ADMIN sees it flagged', async () => {
    const level = 'Test Level F1 ' + uniq(); await budget(level);
    const v0 = await voids(); const id = await report(level);
    assert.equal((await voidIt(hrEmail, id)).statusCode, 200);
    const v1 = await voids(); assert.equal(cnt(v1), cnt(v0) + 1); assert.equal(v1.total, v0.total + 1); assert.ok(v1.recent.some((r: any) => r.vacancy_id === id));
    await q(`UPDATE vm.vacancy_cycle SET is_test = 1 WHERE vacancy_id = @id; UPDATE vm.audit_log SET is_test = 1 WHERE vacancy_id = @id AND action = 'VOID'`, { id });
    for (const who of [TA, ADMIN]) { const v2 = await voids(who); assert.equal(cnt(v2), cnt(v0), `${who}: not counted`); assert.equal(v2.total, v0.total); assert.ok(!v2.recent.some((r: any) => r.vacancy_id === id), `${who}: not in the latest list`); }
    assert.equal((await voids(ADMIN)).days, 90);
    const cyc = async (who: string) => (await app.inject({ url: `/api/vacancies/${id}/cycles`, headers: as(who) })).json().rows as any[];
    const aud = async (who: string) => (await app.inject({ url: `/api/vacancies/${id}/audit`, headers: as(who) })).json().rows as any[];
    for (const who of [hrEmail, TA]) { assert.equal((await cyc(who)).length, 0, `${who}: no flagged cycle`); assert.ok((await aud(who)).every(a => !a.is_test) && !(await aud(who)).some(a => a.action === 'VOID'), `${who}: no flagged audit row`); }
    const ac = await cyc(ADMIN); assert.equal(ac.length, 1); assert.ok(ac[0].is_test && ac[0].voided_at); assert.ok((await aud(ADMIN)).some(a => a.action === 'VOID' && a.is_test), 'ADMIN sees the flagged VOID row');
    assert.equal((await q(`SELECT COUNT(*) n FROM vm.vacancy_cycle WHERE vacancy_id = @id`, { id }))[0].n, 1, 'nothing deleted');
    assert.equal((await q(`SELECT COUNT(*) n FROM vm.audit_log WHERE vacancy_id = @id AND action = 'VOID'`, { id }))[0].n, 1);
  });

  it('a flagged (not voided) open cycle counts nowhere: list, KPI, Budget summary, rpt views; clearing the flag brings it back', async () => {
    const level = 'Test Level F2 ' + uniq(); await budget(level);
    const sum = async () => (await app.inject({ url: `/api/budget/summary?department=${encodeURIComponent(DEPT)}`, headers: as(ADMIN) })).json();
    const k0 = (await app.inject({ url: '/api/kpi', headers: as(ADMIN) })).json(); const s0 = await sum();
    const id = await report(level);
    assert.equal((await app.inject({ url: '/api/kpi', headers: as(ADMIN) })).json().open, k0.open + 1);
    await q(`UPDATE vm.vacancy_cycle SET is_test = 1 WHERE vacancy_id = @id`, { id });
    const k1 = (await app.inject({ url: '/api/kpi', headers: as(ADMIN) })).json(); assert.equal(k1.open, k0.open); assert.equal(k1.total, k0.total); assert.deepEqual(k1.aging, k0.aging); assert.deepEqual(k1.time_to_fill, k0.time_to_fill);
    assert.equal((await sum()).open_vacancy_hc, s0.open_vacancy_hc);
    const rows = (await app.inject({ url: `/api/vacancies?include_filled=1&department=${encodeURIComponent(DEPT)}&store=${hrStore}`, headers: as(ADMIN) })).json().rows as any[]; assert.ok(!rows.some(r => r.vacancy_id === id));
    const ex = await app.inject({ url: `/api/vacancies/export.xlsx?department=${encodeURIComponent(DEPT)}&store=${hrStore}`, headers: as(ADMIN) }); assert.equal(ex.statusCode, 200);
    assert.equal((await q(`SELECT COUNT(*) n FROM rpt.v_vacancy WHERE vacancy_id = @id`, { id }))[0].n, 0);
    await q(`UPDATE vm.vacancy_cycle SET is_test = 0 WHERE vacancy_id = @id`, { id });
    assert.equal((await app.inject({ url: '/api/kpi', headers: as(ADMIN) })).json().open, k0.open + 1, 'back after un-flagging');
  });

  it('KPI: budget_positions_total = Budget HC of the stores in scope; Recruiter age card carries the cycle count it averages', async () => {
    const k = (await app.inject({ url: '/api/kpi', headers: as(TA) })).json();
    assert.equal(k.budget_positions_total, (await q(`SELECT COALESCE(SUM(budget_hc), 0) n FROM core.manpower_budget`))[0].n);
    const kh = (await app.inject({ url: '/api/kpi', headers: as(hrEmail) })).json();
    assert.equal(kh.budget_positions_total, (await q(`SELECT COALESCE(SUM(budget_hc), 0) n FROM core.manpower_budget WHERE store_code = @s`, { s: hrStore }))[0].n);
    for (const w of k.workload) { assert.ok(Number.isInteger(w.aging_n) && w.aging_n >= 0); assert.equal(w.avg_aging === null, w.aging_n === 0, `${w.recruiter}: avg is null exactly when no cycle was averaged`); }
  });
});

describe('list facets (?facets=1): TA quick-chip counts', () => {
  const TA = 'ta.test@cpaxtra.co.th', ADMIN = 'admin.test@cpaxtra.co.th';
  const get = async (who: string, qs: string) => (await app.inject({ url: `/api/vacancies?${qs}`, headers: as(who) })).json() as { rows: any[]; total: number; facets: { total: number; by_status: Record<string, number>; no_recruiter: number } };
  const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

  it('by_status adds up to total, equals the list of the same filters, and ignores its own (status) filter', async () => {
    for (const extra of ['', `store=${hrStore}`, 'level=Section%20Manager', 'q=a', 'open=1', `store=${hrStore}&open=0`]) {
      const base = await get(TA, `facets=1${extra ? `&${extra}` : ''}`);
      assert.ok(base.facets, extra);
      assert.equal(sum(base.facets.by_status), base.facets.total, `sum == total (${extra})`);
      assert.equal(base.facets.total, base.rows.length, `total == rows of the same filters (${extra})`);
      for (const [st, n] of Object.entries(base.facets.by_status)) {
        const one = await get(TA, `status=${encodeURIComponent(st)}${extra ? `&${extra}` : ''}`);
        assert.equal(one.rows.length, n, `status ${st} (${extra})`);
      }
      // a status filter does not change the facets (the chip shows what switching to another status would give)
      const withStatus = await get(TA, `facets=1&status=Recruiting${extra ? `&${extra}` : ''}`);
      assert.deepEqual(withStatus.facets, base.facets, `own filter ignored (${extra})`);
    }
  });

  it('no_recruiter == list recruiter=__none__&open=1 under the other filters; the recruiter / open filters themselves are ignored', async () => {
    for (const extra of ['', `store=${hrStore}`, 'level=Section%20Manager']) {
      const f = await get(TA, `facets=1${extra ? `&${extra}` : ''}`);
      const l = await get(TA, `recruiter=__none__&open=1${extra ? `&${extra}` : ''}`);
      assert.equal(f.facets.no_recruiter, l.rows.length, extra);
      const ignoring = await get(TA, `facets=1&recruiter=Someone&open=0${extra ? `&${extra}` : ''}`);
      assert.equal(ignoring.facets.no_recruiter, f.facets.no_recruiter, 'recruiter / open filters ignored');
    }
  });

  it('without ?facets=1 the answer is unchanged (no facets key); HR sees counts of its own store only', async () => {
    const plain = (await app.inject({ url: '/api/vacancies', headers: as(TA) })).json();
    assert.equal(plain.facets, undefined);
    const hr = await get(hrEmail, 'facets=1');
    assert.equal(hr.facets.total, hr.rows.length);
    assert.ok(hr.rows.every(r => String(r.store_code).trim() === hrStore));
    const other = await get(hrEmail, `facets=1&store=${otherStore}`);
    assert.equal(other.facets.total, 0, 'a store outside the scope is never counted');
    assert.equal(sum(other.facets.by_status), 0);
  });

  it('voided and is_test cycles are not counted; counts come back when the flag is cleared', async () => {
    const dept = 'Test Dept Facet ' + uniq();
    const v = await app.inject({ method: 'POST', url: '/api/vacancies', headers: as(ADMIN), payload: { store_code: hrStore, department: dept, level: 'Test Level', position_title: 'Facet Test', ...INFO } });
    assert.equal(v.statusCode, 201, v.body); const id = v.json().vacancy_id as number;
    const pool = await getPool(); const setFlag = (n: number) => pool.request().input('id', id).input('n', n).query(`UPDATE vm.vacancy_cycle SET is_test = @n WHERE vacancy_id = @id`);
    try {
      const withIt = (await get(TA, `facets=1&store=${hrStore}&q=Facet`)).facets;
      assert.equal(withIt.total, 1);
      await setFlag(1);
      const hidden = (await get(TA, `facets=1&store=${hrStore}&q=Facet`)).facets;
      assert.equal(hidden.total, 0, 'is_test cycle not counted'); assert.equal(sum(hidden.by_status), 0); assert.equal(hidden.no_recruiter, 0);
      await setFlag(0);
      assert.equal((await get(TA, `facets=1&store=${hrStore}&q=Facet`)).facets.total, 1);
      const vd = await app.inject({ method: 'POST', url: `/api/vacancies/${id}/void`, headers: as(ADMIN), payload: { note: 'facet test' } });
      assert.equal(vd.statusCode, 200, vd.body);
      assert.equal((await get(TA, `facets=1&store=${hrStore}&q=Facet`)).facets.total, 0, 'voided cycle not counted');
    } finally { await setFlag(0); }
  });
});

/**
 * Facet definitions (fixed):
 *  - by_status: ignores only `status`; recruiter, open and every other filter still apply.
 *  - no_recruiter: ignores status / recruiter / open, forces recruiter=__none__ + open=1; every other filter still applies.
 * The fixture is created here (own run-unique department, 2 stores in 2 regions, mixed statuses, one assigned recruiter, one closed position),
 * so the numbers never depend on demo data. The filter sets are asserted to give DIFFERENT numbers before they are used.
 */
describe('list facets: no_recruiter ignores the status chip; by_status keeps recruiter / open', () => {
  const ADMIN = 'admin.test@cpaxtra.co.th', TA = 'ta.test@cpaxtra.co.th';
  type F = { total: number; by_status: Record<string, number>; no_recruiter: number };
  const get = async (qs: string) => (await app.inject({ url: `/api/vacancies?${qs}`, headers: as(TA) })).json() as { rows: any[]; total: number; facets: F };
  const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
  const CHIP_STATUSES = ['__none__', 'Recruiting', 'Review CV', 'Interview', 'Hiring', 'Onboarding'];
  const tag = uniq(); const DEPT = `Test Dept NR ${tag}`; let A = '', B = '', regionA = '', recruiter = '';
  let sets: { name: string; qs: string; noRecruiter: number; mixed: boolean }[] = [];

  const open = async (store: string, level: string, title: string, plan?: string, status?: string) => {
    const r = await app.inject({ method: 'POST', url: '/api/vacancies', headers: as(ADMIN), payload: { store_code: store, department: DEPT, level, position_title: title, ...INFO } });
    assert.equal(r.statusCode, 201, r.body); const id = r.json().vacancy_id as number;
    const patch = async (who: string, changes: Record<string, unknown>) => {
      const row = (await app.inject({ url: `/api/vacancies/${id}`, headers: as(ADMIN) })).json();
      const res = await app.inject({ method: 'PATCH', url: `/api/vacancies/${id}`, headers: as(who), payload: { acting_name: 'Test User', row_version: row.row_version, changes } });
      assert.equal(res.statusCode, 200, res.body);
    };
    if (plan) await patch(ADMIN, { fulfillment_plan: plan });
    if (status) await patch(TA, { recruitment_status: status });
    return { id, patch };
  };

  before(async () => {
    recruiter = 'Facet Recruiter ' + tag; await ensureRecruiter(recruiter);
    const st = (await (await getPool()).request().query(`SELECT store_code, regional_group FROM core.store WHERE regional_group IS NOT NULL ORDER BY store_code`)).recordset;
    const a = st[0]; const b = st.find(x => x.regional_group !== a.regional_group); assert.ok(b, 'needs two stores in two regions');
    A = String(a.store_code).trim(); B = String(b.store_code).trim(); regionA = a.regional_group;
    const E = 'External Recruit';
    // store A (region A): 4 open, no recruiter, statuses none / Recruiting / Review CV / Interview
    await open(A, 'Test Level 1', `Alpha ${tag}`);
    await open(A, 'Test Level 2', `Alpha ${tag}`, E, 'Recruiting');
    await open(A, 'Test Level 3', `Alpha ${tag}`, E, 'Review CV');
    await open(A, 'Test Level 4', `Alpha ${tag}`, E, 'Interview');
    // store A: one open WITH a recruiter, one closed without recruiter (both leave no_recruiter alone, but change by_status under recruiter / open)
    const withRec = await open(A, 'Test Level 5', `Alpha ${tag}`, E, 'Recruiting'); await withRec.patch(TA, { recruiter });
    await open(A, 'Test Level 6', `Alpha ${tag}`, E, 'Recruiting').then(v => v.patch(TA, { recruitment_status: 'Closed' }));
    // store B (another region): 2 open, no recruiter
    await open(B, 'Test Level 7', `Beta ${tag}`, E, 'Hiring');
    await open(B, 'Test Level 8', `Beta ${tag}`, E, 'Onboarding');
    sets = [
      { name: 'department only (A + B)', qs: `q=${encodeURIComponent(DEPT)}`, noRecruiter: 6, mixed: true },
      { name: 'store A', qs: `q=${encodeURIComponent(DEPT)}&store=${A}`, noRecruiter: 4, mixed: true },
      { name: 'store B', qs: `q=${encodeURIComponent(DEPT)}&store=${B}`, noRecruiter: 2, mixed: false },
      { name: 'search "Alpha"', qs: `q=${encodeURIComponent('Alpha ' + tag)}`, noRecruiter: 4, mixed: true },
      { name: 'region of A + level 2', qs: `q=${encodeURIComponent(DEPT)}&region=${encodeURIComponent(regionA)}&level=${encodeURIComponent('Test Level 2')}`, noRecruiter: 1, mixed: false },
    ];
  });

  it('fixture: the filter sets give DIFFERENT no_recruiter numbers (so the other filters are shown to matter)', async () => {
    const got: number[] = [];
    for (const s of sets) {
      const l = await get(`recruiter=__none__&open=1&${s.qs}`);
      assert.equal(l.rows.length, s.noRecruiter, `${s.name}: fixture number`); got.push(l.rows.length);
      assert.ok(l.rows.every(r => !r.recruiter && r.is_open), `${s.name}: only open positions without a Recruiter`);
    }
    assert.ok(got[0] > got[1] && got[1] > got[2], `all / store A / store B differ: ${got.slice(0, 3)}`);
    assert.notEqual(got[0], got[3], 'search changes the number');
    assert.ok(new Set(got).size >= 4, `at least 4 distinct values: ${got}`);
    // the two regions really differ
    assert.ok((await get(`q=${encodeURIComponent(DEPT)}&region=${encodeURIComponent(regionA)}`)).rows.length < (await get(`q=${encodeURIComponent(DEPT)}`)).rows.length, 'region filter narrows');
  });

  it('no_recruiter is the same for every status the chips use (and with no status), and equals the list recruiter=__none__&open=1 without status', async () => {
    for (const s of sets) {
      const base = await get(`facets=1&${s.qs}`);
      assert.equal(base.facets.no_recruiter, s.noRecruiter, `${s.name}: no status`);
      for (const st of CHIP_STATUSES) {
        const g = await get(`facets=1&${s.qs}&status=${encodeURIComponent(st)}`);
        assert.equal(g.facets.no_recruiter, base.facets.no_recruiter, `${s.name}: status=${st} must not change No Recruiter`);
      }
      assert.equal((await get(`facets=1&${s.qs}&status=`)).facets.no_recruiter, base.facets.no_recruiter, `${s.name}: status filter removed again`);
      const list = await get(`${s.qs}&recruiter=__none__&open=1`);
      assert.equal(base.facets.no_recruiter, list.rows.length, `${s.name}: == list rows (recruiter=__none__, open=1, no status)`);
      // recruiter / open sent by the user are ignored (definition), alone and together with a status
      for (const extra of ['recruiter=Someone', 'recruiter=__none__', `recruiter=${encodeURIComponent(recruiter)}`, 'open=0', 'open=1', 'recruiter=Someone&open=0', `recruiter=${encodeURIComponent(recruiter)}&open=0&status=Recruiting`]) {
        assert.equal((await get(`facets=1&${s.qs}&${extra}`)).facets.no_recruiter, base.facets.no_recruiter, `${s.name}: ${extra} ignored`);
      }
    }
  });

  it('by_status: sums to total, ignores only status, still uses recruiter / open, equals the list per status', async () => {
    for (const s of sets) {
      const base = await get(`facets=1&${s.qs}`); const fb = base.facets;
      assert.equal(sum(fb.by_status), fb.total, `${s.name}: sum == total`);
      assert.equal(fb.total, base.rows.length, `${s.name}: total == rows of the same filters`);
      for (const st of [...CHIP_STATUSES, 'Closed']) {
        const g = (await get(`facets=1&${s.qs}&status=${encodeURIComponent(st)}`)).facets;
        assert.deepEqual(g.by_status, fb.by_status, `${s.name}: by_status does not change with status=${st}`); assert.equal(g.total, fb.total);
      }
      for (const [st, n] of Object.entries(fb.by_status)) assert.equal((await get(`${s.qs}&status=${encodeURIComponent(st)}`)).rows.length, n, `${s.name}: list of ${st}`);
      for (const extra of ['recruiter=__none__', 'open=1', 'recruiter=__none__&open=1']) {
        const g = (await get(`facets=1&${s.qs}&${extra}`)).facets; const l = await get(`${s.qs}&${extra}`);
        assert.equal(sum(g.by_status), g.total, `${s.name}: ${extra}: sum == total`); assert.equal(g.total, l.rows.length, `${s.name}: ${extra}: total == list`);
        for (const [st, n] of Object.entries(g.by_status)) assert.equal((await get(`${s.qs}&${extra}&status=${encodeURIComponent(st)}`)).rows.length, n, `${s.name}: ${extra}: list of ${st}`);
        if (s.mixed) assert.notDeepEqual(g.by_status, fb.by_status, `${s.name}: by_status must change with ${extra} (recruiter / open still apply)`);
      }
    }
  });

  it('other filters change both facets as expected (store, region, level, search)', async () => {
    const all = (await get(`facets=1&${sets[0].qs}`)).facets, a = (await get(`facets=1&${sets[1].qs}`)).facets, b = (await get(`facets=1&${sets[2].qs}`)).facets, alpha = (await get(`facets=1&${sets[3].qs}`)).facets;
    assert.equal(all.total, 8); assert.equal(a.total, 6); assert.equal(b.total, 2); assert.equal(alpha.total, 6);
    assert.deepEqual([all.no_recruiter, a.no_recruiter, b.no_recruiter, alpha.no_recruiter], [6, 4, 2, 4]);
    assert.equal(all.total, a.total + b.total); assert.deepEqual(b.by_status, { Hiring: 1, Onboarding: 1 });
    const narrow = (await get(`facets=1&${sets[4].qs}`)).facets;
    assert.equal(narrow.no_recruiter, 1); assert.equal(narrow.total, 1);
  });
});

describe('error_details[]: every errors[] response carries the same problems as { code, field?, params? } (old errors[] / message / status unchanged)', () => {
  const ADMIN = 'admin.test@cpaxtra.co.th', TA = 'ta.test@cpaxtra.co.th', EXEC = 'exec.test@cpaxtra.co.th';
  const q = async (text: string, inputs: Record<string, unknown> = {}) => { const r = (await getPool()).request(); for (const [k, v] of Object.entries(inputs)) r.input(k, v as any); return (await r.query(text)).recordset; };
  const dept = 'Test Dept ErrDetails ' + uniq();
  const made: number[] = [];
  const send = (method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, who: string, payload?: Record<string, unknown>) => app.inject({ method, url, headers: as(who), ...(payload ? { payload: { acting_name: 'Test User', ...payload } } : {}) });
  const post = (who: string, payload: Record<string, unknown>) => send('POST', '/api/vacancies', who, { store_code: hrStore, ...INFO, ...payload });
  const mk = async (who: string, payload: Record<string, unknown>) => { const r = await post(who, payload); if (r.statusCode === 201 && r.json().vacancy_id) made.push(r.json().vacancy_id); return r; };
  const cleanup = async () => {
    if (made.length) { const ids = made.map(Number).join(','); await q(`DELETE FROM vm.vacancy_comment WHERE vacancy_id IN (${ids}); DELETE FROM vm.vacancy_cycle WHERE vacancy_id IN (${ids}); DELETE FROM vm.audit_log WHERE vacancy_id IN (${ids}); DELETE FROM vm.vacancy WHERE vacancy_id IN (${ids});`); made.length = 0; }
    await q(`DELETE FROM core.manpower_budget WHERE department = @d`, { d: dept }); await q(`DELETE FROM vm.audit_log WHERE action = 'BUDGET' AND note LIKE N'%' + @d + N'%'`, { d: dept });
  };
  after(cleanup);
  const codes = (r: { json(): any }) => (r.json().error_details as { code: string; field?: string }[]).map(d => d.code);

  // each case: a request that must be refused, with the status it had before error_details existed
  const cases: { name: string; status: number; run: () => Promise<{ statusCode: number; json(): any }>; code: string; field?: string }[] = [];
  const add = (name: string, status: number, code: string, field: string | undefined, run: () => Promise<any>) => cases.push({ name, status, code, field, run });

  add('POST: department missing', 422, 'field_required', 'department', () => post(ADMIN, { level: 'L', add_to_budget: true, budget_hc: 1, create_vacancy: false }));
  add('POST: nothing selected', 422, 'pick_one', 'create_vacancy', () => post(ADMIN, { department: dept, level: 'Admin Added', create_vacancy: false }));
  add('POST: budget_hc 0', 422, 'int_out_of_range', 'budget_hc', () => post(ADMIN, { department: dept, level: 'Admin Added', add_to_budget: true, budget_hc: 0, create_vacancy: false }));
  add('POST: budget_hc 1000', 422, 'int_out_of_range', 'budget_hc', () => post(ADMIN, { department: dept, level: 'Admin Added', add_to_budget: true, budget_hc: 1000, create_vacancy: false }));
  // the position fields are all given, so the first problem is the one under test (field_required would otherwise come first: cleanFields errors, then the required fields, then the opening facts)
  add('POST: bad date', 422, 'date_invalid', 'requested_start_date', () => post(ADMIN, { department: dept, level: 'Admin Added', position_title: 'Err Date ' + uniq(), requested_start_date: '31/02/2026' }));
  // store_not_found is only checked when the position is added to the Budget (add_to_budget) — see the addBudget branch of POST /api/vacancies
  add('POST: unknown store (add to Budget)', 422, 'store_not_found', 'store_code', () => post(ADMIN, { department: dept, level: 'Admin Added', store_code: 'ZZZ', add_to_budget: true, budget_hc: 1, create_vacancy: false }));
  add('POST: HR outside the Budget', 422, 'out_of_budget', undefined, () => post(hrEmail, { department: 'Test Dept Nowhere ' + uniq(), level: 'Nowhere', position_title: 'Nowhere' }));
  // POST /api/vacancies ignores `recruiter` (cleanFields only takes CORE_FIELDS + HR_FIELDS there); the Recruiter is set by PATCH (ADMIN / TA edit it), so the unknown name is tested on PATCH
  add('PATCH: recruiter not in the list', 422, 'recruiter_unknown', 'recruiter', async () => {
    const v = await mk(ADMIN, { department: dept, level: 'Err Level', position_title: 'Err Recruiter ' + uniq() }); assert.equal(v.statusCode, 201, v.body);
    const id = v.json().vacancy_id; const cur = (await app.inject({ url: `/api/vacancies/${id}`, headers: as(ADMIN) })).json();
    return send('PATCH', `/api/vacancies/${id}`, ADMIN, { row_version: cur.row_version, changes: { recruiter: 'No Such Recruiter ' + uniq() } });
  });
  add('POST: TA is forbidden', 403, 'forbidden', undefined, () => post(TA, { department: dept, level: 'Admin Added' }));
  add('POST: HR sends an ADMIN-only flag', 403, 'forbidden', undefined, () => post(hrEmail, { department: dept, level: 'Admin Added', add_to_budget: true, budget_hc: 1 }));
  add('PATCH: not found', 404, 'not_found', undefined, () => /* the vacancy lookup (404) comes before the row_version checks in PATCH, but the value is well-formed anyway */ send('PATCH', '/api/vacancies/2147483646', ADMIN, { row_version: '1', changes: { note: 'x' } }));
  add('PUT owners: department empty', 422, 'invalid_value', 'department', () => send('PUT', '/api/admin/owners', ADMIN, { department: '', recruiter: '' }));
  add('PUT owners: recruiter unknown', 422, 'recruiter_unknown', 'recruiter', () => send('PUT', '/api/admin/owners', ADMIN, { department: dept, recruiter: 'No Such Recruiter ' + uniq() }));
  add('PUT owners: HR forbidden', 403, 'forbidden', undefined, () => send('PUT', '/api/admin/owners', hrEmail, { department: dept, recruiter: '' }));
  // textFault runs for any string (an empty one is too short); only a missing / non-string display_name is field_required
  add('POST recruiters: display_name empty string', 422, 'text_too_short', 'display_name', () => send('POST', '/api/admin/recruiters', ADMIN, { display_name: '' }));
  add('POST recruiters: display_name missing', 422, 'field_required', 'display_name', () => send('POST', '/api/admin/recruiters', ADMIN, {}));
  add('POST recruiters: display_name not a string', 422, 'field_required', 'display_name', () => send('POST', '/api/admin/recruiters', ADMIN, { display_name: 123 }));
  add('POST recruiters: bad e-mail', 422, 'email_invalid', 'email', () => send('POST', '/api/admin/recruiters', ADMIN, { display_name: 'Err Details Name', email: 'not-an-email' }));
  add('POST recruiters: EXEC forbidden', 403, 'forbidden', undefined, () => send('POST', '/api/admin/recruiters', EXEC, { display_name: 'Err Details Name' }));
  add('DELETE recruiter: not found', 404, 'not_found', undefined, () => send('DELETE', '/api/admin/recruiters/2147483646', ADMIN));

  for (const c of cases) it(`${c.name} -> ${c.status}, first detail ${c.code}${c.field ? ' on ' + c.field : ''}`, async () => {
    const r = await c.run(); assert.equal(r.statusCode, c.status, r.statusCode + ' ' + JSON.stringify(r.json()));
    const j = r.json(); const d = j.error_details as { code: string; field?: string }[];
    assert.ok(Array.isArray(d) && d.length >= 1, 'error_details present: ' + JSON.stringify(j));
    if (Array.isArray(j.errors)) assert.equal(d.length, j.errors.length, 'same length as errors[]');
    assert.equal(d[0].code, c.code); if (c.field) assert.equal(d[0].field, c.field);
    assert.ok(typeof j.error === 'string', 'old `error` key kept');
    for (const x of d) { assert.ok(/^[a-z_]+$/.test(x.code)); assert.ok(!JSON.stringify(x.params ?? {}).match(/SELECT|dbo\.|vm\.|core\./i), 'params hold no SQL / internal names'); for (const v of Object.values(x.params ?? {})) assert.ok(typeof v === 'number' || String(v).length <= 60); }
  });

  it('several problems at once: error_details has the same length and order as errors[]', async () => {
    const r = await post(ADMIN, { department: '', level: '', vacancy_reason: '', incumbent_effective_date: 'x', requested_start_date: 'y', add_to_budget: true, budget_hc: 5000 });
    assert.equal(r.statusCode, 422); const j = r.json(); assert.ok(j.errors.length >= 3, JSON.stringify(j));
    assert.equal(j.error_details.length, j.errors.length); assert.equal(j.error, 'validation');
    assert.ok(j.errors.every((m: unknown) => typeof m === 'string' && m.length > 0));
  });

  it('PATCH: 409 conflict / 422 / 403 forbidden_fields all carry details; message and status as before', async () => {
    await cleanup();
    await q(`INSERT INTO core.manpower_budget (store_code, department, level, budget_hc, budget_phase, updated_by) VALUES (@s, @d, N'Err Level', 3, 'Test', N'test')`, { s: hrStore, d: dept });
    const v = await mk(hrEmail, { department: dept, level: 'Err Level', position_title: 'Err Details Position' }); assert.equal(v.statusCode, 201, v.body);
    const id = v.json().vacancy_id; const cur = (await app.inject({ url: `/api/vacancies/${id}`, headers: as(hrEmail) })).json();
    // stale row_version -> 409 conflict (+ current), message unchanged
    // a well-formed (/^\d{1,19}$/) but wrong row_version: the real one + 1. (A malformed value would be 400 row_version_required, checked before the compare.)
    const staleRv = (BigInt(cur.row_version) + 1n).toString();
    assert.notEqual(staleRv, cur.row_version); assert.match(staleRv, /^\d{1,19}$/);
    const stale = await send('PATCH', `/api/vacancies/${id}`, hrEmail, { row_version: staleRv, changes: { fulfillment_plan: 'External Recruit' } });
    assert.equal(stale.statusCode, 409); assert.equal(stale.json().message, 'มีคนแก้ไขแถวนี้ไปแล้ว'); assert.deepEqual(codes(stale), ['conflict']); assert.ok(stale.json().current);
    // a field HR may not edit -> 403 forbidden_fields with one field_not_allowed per field
    const denied = await send('PATCH', `/api/vacancies/${id}`, hrEmail, { row_version: cur.row_version, changes: { store_code: otherStore, department: 'x' } });
    assert.equal(denied.statusCode, 403); assert.equal(denied.json().error, 'forbidden_fields');
    assert.deepEqual(denied.json().fields.sort(), ['department', 'store_code']); assert.equal(denied.json().error_details.length, denied.json().fields.length); assert.ok(denied.json().error_details.every((d: any) => d.code === 'field_not_allowed' && typeof d.field === 'string'));
    // Hold needs a Note (PATCH): a too-long Note keeps its own code with { plan } (the note is only checked for Hold and Promote / Transfer Done)
    const longNote = await send('PATCH', `/api/vacancies/${id}`, hrEmail, { row_version: cur.row_version, changes: { fulfillment_plan: 'Hold' }, note: 'a valid note '.repeat(200) });
    assert.equal(longNote.statusCode, 422); assert.equal(longNote.json().errors.length, longNote.json().error_details.length);
    assert.deepEqual(longNote.json().error_details, [{ code: 'text_too_long', field: 'note', params: { max: 1800, plan: 'Hold' } }]);
    const shortNote = await send('PATCH', `/api/vacancies/${id}`, hrEmail, { row_version: cur.row_version, changes: { fulfillment_plan: 'Hold' }, note: 'a' });
    assert.equal(shortNote.statusCode, 422); assert.deepEqual(shortNote.json().error_details, [{ code: 'text_too_short', field: 'note', params: { min: 2, plan: 'Hold' } }]);
    const noNote = await send('PATCH', `/api/vacancies/${id}`, hrEmail, { row_version: cur.row_version, changes: { fulfillment_plan: 'Hold' } });
    assert.equal(noNote.statusCode, 422); assert.deepEqual(noNote.json().error_details, [{ code: 'note_required', field: 'note', params: { plan: 'Hold' } }]);
    // Internal Promote with a long Note: the code never checks a Note for this change (only Hold and Done read it), so it is accepted (200) and carries no error_details
    const promote = await send('PATCH', `/api/vacancies/${id}`, hrEmail, { row_version: cur.row_version, changes: { fulfillment_plan: 'Internal Promote' }, note: 'a valid note '.repeat(200) });
    assert.equal(promote.statusCode, 200, promote.body); assert.ok(!('error_details' in promote.json()));
  });

  it('reopen while the cycle is open -> 409 cycle_open; void: forbidden (EXEC) / cycle_closed / already_voided / note too long', async () => {
    await cleanup();
    await q(`INSERT INTO core.manpower_budget (store_code, department, level, budget_hc, budget_phase, updated_by) VALUES (@s, @d, N'Err Level', 3, 'Test', N'test')`, { s: hrStore, d: dept });
    const v = await mk(ADMIN, { department: dept, level: 'Err Level', position_title: 'Err Void Position' }); assert.equal(v.statusCode, 201, v.body);
    const id = v.json().vacancy_id;
    const reopen = await send('POST', `/api/vacancies/${id}/reopen`, ADMIN, { ...INFO });
    assert.equal(reopen.statusCode, 409); assert.deepEqual(codes(reopen), ['cycle_open']); assert.equal(reopen.json().error, 'cycle_open');
    // canVoid = HR_STORE / AREA_HR / TA / ADMIN, so TA may void (200); EXEC is read-only and is refused by the role check (before any store or cycle check)
    const forb = await send('POST', `/api/vacancies/${id}/void`, EXEC, { note: 'because' });
    assert.equal(forb.statusCode, 403); assert.deepEqual(forb.json(), { error: 'forbidden', message: VOID_MSG.forbidden, error_details: [{ code: 'forbidden' }] });
    // nothing was voided: the cycle is still open and not voided, and ADMIN can still void it below
    const after = (await app.inject({ url: `/api/vacancies/${id}/cycles`, headers: as(ADMIN) })).json().rows as { voided_at: string | null; closed_at: string | null }[];
    assert.ok(after.length >= 1 && after.every(c => !c.voided_at && !c.closed_at), JSON.stringify(after));
    assert.equal((await app.inject({ url: `/api/vacancies/${id}`, headers: as(ADMIN) })).json().is_open, true);
    const tooLong = await send('POST', `/api/vacancies/${id}/void`, ADMIN, { note: 'x'.repeat(301) }); assert.equal(tooLong.statusCode, 422); assert.deepEqual(tooLong.json().error_details, [{ code: 'text_too_long', field: 'note', params: { max: 300 } }]);
    const ok = await send('POST', `/api/vacancies/${id}/void`, ADMIN, { note: 'created by mistake' }); assert.equal(ok.statusCode, 200, ok.body);
    const again = await send('POST', `/api/vacancies/${id}/void`, ADMIN, { note: 'again' }); assert.equal(again.statusCode, 409); assert.deepEqual(codes(again), ['already_voided']); assert.equal(again.json().error, 'already_voided');
    // exact shape (void route sends { error, message } only; the onSend hook adds error_details from `error`; there is no errors[])
    assert.deepEqual(again.json(), { error: 'already_voided', message: VOID_MSG.already, error_details: [{ code: 'already_voided' }] });
    // cycle_closed: a position that closed by itself (Internal Promote -> Promote Done with a past effective date) cannot be cancelled
    const v2 = await mk(ADMIN, { department: dept, level: 'Err Level', position_title: 'Err Closed Position' }); assert.equal(v2.statusCode, 201, v2.body);
    const id2 = v2.json().vacancy_id; const rv = async () => (await app.inject({ url: `/api/vacancies/${id2}`, headers: as(hrEmail) })).json().row_version as string;
    assert.equal((await send('PATCH', `/api/vacancies/${id2}`, hrEmail, { row_version: await rv(), changes: { fulfillment_plan: 'Internal Promote' } })).statusCode, 200);
    const closeIt = await send('PATCH', `/api/vacancies/${id2}`, hrEmail, { row_version: await rv(), changes: { recruitment_status: 'Promote Done' }, note: 'อนุมัติแล้ว ทดสอบ', effective_date: '2000-01-01' });
    assert.equal(closeIt.statusCode, 200, closeIt.body);
    const closed = await send('POST', `/api/vacancies/${id2}/void`, ADMIN, { note: 'too late' });
    assert.equal(closed.statusCode, 409); assert.deepEqual(closed.json(), { error: 'cycle_closed', message: VOID_MSG.closed, error_details: [{ code: 'cycle_closed' }] });
  });

  it('comments: empty / too long note -> 422 with details; TA role may not comment on others is unchanged', async () => {
    await cleanup();
    await q(`INSERT INTO core.manpower_budget (store_code, department, level, budget_hc, budget_phase, updated_by) VALUES (@s, @d, N'Err Level', 3, 'Test', N'test')`, { s: hrStore, d: dept });
    const v = await mk(ADMIN, { department: dept, level: 'Err Level', position_title: 'Err Comment Position' }); const id = v.json().vacancy_id;
    const empty = await send('POST', `/api/vacancies/${id}/comments`, ADMIN, { body: '' }); assert.equal(empty.statusCode, 422); assert.equal(empty.json().errors.length, empty.json().error_details.length); assert.equal(empty.json().error_details[0].field, 'note');
    const long = await send('POST', `/api/vacancies/${id}/comments`, ADMIN, { body: 'a valid note '.repeat(200) }); assert.equal(long.statusCode, 422); assert.deepEqual(codes(long), ['text_too_long']);
  });

  it('403 / 404 without errors[]: the onSend hook adds the matching generic code; successes and unknown codes are left alone', async () => {
    const nf = await app.inject({ url: '/api/vacancies/2147483646', headers: as(ADMIN) }); assert.equal(nf.statusCode, 404); assert.deepEqual(nf.json(), { error: 'not_found', error_details: [{ code: 'not_found' }] });
    const ok = await app.inject({ url: '/api/me', headers: as(ADMIN) }); assert.equal(ok.statusCode, 200); assert.ok(!('error_details' in ok.json()));
  });
});
