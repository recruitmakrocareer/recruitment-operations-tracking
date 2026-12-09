-- (one batch per file; views are created via EXEC because CREATE VIEW must be first in a batch)
-- 1) Recruitment Status must match the Fulfillment Plan:
--    External Recruit / Parallel Search -> Recruiting, Review CV, Interview, Hiring, Onboarding, Closed
--    Internal Promote -> In Progress, Promote Done      Internal Transfer -> In Progress, Transfer Done
--    Hold / Cancel / blank plan -> no status
--    Existing rows that disagree (e.g. Cancel + Hiring) are cleared, with an audit row each.
SELECT v.vacancy_id, v.recruitment_status AS old_status INTO #mismatch FROM vm.vacancy v
WHERE v.recruitment_status IS NOT NULL AND NOT (
     (v.fulfillment_plan IN (N'External Recruit', N'Parallel Search') AND v.recruitment_status IN (N'Recruiting', N'Review CV', N'Interview', N'Hiring', N'Onboarding', N'Closed'))
  OR (v.fulfillment_plan = N'Internal Promote'  AND v.recruitment_status IN (N'In Progress', N'Promote Done'))
  OR (v.fulfillment_plan = N'Internal Transfer' AND v.recruitment_status IN (N'In Progress', N'Transfer Done')));

INSERT INTO vm.audit_log (user_email, acting_name, role, vacancy_id, action, field, old_value, new_value, note)
  SELECT N'system:migration', N'ระบบ (migration)', 'SYSTEM', vacancy_id, 'UPDATE', 'recruitment_status', old_status, NULL, N'ล้างเพราะสถานะไม่ตรงกับ Plan (migration)'
  FROM #mismatch;
UPDATE v SET recruitment_status = NULL, recruitment_status_changed_at = SYSUTCDATETIME(), recruitment_status_changed_by = N'ระบบ (migration)'
  FROM vm.vacancy v JOIN #mismatch m ON m.vacancy_id = v.vacancy_id;
DROP TABLE #mismatch;

-- 2) Recruitment cycles: a vacancy is reused when the same position needs a replacement
CREATE TABLE vm.vacancy_cycle (
  vacancy_id            int           NOT NULL CONSTRAINT fk_cycle_vacancy REFERENCES vm.vacancy(vacancy_id),
  cycle_no              int           NOT NULL,
  opened_at             datetime2     NOT NULL,
  reopen_reason         nvarchar(300) NULL,
  reopened_by           nvarchar(200) NULL,
  recruiting_started_at datetime2     NULL,   -- first time the status became Recruiting / In Progress (or later) in this cycle
  closed_at             datetime2     NULL,   -- Closed / Promote Done / Transfer Done, or Plan = Cancel
  CONSTRAINT pk_vacancy_cycle PRIMARY KEY (vacancy_id, cycle_no)
);
INSERT INTO vm.vacancy_cycle (vacancy_id, cycle_no, opened_at, recruiting_started_at, closed_at)
  SELECT v.vacancy_id, 1, CAST(v.opened_on AS datetime2),
    CASE WHEN v.recruitment_status IS NOT NULL AND v.recruitment_status NOT IN (N'Closed', N'Promote Done', N'Transfer Done')
         THEN COALESCE(v.recruitment_status_changed_at, v.updated_at) END,
    CASE WHEN v.fulfillment_plan = N'Cancel / No Replacement' OR v.recruitment_status IN (N'Closed', N'Promote Done', N'Transfer Done')
         THEN COALESCE(v.recruitment_status_changed_at, v.updated_at) END
  FROM vm.vacancy v;

-- 3) DQ: status does not match the plan (identical to rules.ts)
DROP VIEW rpt.v_vacancy;
DROP VIEW rpt.v_vacancy_dq;
EXEC(N'CREATE VIEW rpt.v_vacancy_dq AS
SELECT v.vacancy_id,
  CASE WHEN v.headcount <= 0 THEN 1 ELSE 0 END AS dq_headcount,
  CASE WHEN v.fulfillment_plan IS NULL THEN 1 ELSE 0 END AS dq_plan,
  CASE WHEN v.queue_group = ''INT'' AND v.internal_status IS NULL THEN 1 ELSE 0 END AS dq_int_status,
  CASE WHEN v.queue_group = ''INT'' AND v.internal_status IN (N''No Candidate'', N''Not Applicable'') THEN 1 ELSE 0 END AS dq_int_no_cand,
  CASE WHEN v.recruitment_status IS NULL THEN 0
       WHEN v.fulfillment_plan IN (N''External Recruit'', N''Parallel Search'') AND v.recruitment_status IN (N''Recruiting'', N''Review CV'', N''Interview'', N''Hiring'', N''Onboarding'', N''Closed'') THEN 0
       WHEN v.fulfillment_plan = N''Internal Promote''  AND v.recruitment_status IN (N''In Progress'', N''Promote Done'') THEN 0
       WHEN v.fulfillment_plan = N''Internal Transfer'' AND v.recruitment_status IN (N''In Progress'', N''Transfer Done'') THEN 0
       ELSE 1 END AS dq_status_mismatch
FROM vm.vacancy v');
EXEC(N'CREATE VIEW rpt.v_vacancy AS
SELECT v.vacancy_id, v.vacancy_no, v.store_code, s.name_th AS store_name, s.format, s.subregion, s.regional_group, s.area_hr,
  v.department, v.level, v.position_title, v.headcount, v.fulfillment_plan, v.internal_status,
  v.recruitment_status, v.recruitment_status_changed_at, v.recruiter, v.start_date,
  v.queue_group, v.opened_on, v.closed_on, v.last_confirmed_on,
  DATEDIFF(day, v.opened_on, COALESCE(v.closed_on, CONVERT(date, SYSUTCDATETIME()))) AS age_days,
  c.cycle_no, c.recruiting_started_at, c.closed_at AS cycle_closed_at,
  CASE WHEN d.dq_headcount + d.dq_plan + d.dq_int_status + d.dq_int_no_cand + d.dq_status_mismatch > 0 THEN 1 ELSE 0 END AS has_dq
FROM vm.vacancy v
JOIN core.store s ON s.store_code = v.store_code
JOIN rpt.v_vacancy_dq d ON d.vacancy_id = v.vacancy_id
OUTER APPLY (SELECT TOP 1 cycle_no, recruiting_started_at, closed_at FROM vm.vacancy_cycle WHERE vacancy_id = v.vacancy_id ORDER BY cycle_no DESC) c');
