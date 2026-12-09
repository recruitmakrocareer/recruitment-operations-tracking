// CI guard: SQL view rpt.v_vacancy_dq must flag exactly the rows that rules.ts flags.
import { closePool, getPool } from '../src/db.js';
import { dqIssues, type VacancyRules } from '../src/rules.js';

const pool = await getPool();
const rs = await pool.request().query(`SELECT v.vacancy_id, v.headcount, v.fulfillment_plan, v.internal_status, v.recruitment_status, v.is_open, v.closed_on,
  (d.dq_headcount + d.dq_plan + d.dq_int_status + d.dq_int_no_cand + d.dq_status_mismatch) AS sql_dq
  FROM vm.vacancy v JOIN rpt.v_vacancy_dq d ON d.vacancy_id = v.vacancy_id`);
let bad = 0;
for (const r of rs.recordset) {
  const ts = dqIssues(r as unknown as VacancyRules).length;
  if (ts !== r.sql_dq || !!r.is_open !== (r.closed_on === null)) { bad++; console.error('MISMATCH', r.vacancy_id, ts, r.sql_dq, r.is_open); }
}
console.log(`parity: ${rs.recordset.length} rows, ${bad} mismatches`);
await closePool();
process.exit(bad ? 1 : 0);
