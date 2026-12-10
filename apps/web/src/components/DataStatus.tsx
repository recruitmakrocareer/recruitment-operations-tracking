import { RefreshCw } from 'lucide-react';
import { FRESH, biParts } from '../labels';
import { fmtClock } from '../format';

/** data freshness (replaces the old "live" dot): auto-updating when the stream is open, otherwise "ข้อมูล ณ <time> (snapshot)"; the refresh button is always there */
export function DataStatus({ live, at, onRefresh }: { live: boolean; at: Date; onRefresh: () => void }) {
  const t = fmtClock(at); const b = live ? FRESH.live(t) : FRESH.snapshot(t); const m = biParts(b); const r = biParts(FRESH.refresh);
  return <span className="datastatus mr-2 inline-flex items-center gap-1.5 text-xs" role="status">
    <i className={`live ${live ? 'ok' : ''}`} aria-hidden="true" />
    <span title={m.sub}>{m.main}</span>
    <button type="button" onClick={onRefresh} title={r.sub} aria-label={r.main} className="hit inline-flex items-center gap-1 rounded-md border border-border bg-card px-1.5 py-0.5 text-xs text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"><RefreshCw className="size-3" aria-hidden="true" />{r.main}</button>
  </span>;
}
