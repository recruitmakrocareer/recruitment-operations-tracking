// The loading / error / empty states shared by every Dashboard page. A page renders its cards only when a complete data set of the CURRENT filters is ready.
import type { ReactNode } from 'react';
import type { Row } from '@/api';
import { SkeletonCards } from '@/components/Skeleton';
import { EmptyState } from '@/components/EmptyState';
import { T, KPI, biParts } from '@/labels';
import { EMPTY_DASH_FILTERS } from './filters';
import { useDash } from './DashContext';

/** `kpi` = /api/kpi; `bud` = /api/budget/summary (only on the Overview, null elsewhere) */
/** `keepEmpty`: the page decides what zero positions mean (Data Quality needs its own list to tell "nothing to assess" from a failed load), so the generic filtered-empty state is skipped */
export function DashGate({ children, keepEmpty = false }: { children: (d: { kpi: Row; bud: Row | null; at: Date }) => ReactNode; keepEmpty?: boolean }) {
  const d = useDash(); const { st, options, qs, filtered } = d; const overview = d.page === 'overview';
  if (!options || st.status === 'idle' || st.status === 'loading' || st.qs !== qs || (st.status === 'ready' && overview && !st.bud))
    return <div aria-busy="true" data-testid="dash-loading"><SkeletonCards n={5} /><SkeletonCards n={4} /></div>;
  if (st.status === 'error') return <EmptyState kind="error" message={<>{T.dash.loadError}<br /><small data-testid="dash-error-detail">{st.message}</small></>} onRetry={d.reload} />;
  const { kpi, bud } = st;
  if (!keepEmpty && filtered && kpi.total === 0 && (!overview || (bud?.budget_hc ?? 0) === 0))
    return <EmptyState kind="filtered" message={T.dash.fbar.empty} onClear={() => d.setFilters({ ...EMPTY_DASH_FILTERS })}><small>{T.dash.fbar.emptyHint}</small></EmptyState>;
  const sc = biParts(KPI.scope(d.me.stores === null, filtered));
  return <>
    <p className="scopeline text-xs text-muted-foreground" title={sc.sub} data-testid="scopeline">{sc.main}</p>
    {children({ kpi, bud, at: st.at })}
  </>;
}
