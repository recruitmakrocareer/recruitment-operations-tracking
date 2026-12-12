// MOCK adapter for V2-P4 (Data Quality + Position). Same pattern as p3Adapter.ts: latency queue (delayNext), failNext, failAt(nth), outOfScope rejection, call counters.
// No fetch, no XHR, no EventSource, no import from apps/api. KPI and list are SEPARATE requests (like V1 /api/kpi and /api/vacancies), so they can disagree.
// Test / prototype hooks exist only through window.__v2P4, set in a Vite dev server or a VITE_DASHBOARD_V2_PREVIEW=1 build (see V2App).
import { outOfScope } from './pipelineAdapter';
import { computeDqKpi, dqConflicts, computeDqList, computePosition, DQ_LIST_LIMIT } from './p4Compute';
import { buildDqFixture, buildPosFixture, dqRecordsFor, positionSourceFor, type DqFixtureName, type PosFixtureName } from './p4Fixtures';
import type { DqRecord, P4Source, PosSource } from './p4Types';
import type { PScope } from './pipelineTypes';

const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
export class P4MockError extends Error { constructor() { super('Mock adapter error (state preview)'); } }

export function createP4Adapter(opts: { latencyMs?: number } = {}) {
  let failures = 0, seq = 0, limit = DQ_LIST_LIMIT, skew = 0, corrupt = false; const failIdx = new Set<number>(); let queue: number[] = [], dqFx: DqFixtureName | null = null, posFx: PosFixtureName | null = null;
  const calls = { kpi: 0, list: 0, position: 0 }, base = opts.latencyMs ?? 200;
  const dqRecs = (role: PScope['role']): DqRecord[] => (dqFx ? buildDqFixture(dqFx) : dqRecordsFor(role));
  const posSrc = (role: PScope['role']): PosSource => (posFx ? buildPosFixture(posFx) : positionSourceFor(role));
  const gate = async (q: PScope) => { const my = seq++; await wait(queue.length ? (queue.shift() as number) : base); if (failIdx.delete(my)) throw new P4MockError(); if (q.preview === 'error' || failures > 0) { if (failures > 0) failures--; throw new P4MockError(); } };
  const blocked = (q: PScope, fx: unknown) => (!fx && outOfScope(q));
  const src: P4Source & { calls: typeof calls; failNext: (n?: number) => void; delayNext: (ms: number[]) => void; failAt: (nth: number) => void; useDq: (n: DqFixtureName | null) => void; usePos: (n: PosFixtureName | null) => void; setLimit: (n: number | null) => void; skewKpi: (n: number) => void; corruptKpi: (on: boolean) => void } = {
    calls,
    failNext: (n = 1) => { failures = n; },
    delayNext: (ms: number[]) => { queue = [...ms]; },
    /** the nth upcoming request (0 = the next one, KPI and list calls share one sequence) rejects whatever order the responses arrive in (stale-failure tests) */
    failAt: (nth: number) => { failIdx.add(seq + nth); },
    /** replace the Data Quality records with an isolated fixture; null restores the default dataset */
    useDq: (n: DqFixtureName | null) => { dqFx = n; },
    /** replace the Position source with an isolated fixture; null restores the default dataset */
    usePos: (n: PosFixtureName | null) => { posFx = n; },
    /** list cap (default 200); null restores it (truncation tests) */
    setLimit: (n: number | null) => { limit = n ?? DQ_LIST_LIMIT; },
    /** make the KPI answer differ from the list answer (data changed between the two requests): dqRows + n */
    skewKpi: (n: number) => { skew = n; },
    /** the KPI answer carries a non-finite dq_rows (unusable) */
    corruptKpi: (on: boolean) => { corrupt = on; },
    async getDqKpi(q) {
      calls.kpi++; await gate(q);
      if (blocked(q, dqFx)) return { status: 'outOfScope' };
      if (q.preview === 'empty') return { status: 'empty' };
      if (q.preview === 'insufficient') return { status: 'insufficient', reason: 'mock: source not available' };
      const cf = dqConflicts(dqRecs(q.role), q.filters); if (cf.length > 0) return { status: 'insufficient', reason: `mock: conflicting current records for ${cf.length} vacancies` };
      const d = computeDqKpi(dqRecs(q.role), q.filters);
      return d.total === 0 ? { status: 'empty' } : { status: 'ok', data: { ...d, dqRows: corrupt ? Number.NaN : d.dqRows + skew } };
    },
    async getDqList(q) {
      calls.list++; await gate(q);
      if (blocked(q, dqFx)) return { status: 'outOfScope' };
      if (q.preview === 'empty') return { status: 'empty' };
      if (q.preview === 'insufficient') return { status: 'insufficient', reason: 'mock: source not available' };
      const cf = dqConflicts(dqRecs(q.role), q.filters); if (cf.length > 0) return { status: 'insufficient', reason: `mock: conflicting current records for ${cf.length} vacancies` };
      return { status: 'ok', data: computeDqList(dqRecs(q.role), q.filters, limit) };
    },
    async getPosition(q) {
      calls.position++; await gate(q);
      if (blocked(q, posFx)) return { status: 'outOfScope' };
      if (q.preview === 'empty') return { status: 'empty' };
      if (q.preview === 'insufficient') return { status: 'insufficient', reason: 'mock: source not available' };
      const d = computePosition(posSrc(q.role), q.filters, q.positionKey);
      return d.options.length === 0 ? { status: 'empty' } : { status: 'ok', data: d };
    },
  };
  return src;
}
export type P4Adapter = ReturnType<typeof createP4Adapter>;
