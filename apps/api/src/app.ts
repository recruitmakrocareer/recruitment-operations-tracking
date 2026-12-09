import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { authenticate } from './auth.js';
import { config } from './config.js';
import { getPool, sql } from './db.js';
import { publish, subscribe } from './realtime.js';
import {
  CORE_FIELDS, DATE_FIELDS, HR_FIELDS, INTERNAL_PLANS, LOOKUP_DOMAIN, canComment, canConfigureOwners, canCreate, canSeeRemark, canSeeStore, editableFields,
  type Principal,
} from './rbac.js';
import { textProblem } from './validate.js';
import { dqIssues, queueGroup, type VacancyRules } from './rules.js';

declare module 'fastify' { interface FastifyRequest { principal: Principal } }

const COLS = `v.vacancy_id, v.vacancy_no, v.store_code, s.name_th AS store_name, s.subregion, s.regional_group, s.area_hr,
  v.department, v.level, v.position_title, v.headcount, v.fulfillment_plan, v.internal_status,
  v.recruitment_status, CONVERT(varchar(33), v.recruitment_status_changed_at, 127) AS recruitment_status_changed_at,
  v.recruitment_status_changed_by, v.recruiter, CONVERT(varchar(10), v.start_date, 23) AS start_date, v.queue_group,
  CONVERT(varchar(10), v.last_confirmed_on, 23) AS last_confirmed_on,
  CONVERT(varchar(10), v.opened_on, 23) AS opened_on, CONVERT(varchar(10), v.closed_on, 23) AS closed_on,
  CONVERT(varchar(33), v.updated_at, 127) AS updated_at, v.acting_name AS updated_by_name,
  CAST(CAST(v.row_version AS bigint) AS varchar(20)) AS row_version`;
const FROM = `FROM vm.vacancy v JOIN core.store s ON s.store_code = v.store_code`;

type Row = Record<string, any>;

function shape(p: Principal, r: Row) {
  const rules = r as unknown as VacancyRules;
  const out: Row = { ...r, dq: dqIssues(rules) };
  return out;
}

function scopeSql(p: Principal, req: sql.Request, alias = 'v'): string {
  if (p.stores === null) return '1=1';
  if (!p.stores.length) return '1=0';
  p.stores.forEach((s, i) => req.input(`sc${i}`, sql.Char(3), s));
  return `${alias}.store_code IN (${p.stores.map((_, i) => `@sc${i}`).join(',')})`;
}

let lookupCache: { at: number; map: Record<string, Set<string>>; list: Record<string, { code: string; label: string }[]> } | null = null;
async function lookups() {
  if (lookupCache && Date.now() - lookupCache.at < 5 * 60_000) return lookupCache;
  const rs = await (await getPool()).request().query(`SELECT domain, code, label FROM ref.lookup WHERE is_active = 1 ORDER BY domain, sort, code`);
  const map: Record<string, Set<string>> = {}, list: Record<string, { code: string; label: string }[]> = {};
  for (const r of rs.recordset) { (map[r.domain] ??= new Set()).add(r.code); (list[r.domain] ??= []).push({ code: r.code, label: r.label }); }
  return (lookupCache = { at: Date.now(), map, list });
}

/** validate + normalise incoming field values; returns [clean, errors] */
async function cleanFields(input: Row, allowed: readonly string[]): Promise<[Row, string[]]> {
  const lk = await lookups(); const clean: Row = {}; const errors: string[] = [];
  for (const [k, raw] of Object.entries(input)) {
    if (!allowed.includes(k)) continue;
    let v: any = raw === '' ? null : raw;
    if (v !== null && typeof v === 'string') v = v.trim();
    if (k === 'headcount') { v = Number(v); if (!Number.isInteger(v) || v < 1 || v > 99) errors.push('headcount ต้องเป็นจำนวนเต็ม 1–99'); }
    else if (DATE_FIELDS.has(k)) { if (v !== null && !/^\d{4}-\d{2}-\d{2}$/.test(v)) errors.push(`${k} ต้องเป็นรูปแบบ YYYY-MM-DD`); }
    else if (LOOKUP_DOMAIN[k]) { if (v !== null && !lk.map[LOOKUP_DOMAIN[k]]?.has(v)) errors.push(`${k}: ค่า "${v}" ไม่อยู่ในรายการ`); }
    else if (typeof v === 'string' && v.length > 1000) errors.push(`${k} ยาวเกิน 1000 ตัวอักษร`);
    else if (v !== null && typeof v !== 'string') errors.push(`${k} ต้องเป็นข้อความ`);
    clean[k] = v;
  }
  return [clean, errors];
}

