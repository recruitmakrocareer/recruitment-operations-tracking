import { levelRank } from './levelOrder';
import { allowedStatuses } from './plans';
import type { Row } from './api';

/** sortable columns of the position grid (key = URL ?sort=) */
export const SORT_COLS: { key: string; get: (r: Row) => string }[] = [
  { key: 'store', get: r => r.store_name ?? '' }, { key: 'department', get: r => r.department ?? '' }, { key: 'position', get: r => r.position_title ?? '' }, { key: 'level', get: r => r.level ?? '' },
  { key: 'plan', get: r => r.fulfillment_plan ?? '' }, { key: 'status', get: r => (allowedStatuses(r.fulfillment_plan).includes(r.recruitment_status) ? r.recruitment_status : '') ?? '' }, { key: 'recruiter', get: r => r.recruiter ?? '' },
];
export type SortState = { key: string; dir: 'asc' | 'desc' };
/** open (still vacant) first, then closed, then "not vacant" budget rows; this group order is kept for every sort */
export const rankOf = (r: Row) => (r.row_type === 'filled' ? 2 : r.row_type === 'closed' || r.is_open === false ? 1 : 0);
/** Grid order: group (open > closed > not vacant), then the chosen column, or by default seniority of the level then department A-Z. Empty values last. */
export function sortRows(rows: Row[], sort: SortState): Row[] {
  const col = SORT_COLS.find(c => c.key === sort.key);
  const dir = sort.dir === 'desc' ? -1 : 1;
  return [...rows].sort((a, b) => {
    if (rankOf(a) !== rankOf(b)) return rankOf(a) - rankOf(b);
    if (!col) {
      const lr = levelRank(a.level) - levelRank(b.level); if (lr) return lr;
      return (a.department ?? '').localeCompare(b.department ?? '', 'th', { numeric: true });
    }
    const x = col.get(a), y = col.get(b);
    if (!x && !y) return 0; if (!x) return 1; if (!y) return -1;
    return dir * x.localeCompare(y, 'th', { numeric: true });
  });
}
