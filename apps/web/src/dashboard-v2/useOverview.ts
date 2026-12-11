import { useCallback, useEffect, useRef, useState } from 'react';
import type { createMockAdapter } from './adapter';
import type { DateRange } from './dates';
import type { FlowData, Filters, MasterData, PreviewState, StockData, V2Role } from './types';
import type { CardState } from './components/DataCard';

export interface Slice<T> { state: CardState; data: T | null }
const init = <T,>(): Slice<T> => ({ state: 'loading', data: null });
export type Adapter = ReturnType<typeof createMockAdapter>;

/** Stock and Flow are fetched by two separate effects: the Stock effect has no dependency on the Date Range. */
export function useOverview(adapter: Adapter, role: V2Role, filters: Filters, range: DateRange, preview: PreviewState, nonce: number) {
  const [master, setMaster] = useState<MasterData | null>(null);
  const [stock, setStock] = useState<Slice<StockData>>(init), [flow, setFlow] = useState<Slice<FlowData>>(init);
  const seq = useRef({ s: 0, f: 0 });
  useEffect(() => { let live = true; adapter.getMasterData(role).then(m => live && setMaster(m)); return () => { live = false; }; }, [adapter, role]);

  const run = useCallback(<T,>(kind: 's' | 'f', call: () => Promise<{ status: string; data?: T }>, set: (s: Slice<T>) => void) => {
    const id = ++seq.current[kind]; set(init<T>());
    if (preview === 'loading') return; // held in the loading state on purpose (prototype state preview)
    call().then(r => { if (id !== seq.current[kind]) return; set(r.status === 'ok' ? { state: 'ok', data: r.data as T } : { state: r.status as CardState, data: null }); })
      .catch(() => { if (id === seq.current[kind]) set({ state: 'error', data: null }); });
  }, [adapter, preview]);

  const apiPreview: PreviewState = preview === 'loading' ? 'live' : preview;
  const fKey = `${filters.region}|${filters.store}|${filters.department}`;
  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => { run('s', () => adapter.getStock({ role, filters, preview: apiPreview }), setStock); }, [adapter, role, fKey, preview, nonce]);
  useEffect(() => { run('f', () => adapter.getFlow({ role, filters, range, preview: apiPreview }), setFlow); }, [adapter, role, fKey, range.from, range.to, preview, nonce]);
  return { master, stock, flow };
}