async function getOne(id: number): Promise<Row | null> {
  const r = await (await getPool()).request().input('id', sql.Int, id).query(`SELECT ${COLS} ${FROM} WHERE v.vacancy_id = @id`);
  return r.recordset[0] ?? null;
}

/** acting_name: missing -> 400; present but invalid (too short, repeated letters, keyboard mash, > 100) -> 422 with Thai message */
function actingProblem(n: unknown): { code: number; body: Row } | null {
  if (typeof n !== 'string') return { code: 400, body: { error: 'acting_name_required', message: 'กรุณากรอกชื่อผู้ดำเนินการ' } };
  const m = textProblem(n, 'ชื่อผู้ดำเนินการ') ?? (n.trim().length > 100 ? 'ชื่อผู้ดำเนินการยาวเกิน 100 ตัวอักษร' : null);
  return m ? { code: 422, body: { error: 'validation', message: m, errors: [m] } } : null;
}

export async function createApp(): Promise<FastifyInstance> {
  const app = Fastify({ logger: process.env.NODE_ENV !== 'test', trustProxy: true });

  app.get('/healthz', async () => ({ ok: true }));

  app.addHook('onRequest', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!req.url.startsWith('/api/') || req.url.startsWith('/api/dev-users')) return;
    const p = await authenticate(req);
    if (!p) return reply.code(401).send({ error: 'unauthorized', message: 'ไม่พบสิทธิ์ใช้งาน กรุณาติดต่อ TA' });
    req.principal = p;
  });

  // dev/demo only: list sign-in choices for the web login picker (never registered on Azure)
  if (config.authMode === 'dev') {
    app.get('/api/dev-users', async () => {
      const pool = await getPool();
      const demo = await pool.request().query(`SELECT email, role FROM core.app_user WHERE email LIKE '%@demo.local' ORDER BY role`);
      const hr = await pool.request().query(`SELECT TOP 8 hrm_email AS email, 'HR_STORE' AS role FROM core.store WHERE hrm_email IS NOT NULL AND is_active = 1 ORDER BY store_code`);
      return { users: [...demo.recordset, ...hr.recordset] };
    });
  }

  app.get('/api/me', async req => {
    const p = req.principal;
    return { email: p.email, name: p.displayName, role: p.role, stores: p.stores, editable: editableFields(p.role), can_create: canCreate(p.role), can_comment: canComment(p.role), can_config_owners: canConfigureOwners(p.role) };
  });

  app.get('/api/lookups', async req => {
    const lk = await lookups(); const p = req.principal; const rq = (await getPool()).request();
    const stores = await rq.query(`SELECT s.store_code, s.name_th, (SELECT CONVERT(varchar(10), MAX(v.last_confirmed_on), 23) FROM vm.vacancy v WHERE v.store_code = s.store_code) AS last_confirmed_on FROM core.store s WHERE s.is_active = 1 AND ${scopeSql(p, rq, 's')} ORDER BY s.store_code`);
    const dim = await (await getPool()).request().query(`SELECT DISTINCT department, level FROM vm.vacancy`);
    return {
      domains: lk.list, stores: stores.recordset.map(r => ({ code: r.store_code.trim(), name: r.name_th, last_confirmed_on: r.last_confirmed_on })),
      departments: [...new Set(dim.recordset.map(r => r.department))].sort(), levels: [...new Set(dim.recordset.map(r => r.level))].sort(),
    };
  });

  app.get('/api/vacancies', async req => {
    const p = req.principal; const q = req.query as Record<string, string | undefined>; const rq = (await getPool()).request();
    const where = [scopeSql(p, rq)];
    if (q.store) { rq.input('store', sql.Char(3), q.store); where.push('v.store_code = @store'); }
    if (q.queue) { rq.input('queue', sql.VarChar(10), q.queue); where.push('v.queue_group = @queue'); }
    if (q.q) { rq.input('q', sql.NVarChar(100), `%${q.q.slice(0, 100)}%`); where.push('(v.position_title LIKE @q OR v.department LIKE @q OR s.name_th LIKE @q)'); }
    const rs = await rq.query(`SELECT TOP (2000) ${COLS} ${FROM} WHERE ${where.join(' AND ')} ORDER BY v.store_code, v.vacancy_id`);
    return { rows: rs.recordset.map(r => shape(p, r)) };
  });

  app.get('/api/vacancies/:id', async (req, reply) => {
    const id = Number((req.params as any).id); const r = await getOne(id);
    if (!r || !canSeeStore(req.principal, r.store_code.trim())) return reply.code(404).send({ error: 'not_found' });
    return shape(req.principal, r);
  });

  app.post('/api/vacancies', async (req, reply) => {
    const p = req.principal; const b = (req.body ?? {}) as Row;
    if (!canCreate(p.role)) return reply.code(403).send({ error: 'forbidden', message: 'role นี้เพิ่มตำแหน่งไม่ได้' });
    { const pr = actingProblem(b.acting_name); if (pr) return reply.code(pr.code).send(pr.body); }
    const store = String(b.store_code ?? '');
    if (!canSeeStore(p, store)) return reply.code(403).send({ error: 'forbidden_store', message: 'เพิ่มตำแหน่งได้เฉพาะสาขาของตัวเอง' });
    const [clean, errors] = await cleanFields(b, [...CORE_FIELDS, ...HR_FIELDS]);
    for (const k of ['department', 'level', 'position_title']) if (!clean[k]) errors.push(`${k} จำเป็นต้องกรอก`);
    if (clean.headcount === undefined) clean.headcount = 1;
    if (errors.length) return reply.code(422).send({ error: 'validation', errors });
    // default Recruiter (owner) of the department, configured by ADMIN
    const own = await (await getPool()).request().input('d', sql.NVarChar(80), clean.department).query(`SELECT recruiter FROM vm.department_owner WHERE department = @d`);
    if (own.recordset[0]) clean.recruiter = own.recordset[0].recruiter;

    const pool = await getPool(); const tx = new sql.Transaction(pool); await tx.begin();
    try {
      const keys = Object.keys(clean); const rq = new sql.Request(tx);
      rq.input('store', sql.Char(3), store).input('by', sql.NVarChar(256), p.email).input('name', sql.NVarChar(200), b.acting_name.trim());
      keys.forEach((k, i) => rq.input(`p${i}`, k === 'headcount' ? sql.Int : DATE_FIELDS.has(k) ? sql.Date : sql.NVarChar(1000), clean[k]));
      const ins = await rq.query(`INSERT INTO vm.vacancy (store_code, ${keys.join(',')}, updated_by, acting_name)
        OUTPUT inserted.vacancy_id VALUES (@store, ${keys.map((_, i) => `@p${i}`).join(',')}, @by, @name)`);
      const id: number = ins.recordset[0].vacancy_id;
      await new sql.Request(tx).input('id', sql.Int, id).input('e', sql.NVarChar(256), p.email).input('n', sql.NVarChar(200), b.acting_name.trim())
        .input('r', sql.VarChar(20), p.role).input('ip', sql.VarChar(64), req.ip)
        .query(`INSERT INTO vm.audit_log (user_email, acting_name, role, ip, vacancy_id, action) VALUES (@e, @n, @r, @ip, @id, 'CREATE')`);
      await tx.commit();
      publish({ type: 'vacancy.created', id, store_code: store, by: b.acting_name.trim(), at: new Date().toISOString() });
      return reply.code(201).send(shape(p, (await getOne(id))!));
    } catch (e) { await tx.rollback(); throw e; }
  });

  app.patch('/api/vacancies/:id', async (req, reply) => {
    const p = req.principal; const id = Number((req.params as any).id); const b = (req.body ?? {}) as Row;
    const cur = await getOne(id);
    if (!cur || !canSeeStore(p, cur.store_code.trim())) return reply.code(404).send({ error: 'not_found' });
    const changes = (b.changes ?? {}) as Row; const allowed = editableFields(p.role);
    const denied = Object.keys(changes).filter(k => !allowed.includes(k));
    if (denied.length) return reply.code(403).send({ error: 'forbidden_fields', fields: denied, message: `role ${p.role} แก้ฟิลด์เหล่านี้ไม่ได้` });
    { const pr = actingProblem(b.acting_name); if (pr) return reply.code(pr.code).send(pr.body); }
    if (typeof b.row_version !== 'string' || !/^\d{1,19}$/.test(b.row_version)) return reply.code(400).send({ error: 'row_version_required', got: typeof b.row_version === 'string' ? b.row_version.length : typeof b.row_version });
    const [clean, errors] = await cleanFields(changes, allowed);
    if (errors.length) return reply.code(422).send({ error: 'validation', errors });
    // Promote/Transfer status only applies to Internal Promote / Transfer plans: clear it when the plan moves elsewhere
    if ('fulfillment_plan' in clean && !INTERNAL_PLANS.has(clean.fulfillment_plan) && cur.internal_status && !('internal_status' in clean) && allowed.includes('internal_status')) clean.internal_status = null;
    const diff = Object.keys(clean).filter(k => String(clean[k] ?? '') !== String(cur[k] ?? ''));
    // optimistic lock first: a stale row_version is a conflict even when nothing would change
    if (String(b.row_version) !== String(cur.row_version)) return reply.code(409).send({ error: 'conflict', message: 'มีคนแก้ไขแถวนี้ไปแล้ว', current: shape(p, cur) });
    if (!diff.length) return { ...shape(p, cur), changed: [] };

    const pool = await getPool(); const tx = new sql.Transaction(pool); await tx.begin();
    try {
      const rq = new sql.Request(tx);
      rq.input('id', sql.Int, id).input('rv', sql.BigInt, b.row_version)
        .input('by', sql.NVarChar(256), p.email).input('name', sql.NVarChar(200), b.acting_name.trim());
      diff.forEach((k, i) => rq.input(`p${i}`, k === 'headcount' ? sql.Int : DATE_FIELDS.has(k) ? sql.Date : sql.NVarChar(1000), clean[k]));
      const up = await rq.query(`UPDATE vm.vacancy SET ${diff.map((k, i) => `${k} = @p${i}`).join(', ')},
        ${diff.includes('recruitment_status') ? 'recruitment_status_changed_at = SYSUTCDATETIME(), recruitment_status_changed_by = @name,' : ''}
        updated_at = SYSUTCDATETIME(), updated_by = @by, acting_name = @name
        WHERE vacancy_id = @id AND CAST(row_version AS bigint) = @rv`);
      if (up.rowsAffected[0] === 0) { await tx.rollback(); return reply.code(409).send({ error: 'conflict', message: 'มีคนแก้ไขแถวนี้ไปแล้ว', current: shape(p, (await getOne(id))!) }); }
      for (const k of diff) {
        await new sql.Request(tx).input('id', sql.Int, id).input('e', sql.NVarChar(256), p.email).input('n', sql.NVarChar(200), b.acting_name.trim())
          .input('r', sql.VarChar(20), p.role).input('ip', sql.VarChar(64), req.ip).input('f', sql.VarChar(60), k)
          .input('o', sql.NVarChar(1000), cur[k] === null || cur[k] === undefined ? null : String(cur[k]))
          .input('nv', sql.NVarChar(1000), clean[k] === null ? null : String(clean[k]))
          .query(`INSERT INTO vm.audit_log (user_email, acting_name, role, ip, vacancy_id, action, field, old_value, new_value) VALUES (@e,@n,@r,@ip,@id,'UPDATE',@f,@o,@nv)`);
      }
      await tx.commit();
    } catch (e) { await tx.rollback(); throw e; }
    publish({ type: 'vacancy.updated', id, store_code: cur.store_code.trim(), by: b.acting_name.trim(), at: new Date().toISOString() });
    return { ...shape(p, (await getOne(id))!), changed: diff };
  });

  // weekly confirmation: HR confirms all open vacancies of one store are still accurate
  app.post('/api/stores/:code/confirm', async (req, reply) => {
    const p = req.principal; const code = String((req.params as any).code); const b = (req.body ?? {}) as Row;
    if (p.role !== 'HR_STORE' && p.role !== 'AREA_HR' && p.role !== 'ADMIN') return reply.code(403).send({ error: 'forbidden' });
    if (!canSeeStore(p, code)) return reply.code(403).send({ error: 'forbidden_store' });
    { const pr = actingProblem(b.acting_name); if (pr) return reply.code(pr.code).send(pr.body); }
    const r = await (await getPool()).request().input('s', sql.Char(3), code).input('by', sql.NVarChar(256), p.email).input('n', sql.NVarChar(200), b.acting_name.trim())
      .query(`UPDATE vm.vacancy SET last_confirmed_on = CONVERT(date, SYSDATETIMEOFFSET() AT TIME ZONE 'SE Asia Standard Time'), updated_at = SYSUTCDATETIME(), updated_by = @by, acting_name = @n
              WHERE store_code = @s AND queue_group NOT IN ('CLOSED')`);
    await (await getPool()).request().input('e', sql.NVarChar(256), p.email).input('n', sql.NVarChar(200), b.acting_name.trim()).input('r', sql.VarChar(20), p.role)
      .input('ip', sql.VarChar(64), req.ip).input('s', sql.NVarChar(1000), code)
      .query(`INSERT INTO vm.audit_log (user_email, acting_name, role, ip, vacancy_id, action, field, new_value) VALUES (@e, @n, @r, @ip, NULL, 'CONFIRM', 'store', @s)`);
    publish({ type: 'vacancy.updated', id: 0, store_code: code, by: b.acting_name.trim(), at: new Date().toISOString() });
    return { confirmed: r.rowsAffected[0], store_code: code, confirmed_on: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date()) };
  });

  app.get('/api/kpi', async req => {
    const p = req.principal; const rq = (await getPool()).request();
    const rs = await rq.query(`SELECT v.store_code, s.subregion, s.regional_group, v.headcount, v.fulfillment_plan,
        v.internal_status, v.recruitment_status, v.queue_group,
        DATEDIFF(day, v.opened_on, CONVERT(date, SYSUTCDATETIME())) AS age_days,
        DATEDIFF(day, v.last_confirmed_on, CONVERT(date, SYSDATETIMEOFFSET() AT TIME ZONE 'SE Asia Standard Time')) AS since_confirm
      ${FROM} WHERE ${scopeSql(p, rq)}`);
    const rows = rs.recordset; const by = (f: (r: Row) => string) => rows.reduce((m: Record<string, number>, r) => { const k = f(r); m[k] = (m[k] ?? 0) + 1; return m; }, {});
    const open = rows.filter(r => r.queue_group !== 'CLOSED');
    const bucket = (d: number) => (d <= 30 ? '0-30' : d <= 60 ? '31-60' : d <= 90 ? '61-90' : '>90');
    const dqRows = rows.filter(r => dqIssues(r as unknown as VacancyRules).length > 0).length;
    const region = (r: Row) => r.regional_group ?? '-';
    return {
      total: rows.length, open: open.length, by_queue: by(r => r.queue_group),
      dq_rows: dqRows, dq_rate: rows.length ? dqRows / rows.length : 0,
      confirmed_7d: open.length ? open.filter(r => r.since_confirm !== null && r.since_confirm <= 7).length / open.length : 0,
      aging: by(r => bucket(r.age_days)), by_region: by(region),
      pipeline: by(r => r.recruitment_status ?? 'ยังไม่เริ่ม'),
    };
  });

  app.get('/api/vacancies/:id/audit', async (req, reply) => {
    const p = req.principal; const id = Number((req.params as any).id); const cur = await getOne(id);
    if (!cur || !canSeeStore(p, cur.store_code.trim())) return reply.code(404).send({ error: 'not_found' });
    const rs = await (await getPool()).request().input('id', sql.Int, id).query(
      `SELECT TOP (200) CONVERT(varchar(33), at_utc, 127) AS at_utc, acting_name, user_email, role, action, field, old_value, new_value FROM vm.audit_log WHERE vacancy_id = @id ORDER BY audit_id DESC`);
    return { rows: rs.recordset.map(r => (canSeeRemark(p.role) || (r.field !== 'hr_remark' && r.field !== 'recruit_remark') ? r : { ...r, old_value: null, new_value: null })) };
  });

  // notes / comments (replace hr_remark / recruit_remark); author is recorded; hidden from EXEC (PDPA)
  app.get('/api/vacancies/:id/comments', async (req, reply) => {
    const p = req.principal; const id = Number((req.params as any).id); const cur = await getOne(id);
    if (!cur || !canSeeStore(p, cur.store_code.trim())) return reply.code(404).send({ error: 'not_found' });
    if (!canSeeRemark(p.role)) return reply.code(403).send({ error: 'forbidden' });
    const rs = await (await getPool()).request().input('id', sql.Int, id).query(
      `SELECT TOP (200) comment_id, body, author_name, author_role, CONVERT(varchar(33), created_at, 127) AS created_at FROM vm.vacancy_comment WHERE vacancy_id = @id ORDER BY comment_id DESC`);
    return { rows: rs.recordset };
  });

  app.post('/api/vacancies/:id/comments', async (req, reply) => {
    const p = req.principal; const id = Number((req.params as any).id); const b = (req.body ?? {}) as Row;
    const cur = await getOne(id);
    if (!cur || !canSeeStore(p, cur.store_code.trim())) return reply.code(404).send({ error: 'not_found' });
    if (!canComment(p.role)) return reply.code(403).send({ error: 'forbidden', message: 'role นี้เพิ่ม Note ไม่ได้' });
    { const pr = actingProblem(b.acting_name); if (pr) return reply.code(pr.code).send(pr.body); }
    const body = typeof b.body === 'string' ? b.body.trim() : '';
    const noteErr = textProblem(body, 'Note') ?? (body.length > 2000 ? 'Note ยาวเกิน 2000 ตัวอักษร' : null);
    if (noteErr) return reply.code(422).send({ error: 'validation', message: noteErr, errors: [noteErr] });
    const r = await (await getPool()).request().input('id', sql.Int, id).input('b', sql.NVarChar(2000), body).input('n', sql.NVarChar(200), b.acting_name.trim())
      .input('e', sql.NVarChar(256), p.email).input('r', sql.VarChar(20), p.role)
      .query(`INSERT INTO vm.vacancy_comment (vacancy_id, body, author_name, author_email, author_role) OUTPUT inserted.comment_id, inserted.body, inserted.author_name, inserted.author_role,
              CONVERT(varchar(33), inserted.created_at, 127) AS created_at VALUES (@id, @b, @n, @e, @r)`);
    publish({ type: 'vacancy.updated', id, store_code: cur.store_code.trim(), by: b.acting_name.trim(), at: new Date().toISOString() });
    return reply.code(201).send(r.recordset[0]);
  });

  // ADMIN: default Recruiter (owner) per Department
  app.get('/api/admin/owners', async (req, reply) => {
    if (!canConfigureOwners(req.principal.role)) return reply.code(403).send({ error: 'forbidden' });
    const pool = await getPool();
    const rs = await pool.request().query(`SELECT d.department, o.recruiter, COUNT(v.vacancy_id) AS vacancies,
        SUM(CASE WHEN v.queue_group <> 'CLOSED' AND (v.recruiter IS NULL OR v.recruiter = N'') THEN 1 ELSE 0 END) AS unassigned,
        CONVERT(varchar(33), MAX(o.updated_at), 127) AS updated_at, MAX(o.acting_name) AS acting_name
      FROM (SELECT DISTINCT department FROM vm.vacancy UNION SELECT department FROM vm.department_owner) d
      LEFT JOIN vm.department_owner o ON o.department = d.department
      LEFT JOIN vm.vacancy v ON v.department = d.department
      GROUP BY d.department, o.recruiter ORDER BY d.department`);
    const names = await pool.request().query(`SELECT recruiter FROM vm.vacancy WHERE recruiter IS NOT NULL AND recruiter <> N'' UNION SELECT recruiter FROM vm.department_owner ORDER BY recruiter`);
    return { rows: rs.recordset, recruiters: names.recordset.map(r => r.recruiter) };
  });

  // set (or clear, with empty recruiter) the owner of a department; fills still-empty open vacancies of that department
  app.put('/api/admin/owners', async (req, reply) => {
    const p = req.principal; const b = (req.body ?? {}) as Row;
    if (!canConfigureOwners(p.role)) return reply.code(403).send({ error: 'forbidden' });
    { const pr = actingProblem(b.acting_name); if (pr) return reply.code(pr.code).send(pr.body); }
    const dept = typeof b.department === 'string' ? b.department.trim() : '';
    const rec = typeof b.recruiter === 'string' ? b.recruiter.trim() : '';
    if (!dept || dept.length > 80 || rec.length > 100) return reply.code(422).send({ error: 'validation', errors: ['department / recruiter ไม่ถูกต้อง'] });
    const pool = await getPool(); const tx = new sql.Transaction(pool); await tx.begin();
    try {
      const rq = () => new sql.Request(tx).input('d', sql.NVarChar(80), dept).input('r', sql.NVarChar(100), rec)
        .input('e', sql.NVarChar(256), p.email).input('n', sql.NVarChar(200), b.acting_name.trim()).input('role', sql.VarChar(20), p.role).input('ip', sql.VarChar(64), req.ip);
      if (!rec) { await rq().query(`DELETE FROM vm.department_owner WHERE department = @d`); await tx.commit(); return { department: dept, recruiter: null, filled: 0 }; }
      await rq().query(`MERGE vm.department_owner AS t USING (SELECT @d d) x ON t.department = x.d
        WHEN MATCHED THEN UPDATE SET recruiter = @r, updated_at = SYSUTCDATETIME(), updated_by = @e, acting_name = @n
        WHEN NOT MATCHED THEN INSERT (department, recruiter, updated_by, acting_name) VALUES (@d, @r, @e, @n);`);
      const empty = `department = @d AND queue_group <> 'CLOSED' AND (recruiter IS NULL OR recruiter = N'')`;
      const stores = await rq().query(`SELECT DISTINCT store_code FROM vm.vacancy WHERE ${empty}`);
      await rq().query(`INSERT INTO vm.audit_log (user_email, acting_name, role, ip, vacancy_id, action, field, old_value, new_value)
        SELECT @e, @n, @role, @ip, vacancy_id, 'UPDATE', 'recruiter', recruiter, @r FROM vm.vacancy WHERE ${empty}`);
      const up = await rq().query(`UPDATE vm.vacancy SET recruiter = @r, updated_at = SYSUTCDATETIME(), updated_by = @e, acting_name = @n WHERE ${empty}`);
      await tx.commit();
      for (const s of stores.recordset) publish({ type: 'vacancy.updated', id: 0, store_code: String(s.store_code).trim(), by: b.acting_name.trim(), at: new Date().toISOString() });
      return { department: dept, recruiter: rec, filled: up.rowsAffected[0] ?? 0 };
    } catch (e) { await tx.rollback(); throw e; }
  });

  app.get('/api/events', (req, reply) => {
    const p = req.principal;
    reply.raw.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    reply.raw.write('retry: 3000\n\n');
    const off = subscribe(e => { if (canSeeStore(p, e.store_code)) reply.raw.write(`data: ${JSON.stringify(e)}\n\n`); });
    const hb = setInterval(() => reply.raw.write(': ping\n\n'), 25_000);
    req.raw.on('close', () => { off(); clearInterval(hb); });
    return reply;
  });

  // static web app (built by apps/web) + SPA fallback
  const webDist = fileURLToPath(new URL('../../web/dist', import.meta.url));
  if (existsSync(webDist)) {
    await app.register(fastifyStatic, { root: webDist });
    app.setNotFoundHandler((req, reply) => (req.url.startsWith('/api/') ? reply.code(404).send({ error: 'not_found' }) : reply.sendFile('index.html')));
  }
  return app;
}

export { queueGroup };
