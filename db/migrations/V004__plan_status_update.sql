-- 1) Fulfillment Plan gains 'Parallel Search' (routes to TA queue)
DROP INDEX ix_vacancy_store ON vm.vacancy;
DROP INDEX ix_vacancy_queue ON vm.vacancy;
ALTER TABLE vm.vacancy DROP COLUMN queue_group;
ALTER TABLE vm.vacancy ADD queue_group AS (CASE
      WHEN vacancy_confirmed = N'No'  THEN 'CLOSED'
      WHEN vacancy_confirmed IS NULL OR vacancy_confirmed <> N'Yes' THEN 'PENDING'
      WHEN fulfillment_plan IN (N'External Recruit', N'Parallel Search') THEN 'TA'
      WHEN fulfillment_plan IN (N'Internal Promote', N'Internal Transfer') THEN 'INT'
      WHEN fulfillment_plan = N'Hold' THEN 'HOLD'
      ELSE 'UNCLASS' END) PERSISTED;
CREATE INDEX ix_vacancy_store ON vm.vacancy (store_code) INCLUDE (queue_group, hiring_priority, current_coverage);
CREATE INDEX ix_vacancy_queue ON vm.vacancy (queue_group);

-- 2) Recruitment Status: Recruiting / Review CV / Interview / Hiring / Onboarding / Closed
UPDATE vm.vacancy SET recruitment_status = N'Recruiting' WHERE recruitment_status IN (N'Queued', N'Sourcing');
UPDATE vm.vacancy SET recruitment_status = N'Closed'     WHERE recruitment_status = N'Filled';
UPDATE ref.lookup SET is_active = 0 WHERE domain = 'recruitment_status' AND code IN (N'Queued', N'Sourcing', N'Filled');
