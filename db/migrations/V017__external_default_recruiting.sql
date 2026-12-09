-- V017: "รอ TA" is retired - an open External Recruit always has a status (default Recruiting).
-- (one batch, no GO; the views are re-created through EXEC)
--  * open External Recruit vacancies without a status -> Recruiting (audited, "migration V017"); recruiting_started_at of the open cycle = migration time if still empty (not back-dated)
--  * DQ: an open External Recruit without a status is now a data-quality issue (rules.ts EXT_STATUS = rpt.v_vacancy_dq.dq_ext_status)
DECLARE @sys nvarchar(200) = N'ระบบ (migration)';

SELECT vacancy_id INTO #ext FROM vm.vacancy WHERE is_open = 1 AND fulfillment_plan = N'External Recruit' AND (recruitment_status IS NULL OR recruitment_status = N'');
INSERT INTO vm.audit_log (user_email, acting_name, role, vacancy_id, action, field, old_value, new_value, note)
  SELECT N'system:migration', @sys, 'SYSTEM', vacancy_id, 'UPDATE', 'recruitment_status', NULL, N'Recruiting', N'migration V017' FROM #ext;
UPDATE v SET recruitment_status = N'Recruiting', recruitment_status_changed_at = SYSUTCDATETIME(), recruitment_status_changed_by = @sys
  FROM vm.vacancy v JOIN #ext e ON e.vacancy_id = v.vacancy_id;
UPDATE cy SET recruiting_started_at = SYSUTCDATETIME()
  FROM vm.vacancy_cycle cy JOIN #ext e ON e.vacancy_id = cy.vacancy_id
  WHERE cy.closed_at IS NULL AND cy.recruiting_started_at IS NULL AND cy.cycle_no = (SELECT MAX(cycle_no) FROM vm.vacancy_cycle WHERE vacancy_id = cy.vacancy_id);
DROP TABLE #ext;

DROP VIEW rpt.v_vacancy;
DROP VIEW rpt.v_vacancy_dq;

-- DQ: identical to apps/api/src/rules.ts (checked by npm run db:parity). Closed rows never warn; Internal and External need a recruitment_status.
EXEC(N'CREATE VIEW rpt.v_vacancy_dq AS
SELECT v.vacancy_id,
  CASE WHEN v.is_open = 1 AND v.headcount <= 0 THEN 1 ELSE 0 END AS dq_headcount,
  CASE WHEN v.is_open = 1 AND v.fulfillment_plan IS NULL THEN 1 ELSE 0 END AS dq_plan,
  CASE WHEN v.is_open = 1 AND v.fulfillment_plan IN (N''Internal Promote'', N''Internal Transfer'') AND v.recruitment_status IS NULL THEN 1 ELSE 0 END AS dq_int_status,
  CASE WHEN v.is_open = 1 AND v.fulfillment_plan = N''External Recruit'' AND v.recruitment_status IS NULL THEN 1 ELSE 0 END AS dq_ext_status,
  CASE WHEN v.is_open = 0 OR v.recruitment_status IS NULL THEN 0
       WHEN v.fulfillment_plan = N''External Recruit'' AND v.recruitment_status IN (N''Recruiting'', N''Review CV'', N''Interview'', N''Hiring'', N''Onboarding'', N''Closed'') THEN 0
       WHEN v.fulfillment_plan = N''Internal Promote''  AND v.recruitment_status IN (N''In Progress'', N''Promote Done'') THEN 0
       WHEN v.fulfillment_plan = N''Internal Transfer'' AND v.recruitment_status IN (N''In Progress'', N''Transfer Done'') THEN 0
       WHEN v.fulfillment_plan = N''Hold'' AND v.recruitment_status = N''Hold'' THEN 0
       ELSE 1 END AS dq_status_mismatch
FROM vm.vacancy v');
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
             FROM vm.vacancy_cycle WHERE vacancy_id = v.vacancy_id ORDER BY cycle_no DESC) c');
