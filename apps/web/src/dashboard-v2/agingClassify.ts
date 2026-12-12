// V2-P3 shared aging classification (mock compute layer, pure, no React). ONE function per concept, used by:
//   Aging distribution, Workload "Avg Vacancy Aging", Drill Down aging filter, Top-5 Longest Aging (vacancy aging)
//   Aging page Stage Aging (stage aging)
// PRODUCTION NOTE: these are mock-side reference rules. Production must use the authoritative server-side calculation.
import { daysBetween, type CivilDate } from './dates';

export const AGING_BUCKETS = ['b0_30', 'b31_60', 'b61_90', 'b90p', 'notStarted', 'insufficient'] as const;
export type AgingBucket = (typeof AGING_BUCKETS)[number];
/** buckets that carry a valid number of days (the only ones that enter any average / ranking) */
export const NUMERIC_BUCKETS: readonly AgingBucket[] = ['b0_30', 'b31_60', 'b61_90', 'b90p'];
export type StartState = 'started' | 'not_started';
export interface VacancyAgingInput { startState?: StartState; startedAt?: string | null }
export interface VacancyAging { bucket: AgingBucket; days: number | null }

/** a real calendar date written YYYY-MM-DD (rejects 2026-13-45, 2026-02-30, free text) */
export function isCivilDate(s: unknown): s is CivilDate {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}
export const bucketOfDays = (d: number): AgingBucket => (d <= 30 ? 'b0_30' : d <= 60 ? 'b31_60' : d <= 90 ? 'b61_90' : 'b90p');

/**
 * Vacancy Aging = Bangkok calendar days since recruiting_started_at (`today` is the Bangkok civil date).
 *  - confirmed not started (startState = not_started)            -> Not Started
 *  - started but start date missing / invalid / in the future    -> Insufficient Data (never clamped to 0, never invented)
 *  - unknown start state                                         -> Insufficient Data
 *  - valid start date, today = 0 days; 0-30 | 31-60 | 61-90 | >90
 */
export function classifyVacancyAging(r: VacancyAgingInput, today: CivilDate): VacancyAging {
  if (r.startState === 'not_started') return { bucket: 'notStarted', days: null };
  if (r.startState !== 'started' || !isCivilDate(r.startedAt)) return { bucket: 'insufficient', days: null };
  const d = daysBetween(r.startedAt, today);
  return d < 0 ? { bucket: 'insufficient', days: null } : { bucket: bucketOfDays(d), days: d };
}

export interface StageAgingInput { stage: string | null; stageSince: string | null; migrationStamped: boolean; legacy: boolean }
export type StageAgingReason = 'ok' | 'noStage' | 'legacy' | 'missing' | 'invalid' | 'future' | 'migration';
/**
 * Stage Aging = days in the CURRENT stage. Needs a reliable actual stage-entry date:
 * missing / invalid / future / migration-stamped / legacy "In Progress" -> days null (Insufficient Data).
 * NO fallback to recruiting_started_at, no invented history. A valid same-day entry is 0 days.
 */
export function classifyStageAging(r: StageAgingInput, today: CivilDate): { days: number | null; reason: StageAgingReason } {
  if (!r.stage) return { days: null, reason: 'noStage' };
  if (r.legacy || r.stage === 'ext.legacy') return { days: null, reason: 'legacy' };
  if (r.stageSince === null || r.stageSince === undefined || r.stageSince === '') return { days: null, reason: 'missing' };
  if (!isCivilDate(r.stageSince)) return { days: null, reason: 'invalid' };
  if (r.migrationStamped) return { days: null, reason: 'migration' };
  const d = daysBetween(r.stageSince, today);
  return d < 0 ? { days: null, reason: 'future' } : { days: d, reason: 'ok' };
}
