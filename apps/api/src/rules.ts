// Pure business rules (no imports). Mirrors rpt.v_vacancy_dq in db/migrations/V001__init.sql.
// Codes = text before " – " in the original Excel labels (see db/seed/lookup.csv).

export type QueueGroup = 'TA' | 'INT' | 'HOLD' | 'UNCLASS' | 'CLOSED' | 'PENDING';

export interface VacancyRules {
  headcount: number;
  vacancy_confirmed: string | null;
  fulfillment_plan: string | null;
  current_coverage: string | null;
  internal_status: string | null;
  internal_decision_date: string | null;
  hiring_priority: string | null;
  external_required: string | null;
}

export function queueGroup(v: Pick<VacancyRules, 'vacancy_confirmed' | 'fulfillment_plan'>): QueueGroup {
  if (v.vacancy_confirmed === 'No') return 'CLOSED';
  if (v.vacancy_confirmed !== 'Yes') return 'PENDING';
  switch (v.fulfillment_plan) {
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
  const q = queueGroup(v);
  if (blank(v.vacancy_confirmed)) add('NO_CONFIRM', 'ยังไม่ตอบ Vacancy Confirmed');
  if (!(v.headcount > 0)) add('HEADCOUNT', 'Headcount ต้องมากกว่า 0');
  if (v.vacancy_confirmed === 'Yes' && (blank(v.fulfillment_plan) || v.fulfillment_plan === 'Cancel / No Replacement'))
    add('PLAN', 'ตำแหน่งยังว่างแต่ Fulfillment Plan ว่างหรือเป็น Cancel');
  if (q === 'TA') {
    if (blank(v.hiring_priority)) add('TA_PRIORITY', 'สรรหาภายนอก ต้องระบุ Hiring Priority');
    if (blank(v.current_coverage)) add('TA_COVERAGE', 'สรรหาภายนอก ต้องระบุ Current Coverage');
    if (blank(v.external_required)) add('TA_EXTERNAL', 'สรรหาภายนอก ต้องระบุ External Recruitment Required');
    else if (v.external_required === 'No') add('TA_EXTERNAL_NO', 'Plan เป็น External Recruit แต่ External Required = No');
  }
  if (q === 'INT') {
    if (blank(v.internal_status)) add('INT_STATUS', 'Internal plan ต้องระบุ Candidate Status');
    else if (v.internal_status === 'No Candidate' || v.internal_status === 'Not Applicable')
      add('INT_NO_CAND', 'Internal plan แต่ Candidate Status = No Candidate / Not Applicable');
    if (v.external_required === 'Yes') add('INT_EXT_YES', 'Internal plan แต่ External Required = Yes');
    if (blank(v.internal_decision_date)) add('INT_NO_DATE', 'Internal plan ต้องระบุ Internal Decision Date');
  }
  if (q === 'HOLD' && v.hiring_priority !== 'Hold') add('HOLD_PRIORITY', 'Plan เป็น Hold แต่ Hiring Priority ไม่ใช่ Hold');
  return out;
}

export const isCriticalExposure = (v: VacancyRules) =>
  queueGroup(v) === 'TA' && v.hiring_priority === 'Critical' && v.current_coverage === 'No Coverage';
