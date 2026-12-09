-- Cycle 1 of positions that were already being recruited before the system went live:
-- recruiting_started_at = vm.vacancy.opened_on (the position's opening date), not the time V010 / the audit trail stamped.
-- Only External Recruit / Parallel Search with a non-empty, valid status. Idempotent: rows already equal to opened_on are skipped.
UPDATE c SET recruiting_started_at = CAST(v.opened_on AS datetime2)
FROM vm.vacancy_cycle c
JOIN vm.vacancy v ON v.vacancy_id = c.vacancy_id
WHERE c.cycle_no = 1
  AND v.fulfillment_plan IN (N'External Recruit', N'Parallel Search')
  AND v.recruitment_status IN (N'Recruiting', N'Review CV', N'Interview', N'Hiring', N'Onboarding', N'Closed')
  AND (c.recruiting_started_at IS NULL OR c.recruiting_started_at <> CAST(v.opened_on AS datetime2))
  AND (c.closed_at IS NULL OR c.closed_at >= CAST(v.opened_on AS datetime2));
