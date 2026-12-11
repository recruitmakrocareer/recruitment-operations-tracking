// Dashboard frame: six pages switched by plain buttons (role="tablist" / "tab" / aria-selected, no extra dependency).
// The provider (filters + data) sits above the tabs, so the filter bar and the data are shared by every page. All six pages are built.
import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { T } from '@/labels';
import type { Me } from '@/api';
import { fmtAsOf } from '@/format';
import { BUILT_PAGES, DASH_PAGES, type DashPage } from './config';
import { DashProvider, useDash } from './DashContext';
import { FilterBar } from './FilterBar';
import { PipelinePage } from './pages/PipelinePage';
import { AgingPage } from './pages/AgingPage';
import { DrillPage } from './pages/DrillPage';
import { WorkloadPage } from './pages/WorkloadPage';
import { QualityPage } from './pages/QualityPage';

function Frame({ overview }: { overview: ReactNode }) {
  const d = useDash(); const { page, me } = d;
  const refs = useRef<Partial<Record<DashPage, HTMLButtonElement | null>>>({});
  const go = (p: DashPage) => { d.setPage(p); refs.current[p]?.focus(); };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = DASH_PAGES.length;
    if (e.key === 'ArrowRight') { e.preventDefault(); go(DASH_PAGES[(i + 1) % n]); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(DASH_PAGES[(i + n - 1) % n]); }
    else if (e.key === 'Home') { e.preventDefault(); go(DASH_PAGES[0]); } else if (e.key === 'End') { e.preventDefault(); go(DASH_PAGES[n - 1]); }
  };
  const ready = d.st.status === 'ready' && d.st.qs === d.qs ? d.st.at : undefined;
  const head = <div className="pagehead"><h2>{T.nav.dash}</h2>{me.role === 'EXEC' && <span className="readonly-badge" title={T.readOnlyHint}>{T.readOnly}</span>}{ready && <span className="asof">{T.dash.asOf(fmtAsOf(ready))}</span>}</div>;
  const body = !BUILT_PAGES.includes(page) ? <EmptyState kind="unconfigured" message={<>{T.dashPages.soon}<br /><small>{T.dashPages.soonHint}</small></>} className="my-4" />
    : page === 'overview' ? overview : page === 'pipeline' ? <PipelinePage /> : page === 'aging' ? <AgingPage /> : page === 'drill' ? <DrillPage /> : page === 'quality' ? <QualityPage /> : <WorkloadPage />;
  return <>
    <div role="tablist" aria-label={T.dashPages.menu} className="dashtabs">
      {DASH_PAGES.map((p, i) => <button key={p} ref={el => { refs.current[p] = el; }} type="button" role="tab" id={`dash-tab-${p}`} aria-selected={page === p} aria-controls={`dash-panel-${p}`}
        tabIndex={page === p ? 0 : -1} className={page === p ? 'on' : ''} onClick={() => d.setPage(p)} onKeyDown={e => onKey(e, i)}>{T.dashPages[p]}</button>)}
    </div>
    <div role="tabpanel" id={`dash-panel-${page}`} aria-labelledby={`dash-tab-${page}`} tabIndex={0} className="dashpanel">
      {head}
      {d.lookupError ? <EmptyState kind="error" message={T.dash.loadError} onRetry={d.reload} />
        : <>{d.options && BUILT_PAGES.includes(page) && <FilterBar value={d.filters} options={d.options} onChange={d.setFilters} />}{body}</>}
    </div>
  </>;
}

export function DashboardShell({ me, tick, onDrill, overview }: { me: Me; tick: number; onDrill: (qs: string) => void; overview: ReactNode }) {
  return <DashProvider me={me} tick={tick} onDrill={onDrill}><Frame overview={overview} /></DashProvider>;
}
