// MOCK adapter for V2-P2. No fetch, no XHR, no EventSource, no import from apps/api.
// Test / prototype hooks: delayNext([ms, ...]) makes the next calls take those latencies (out-of-order responses); failNext(n) rejects n calls.
import { computeDrill, computePipeline, inScope } from './pipelineCompute';
import { legacyRecords, recordsFor } from './pipelineFixtures';
import type { PipelineSource, PScope } from './pipelineTypes';
import { datasetFor } from './fixtures';

const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
export class MockError extends Error { constructor() { super('Mock adapter error (state preview)'); } }

/** a filter that names a region / store outside the caller's authorized scope is rejected (never silently widened, never leaks rows) */
export function outOfScope(q: PScope): boolean {
  const ds = datasetFor(q.role), f = q.filters;
  return (!!f.region && !ds.stores.some(s => s.group === f.region)) || (!!f.store && !ds.stores.some(s => s.code === f.store && (!f.region || s.group === f.region)));
}

export function createPipelineAdapter(opts: { latencyMs?: number } = {}) {
  let failures = 0, queue: number[] = [], legacyN = 0;
  /** default records, plus the isolated legacy fixture when a test asked for it (D7) */
  const recs = (role: PScope['role']) => (legacyN > 0 ? [...recordsFor(role), ...legacyRecords(role, legacyN)] : recordsFor(role)); const calls = { pipeline: 0, drill: 0 }; const base = opts.latencyMs ?? 200;
  const gate = async (q: PScope) => { const ms = queue.length ? (queue.shift() as number) : base; await wait(ms); if (q.preview === 'error' || failures > 0) { if (failures > 0) failures--; throw new MockError(); } };
  const src: PipelineSource & { calls: typeof calls; failNext: (n?: number) => void; delayNext: (ms: number[]) => void; withLegacy: (n: number) => void } = {
    calls,
    failNext: (n = 1) => { failures = n; },
    delayNext: (ms: number[]) => { queue = [...ms]; },
    /** test hook: append n legacy "In Progress" records (isolated fixture, default dataset untouched); 0 removes them */
    withLegacy: (n: number) => { legacyN = n; },
    async getScopeRoot(role) {
      const ds = datasetFor(role); if (role === 'ADMIN') return { kind: 'all', name: null };
      const names = [...new Set(ds.stores.map(s => `${s.group} · ${s.subregion}`))]; return { kind: 'area', name: names.length === 1 ? names[0] : null };
    },
    async getPipeline(q) {
      calls.pipeline++; await gate(q);
      if (outOfScope(q)) return { status: 'outOfScope' };
      if (q.preview === 'empty') return { status: 'empty' };
      if (q.preview === 'insufficient') return { status: 'insufficient', reason: 'mock: source not available' };
      const d = computePipeline(recs(q.role), q.filters);
      return d.open === 0 ? { status: 'empty' } : { status: 'ok', data: d };
    },
    async getDrill(q) {
      calls.drill++; await gate(q);
      if (outOfScope(q)) return { status: 'outOfScope' };
      if (q.preview === 'empty') return { status: 'empty' };
      if (q.preview === 'insufficient') return { status: 'insufficient', reason: 'mock: source not available' };
      const all = recs(q.role), d = computeDrill(all, q.filters, q.drill);
      return all.some(r => inScope(r, q.filters)) ? { status: 'ok', data: d } : { status: 'empty' };
    },
  };
  return src;
}
export type PipelineAdapter = ReturnType<typeof createPipelineAdapter>;
