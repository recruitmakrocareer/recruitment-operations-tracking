// Rows of the Drill Down page: ONE call to GET /api/vacancies with the Dashboard filters (region / store / department, the same string every page uses) and, for the
// default view, open=1 (open positions only; no include_filled). Nothing is counted or grouped here: the rows are what the API returned.
// Same rules as the other pages: new filters or view -> loading state and the old request is aborted; a live refresh (tick) keeps the rows on screen.
import { useEffect, useRef, useState } from 'react';
import { api, type Row } from '@/api';
import { apiErrorText } from '@/apiError';

export type DrillView = 'open' | 'all';
export type DrillState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; key: string; rows: Row[]; total: number; truncated: boolean; at: Date };

/** the API query of the page: the Dashboard filters, plus open=1 for the open-only view. The all view sends nothing more (it is open + closed positions, as the API returns them). */
export const drillQuery = (filterQs: string, view: DrillView): string => {
  const p = new URLSearchParams(filterQs); if (view === 'open') p.set('open', '1'); return p.toString();
};

export function useDrillRows(filterQs: string, view: DrillView, enabled: boolean, tick: number, retry: number): DrillState {
  const [st, setSt] = useState<DrillState>({ status: 'idle' });
  const lastKey = useRef('');
  useEffect(() => {
    if (!enabled) { lastKey.current = ''; setSt({ status: 'idle' }); return; }
    const key = `${drillQuery(filterQs, view)}|${retry}`; const same = key === lastKey.current; lastKey.current = key;
    if (!same) setSt({ status: 'loading' });
    const ac = new AbortController();
    api.list(drillQuery(filterQs, view), ac.signal)
      .then(r => { if (!ac.signal.aborted) setSt({ status: 'ready', key: drillQuery(filterQs, view), rows: r.rows, total: r.total ?? r.rows.length, truncated: !!r.truncated, at: new Date() }); })
      .catch(e => { if (!ac.signal.aborted && !(e instanceof DOMException && e.name === 'AbortError')) setSt({ status: 'error', message: apiErrorText(e) }); });
    return () => ac.abort();
  }, [filterQs, view, enabled, tick, retry]);
  return st;
}
