-- opened_at / recruiting_started_at that were derived from opened_on were stored as naive midnight (UTC),
-- which displays as 07:00 in Bangkok. Re-express them as midnight Bangkok time, stored in UTC (2026-10-26 17:00 for 27 Oct).
-- Idempotent: only rows still equal to the naive midnight CAST(opened_on AS datetime2) are touched; converted rows no longer match.
UPDATE c SET
  opened_at = CASE WHEN c.opened_at = CAST(v.opened_on AS datetime2)
                   THEN CAST(CAST(v.opened_on AS datetime2) AT TIME ZONE 'SE Asia Standard Time' AT TIME ZONE 'UTC' AS datetime2) ELSE c.opened_at END,
  recruiting_started_at = CASE WHEN c.recruiting_started_at = CAST(v.opened_on AS datetime2)
                   THEN CAST(CAST(v.opened_on AS datetime2) AT TIME ZONE 'SE Asia Standard Time' AT TIME ZONE 'UTC' AS datetime2) ELSE c.recruiting_started_at END
FROM vm.vacancy_cycle c
JOIN vm.vacancy v ON v.vacancy_id = c.vacancy_id
WHERE c.opened_at = CAST(v.opened_on AS datetime2) OR c.recruiting_started_at = CAST(v.opened_on AS datetime2);
