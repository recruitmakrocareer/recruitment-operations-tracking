import ExcelJS from 'exceljs';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { authenticate } from './auth.js';
import { config } from './config.js';
import { getPool, sql } from './db.js';
import { publish, subscribe } from './realtime.js';
import {
  CORE_FIELDS, DATE_FIELDS, HR_FIELDS, INTERNAL_PLANS, LOOKUP_DOMAIN, canComment, canAddPosition, canConfigureOwners, canEditStatus, canReopen, canReportVacancy, canSeeRemark, canSeeStore, editableFields,
  type Principal,
} from './rbac.js';
import { Problems, clip, detail, isErrorCode, noteFault, noteFaultFor, outOfBudgetBody, single, textFault, type ErrorDetail, type ErrorParams } from './errors.js';
import { allowedStatuses, defaultStatus, dqIssues, isActiveStatus, isInternalDone, statusGroup, type VacancyRules } from './rules.js';
import { bangkokDay } from './jobs.js';
import { canVoid, parseSnapshot, snapshotText, VOID_DAYS, VOID_MSG } from './voidCycle.js';

declare module 'fastify' { interface FastifyRequest { principal: Principal } }

const COLS = `v.vacancy_id, v.vacancy_no, v.store_code, s.name_th AS store_name, s.subregion, s.regional_group, s.area_hr,
  v.department, v.level, v.position_title, v.headcount, v.fulfillment_plan, v.internal_status,
  v.recruitment_status, CONVERT(varchar(33), v.recruitment_status_changed_at, 127) AS recruitment_status_changed_at,
  v.recruitment_status_changed_by, v.recruiter, CONVERT(varchar(10), v.start_date, 23) AS start_date, v.is_open,
  CONVERT(varchar(10), v.last_confirmed_on, 23) AS last_confirmed_on,
  CONVERT(varchar(10), v.opened_on, 23) AS opened_on, CONVERT(varchar(10), v.closed_on, 23) AS closed_on,
  CONVERT(varchar(33), v.updated_at, 127) AS updated_at, v.acting_name AS updated_by_name,
  c.cycle_no, CONVERT(varchar(33), c.opened_at, 127) AS cycle_opened_at, CONVERT(varchar(33), c.recruiting_started_at, 127) AS recruiting_started_at, CONVERT(varchar(33), c.closed_at, 127) AS cycle_closed_at, CONVERT(varchar(10), c.effective_date, 23) AS effective_date,
  c.vacancy_reason, c.vacancy_reason_note, CONVERT(varchar(10), c.incumbent_effective_date, 23) AS incumbent_effective_date, CONVERT(varchar(10), c.requested_start_date, 23) AS requested_start_date,
  CAST(CASE WHEN EXISTS (SELECT 1 FROM core.manpower_budget mb WHERE mb.store_code = v.store_code AND mb.department = v.department AND mb.level = v.level) THEN 1 ELSE 0 END AS bit) AS has_budget,
  CAST(CAST(v.row_version AS bigint) AS varchar(20)) AS row_version`;
/** a cycle that counts: not voided and not flagged as test data (is_test is set by hand after V019; ADMIN alone sees flagged cycles in the drawer) */
const CYCLE_OK = `voided_at IS NULL AND is_test = 0`;
// c = current (latest) recruitment cycle of the vacancy
const FROM = `FROM vm.vacancy v JOIN core.store s ON s.store_code = v.store_code
  OUTER APPLY (SELECT TOP 1 cycle_no, opened_at, recruiting_started_at, closed_at, effective_date, vacancy_reason, vacancy_reason_note, incumbent_effective_date, requested_start_date FROM vm.vacancy_cycle WHERE vacancy_id = v.vacancy_id AND ${CYCLE_OK} ORDER BY cycle_no DESC) c`;
/** a voided cycle never existed: a vacancy whose every cycle is voided (cycle 1 voided) is not a vacancy any more - hidden from the list, the KPIs and the report views */
const NOT_VOID_ONLY = (a: string) => `NOT (EXISTS (SELECT 1 FROM vm.vacancy_cycle z WHERE z.vacancy_id = ${a}.vacancy_id AND (z.voided_at IS NOT NULL OR z.is_test = 1)) AND NOT EXISTS (SELECT 1 FROM vm.vacancy_cycle z WHERE z.vacancy_id = ${a}.vacancy_id AND z.voided_at IS NULL AND z.is_test = 0))`;
/** max vacancy rows one GET /api/vacancies returns (LIST_CAP overrides; the integration test lowers it to prove the truncated answer) */
const listCap = () => { const n = Number(process.env.LIST_CAP); return Number.isInteger(n) && n > 0 ? n : 10000; };
const BKK_TODAY = `CONVERT(date, SYSDATETIMEOFFSET() AT TIME ZONE 'SE Asia Standard Time')`;
const BKK_DATE = (col: string) => `CONVERT(date, ${col} AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time')`;
/** Bangkok days since recruiting_started_at (never negative) -- the same value /api/kpi buckets */
const AGING_DAYS = `(CASE WHEN DATEDIFF(day, ${BKK_DATE('c.recruiting_started_at')}, ${BKK_TODAY}) < 0 THEN 0 ELSE DATEDIFF(day, ${BKK_DATE('c.recruiting_started_at')}, ${BKK_TODAY}) END)`;
/** aging filter values (Dashboard drill-down): open cycle only, same buckets as the KPI */
const AGING_FILTER: Record<string, string> = {
  '0-30': `c.closed_at IS NULL AND c.recruiting_started_at IS NOT NULL AND ${AGING_DAYS} <= 30`,
  '31-60': `c.closed_at IS NULL AND c.recruiting_started_at IS NOT NULL AND ${AGING_DAYS} BETWEEN 31 AND 60`,
  '61-90': `c.closed_at IS NULL AND c.recruiting_started_at IS NOT NULL AND ${AGING_DAYS} BETWEEN 61 AND 90`,
  '>90': `c.closed_at IS NULL AND c.recruiting_started_at IS NOT NULL AND ${AGING_DAYS} > 90`,
  not_started: `c.closed_at IS NULL AND c.recruiting_started_at IS NULL`,
};
const EXTERNAL_PLAN_SQL = `v.fulfillment_plan = N'External Recruit'`;
const INTERNAL_PLAN_SQL = `v.fulfillment_plan IN (N'Internal Promote', N'Internal Transfer')`;
const OUT_OF_BUDGET = 'ตำแหน่งนี้ไม่อยู่ใน Budget หรือว่างครบตาม Budget แล้ว กรุณาติดต่อ Admin';
const OTHER_REASON = 'Other';
/** the three mandatory facts captured every time a position is opened (new vacancy, "เปิดหาทดแทน", ADMIN add) */
interface OpenInfo { reason: string; note: string | null; incumbent: string; start: string }
function openInfoFrom(b: Row, lk: { map: Record<string, Set<string>> }): [OpenInfo | null, Problems] {
  const errors = new Problems();
  const reason = typeof b.vacancy_reason === 'string' ? b.vacancy_reason.trim() : '';
  if (!reason) errors.add('กรุณาเลือกสาเหตุที่ว่าง', detail('reason_required', 'vacancy_reason'));
  else if (!lk.map.vacancy_reason?.has(reason)) errors.add(`สาเหตุที่ว่าง: ค่า "${reason}" ไม่อยู่ในรายการ`, detail('not_in_list', 'vacancy_reason', { value: clip(reason) }));
  let note: string | null = null;
  if (reason === OTHER_REASON) {
    const t = typeof b.vacancy_reason_note === 'string' ? b.vacancy_reason_note.trim() : '';
    const f = textFault(t, 'สาเหตุที่ว่าง (อื่นๆ)', 'vacancy_reason_note');
    if (f) errors.add(f[0], f[1]); else if (t.length > 200) errors.add('สาเหตุที่ว่าง (อื่นๆ) ยาวเกิน 200 ตัวอักษร', detail('text_too_long', 'vacancy_reason_note', { max: 200 })); else note = t;
  }
  if (!validDay(b.incumbent_effective_date)) errors.add('กรุณาระบุวันที่มีผลของพนักงาน (YYYY-MM-DD)', detail('date_invalid', 'incumbent_effective_date', { format: 'YYYY-MM-DD' }));
  if (!validDay(b.requested_start_date)) errors.add('กรุณาระบุวันที่ต้องการให้เริ่มสรรหา (YYYY-MM-DD)', detail('date_invalid', 'requested_start_date', { format: 'YYYY-MM-DD' }));
  if (errors.length) return [null, errors];
  return [{ reason, note, incumbent: b.incumbent_effective_date, start: b.requested_start_date }, new Problems()];
}
const reasonLabel = (lk: { list: Record<string, { code: string; label: string }[]> }, code: string) => lk.list.vacancy_reason?.find(o => o.code === code)?.label ?? code;
/**
 * Start a new recruitment cycle on a closed vacancy ("เปิดหาทดแทน" / reporting a position whose group already has a closed vacancy).
 * Returns null when the current cycle is still open. Plan / status / recruiter reset (recruiter = department default owner), history is kept in vm.vacancy_cycle.
 */
async function startNewCycle(tx: sql.Transaction, id: number, o: { info: OpenInfo; label: string; name: string; p: Principal; ip: string; plan?: string | null; status?: string | null; headcount?: number }): Promise<{ no: number } | null> {
  const last = (await new sql.Request(tx).input('id', sql.Int, id).query(`SELECT TOP 1 cycle_no, closed_at FROM vm.vacancy_cycle WITH (UPDLOCK) WHERE vacancy_id = @id AND ${CYCLE_OK} ORDER BY cycle_no DESC`)).recordset[0];
  const maxNo = (await new sql.Request(tx).input('id', sql.Int, id).query(`SELECT MAX(cycle_no) AS n FROM vm.vacancy_cycle WITH (UPDLOCK) WHERE vacancy_id = @id`)).recordset[0]?.n as number | null; // voided cycle numbers are never reused
  const cur = (await new sql.Request(tx).input('id', sql.Int, id).query(`SELECT department, fulfillment_plan, recruitment_status, recruiter, headcount, CONVERT(varchar(10), start_date, 23) AS start_date, is_open FROM vm.vacancy WHERE vacancy_id = @id`)).recordset[0];
  if (!cur || (last ? !last.closed_at : !!cur.is_open)) return null;
  const no = (maxNo ?? last?.cycle_no ?? 1) + 1; const reason = o.info.reason === OTHER_REASON && o.info.note ? `อื่นๆ: ${o.info.note}` : o.label;
  const ownerRaw = (await new sql.Request(tx).input('d', sql.NVarChar(80), cur.department).query(`SELECT recruiter FROM vm.department_owner WHERE department = @d`)).recordset[0]?.recruiter;
  const owner = ownerRaw ? (recruiterCache.byLower.get(String(ownerRaw).trim().toLowerCase()) ?? null) : null; // inactive owner is not applied
  const status = o.status ?? null;
  await new sql.Request(tx).input('id', sql.Int, id).input('no', sql.Int, no).input('why', sql.NVarChar(300), reason).input('n', sql.NVarChar(200), o.name)
    .input('vr', sql.VarChar(30), o.info.reason).input('vn', sql.NVarChar(200), o.info.note).input('ie', sql.Date, o.info.incumbent).input('rs', sql.Date, o.info.start)
    .query(`INSERT INTO vm.vacancy_cycle (vacancy_id, cycle_no, opened_at, reopen_reason, reopened_by, recruiting_started_at, vacancy_reason, vacancy_reason_note, incumbent_effective_date, requested_start_date)
            VALUES (@id, @no, SYSUTCDATETIME(), @why, @n, ${isActiveStatus(status) ? 'SYSUTCDATETIME()' : 'NULL'}, @vr, @vn, @ie, @rs)`);
  const rq = new sql.Request(tx).input('id', sql.Int, id).input('rec', sql.NVarChar(100), owner).input('by', sql.NVarChar(256), o.p.email).input('n', sql.NVarChar(200), o.name)
    .input('plan', sql.NVarChar(40), o.plan ?? null).input('st', sql.NVarChar(40), status).input('hc', sql.Int, o.headcount ?? null);
  await rq.query(`UPDATE vm.vacancy SET fulfillment_plan = @plan, recruitment_status = @st,
      recruitment_status_changed_at = CASE WHEN @st IS NULL THEN NULL ELSE SYSUTCDATETIME() END, recruitment_status_changed_by = CASE WHEN @st IS NULL THEN NULL ELSE @n END,
      internal_status = NULL, start_date = NULL, recruiter = @rec, closed_on = NULL, opened_on = ${BKK_TODAY}, headcount = COALESCE(@hc, headcount),
      updated_at = SYSUTCDATETIME(), updated_by = @by, acting_name = @n WHERE vacancy_id = @id`);
  const au = (action: string, field: string, oldV: string | null, newV: string) => new sql.Request(tx).input('id', sql.Int, id).input('e', sql.NVarChar(256), o.p.email).input('n', sql.NVarChar(200), o.name)
    .input('r', sql.VarChar(20), o.p.role).input('ip', sql.VarChar(64), o.ip).input('o', sql.NVarChar(1000), oldV).input('nv', sql.NVarChar(1000), newV.slice(0, 1000))
    .query(`INSERT INTO vm.audit_log (user_email, acting_name, role, ip, vacancy_id, action, field, old_value, new_value) VALUES (@e, @n, @r, @ip, @id, '${action}', '${field}', @o, @nv)`);
  await au('REOPEN', 'cycle', snapshotText({ plan: cur.fulfillment_plan ?? null, status: cur.recruitment_status ?? null, recruiter: cur.recruiter ?? null, headcount: cur.headcount ?? null, startDate: cur.start_date ?? null }), `รอบที่ ${no}: ${reason}`);
  await au('UPDATE', 'vacancy_info', null, infoText(o.info, o.label));
  return { no };
}
const infoText = (i: OpenInfo, label: string) => `${i.reason === OTHER_REASON && i.note ? `อื่นๆ: ${i.note}` : label} · มีผล ${thaiDay(i.incumbent)} · เริ่มสรรหา ${thaiDay(i.start)}`;


