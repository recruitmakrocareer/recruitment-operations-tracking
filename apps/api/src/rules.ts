// Pure business rules (no imports). Mirrors rpt.v_vacancy_dq in db/migrations/V010__status_by_plan_and_cycles.sql.
// Codes = text before " – " in the original Excel labels (see db/seed/lookup.csv).

export type QueueGroup = 'TA' | 'INT' | 'HOLD' | 'UNCLASS' | 'CLOSED' | 'PENDING';

export interface VacancyRules {
  headcount: number;
  fulfillment_plan: string | null;
  internal_status: string | null;
  recruitment_status: string | null;
}

/** Queue Group depends on Fulfillment Plan only (mirrors vm.vacancy.queue_group) */
export function queueGroup(v: Pick<VacancyRules, 'fulfillment_plan'>): QueueGroup {
  switch (v.fulfillment_plan) {
    case null:
    case undefined:
    case '': return 'PENDING';
    case 'Cancel / No Replacement': return 'CLOSED';
    case 'External Recruit':
    case 'Parallel Search': return 'TA';
    case 'Internal Promote':
    case 'Internal Transfer': return 'INT';
    case 'Hold': return 'HOLD';
    default: return 'UNCLASS';
  }
}

// ---- Recruitment Status depends on the Fulfillment Plan ----
export const EXTERNAL_PLANS = ['External Recruit', 'Parallel Search'] as const;
export const EXTERNAL_STATUSES = ['Recruiting', 'Review CV', 'Interview', 'Hiring', 'Onboarding', 'Closed'] as const;
export const INTERNAL_STATUSES = ['In Progress', 'Promote Done', 'Transfer Done'] as const;
export type StatusGroup = 'external' | 'internal' | 'none';

export function statusGroup(plan: string | null | undefined): StatusGroup {
  if (plan === 'External Recruit' || plan === 'Parallel Search') return 'external';
  if (plan === 'Internal Promote' || plan === 'Internal Transfer') return 'internal';
  return 'none'; // Hold, Cancel / No Replacement, blank
}
/** statuses allowed for a plan (Promote Done only for Internal Promote, Transfer Done only for Internal Transfer) */
export function allowedStatuses(plan: string | null | undefined): readonly string[] {
  switch (statusGroup(plan)) {
    case 'external': return EXTERNAL_STATUSES;
    case 'internal': return plan === 'Internal Promote' ? ['In Progress', 'Promote Done'] : ['In Progress', 'Transfer Done'];
    default: return [];
  }
}
/** statuses that end a recruitment cycle */
export const isDoneStatus = (s: string | null | undefined) => s === 'Closed' || s === 'Promote Done' || s === 'Transfer Done';

export interface DqIssue { code: string; message_th: string }

const blank = (x: string | null | undefined) => x === null || x === undefined || x === '';

export function dqIssues(v: VacancyRules): DqIssue[] {
  const out: DqIssue[] = [];
  const add = (code: string, message_th: string) => out.push({ code, message_th });
  if (!(v.headcount > 0)) add('HEADCOUNT', 'Headcount ต้องมากกว่า 0');
  if (blank(v.fulfillment_plan)) add('NO_PLAN', 'ยังไม่ระบุ Fulfillment Plan');
  if (queueGroup(v) === 'INT') {
    if (blank(v.internal_status)) add('INT_STATUS', 'Internal plan ต้องระบุสถานะ Promote/Transfer');
    else if (v.internal_status === 'No Candidate' || v.internal_status === 'Not Applicable')
      add('INT_NO_CAND', 'Internal plan แต่สถานะ = No Candidate / Not Applicable');
  }
  if (!blank(v.recruitment_status) && !allowedStatuses(v.fulfillment_plan).includes(v.recruitment_status as string))
    add('STATUS_MISMATCH', 'สถานะไม่ตรงกับ Plan');
  return out;
}
