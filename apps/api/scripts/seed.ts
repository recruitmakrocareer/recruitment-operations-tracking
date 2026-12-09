// Idempotent seed: lookup, store, vacancy (322 rows from the cleaned 27 Oct 2026 HR update).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { closePool, getPool, sql } from '../src/db.js';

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
            WHEN MATCHED THEN UPDATE SET label = @l WHEN NOT MATCHED THEN INSERT (domain, code, label, sort) VALUES (@d, @c, @l, @s);`);

for (const r of stores)
  await pool.request().input('c', sql.Char(3), r.store_code).input('th', sql.NVarChar(100), r.name_th).input('en', sql.NVarChar(100), nz(r.name_en))
    .input('f', sql.NVarChar(60), nz(r.format)).input('t', sql.NVarChar(60), nz(r.store_type)).input('sr', sql.NVarChar(60), nz(r.subregion))
    .input('rg', sql.NVarChar(60), nz(r.regional_group)).input('ah', sql.NVarChar(60), nz(r.area_hr)).input('am', sql.NVarChar(60), nz(r.area_manager))
    .input('pv', sql.NVarChar(60), nz(r.province_th)).input('em', sql.NVarChar(256), nz(r.hrm_email))
    .query(`MERGE core.store AS t USING (SELECT @c c) x ON t.store_code = x.c
            WHEN MATCHED THEN UPDATE SET name_th=@th, name_en=@en, format=@f, store_type=@t, subregion=@sr, regional_group=@rg, area_hr=@ah, area_manager=@am, province_th=@pv, hrm_email=@em
            WHEN NOT MATCHED THEN INSERT (store_code,name_th,name_en,format,store_type,subregion,regional_group,area_hr,area_manager,province_th,hrm_email)
            VALUES (@c,@th,@en,@f,@t,@sr,@rg,@ah,@am,@pv,@em);`);

let inserted = 0;
for (const r of vac) {
  const res = await pool.request().input('sk', sql.VarChar(40), r.source_key).input('st', sql.Char(3), r.store_code).input('d', sql.NVarChar(80), r.department)
    .input('lv', sql.NVarChar(60), r.level).input('pt', sql.NVarChar(120), r.position_title).input('hc', sql.Int, Number(r.headcount))
    .input('vc', sql.NVarChar(60), nz(r.vacancy_confirmed)).input('fp', sql.NVarChar(60), nz(r.fulfillment_plan)).input('cc', sql.NVarChar(60), nz(r.current_coverage))
    .input('is', sql.NVarChar(60), nz(r.internal_status)).input('idd', sql.Date, nz(r.internal_decision_date)).input('hp', sql.NVarChar(60), nz(r.hiring_priority))
    .input('er', sql.NVarChar(60), nz(r.external_required)).input('hr', sql.NVarChar(1000), nz(r.hr_remark)).input('rs', sql.NVarChar(60), nz(r.recruitment_status))
    .input('rr', sql.NVarChar(1000), nz(r.recruit_remark)).input('lc', sql.Date, nz(r.last_confirmed_on))
    .query(`IF NOT EXISTS (SELECT 1 FROM vm.vacancy WHERE source_key = @sk)
      INSERT INTO vm.vacancy (source_key, store_code, department, level, position_title, headcount, vacancy_confirmed, fulfillment_plan, current_coverage, internal_status,
        internal_decision_date, hiring_priority, external_required, hr_remark, recruitment_status, recruit_remark, last_confirmed_on, opened_on, updated_by)
      VALUES (@sk,@st,@d,@lv,@pt,@hc,@vc,@fp,@cc,@is,@idd,@hp,@er,@hr,@rs,@rr,@lc,'2026-10-27','seed')`);
  inserted += res.rowsAffected[0] ?? 0;
}
if (process.env.AUTH_MODE === 'dev') {
  for (const [e, n, r] of [['ta@demo.local', 'TA Demo', 'TA'], ['exec@demo.local', 'Executive Demo', 'EXEC'], ['admin@demo.local', 'Admin Demo', 'ADMIN']])
    await pool.request().input('e', e).input('n', n).input('r', r)
      .query(`IF NOT EXISTS (SELECT 1 FROM core.app_user WHERE email = @e) INSERT INTO core.app_user (email, display_name, role) VALUES (@e, @n, @r)`);
}
console.log(`seed ok: lookup ${lookup.length}, stores ${stores.length}, vacancies new ${inserted}/${vac.length}`);
await closePool();