/**
 * keep the current cycle in step with plan/status.
 * started = first active status; closed = External "Closed", or Promote/Transfer Done once its effective date has come (Bangkok day <= today);
 * a pending Done (effective date in the future) keeps the cycle open and is closed later by the hourly job (jobs.ts).
 */
async function syncCycle(tx: sql.Transaction, id: number, o: { closed: boolean; closedOn?: string | null; started: boolean; effective: string | null }) {
  await new sql.Request(tx).input('id', sql.Int, id).input('closed', sql.Bit, o.closed).input('started', sql.Bit, o.started)
    .input('eff', sql.Date, o.effective).input('con', sql.Date, o.closedOn ?? null).query(`
    IF NOT EXISTS (SELECT 1 FROM vm.vacancy_cycle WHERE vacancy_id = @id)
      INSERT INTO vm.vacancy_cycle (vacancy_id, cycle_no, opened_at) SELECT vacancy_id, 1, CAST(CAST(opened_on AS datetime2) AT TIME ZONE 'SE Asia Standard Time' AT TIME ZONE 'UTC' AS datetime2) FROM vm.vacancy WHERE vacancy_id = @id;
    DECLARE @c int = (SELECT MAX(cycle_no) FROM vm.vacancy_cycle WHERE vacancy_id = @id AND ${CYCLE_OK});
    UPDATE vm.vacancy_cycle SET
      recruiting_started_at = CASE WHEN @started = 1 AND recruiting_started_at IS NULL THEN SYSUTCDATETIME() ELSE recruiting_started_at END,
      closed_at = CASE WHEN @closed = 1 THEN COALESCE(closed_at, SYSUTCDATETIME()) ELSE NULL END,
      effective_date = @eff
    WHERE vacancy_id = @id AND cycle_no = @c;
    UPDATE vm.vacancy SET closed_on = CASE WHEN @closed = 1 THEN COALESCE(@con, closed_on, ${BKK_TODAY}) ELSE NULL END WHERE vacancy_id = @id;`);
}
const validDay = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x)) && new Date(x + 'T00:00:00Z').toISOString().slice(0, 10) === x;
const thaiDay = (iso: string) => { const [y, m, d] = iso.split('-'); return `${d}/${m}/${Number(y) + 543}`; };

type Row = Record<string, any>;

/** active Recruiter master list (lower-case name -> canonical display name); refreshed per request, invalidated by admin changes */
let recruiterCache: { at: number; byLower: Map<string, string> } = { at: 0, byLower: new Map() };
async function loadRecruiters(force = false) {
  if (!force && Date.now() - recruiterCache.at < 15_000) return recruiterCache;
  const rs = await (await getPool()).request().query(`SELECT display_name FROM vm.recruiter WHERE is_active = 1`);
  recruiterCache = { at: Date.now(), byLower: new Map(rs.recordset.map(r => [String(r.display_name).trim().toLowerCase(), String(r.display_name)])) };
  return recruiterCache;
}

