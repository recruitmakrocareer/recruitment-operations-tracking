// Mirrors apps/api/src/rules.ts (statusGroup / allowedStatuses): keep identical.
export type StatusGroup = 'external' | 'internal' | 'none';
export const statusGroup = (plan?: string | null): StatusGroup =>
  plan === 'External Recruit' || plan === 'Parallel Search' ? 'external' : plan === 'Internal Promote' || plan === 'Internal Transfer' ? 'internal' : 'none';
export const EXTERNAL_STATUSES = ['Recruiting', 'Review CV', 'Interview', 'Hiring', 'Onboarding', 'Closed'];
export function allowedStatuses(plan?: string | null): string[] {
  const g = statusGroup(plan);
  return g === 'external' ? EXTERNAL_STATUSES : g === 'internal' ? (plan === 'Internal Promote' ? ['In Progress', 'Promote Done'] : ['In Progress', 'Transfer Done']) : [];
}
export const REOPEN_REASONS: [string, string][] = [['resign', 'ลาออก'], ['transfer', 'โยกย้าย'], ['promote', 'เลื่อนตำแหน่ง'], ['other', 'อื่นๆ']];
