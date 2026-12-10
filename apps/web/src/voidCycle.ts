// "ยกเลิกการแจ้ง" (void a cycle reported by mistake): when the button shows, and when to warn that TA already started.
export interface VoidMe { can_void?: boolean }
export interface VoidRow { is_open?: boolean | number | null; cycle_closed_at?: string | null; row_type?: string | null; recruiter?: string | null; recruitment_status?: string | null }

/** statuses that are past the first "Recruiting" step (TA / HR has already worked on the position) */
export const PAST_RECRUITING = new Set(['Review CV', 'Interview', 'Hiring', 'Onboarding', 'In Progress', 'Promote Done', 'Transfer Done']);

/** button shows on a position whose current cycle is still open, for a role that may void (the API re-checks role, store scope and cycle state) */
export const canShowVoid = (me: VoidMe, row: VoidRow | null | undefined, readonly = false) =>
  !!row && !readonly && !!me.can_void && !!row.is_open && !row.cycle_closed_at && row.row_type !== 'filled';

/** warn (never block) when a recruiter is assigned or the status is already beyond Recruiting */
export const taStarted = (row: VoidRow) => !!(row.recruiter && row.recruiter.trim()) || (!!row.recruitment_status && PAST_RECRUITING.has(row.recruitment_status));
