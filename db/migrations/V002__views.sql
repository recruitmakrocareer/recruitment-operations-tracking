-- Reporting views (Power BI + dashboard). hr_remark deliberately excluded (PDPA).
-- DQ logic must stay identical to apps/api/src/rules.ts (parity checked in CI).
CREATE VIEW rpt.v_vacancy_dq AS
SELECT v.vacancy_id,
  CASE WHEN v.vacancy_confirmed IS NULL THEN 1 ELSE 0 END AS dq_no_confirm,
  CASE WHEN v.headcount <= 0 THEN 1 ELSE 0 END AS dq_headcount,
  CASE WHEN v.vacancy_confirmed = N'Yes' AND (v.fulfillment_plan IS NULL OR v.fulfillment_plan = N'Cancel / No Replacement') THEN 1 ELSE 0 END AS dq_plan,
  CASE WHEN v.queue_group = 'TA' AND v.hiring_priority IS NULL THEN 1 ELSE 0 END AS dq_ta_priority,
  CASE WHEN v.queue_group = 'TA' AND v.current_coverage IS NULL THEN 1 ELSE 0 END AS dq_ta_coverage,
  CASE WHEN v.queue_group = 'TA' AND v.external_required IS NULL THEN 1 ELSE 0 END AS dq_ta_external,
  CASE WHEN v.queue_group = 'TA' AND v.external_required = N'No' THEN 1 ELSE 0 END AS dq_ta_external_no,
  CASE WHEN v.queue_group = 'INT' AND v.internal_status IS NULL THEN 1 ELSE 0 END AS dq_int_status,
  CASE WHEN v.queue_group = 'INT' AND v.internal_status IN (N'No Candidate', N'Not Applicable') THEN 1 ELSE 0 END AS dq_int_no_cand,
  CASE WHEN v.queue_group = 'INT' AND v.external_required = N'Yes' THEN 1 ELSE 0 END AS dq_int_ext_yes,
  CASE WHEN v.queue_group = 'INT' AND v.internal_decision_date IS NULL THEN 1 ELSE 0 END AS dq_int_no_date,
  CASE WHEN v.queue_group = 'HOLD' AND (v.hiring_priority IS NULL OR v.hiring_priority <> N'Hold') THEN 1 ELSE 0 END AS dq_hold_priority
FROM vm.vacancy v;
