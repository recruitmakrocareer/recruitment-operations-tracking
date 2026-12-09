// Idempotent seed: lookup, store, vacancy (322 rows from the cleaned 27 Oct 2026 HR update).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { closePool, getPool, sql } from '../src/db.js';
import { normalizeLegacyVacancy } from '../src/rules.js';

function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = []; let cur: string[] = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ',') { cur.push(f); f = ''; }
    else if (c === '\n') { cur.push(f.replace(/\r$/, '')); rows.push(cur); cur = []; f = ''; } else f += c;
  }
  if (f || cur.length) { cur.push(f); rows.push(cur); }
  const [h, ...b] = rows; return b.filter(r => r.length === h.length).map(r => Object.fromEntries(h.map((k, i) => [k, r[i]])));
}
const read = (n: string) => parseCsv(readFileSync(fileURLToPath(new URL(`../../../db/seed/${n}.csv`, import.meta.url)), 'utf8'));
const nz = (s: string | undefined) => (s === undefined || s === '' ? null : s);

const pool = await getPool();
const lookup = read('lookup'); const stores = read('store'); const vac = read('vacancy');

for (const [i, r] of lookup.entries())
  await pool.request().input('d', sql.VarChar(40), r.domain).input('c', sql.NVarChar(60), r.code).input('l', sql.NVarChar(200), r.label).input('s', sql.Int, i)
    .query(`MERGE ref.lookup AS t USING (SELECT @d d, @c c) x ON t.domain = x.d AND t.code = x.c
            WHEN MATCHED THEN UPDATE SET label = @l, sort = @s, is_active = 1 WHEN NOT MATCHED THEN INSERT (domain, code, label, sort) VALUES (@d, @c, @l, @s);`);
// dropdowns must equal lookup.csv exactly: deactivate codes that are no longer listed for a domain
for (const d of new Set(lookup.map(r => r.domain))) {
  const req = pool.request().input('d', sql.VarChar(40), d); const codes = lookup.filter(r => r.domain === d).map((r, i) => { req.input(`c${i}`, sql.NVarChar(60), r.code); return `@c${i}`; });
  await req.query(`UPDATE ref.lookup SET is_active = 0 WHERE domain = @d AND code NOT IN (${codes.join(',')})`);
}

for (const r of stores)
  await pool.request().input('c', sql.Char(3), r.store_code).input('th', sql.NVarChar(100), r.name_th).input('en', sql.NVarChar(100), nz(r.name_en))
    .input('f', sql.NVarChar(60), nz(r.format)).input('t', sql.NVarChar(60), nz(r.store_type)).input('sr', sql.NVarChar(60), nz(r.subregion))
    .input('rg', sql.NVarChar(60), nz(r.regional_group)).input('ah', sql.NVarChar(60), nz(r.area_hr)).input('am', sql.NVarChar(60), nz(r.area_manager))
    .input('pv', sql.NVarChar(60), nz(r.province_th)).input('em', sql.NVarChar(256), nz(r.hrm_email))
    .query(`MERGE core.store AS t USING (SELECT @c c) x ON t.store_code = x.c
            WHEN MATCHED THEN UPDATE SET name_th=@th, name_en=@en, format=@f, store_type=@t, subregion=@sr, regional_group=@rg, area_hr=@ah, area_manager=@am, province_th=@pv, hrm_email=@em
            WHEN NOT MATCHED THEN INSERT (store_code,name_th,name_en,format,store_type,subregion,regional_group,area_hr,area_manager,province_th,hrm_email)
            VALUES (@c,@th,@en,@f,@t,@sr,@rg,@ah,@am,@pv,@em);`);

// Manpower Budget: one MERGE from JSON (insert / update changed / delete rows of the same phase that left the file). Vacancy and cycle data are not touched.
const budget = read('manpower_budget');
{
  const rs = await pool.request().input('j', sql.NVarChar(sql.MAX), JSON.stringify(budget.map(r => ({ store_code: r.store_code, department: r.department, level: r.level, budget_hc: Number(r.budget_hc), src_dept: nz(r.src_dept), src_pos: nz(r.src_pos), budget_phase: r.budget_phase }))))
    .query(`MERGE core.manpower_budget AS t
      USING (SELECT * FROM OPENJSON(@j) WITH (store_code char(3), department nvarchar(80), level nvarchar(60), budget_hc int, src_dept nvarchar(80), src_pos nvarchar(80), budget_phase varchar(20))) AS s
        ON t.store_code = s.store_code AND t.department = s.department AND t.level = s.level
      WHEN MATCHED AND t.budget_phase <> 'Manual' AND (t.budget_hc <> s.budget_hc OR ISNULL(t.src_dept, N'') <> ISNULL(s.src_dept, N'') OR ISNULL(t.src_pos, N'') <> ISNULL(s.src_pos, N'') OR t.budget_phase <> s.budget_phase)
        THEN UPDATE SET budget_hc = s.budget_hc, src_dept = s.src_dept, src_pos = s.src_pos, budget_phase = s.budget_phase, updated_at = SYSUTCDATETIME(), updated_by = N'seed'
      WHEN NOT MATCHED BY TARGET THEN INSERT (store_code, department, level, budget_hc, src_dept, src_pos, budget_phase, updated_by) VALUES (s.store_code, s.department, s.level, s.budget_hc, s.src_dept, s.src_pos, s.budget_phase, N'seed')
      WHEN NOT MATCHED BY SOURCE AND t.budget_phase IN (SELECT DISTINCT budget_phase FROM OPENJSON(@j) WITH (budget_phase varchar(20))) THEN DELETE
      OUTPUT $action AS a;`);
  const n = (a: string) => rs.recordset.filter((x: { a: string }) => x.a === a).length;
  console.log(`budget: ${budget.length} rows in file; inserted ${n('INSERT')}, updated ${n('UPDATE')}, deleted ${n('DELETE')}`);
}