function shape(p: Principal, r: Row) {
  const rules = r as unknown as VacancyRules;
  const rec = typeof r.recruiter === 'string' ? r.recruiter.trim() : '';
  // legacy / inactive names stay visible but are flagged
  const out: Row = { ...r, dq: dqIssues(rules), recruiter_unlisted: rec !== '' && !recruiterCache.byLower.has(rec.toLowerCase()) };
  if (!canSeeRemark(p.role) && out.vacancy_reason_note) out.vacancy_reason_note = null; // free text may name people (PDPA)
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
async function cleanFields(input: Row, allowed: readonly string[]): Promise<[Row, Problems]> {
  const lk = await lookups(); const clean: Row = {}; const errors = new Problems();
  for (const [k, raw] of Object.entries(input)) {
    if (!allowed.includes(k)) continue;
    let v: any = raw === '' ? null : raw;
    if (v !== null && typeof v === 'string') v = v.trim();
    if (k === 'headcount') { v = Number(v); if (!Number.isInteger(v) || v < 1 || v > 99) errors.add('headcount ต้องเป็นจำนวนเต็ม 1–99', detail('int_out_of_range', 'headcount', { min: 1, max: 99 })); }
    else if (DATE_FIELDS.has(k)) { if (v !== null && !/^\d{4}-\d{2}-\d{2}$/.test(v)) errors.add(`${k} ต้องเป็นรูปแบบ YYYY-MM-DD`, detail('date_invalid', k, { format: 'YYYY-MM-DD' })); }
    else if (k === 'recruiter') {
      if (v !== null) { const canon = recruiterCache.byLower.get(String(v).toLowerCase()); if (!canon) errors.add(`Recruiter "${String(v).slice(0, 60)}" ไม่อยู่ในรายชื่อ Recruiter (ที่ใช้งานอยู่)`, detail('recruiter_unknown', 'recruiter', { value: clip(v) })); else v = canon; }
    }
    else if (LOOKUP_DOMAIN[k]) { if (v !== null && !lk.map[LOOKUP_DOMAIN[k]]?.has(v)) errors.add(`${k}: ค่า "${v}" ไม่อยู่ในรายการ`, detail('not_in_list', k, { value: clip(v) })); }
    else if (typeof v === 'string' && v.length > 1000) errors.add(`${k} ยาวเกิน 1000 ตัวอักษร`, detail('text_too_long', k, { max: 1000 }));
    else if (v !== null && typeof v !== 'string') errors.add(`${k} ต้องเป็นข้อความ`, detail('type_text', k));
    clean[k] = v;
  }
  return [clean, errors];
}

async function getOne(id: number): Promise<Row | null> {
  const r = await (await getPool()).request().input('id', sql.Int, id).query(`SELECT ${COLS} ${FROM} WHERE v.vacancy_id = @id`);
  return r.recordset[0] ?? null;
}

/** who made a change: the logged-in user's display name (the old free-text acting_name from the request body is ignored; legacy values stay in the DB) */
const actor = (p: Principal) => (p.displayName || p.email).slice(0, 200);

export async function createApp(): Promise<FastifyInstance> {
  const app = Fastify({ logger: process.env.NODE_ENV !== 'test', trustProxy: true });

  app.get('/healthz', async () => ({ ok: true }));

  // every error answer carries error_details: answers that name an `error` code but set no details get [{ code }] (forbidden, not_found, conflict ...).
  // Answers with errors[] must set their own details (same length and order); a test checks the pairing, so they are never filled in here.
  app.addHook('onSend', async (_req: FastifyRequest, reply: FastifyReply, payload: unknown) => {
    if (reply.statusCode < 400 || typeof payload !== 'string' || !String(reply.getHeader('content-type') ?? '').includes('application/json')) return payload;
    try {
      const o = JSON.parse(payload);
      if (o && typeof o === 'object' && !Array.isArray(o) && !o.error_details && !o.errors && isErrorCode(o.error)) return JSON.stringify({ ...o, error_details: [detail(o.error)] });
    } catch { /* not JSON: leave it */ }
    return payload;
  });

  app.addHook('onRequest', async (req: FastifyRequest, reply: FastifyReply) => {
    if (!req.url.startsWith('/api/') || req.url.startsWith('/api/dev-users')) return;
    const p = await authenticate(req);
    if (!p) return reply.code(401).send({ error: 'unauthorized', message: 'ไม่พบสิทธิ์ใช้งาน กรุณาติดต่อ TA' });
    req.principal = p;
    await loadRecruiters();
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
    return { email: p.email, name: p.displayName, role: p.role, stores: p.stores, editable: editableFields(p.role), can_report_vacancy: canReportVacancy(p.role), can_add_position: canAddPosition(p.role), can_comment: canComment(p.role), can_config_owners: canConfigureOwners(p.role), can_reopen: canReopen(p.role), can_void: canVoid(p.role),
      status_edit: { external: canEditStatus(p.role, 'external'), internal: canEditStatus(p.role, 'internal') } };
  });

  app.get('/api/lookups', async req => {
    const lk = await lookups(); const p = req.principal; const rq = (await getPool()).request();
    const stores = await rq.query(`SELECT s.store_code, s.name_th, s.name_en, (SELECT CONVERT(varchar(10), MAX(v.last_confirmed_on), 23) FROM vm.vacancy v WHERE v.store_code = s.store_code) AS last_confirmed_on FROM core.store s WHERE s.is_active = 1 AND ${scopeSql(p, rq, 's')} ORDER BY s.store_code`);
    // departments / levels: only what exists in the data this user may see (scope) and that is not void-only (same rule as the list and the KPIs)
    const dr = (await getPool()).request();
    const dim = await dr.query(`SELECT DISTINCT v.department, v.level FROM vm.vacancy v WHERE ${scopeSql(p, dr)} AND ${NOT_VOID_ONLY('v')}`);
    // filter options = values that exist in the data this user may see
    const fr = (await getPool()).request();
    const facet = await fr.query(`SELECT DISTINCT v.level, v.recruiter, s.regional_group FROM vm.vacancy v JOIN core.store s ON s.store_code = v.store_code WHERE ${scopeSql(p, fr)}`);
    const uniq = (k: string) => [...new Set(facet.recordset.map(r => r[k]).filter((x: unknown) => typeof x === 'string' && x.trim() !== ''))].sort((a, b) => String(a).localeCompare(String(b), 'th'));
    return {
      recruiters: [...recruiterCache.byLower.values()].sort((a, b) => a.localeCompare(b, 'th')),
      facets: { levels: uniq('level'), regions: uniq('regional_group'), recruiters: uniq('recruiter') },
      domains: lk.list, stores: stores.recordset.map(r => ({ code: r.store_code.trim(), name: r.name_th, name_en: typeof r.name_en === 'string' && r.name_en.trim() ? r.name_en.trim() : null, last_confirmed_on: r.last_confirmed_on })),
      departments: [...new Set(dim.recordset.map(r => r.department))].sort(), levels: [...new Set(dim.recordset.map(r => r.level))].sort(),
    };
  });

  /** list filters (query string -> bound parameters; values are never concatenated into SQL). '__none__' = empty value */
  const NONE = '__none__';
  /** the Region / Store / Department filters shared by the vacancy list and /api/kpi (AND-ed after the RBAC scope; bound parameters only; '__none__' region = no region) */
  const dimFilters = (rq: sql.Request, f: { store?: string; region?: string; department?: string }): string[] => {
    const where: string[] = [];
    if (f.store) { rq.input('store', sql.Char(3), f.store); where.push('v.store_code = @store'); }
    if (f.department) { rq.input('department', sql.NVarChar(80), f.department); where.push('v.department = @department'); }
    if (f.region === NONE) where.push('s.regional_group IS NULL');
    else if (f.region) { rq.input('region', sql.NVarChar(60), f.region); where.push('s.regional_group = @region'); }
    return where;
  };
  const filterWhere = (p: Principal, q: Record<string, unknown>, rq: sql.Request): string[] => {
    const str = (k: string, max: number) => (typeof q[k] === 'string' && q[k] ? (q[k] as string).slice(0, max) : '');
    const where = [scopeSql(p, rq), NOT_VOID_ONLY('v')];
    const store = str('store', 3), text = str('q', 100), plan = str('plan', 60), status = str('status', 60),
      recruiter = str('recruiter', 100), level = str('level', 80), region = str('region', 60), subregion = str('subregion', 60),
      department = str('department', 80), aging = str('aging', 12), group = str('group', 10), cycle = str('cycle', 10), open = str('open', 2);
    where.push(...dimFilters(rq, { store, region, department }));
    if (text) { rq.input('q', sql.NVarChar(100), `%${text.replace(/[\\%_[]/g, '\\$&')}%`); where.push(`(v.position_title LIKE @q ESCAPE '\\' OR v.department LIKE @q ESCAPE '\\' OR s.name_th LIKE @q ESCAPE '\\')`); }
    if (plan === NONE) where.push('v.fulfillment_plan IS NULL');
    else if (plan) { rq.input('plan', sql.NVarChar(60), plan); where.push('v.fulfillment_plan = @plan'); }
    if (status === NONE) where.push('v.recruitment_status IS NULL');
    else if (status === '__done__') where.push(`v.recruitment_status IN (N'Promote Done', N'Transfer Done')`);
    else if (status) { rq.input('status', sql.NVarChar(60), status); where.push('v.recruitment_status = @status'); }
    if (recruiter === NONE) where.push(`(v.recruiter IS NULL OR v.recruiter = N'')`);
    else if (recruiter) { rq.input('recruiter', sql.NVarChar(100), recruiter); where.push('v.recruiter = @recruiter'); }
    if (level) { rq.input('level', sql.NVarChar(80), level); where.push('v.level = @level'); }
    if (subregion === NONE) where.push('s.subregion IS NULL');
    else if (subregion) { rq.input('subregion', sql.NVarChar(60), subregion); where.push('s.subregion = @subregion'); }
    // Dashboard drill-down filters (whitelisted values only, never user text in SQL)
    if (aging) where.push(AGING_FILTER[aging] ? `(${AGING_FILTER[aging]})` : '1=0');
    if (group) where.push(group === 'external' ? EXTERNAL_PLAN_SQL : group === 'internal' ? INTERNAL_PLAN_SQL : '1=0');
    if (cycle) where.push(cycle === 'open' ? 'c.closed_at IS NULL' : '1=0');
    if (open) where.push(open === '1' ? 'v.is_open = 1' : open === '0' ? 'v.is_open = 0' : '1=0'); // 1 = open vacancy, 0 = closed ("ไม่ว่าง")
    return where;
  };

  // filters that only make sense for a vacancy: with any of them, "filled" placeholder rows are not returned
  const VACANCY_ONLY = ['plan', 'status', 'recruiter', 'aging', 'group', 'cycle', 'open'];

  /**
   * "ไม่ว่าง" rows: one per Budget group (store x department x level) with filled_hc = budget_hc - SUM(headcount of OPEN vacancies) > 0.
   * Closed vacancies of the group are merged into it (closed_vacancy_id = latest one, used to open a new cycle / read history).
   */
  const filledRows = async (p: Principal, q: Record<string, unknown>): Promise<Row[]> => {
    const rq = (await getPool()).request(); const where = [scopeSql(p, rq, 's'), 'b.budget_hc - COALESCE(g.hc, 0) > 0'];
    const str = (k: string, max: number) => (typeof q[k] === 'string' && q[k] ? (q[k] as string).slice(0, max) : '');
    const store = str('store', 3), text = str('q', 100), level = str('level', 80), region = str('region', 60), subregion = str('subregion', 60), department = str('department', 80);
    if (store) { rq.input('store', sql.Char(3), store); where.push('b.store_code = @store'); }
    if (level) { rq.input('level', sql.NVarChar(80), level); where.push('b.level = @level'); }
    if (department) { rq.input('department', sql.NVarChar(80), department); where.push('b.department = @department'); }
    if (region === NONE) where.push('s.regional_group IS NULL'); else if (region) { rq.input('region', sql.NVarChar(60), region); where.push('s.regional_group = @region'); }
    if (subregion === NONE) where.push('s.subregion IS NULL'); else if (subregion) { rq.input('subregion', sql.NVarChar(60), subregion); where.push('s.subregion = @subregion'); }
    if (text) { rq.input('q', sql.NVarChar(100), `%${text.replace(/[\\%_[]/g, '\\$&')}%`); where.push(`(COALESCE(t.position_title, b.level) LIKE @q ESCAPE '\\' OR b.department LIKE @q ESCAPE '\\' OR s.name_th LIKE @q ESCAPE '\\')`); }
    const rs = await rq.query(`WITH vf AS (SELECT vv.vacancy_id, vv.store_code, vv.department, vv.level, vv.headcount, vv.is_open, CASE WHEN ${NOT_VOID_ONLY('vv')} THEN 1 ELSE 0 END AS counts FROM vm.vacancy vv), -- the void test is a subquery: computed here, never inside an aggregate
        g AS (SELECT store_code, department, level, SUM(CASE WHEN is_open = 1 THEN headcount ELSE 0 END) AS hc, MAX(CASE WHEN is_open = 0 AND counts = 1 THEN vacancy_id END) AS closed_id FROM vf GROUP BY store_code, department, level),
        t AS (SELECT department, level, position_title, ROW_NUMBER() OVER (PARTITION BY department, level ORDER BY COUNT(*) DESC, position_title) AS rn FROM vm.vacancy GROUP BY department, level, position_title)
      SELECT TOP (5000) b.store_code, s.name_th AS store_name, s.subregion, s.regional_group, s.area_hr, b.department, b.level, b.budget_hc,
             b.budget_hc - COALESCE(g.hc, 0) AS filled_hc, g.closed_id AS closed_vacancy_id, COALESCE(cv.position_title, t.position_title, b.level) AS position_title
      FROM core.manpower_budget b JOIN core.store s ON s.store_code = b.store_code
      LEFT JOIN g ON g.store_code = b.store_code AND g.department = b.department AND g.level = b.level
      LEFT JOIN vm.vacancy cv ON cv.vacancy_id = g.closed_id
      LEFT JOIN t ON t.department = b.department AND t.level = b.level AND t.rn = 1
      WHERE ${where.join(' AND ')} ORDER BY b.store_code, b.department, b.level`);
    return rs.recordset.map(r => ({ ...r, store_code: String(r.store_code).trim(), row_type: 'filled', vacancy_id: null, row_key: `f:${String(r.store_code).trim()}|${r.department}|${r.level}`,
      fulfillment_plan: null, recruitment_status: null, recruiter: null, is_open: null, headcount: r.filled_hc, has_budget: true, dq: [] }));
  };

  /**
   * Counts for the TA quick chips (?facets=1): the same scope, voided / is_test exclusion and filters as the list, except the chip's own filter.
   * by_status ignores only the status filter (its sum is `total`; recruiter, open and every other filter still apply); no_recruiter ignores status, recruiter and open, then forces recruiter=__none__ and open=1 (every other filter still applies).
   */
  const listFacets = async (p: Principal, q: Record<string, unknown>) => {
    const without = (...keys: string[]) => Object.fromEntries(Object.entries(q).filter(([k]) => !keys.includes(k)));
    const pool = await getPool();
    const r1 = pool.request(); const w1 = filterWhere(p, without('status'), r1);
    const st = await r1.query(`SELECT v.recruitment_status AS status, COUNT(*) AS n ${FROM} WHERE ${w1.join(' AND ')} GROUP BY v.recruitment_status`);
    const by_status: Record<string, number> = {}; let total = 0;
    for (const r of st.recordset) { by_status[r.status ?? NONE] = Number(r.n); total += Number(r.n); }
    const r2 = pool.request(); const w2 = filterWhere(p, { ...without('recruiter', 'open', 'status'), recruiter: NONE, open: '1' }, r2);
    const nr = await r2.query(`SELECT COUNT(*) AS n ${FROM} WHERE ${w2.join(' AND ')}`);
    return { total, by_status, no_recruiter: Number(nr.recordset[0].n) };
  };

  app.get('/api/vacancies', async req => {
    const p = req.principal; const q = req.query as Record<string, unknown>; const rq = (await getPool()).request();
    const where = filterWhere(p, q, rq);
    // safety cap, not a page size: the web grid virtualizes, so it is high. Past it the answer says so (truncated + total) instead of silently dropping rows.
    const cap = listCap();
    const rs = await rq.query(`SELECT TOP (${cap + 1}) ${COLS} ${FROM} WHERE ${where.join(' AND ')} ORDER BY v.store_code, v.vacancy_id`);
    const truncated = rs.recordset.length > cap;
    const rows = rs.recordset.slice(0, cap).map(r => shape(p, r));
    const vacTotal = truncated ? Number((await rq.query(`SELECT COUNT(*) AS n ${FROM} WHERE ${where.join(' AND ')}`)).recordset[0].n) : rows.length;
    const facets = q.facets === '1' ? await listFacets(p, q) : undefined;
    if (q.include_filled !== '1') return { rows, total: vacTotal, truncated, ...(facets ? { facets } : {}) };
    // include_filled=1: rows get a row_type (open first, then closed, then the "not vacant" budget positions)
    for (const r of rows) { r.row_type = r.is_open ? 'open' : 'closed'; r.row_key = `v:${r.vacancy_id}`; }
    const filled = VACANCY_ONLY.some(k => typeof q[k] === 'string' && q[k]) ? [] : await filledRows(p, q);
    // a closed vacancy of a Budget group is shown through that group's single "ไม่ว่าง" row, not as a row of its own
    const gk = (r: Row) => `${String(r.store_code).trim()}|${r.department}|${r.level}`;
    const merged = new Set(filled.filter(f => f.closed_vacancy_id).map(gk));
    const shown = rows.filter(r => !(r.row_type === 'closed' && r.has_budget && merged.has(gk(r))));
    const rank = (r: Row) => (r.row_type === 'open' ? 0 : r.row_type === 'closed' ? 1 : 2);
    return { rows: [...shown, ...filled].map((r, i) => [i, r] as const).sort((a, b) => rank(a[1]) - rank(b[1]) || a[0] - b[0]).map(x => x[1]), total: vacTotal + filled.length, truncated, ...(facets ? { facets } : {}) };
  });

  // Excel export of the current filter: same scope / RBAC as the list; contains no notes (EXEC-safe)
  app.get('/api/vacancies/export.xlsx', async (req, reply) => {
    const p = req.principal; const q = req.query as Record<string, unknown>; const rq = (await getPool()).request();
    const where = filterWhere(p, q, rq);
    const rs = await rq.query(`SELECT TOP (20000) ${COLS},
        CASE WHEN c.closed_at IS NULL AND c.recruiting_started_at IS NOT NULL THEN DATEDIFF(day, ${BKK_DATE('c.recruiting_started_at')}, ${BKK_TODAY}) END AS aging_days
      ${FROM} WHERE ${where.join(' AND ')} ORDER BY v.store_code, v.vacancy_id`);
    const BKK_MS = 7 * 3600_000; // Excel has no time zone: store Bangkok wall-clock time as the cell value
    const dt = (iso: string | null) => (iso ? new Date(new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + 'Z').getTime() + BKK_MS) : null);
    const lkx = await lookups(); const dayCell = (iso: string | null) => (iso ? new Date(iso + 'T00:00:00Z') : null); // plain date, Gregorian (ค.ศ.)
    // plan / status are exported as "EN · ไทย" (labels of ref.lookup, seeded from db/seed/lookup.csv)
    const txt = new Map<string, string>(['fulfillment_plan', 'recruitment_status', 'internal_progress', 'hold_status'].flatMap(d => (lkx.list[d] ?? []).map(o => [o.code, o.label] as [string, string])));
    const wb = new ExcelJS.Workbook(); wb.creator = 'TA Connect'; wb.title = 'TA Connect - Recruitment Operations & Vacancy Tracking';
    const ws = wb.addWorksheet('Vacancy', { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = [
      { header: 'Vacancy No', key: 'vacancy_no', width: 14 }, { header: 'Store Code', key: 'store_code', width: 11 }, { header: 'Store Name', key: 'store_name', width: 24 },
      { header: 'Region', key: 'region', width: 18 }, { header: 'Department', key: 'department', width: 20 }, { header: 'Position', key: 'position_title', width: 30 },
      { header: 'Position Level', key: 'level', width: 18 }, { header: 'แผนการเติมอัตรา (Fulfillment Plan)', key: 'fulfillment_plan', width: 24 }, { header: 'สถานะความคืบหน้า (Progress Status)', key: 'status', width: 34 },
      { header: 'Recruiter', key: 'recruiter', width: 20 }, { header: 'เปิดรอบ', key: 'opened', width: 18, style: { numFmt: 'dd/mm/yyyy hh:mm' } },
      { header: 'เริ่มสรรหา', key: 'started', width: 18, style: { numFmt: 'dd/mm/yyyy hh:mm' } }, { header: 'Aging (วัน)', key: 'aging', width: 12 },
      { header: 'Last Update', key: 'updated', width: 18, style: { numFmt: 'dd/mm/yyyy hh:mm' } }, { header: 'Updated By', key: 'updated_by', width: 22 },
      { header: 'สาเหตุที่ว่าง', key: 'vreason', width: 22 }, { header: 'วันที่มีผลของพนักงาน', key: 'veff', width: 18, style: { numFmt: 'dd/mm/yyyy' } },
      { header: 'วันที่ต้องการเริ่มสรรหา', key: 'vstart', width: 20, style: { numFmt: 'dd/mm/yyyy' } },
    ];
    const head = ws.getRow(1);
    head.eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF306FC7' } }; c.alignment = { vertical: 'middle' }; });
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 18 } };
    for (const r of rs.recordset) {
      ws.addRow({
        vacancy_no: r.vacancy_no, store_code: String(r.store_code).trim(), store_name: r.store_name, region: r.regional_group, department: r.department, position_title: r.position_title, level: r.level,
        fulfillment_plan: r.fulfillment_plan ? (txt.get(r.fulfillment_plan) ?? r.fulfillment_plan) : null,
        status: allowedStatuses(r.fulfillment_plan).includes(r.recruitment_status) ? (txt.get(r.recruitment_status) ?? r.recruitment_status) : null, recruiter: r.recruiter,
        opened: dt(r.cycle_opened_at), started: dt(r.recruiting_started_at), aging: r.aging_days, updated: dt(r.updated_at), updated_by: r.updated_by_name,
        vreason: r.vacancy_reason ? (reasonLabel(lkx, r.vacancy_reason)) : null, veff: dayCell(r.incumbent_effective_date), vstart: dayCell(r.requested_start_date),
      });
    }
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const filters = JSON.stringify(Object.fromEntries(['q', 'store', 'plan', 'status', 'recruiter', 'level', 'region', 'department'].filter(k => typeof q[k] === 'string' && q[k]).map(k => [k, String(q[k]).slice(0, 40)])));
    await (await getPool()).request().input('e', sql.NVarChar(256), p.email).input('role', sql.VarChar(20), p.role).input('ip', sql.VarChar(64), req.ip)
      .input('n', sql.NVarChar(1000), String(rs.recordset.length)).input('note', sql.NVarChar(300), filters.slice(0, 300))
      .query(`INSERT INTO vm.audit_log (user_email, role, ip, action, field, new_value, note) VALUES (@e, @role, @ip, 'EXPORT', 'rows', @n, @note)`);
    req.log.info({ user: p.email, rows: rs.recordset.length }, 'vacancy export');
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date()).replace(/-/g, '');
    return reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('Content-Disposition', `attachment; filename="TA-Connect_Vacancy_${day}.xlsx"`).header('Cache-Control', 'no-store').send(buf);
  });

  app.get('/api/vacancies/:id', async (req, reply) => {
    const id = Number((req.params as any).id); const r = await getOne(id);
    if (!r || !canSeeStore(req.principal, r.store_code.trim())) return reply.code(404).send({ error: 'not_found' });
    return shape(req.principal, r);
  });

  app.post('/api/vacancies', async (req, reply) => {
    const p = req.principal; const b = (req.body ?? {}) as Row;
    if (!canReportVacancy(p.role)) return reply.code(403).send({ error: 'forbidden', message: 'role นี้เพิ่มตำแหน่งไม่ได้' });
    const store = String(b.store_code ?? '');
    if (!canSeeStore(p, store)) return reply.code(403).send({ error: 'forbidden_store', message: 'เพิ่มตำแหน่งได้เฉพาะสาขาของตัวเอง' });
    const isAdmin = canAddPosition(p.role);
    // only ADMIN may touch the Budget or create a position without a vacancy
    if (!isAdmin && (b.add_to_budget !== undefined || b.create_vacancy !== undefined || b.budget_hc !== undefined)) return reply.code(403).send({ error: 'forbidden', message: 'เฉพาะ ADMIN เพิ่มตำแหน่งเข้า Budget ได้' });
    const addBudget = isAdmin && b.add_to_budget === true;
    const createVacancy = !(isAdmin && b.create_vacancy === false);
    const [clean, errors] = await cleanFields(b, [...CORE_FIELDS, ...HR_FIELDS]);
    for (const k of createVacancy ? ['department', 'level', 'position_title'] : ['department', 'level']) if (!clean[k]) errors.add(`${k} จำเป็นต้องกรอก`, detail('field_required', k));
    if (!createVacancy && !addBudget) errors.add('ต้องเลือกสร้าง Vacancy หรือเพิ่มเข้า Budget อย่างน้อยหนึ่งอย่าง', detail('pick_one', 'create_vacancy'));
    const budgetHc = addBudget ? Number(b.budget_hc) : 0;
    if (addBudget && (!Number.isInteger(budgetHc) || budgetHc < 1 || budgetHc > 999)) errors.add('Budget HC ต้องเป็นจำนวนเต็ม 1–999', detail('int_out_of_range', 'budget_hc', { min: 1, max: 999 }));
    if (clean.headcount === undefined) clean.headcount = 1;
    // a plan chosen at creation gets its default status (Internal -> In Progress, Hold -> Hold, External -> waits for TA); Hold needs a Note
    const newNote = typeof b.note === 'string' ? b.note.trim() : '';
    let newComment: string | null = null;
    if (createVacancy && clean.fulfillment_plan) {
      clean.recruitment_status = defaultStatus(clean.fulfillment_plan);
      if (statusGroup(clean.fulfillment_plan) === 'hold') {
        const nf = noteFaultFor(newNote, 1800, { plan: 'Hold' });
        if (nf) errors.add(`แผนการเติมอัตรา Hold ต้องกรอก Note/Comment: ${nf[0]}`, nf[1]); else newComment = `Hold: ${newNote}`;
      }
    }
    // every way of opening a position carries the reason + the two dates (not needed for an ADMIN Budget-only add)
    let info: OpenInfo | null = null; const lkx = await lookups();
    if (createVacancy) { const [i, ie] = openInfoFrom(b, lkx); info = i; errors.addAll(ie); }
    if (errors.length) return reply.code(422).send(errors.body());
    // default Recruiter (owner) of the department, configured by ADMIN
    if (createVacancy) {
      const own = await (await getPool()).request().input('d', sql.NVarChar(80), clean.department).query(`SELECT recruiter FROM vm.department_owner WHERE department = @d`);
      const o = own.recordset[0] && recruiterCache.byLower.get(String(own.recordset[0].recruiter).trim().toLowerCase()); if (o) clean.recruiter = o; // only an active master name
    }

    const pool = await getPool(); const tx = new sql.Transaction(pool); await tx.begin();
    try {
      const by = () => new sql.Request(tx).input('store', sql.Char(3), store).input('dept', sql.NVarChar(80), clean.department).input('lvl', sql.NVarChar(60), clean.level)
        .input('e', sql.NVarChar(256), p.email).input('n', sql.NVarChar(200), actor(p)).input('r', sql.VarChar(20), p.role).input('ip', sql.VarChar(64), req.ip);
      let budget: Row | null = null;
      if (!isAdmin) {
        // the structure is fixed by the Budget: the group must exist and the open vacancies (+ the new one) must fit in budget_hc
        const g = (await by().input('hc', sql.Int, clean.headcount).query(`SELECT b.budget_hc,
            (SELECT COALESCE(SUM(v.headcount), 0) FROM vm.vacancy v WITH (UPDLOCK, HOLDLOCK) WHERE v.store_code = b.store_code AND v.department = b.department AND v.level = b.level AND v.is_open = 1) AS open_hc
          FROM core.manpower_budget b WHERE b.store_code = @store AND b.department = @dept AND b.level = @lvl`)).recordset[0];
        if (!g || g.open_hc + clean.headcount > g.budget_hc) { await tx.rollback(); return reply.code(422).send(outOfBudgetBody(OUT_OF_BUDGET)); }
      }
      if (addBudget) {
        if (!(await by().query(`SELECT 1 AS x FROM core.store WHERE store_code = @store`)).recordset.length) { await tx.rollback(); return reply.code(422).send({ error: 'validation', errors: ['ไม่พบสาขานี้'], error_details: [detail('store_not_found', 'store_code')] }); }
        // upsert: a group that already exists gets budget_hc increased; the row becomes a 'Manual' row so the seed never overwrites or deletes it
        const old = (await by().query(`SELECT budget_hc FROM core.manpower_budget WITH (UPDLOCK, HOLDLOCK) WHERE store_code = @store AND department = @dept AND level = @lvl`)).recordset[0];
        const next = (old?.budget_hc ?? 0) + budgetHc;
        if (old) await by().input('hc', sql.Int, next).query(`UPDATE core.manpower_budget SET budget_hc = @hc, budget_phase = 'Manual', src_pos = N'Added by Admin', updated_at = SYSUTCDATETIME(), updated_by = @e WHERE store_code = @store AND department = @dept AND level = @lvl`);
        else await by().input('hc', sql.Int, next).query(`INSERT INTO core.manpower_budget (store_code, department, level, budget_hc, src_dept, src_pos, budget_phase, updated_by) VALUES (@store, @dept, @lvl, @hc, @dept, N'Added by Admin', 'Manual', @e)`);
        await by().input('old', sql.NVarChar(1000), old ? String(old.budget_hc) : null).input('new', sql.NVarChar(1000), String(next)).input('note', sql.NVarChar(300), `Budget ${store} · ${clean.department} · ${clean.level}${old ? '' : ' (กลุ่มใหม่)'}`.slice(0, 300))
          .query(`INSERT INTO vm.audit_log (user_email, acting_name, role, ip, action, field, old_value, new_value, note) VALUES (@e, @n, @r, @ip, 'BUDGET', 'budget_hc', @old, @new, @note)`);
        budget = { store_code: store, department: clean.department, level: clean.level, budget_hc: next, added: budgetHc };
      }
      if (!createVacancy) { await tx.commit(); publish({ type: 'vacancy.created', id: 0, store_code: store, by: actor(p), at: new Date().toISOString() }); return reply.code(201).send({ budget }); }
      // a Budget group that already has a closed vacancy gets a NEW CYCLE of that vacancy (history kept), never a second vacancy
      const closedRow = (await by().query(`SELECT TOP 1 vacancy_id FROM vm.vacancy WITH (UPDLOCK, HOLDLOCK) WHERE store_code = @store AND department = @dept AND level = @lvl AND is_open = 0 ORDER BY vacancy_id DESC`)).recordset[0];
      let id: number; let reopened = false;
      if (closedRow) {
        id = closedRow.vacancy_id; reopened = true;
        const st = await startNewCycle(tx, id, { info: info!, label: reasonLabel(lkx, info!.reason), name: actor(p), p, ip: req.ip, plan: clean.fulfillment_plan ?? null, status: clean.recruitment_status ?? null, headcount: clean.headcount });
        if (!st) { await tx.rollback(); return reply.code(409).send({ error: 'cycle_open', message: 'รอบปัจจุบันยังไม่ปิด', error_details: [detail('cycle_open')] }); }
      } else {
        const keys = Object.keys(clean); const rq = new sql.Request(tx);
        rq.input('store', sql.Char(3), store).input('by', sql.NVarChar(256), p.email).input('name', sql.NVarChar(200), actor(p));
        keys.forEach((k, i) => rq.input(`p${i}`, k === 'headcount' ? sql.Int : DATE_FIELDS.has(k) ? sql.Date : sql.NVarChar(1000), clean[k]));
        const ins = await rq.query(`INSERT INTO vm.vacancy (store_code, ${keys.join(',')}, updated_by, acting_name)
          OUTPUT inserted.vacancy_id VALUES (@store, ${keys.map((_, i) => `@p${i}`).join(',')}, @by, @name)`);
        id = ins.recordset[0].vacancy_id;
        await new sql.Request(tx).input('id', sql.Int, id).input('e', sql.NVarChar(256), p.email).input('n', sql.NVarChar(200), actor(p))
          .input('r', sql.VarChar(20), p.role).input('ip', sql.VarChar(64), req.ip)
          .input('vr', sql.VarChar(30), info!.reason).input('vn', sql.NVarChar(200), info!.note).input('ie', sql.Date, info!.incumbent).input('rs', sql.Date, info!.start)
          .input('iv', sql.NVarChar(1000), infoText(info!, reasonLabel(lkx, info!.reason)))
          .query(`INSERT INTO vm.audit_log (user_email, acting_name, role, ip, vacancy_id, action) VALUES (@e, @n, @r, @ip, @id, 'CREATE');
                  INSERT INTO vm.audit_log (user_email, acting_name, role, ip, vacancy_id, action, field, new_value) VALUES (@e, @n, @r, @ip, @id, 'UPDATE', 'vacancy_info', @iv);
                  INSERT INTO vm.vacancy_cycle (vacancy_id, cycle_no, opened_at, recruiting_started_at, vacancy_reason, vacancy_reason_note, incumbent_effective_date, requested_start_date)
                    VALUES (@id, 1, SYSUTCDATETIME(), ${isActiveStatus(clean.recruitment_status) ? 'SYSUTCDATETIME()' : 'NULL'}, @vr, @vn, @ie, @rs);
                  ${clean.recruitment_status ? 'UPDATE vm.vacancy SET recruitment_status_changed_at = SYSUTCDATETIME(), recruitment_status_changed_by = @n WHERE vacancy_id = @id;' : ''}`);
      }
      if (newComment) await new sql.Request(tx).input('id', sql.Int, id).input('b', sql.NVarChar(2000), newComment).input('n', sql.NVarChar(200), actor(p)).input('e', sql.NVarChar(256), p.email).input('r', sql.VarChar(20), p.role)
        .query(`INSERT INTO vm.vacancy_comment (vacancy_id, body, author_name, author_email, author_role) VALUES (@id, @b, @n, @e, @r)`);
      await tx.commit();
      publish({ type: 'vacancy.created', id, store_code: store, by: actor(p), at: new Date().toISOString() });
      const out = shape(p, (await getOne(id))!);
      return reply.code(201).send({ ...out, reopened, ...(budget ? { budget } : {}) });
    } catch (e) { await tx.rollback(); throw e; }
  });

  app.patch('/api/vacancies/:id', async (req, reply) => {
    const p = req.principal; const id = Number((req.params as any).id); const b = (req.body ?? {}) as Row;
    const cur = await getOne(id);
    if (!cur || !canSeeStore(p, cur.store_code.trim())) return reply.code(404).send({ error: 'not_found' });
    const rawChanges = (b.changes ?? {}) as Row; const allowed = editableFields(p.role);
    const hasStatus = Object.prototype.hasOwnProperty.call(rawChanges, 'recruitment_status');
    const { recruitment_status: rawStatus, ...changes } = rawChanges; // status has its own plan-dependent rules below
    const denied = Object.keys(changes).filter(k => !allowed.includes(k));
    if (denied.length) return reply.code(403).send({ error: 'forbidden_fields', fields: denied, message: `role ${p.role} แก้ฟิลด์เหล่านี้ไม่ได้`, error_details: denied.map(f => detail('field_not_allowed', f)) });
    if (typeof b.row_version !== 'string' || !/^\d{1,19}$/.test(b.row_version)) return reply.code(400).send({ error: 'row_version_required', got: typeof b.row_version === 'string' ? b.row_version.length : typeof b.row_version });
    const [clean, errors] = await cleanFields(changes, allowed);
    if (errors.length) return reply.code(422).send(errors.body());
    const fail = (m: string, d: ErrorDetail, code = 422) => reply.code(code).send(single(m, d));
    const notes: Record<string, string> = {}; const CLEARED = 'ล้างเพราะเปลี่ยนแผนการเติมอัตรา';
    const planChanged = 'fulfillment_plan' in clean && clean.fulfillment_plan !== cur.fulfillment_plan;
    const finalPlan: string | null = 'fulfillment_plan' in clean ? clean.fulfillment_plan : cur.fulfillment_plan;
    const cycleClosed = !!cur.cycle_closed_at;
    const today = bangkokDay();
    // Promote/Transfer status field only applies to Internal plans: clear it when the plan moves elsewhere
    if ('fulfillment_plan' in clean && !INTERNAL_PLANS.has(clean.fulfillment_plan) && cur.internal_status && !('internal_status' in clean) && allowed.includes('internal_status')) { clean.internal_status = null; notes.internal_status = CLEARED; }

    // ---- Recruitment Status by plan. External -> TA/ADMIN; Internal -> HR (In Progress -> Done needs effective date + Note); Hold -> automatic (Note required) ----
    const group = statusGroup(finalPlan);
    let effective: string | null | undefined; // undefined = effective date unchanged
    let comment: string | null = null;        // Note saved to the notes system together with the change
    const note = typeof b.note === 'string' ? b.note.trim() : '';
    const noteProblem = (params: ErrorParams) => noteFaultFor(note, 1800, params);
    if (planChanged) {
      if (hasStatus) return fail('เปลี่ยนแผนการเติมอัตราแล้วระบบตั้งสถานะเริ่มต้นให้อัตโนมัติ ส่งสถานะมาพร้อมกันไม่ได้', detail('plan_status_auto', 'recruitment_status'));
      if (cycleClosed) return fail('ตำแหน่งนี้ปิดแล้ว เปลี่ยนแผนการเติมอัตราไม่ได้ — ใช้ "เปิดหาทดแทน"', detail('plan_closed', 'fulfillment_plan'));
      if (statusGroup(finalPlan) === 'hold') { const m = noteProblem({ plan: 'Hold' }); if (m) return fail(`แผนการเติมอัตรา Hold ต้องกรอก Note/Comment: ${m[0]}`, m[1]); comment = `Hold: ${note}`; }
      const def = defaultStatus(finalPlan);
      clean.recruitment_status = def; notes.recruitment_status = def ? `ตั้งสถานะเริ่มต้นตามแผนการเติมอัตรา (${finalPlan})` : CLEARED;
      effective = null;
    } else if (hasStatus) {
      if (rawStatus !== null && typeof rawStatus !== 'string') return fail('สถานะต้องเป็นข้อความ', detail('status_type', 'recruitment_status'));
      const value = rawStatus === null || rawStatus.trim() === '' ? null : rawStatus.trim();
      if (group === 'none') { if (value !== null) return fail(`แผนการเติมอัตรา "${finalPlan ?? '-'}" ไม่มีสถานะ (ต้องเว้นว่าง)`, detail('status_none_expected', 'recruitment_status', { plan: clip(finalPlan ?? '-') })); }
      else if (group === 'hold') return fail('สถานะ Hold ตั้งอัตโนมัติตามแผนการเติมอัตรา (เปลี่ยนแผนการเติมอัตราเพื่อเปลี่ยนสถานะ)', detail('status_hold_auto', 'recruitment_status'));
      else {
        if (value !== null) {
          const lk = await lookups(); const dom = group === 'external' ? 'recruitment_status' : 'internal_progress';
          if (!allowedStatuses(finalPlan).includes(value) || !lk.map[dom]?.has(value)) return fail(`สถานะ "${value}" ไม่ตรงกับแผนการเติมอัตรา "${finalPlan}"`, detail('status_not_allowed', 'recruitment_status', { status: clip(value), plan: clip(finalPlan) }));
        }
        if (!canEditStatus(p.role, group)) return reply.code(403).send({ error: 'forbidden_fields', fields: ['recruitment_status'], message: group === 'external' ? 'สถานะ External จัดการโดย TA / ADMIN เท่านั้น' : `role ${p.role} แก้สถานะของแผนการเติมอัตรานี้ไม่ได้`, error_details: [detail('status_edit_not_allowed', 'recruitment_status', { group })] });
        if (group === 'internal') {
          if (value === null) return fail('Internal แผนการเติมอัตราต้องมีสถานะ (In Progress / Done)', detail('status_required_internal', 'recruitment_status'));
          if (cycleClosed) return fail('ตำแหน่งนี้ปิดแล้ว (ถึงวันที่มีผลแล้ว) เปลี่ยนสถานะไม่ได้ — ใช้ "เปิดหาทดแทน"', detail('status_closed', 'recruitment_status'));
          if (isInternalDone(value) && cur.recruitment_status !== value) {
            if (!validDay(b.effective_date)) return fail(`${value} ต้องระบุ "วันที่มีผล" (YYYY-MM-DD)`, detail('effective_date_required', 'effective_date', { status: clip(value), format: 'YYYY-MM-DD' }));
            const m = noteProblem({ status: clip(value) }); if (m) return fail(`${value} ต้องกรอก Note/Comment: ${m[0]}`, m[1]);
            effective = b.effective_date; comment = `${value} · มีผล ${thaiDay(b.effective_date)} — ${note}`; notes.recruitment_status = `วันที่มีผล ${thaiDay(b.effective_date)}`;
          } else if (value === 'In Progress' && isInternalDone(cur.recruitment_status)) { effective = null; notes.recruitment_status = 'เปลี่ยนกลับก่อนวันที่มีผล (ล้างวันที่มีผล)'; }
        }
        clean.recruitment_status = value;
      }
    }
    const diff = Object.keys(clean).filter(k => String(clean[k] ?? '') !== String(cur[k] ?? ''));
    // optimistic lock first: a stale row_version is a conflict even when nothing would change
    if (String(b.row_version) !== String(cur.row_version)) return reply.code(409).send({ error: 'conflict', message: 'มีคนแก้ไขแถวนี้ไปแล้ว', current: shape(p, cur) });
    if (!diff.length) return { ...shape(p, cur), changed: [], cleared: [] };

    const pool = await getPool(); const tx = new sql.Transaction(pool); await tx.begin();
    try {
      const rq = new sql.Request(tx);
      rq.input('id', sql.Int, id).input('rv', sql.BigInt, b.row_version)
        .input('by', sql.NVarChar(256), p.email).input('name', sql.NVarChar(200), actor(p));
      diff.forEach((k, i) => rq.input(`p${i}`, k === 'headcount' ? sql.Int : DATE_FIELDS.has(k) ? sql.Date : sql.NVarChar(1000), clean[k]));
      const up = await rq.query(`UPDATE vm.vacancy SET ${diff.map((k, i) => `${k} = @p${i}`).join(', ')},
        ${diff.includes('recruitment_status') ? 'recruitment_status_changed_at = SYSUTCDATETIME(), recruitment_status_changed_by = @name,' : ''}
        updated_at = SYSUTCDATETIME(), updated_by = @by, acting_name = @name
        WHERE vacancy_id = @id AND CAST(row_version AS bigint) = @rv`);
      if (up.rowsAffected[0] === 0) { await tx.rollback(); return reply.code(409).send({ error: 'conflict', message: 'มีคนแก้ไขแถวนี้ไปแล้ว', current: shape(p, (await getOne(id))!) }); }
      const audit = (k: string, o: string | null, n: string | null, note: string | null) => new sql.Request(tx).input('id', sql.Int, id).input('e', sql.NVarChar(256), p.email).input('n', sql.NVarChar(200), actor(p))
        .input('r', sql.VarChar(20), p.role).input('ip', sql.VarChar(64), req.ip).input('f', sql.VarChar(60), k).input('o', sql.NVarChar(1000), o).input('nv', sql.NVarChar(1000), n).input('note', sql.NVarChar(300), note)
        .query(`INSERT INTO vm.audit_log (user_email, acting_name, role, ip, vacancy_id, action, field, old_value, new_value, note) VALUES (@e,@n,@r,@ip,@id,'UPDATE',@f,@o,@nv,@note)`);
      for (const k of diff) await audit(k, cur[k] === null || cur[k] === undefined ? null : String(cur[k]), clean[k] === null ? null : String(clean[k]), notes[k] ?? null);
      const finalStatus: string | null = 'recruitment_status' in clean ? clean.recruitment_status : cur.recruitment_status;
      const effFinal: string | null = effective !== undefined ? effective : (cur.effective_date ?? null);
      if (effective !== undefined && (effective ?? null) !== (cur.effective_date ?? null)) await audit('effective_date', cur.effective_date ?? null, effective, effective ? 'วันที่มีผลของสถานะ Done' : 'ล้างวันที่มีผล');
      if (comment) await new sql.Request(tx).input('id', sql.Int, id).input('b', sql.NVarChar(2000), comment).input('n', sql.NVarChar(200), actor(p)).input('e', sql.NVarChar(256), p.email).input('r', sql.VarChar(20), p.role)
        .query(`INSERT INTO vm.vacancy_comment (vacancy_id, body, author_name, author_email, author_role) VALUES (@id, @b, @n, @e, @r)`);
      if (diff.includes('fulfillment_plan') || diff.includes('recruitment_status') || effective !== undefined) {
        const done = isInternalDone(finalStatus) && !!effFinal;
        const closeNow = finalStatus === 'Closed' || (done && effFinal! <= today);
        await syncCycle(tx, id, { closed: closeNow, closedOn: done && closeNow ? effFinal : null, started: diff.includes('recruitment_status') && isActiveStatus(finalStatus), effective: done ? effFinal : null });
      }
      await tx.commit();
    } catch (e) { await tx.rollback(); throw e; }
    publish({ type: 'vacancy.updated', id, store_code: cur.store_code.trim(), by: actor(p), at: new Date().toISOString() });
    return { ...shape(p, (await getOne(id))!), changed: diff, cleared: diff.filter(k => notes[k]) };
  });

  // weekly confirmation: HR confirms all open vacancies of one store are still accurate
  app.post('/api/stores/:code/confirm', async (req, reply) => {
    const p = req.principal; const code = String((req.params as any).code); const b = (req.body ?? {}) as Row;
    if (p.role !== 'HR_STORE' && p.role !== 'AREA_HR' && p.role !== 'ADMIN') return reply.code(403).send({ error: 'forbidden' });
    if (!canSeeStore(p, code)) return reply.code(403).send({ error: 'forbidden_store' });
    const r = await (await getPool()).request().input('s', sql.Char(3), code).input('by', sql.NVarChar(256), p.email).input('n', sql.NVarChar(200), actor(p))
      .query(`UPDATE vm.vacancy SET last_confirmed_on = CONVERT(date, SYSDATETIMEOFFSET() AT TIME ZONE 'SE Asia Standard Time'), updated_at = SYSUTCDATETIME(), updated_by = @by, acting_name = @n
              WHERE store_code = @s AND is_open = 1`);
    await (await getPool()).request().input('e', sql.NVarChar(256), p.email).input('n', sql.NVarChar(200), actor(p)).input('r', sql.VarChar(20), p.role)
      .input('ip', sql.VarChar(64), req.ip).input('s', sql.NVarChar(1000), code)
      .query(`INSERT INTO vm.audit_log (user_email, acting_name, role, ip, vacancy_id, action, field, new_value) VALUES (@e, @n, @r, @ip, NULL, 'CONFIRM', 'store', @s)`);
    publish({ type: 'vacancy.updated', id: 0, store_code: code, by: actor(p), at: new Date().toISOString() });
    return { confirmed: r.rowsAffected[0], store_code: code, confirmed_on: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date()) };
  });

  const NONE_PLAN = '__none__';
  /** /api/kpi filters: region (regional_group, '__none__' = none), store (3 characters), department (1-80 characters). A key that is present must be a valid string. */
  const kpiFilterProblems = (q: Record<string, unknown>): Problems => {
    const pr = new Problems();
    const has = (k: string) => Object.prototype.hasOwnProperty.call(q, k);
    if (has('store') && !(typeof q.store === 'string' && q.store.length === 3)) pr.add('store ต้องเป็นรหัสสาขา 3 ตัวอักษร', detail('invalid_value', 'store'));
    if (has('department')) {
      if (typeof q.department !== 'string' || q.department.trim() === '') pr.add('department ต้องไม่ว่าง', detail('invalid_value', 'department'));
      else if (q.department.length > 80) pr.add('department ยาวเกิน 80 ตัวอักษร', detail('text_too_long', 'department', { max: 80 }));
    }
    if (has('region')) {
      if (typeof q.region !== 'string' || q.region.trim() === '') pr.add('region ต้องไม่ว่าง', detail('invalid_value', 'region'));
      else if (q.region.length > 60) pr.add('region ยาวเกิน 60 ตัวอักษร', detail('text_too_long', 'region', { max: 60 }));
    }
    return pr;
  };
  app.get('/api/kpi', async (req, reply) => {
    const p = req.principal; const q = req.query as Record<string, unknown>;
    const bad = kpiFilterProblems(q); if (bad.length) return reply.code(422).send(bad.body());
    const f = { store: typeof q.store === 'string' ? q.store : '', region: typeof q.region === 'string' ? q.region : '', department: typeof q.department === 'string' ? q.department : '' };
    const rq = (await getPool()).request();
    const rs = await rq.query(`SELECT v.store_code, s.subregion, s.regional_group, v.headcount, v.fulfillment_plan,
        v.internal_status, v.recruitment_status, v.is_open,
        DATEDIFF(day, v.last_confirmed_on, ${BKK_TODAY}) AS since_confirm,
        v.recruiter, c.recruiting_started_at, c.closed_at,
        ${AGING_DAYS} AS aging_days
      ${FROM} WHERE ${[scopeSql(p, rq), NOT_VOID_ONLY('v'), ...dimFilters(rq, f)].join(' AND ')}`);
    const rows = rs.recordset; const by = (f: (r: Row) => string) => rows.reduce((m: Record<string, number>, r) => { const k = f(r); m[k] = (m[k] ?? 0) + 1; return m; }, {});
    const open = rows.filter(r => r.is_open);
    const dqRows = rows.filter(r => dqIssues(r as unknown as VacancyRules).length > 0).length;
    const region = (r: Row) => r.regional_group ?? '-';
    const cycleOpen = rows.filter(r => !r.closed_at);                      // current cycle not closed
    const ordered = (keys: string[], f: (r: Row) => string, src: Row[]) => { const m: Record<string, number> = Object.fromEntries(keys.map(k => [k, 0])); for (const r of src) { const k = f(r); if (k in m) m[k]++; } return m; };
    // Aging: open cycles that have started recruiting, counted from recruiting_started_at (Bangkok days); not started shown separately
    const bucket = (d: number) => (d <= 30 ? '0-30' : d <= 60 ? '31-60' : d <= 90 ? '61-90' : '>90');
    const aging = ordered(['0-30', '31-60', '61-90', '>90', 'ยังไม่เริ่มสรรหา'], r => (r.recruiting_started_at ? bucket(r.aging_days) : 'ยังไม่เริ่มสรรหา'), cycleOpen);
    // Pipeline (TA): External Recruit, open cycle, every stage in order even when 0
    const NONE = 'ยังไม่ระบุสถานะ';
    const pipeline = ordered([NONE, 'Recruiting', 'Review CV', 'Interview', 'Hiring', 'Onboarding'], r => r.recruitment_status ?? NONE,
      cycleOpen.filter(r => statusGroup(r.fulfillment_plan) === 'external'));
    // Internal (Promote / Transfer): In Progress / Done pending its effective date (cycle still open = still vacant) / Done (cycle closed).
    // A status that does not fit the plan (DQ "สถานะไม่ตรงกับ Plan") is left out, so every number equals its drill-down list.
    const internalRows = rows.filter(r => statusGroup(r.fulfillment_plan) === 'internal');
    const pipeline_internal = ordered(['In Progress', 'Done (รอมีผล)', 'Done'], r => (r.recruitment_status === 'In Progress' ? 'In Progress' : isInternalDone(r.recruitment_status) ? (r.closed_at ? 'Done' : 'Done (รอมีผล)') : ''), internalRows);
    // Time to Fill: average days from recruiting_started_at to closed_at over the closed cycles that HAVE a recruiting_started_at (history included), not voided and not test;
    // a reopened vacancy counts each of its eligible cycles separately. Limited by the user's store scope (scopeSql) and the Region / Store / Department filters (dimFilters).
    const ttfSql = (rq: sql.Request, select: string, tail = '') => rq.query(`SELECT ${select}
      FROM vm.vacancy_cycle cy JOIN vm.vacancy v ON v.vacancy_id = cy.vacancy_id JOIN core.store s ON s.store_code = v.store_code
      WHERE cy.closed_at IS NOT NULL AND cy.voided_at IS NULL AND cy.is_test = 0 AND cy.recruiting_started_at IS NOT NULL AND ${[scopeSql(p, rq), ...dimFilters(rq, f)].join(' AND ')} ${tail}`);
    const AVG_DAYS = `AVG(CAST(DATEDIFF(minute, cy.recruiting_started_at, cy.closed_at) AS float)) / 1440.0 AS avg_days`;
    const ttf = await ttfSql((await getPool()).request(), `COUNT(*) AS n, ${AVG_DAYS}`);
    const t = ttf.recordset[0];
    // same definition split by the vacancy's plan: external = External Recruit, internal = Internal Promote + Internal Transfer (Hold / no plan belong to neither, so the two cycle counts can add up to less than time_to_fill.cycles)
    const ttfg = await ttfSql((await getPool()).request(), `CASE WHEN ${EXTERNAL_PLAN_SQL} THEN 'external' WHEN ${INTERNAL_PLAN_SQL} THEN 'internal' ELSE 'other' END AS g, COUNT(*) AS n, ${AVG_DAYS}`, 'GROUP BY CASE WHEN ' + EXTERNAL_PLAN_SQL + ` THEN 'external' WHEN ` + INTERNAL_PLAN_SQL + ` THEN 'internal' ELSE 'other' END`);
    const ttfGroup = (g: string) => { const r = ttfg.recordset.find((x: Row) => x.g === g); return { cycles: r ? Number(r.n) : 0, avg_days: r?.n ? Math.round(r.avg_days * 10) / 10 : null }; };
    // Workload per Recruiter: open vacancies and the average aging of their started, still-open cycles
    const wl = new Map<string, { n: number; ag: number[] }>();
    for (const r of open) {
      const k = typeof r.recruiter === 'string' && r.recruiter.trim() ? r.recruiter.trim() : '';
      const e = wl.get(k) ?? { n: 0, ag: [] }; e.n++;
      if (!r.closed_at && r.recruiting_started_at) e.ag.push(r.aging_days);
      wl.set(k, e);
    }
    const workload = [...wl.entries()].map(([name, e]) => ({ recruiter: name || null, open: e.n, avg_aging: e.ag.length ? Math.round((e.ag.reduce((a, b) => a + b, 0) / e.ag.length) * 10) / 10 : null, aging_n: e.ag.length,
      unlisted: !!name && !recruiterCache.byLower.has(name.toLowerCase()) })).sort((a, b) => b.open - a.open || String(a.recruiter).localeCompare(String(b.recruiter), 'th'));
    // summary by status of the position: closed ("ไม่ว่าง") rows first, the rest by Fulfillment Plan; the parts add up to the total
    const CLOSED_KEY = '__closed__';
    const planKeys = [...(await lookups()).list.fulfillment_plan?.map(o => o.code) ?? [], NONE_PLAN, CLOSED_KEY];
    const by_plan = ordered(planKeys, r => (r.is_open ? (r.fulfillment_plan ?? NONE_PLAN) : CLOSED_KEY), rows);
    // positions in the user's Manpower Budget (SUM budget_hc of the stores in scope): shown beside "total" so the card says where the number comes from. Does not change any other number.
    // (same Region / Store / Department filters as the rest; Level is not a filter here)
    const budgetPositions = (await budgetRows(p, f)).reduce((a, r) => a + Number(r.budget_hc), 0);
    return {
      budget_positions_total: budgetPositions, as_of: new Date().toISOString(),
      total: rows.length, open: open.length,
      dq_rows: dqRows, dq_rate: rows.length ? dqRows / rows.length : 0,
      confirmed_7d: open.length ? open.filter(r => r.since_confirm !== null && r.since_confirm <= 7).length / open.length : 0,
      aging, by_region: by(region), pipeline, pipeline_internal, workload, by_plan,
      time_to_fill: { cycles: t.n, avg_days: t.n ? Math.round(t.avg_days * 10) / 10 : null },
      time_to_fill_by_group: { external: ttfGroup('external'), internal: ttfGroup('internal') },
    };
  });

  // ---- Manpower Budget vs open vacancy (rpt.v_budget_vs_vacancy). Same store scope as the vacancy list (HR_STORE / AREA_HR only see their stores). ----
  const budgetRows = async (p: Principal, q: Record<string, unknown>, extra = '') => {
    const rq = (await getPool()).request(); const where = [scopeSql(p, rq, 's')];
    const str = (k: string, max: number) => (typeof q[k] === 'string' && q[k] ? (q[k] as string).slice(0, max) : '');
    const store = str('store', 3), region = str('region', 60), subregion = str('subregion', 60), level = str('level', 60), department = str('department', 80);
    if (store) { rq.input('store', sql.Char(3), store); where.push('b.store_code = @store'); }
    if (region === NONE) where.push('s.regional_group IS NULL'); else if (region) { rq.input('region', sql.NVarChar(60), region); where.push('s.regional_group = @region'); }
    if (subregion === NONE) where.push('s.subregion IS NULL'); else if (subregion) { rq.input('subregion', sql.NVarChar(60), subregion); where.push('s.subregion = @subregion'); }
    if (level) { rq.input('level', sql.NVarChar(60), level); where.push('b.level = @level'); }
    if (department) { rq.input('department', sql.NVarChar(80), department); where.push('b.department = @department'); }
    const rs = await rq.query(`SELECT b.store_code, s.name_th AS store_name, s.regional_group, s.subregion, b.department, b.level, b.budget_hc, b.vacancy_hc, b.vacancy_rows,
        CAST(b.vacancy_rate AS float) AS vacancy_rate, b.no_budget
      FROM rpt.v_budget_vs_vacancy b JOIN core.store s ON s.store_code = b.store_code WHERE ${where.join(' AND ')} ${extra} ORDER BY b.store_code, b.department, b.level`);
    return rs.recordset.map(r => ({ ...r, store_code: String(r.store_code).trim(), no_budget: !!r.no_budget }));
  };

  app.get('/api/budget/summary', async req => {
    const rows = await budgetRows(req.principal, req.query as Record<string, unknown>);
    // rate = open vacancy HC of budgeted groups / budget HC (vacancies without a budget row are reported separately)
    const agg = (key: (r: Row) => string) => {
      const m = new Map<string, { budget_hc: number; vacancy_hc: number; vacancy_hc_budgeted: number; no_budget_hc: number }>();
      for (const r of rows) {
        const e = m.get(key(r)) ?? { budget_hc: 0, vacancy_hc: 0, vacancy_hc_budgeted: 0, no_budget_hc: 0 };
        e.budget_hc += r.budget_hc; e.vacancy_hc += r.vacancy_hc; if (r.no_budget) e.no_budget_hc += r.vacancy_hc; else e.vacancy_hc_budgeted += r.vacancy_hc;
        m.set(key(r), e);
      }
      return [...m.entries()].map(([k, e]) => ({ key: k, ...e, vacancy_rate: e.budget_hc ? e.vacancy_hc_budgeted / e.budget_hc : null }))
        .sort((a, b) => b.budget_hc - a.budget_hc || b.vacancy_hc - a.vacancy_hc || a.key.localeCompare(b.key, 'th'));
    };
    const total = agg(() => 'all')[0] ?? { budget_hc: 0, vacancy_hc: 0, vacancy_hc_budgeted: 0, no_budget_hc: 0, vacancy_rate: null };
    return {
      budget_hc: total.budget_hc, open_vacancy_hc: total.vacancy_hc, vacancy_hc_budgeted: total.vacancy_hc_budgeted, no_budget_hc: total.no_budget_hc,
      vacancy_rate: total.vacancy_rate,
      no_budget_groups: rows.filter(r => r.no_budget).length, over_budget_groups: rows.filter(r => !r.no_budget && r.vacancy_hc > r.budget_hc).length,
      by_level: agg(r => r.level), by_region: agg(r => r.regional_group ?? '-'), by_subregion: agg(r => r.subregion ?? '-'),
    };
  });

  // budget vs vacancy of one store (department x level), used by the drawer
  app.get('/api/budget/store/:code', async (req, reply) => {
    const code = String((req.params as any).code ?? '').slice(0, 3);
    if (!canSeeStore(req.principal, code)) return reply.code(404).send({ error: 'not_found' });
    return { store_code: code, rows: await budgetRows(req.principal, { store: code }) };
  });

  // vacancies (store x department x level groups) that have no budget row: ADMIN / TA only
  app.get('/api/budget/no-budget', async (req, reply) => {
    if (req.principal.role !== 'ADMIN' && req.principal.role !== 'TA') return reply.code(403).send({ error: 'forbidden', message: 'เฉพาะ ADMIN / TA' });
    const rows = (await budgetRows(req.principal, req.query as Record<string, unknown>, 'AND b.no_budget = 1')).sort((a, b) => b.vacancy_hc - a.vacancy_hc || a.store_code.localeCompare(b.store_code) || a.department.localeCompare(b.department));
    return { rows, groups: rows.length, open_vacancy_hc: rows.reduce((a, r) => a + r.vacancy_hc, 0) };
  });

  app.get('/api/vacancies/:id/audit', async (req, reply) => {
    const p = req.principal; const id = Number((req.params as any).id); const cur = await getOne(id);
    if (!cur || !canSeeStore(p, cur.store_code.trim())) return reply.code(404).send({ error: 'not_found' });
    const rs = await (await getPool()).request().input('id', sql.Int, id).query(
      `SELECT TOP (200) CONVERT(varchar(33), at_utc, 127) AS at_utc, acting_name, user_email, role, action, field, old_value, new_value, note, is_test FROM vm.audit_log WHERE vacancy_id = @id ${p.role === 'ADMIN' ? '' : 'AND is_test = 0'} ORDER BY audit_id DESC`);
    return { rows: rs.recordset.map(r => (canSeeRemark(p.role) || (r.field !== 'hr_remark' && r.field !== 'recruit_remark' && r.field !== 'vacancy_info') ? r : { ...r, old_value: null, new_value: null })) };
  });

  // recruitment cycles of a vacancy (a vacancy is reused when the position needs a replacement)
  app.get('/api/vacancies/:id/cycles', async (req, reply) => {
    const p = req.principal; const id = Number((req.params as any).id); const cur = await getOne(id);
    if (!cur || !canSeeStore(p, cur.store_code.trim())) return reply.code(404).send({ error: 'not_found' });
    const rs = await (await getPool()).request().input('id', sql.Int, id).query(`SELECT cycle_no, CONVERT(varchar(33), opened_at, 127) AS opened_at, reopen_reason, reopened_by, vacancy_reason, vacancy_reason_note,
        CONVERT(varchar(10), incumbent_effective_date, 23) AS incumbent_effective_date, CONVERT(varchar(10), requested_start_date, 23) AS requested_start_date,
        CONVERT(varchar(33), recruiting_started_at, 127) AS recruiting_started_at, CONVERT(varchar(33), closed_at, 127) AS closed_at,
        CONVERT(varchar(33), voided_at, 127) AS voided_at, voided_by, void_note,
        CASE WHEN recruiting_started_at IS NULL THEN NULL
             ELSE DATEDIFF(day, ${BKK_DATE('recruiting_started_at')}, COALESCE(${BKK_DATE('closed_at')}, ${BKK_TODAY})) END AS days
      , is_test FROM vm.vacancy_cycle WHERE vacancy_id = @id ${p.role === 'ADMIN' ? '' : 'AND is_test = 0'} ORDER BY cycle_no DESC`);
    // the free-text "other" reason may name people (PDPA): hidden from EXEC like notes
    return { rows: rs.recordset.map(r => (canSeeRemark(p.role) ? r : { ...r, reopen_reason: r.reopen_reason ? 'เปิดหาทดแทน' : null, vacancy_reason_note: null, void_note: null })) };
  });

  // reopen a closed vacancy as a new cycle ("เปิดหาทดแทน"): plan / status / recruiter reset, recruiter from the department default owner
  app.post('/api/vacancies/:id/reopen', async (req, reply) => {
    const p = req.principal; const id = Number((req.params as any).id); const b = (req.body ?? {}) as Row;
    const cur = await getOne(id);
    if (!cur || !canSeeStore(p, cur.store_code.trim())) return reply.code(404).send({ error: 'not_found' });
    if (!canReopen(p.role)) return reply.code(403).send({ error: 'forbidden', message: 'role นี้เปิดหาทดแทนไม่ได้' });
    const lk = await lookups(); const [info, infoErrors] = openInfoFrom(b, lk);
    if (!info) return reply.code(422).send(infoErrors.body({ message: infoErrors.errors[0] }));
    if (b.row_version !== undefined && String(b.row_version) !== String(cur.row_version)) return reply.code(409).send({ error: 'conflict', message: 'มีคนแก้ไขแถวนี้ไปแล้ว', current: shape(p, cur) });
    const name = actor(p);
    const pool = await getPool(); const tx = new sql.Transaction(pool); await tx.begin();
    try {
      // "cycle still open" (409) is answered before the Budget cap (422): an open vacancy counts itself in the group's open HC
      const st0 = (await new sql.Request(tx).input('id', sql.Int, id).query(`SELECT (SELECT TOP 1 closed_at FROM vm.vacancy_cycle WHERE vacancy_id = v.vacancy_id AND ${CYCLE_OK} ORDER BY cycle_no DESC) AS closed_at,
          (SELECT COUNT(*) FROM vm.vacancy_cycle WHERE vacancy_id = v.vacancy_id AND ${CYCLE_OK}) AS cycles, v.is_open FROM vm.vacancy v WHERE v.vacancy_id = @id`)).recordset[0];
      if (st0 && (st0.cycles ? !st0.closed_at : !!st0.is_open)) { await tx.rollback(); return reply.code(409).send({ error: 'cycle_open', message: 'รอบปัจจุบันยังไม่ปิด เปิดหาทดแทนไม่ได้', error_details: [detail('cycle_open')] }); }
      // same Budget rule as reporting a new position: the open vacancies of the group plus this one must fit budget_hc (ADMIN is not limited)
      if (!canAddPosition(p.role)) {
        const g = (await new sql.Request(tx).input('s', sql.Char(3), cur.store_code.trim()).input('d', sql.NVarChar(80), cur.department).input('l', sql.NVarChar(60), cur.level).query(`SELECT b.budget_hc,
            (SELECT COALESCE(SUM(v.headcount), 0) FROM vm.vacancy v WITH (UPDLOCK, HOLDLOCK) WHERE v.store_code = b.store_code AND v.department = b.department AND v.level = b.level AND v.is_open = 1) AS open_hc
          FROM core.manpower_budget b WHERE b.store_code = @s AND b.department = @d AND b.level = @l`)).recordset[0];
        if (!g || g.open_hc + cur.headcount > g.budget_hc) { await tx.rollback(); return reply.code(422).send(outOfBudgetBody(OUT_OF_BUDGET)); }
      }
      const started = await startNewCycle(tx, id, { info, label: reasonLabel(lk, info.reason), name, p, ip: req.ip });
      if (!started) { await tx.rollback(); return reply.code(409).send({ error: 'cycle_open', message: 'รอบปัจจุบันยังไม่ปิด เปิดหาทดแทนไม่ได้', error_details: [detail('cycle_open')] }); }
      await tx.commit();
    } catch (e) { await tx.rollback(); throw e; }
    publish({ type: 'vacancy.updated', id, store_code: cur.store_code.trim(), by: actor(p), at: new Date().toISOString() });
    return reply.code(201).send(shape(p, (await getOne(id))!));
  });


  // ---- ยกเลิกการแจ้ง: void a still-open cycle that HR reported by mistake. Nothing is deleted; the cycle is marked voided and the vacancy goes back to its state before the report ----
  app.post('/api/vacancies/:id/void', async (req, reply) => {
    const p = req.principal; const id = Number((req.params as any).id); const b = (req.body ?? {}) as Row;
    const cur = await getOne(id);
    if (!cur) return reply.code(404).send({ error: 'not_found' });
    const store = cur.store_code.trim();
    if (!canVoid(p.role) || !canSeeStore(p, store)) return reply.code(403).send({ error: 'forbidden', message: VOID_MSG.forbidden });
    const note = typeof b.note === 'string' ? b.note.trim() : '';
    if (note.length > 300) return reply.code(422).send(single(VOID_MSG.noteTooLong, detail('text_too_long', 'note', { max: 300 })));
    const name = actor(p);
    const pool = await getPool(); const tx = new sql.Transaction(pool); await tx.begin();
    try {
      const rq = () => new sql.Request(tx).input('id', sql.Int, id);
      let last = (await rq().query(`SELECT TOP 1 cycle_no, closed_at, voided_at FROM vm.vacancy_cycle WITH (UPDLOCK, HOLDLOCK) WHERE vacancy_id = @id ORDER BY cycle_no DESC`)).recordset[0];
      const v = (await rq().query(`SELECT fulfillment_plan, recruitment_status, recruiter, is_open FROM vm.vacancy WITH (UPDLOCK, HOLDLOCK) WHERE vacancy_id = @id`)).recordset[0];
      if (!last && v?.is_open) { // legacy open vacancy without a cycle row yet: it is cycle 1
        await rq().query(`INSERT INTO vm.vacancy_cycle (vacancy_id, cycle_no, opened_at) SELECT vacancy_id, 1, CAST(CAST(opened_on AS datetime2) AT TIME ZONE 'SE Asia Standard Time' AT TIME ZONE 'UTC' AS datetime2) FROM vm.vacancy WHERE vacancy_id = @id`);
        last = { cycle_no: 1, closed_at: null, voided_at: null };
      }
      if (last?.voided_at) { await tx.rollback(); return reply.code(409).send({ error: 'already_voided', message: VOID_MSG.already }); }
      if (!last || last.closed_at || !v?.is_open) { await tx.rollback(); return reply.code(409).send({ error: 'cycle_closed', message: VOID_MSG.closed }); }
      const no: number = last.cycle_no;
      const prev = (await rq().input('no', sql.Int, no).query(`SELECT TOP 1 CONVERT(varchar(10), effective_date, 23) AS eff, CONVERT(varchar(10), ${BKK_DATE('closed_at')}, 23) AS closed_day
        FROM vm.vacancy_cycle WHERE vacancy_id = @id AND cycle_no < @no AND ${CYCLE_OK} ORDER BY cycle_no DESC`)).recordset[0];
      await rq().input('no', sql.Int, no).input('n', sql.NVarChar(200), name).input('note', sql.NVarChar(300), note || null)
        .query(`UPDATE vm.vacancy_cycle SET voided_at = SYSUTCDATETIME(), voided_by = @n, void_note = @note WHERE vacancy_id = @id AND cycle_no = @no`);
      // back to the state before the report: cycle 1 -> "ไม่ว่าง" of its Budget group (no plan / status); cycle 2+ -> closed as the previous cycle left it
      let snap = parseSnapshot(null); let closedDay: string | null = null;
      if (prev) {
        const r0 = (await rq().input('pat', sql.NVarChar(40), `รอบที่ ${no}:%`).query(`SELECT TOP 1 old_value FROM vm.audit_log WHERE vacancy_id = @id AND action = 'REOPEN' AND new_value LIKE @pat ORDER BY audit_id DESC`)).recordset[0];
        snap = parseSnapshot(r0?.old_value); closedDay = prev.eff ?? prev.closed_day ?? null;
      }
      await rq().input('plan', sql.NVarChar(60), snap.plan).input('st', sql.NVarChar(60), snap.status).input('rec', sql.NVarChar(100), snap.recruiter)
        .input('hc', sql.Int, snap.headcount).input('sd', sql.Date, snap.startDate).input('cd', sql.Date, closedDay).input('by', sql.NVarChar(256), p.email).input('n', sql.NVarChar(200), name)
        .query(`UPDATE vm.vacancy SET fulfillment_plan = @plan, recruitment_status = @st, internal_status = NULL, recruiter = @rec, start_date = @sd, headcount = COALESCE(@hc, headcount),
            recruitment_status_changed_at = CASE WHEN @st IS NULL THEN NULL ELSE SYSUTCDATETIME() END, recruitment_status_changed_by = CASE WHEN @st IS NULL THEN NULL ELSE @n END,
            closed_on = COALESCE(@cd, ${BKK_TODAY}), updated_at = SYSUTCDATETIME(), updated_by = @by, acting_name = @n WHERE vacancy_id = @id`);
      await rq().input('e', sql.NVarChar(256), p.email).input('n', sql.NVarChar(200), name).input('r', sql.VarChar(20), p.role).input('ip', sql.VarChar(64), req.ip)
        .input('o', sql.NVarChar(1000), snapshotText({ plan: v.fulfillment_plan ?? null, status: v.recruitment_status ?? null, recruiter: v.recruiter ?? null, headcount: null, startDate: null }).replace(/; HC=-; เริ่มงาน=-$/, ''))
        .input('nv', sql.NVarChar(1000), `ยกเลิกการแจ้งรอบที่ ${no} · สาขา ${store}`).input('note', sql.NVarChar(300), note || null)
        .query(`INSERT INTO vm.audit_log (user_email, acting_name, role, ip, vacancy_id, action, field, old_value, new_value, note) VALUES (@e, @n, @r, @ip, @id, 'VOID', 'cycle', @o, @nv, @note)`);
      await tx.commit();
      publish({ type: 'vacancy.updated', id, store_code: store, by: name, at: new Date().toISOString() });
      return { vacancy_id: id, store_code: store, cycle_no: no, restored: prev ? 'closed' : 'filled' };
    } catch (e) { await tx.rollback(); throw e; }
  });

  // voids per store, last 90 days (ADMIN / TA): who reports wrongly. The list shows the latest ones with the note.
  app.get('/api/admin/voids', async (req, reply) => {
    const p = req.principal;
    if (p.role !== 'ADMIN' && p.role !== 'TA') return reply.code(403).send({ error: 'forbidden' });
    const pool = await getPool();
    const base = `FROM vm.vacancy_cycle cy JOIN vm.vacancy v ON v.vacancy_id = cy.vacancy_id JOIN core.store s ON s.store_code = v.store_code WHERE cy.is_test = 0 AND cy.voided_at >= DATEADD(day, -${VOID_DAYS}, SYSUTCDATETIME())`;
    const by = await pool.request().query(`SELECT v.store_code, s.name_th AS store_name, COUNT(*) AS n ${base} GROUP BY v.store_code, s.name_th ORDER BY COUNT(*) DESC, v.store_code`);
    const store = typeof (req.query as Row).store === 'string' ? String((req.query as Row).store).slice(0, 3) : '';
    const rq = pool.request(); if (store) rq.input('s', sql.Char(3), store);
    const recent = await rq.query(`SELECT TOP (50) v.vacancy_id, v.store_code, s.name_th AS store_name, v.department, v.level, v.position_title, cy.cycle_no, cy.voided_by, CONVERT(varchar(33), cy.voided_at, 127) AS voided_at, cy.void_note
      ${base} ${store ? 'AND v.store_code = @s' : ''} ORDER BY cy.voided_at DESC`);
    const stores = by.recordset.map(r => ({ store_code: String(r.store_code).trim(), store_name: r.store_name, count: r.n as number }));
    return { days: VOID_DAYS, total: stores.reduce((a, r) => a + r.count, 0), by_store: stores, recent: recent.recordset.map(r => ({ ...r, store_code: String(r.store_code).trim() })) };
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
    const body = typeof b.body === 'string' ? b.body.trim() : '';
    const noteErr = noteFault(body, 2000);
    if (noteErr) return reply.code(422).send(single(noteErr[0], noteErr[1]));
    const r = await (await getPool()).request().input('id', sql.Int, id).input('b', sql.NVarChar(2000), body).input('n', sql.NVarChar(200), actor(p))
      .input('e', sql.NVarChar(256), p.email).input('r', sql.VarChar(20), p.role)
      .query(`INSERT INTO vm.vacancy_comment (vacancy_id, body, author_name, author_email, author_role) OUTPUT inserted.comment_id, inserted.body, inserted.author_name, inserted.author_role,
              CONVERT(varchar(33), inserted.created_at, 127) AS created_at VALUES (@id, @b, @n, @e, @r)`);
    publish({ type: 'vacancy.updated', id, store_code: cur.store_code.trim(), by: actor(p), at: new Date().toISOString() });
    return reply.code(201).send(r.recordset[0]);
  });

  // ADMIN: default Recruiter (owner) per Department
  app.get('/api/admin/owners', async (req, reply) => {
    if (!canConfigureOwners(req.principal.role)) return reply.code(403).send({ error: 'forbidden' });
    const pool = await getPool();
    const rs = await pool.request().query(`SELECT d.department, o.recruiter, COUNT(v.vacancy_id) AS vacancies,
        SUM(CASE WHEN v.is_open = 1 AND (v.recruiter IS NULL OR v.recruiter = N'') THEN 1 ELSE 0 END) AS unassigned,
        CONVERT(varchar(33), MAX(o.updated_at), 127) AS updated_at, MAX(o.acting_name) AS acting_name
      FROM (SELECT DISTINCT department FROM vm.vacancy UNION SELECT department FROM vm.department_owner) d
      LEFT JOIN vm.department_owner o ON o.department = d.department
      LEFT JOIN vm.vacancy v ON v.department = d.department
      GROUP BY d.department, o.recruiter ORDER BY d.department`);
    return { rows: rs.recordset.map(r => ({ ...r, recruiter_unlisted: !!r.recruiter && !recruiterCache.byLower.has(String(r.recruiter).trim().toLowerCase()) })), recruiters: [...recruiterCache.byLower.values()].sort((x, y) => x.localeCompare(y, 'th')) };
  });

  // set (or clear, with empty recruiter) the owner of a department; fills still-empty open vacancies of that department
  app.put('/api/admin/owners', async (req, reply) => {
    const p = req.principal; const b = (req.body ?? {}) as Row;
    if (!canConfigureOwners(p.role)) return reply.code(403).send({ error: 'forbidden' });
    const dept = typeof b.department === 'string' ? b.department.trim() : '';
    let rec = typeof b.recruiter === 'string' ? b.recruiter.trim() : '';
    if (!dept || dept.length > 80 || rec.length > 100) return reply.code(422).send({ error: 'validation', errors: ['department / recruiter ไม่ถูกต้อง'], error_details: [detail('invalid_value', !dept || dept.length > 80 ? 'department' : 'recruiter')] });
    if (rec) { const canon = recruiterCache.byLower.get(rec.toLowerCase()); if (!canon) return reply.code(422).send({ error: 'validation', errors: [`Recruiter "${rec.slice(0, 60)}" ไม่อยู่ในรายชื่อ Recruiter (ที่ใช้งานอยู่)`], error_details: [detail('recruiter_unknown', 'recruiter', { value: clip(rec) })] }); rec = canon; }
    const pool = await getPool(); const tx = new sql.Transaction(pool); await tx.begin();
    try {
      const rq = () => new sql.Request(tx).input('d', sql.NVarChar(80), dept).input('r', sql.NVarChar(100), rec)
        .input('e', sql.NVarChar(256), p.email).input('n', sql.NVarChar(200), actor(p)).input('role', sql.VarChar(20), p.role).input('ip', sql.VarChar(64), req.ip);
      if (!rec) { await rq().query(`DELETE FROM vm.department_owner WHERE department = @d`); await tx.commit(); return { department: dept, recruiter: null, filled: 0 }; }
      await rq().query(`MERGE vm.department_owner AS t USING (SELECT @d d) x ON t.department = x.d
        WHEN MATCHED THEN UPDATE SET recruiter = @r, updated_at = SYSUTCDATETIME(), updated_by = @e, acting_name = @n
        WHEN NOT MATCHED THEN INSERT (department, recruiter, updated_by, acting_name) VALUES (@d, @r, @e, @n);`);
      const empty = `department = @d AND is_open = 1 AND (recruiter IS NULL OR recruiter = N'')`;
      const stores = await rq().query(`SELECT DISTINCT store_code FROM vm.vacancy WHERE ${empty}`);
      await rq().query(`INSERT INTO vm.audit_log (user_email, acting_name, role, ip, vacancy_id, action, field, old_value, new_value)
        SELECT @e, @n, @role, @ip, vacancy_id, 'UPDATE', 'recruiter', recruiter, @r FROM vm.vacancy WHERE ${empty}`);
      const up = await rq().query(`UPDATE vm.vacancy SET recruiter = @r, updated_at = SYSUTCDATETIME(), updated_by = @e, acting_name = @n WHERE ${empty}`);
      await tx.commit();
      for (const s of stores.recordset) publish({ type: 'vacancy.updated', id: 0, store_code: String(s.store_code).trim(), by: actor(p), at: new Date().toISOString() });
      return { department: dept, recruiter: rec, filled: up.rowsAffected[0] ?? 0 };
    } catch (e) { await tx.rollback(); throw e; }
  });

  // ---- Recruiter master list (ADMIN only). Names stay as plain text in vm.vacancy.recruiter / vm.department_owner.recruiter ----
  type Fault = [string, ErrorDetail];
  const nameProblem = (n: unknown): Fault | null => (typeof n !== 'string' ? ['กรุณากรอกชื่อ Recruiter', detail('field_required', 'display_name')] : (textFault(n.trim(), 'ชื่อ Recruiter', 'display_name') ?? (n.trim().length > 100 ? ['ชื่อ Recruiter ยาวเกิน 100 ตัวอักษร', detail('text_too_long', 'display_name', { max: 100 })] : null)));
  const emailProblem = (e: unknown): Fault | null => (e == null || e === '' ? null : typeof e !== 'string' || e.length > 256 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim()) ? ['อีเมลไม่ถูกต้อง', detail('email_invalid', 'email')] : null);
  const adminOnly = (req: FastifyRequest, reply: FastifyReply) => (canConfigureOwners(req.principal.role) ? null : reply.code(403).send({ error: 'forbidden', message: 'เฉพาะ ADMIN' }));

  app.get('/api/admin/recruiters', async (req, reply) => {
    if (adminOnly(req, reply)) return reply;
    const rs = await (await getPool()).request().query(`SELECT r.recruiter_id, r.display_name, r.email, r.is_active, r.created_by, CONVERT(varchar(33), r.created_at, 127) AS created_at,
        (SELECT COUNT(*) FROM vm.vacancy v WHERE v.recruiter = r.display_name) AS vacancies,
        (SELECT COUNT(*) FROM vm.vacancy v WHERE v.recruiter = r.display_name AND v.is_open = 1) AS open_vacancies,
        (SELECT COUNT(*) FROM vm.department_owner o WHERE o.recruiter = r.display_name) AS owner_departments
      FROM vm.recruiter r ORDER BY r.is_active DESC, r.display_name`);
    // names used on vacancies but not in the master list (legacy data)
    const unlisted = await (await getPool()).request().query(`SELECT v.recruiter AS display_name, COUNT(*) AS vacancies FROM vm.vacancy v
      WHERE v.recruiter IS NOT NULL AND v.recruiter <> N'' AND NOT EXISTS (SELECT 1 FROM vm.recruiter r WHERE r.display_name = v.recruiter) GROUP BY v.recruiter ORDER BY v.recruiter`);
    return { rows: rs.recordset, unlisted: unlisted.recordset };
  });

  app.post('/api/admin/recruiters', async (req, reply) => {
    if (adminOnly(req, reply)) return reply;
    const p = req.principal; const b = (req.body ?? {}) as Row;
    const m = nameProblem(b.display_name) ?? emailProblem(b.email);
    if (m) return reply.code(422).send(single(m[0], m[1]));
    const name = String(b.display_name).trim().replace(/\s+/g, ' ');
    const pool = await getPool();
    const dup = await pool.request().input('n', sql.NVarChar(100), name).query(`SELECT 1 AS x FROM vm.recruiter WHERE LOWER(display_name) = LOWER(@n)`);
    if (dup.recordset.length) return reply.code(422).send(single('ชื่อนี้มีในรายชื่อแล้ว', detail('name_duplicate', 'display_name')));
    const r = await pool.request().input('n', sql.NVarChar(100), name).input('em', sql.NVarChar(256), b.email ? String(b.email).trim() : null).input('by', sql.NVarChar(256), p.email)
      .query(`INSERT INTO vm.recruiter (display_name, email, created_by) OUTPUT inserted.recruiter_id, inserted.display_name, inserted.email, inserted.is_active VALUES (@n, @em, @by)`);
    await loadRecruiters(true);
    return reply.code(201).send(r.recordset[0]);
  });

  // rename / change email / activate / deactivate. Renaming rewrites every vacancy (+ department owner) that uses the old name, with an audit row each.
  app.patch('/api/admin/recruiters/:id', async (req, reply) => {
    if (adminOnly(req, reply)) return reply;
    const p = req.principal; const b = (req.body ?? {}) as Row; const id = Number((req.params as any).id);
    const pool = await getPool();
    const cur = (await pool.request().input('id', sql.Int, id).query(`SELECT recruiter_id, display_name, email, is_active FROM vm.recruiter WHERE recruiter_id = @id`)).recordset[0];
    if (!cur) return reply.code(404).send({ error: 'not_found' });
    let name: string = cur.display_name;
    if (b.display_name !== undefined) {
      const m = nameProblem(b.display_name); if (m) return reply.code(422).send(single(m[0], m[1]));
      name = String(b.display_name).trim().replace(/\s+/g, ' ');
      const dup = await pool.request().input('n', sql.NVarChar(100), name).input('id', sql.Int, id).query(`SELECT 1 AS x FROM vm.recruiter WHERE LOWER(display_name) = LOWER(@n) AND recruiter_id <> @id`);
      if (dup.recordset.length) return reply.code(422).send(single('ชื่อนี้มีในรายชื่อแล้ว', detail('name_duplicate', 'display_name')));
    }
    if (b.email !== undefined) { const m = emailProblem(b.email); if (m) return reply.code(422).send(single(m[0], m[1])); }
    const email = b.email !== undefined ? (b.email ? String(b.email).trim() : null) : cur.email;
    const active = b.is_active !== undefined ? !!b.is_active : !!cur.is_active;
    const tx = new sql.Transaction(pool); await tx.begin();
    let renamed: Row[] = [];
    try {
      const rq = () => new sql.Request(tx).input('old', sql.NVarChar(100), cur.display_name).input('new', sql.NVarChar(100), name).input('e', sql.NVarChar(256), p.email)
        .input('n', sql.NVarChar(200), actor(p)).input('role', sql.VarChar(20), p.role).input('ip', sql.VarChar(64), req.ip);
      if (name !== cur.display_name) {
        renamed = (await rq().query(`SELECT vacancy_id, store_code FROM vm.vacancy WHERE recruiter = @old`)).recordset;
        await rq().query(`INSERT INTO vm.audit_log (user_email, acting_name, role, ip, vacancy_id, action, field, old_value, new_value, note)
          SELECT @e, @n, @role, @ip, vacancy_id, 'UPDATE', 'recruiter', recruiter, @new, N'เปลี่ยนชื่อในรายชื่อ Recruiter' FROM vm.vacancy WHERE recruiter = @old`);
        await rq().query(`UPDATE vm.vacancy SET recruiter = @new, updated_at = SYSUTCDATETIME(), updated_by = @e, acting_name = @n WHERE recruiter = @old`);
        await rq().query(`UPDATE vm.department_owner SET recruiter = @new, updated_at = SYSUTCDATETIME(), updated_by = @e, acting_name = @n WHERE recruiter = @old`);
      }
      await rq().input('id', sql.Int, id).input('em', sql.NVarChar(256), email).input('act', sql.Bit, active)
        .query(`UPDATE vm.recruiter SET display_name = @new, email = @em, is_active = @act WHERE recruiter_id = @id`);
      await tx.commit();
    } catch (e) { await tx.rollback(); throw e; }
    await loadRecruiters(true);
    for (const r of renamed.slice(0, 200)) publish({ type: 'vacancy.updated', id: r.vacancy_id, store_code: String(r.store_code).trim(), by: actor(p), at: new Date().toISOString() });
    return { recruiter_id: id, display_name: name, email, is_active: active, renamed_vacancies: renamed.length };
  });

  app.delete('/api/admin/recruiters/:id', async (req, reply) => {
    if (adminOnly(req, reply)) return reply;
    const id = Number((req.params as any).id); const pool = await getPool();
    const cur = (await pool.request().input('id', sql.Int, id).query(`SELECT display_name FROM vm.recruiter WHERE recruiter_id = @id`)).recordset[0];
    if (!cur) return reply.code(404).send({ error: 'not_found' });
    const use = (await pool.request().input('n', sql.NVarChar(100), cur.display_name).query(`SELECT (SELECT COUNT(*) FROM vm.vacancy WHERE recruiter = @n) AS v, (SELECT COUNT(*) FROM vm.department_owner WHERE recruiter = @n) AS o`)).recordset[0];
    if (use.v > 0 || use.o > 0) return reply.code(409).send({ error: 'in_use', message: `ลบไม่ได้: ยังมี ${use.v} ตำแหน่ง${use.o ? ` และ ${use.o} แผนก (Default Owner)` : ''} ใช้ชื่อนี้ — ปิดใช้งานแทน`, error_details: [detail('in_use', undefined, { vacancies: use.v, departments: use.o })] });
    await pool.request().input('id', sql.Int, id).query(`DELETE FROM vm.recruiter WHERE recruiter_id = @id`);
    await loadRecruiters(true);
    return { deleted: id };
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

