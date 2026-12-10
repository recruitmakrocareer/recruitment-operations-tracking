import { getPool, sql } from './db.js';

/** Bangkok calendar day (YYYY-MM-DD) of a moment */
export const bangkokDay = (d: Date = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(d);

/**
 * Close every cycle whose Promote Done / Transfer Done has reached its effective date (Bangkok day <= today).
 * Idempotent (only cycles that are still open are touched) and set-based in one transaction; audit user = 'system'.
 * `todayBkk` (YYYY-MM-DD) lets tests simulate a later day. Returns the vacancies that were closed.
 */
export async function closeDueCycles(todayBkk?: string): Promise<{ vacancy_id: number; store_code: string }[]> {
  const pool = await getPool(); const tx = new sql.Transaction(pool); await tx.begin();
  try {
    const rs = await new sql.Request(tx).input('t', sql.Date, todayBkk ?? null).query(`
      DECLARE @today date = COALESCE(@t, CONVERT(date, SYSDATETIMEOFFSET() AT TIME ZONE 'SE Asia Standard Time'));
      DECLARE @due TABLE (vacancy_id int PRIMARY KEY, cycle_no int, eff date, store_code char(3));
      INSERT INTO @due (vacancy_id, cycle_no, eff, store_code)
        SELECT cy.vacancy_id, cy.cycle_no, cy.effective_date, v.store_code
        FROM vm.vacancy_cycle cy JOIN vm.vacancy v ON v.vacancy_id = cy.vacancy_id
        WHERE cy.closed_at IS NULL AND cy.voided_at IS NULL AND cy.is_test = 0 AND cy.effective_date IS NOT NULL AND cy.effective_date <= @today
          AND cy.cycle_no = (SELECT MAX(cycle_no) FROM vm.vacancy_cycle WHERE vacancy_id = cy.vacancy_id AND voided_at IS NULL AND is_test = 0)
          AND v.recruitment_status IN (N'Promote Done', N'Transfer Done');
      UPDATE cy SET closed_at = SYSUTCDATETIME() FROM vm.vacancy_cycle cy JOIN @due d ON d.vacancy_id = cy.vacancy_id AND d.cycle_no = cy.cycle_no;
      UPDATE v SET closed_on = d.eff, updated_at = SYSUTCDATETIME(), updated_by = N'system', acting_name = N'system' FROM vm.vacancy v JOIN @due d ON d.vacancy_id = v.vacancy_id;
      INSERT INTO vm.audit_log (user_email, acting_name, role, vacancy_id, action, field, old_value, new_value, note)
        SELECT N'system', N'system', 'SYSTEM', vacancy_id, 'UPDATE', 'cycle', N'open', N'closed', N'ปิดรอบอัตโนมัติ: ถึงวันที่มีผล ' + CONVERT(nvarchar(10), eff, 23) FROM @due;
      SELECT vacancy_id, store_code FROM @due;`);
    await tx.commit();
    return rs.recordset.map(r => ({ vacancy_id: r.vacancy_id, store_code: String(r.store_code).trim() }));
  } catch (e) { await tx.rollback(); throw e; }
}
