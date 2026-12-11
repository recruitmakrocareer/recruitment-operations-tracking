// MOCK adapter: the only DashboardDataSource in V2-P1. No fetch, no XHR, no EventSource, no import from apps/api.
import { computeFlow, computeStock, masterData } from './compute';
import { datasetFor } from './fixtures';
import type { DashboardDataSource, FlowQuery, StockQuery } from './types';

const latency = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
export class MockError extends Error { constructor() { super('Mock adapter error (state preview)'); } }

export function createMockAdapter(opts: { latencyMs?: number } = {}): DashboardDataSource & { failNext: (n?: number) => void; calls: { stock: number; flow: number; master: number } } {
  let failures = 0; const calls = { stock: 0, flow: 0, master: 0 }; const ms = opts.latencyMs ?? 250;
  const gate = async (q: StockQuery) => { await latency(ms); if (q.preview === 'error' || failures > 0) { if (failures > 0) failures--; throw new MockError(); } };
  return {
    calls,
    failNext: (n = 1) => { failures = n; },
    async getMasterData(role) { calls.master++; return masterData(datasetFor(role)); },
    async getStock(q) {
      calls.stock++; await gate(q);
      if (q.preview === 'empty') return { status: 'empty' };
      if (q.preview === 'insufficient') return { status: 'insufficient', reason: 'mock: source not available' };
      const d = computeStock(datasetFor(q.role), q.filters);
      return d.open === 0 && d.budgetHc === 0 ? { status: 'empty' } : { status: 'ok', data: d };
    },
    async getFlow(q: FlowQuery) {
      calls.flow++; await gate(q);
      if (q.preview === 'empty') return { status: 'empty' };
      if (q.preview === 'insufficient') return { status: 'insufficient', reason: 'mock: source not available' };
      const ds = datasetFor(q.role), d = computeFlow(ds, q.filters, q.range);
      return d.newlyOpened === 0 && d.closed === 0 && d.placement.external + d.placement.internal === 0 && d.ttf.external.n + d.ttf.internal.n === 0 && computeStock(ds, q.filters).open === 0 ? { status: 'empty' } : { status: 'ok', data: d };
    },
  };
}
