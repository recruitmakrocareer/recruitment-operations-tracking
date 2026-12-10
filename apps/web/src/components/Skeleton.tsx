import { Skeleton as Block } from '@/components/ui/skeleton';
import { T } from '@/labels';
/** placeholders while data loads (screen readers hear "กำลังโหลด"); static blocks, no shimmer */
export function SkeletonTable({ cols = 7, rows = 8 }: { cols?: number; rows?: number }) {
  return <div className="tablewrap" role="status" aria-live="polite" aria-busy="true"><span className="sr-only">{T.skeleton}</span>
    <table className="dt" aria-hidden="true"><tbody>{Array.from({ length: rows }, (_, i) => <tr key={i}>{Array.from({ length: cols }, (_, j) => <td key={j}><Block className={j === 2 ? 'h-3.5 w-4/5' : 'h-3.5 w-3/5'} /></td>)}</tr>)}</tbody></table></div>;
}
export function SkeletonCards({ n = 5 }: { n?: number }) {
  return <div className="tiles" role="status" aria-live="polite" aria-busy="true"><span className="sr-only">{T.skeleton}</span>
    {Array.from({ length: n }, (_, i) => <div key={i} className="rounded-lg border border-border border-l-4 border-l-primary bg-card p-4 shadow-sm" aria-hidden="true"><Block className="mb-2 h-8 w-1/2" /><Block className="h-3.5 w-4/5" /></div>)}</div>;
}
