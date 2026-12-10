// Loads the two sources of the Overview as ONE set: /api/kpi + /api/budget/summary with the same filter query.
// Both requests start together (Promise.all); when the filters change the old pair is aborted; the screen only ever shows a complete pair
// that belongs to the current query. If either request fails the whole set is an error (never half the numbers).
import { useEffect, useRef, useState } from 'react';
import { api, type Row } from '@/api';
import { apiErrorText } from '@/apiError';

export type DashState =
  | { status: 'idle' }
  | { status: 'loading'; qs: string }
  | { status: 'error'; qs: string; message: string }
  | { status: 'ready'; qs: string; kpi: Row; bud: Row; at: Date };

/** `enabled` = false until the filter options are known (so nothing outside the scope is ever sent) */
export function useDashData(qs: string, enabled: boolean, tick: number, retry: number): DashState {
  const [st, setSt] = useState<DashState>({ status: 'idle' });
  const lastKey = useRef('');
  useEffect(() => {
    if (!enabled) { lastKey.current = ''; setSt({ status: 'idle' }); return; }
    const key = `${qs}|${retry}`; const silent = key === lastKey.current; lastKey.current = key;
    if (!silent) setSt({ status: 'loading', qs }); // a live refresh (tick) keeps the current pair until the new pair is complete
    const ac = new AbortController();
    Promise.all([api.kpi(qs, ac.signal), api.budgetSummary(qs, ac.signal)])
      .then(([kpi, bud]) => { if (!ac.signal.aborted) setSt({ status: 'ready', qs, kpi, bud, at: new Date() }); })
      .catch(e => { if (!ac.signal.aborted && !(e instanceof DOMException && e.name === 'AbortError')) setSt({ status: 'error', qs, message: apiErrorText(e) }); });
    return () => ac.abort();
  }, [qs, enabled, tick, retry]);
  return st;
}
