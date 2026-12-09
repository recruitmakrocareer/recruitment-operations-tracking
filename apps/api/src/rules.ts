// Pure business rules (no imports). Mirrors rpt.v_vacancy_dq in db/migrations/V016__vacancy_info_and_dq.sql.
// Codes = text before " – " in the original Excel labels (see db/seed/lookup.csv).

export interface VacancyRules {
  headcount: number;
  fulfillment_plan: string | null;
  internal_status: string | null;
  recruitment_status: string | null;
  /** false = the current cycle is closed ("ไม่ว่าง"); undefined is treated as open */
  is_open?: boolean;
}

// ---- Fulfillment Plan (4 values) and Recruitment Status per plan ----
export const FULFILLMENT_PLANS = ['External Recruit', 'Internal Promote', 'Internal Transfer', 'Hold'] as const;
export const EXTERNAL_STATUSES = ['Recruiting', 'Review CV', 'Interview', 'Hiring', 'Onboarding', 'Closed'] as const;
export const INTERNAL_STATUSES = ['In Progress', 'Promote Done', 'Transfer Done'] as const;
export const HOLD_STATUS = 'Hold';
/** external = TA/ADMIN edit | internal = HR edits (In Progress / Done) | hold = set automatically | none = no status */
export type StatusGroup = 'external' | 'internal' | 'hold' | 'none';

export function statusGroup(plan: string | null | undefined): StatusGroup {
  if (plan === 'External Recruit') return 'external';
  if (plan === 'Internal Promote' || plan === 'Internal Transfer') return 'internal';
  if (plan === 'Hold') return 'hold';
  return 'none'; // blank plan
}
/** statuses allowed for a plan (Promote Done only for Internal Promote, Transfer Done only for Internal Transfer) */
export function allowedStatuses(plan: string | null | undefined): readonly string[] {
  switch (statusGroup(plan)) {
    case 'external': return EXTERNAL_STATUSES;
    case 'internal': return plan === 'Internal Promote' ? ['In Progress', 'Promote Done'] : ['In Progress', 'Transfer Done'];
    case 'hold': return [HOLD_STATUS];
    default: return [];
  }
}
/** status a vacancy gets when the plan is chosen / changed: Internal -> In Progress, Hold -> Hold, External -> none (waits for TA) */
export function defaultStatus(plan: string | null | undefined): string | null {
  const g = statusGroup(plan);
  return g === 'internal' ? 'In Progress' : g === 'hold' ? HOLD_STATUS : null;
}
/** statuses that end a recruitment cycle (Promote / Transfer Done end it on their effective date) */
export const isDoneStatus = (s: string | null | undefined) => s === 'Closed' || s === 'Promote Done' || s === 'Transfer Done';
/** Internal Done statuses: closed on the effective date, not immediately */
export const isInternalDone = (s: string | null | undefined) => s === 'Promote Done' || s === 'Transfer Done';
/** statuses that mean recruiting work has started (sets recruiting_started_at) */
export const isActiveStatus = (s: string | null | undefined) => !!s && !isDoneStatus(s) && s !== HOLD_STATUS;

export interface DqIssue { code: string; message_th: string }

const blank = (x: string | null | undefined) => x === null || x === undefined || x === '';
const isInternalPlan = (p: string | null | undefined) => p === 'Internal Promote' || p === 'Internal Transfer';

export function dqIssues(v: VacancyRules): DqIssue[] {
  const out: DqIssue[] = [];
  if (v.is_open === false) return out; // closed ("ไม่ว่าง") rows never carry warnings
  const add = (code: string, message_th: string) => out.push({ code, message_th });
  if (!(v.headcount > 0)) add('HEADCOUNT', 'Headcount ต้องมากกว่า 0');
  if (blank(v.fulfillment_plan)) add('NO_PLAN', 'ยังไม่ระบุ Fulfillment Plan');
  // Internal plan must carry a status (In Progress / Promote Done / Transfer Done); the old internal_status field is no longer used
  if (isInternalPlan(v.fulfillment_plan) && blank(v.recruitment_status)) add('INT_STATUS', 'Internal plan ต้องระบุสถานะ Promote/Transfer');
  if (!blank(v.recruitment_status) && !allowedStatuses(v.fulfillment_plan).includes(v.recruitment_status as string))
    add('STATUS_MISMATCH', 'สถานะไม่ตรงกับ Plan');
  return out;
}

/**
 * Legacy plan/status of the 27 Oct 2026 HR update -> current rules (same mapping as migration V015, used by the seed):
 * Parallel Search -> External Recruit | Cancel / No Replacement -> no plan, closed | Internal without status -> In Progress | Hold -> status Hold.
 */
export function normalizeLegacyVacancy(plan: string | null, status: string | null): { plan: string | null; status: string | null; closed: boolean } {
  let p = plan || null, s = status || null, closed = false;
  if (p === 'Parallel Search') p = 'External Recruit';
  if (p === 'Cancel / No Replacement') { p = null; s = null; closed = true; }
  if ((p === 'Internal Promote' || p === 'Internal Transfer') && !s) s = 'In Progress';
  if (p === 'Hold') s = HOLD_STATUS;
  if (isDoneStatus(s)) closed = true;
  return { plan: p, status: s, closed };
}
