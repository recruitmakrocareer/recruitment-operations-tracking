-- Prepare for removing legacy fields (see V007):
-- 1) Parallel Search moves from external_required to Fulfillment Plan; closed vacancies become Cancel / No Replacement
UPDATE vm.vacancy SET fulfillment_plan = N'Parallel Search'
  WHERE external_required = N'Parallel Search' AND (vacancy_confirmed IS NULL OR vacancy_confirmed <> N'No')
    AND fulfillment_plan IN (N'External Recruit', N'Internal Promote', N'Internal Transfer');
UPDATE vm.vacancy SET fulfillment_plan = N'Cancel / No Replacement' WHERE vacancy_confirmed = N'No';

-- 2) Notes / comments replace hr_remark and recruit_remark (author is recorded)
CREATE TABLE vm.vacancy_comment (
  comment_id   int IDENTITY(1,1) CONSTRAINT pk_vacancy_comment PRIMARY KEY,
  vacancy_id   int NOT NULL CONSTRAINT fk_comment_vacancy REFERENCES vm.vacancy(vacancy_id),
  body         nvarchar(2000) NOT NULL,
  author_name  nvarchar(200) NOT NULL,
  author_email nvarchar(256) NULL,
  author_role  varchar(20) NOT NULL,
  created_at   datetime2 NOT NULL CONSTRAINT df_comment_at DEFAULT SYSUTCDATETIME()
);
CREATE INDEX ix_comment_vacancy ON vm.vacancy_comment (vacancy_id, created_at);

INSERT INTO vm.vacancy_comment (vacancy_id, body, author_name, author_email, author_role, created_at)
  SELECT vacancy_id, hr_remark, COALESCE(acting_name, N'HR (note เดิม)'), updated_by, 'IMPORT', updated_at
  FROM vm.vacancy WHERE hr_remark IS NOT NULL AND hr_remark <> N'';
INSERT INTO vm.vacancy_comment (vacancy_id, body, author_name, author_email, author_role, created_at)
  SELECT vacancy_id, recruit_remark, COALESCE(acting_name, N'TA (note เดิม)'), updated_by, 'IMPORT', updated_at
  FROM vm.vacancy WHERE recruit_remark IS NOT NULL AND recruit_remark <> N'';

-- 3) when / who last changed Recruitment Status
ALTER TABLE vm.vacancy ADD recruitment_status_changed_at datetime2 NULL, recruitment_status_changed_by nvarchar(200) NULL;
