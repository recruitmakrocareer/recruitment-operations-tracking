-- Recruiter master list. vm.vacancy.recruiter / vm.department_owner.recruiter keep storing the display name (no FK),
-- so audit trail and reports are unchanged; the API only accepts names that are active in this list.
CREATE TABLE vm.recruiter (
  recruiter_id int IDENTITY(1,1) CONSTRAINT pk_recruiter PRIMARY KEY,
  display_name nvarchar(100) NOT NULL CONSTRAINT uq_recruiter_name UNIQUE,
  email        nvarchar(256) NULL,
  is_active    bit           NOT NULL CONSTRAINT df_recruiter_active DEFAULT 1,
  created_by   nvarchar(256) NULL,
  created_at   datetime2     NOT NULL CONSTRAINT df_recruiter_at DEFAULT SYSUTCDATETIME()
);

-- initial values: every recruiter name already in use (trimmed, duplicates ignoring case removed)
INSERT INTO vm.recruiter (display_name, created_by)
SELECT MIN(n), N'system:migration'
FROM (SELECT LTRIM(RTRIM(recruiter)) AS n FROM vm.vacancy
      UNION ALL
      SELECT LTRIM(RTRIM(recruiter)) FROM vm.department_owner) x
WHERE n IS NOT NULL AND n <> N'' AND LEN(n) <= 100
GROUP BY LOWER(n);
