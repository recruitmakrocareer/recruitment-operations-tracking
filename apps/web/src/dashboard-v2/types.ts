// Dashboard V2 data contract. The UI only talks to DashboardDataSource; today the only implementation is the MOCK adapter (adapter.ts).
// A real adapter (later milestone) must return exactly these shapes. Nothing here imports from apps/api.
import type { CivilDate, DateRange } from './dates';

export type V2Role = 'ADMIN' | 'AREA_HR';
export const PLANS = ['External Recruit', 'Internal Promote', 'Internal Transfer', 'Hold', 'No Plan'] as const;
export type Plan = (typeof PLANS)[number];

export interface Store { code: string; name: string; group: string; subregion: string }
export interface OpenVacancy { id: string; store: string; department: string; plan: Plan; recruiter: string | null; openedOn: CivilDate; /** counted in the budgeted-HC numerator of Vacancy Rate */ inBudget: boolean }
export interface Cycle { id: string; store: string; department: string; plan: Exclude<Plan, 'Hold' | 'No Plan'>; openedOn: CivilDate; closedOn: CivilDate; outcome: 'placed' | 'cancelled'; /** date of the confirmed start-work event (NOT effective_date / closed_at); null = still awaiting confirmation */ confirmedOn: CivilDate | null; ttfDays: number | null }
export interface BudgetLine { store: string; department: string; hc: number }
export interface Dataset { id: string; role: V2Role | 'EMPTY'; recruiters: string[]; stores: Store[]; departments: string[]; budget: BudgetLine[]; open: OpenVacancy[]; cycles: Cycle[]; /** mock "now" (instant, ms) */ nowMs: number }

export interface Filters { region: string; store: string; department: string }
export const EMPTY_FILTERS: Filters = { region: '', store: '', department: '' };
export interface MasterData { regions: string[]; /** (group, subregion) pairs actually present */ regionPairs: { group: string; subregion: string }[]; stores: Store[]; departments: string[]; asOfMs: number }

export interface RegionCount { group: string; subregion: string; count: number }
export interface StockData {
  budgetHc: number; open: number; vacancyHcBudgeted: number; /** vacancyHcBudgeted / budgetHc, null when budgetHc = 0 */ vacancyRate: number | null;
  byPlan: Record<Plan, number>; byRegion: RegionCount[]; assigned: number; unassigned: number;
}
export interface PlacementSplit { external: number; promote: number; transfer: number; internal: number; /** closed placements still waiting for the confirmed start-work event */ awaiting: number }
export interface TtfGroup { avgDays: number | null; n: number }
export interface FlowData { newlyOpened: number; closed: number; netMovement: number; placement: PlacementSplit; ttf: { external: TtfGroup; internal: TtfGroup } }

export type Result<T> = { status: 'ok'; data: T } | { status: 'empty' } | { status: 'insufficient'; reason: string };
/** prototype-only switch used by the "State preview" control */
export type PreviewState = 'live' | 'loading' | 'empty' | 'error' | 'insufficient';

export interface StockQuery { role: V2Role; filters: Filters; preview?: PreviewState }
export interface FlowQuery extends StockQuery { range: DateRange }
export interface DashboardDataSource {
  getMasterData(role: V2Role): Promise<MasterData>;
  getStock(q: StockQuery): Promise<Result<StockData>>;
  getFlow(q: FlowQuery): Promise<Result<FlowData>>;
}
