import { useCallback, useEffect, useRef, useState } from 'react';
import type { CardState } from './components/DataCard';
import type { PipelineAdapter } from './pipelineAdapter';
import type { DrillData, DrillQuery, PipelineData, PResult } from './pipelineTypes';
import type { Filters, PreviewState, V2Role } from './types';

export interface PSlice<T> { state: CardState; data: T | null }
type Held<T> = { key: string; state: CardState; data: T | null };

/**
 * One request key = role + the single committed filter set (+ drill query). Rules (Gate 3 / Gate 4):
 *  - epoch guard: a response that is not the newest request is dropped (stale-response protection; the real adapter must also abort);
 *  - key guard at render: data is shown only when it was produced for the CURRENT key, otherwise the slice is "loading" (skeleton, never old numbers as new, no transient false reconciliation);
 *  - all widgets of one page read the same slice, so they always switch together.
 */
export function useKeyed<T>(key: string, call: () => Promise<PResult<T>>, preview: PreviewState, nonce: number): PSlice<T> {
  const [held, setHeld] = useState<Held<T> | null>(null), epoch = useRef(0), full = `${key}|${preview}|${nonce}`;
  const fire = useCallback(call, [key, preview, nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const id = ++epoch.current;
    if (preview === 'loading') return; // held in loading on purpose (state preview)
    fire().then(r => { if (id !== epoch.current) return; setHeld({ key: full, state: r.status === 'ok' ? 'ok' : r.status === 'outOfScope' ? 'empty' : r.status, data: r.status === 'ok' ? r.data : null }); })
      .catch(() => { if (id === epoch.current) setHeld({ key: full, state: 'error', data: null }); });
    return () => { epoch.current++; };
  }, [fire, full, preview]); // eslint-disable-line react-hooks/exhaustive-deps
  return held && held.key === full ? { state: held.state, data: held.data } : { state: 'loading', data: null };
}
export const fKey = (role: V2Role, f: Filters) => `${role}|${f.region}|${f.store}|${f.department}`;

export function usePipeline(adapter: PipelineAdapter, role: V2Role, filters: Filters, preview: PreviewState, nonce: number): PSlice<PipelineData> {
  const apiPreview = preview === 'loading' ? 'live' : preview;
  return useKeyed<PipelineData>(fKey(role, filters), () => adapter.getPipeline({ role, filters, preview: apiPreview }), preview, nonce);
}
export function useDrill(adapter: PipelineAdapter, role: V2Role, filters: Filters, drill: DrillQuery, preview: PreviewState, nonce: number): PSlice<DrillData> {
  const apiPreview = preview === 'loading' ? 'live' : preview, key = `${fKey(role, filters)}|${drill.plan}|${drill.stage}|${drill.recruiter}|${drill.position}|${drill.aging ?? ''}|${drill.vacancyId ?? ''}`;
  return useKeyed<DrillData>(key, () => adapter.getDrill({ role, filters, drill, preview: apiPreview }), preview, nonce);
}
