// V2-P4 data contract (Data Quality + Position). MOCK adapter only (p4Adapter.ts). Nothing here imports from apps/api.
import type { DqCode } from './dqRules';
import type { PResult, PScope } from './pipelineTypes';
import type { Plan } from './types';

/** one vacancy record of the DQ universe (open AND closed). Vacancy Record grain. */
export interface DqRecord {
  /** canonical Vacancy Record identity (P4-R01): the DQ denominator, DQ Rows and code counts are DISTINCT vacancyId. NOT a recruitment-cycle id. */ vacancyId: string;
  /** one recruitment cycle / representation of that vacancy (a vacancy may have several; cycle counts never inflate DQ numbers) */ cycleId: string;
  /** mock current-record contract (P4-R02): marks the representation that carries the authoritative CURRENT state of the vacancy. A vacancy with several representations must mark exactly one (or identical ones) current; otherwise it is a reported data inconsistency. */ current?: boolean;
  isOpen: boolean; /** void / test records are never eligible (same exclusion as V1 NOT_VOID_ONLY) */ excluded?: 'void' | 'test';
  headcount: number | null; /** stored plan, '' = blank */ plan: string; /** stored status, '' = blank */ status: string;
  storeKey: string; storeCode: string | null; storeName: string; group: string; subregion: string; department: string;
  positionKey: string; position: string; level: string; recruiter: string | null;
  /** FIXTURE ONLY: codes a newer source might send that this UI does not know (forward-compat test); open records only; never part of V1 classification */ extraIssues?: string[];
}
export interface DqKpi {
  /** Total Eligible Vacancy Records: open + closed, void/test excluded (the DQ Rate denominator) */ total: number; open: number; closed: number;
  /** DQ Rows: distinct eligible OPEN records with >= 1 issue */ dqRows: number; /** dqRows / total; null when total = 0 */ dqRate: number | null;
  /** distinct records per V1 code (a record with 2 codes counts once in each) */ codes: Record<DqCode, number>; /** distinct records carrying a code this UI does not know */ other: number;
}
export interface DqRow { id: string; storeKey: string; storeCode: string | null; storeName: string; department: string; position: string; level: string; plan: string; status: string; recruiter: string | null; /** distinct codes; unknown ones are kept verbatim */ issues: string[] }
export interface DqList { rows: DqRow[]; /** authoritative FULL scoped count of records with an issue (never rows.length when truncated) */ total: number; loaded: number; truncated: boolean; limit: number }

export interface PositionMaster { key: string; name: string; level: string }
/** record of the Position universe: OPEN records only */
export interface PosRecord { id: string; positionKey: string; storeKey: string; storeCode: string | null; storeName: string; group: string; subregion: string; department: string; plan: Plan; recruiter: string | null; /** Vacancy Headcount of this record */ headcount: number; /** part of the headcount that is inside the budget (Budgeted Vacancy Headcount) */ budgetedHc: number }
/** Budget Headcount of one position in one store + department */
export interface PosBudgetCell { positionKey: string; storeKey: string; group: string; subregion: string; department: string; hc: number }
export interface PosSource { master: PositionMaster[]; records: PosRecord[]; budget: PosBudgetCell[] }

export interface PosGrains { /** Vacancy Records */ records: number; /** Vacancy Headcount */ vacancyHc: number; /** Budgeted Vacancy Headcount */ budgetedVacancyHc: number; /** Budget Headcount */ budgetHc: number }
export type RateState = 'ok' | 'noBudget' | 'insufficient';
export interface PosSummary extends PosGrains { /** Budgeted Vacancy HC / Budget HC; null unless rateState = ok */ rate: number | null; rateState: RateState }
export interface PosOption extends PosGrains { key: string; name: string; level: string }
export interface PosRegion extends PosSummary { group: string; subregion: string }
export interface PosRow { id: string; storeKey: string; storeCode: string | null; storeName: string; group: string; subregion: string; department: string; plan: Plan; recruiter: string | null; headcount: number; budgetedHc: number }
export interface PositionData {
  options: PosOption[]; /** '' = all positions in scope */ selectedKey: string; /** the requested position is not available in this scope any more: the page clears it */ selectionCleared: boolean;
  summary: PosSummary; regions: PosRegion[]; rows: PosRow[];
}
export interface PositionQuery { positionKey: string }
export interface P4Source {
  getDqKpi(q: PScope): Promise<PResult<DqKpi>>;
  getDqList(q: PScope): Promise<PResult<DqList>>;
  getPosition(q: PScope & PositionQuery): Promise<PResult<PositionData>>;
}
