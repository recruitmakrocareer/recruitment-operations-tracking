// Loads the data of the Dashboard as ONE set. /api/kpi is always requested; /api/budget/summary only when `withBudget` is true (the Overview).
// Both requests start together (Promise.all); when the filters change the old request(s) are aborted; the screen only ever shows a complete set
// that belongs to the current query. If a request of the set fails the whole set is an error (never half the numbers). Other pages never wait for,
// or fail because of, the budget endpoint.
//
// What happens when the effect runs again (same filters = same `qs` + `retry`):
//   tick / Refresh on the same page (Overview or any other)  -> request again, KEEP the data on screen until the new set is complete (no loading state)
//   Overview -> another page, data of these filters is ready  -> NO request (the /api/kpi answer on screen is already the right one)
//   Pipeline / Aging / Workload -> each other, data ready     -> NO request (same /api/kpi answer)
//   another page -> Overview                                  -> request kpi + budget; loading state until the complete set is there
//   page change while the data is in ERROR                    -> loading state and a new request (the new page never shows the old page's error)
//   different filters / retry                                 -> loading state, the old request is aborted
import { useEffect, useRef, useState } from 'react';
import { api, type Row } from '@/api';
import { apiErrorText } from '@/apiError';

export type DashState =
  | { status: 'idle' }
  | { status: 'loading'; qs: string }
  | { status: 'error'; qs: string; message: string }
  | { status: 'ready'; qs: string; kpi: Row; bud: Row | null; at: Date };

/** what the effect does when it runs again; pure, so it can be unit-tested */
export function dashFetchPlan(p: { sameKey: boolean; withBudget: boolean; prevWithBudget: boolean | null; tickChanged: boolean; ready: boolean; errored?: boolean; pageChanged?: boolean }): 'skip' | 'silent' | 'load' {
  if (!p.sameKey) return 'load';
  if (p.errored && p.pageChanged) return 'load'; // a new page must not inherit the error of the page it came from: show loading and ask again
  if (!p.withBudget && p.prevWithBudget === true && !p.tickChanged && p.ready) return 'skip'; // Overview -> another page: nothing to fetch
  if (p.withBudget && p.prevWithBudget === false) return 'load'; // another page -> Overview: the budget half is missing, so no data may be shown until both are there
  if (p.pageChanged && !p.tickChanged && p.ready && p.withBudget === p.prevWithBudget) return 'skip'; // Pipeline <-> Aging <-> Workload: same /api/kpi answer, nothing to ask
  return 'silent'; // refresh on the page we were already on
}

/** `enabled` = false until the filter options are known (so nothing outside the scope is ever sent) */
export function useDashData(qs: string, enabled: boolean, tick: number, retry: number, withBudget: boolean, page = ''): DashState {
  const [st, setSt] = useState<DashState>({ status: 'idle' });
  const lastKey = useRef(''); const prevWithBudget = useRef<boolean | null>(null); const prevTick = useRef(tick); const prevPage = useRef(page);
  const cur = useRef<DashState>(st); cur.current = st;
  useEffect(() => {
    if (!enabled) { lastKey.current = ''; prevWithBudget.current = null; setSt({ status: 'idle' }); return; }
    const key = `${qs}|${retry}`;
    const plan = dashFetchPlan({ sameKey: key === lastKey.current, withBudget, prevWithBudget: prevWithBudget.current, tickChanged: prevTick.current !== tick, ready: cur.current.status === 'ready' && cur.current.qs === qs, errored: cur.current.status === 'error', pageChanged: prevPage.current !== page });
    prevWithBudget.current = withBudget; prevTick.current = tick; prevPage.current = page; lastKey.current = key;
    if (plan === 'skip') return;
    if (plan === 'load') setSt({ status: 'loading', qs });
    const ac = new AbortController();
    Promise.all([api.kpi(qs, ac.signal), withBudget ? api.budgetSummary(qs, ac.signal) : Promise.resolve(null)])
      .then(([kpi, bud]) => { if (!ac.signal.aborted) setSt({ status: 'ready', qs, kpi, bud, at: new Date() }); })
      .catch(e => { if (!ac.signal.aborted && !(e instanceof DOMException && e.name === 'AbortError')) setSt({ status: 'error', qs, message: apiErrorText(e) }); });
    return () => ac.abort();
  }, [qs, enabled, tick, retry, withBudget, page]);
  return st;
}
