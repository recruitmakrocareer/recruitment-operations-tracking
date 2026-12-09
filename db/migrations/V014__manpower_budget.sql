-- Master Manpower Budget (Section Manager and above), loaded by db/seed/manpower_budget.csv via seed.ts.
CREATE TABLE core.manpower_budget (
  budget_id    int IDENTITY(1,1) CONSTRAINT pk_manpower_budget PRIMARY KEY,
  store_code   char(3)       NOT NULL CONSTRAINT fk_budget_store REFERENCES core.store(store_code),
  department   nvarchar(80)  NOT NULL,
  level        nvarchar(60)  NOT NULL,
  budget_hc    int           NOT NULL CONSTRAINT ck_budget_hc CHECK (budget_hc >= 0),
  src_dept     nvarchar(80)  NULL,   -- department name as written in the source budget file
  src_pos      nvarchar(80)  NULL,   -- position name as written in the source budget file
  budget_phase varchar(20)   NOT NULL,
  updated_at   datetime2     NOT NULL CONSTRAINT df_budget_at DEFAULT SYSUTCDATETIME(),
  updated_by   nvarchar(256) NULL,
  CONSTRAINT uq_manpower_budget UNIQUE (store_code, department, level)
);

-- Budget vs open vacancy per store x department x level. "Open" = queue_group <> 'CLOSED' (same as the Dashboard).
-- no_budget = the group has vacancies (any status) but no budget row. Separate from rpt.v_vacancy_dq on purpose.
EXEC(N'CREATE VIEW rpt.v_budget_vs_vacancy AS
WITH v AS (
  SELECT store_code, department, level,
         SUM(CASE WHEN queue_group <> ''CLOSED'' THEN headcount ELSE 0 END) AS vacancy_hc,
         COUNT(*) AS vacancy_rows
  FROM vm.vacancy GROUP BY store_code, department, level)
SELECT COALESCE(b.store_code, v.store_code) AS store_code,
       COALESCE(b.department, v.department) AS department,
       COALESCE(b.level, v.level) AS level,
       COALESCE(b.budget_hc, 0) AS budget_hc,
       COALESCE(v.vacancy_hc, 0) AS vacancy_hc,
       COALESCE(v.vacancy_rows, 0) AS vacancy_rows,
       CASE WHEN b.budget_hc IS NULL OR b.budget_hc = 0 THEN NULL
            ELSE CAST(COALESCE(v.vacancy_hc, 0) AS decimal(9,4)) / b.budget_hc END AS vacancy_rate,
       CAST(CASE WHEN b.store_code IS NULL AND v.store_code IS NOT NULL THEN 1 ELSE 0 END AS bit) AS no_budget
FROM core.manpower_budget b
FULL OUTER JOIN v ON v.store_code = b.store_code AND v.department = b.department AND v.level = b.level');
