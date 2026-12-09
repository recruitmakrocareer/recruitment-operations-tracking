export type Role = 'HR_STORE' | 'AREA_HR' | 'TA' | 'EXEC' | 'ADMIN';

export interface Principal {
  email: string;
  displayName: string;
  role: Role;
  /** null = all stores */
  stores: string[] | null;
}

export const HR_FIELDS = [
  'vacancy_confirmed', 'fulfillment_plan', 'current_coverage', 'internal_status',
  'internal_decision_date', 'hiring_priority', 'external_required', 'hr_remark',
] as const;
export const TA_FIELDS = ['recruitment_status', 'recruiter', 'offer_date', 'start_date', 'recruit_remark'] as const;
/** identity of a vacancy: set when created, afterwards only ADMIN may change */
export const CORE_FIELDS = ['department', 'level', 'position_title', 'headcount'] as const;

export const DATE_FIELDS = new Set(['internal_decision_date', 'offer_date', 'start_date']);
/** lookup domain used to validate each field (free-text fields are absent) */
export const LOOKUP_DOMAIN: Record<string, string> = {
  vacancy_confirmed: 'vacancy_confirmed', fulfillment_plan: 'fulfillment_plan', current_coverage: 'current_coverage',
  internal_status: 'internal_status', hiring_priority: 'hiring_priority', external_required: 'external_required',
  recruitment_status: 'recruitment_status',
};

export function editableFields(role: Role): readonly string[] {
  switch (role) {
    case 'HR_STORE':
    case 'AREA_HR': return HR_FIELDS;
    case 'TA': return TA_FIELDS;
    case 'ADMIN': return [...HR_FIELDS, ...TA_FIELDS, ...CORE_FIELDS];
    default: return [];
  }
}
export const canCreate = (role: Role) => role === 'HR_STORE' || role === 'AREA_HR' || role === 'ADMIN';
export const canSeeStore = (p: Principal, store: string) => p.stores === null || p.stores.includes(store);
/** HR remark may contain employee names (PDPA): hide from EXEC */
export const canSeeRemark = (role: Role) => role !== 'EXEC';
