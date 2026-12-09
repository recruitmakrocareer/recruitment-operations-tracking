-- (one batch per file; views are created via EXEC because CREATE VIEW must be first in a batch)
-- Remove Hiring Priority everywhere. Views are recreated without it (no priority DQ rules / critical exposure).
DROP VIEW rpt.v_vacancy;
DROP VIEW rpt.v_vacancy_dq;

DROP INDEX ix_vacancy_store ON vm.vacancy;
ALTER TABLE vm.vacancy DROP COLUMN hiring_priority;
CREATE INDEX ix_vacancy_store ON vm.vacancy (store_code) INCLUDE (queue_group, current_coverage);

ALTER TABLE rpt.daily_snapshot DROP CONSTRAINT pk_daily_snapshot;
ALTER TABLE rpt.daily_snapshot DROP CONSTRAINT df_snap_prio;
ALTER TABLE rpt.daily_snapshot DROP COLUMN hiring_priority;
ALTER TABLE rpt.daily_snapshot ADD CONSTRAINT pk_daily_snapshot PRIMARY KEY (snapshot_date, store_code, queue_group);

DELETE FROM ref.lookup WHERE domain = 'hiring_priority';
EXEC(N'CREATE VIEW rpt.v_vacancy_dq AS
SELECT v.vacancy_id,
  CASE WHEN v.vacancy_confirmed IS NULL THEN 1 ELSE 0 END AS dq_no_confirm,
  CASE WHEN v.headcount <= 0 THEN 1 ELSE 0 END AS dq_headcount,
  CASE WHEN v.vacancy_confirmed = N''Yes'' AND (v.fulfillment_plan IS NULL OR v.fulfillment_plan = N''Cancel / No Replacement'') THEN 1 ELSE 0 END AS dq_plan,
  CASE WHEN v.queue_group = ''TA'' AND v.current_coverage IS NULL THEN 1 ELSE 0 END AS dq_ta_coverage,
  CASE WHEN v.queue_group = ''TA'' AND v.external_required IS NULL THEN 1 ELSE 0 END AS dq_ta_external,
  CASE WHEN v.queue_group = ''TA'' AND v.external_required = N''No'' THEN 1 ELSE 0 END AS dq_ta_external_no,
  CASE WHEN v.queue_group = ''INT'' AND v.internal_status IS NULL THEN 1 ELSE 0 END AS dq_int_status,
  CASE WHEN v.queue_group = ''INT'' AND v.internal_status IN (N''No Candidate'', N''Not Applicable'') THEN 1 ELSE 0 END AS dq_int_no_cand,
  CASE WHEN v.queue_group = ''INT'' AND v.external_required = N''Yes'' THEN 1 ELSE 0 END AS dq_int_ext_yes,
  CASE WHEN v.queue_group = ''INT'' AND v.internal_decision_date IS NULL THEN 1 ELSE 0 END AS dq_int_no_date
FROM vm.vacancy v;');
EXEC(N'CREATE VIEW rpt.v_vacancy AS
SELECT v.vacancy_id, v.vacancy_no, v.store_code, s.name_th AS store_name, s.format, s.subregion, s.regional_group, s.area_hr,
  v.department, v.level, v.position_title, v.headcount, v.vacancy_confirmed, v.fulfillment_plan, v.current_coverage,
  v.internal_status, v.internal_decision_date, v.external_required, v.recruitment_status, v.recruiter,
  v.offer_date, v.start_date, v.queue_group, v.opened_on, v.closed_on, v.last_confirmed_on,
  DATEDIFF(day, v.opened_on, COALESCE(v.closed_on, CONVERT(date, SYSUTCDATETIME()))) AS age_days,
  CASE WHEN d.dq_no_confirm + d.dq_headcount + d.dq_plan + d.dq_ta_coverage + d.dq_ta_external + d.dq_ta_external_no
          + d.dq_int_status + d.dq_int_no_cand + d.dq_int_ext_yes + d.dq_int_no_date > 0 THEN 1 ELSE 0 END AS has_dq
FROM vm.vacancy v
JOIN core.store s ON s.store_code = v.store_code
JOIN rpt.v_vacancy_dq d ON d.vacancy_id = v.vacancy_id;');
