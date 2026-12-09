-- V016: data captured when a position is opened (reason + dates, per cycle) and DQ rules without the old internal_status field.
-- Existing cycles stay blank (no retroactive requirement). One batch, no GO; anything touching the new columns goes through EXEC.
ALTER TABLE vm.vacancy_cycle ADD
  vacancy_reason          varchar(30)   NULL,   -- ref.lookup domain 'vacancy_reason' (Resignation / Transfer Out / Promotion / Other)
  vacancy_reason_note     nvarchar(200) NULL,   -- required when reason = Other
  incumbent_effective_date date         NULL,   -- date the employee's change takes effect
  requested_start_date    date          NULL;   -- date the requester wants recruiting to start

IF NOT EXISTS (SELECT 1 FROM ref.lookup WHERE domain = 'vacancy_reason' AND code = N'Resignation') INSERT INTO ref.lookup (domain, code, label, sort) VALUES ('vacancy_reason', N'Resignation', N'พนักงานลาออก (Resignation)', 1);
IF NOT EXISTS (SELECT 1 FROM ref.lookup WHERE domain = 'vacancy_reason' AND code = N'Transfer Out') INSERT INTO ref.lookup (domain, code, label, sort) VALUES ('vacancy_reason', N'Transfer Out', N'โอนย้าย (Transfer Out)', 2);
IF NOT EXISTS (SELECT 1 FROM ref.lookup WHERE domain = 'vacancy_reason' AND code = N'Promotion') INSERT INTO ref.lookup (domain, code, label, sort) VALUES ('vacancy_reason', N'Promotion', N'ปรับตำแหน่ง/เลื่อนตำแหน่ง (Promotion)', 3);
IF NOT EXISTS (SELECT 1 FROM ref.lookup WHERE domain = 'vacancy_reason' AND code = N'Other') INSERT INTO ref.lookup (domain, code, label, sort) VALUES ('vacancy_reason', N'Other', N'อื่นๆ (ระบุ)', 4);

DROP VIEW rpt.v_vacancy;
DROP VIEW rpt.v_vacancy_dq;

-- DQ: identical to apps/api/src/rules.ts (checked by npm run db:parity). Closed rows never warn; Internal needs a recruitment_status.
EXEC(N'CREATE VIEW rpt.v_vacancy_dq AS
SELECT v.vacancy_id,
  CASE WHEN v.is_open = 1 AND v.headcount <= 0 THEN 1 ELSE 0 END AS dq_headcount,
  CASE WHEN v.is_open = 1 AND v.fulfillment_plan IS NULL THEN 1 ELSE 0 END AS dq_plan,
  CASE WHEN v.is_open = 1 AND v.fulfillment_plan IN (N''Internal Promote'', N''Internal Transfer'') AND v.recruitment_status IS NULL THEN 1 ELSE 0 END AS dq_int_status,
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
  CASE WHEN d.dq_headcount + d.dq_plan + d.dq_int_status + d.dq_status_mismatch > 0 THEN 1 ELSE 0 END AS has_dq
FROM vm.vacancy v
JOIN core.store s ON s.store_code = v.store_code
JOIN rpt.v_vacancy_dq d ON d.vacancy_id = v.vacancy_id
OUTER APPLY (SELECT TOP 1 cycle_no, recruiting_started_at, closed_at, effective_date, vacancy_reason, vacancy_reason_note, incumbent_effective_date, requested_start_date
             FROM vm.vacancy_cycle WHERE vacancy_id = v.vacancy_id ORDER BY cycle_no DESC) c');
