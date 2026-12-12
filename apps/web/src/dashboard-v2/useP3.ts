import type { P3Adapter } from './p3Adapter';
import type { AgingStockData, WorkloadData } from './p3Types';
import type { Filters, PreviewState, V2Role } from './types';
import { fKey, useKeyed, type PSlice } from './usePipeline';

/** Same epoch + key guard as Pipeline / Drill Down (useKeyed): stale responses are dropped, old numbers are never shown for a new key. */
export function useWorkload(a: P3Adapter, role: V2Role, filters: Filters, preview: PreviewState, nonce: number): PSlice<WorkloadData> {
  const api = preview === 'loading' ? 'live' : preview;
  return useKeyed<WorkloadData>(`w|${fKey(role, filters)}`, () => a.getWorkload({ role, filters, preview: api }), preview, nonce);
}
export function useAgingStock(a: P3Adapter, role: V2Role, filters: Filters, preview: PreviewState, nonce: number): PSlice<AgingStockData> {
  const api = preview === 'loading' ? 'live' : preview;
  return useKeyed<AgingStockData>(`a|${fKey(role, filters)}`, () => a.getAging({ role, filters, preview: api }), preview, nonce);
}
