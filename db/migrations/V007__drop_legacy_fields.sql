-- (one batch per file; views are created via EXEC because CREATE VIEW must be first in a batch)
-- Drop: vacancy_confirmed, current_coverage, internal_decision_date, external_required, offer_date, hr_remark, recruit_remark.
-- queue_group now depends on fulfillment_plan only.
DROP VIEW rpt.v_vacancy;
DROP VIEW rpt.v_vacancy_dq;
DROP INDEX ix_vacancy_store ON vm.vacancy;
DROP INDEX ix_vacancy_queue ON vm.vacancy;
ALTER TABLE vm.vacancy DROP COLUMN queue_group;
ALTER TABLE vm.vacancy DROP COLUMN vacancy_confirmed, current_coverage, internal_decision_date, external_required, offer_date, hr_remark, recruit_remark;
ALTER TABLE vm.vacancy ADD queue_group AS (CASE
      WHEN fulfillment_plan IS NULL THEN 'PENDING'
      WHEN fulfillment_plan = N'Cancel / No Replacement' THEN 'CLOSED'
      WHEN fulfillment_plan IN (N'External Recruit', N'Parallel Search') THEN 'TA'
      WHEN fulfillment_plan IN (N'Internal Promote', N'Internal Transfer') THEN 'INT'
      WHEN fulfillment_plan = N'Hold' THEN 'HOLD'
      ELSE 'UNCLASS' END) PERSISTED;
CREATE INDEX ix_vacancy_store ON vm.vacancy (store_code) INCLUDE (queue_group);
CREATE INDEX ix_vacancy_queue ON vm.vacancy (queue_group);

DELETE FROM ref.lookup WHERE domain IN ('vacancy_confirmed', 'current_coverage', 'external_required');

EXEC(N'CREATE VIEW rpt.v_vacancy_dq AS
SELECT v.vacancy_id,
  CASE WHEN v.headcount <= 0 THEN 1 ELSE 0 END AS dq_headcount,
  CASE WHEN v.fulfillment_plan IS NULL THEN 1 ELSE 0 END AS dq_plan,
  CASE WHEN v.queue_group = ''INT'' AND v.internal_status IS NULL THEN 1 ELSE 0 END AS dq_int_status,
  CASE WHEN v.queue_group = ''INT'' AND v.internal_status IN (N''No Candidate'', N''Not Applicable'') THEN 1 ELSE 0 END AS dq_int_no_cand
FROM vm.vacancy v');
EXEC(N'CREATE VIEW rpt.v_vacancy AS
SELECT v.vacancy_id, v.vacancy_no, v.store_code, s.name_th AS store_name, s.format, s.subregion, s.regional_group, s.area_hr,
  v.department, v.level, v.position_title, v.headcount, v.fulfillment_plan, v.internal_status,
  v.recruitment_status, v.recruitment_status_changed_at, v.recruiter, v.start_date,
  v.queue_group, v.opened_on, v.closed_on, v.last_confirmed_on,
  DATEDIFF(day, v.opened_on, COALESCE(v.closed_on, CONVERT(date, SYSUTCDATETIME()))) AS age_days,
  CASE WHEN d.dq_headcount + d.dq_plan + d.dq_int_status + d.dq_int_no_cand > 0 THEN 1 ELSE 0 END AS has_dq
FROM vm.vacancy v
JOIN core.store s ON s.store_code = v.store_code
JOIN rpt.v_vacancy_dq d ON d.vacancy_id = v.vacancy_id');
