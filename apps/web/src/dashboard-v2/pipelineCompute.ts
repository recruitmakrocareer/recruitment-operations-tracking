// Pure V2-P2 aggregation over PipelineRecord[]. Stock only: there is NO date-range parameter anywhere in this file.
import { daysBetween } from './dates';
import { MOCK_TODAY } from './fixtures';
import { classifyVacancyAging } from './agingClassify';
import { canonicalRecruiter } from './recruiterIdentity';
import { EXT_STAGES, INT_STAGES, LEGACY_STAGE, NO_RECRUITER, NO_RECRUITER_ALL, type DrillData, type DrillQuery, type DrillRow, type PipelineData, type PipelineRecord, type StageCount } from './pipelineTypes';
import type { Filters } from './types';

export const DRILL_LIMIT = 200;
export function inScope(r: PipelineRecord, f: Filters) { return (!f.region || r.group === f.region) && (!f.store || r.storeKey === f.store) && (!f.department || r.department === f.department); }
const count = (rs: PipelineRecord[], keys: readonly string[]): StageCount[] => keys.map(k => ({ stage: k as StageCount['stage'], count: rs.filter(r => r.stage === k).length }));

export function computePipeline(all: PipelineRecord[], f: Filters): PipelineData {
  const rs = all.filter(r => inScope(r, f)), ext = rs.filter(r => r.plan === 'External Recruit'), pro = rs.filter(r => r.plan === 'Internal Promote'), tra = rs.filter(r => r.plan === 'Internal Transfer');
  return { open: rs.length, external: { total: ext.length, stages: count(ext, EXT_STAGES), legacy: ext.filter(r => r.stage === LEGACY_STAGE).length },
    internal: { total: pro.length + tra.length, promote: pro.length, transfer: tra.length, all: count([...pro, ...tra], INT_STAGES), promoteStages: count(pro, INT_STAGES), transferStages: count(tra, INT_STAGES) },
    hold: rs.filter(r => r.plan === 'Hold').length, noPlan: rs.filter(r => r.plan === 'No Plan').length };
}
/** True only when the parts add up AND there is something to reconcile (an empty scope is never "reconciled"). */
export const isReconciled = (d: PipelineData) => d.open > 0 && d.external.total + d.internal.total + d.hold + d.noPlan === d.open;

export const matches = (r: PipelineRecord, q: DrillQuery) =>
  (!q.plan || (q.plan === 'internal' ? r.plan === 'Internal Promote' || r.plan === 'Internal Transfer' : r.plan === q.plan)) && (!q.stage || r.stage === q.stage)
  && (!q.recruiter || (q.recruiter === NO_RECRUITER ? canonicalRecruiter(r.recruiter) === null && r.plan !== 'Hold' && r.plan !== 'No Plan' : q.recruiter === NO_RECRUITER_ALL ? canonicalRecruiter(r.recruiter) === null : canonicalRecruiter(r.recruiter) === canonicalRecruiter(q.recruiter)))
  && (!q.vacancyId || r.id === q.vacancyId) && (!q.position || r.position === q.position) && (!q.aging || classifyVacancyAging(r, MOCK_TODAY).bucket === q.aging);
/** Stage aging in days; null = not reliable (missing or migration-stamped entry date) -> UI shows "Insufficient data", never 0 */
export const agingDays = (r: PipelineRecord): number | null => (r.stage && !r.legacy && r.stage !== LEGACY_STAGE && r.stageSince && !r.migrationStamped ? daysBetween(r.stageSince, MOCK_TODAY) : null);

export function computeDrill(all: PipelineRecord[], f: Filters, q: DrillQuery, limit = DRILL_LIMIT): DrillData {
  const scoped = all.filter(r => inScope(r, f)), hit = scoped.filter(r => matches(r, q));
  // server order = oldest opened first, then id (deterministic). The cap applies BEFORE any client-side sort.
  const ordered = [...hit].sort((a, b) => a.openedOn.localeCompare(b.openedOn) || a.id.localeCompare(b.id));
  const rows: DrillRow[] = ordered.slice(0, limit).map(r => ({ ...r, agingDays: agingDays(r) }));
  return { rows, total: hit.length, loaded: rows.length, truncated: hit.length > rows.length, limit, recruiters: [...new Set(scoped.map(r => canonicalRecruiter(r.recruiter)).filter(Boolean) as string[])].sort(), positions: [...new Set(scoped.map(r => r.position))].sort(), hasLegacy: scoped.some(r => r.legacy) };
}
