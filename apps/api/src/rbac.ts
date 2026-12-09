export type Role = 'HR_STORE' | 'AREA_HR' | 'TA' | 'EXEC' | 'ADMIN';

export interface Principal {
  email: string;
  displayName: string;
  role: Role;
  /** null = all stores */
  stores: string[] | null;
}

export const HR_FIELDS = ['fulfillment_plan', 'internal_status'] as const;
export const TA_FIELDS = ['recruitment_status', 'recruiter', 'start_date'] as const;
/** identity of a vacancy: set when created, afterwards only ADMIN may change */
export const CORE_FIELDS = ['department', 'level', 'position_title', 'headcount'] as const;

export const DATE_FIELDS = new Set(['start_date']);
/** lookup domain used to validate each field (free-text fields are absent) */
export const LOOKUP_DOMAIN: Record<string, string> = {
  fulfillment_plan: 'fulfillment_plan', internal_status: 'internal_status', recruitment_status: 'recruitment_status',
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
export const canConfigureOwners = (role: Role) => role === 'ADMIN';
export const canCreate = (role: Role) => role === 'HR_STORE' || role === 'AREA_HR' || role === 'ADMIN';
export const canSeeStore = (p: Principal, store: string) => p.stores === null || p.stores.includes(store);
/** Notes/comments may contain employee names (PDPA): hidden from EXEC, and EXEC cannot write them */
export const canSeeRemark = (role: Role) => role !== 'EXEC';
export const canComment = (role: Role) => role !== 'EXEC';
/** Promote/Transfer status is only meaningful for these plans */
export const INTERNAL_PLANS = new Set(['Internal Promote', 'Internal Transfer']);
