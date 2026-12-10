// Error codes shared by the API and the web (no imports: the web reads this file directly).
// params hold only field names, numeric limits and values the caller sent (cut at 60 characters): never SQL or internal names.
export const ERROR_CODES = [
  // generic (also derived from the `error` value of a response, see the onSend hook in app.ts)
  'validation', 'unauthorized', 'forbidden', 'forbidden_store', 'not_found', 'row_version_required', 'conflict', 'in_use',
  'field_not_allowed', 'status_edit_not_allowed',
  // field problems
  'field_required', 'reason_required', 'not_in_list', 'type_text', 'text_too_short', 'text_few_letters', 'text_invalid', 'text_too_long',
  'date_invalid', 'int_out_of_range', 'pick_one', 'recruiter_unknown', 'invalid_value', 'email_invalid', 'name_duplicate',
  'note_required', 'effective_date_required', 'store_not_found',
  // business rules
  'out_of_budget', 'cycle_open', 'cycle_closed', 'already_voided', 'plan_status_auto', 'plan_closed',
  'status_type', 'status_none_expected', 'status_hold_auto', 'status_not_allowed', 'status_required_internal', 'status_closed',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
export type ErrorParams = Record<string, string | number>;
export interface ErrorDetail { code: ErrorCode; field?: string; params?: ErrorParams }
const CODES = new Set<string>(ERROR_CODES);
export const isErrorCode = (c: unknown): c is ErrorCode => typeof c === 'string' && CODES.has(c);