/** CSV rows come from the 27 Oct 2026 HR update (old plans); store them under the current rules (same mapping as migration V015) */
const normalize = (r: Record<string, string>) => normalizeLegacyVacancy(nz(r.fulfillment_plan), nz(r.recruitment_status));

let inserted = 0;
for (const r of vac) {
  const n = normalize(r);
  const res = await pool.request().input('sk', sql.VarChar(40), r.source_key).input('st', sql.Char(3), r.store_code).input('d', sql.NVarChar(80), r.department)
    .input('lv', sql.NVarChar(60), r.level).input('pt', sql.NVarChar(120), r.position_title).input('hc', sql.Int, Number(r.headcount))
    .input('fp', sql.NVarChar(60), n.plan).input('is', sql.NVarChar(60), nz(r.internal_status))
    .input('rs', sql.NVarChar(60), n.status).input('lc', sql.Date, nz(r.last_confirmed_on)).input('cl', sql.Bit, n.closed)
    .query(`IF NOT EXISTS (SELECT 1 FROM vm.vacancy WHERE source_key = @sk)
      INSERT INTO vm.vacancy (source_key, store_code, department, level, position_title, headcount, fulfillment_plan, internal_status,
        recruitment_status, last_confirmed_on, opened_on, closed_on, updated_by)
      OUTPUT inserted.vacancy_id
      VALUES (@sk,@st,@d,@lv,@pt,@hc,@fp,@is,@rs,@lc,'2026-10-27', CASE WHEN @cl = 1 THEN '2026-10-27' END, 'seed')`);
  const id = res.recordset?.[0]?.vacancy_id as number | undefined; // recordset is undefined when the vacancy already exists (INSERT skipped)
  if (id !== undefined) {
    inserted++;
    // cycle 1: started = first active status (not Hold), closed = Closed / Promote Done / Transfer Done or a cancelled (no plan) row
    await pool.request().input('id', sql.Int, id).input('fp', sql.NVarChar(60), n.plan).input('rs', sql.NVarChar(60), n.status).input('cl', sql.Bit, n.closed)
      .query(`DECLARE @t datetime2 = (SELECT CAST(CAST(opened_on AS datetime2) AT TIME ZONE 'SE Asia Standard Time' AT TIME ZONE 'UTC' AS datetime2) FROM vm.vacancy WHERE vacancy_id = @id); -- opened_on = midnight Bangkok, stored as UTC
        INSERT INTO vm.vacancy_cycle (vacancy_id, cycle_no, opened_at, recruiting_started_at, closed_at)
        VALUES (@id, 1, @t,
          CASE WHEN @rs IS NOT NULL AND @rs NOT IN (N'Closed', N'Promote Done', N'Transfer Done', N'Hold') THEN @t END, -- already recruiting before go-live: start = opened_on
          CASE WHEN @cl = 1 THEN @t END)`);
    // legacy HR / TA remarks become the first notes (author recorded as imported)
    for (const [body, who] of [[nz(r.hr_remark), 'HR (นำเข้า)'], [nz(r.recruit_remark), 'TA (นำเข้า)']] as const)
      if (body) await pool.request().input('id', sql.Int, id).input('b', sql.NVarChar(2000), body).input('n', sql.NVarChar(200), who)
        .query(`INSERT INTO vm.vacancy_comment (vacancy_id, body, author_name, author_role) VALUES (@id, @b, @n, 'IMPORT')`);
  }
}
if (process.env.AUTH_MODE === 'dev') {
  for (const [e, n, r] of [['ta@demo.local', 'TA Demo', 'TA'], ['exec@demo.local', 'Executive Demo', 'EXEC'], ['admin@demo.local', 'Admin Demo', 'ADMIN']])
    await pool.request().input('e', e).input('n', n).input('r', r)
      .query(`IF NOT EXISTS (SELECT 1 FROM core.app_user WHERE email = @e) INSERT INTO core.app_user (email, display_name, role) VALUES (@e, @n, @r)`);
  // demo AREA_HR: looks after 4 stores (first stores that have a Budget), dev mode only
  await pool.request().query(`IF NOT EXISTS (SELECT 1 FROM core.app_user WHERE email = N'areahr@demo.local') INSERT INTO core.app_user (email, display_name, role) VALUES (N'areahr@demo.local', N'Area HR Demo', 'AREA_HR');
    INSERT INTO core.user_store_scope (user_id, store_code)
    SELECT u.user_id, s.store_code FROM core.app_user u CROSS APPLY (SELECT TOP 4 store_code FROM core.store st WHERE st.is_active = 1 AND EXISTS (SELECT 1 FROM core.manpower_budget b WHERE b.store_code = st.store_code) ORDER BY store_code) s
    WHERE u.email = N'areahr@demo.local' AND NOT EXISTS (SELECT 1 FROM core.user_store_scope x WHERE x.user_id = u.user_id AND x.store_code = s.store_code)`);
}
if (process.env.AUTH_MODE === 'dev') {
  // demo Recruiter master list (production starts from the names found in the data by migration V013)
  for (const n of ['Recruiter Demo A', 'Recruiter Demo B', 'Recruiter Demo C'])
    await pool.request().input('n', n).query(`IF NOT EXISTS (SELECT 1 FROM vm.recruiter WHERE display_name = @n) INSERT INTO vm.recruiter (display_name, created_by) VALUES (@n, N'seed')`);
}
console.log(`seed ok: lookup ${lookup.length}, stores ${stores.length}, vacancies new ${inserted}/${vac.length}`);
await closePool();
