-- Default Recruiter (owner) per Department, configured by ADMIN.
-- New vacancies get the owner automatically; saving a rule also fills open vacancies whose recruiter is still empty.
CREATE TABLE vm.department_owner (
  department  nvarchar(80)  NOT NULL CONSTRAINT pk_department_owner PRIMARY KEY,
  recruiter   nvarchar(100) NOT NULL,
  updated_at  datetime2     NOT NULL CONSTRAINT df_dept_owner_at DEFAULT SYSUTCDATETIME(),
  updated_by  nvarchar(256) NULL,
  acting_name nvarchar(200) NULL
);
