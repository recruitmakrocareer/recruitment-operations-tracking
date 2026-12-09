-- V015: Fulfillment Plan = External Recruit / Internal Promote / Internal Transfer / Hold; Recruitment Status by plan; Queue removed.
-- (one batch per file; whatever touches a new column / view goes through EXEC)
--  * External Recruit: status managed by TA/ADMIN (HR read-only, "รอ TA" until set)
--  * Internal Promote / Transfer: In Progress -> Promote Done / Transfer Done (needs an effective date, closes the cycle on that date)
--  * Hold: status Hold, set automatically
--  * "Parallel Search" rows become External Recruit; "Cancel / No Replacement" rows lose their plan and stay closed ("ไม่ว่าง")
--  * vm.vacancy.queue_group is replaced by the hidden computed column is_open (closed_on IS NULL)
DECLARE @today date = CONVERT(date, SYSDATETIMEOFFSET() AT TIME ZONE 'SE Asia Standard Time');
DECLARE @sys nvarchar(200) = N'ระบบ (migration)';

-- 1) effective date of an Internal Done status (per cycle)
ALTER TABLE vm.vacancy_cycle ADD effective_date date NULL;

-- 2) Parallel Search -> External Recruit (status kept)
SELECT vacancy_id INTO #par FROM vm.vacancy WHERE fulfillment_plan = N'Parallel Search';
INSERT INTO vm.audit_log (user_email, acting_name, role, vacancy_id, action, field, old_value, new_value, note)
  SELECT N'system:migration', @sys, 'SYSTEM', vacancy_id, 'UPDATE', 'fulfillment_plan', N'Parallel Search', N'External Recruit', N'migration V015' FROM #par;
UPDATE v SET fulfillment_plan = N'External Recruit' FROM vm.vacancy v JOIN #par p ON p.vacancy_id = v.vacancy_id;

-- 3) Cancel / No Replacement -> no plan, cycle stays closed
SELECT vacancy_id INTO #cancel FROM vm.vacancy WHERE fulfillment_plan = N'Cancel / No Replacement';
INSERT INTO vm.audit_log (user_email, acting_name, role, vacancy_id, action, field, old_value, new_value, note)
  SELECT N'system:migration', @sys, 'SYSTEM', vacancy_id, 'UPDATE', 'fulfillment_plan', N'Cancel / No Replacement', NULL, N'migration V015 (ปิดแล้ว ไม่มี Plan)' FROM #cancel;
UPDATE cy SET closed_at = COALESCE(cy.closed_at, SYSUTCDATETIME())
  FROM vm.vacancy_cycle cy JOIN #cancel c ON c.vacancy_id = cy.vacancy_id
  WHERE cy.cycle_no = (SELECT MAX(cycle_no) FROM vm.vacancy_cycle WHERE vacancy_id = cy.vacancy_id);
UPDATE v SET fulfillment_plan = NULL, recruitment_status = NULL, closed_on = COALESCE(v.closed_on, @today) FROM vm.vacancy v JOIN #cancel c ON c.vacancy_id = v.vacancy_id;

-- 4) Internal rows without a status -> In Progress (recruiting is considered started at the opening of the cycle)
SELECT vacancy_id INTO #inprog FROM vm.vacancy WHERE fulfillment_plan IN (N'Internal Promote', N'Internal Transfer') AND recruitment_status IS NULL;
INSERT INTO vm.audit_log (user_email, acting_name, role, vacancy_id, action, field, old_value, new_value, note)
  SELECT N'system:migration', @sys, 'SYSTEM', vacancy_id, 'UPDATE', 'recruitment_status', NULL, N'In Progress', N'migration V015' FROM #inprog;
UPDATE v SET recruitment_status = N'In Progress', recruitment_status_changed_at = SYSUTCDATETIME(), recruitment_status_changed_by = @sys FROM vm.vacancy v JOIN #inprog i ON i.vacancy_id = v.vacancy_id;
UPDATE cy SET recruiting_started_at = COALESCE(cy.recruiting_started_at, cy.opened_at)
  FROM vm.vacancy_cycle cy JOIN #inprog i ON i.vacancy_id = cy.vacancy_id
  WHERE cy.closed_at IS NULL AND cy.cycle_no = (SELECT MAX(cycle_no) FROM vm.vacancy_cycle WHERE vacancy_id = cy.vacancy_id);

