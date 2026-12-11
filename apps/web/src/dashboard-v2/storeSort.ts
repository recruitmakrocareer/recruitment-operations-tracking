// Store-code ordering (D11, re-implemented): natural / numeric ("2" < "10" < "100"), deterministic, stable, missing codes always last.
const CHUNK = /(\d+)|(\D+)/g;
const parts = (s: string) => s.match(CHUNK) ?? [];
/** natural compare of two non-empty codes: digit runs compare as numbers, other runs as text (case-insensitive) */
export function compareCode(a: string, b: string): number {
  const x = parts(a.trim()), y = parts(b.trim());
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const p = x[i], q = y[i], pn = /^\d/.test(p), qn = /^\d/.test(q);
    if (pn && qn) { const d = Number(p) - Number(q); if (d !== 0) return d < 0 ? -1 : 1; }
    else { const c = p.toLowerCase().localeCompare(q.toLowerCase(), 'en'); if (c !== 0) return c < 0 ? -1 : 1; }
  }
  return x.length - y.length < 0 ? -1 : x.length - y.length > 0 ? 1 : 0;
}
const missing = (c: string | null | undefined) => c === null || c === undefined || c.trim() === '';
/** stable sort by store code. Missing codes stay last in BOTH directions. Ties keep their original relative order. */
export function sortByStoreCode<T>(rows: readonly T[], code: (r: T) => string | null | undefined, dir: 'asc' | 'desc'): T[] {
  return rows.map((r, i) => ({ r, i })).sort((a, b) => {
    const ma = missing(code(a.r)), mb = missing(code(b.r));
    if (ma || mb) return ma && mb ? a.i - b.i : ma ? 1 : -1;
    const c = compareCode(code(a.r) as string, code(b.r) as string);
    return c !== 0 ? (dir === 'asc' ? c : -c) : a.i - b.i;
  }).map(x => x.r);
}
