// V2-P4 Data Quality classification = a faithful PORT of the existing V1 rule (apps/api/src/rules.ts dqIssues, mirrored by rpt.v_vacancy_dq in V016).
// Decision D17 (clarification, NOT a new rule): V1 is the authoritative DQ contract. Nothing here redefines it.
//   - a closed record never carries an issue (`is_open === false` -> []), whatever its field values;
//   - five codes, exact V1 predicates, below;
//   - Hold / No Recruiter / Not Started / Pending Effective Date are NOT issues by themselves (no predicate looks at them).
// No import from apps/api (the UI never imports server code); the V1 rule is copied as data + predicates and covered by dashboard-v2-p4-logic.test.ts.
export const DQ_CODES = ['HEADCOUNT', 'NO_PLAN', 'INT_STATUS', 'EXT_STATUS', 'STATUS_MISMATCH'] as const;
export type DqCode = (typeof DQ_CODES)[number];
const EXTERNAL_STATUSES = ['Recruiting', 'Review CV', 'Interview', 'Hiring', 'Onboarding', 'Closed'] as const;
const blank = (x: string | null | undefined) => x === null || x === undefined || x === '';
/** V1 allowedStatuses(plan) */
export function allowedStatuses(plan: string | null | undefined): readonly string[] {
  if (plan === 'External Recruit') return EXTERNAL_STATUSES;
  if (plan === 'Internal Promote') return ['In Progress', 'Promote Done'];
  if (plan === 'Internal Transfer') return ['In Progress', 'Transfer Done'];
  if (plan === 'Hold') return ['Hold'];
  return [];
}
export interface DqInput { isOpen: boolean; headcount: number | null; /** fulfillment plan as stored; '' = blank */ plan: string; /** recruitment status as stored; '' = blank */ status: string }
/** V1 dqIssues(): same predicates, same order. Closed records never carry issues. */
export function dqIssueCodes(v: DqInput): DqCode[] {
  const out: DqCode[] = [];
  if (v.isOpen === false) return out; // V1: closed rows never carry warnings
  if (!(typeof v.headcount === 'number' && v.headcount > 0)) out.push('HEADCOUNT');
  if (blank(v.plan)) out.push('NO_PLAN');
  if ((v.plan === 'Internal Promote' || v.plan === 'Internal Transfer') && blank(v.status)) out.push('INT_STATUS');
  if (v.plan === 'External Recruit' && blank(v.status)) out.push('EXT_STATUS');
  if (!blank(v.status) && !allowedStatuses(v.plan).includes(v.status)) out.push('STATUS_MISMATCH');
  return out;
}
