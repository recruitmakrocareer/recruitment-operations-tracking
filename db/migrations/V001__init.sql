-- V001 init: Vacancy Management (Azure SQL / SQL Server 2019+)
-- Convention: one batch per file (no GO). Idempotent where cheap.

IF SCHEMA_ID('core') IS NULL EXEC('CREATE SCHEMA core');
IF SCHEMA_ID('ref')  IS NULL EXEC('CREATE SCHEMA ref');
IF SCHEMA_ID('vm')   IS NULL EXEC('CREATE SCHEMA vm');
IF SCHEMA_ID('rpt')  IS NULL EXEC('CREATE SCHEMA rpt');

CREATE TABLE ref.lookup (
  domain    varchar(40)   NOT NULL,
  code      nvarchar(60)  NOT NULL,
  label     nvarchar(200) NOT NULL,
  sort      int           NOT NULL CONSTRAINT df_lookup_sort DEFAULT 0,
  is_active bit           NOT NULL CONSTRAINT df_lookup_active DEFAULT 1,
  CONSTRAINT pk_lookup PRIMARY KEY (domain, code)
);

CREATE TABLE core.store (
  store_code     char(3)       NOT NULL CONSTRAINT pk_store PRIMARY KEY,
  name_th        nvarchar(100) NOT NULL,
  name_en        nvarchar(100) NULL,
  format         nvarchar(60)  NULL,
  store_type     nvarchar(60)  NULL,
  subregion      nvarchar(60)  NULL,
  regional_group nvarchar(60)  NULL,
  area_hr        nvarchar(60)  NULL,
  area_manager   nvarchar(60)  NULL,
  province_th    nvarchar(60)  NULL,
  hrm_email      nvarchar(256) NULL,   -- shared branch HR mailbox, e.g. hrm01@cpaxtra.co.th
  is_active      bit           NOT NULL CONSTRAINT df_store_active DEFAULT 1
);
CREATE UNIQUE INDEX ux_store_hrm_email ON core.store (hrm_email) WHERE hrm_email IS NOT NULL;

CREATE TABLE core.app_user (
  user_id      int IDENTITY(1,1) CONSTRAINT pk_app_user PRIMARY KEY,
  email        nvarchar(256) NOT NULL,
  display_name nvarchar(200) NULL,
  role         varchar(20)   NOT NULL,
  is_active    bit           NOT NULL CONSTRAINT df_user_active DEFAULT 1,
  CONSTRAINT ux_app_user_email UNIQUE (email),
  CONSTRAINT ck_app_user_role CHECK (role IN ('HR_STORE','AREA_HR','TA','EXEC','ADMIN'))
);

CREATE TABLE core.user_store_scope (
  user_id    int     NOT NULL CONSTRAINT fk_scope_user  REFERENCES core.app_user(user_id),
  store_code char(3) NOT NULL CONSTRAINT fk_scope_store REFERENCES core.store(store_code),
  CONSTRAINT pk_user_store_scope PRIMARY KEY (user_id, store_code)
);

CREATE TABLE vm.vacancy (
  vacancy_id    int IDENTITY(1,1) CONSTRAINT pk_vacancy PRIMARY KEY,
  vacancy_no    AS ('VAC-' + RIGHT('000000' + CONVERT(varchar(6), vacancy_id), 6)) PERSISTED,
  source_key    varchar(40)   NULL,
  store_code    char(3)       NOT NULL CONSTRAINT fk_vacancy_store REFERENCES core.store(store_code),
  department    nvarchar(80)  NOT NULL,
  level         nvarchar(60)  NOT NULL,
  position_title nvarchar(120) NOT NULL,
  headcount     int           NOT NULL CONSTRAINT df_vac_hc DEFAULT 1,
  -- HR-owned fields
  vacancy_confirmed      nvarchar(60) NULL,
  fulfillment_plan       nvarchar(60) NULL,
  current_coverage       nvarchar(60) NULL,
  internal_status        nvarchar(60) NULL,
  internal_decision_date date         NULL,
  hiring_priority        nvarchar(60) NULL,
  external_required      nvarchar(60) NULL,
  hr_remark              nvarchar(1000) NULL,   -- PDPA: may contain employee names; never expose to EXEC / Power BI
  last_confirmed_on      date         NULL,
  -- TA-owned fields
  recruitment_status     nvarchar(60) NULL,
  recruiter              nvarchar(100) NULL,
  offer_date             date         NULL,
  start_date             date         NULL,
  recruit_remark         nvarchar(1000) NULL,
  -- lifecycle
  opened_on  date NOT NULL CONSTRAINT df_vac_opened DEFAULT (CONVERT(date, SYSUTCDATETIME())),
  closed_on  date NULL,
  updated_at datetime2 NOT NULL CONSTRAINT df_vac_upd DEFAULT SYSUTCDATETIME(),
  updated_by nvarchar(256) NULL,
  acting_name nvarchar(200) NULL,
  row_version rowversion NOT NULL,
  queue_group AS (CASE
      WHEN vacancy_confirmed = N'No'  THEN 'CLOSED'
      WHEN vacancy_confirmed IS NULL OR vacancy_confirmed <> N'Yes' THEN 'PENDING'
      WHEN fulfillment_plan = N'External Recruit' THEN 'TA'
      WHEN fulfillment_plan IN (N'Internal Promote', N'Internal Transfer') THEN 'INT'
      WHEN fulfillment_plan = N'Hold' THEN 'HOLD'
      ELSE 'UNCLASS' END) PERSISTED,
  CONSTRAINT ck_vac_hc CHECK (headcount BETWEEN 1 AND 99)
);
CREATE UNIQUE INDEX ux_vacancy_source_key ON vm.vacancy (source_key) WHERE source_key IS NOT NULL;
CREATE INDEX ix_vacancy_store ON vm.vacancy (store_code) INCLUDE (queue_group, hiring_priority, current_coverage);
CREATE INDEX ix_vacancy_queue ON vm.vacancy (queue_group);

CREATE TABLE vm.audit_log (
  audit_id    bigint IDENTITY(1,1) CONSTRAINT pk_audit PRIMARY KEY,
  at_utc      datetime2     NOT NULL CONSTRAINT df_audit_at DEFAULT SYSUTCDATETIME(),
  user_email  nvarchar(256) NOT NULL,
  acting_name nvarchar(200) NULL,       -- who actually clicked (shared branch accounts)
  role        varchar(20)   NOT NULL,
  ip          varchar(64)   NULL,
  vacancy_id  int           NULL,
  action      varchar(10)   NOT NULL,   -- CREATE | UPDATE
  field       varchar(60)   NULL,
  old_value   nvarchar(1000) NULL,
  new_value   nvarchar(1000) NULL
);
CREATE INDEX ix_audit_vacancy ON vm.audit_log (vacancy_id, at_utc);

CREATE TABLE rpt.daily_snapshot (
  snapshot_date date NOT NULL,
  store_code    char(3) NOT NULL,
  queue_group   varchar(10) NOT NULL,
  hiring_priority nvarchar(60) NOT NULL CONSTRAINT df_snap_prio DEFAULT N'',
  vacancies     int NOT NULL,
  CONSTRAINT pk_daily_snapshot PRIMARY KEY (snapshot_date, store_code, queue_group, hiring_priority)
);
