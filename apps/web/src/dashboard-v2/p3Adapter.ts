// MOCK adapter for V2-P3 (Workload + Aging stock). Same pattern as pipelineAdapter.ts: latency queue (delayNext), failNext, outOfScope rejection, call counters.
// No fetch, no XHR, no EventSource, no import from apps/api. Built on recordsFor(role), so Stock totals reconcile with Overview / Pipeline / Drill Down.
import { MOCK_TODAY } from './fixtures';
import { outOfScope } from './pipelineAdapter';
import { recordsFor } from './pipelineFixtures';
import { buildP3Fixture, type P3FixtureName } from './p3Fixtures';
import { computeAgingStock, computeWorkload } from './p3Compute';
import type { P3Source } from './p3Types';
import type { PScope, PipelineRecord } from './pipelineTypes';
import { legacyRecords } from './pipelineFixtures';

const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
export class P3MockError extends Error { constructor() { super('Mock adapter error (state preview)'); } }

export function createP3Adapter(opts: { latencyMs?: number } = {}) {
  let failures = 0, seq = 0; const failIdx = new Set<number>(); let queue: number[] = [], fixture: P3FixtureName | null = null, legacyN = 0; const calls = { workload: 0, aging: 0 }, base = opts.latencyMs ?? 200;
  const recs = (role: PScope['role']): PipelineRecord[] => (fixture ? buildP3Fixture(fixture) : legacyN > 0 ? [...recordsFor(role), ...legacyRecords(role, legacyN)] : recordsFor(role));
  const gate = async (q: PScope) => { const my = seq++; await wait(queue.length ? (queue.shift() as number) : base); if (failIdx.delete(my)) throw new P3MockError(); if (q.preview === 'error' || failures > 0) { if (failures > 0) failures--; throw new P3MockError(); } };
  const src: P3Source & { calls: typeof calls; failNext: (n?: number) => void; delayNext: (ms: number[]) => void; failAt: (nth: number) => void; useFixture: (n: P3FixtureName | null) => void; withLegacy: (n: number) => void } = {
    calls,
    failNext: (n = 1) => { failures = n; },
    delayNext: (ms: number[]) => { queue = [...ms]; },
    /** test hook: the nth upcoming request (0 = the next one) rejects, whatever order the responses arrive in (stale-failure tests) */
    failAt: (nth: number) => { failIdx.add(seq + nth); },
    /** test hook: replace the data with an isolated fixture (ADMIN scope); null restores the default dataset */
    useFixture: (n: P3FixtureName | null) => { fixture = n; },
    /** test hook: append n legacy "In Progress" records (isolated fixture) */
    withLegacy: (n: number) => { legacyN = n; },
    async getWorkload(q) {
      calls.workload++; await gate(q);
      if (!fixture && outOfScope(q)) return { status: 'outOfScope' };
      if (q.preview === 'empty') return { status: 'empty' };
      if (q.preview === 'insufficient') return { status: 'insufficient', reason: 'mock: source not available' };
      const d = computeWorkload(recs(q.role), q.filters, MOCK_TODAY);
      return d.totalOpen === 0 ? { status: 'empty' } : { status: 'ok', data: d };
    },
    async getAging(q) {
      calls.aging++; await gate(q);
      if (!fixture && outOfScope(q)) return { status: 'outOfScope' };
      if (q.preview === 'empty') return { status: 'empty' };
      if (q.preview === 'insufficient') return { status: 'insufficient', reason: 'mock: source not available' };
      const d = computeAgingStock(recs(q.role), q.filters, MOCK_TODAY);
      return d.open === 0 ? { status: 'empty' } : { status: 'ok', data: d };
    },
  };
  return src;
}
export type P3Adapter = ReturnType<typeof createP3Adapter>;
