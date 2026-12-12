// V2-P2 data contract (Pipeline + Drill Down). MOCK adapter only (pipelineAdapter.ts). Nothing here imports from apps/api.
import type { AgingBucket, StartState } from './agingClassify';
import type { Bi } from './labels';
import type { Filters, Plan, V2Role } from './types';

/** External pipeline stages, in order (D5). No "Recruiting (No Candidate)", no extra External status. */
export const EXT_STAGES = ['ext.unspecified', 'ext.recruiting', 'ext.reviewCv', 'ext.interview', 'ext.hiring', 'ext.onboarding'] as const;
/** Internal pipeline stages, in order (D4). `auto` marks stages the system moves; the rest are moved manually. */
export const INT_STAGES = ['int.review', 'int.interview', 'int.waitingApprove', 'int.donePending', 'int.done'] as const;
export type ExtStage = (typeof EXT_STAGES)[number];
export type IntStage = (typeof INT_STAGES)[number];
/** legacy "In Progress" (D7): never one of the six External stages, never mapped to Review */
export const LEGACY_STAGE = 'ext.legacy' as const;
export type StageKey = ExtStage | IntStage | typeof LEGACY_STAGE;
export const STAGE_MODE: Record<IntStage, 'auto' | 'manual'> = { 'int.review': 'auto', 'int.interview': 'manual', 'int.waitingApprove': 'manual', 'int.donePending': 'auto', 'int.done': 'auto' };

/** Drill Down plan filter. 'internal' = Promote + Transfer (the "All Internal" view). */
export type PlanFilter = '' | 'External Recruit' | 'internal' | 'Internal Promote' | 'Internal Transfer' | 'Hold' | 'No Plan';
export const NO_RECRUITER = '__none__';
/** V2-P3: every open record without a recruiter, Hold / No Plan included (Workload "No Recruiter" row). NO_RECRUITER keeps its V2-P2 meaning (applicable plans only). */
export const NO_RECRUITER_ALL = '__none_all__';

export interface PipelineRecord {
  id: string; plan: Plan; stage: StageKey | null; storeKey: string; /** display code; null = missing in source */ storeCode: string | null; storeName: string; group: string; subregion: string; department: string; position: string;
  recruiter: string | null; openedOn: string;
  /** V2-P3: recruiting_started_at (mock). startState says whether recruiting has started; startedAt may be missing / invalid / in the future (-> Insufficient Data). Optional so V2-P2 fixtures stay valid. */ startState?: StartState; startedAt?: string | null;
  /** date the record entered its current stage; null or migrationStamped = not reliable -> "Insufficient data" */ stageSince: string | null; migrationStamped: boolean;
  /** legacy "In Progress" (D7): stage = 'ext.legacy', never mapped to Review, no stage history */ legacy: boolean;
}

export interface StageCount { stage: StageKey; count: number }
export interface PipelineData {
  /** external.total = six stages + legacy (legacy = records still carrying the old "In Progress" status) */
  open: number; external: { total: number; stages: StageCount[]; legacy: number };
  internal: { total: number; promote: number; transfer: number; all: StageCount[]; promoteStages: StageCount[]; transferStages: StageCount[] };
  hold: number; noPlan: number;
}
export type PResult<T> = { status: 'ok'; data: T } | { status: 'empty' } | { status: 'insufficient'; reason: string } | { status: 'outOfScope' };

export interface DrillQuery { plan: PlanFilter; stage: StageKey | ''; recruiter: string; position: string; /** V2-P3 (additive): Vacancy Aging bucket */ aging?: AgingBucket | ''; /** V2-P3 corrective (D16, additive): one vacancy record by its stable id (PipelineRecord.id). Composes with every other filter. */ vacancyId?: string }
export const EMPTY_DRILL: DrillQuery = { plan: '', stage: '', recruiter: '', position: '' };
export interface DrillRow extends PipelineRecord { agingDays: number | null }
export interface DrillData { rows: DrillRow[]; /** records matching the query (all of them) */ total: number; loaded: number; truncated: boolean; limit: number; recruiters: string[]; positions: string[]; /** at least one legacy "In Progress" record in scope */ hasLegacy: boolean }

export interface PScope { role: V2Role; filters: Filters; preview?: 'live' | 'loading' | 'empty' | 'error' | 'insufficient' }
export interface PipelineSource {
  getPipeline(q: PScope): Promise<PResult<PipelineData>>;
  getDrill(q: PScope & { drill: DrillQuery }): Promise<PResult<DrillData>>;
  /** Authorized Scope Root: where the breadcrumb starts. name = null -> UI falls back to the generic label */
  getScopeRoot(role: V2Role): Promise<{ kind: 'all' | 'area'; name: string | null }>;
}
export type StageLabel = Record<StageKey, Bi>;
