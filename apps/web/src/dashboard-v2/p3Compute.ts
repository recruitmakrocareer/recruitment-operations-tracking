// Pure V2-P3 aggregation over PipelineRecord[] (mock compute layer). Stock only: NO date-range parameter anywhere in this file.
// PRODUCTION NOTE: every number here is a mock-side reference calculation. Production must use the authoritative server-side calculation
// (especially Top-5, which here is ranked over all eligible in-scope mock records, never over a truncated Drill result).
import { classifyStageAging, classifyVacancyAging, AGING_BUCKETS, NUMERIC_BUCKETS, type AgingBucket } from './agingClassify';
import type { CivilDate } from './dates';
import { inScope } from './pipelineCompute';
import { EXT_STAGES, INT_STAGES, LEGACY_STAGE, type PipelineRecord } from './pipelineTypes';
import { canonicalRecruiter } from './recruiterIdentity';
import { compareCode } from './storeSort';
import { PLANS, type Filters, type Plan } from './types';
import type { AgingStockData, StageAgingRow, TopItem, WorkloadData, WorkloadRow } from './p3Types';

const r1 = (x: number) => Math.round(x * 10) / 10;
const mean = (xs: number[]) => (xs.length ? r1(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
const zeroPlans = () => Object.fromEntries(PLANS.map(p => [p, 0])) as Record<Plan, number>;
/** valid Vacancy Aging days of the records that have one (Not Started / Insufficient Data never enter an average) */
const validDays = (rs: PipelineRecord[], today: CivilDate) => rs.map(r => classifyVacancyAging(r, today).days).filter((d): d is number => d !== null);

function row(recruiter: string | null, rs: PipelineRecord[], totalOpen: number, today: CivilDate): WorkloadRow {
  const byPlan = zeroPlans(); for (const r of rs) byPlan[r.plan]++;
  const days = validDays(rs, today);
  return { recruiter, open: rs.length, byPlan, avgAging: mean(days), agingN: days.length, share: totalOpen > 0 ? rs.length / totalOpen : 0 };
}

export function computeWorkload(all: PipelineRecord[], f: Filters, today: CivilDate): WorkloadData {
  const rs = all.filter(r => inScope(r, f)), by = new Map<string, PipelineRecord[]>(), none: PipelineRecord[] = [];
  for (const r of rs) { const c = canonicalRecruiter(r.recruiter); if (c === null) none.push(r); else (by.get(c) ?? by.set(c, []).get(c)!).push(r); }
  const total = rs.length, assigned = total - none.length;
  const rows = [...by.entries()].map(([name, x]) => row(name, x, total, today)).sort((a, b) => b.open - a.open || a.recruiter!.localeCompare(b.recruiter!, 'en'));
  return { totalOpen: total, assignedOpen: assigned, noRecruiter: none.length, totalRecruiters: rows.length, avgOpenPerRecruiter: rows.length > 0 ? r1(assigned / rows.length) : null, rows, noRecruiterRow: row(null, none, total, today), footer: row(null, rs, total, today) };
}

const CLOSING = new Set<string>(['int.donePending', 'int.done']);
export function computeAgingStock(all: PipelineRecord[], f: Filters, today: CivilDate): AgingStockData {
  const rs = all.filter(r => inScope(r, f)), buckets = Object.fromEntries(AGING_BUCKETS.map(b => [b, 0])) as Record<AgingBucket, number>;
  for (const r of rs) buckets[classifyVacancyAging(r, today).bucket]++;
  const stages: StageAgingRow[] = [...EXT_STAGES, ...INT_STAGES].map(stage => {
    const inStage = rs.filter(r => r.stage === stage), ds = inStage.map(r => classifyStageAging(r, today).days).filter((d): d is number => d !== null);
    return { stage, N: inStage.length, n: ds.length, avgDays: mean(ds), closing: CLOSING.has(stage) };
  });
  const eligible = (x: PipelineRecord[]): TopItem[] => x.flatMap(r => { const a = classifyVacancyAging(r, today); return a.days === null ? [] : [{ id: r.id, storeKey: r.storeKey, storeCode: r.storeCode, storeName: r.storeName, department: r.department, position: r.position, plan: r.plan, days: a.days }]; })
    .sort((a, b) => b.days - a.days || cmpStore(a.storeCode, b.storeCode) || a.id.localeCompare(b.id)).slice(0, 5);
  return { open: rs.length, buckets, stages, legacy: rs.filter(r => r.stage === LEGACY_STAGE).length, top: { external: eligible(rs.filter(r => r.plan === 'External Recruit')), internal: eligible(rs.filter(r => r.plan === 'Internal Promote' || r.plan === 'Internal Transfer')) } };
}
/** natural store-code order, missing code last */
const cmpStore = (a: string | null, b: string | null) => (a === null || a === '' ? (b === null || b === '' ? 0 : 1) : b === null || b === '' ? -1 : compareCode(a, b));
export { NUMERIC_BUCKETS };
/** the six buckets add up to the open records in scope AND there is something to reconcile (an empty scope is never "reconciled") */
export const agingReconciled = (d: AgingStockData) => d.open > 0 && AGING_BUCKETS.reduce((a, b) => a + d.buckets[b], 0) === d.open;
