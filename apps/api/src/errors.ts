// Stable error codes for API validation / business errors.
// The human text stays exactly as before in `errors[]` / `message` (and `error` + the HTTP status); `error_details[]` carries the same problems
// as { code, field?, params? } in the same order, so the web can show them in the language of the signed-in user.
// params hold only field names, numeric limits and values the caller sent (cut at 60 characters): never SQL or internal names.
import { textIssue, textProblem } from './validate.js';
import type { ErrorCode, ErrorDetail, ErrorParams } from './errorCodes.js';

export { ERROR_CODES, isErrorCode } from './errorCodes.js';
export type { ErrorCode, ErrorParams, ErrorDetail } from './errorCodes.js';
export const detail = (code: ErrorCode, field?: string, params?: ErrorParams): ErrorDetail => ({ code, ...(field ? { field } : {}), ...(params ? { params } : {}) });
/** a value the caller sent, echoed back in params (never longer than 60 characters) */
export const clip = (v: unknown) => String(v).slice(0, 60);

/** a list of problems: the old text list and the matching details always have the same length and order */
export class Problems {
  readonly errors: string[] = [];
  readonly error_details: ErrorDetail[] = [];
  add(message: string, d: ErrorDetail) { this.errors.push(message); this.error_details.push(d); return this; }
  addAll(o: Problems) { this.errors.push(...o.errors); this.error_details.push(...o.error_details); return this; }
  get length() { return this.errors.length; }
  /** the 422 body: same keys as before (`error`, `errors`) plus `error_details` */
  body(extra: Record<string, unknown> = {}) { return { error: 'validation', ...extra, errors: this.errors, error_details: this.error_details }; }
}
/** body of a single-message 422 */
export const single = (message: string, d: ErrorDetail) => ({ error: 'validation', message, errors: [message], error_details: [d] });

/** free-text check (Note, "other" reason, names): [old Thai message, detail] or null */
export function textFault(raw: unknown, label: string, field: string): [string, ErrorDetail] | null {
  const i = textIssue(raw); if (!i) return null;
  const m = textProblem(raw, label) as string;
  return i === 'invalid' ? [m, detail('text_invalid', field)] : [m, detail(i === 'too_short' ? 'text_too_short' : 'text_few_letters', field, { min: 2 })];
}
/** Note check: text rules, then a length cap (the old messages stay unchanged) */
export function noteFault(raw: string, max: number, field = 'note'): [string, ErrorDetail] | null {
  return textFault(raw, 'Note', field) ?? (raw.length > max ? [`Note ยาวเกิน ${max} ตัวอักษร`, detail('text_too_long', field, { max })] : null);
}
export const outOfBudgetBody = (message: string) => ({ error: 'out_of_budget', message, errors: [message], error_details: [detail('out_of_budget')] });
/** Note check for a rule that needs a Note (Hold plan, Promote / Transfer Done): an empty Note is `note_required`; any other problem keeps its own code (text_too_short / text_invalid / text_too_long ...). `params` (plan / status) are added to the detail. */
export function noteFaultFor(raw: string, max: number, params: ErrorParams): [string, ErrorDetail] | null {
  const f = noteFault(raw, max); if (!f) return null;
  return raw.trim() === '' ? [f[0], detail('note_required', 'note', params)] : [f[0], { ...f[1], params: { ...(f[1].params ?? {}), ...params } }];
}
