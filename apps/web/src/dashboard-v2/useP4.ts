import type { P4Adapter } from './p4Adapter';
import type { DqKpi, DqList, PositionData } from './p4Types';
import type { Filters, PreviewState, V2Role } from './types';
import { fKey, useKeyed, type PSlice } from './usePipeline';

/** Same epoch + key guard as every other V2 page (useKeyed). KPI and list share ONE key (scope + filters + refresh nonce), so reconciliation always compares answers of the same epoch. */
export function useDqKpi(a: P4Adapter, role: V2Role, filters: Filters, preview: PreviewState, nonce: number): PSlice<DqKpi> {
  const api = preview === 'loading' ? 'live' : preview;
  return useKeyed<DqKpi>(`dqk|${fKey(role, filters)}`, () => a.getDqKpi({ role, filters, preview: api }), preview, nonce);
}
export function useDqList(a: P4Adapter, role: V2Role, filters: Filters, preview: PreviewState, nonce: number): PSlice<DqList> {
  const api = preview === 'loading' ? 'live' : preview;
  return useKeyed<DqList>(`dql|${fKey(role, filters)}`, () => a.getDqList({ role, filters, preview: api }), preview, nonce);
}
export function usePosition(a: P4Adapter, role: V2Role, filters: Filters, positionKey: string, preview: PreviewState, nonce: number): PSlice<PositionData> {
  const api = preview === 'loading' ? 'live' : preview;
  return useKeyed<PositionData>(`pos|${fKey(role, filters)}|${positionKey}`, () => a.getPosition({ role, filters, positionKey, preview: api }), preview, nonce);
}
