// V2-P3 data contract (Workload + Aging). MOCK adapter only (p3Adapter.ts). Nothing here imports from apps/api.
import type { AgingBucket } from './agingClassify';
import type { PResult, PScope, StageKey } from './pipelineTypes';
import type { Plan } from './types';

export interface WorkloadRow { /** canonical recruiter name; null = the "No Recruiter" row (not a person) */ recruiter: string | null; open: number; byPlan: Record<Plan, number>; /** mean valid Vacancy Aging (days) of the eligible records; null = none eligible */ avgAging: number | null; agingN: number; /** open / Total Open (No Recruiter included in the denominator) */ share: number }
export interface WorkloadData {
  totalOpen: number; assignedOpen: number; noRecruiter: number; totalRecruiters: number;
  /** Assigned Open / Total Recruiters. null when Total Recruiters = 0 (UI: Insufficient Data) */ avgOpenPerRecruiter: number | null;
  rows: WorkloadRow[]; noRecruiterRow: WorkloadRow; footer: WorkloadRow;
}
export interface StageAgingRow { stage: StageKey; /** records in this stage within scope */ N: number; /** records with a reliable stage-entry date */ n: number; avgDays: number | null; /** terminal / closing stage (Internal Done (Pending Effective Date), Done) */ closing: boolean }
export interface TopItem { id: string; storeKey: string; storeCode: string | null; storeName: string; department: string; position: string; plan: Plan; days: number }
export interface AgingStockData {
  open: number; buckets: Record<AgingBucket, number>;
  stages: StageAgingRow[]; /** legacy "In Progress" records (always Insufficient Data) */ legacy: number;
  /** Top-5 longest valid Vacancy Aging, computed from ALL eligible in-scope records (never from a truncated Drill result) */ top: { external: TopItem[]; internal: TopItem[] };
}
export interface P3Source {
  getWorkload(q: PScope): Promise<PResult<WorkloadData>>;
  getAging(q: PScope): Promise<PResult<AgingStockData>>;
}