-- 5) existing Promote Done / Transfer Done: effective date = date of the old status change (else today); the cycle is closed
SELECT vacancy_id, COALESCE(CONVERT(date, recruitment_status_changed_at AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time'), @today) AS eff
  INTO #done FROM vm.vacancy WHERE fulfillment_plan IN (N'Internal Promote', N'Internal Transfer') AND recruitment_status IN (N'Promote Done', N'Transfer Done');
INSERT INTO vm.audit_log (user_email, acting_name, role, vacancy_id, action, field, old_value, new_value, note)
  SELECT N'system:migration', @sys, 'SYSTEM', vacancy_id, 'UPDATE', 'effective_date', NULL, CONVERT(nvarchar(10), eff, 23), N'migration V015' FROM #done;
EXEC(N'UPDATE cy SET effective_date = d.eff, closed_at = COALESCE(cy.closed_at, SYSUTCDATETIME())
  FROM vm.vacancy_cycle cy JOIN #done d ON d.vacancy_id = cy.vacancy_id
  WHERE cy.cycle_no = (SELECT MAX(cycle_no) FROM vm.vacancy_cycle WHERE vacancy_id = cy.vacancy_id)'); -- EXEC: the column was added earlier in this batch
UPDATE v SET closed_on = COALESCE(v.closed_on, d.eff) FROM vm.vacancy v JOIN #done d ON d.vacancy_id = v.vacancy_id;

-- 6) Hold rows -> status Hold (no Note is required retroactively)
SELECT vacancy_id, recruitment_status AS old_status INTO #hold FROM vm.vacancy WHERE fulfillment_plan = N'Hold' AND (recruitment_status IS NULL OR recruitment_status <> N'Hold');
INSERT INTO vm.audit_log (user_email, acting_name, role, vacancy_id, action, field, old_value, new_value, note)
  SELECT N'system:migration', @sys, 'SYSTEM', vacancy_id, 'UPDATE', 'recruitment_status', old_status, N'Hold', N'migration V015' FROM #hold;
UPDATE v SET recruitment_status = N'Hold', recruitment_status_changed_at = SYSUTCDATETIME(), recruitment_status_changed_by = @sys FROM vm.vacancy v JOIN #hold h ON h.vacancy_id = v.vacancy_id;

-- 7) every vacancy whose current cycle is closed has closed_on (is_open is derived from it)
UPDATE v SET closed_on = CONVERT(date, cy.closed_at AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time')
  FROM vm.vacancy v JOIN vm.vacancy_cycle cy ON cy.vacancy_id = v.vacancy_id
  WHERE v.closed_on IS NULL AND cy.closed_at IS NOT NULL AND cy.cycle_no = (SELECT MAX(cycle_no) FROM vm.vacancy_cycle WHERE vacancy_id = v.vacancy_id);

-- 8) dropdown values: 4 plans + the Hold status
UPDATE ref.lookup SET is_active = 0 WHERE domain = 'fulfillment_plan' AND code IN (N'Cancel / No Replacement', N'Parallel Search');
IF NOT EXISTS (SELECT 1 FROM ref.lookup WHERE domain = 'hold_status' AND code = N'Hold') INSERT INTO ref.lookup (domain, code, label, sort) VALUES ('hold_status', N'Hold', N'Hold', 0);
IF EXISTS (SELECT 1 FROM vm.vacancy WHERE fulfillment_plan IN (N'Cancel / No Replacement', N'Parallel Search')) THROW 50015, 'V015: retired plans still in use', 1;

-- 9) Queue out: drop queue_group and everything built on it, add the hidden is_open column, recreate the views
DROP VIEW rpt.v_budget_vs_vacancy;
DROP VIEW rpt.v_vacancy;
DROP VIEW rpt.v_vacancy_dq;
DROP INDEX ix_vacancy_store ON vm.vacancy;
DROP INDEX ix_vacancy_queue ON vm.vacancy;
ALTER TABLE vm.vacancy DROP COLUMN queue_group;
ALTER TABLE vm.vacancy ADD is_open AS (CASE WHEN closed_on IS NULL THEN CAST(1 AS bit) ELSE CAST(0 AS bit) END);
EXEC(N'CREATE INDEX ix_vacancy_store ON vm.vacancy (store_code) INCLUDE (is_open)');

-- DQ: identical to apps/api/src/rules.ts (checked by npm run db:parity)
EXEC(N'CREATE VIEW rpt.v_vacancy_dq AS
SELECT v.vacancy_id,
  CASE WHEN v.headcount <= 0 THEN 1 ELSE 0 END AS dq_headcount,
  CASE WHEN v.fulfillment_plan IS NULL AND v.is_open = 1 THEN 1 ELSE 0 END AS dq_plan,
  CASE WHEN v.fulfillment_plan IN (N''Internal Promote'', N''Internal Transfer'') AND v.internal_status IS NULL THEN 1 ELSE 0 END AS dq_int_status,
  CASE WHEN v.fulfillment_plan IN (N''Internal Promote'', N''Internal Transfer'') AND v.internal_status IN (N''No Candidate'', N''Not Applicable'') THEN 1 ELSE 0 END AS dq_int_no_cand,
  CASE WHEN v.recruitment_status IS NULL THEN 0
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
  CASE WHEN d.dq_headcount + d.dq_plan + d.dq_int_status + d.dq_int_no_cand + d.dq_status_mismatch > 0 THEN 1 ELSE 0 END AS has_dq
FROM vm.vacancy v
JOIN core.store s ON s.store_code = v.store_code
JOIN rpt.v_vacancy_dq d ON d.vacancy_id = v.vacancy_id
OUTER APPLY (SELECT TOP 1 cycle_no, recruiting_started_at, closed_at, effective_date FROM vm.vacancy_cycle WHERE vacancy_id = v.vacancy_id ORDER BY cycle_no DESC) c');
EXEC(N'CREATE VIEW rpt.v_budget_vs_vacancy AS
WITH v AS (
  SELECT store_code, department, level,
         SUM(CASE WHEN is_open = 1 THEN headcount ELSE 0 END) AS vacancy_hc,
         COUNT(*) AS vacancy_rows
  FROM vm.vacancy GROUP BY store_code, department, level)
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
