// Integration test: needs SQL Server + migrated + seeded DB (CI provides). AUTH_MODE=dev.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyInstance } from 'fastify';
import { createApp } from '../src/app.js';
import { closePool, getPool } from '../src/db.js';

let app: FastifyInstance; let hrEmail = ''; let hrStore = ''; let otherStore = '';
const as = (u: string) => ({ 'x-dev-user': u });

before(async () => {
  app = await createApp();
  const r = await (await getPool()).request().query(`SELECT TOP 2 s.store_code, s.hrm_email FROM core.store s WHERE EXISTS (SELECT 1 FROM vm.vacancy v WHERE v.store_code = s.store_code) AND s.hrm_email IS NOT NULL ORDER BY s.store_code`);
  hrStore = r.recordset[0].store_code.trim(); hrEmail = r.recordset[0].hrm_email; otherStore = r.recordset[1].store_code.trim();
  await (await getPool()).request().input('e', 'admin.test@cpaxtra.co.th').query(`IF NOT EXISTS (SELECT 1 FROM core.app_user WHERE email=@e) INSERT INTO core.app_user (email, display_name, role) VALUES (@e, 'Admin Test', 'ADMIN')`);
  await (await getPool()).request().input('e', 'exec.test@cpaxtra.co.th').query(`IF NOT EXISTS (SELECT 1 FROM core.app_user WHERE email=@e) INSERT INTO core.app_user (email, display_name, role) VALUES (@e, 'EXEC Test', 'EXEC')`);
  await (await getPool()).request().input('e', 'ta.test@cpaxtra.co.th').query(`IF NOT EXISTS (SELECT 1 FROM core.app_user WHERE email=@e) INSERT INTO core.app_user (email, display_name, role) VALUES (@e, 'TA Test', 'TA')`);
});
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
    const ok = await app.inject({ method: 'PATCH', url: `/api/vacancies/${r.vacancy_id}`, headers: as(hrEmail), payload: { acting_name: 'Test HR', row_version: r.row_version, changes: { fulfillment_plan: r.fulfillment_plan === 'Hold' ? 'External Recruit' : 'Hold' } } });
    assert.equal(ok.statusCode, 200, ok.body);
    const stale = await app.inject({ method: 'PATCH', url: `/api/vacancies/${r.vacancy_id}`, headers: as(hrEmail), payload: { acting_name: 'Test HR', row_version: r.row_version, changes: { fulfillment_plan: 'Hold' } } });
    assert.equal(stale.statusCode, 409, stale.body);
  });
  it('missing acting_name -> 400', async () => {
    const r = ((await app.inject({ url: '/api/vacancies', headers: as(hrEmail) })).json().rows as any[])[0];
    const res = await app.inject({ method: 'PATCH', url: `/api/vacancies/${r.vacancy_id}`, headers: as(hrEmail), payload: { row_version: r.row_version, changes: { fulfillment_plan: 'Hold' } } });
    assert.equal(res.statusCode, 400);
  });
  it('TA sets recruitment status -> change date recorded', async () => {
    const r = ((await app.inject({ url: '/api/vacancies', headers: as('ta.test@cpaxtra.co.th') })).json().rows as any[])[0];
    const res = await app.inject({ method: 'PATCH', url: `/api/vacancies/${r.vacancy_id}`, headers: as('ta.test@cpaxtra.co.th'), payload: { acting_name: 'Test TA', row_version: r.row_version, changes: { recruitment_status: r.recruitment_status === 'Interview' ? 'Hiring' : 'Interview' } } });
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
    const pool = await getPool();
    const dept = (await pool.request().query(`SELECT TOP 1 department FROM vm.vacancy WHERE queue_group <> 'CLOSED' AND (recruiter IS NULL OR recruiter = N'') GROUP BY department ORDER BY COUNT(*) DESC`)).recordset[0]?.department;
    assert.ok(dept, 'seed has open vacancies without recruiter');
    assert.equal((await app.inject({ url: '/api/admin/owners', headers: as(hrEmail) })).statusCode, 403);
    assert.equal((await app.inject({ method: 'PUT', url: '/api/admin/owners', headers: as('ta.test@cpaxtra.co.th'), payload: { acting_name: 'Test TA', department: dept, recruiter: 'X' } })).statusCode, 403);
    assert.equal((await app.inject({ method: 'PUT', url: '/api/admin/owners', headers: as('admin.test@cpaxtra.co.th'), payload: { department: dept, recruiter: 'X' } })).statusCode, 400);
    await pool.request().input('d', dept).query(`UPDATE TOP (1) vm.vacancy SET recruiter = N'Existing Owner' WHERE department = @d AND queue_group <> 'CLOSED' AND (recruiter IS NULL OR recruiter = N'')`);
    const res = await app.inject({ method: 'PUT', url: '/api/admin/owners', headers: as('admin.test@cpaxtra.co.th'), payload: { acting_name: 'Test Admin', department: dept, recruiter: 'Owner Test' } });
    assert.equal(res.statusCode, 200, res.body); assert.ok(res.json().filled >= 1);
    const left = (await pool.request().input('d', dept).query(`SELECT COUNT(*) n FROM vm.vacancy WHERE department = @d AND queue_group <> 'CLOSED' AND (recruiter IS NULL OR recruiter = N'')`)).recordset[0].n;
    assert.equal(left, 0);
    assert.ok((await pool.request().input('d', dept).query(`SELECT 1 x FROM vm.vacancy WHERE department = @d AND recruiter = N'Existing Owner'`)).recordset.length >= 1, 'existing recruiter kept');
    const list = (await app.inject({ url: '/api/admin/owners', headers: as('admin.test@cpaxtra.co.th') })).json().rows as any[];
    assert.equal(list.find(x => x.department === dept).recruiter, 'Owner Test');
  });
  it('note without acting_name -> 400', async () => {
    const r = ((await app.inject({ url: '/api/vacancies', headers: as('ta.test@cpaxtra.co.th') })).json().rows as any[])[0];
    assert.equal((await app.inject({ method: 'POST', url: `/api/vacancies/${r.vacancy_id}/comments`, headers: as('ta.test@cpaxtra.co.th'), payload: { body: 'x' } })).statusCode, 400);
  });
});
