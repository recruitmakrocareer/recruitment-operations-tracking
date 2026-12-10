-- V018: "ยกเลิกการแจ้ง" - a recruitment cycle that HR reported by mistake can be voided (never deleted).
-- (one batch, no GO; the views are re-created through EXEC)
--  * vm.vacancy_cycle.voided_at / voided_by / void_note: a cycle with voided_at IS NOT NULL "never existed" for every calculation
--  * a vacancy whose every cycle is voided (cycle 1 voided) is hidden from the list, the KPIs and the report views; its Budget group is "ไม่ว่าง" again and can be reported again (next cycle_no = MAX + 1)
--  * rpt.v_vacancy: current cycle = latest NOT voided cycle; rpt.v_budget_vs_vacancy: counts only vacancies that are not void-only
ALTER TABLE vm.vacancy_cycle ADD voided_at datetime2 NULL, voided_by nvarchar(200) NULL, void_note nvarchar(300) NULL;
EXEC(N'CREATE INDEX ix_cycle_voided ON vm.vacancy_cycle (voided_at) INCLUDE (vacancy_id, cycle_no, voided_by) WHERE voided_at IS NOT NULL');

DROP VIEW rpt.v_budget_vs_vacancy;
DROP VIEW rpt.v_vacancy;

EXEC(N'CREATE VIEW rpt.v_vacancy AS
SELECT v.vacancy_id, v.vacancy_no, v.store_code, s.name_th AS store_name, s.format, s.subregion, s.regional_group, s.area_hr,
  v.department, v.level, v.position_title, v.headcount, v.fulfillment_plan, v.internal_status,
  v.recruitment_status, v.recruitment_status_changed_at, v.recruiter, v.start_date,
  v.is_open, v.opened_on, v.closed_on, v.last_confirmed_on,
  DATEDIFF(day, v.opened_on, COALESCE(v.closed_on, CONVERT(date, SYSUTCDATETIME()))) AS age_days,
  c.cycle_no, c.recruiting_started_at, c.closed_at AS cycle_closed_at, c.effective_date,
  c.vacancy_reason, c.vacancy_reason_note, c.incumbent_effective_date, c.requested_start_date,
  CASE WHEN d.dq_headcount + d.dq_plan + d.dq_int_status + d.dq_ext_status + d.dq_status_mismatch > 0 THEN 1 ELSE 0 END AS has_dq
FROM vm.vacancy v
JOIN core.store s ON s.store_code = v.store_code
JOIN rpt.v_vacancy_dq d ON d.vacancy_id = v.vacancy_id
OUTER APPLY (SELECT TOP 1 cycle_no, recruiting_started_at, closed_at, effective_date, vacancy_reason, vacancy_reason_note, incumbent_effective_date, requested_start_date
             FROM vm.vacancy_cycle WHERE vacancy_id = v.vacancy_id AND voided_at IS NULL ORDER BY cycle_no DESC) c
WHERE NOT (EXISTS (SELECT 1 FROM vm.vacancy_cycle z WHERE z.vacancy_id = v.vacancy_id AND z.voided_at IS NOT NULL)
           AND NOT EXISTS (SELECT 1 FROM vm.vacancy_cycle z WHERE z.vacancy_id = v.vacancy_id AND z.voided_at IS NULL))');

EXEC(N'CREATE VIEW rpt.v_budget_vs_vacancy AS
WITH v AS (
  SELECT x.store_code, x.department, x.level,
         SUM(CASE WHEN x.is_open = 1 THEN x.headcount ELSE 0 END) AS vacancy_hc,
         COUNT(*) AS vacancy_rows
  FROM vm.vacancy x
  WHERE NOT (EXISTS (SELECT 1 FROM vm.vacancy_cycle z WHERE z.vacancy_id = x.vacancy_id AND z.voided_at IS NOT NULL)
             AND NOT EXISTS (SELECT 1 FROM vm.vacancy_cycle z WHERE z.vacancy_id = x.vacancy_id AND z.voided_at IS NULL))
  GROUP BY x.store_code, x.department, x.level)
SELECT COALESCE(b.store_code, v.store_code) AS store_code,
       COALESCE(b.department, v.department) AS department,
       COALESCE(b.level, v.level) AS level,
       COALESCE(b.budget_hc, 0) AS budget_hc,
       COALESCE(v.vacancy_hc, 0) AS vacancy_hc,
       COALESCE(v.vacancy_rows, 0) AS vacancy_rows,
       CASE WHEN b.budget_hc IS NULL OR b.budget_hc = 0 THEN NULL
            ELSE CAST(COALESCE(v.vacancy_hc, 0) AS decimal(9,4)) / b.budget_hc END AS vacancy_rate,
       CAST(CASE WHEN b.store_code IS NULL AND v.store_code IS NOT NULL THEN 1 ELSE 0 END AS bit) AS no_budget
FROM core.manpower_budget b
FULL OUTER JOIN v ON v.store_code = b.store_code AND v.department = b.department AND v.level = b.level');
