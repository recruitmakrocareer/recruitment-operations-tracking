// Pure business rules (no imports). Mirrors rpt.v_vacancy_dq in db/migrations/V007__drop_legacy_fields.sql.
// Codes = text before " – " in the original Excel labels (see db/seed/lookup.csv).

export type QueueGroup = 'TA' | 'INT' | 'HOLD' | 'UNCLASS' | 'CLOSED' | 'PENDING';

export interface VacancyRules {
  headcount: number;
  fulfillment_plan: string | null;
  internal_status: string | null;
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
  return out;
}
