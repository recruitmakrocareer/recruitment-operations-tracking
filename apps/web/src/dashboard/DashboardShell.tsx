// Dashboard frame: six pages switched by plain buttons (role="tablist" / "tab" / aria-selected, no extra dependency). Only Overview is built; the others show an EmptyState.
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { T } from '@/labels';
import { BUILT_PAGES, DASH_PAGES, type DashPage } from './config';

export function DashboardShell({ overview }: { overview: ReactNode }) {
  const [page, setPage] = useState<DashPage>('overview');
  const refs = useRef<Partial<Record<DashPage, HTMLButtonElement | null>>>({});
  const go = (p: DashPage) => { setPage(p); refs.current[p]?.focus(); };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = DASH_PAGES.length;
    if (e.key === 'ArrowRight') { e.preventDefault(); go(DASH_PAGES[(i + 1) % n]); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(DASH_PAGES[(i + n - 1) % n]); }
    else if (e.key === 'Home') { e.preventDefault(); go(DASH_PAGES[0]); } else if (e.key === 'End') { e.preventDefault(); go(DASH_PAGES[n - 1]); }
  };
  return <>
    <div role="tablist" aria-label={T.dashPages.menu} className="dashtabs">
      {DASH_PAGES.map((p, i) => <button key={p} ref={el => { refs.current[p] = el; }} type="button" role="tab" id={`dash-tab-${p}`} aria-selected={page === p} aria-controls={`dash-panel-${p}`}
        tabIndex={page === p ? 0 : -1} className={page === p ? 'on' : ''} onClick={() => setPage(p)} onKeyDown={e => onKey(e, i)}>{T.dashPages[p]}</button>)}
    </div>
    <div role="tabpanel" id={`dash-panel-${page}`} aria-labelledby={`dash-tab-${page}`} tabIndex={0} className="dashpanel">
      {BUILT_PAGES.includes(page) ? overview : <EmptyState kind="unconfigured" message={<>{T.dashPages.soon}<br /><small>{T.dashPages.soonHint}</small></>} className="my-4" />}
    </div>
  </>;
}
