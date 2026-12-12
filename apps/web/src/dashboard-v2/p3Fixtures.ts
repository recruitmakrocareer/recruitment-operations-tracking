// ISOLATED V2-P3 fixtures (raw record arrays). Never mixed into the default datasets. Used by logic tests (expected values are computed from these RAW arrays by the tests)
// and by the preview/test hook (window.__v2P3.useFixture) to exercise the UI states. Deterministic: no random, no clock.
import { addDays } from './dates';
import { ALL_STORES, MOCK_TODAY } from './fixtures';
import type { PipelineRecord } from './pipelineTypes';
import type { Plan } from './types';

export type P3FixtureName = 'noUnassigned' | 'mixed' | 'allUnassigned' | 'zeroOpen' | 'alias';
const S = ALL_STORES;
let seq = 0;
/** start = days since recruiting started (null = not started); plan stage left null unless it is an applicable plan */
const rec = (recruiter: string | null, plan: Plan, startDaysAgo: number | null, storeIx = 0, extra: Partial<PipelineRecord> = {}): PipelineRecord => {
  const s = S[storeIx % S.length], applicable = plan !== 'Hold' && plan !== 'No Plan';
  return { id: `FX${String(++seq).padStart(3, '0')}`, plan, stage: applicable ? (plan === 'External Recruit' ? 'ext.recruiting' : 'int.review') : null, storeKey: s.code, storeCode: s.code, storeName: s.name, group: s.group, subregion: s.subregion, department: 'Fresh', position: 'Cashier', recruiter, openedOn: addDays(MOCK_TODAY, -(startDaysAgo ?? 5)), startState: startDaysAgo === null ? 'not_started' : 'started', startedAt: startDaysAgo === null ? null : addDays(MOCK_TODAY, -startDaysAgo), stageSince: applicable ? addDays(MOCK_TODAY, -2) : null, migrationStamped: false, legacy: false, ...extra };
};
export const P3_FIXTURES: Record<P3FixtureName, () => PipelineRecord[]> = {
  /** (1) no unassigned records */
  noUnassigned: () => [rec('Recruiter A', 'External Recruit', 10, 0), rec('Recruiter A', 'External Recruit', 40, 1), rec('Recruiter A', 'Internal Promote', 70, 2), rec('Recruiter B', 'Internal Transfer', 100, 3), rec('Recruiter B', 'External Recruit', 0, 4), rec('Recruiter B', 'External Recruit', 31, 5)],
  /** (2) mixed assigned + unassigned (an unassigned Hold and No Plan record included) */
  mixed: () => [rec('Recruiter A', 'External Recruit', 12, 0), rec('Recruiter A', 'Internal Promote', 45, 1), rec('Recruiter B', 'External Recruit', 95, 2), rec(null, 'External Recruit', 20, 3), rec(null, 'Internal Transfer', null, 4), rec(null, 'Hold', 8, 5), rec(null, 'No Plan', null, 6), rec('Recruiter B', 'Hold', 60, 7)],
  /** (3) all unassigned */
  allUnassigned: () => [rec(null, 'External Recruit', 10, 0), rec(null, 'External Recruit', 50, 1), rec(null, 'Internal Promote', 5, 2), rec(null, 'Hold', null, 3)],
  /** (4) zero open records */
  zeroOpen: () => [],
  /** (5) canonical alias: "Tee" -> "Thaworn Saelim" (explicit mock map) + near-names that must NOT merge */
  alias: () => [rec('Tee', 'External Recruit', 10, 0), rec('Tee', 'Internal Promote', 20, 1), rec('Thaworn Saelim', 'External Recruit', 30, 2), rec('Thaworn Saelym', 'External Recruit', 40, 3), rec('tee', 'External Recruit', 50, 4), rec('Somchai K.', 'Hold', 15, 5)],
};
export const buildP3Fixture = (n: P3FixtureName): PipelineRecord[] => { seq = 0; return P3_FIXTURES[n](); };
