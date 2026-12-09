CREATE VIEW rpt.v_vacancy AS
SELECT v.vacancy_id, v.vacancy_no, v.store_code, s.name_th AS store_name, s.format, s.subregion, s.regional_group, s.area_hr,
  v.department, v.level, v.position_title, v.headcount, v.vacancy_confirmed, v.fulfillment_plan, v.current_coverage,
  v.internal_status, v.internal_decision_date, v.hiring_priority, v.external_required, v.recruitment_status, v.recruiter,
  v.offer_date, v.start_date, v.queue_group, v.opened_on, v.closed_on, v.last_confirmed_on,
  DATEDIFF(day, v.opened_on, COALESCE(v.closed_on, CONVERT(date, SYSUTCDATETIME()))) AS age_days,
  CASE WHEN v.queue_group = 'TA' AND v.hiring_priority = N'Critical' AND v.current_coverage = N'No Coverage' THEN 1 ELSE 0 END AS is_critical_exposure,
  CASE WHEN d.dq_no_confirm + d.dq_headcount + d.dq_plan + d.dq_ta_priority + d.dq_ta_coverage + d.dq_ta_external + d.dq_ta_external_no
          + d.dq_int_status + d.dq_int_no_cand + d.dq_int_ext_yes + d.dq_int_no_date + d.dq_hold_priority > 0 THEN 1 ELSE 0 END AS has_dq
FROM vm.vacancy v
JOIN core.store s ON s.store_code = v.store_code
JOIN rpt.v_vacancy_dq d ON d.vacancy_id = v.vacancy_id;
