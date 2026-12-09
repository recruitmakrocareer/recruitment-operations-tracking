// CI guard: SQL view rpt.v_vacancy_dq must flag exactly the rows that rules.ts flags.
import { closePool, getPool } from '../src/db.js';
import { dqIssues, queueGroup, type VacancyRules } from '../src/rules.js';

const pool = await getPool();
const rs = await pool.request().query(`SELECT v.vacancy_id, v.headcount, v.vacancy_confirmed, v.fulfillment_plan, v.current_coverage, v.internal_status,
  CONVERT(varchar(10), v.internal_decision_date, 23) AS internal_decision_date, v.hiring_priority, v.external_required, v.queue_group,
  (d.dq_no_confirm + d.dq_headcount + d.dq_plan + d.dq_ta_priority + d.dq_ta_coverage + d.dq_ta_external + d.dq_ta_external_no + d.dq_int_status
   + d.dq_int_no_cand + d.dq_int_ext_yes + d.dq_int_no_date + d.dq_hold_priority) AS sql_dq
  FROM vm.vacancy v JOIN rpt.v_vacancy_dq d ON d.vacancy_id = v.vacancy_id`);
let bad = 0;
for (const r of rs.recordset) {
  const ts = dqIssues(r as unknown as VacancyRules).length;
  if (ts !== r.sql_dq || queueGroup(r as unknown as VacancyRules) !== r.queue_group) { bad++; console.error('MISMATCH', r.vacancy_id, ts, r.sql_dq, r.queue_group); }
}
console.log(`parity: ${rs.recordset.length} rows, ${bad} mismatches`);
await closePool();
process.exit(bad ? 1 : 0);
