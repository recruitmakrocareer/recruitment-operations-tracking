// Deterministic V2-P2 mock records, derived from the V2-P1 open vacancies so External + Internal + Hold + No Plan = Open holds by construction.
// No Math.random(), no clock. Numbers are MOCK.
import { addDays } from './dates';
import { datasetFor, MOCK_TODAY } from './fixtures';
import { EXT_STAGES, INT_STAGES, type PipelineRecord, type StageKey } from './pipelineTypes';
import type { V2Role } from './types';

export const POSITIONS = ['Cashier', 'Butcher', 'Baker', 'Stock Associate', 'Team Leader', 'Section Manager', 'Customer Service'];
/** FNV-1a: stable per-id pseudo random in [0,1) */
const h = (s: string) => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return (x >>> 0) / 4294967296; };
const EXT_W = [0.1, 0.22, 0.26, 0.2, 0.14, 0.08], INT_W = [0.28, 0.27, 0.2, 0.15, 0.1];
const pickW = <T,>(r: number, w: number[], a: readonly T[]) => { let c = 0; for (let i = 0; i < w.length; i++) { c += w[i]; if (r < c) return a[i]; } return a[a.length - 1]; };

const cache = new Map<string, PipelineRecord[]>();
/** ISOLATED test fixture (D7): n legacy "In Progress" External records appended to a role's default records. The default dataset is never changed. */
export function legacyRecords(role: V2Role | 'EMPTY', n: number): PipelineRecord[] {
  const ds = datasetFor(role), st = ds.stores;
  return Array.from({ length: n }, (_, i): PipelineRecord => { const s = st[(i * 7) % st.length]; return { id: `LG${String(i + 1).padStart(3, '0')}`, plan: 'External Recruit', stage: 'ext.legacy', storeKey: s.code, storeCode: s.code, storeName: s.name, group: s.group, subregion: s.subregion, department: ds.departments[i % ds.departments.length], position: POSITIONS[i % POSITIONS.length], recruiter: ds.recruiters[i % Math.max(1, ds.recruiters.length)] ?? null, openedOn: addDays(MOCK_TODAY, -30 - i), startState: 'started', startedAt: addDays(MOCK_TODAY, -30 - i), stageSince: addDays(MOCK_TODAY, -1), migrationStamped: true, legacy: true }; });
}
export function recordsFor(role: V2Role | 'EMPTY'): PipelineRecord[] {
  const hit = cache.get(role); if (hit) return hit;
  const ds = datasetFor(role), byStore = new Map(ds.stores.map(s => [s.code, s]));
  const out = ds.open.map((v, i): PipelineRecord => {
    const s = byStore.get(v.store)!, ext = v.plan === 'External Recruit', internal = v.plan === 'Internal Promote' || v.plan === 'Internal Transfer';
    const stage: StageKey | null = ext ? pickW(h(v.id + 'st'), EXT_W, EXT_STAGES) : internal ? pickW(h(v.id + 'st'), INT_W, INT_STAGES) : null;
    // Stage Aging is only trustworthy with a real stage-entry date: ~7% null, ~5% stamped by a data migration (both -> Insufficient data)
    const r = h(v.id + 'ag'), since = r < 0.07 ? null : addDays(MOCK_TODAY, -Math.floor(h(v.id + 'ad') * 60));
    // mixed code formats (mock edge): a few stores appear un-padded ("9" instead of "009"); a few records have no store code at all
    const mixed = h(v.id + 'cd'), code = i % 41 === 7 ? null : mixed < 0.12 ? String(Number(s.code)) : s.code;
    // V2-P3 recruiting start (mock): usually shortly after the vacancy opened; some records not started yet, some with a missing / future / invalid date (-> Insufficient Data).
    // Hold / No Plan records are NOT assumed to be "never started": about half of them have started.
    const rs = h(v.id + 'rs'), held = v.plan === 'Hold' || v.plan === 'No Plan', after = addDays(v.openedOn, Math.floor(h(v.id + 'so') * 6));
    const startState = held ? (rs < 0.5 ? 'not_started' : 'started') : rs < 0.03 ? 'not_started' : 'started';
    const startedAt: string | null = startState === 'not_started' ? null : held ? (after > MOCK_TODAY ? MOCK_TODAY : after) : rs < 0.06 ? null : rs < 0.075 ? addDays(MOCK_TODAY, 3 + Math.floor(h(v.id + 'fu') * 8)) : rs < 0.09 ? '2026-13-45' : after > MOCK_TODAY ? MOCK_TODAY : after;
    return { startState, startedAt, id: v.id, plan: v.plan, stage, storeKey: s.code, storeCode: code, storeName: s.name, group: s.group, subregion: s.subregion, department: v.department, position: POSITIONS[Math.floor(h(v.id + 'ps') * POSITIONS.length)], recruiter: v.recruiter, openedOn: v.openedOn, stageSince: stage ? since : null, migrationStamped: !!stage && since !== null && r >= 0.07 && r < 0.12, legacy: false };
  });
  cache.set(role, out); return out;
}
