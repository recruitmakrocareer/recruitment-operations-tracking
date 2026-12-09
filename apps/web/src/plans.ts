// Mirrors apps/api/src/rules.ts (statusGroup / allowedStatuses / defaultStatus): keep identical.
export type StatusGroup = 'external' | 'internal' | 'hold' | 'none';
export const statusGroup = (plan?: string | null): StatusGroup =>
  plan === 'External Recruit' ? 'external' : plan === 'Internal Promote' || plan === 'Internal Transfer' ? 'internal' : plan === 'Hold' ? 'hold' : 'none';
export const EXTERNAL_STATUSES = ['Recruiting', 'Review CV', 'Interview', 'Hiring', 'Onboarding', 'Closed'];
export function allowedStatuses(plan?: string | null): string[] {
  const g = statusGroup(plan);
  return g === 'external' ? EXTERNAL_STATUSES : g === 'internal' ? (plan === 'Internal Promote' ? ['In Progress', 'Promote Done'] : ['In Progress', 'Transfer Done']) : g === 'hold' ? ['Hold'] : [];
}
export const defaultStatus = (plan?: string | null): string | null => { const g = statusGroup(plan); return g === 'internal' ? 'In Progress' : g === 'hold' ? 'Hold' : null; };
export const isInternalDone = (s?: string | null) => s === 'Promote Done' || s === 'Transfer Done';
/** short wording of the vacancy reason (domain vacancy_reason) for the list line "ลาออก · เริ่มสรรหา dd/mm/พ.ศ." */
export const SHORT_REASON: Record<string, string> = { Resignation: 'ลาออก', 'Transfer Out': 'โอนย้าย', Promotion: 'เลื่อนตำแหน่ง', Other: 'อื่นๆ' };
export const OTHER_REASON = 'Other';
