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
/** Sort options. `storeBy: 'code'` sorts the Store column by store code instead of store name (Dashboard Drill Down and Data Quality only; the Vacancy Management grid keeps sorting by name). */
export type SortOpts = { storeBy?: 'code' };
/** store code as sorted: surrounding whitespace trimmed, a missing code is '' */
export const storeCodeOf = (r: Row): string => String(r.store_code ?? '').trim();
/**
 * Order two NON-empty, trimmed store codes. Pure: 0 only when the strings are identical.
 *  - digits-only codes first, compared by numeric value (digit strings: leading zeros stripped, then by length, then lexicographic, so no Number() precision loss);
 *    equal value with different padding (1, 01, 001) is ordered by the raw string, so the order is deterministic;
 *  - then every other code, by localeCompare with numeric collation; if localeCompare says 0 for two different strings, the raw string decides.
 */
export function compareStoreCode(a: string, b: string): number {
  if (a === b) return 0;
  const an = /^\d+$/.test(a), bn = /^\d+$/.test(b);
  if (an !== bn) return an ? -1 : 1;
  if (an) {
    const x = a.replace(/^0+(?=\d)/, ''), y = b.replace(/^0+(?=\d)/, '');
    if (x.length !== y.length) return x.length - y.length;
    if (x !== y) return x < y ? -1 : 1;
    return a < b ? -1 : 1;
  }
  return a.localeCompare(b, 'th', { numeric: true }) || (a < b ? -1 : 1);
}
/**
 * Grid order, strictly in this priority:
 *  1. group (open > closed > not vacant), unchanged and always first;
 *  2. an empty value last, inside the same group, in ASC and in DESC (decided before the direction is applied);
 *  3. the chosen column (the store code when opts.storeBy === 'code' and the column is Store); the direction multiplies only this step;
 *  4. rows that compare equal keep their original order (stable sort, comparator returns 0).
 * Without a chosen column: seniority of the level, then department A-Z. DESC is never built with reverse(). The input array and its rows are not changed.
 */
export function sortRows(rows: Row[], sort: SortState, opts?: SortOpts): Row[] {
  const col = SORT_COLS.find(c => c.key === sort.key);
  const dir = sort.dir === 'desc' ? -1 : 1;
  const byCode = col?.key === 'store' && opts?.storeBy === 'code';
  return [...rows].sort((a, b) => {
    if (rankOf(a) !== rankOf(b)) return rankOf(a) - rankOf(b);
    if (!col) {
      const lr = levelRank(a.level) - levelRank(b.level); if (lr) return lr;
      return (a.department ?? '').localeCompare(b.department ?? '', 'th', { numeric: true });
    }
    const x = byCode ? storeCodeOf(a) : col.get(a), y = byCode ? storeCodeOf(b) : col.get(b);
    if (!x && !y) return 0; if (!x) return 1; if (!y) return -1;
    return dir * (byCode ? compareStoreCode(x, y) : x.localeCompare(y, 'th', { numeric: true }));
  });
}
