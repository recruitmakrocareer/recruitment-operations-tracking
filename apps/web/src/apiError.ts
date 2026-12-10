// One place that turns an API failure into text for the signed-in user, from `error_details[]` (code, field, params) through labels.ts.
// Never shows a raw code, and never shows the API's Thai `errors[]` / `message`: unknown codes or a missing error_details give a generic message in the viewer's language.
import { ApiError } from './api';
import { isErrorCode, type ErrorDetail } from '../../api/src/errorCodes';
import { T } from './labels';
import { fieldName } from './format';

/** UI name of an API field; unknown fields fall back to the audit-log field names, then nothing (never the raw API name) */
const uiField = (f?: string): string => {
  if (!f) return '';
  const k = (T.apiError.field as Record<string, string>)[f];
  if (k) return k;
  const a = fieldName(f);
  return a !== f ? a : '';
};

/** one detail -> one line: the message of its code, then "Check: <field>" when the field is known */
export function detailText(d: ErrorDetail | undefined): string {
  const field = uiField(d?.field);
  const msg = d && isErrorCode(d.code) ? (T.apiError.code[d.code] as (x: Record<string, unknown>) => string)(d.params ?? {}) : T.apiError.generic;
  return field ? `${msg} · ${T.apiError.check(field)}` : msg;
}
/** what the API sent as error_details, only when it is a list of objects */
const detailsOf = (e: unknown): ErrorDetail[] => {
  const d = e instanceof ApiError ? e.body?.error_details : undefined;
  return Array.isArray(d) ? d.filter((x): x is ErrorDetail => !!x && typeof x === 'object') : [];
};
/** every problem as a line of text (several for a 422 with many errors) */
export function apiErrorList(e: unknown): string[] {
  const ds = detailsOf(e);
  if (ds.length) return ds.map(detailText);
  // no details (an older API, a network failure, a proxy page): a generic message in the user's language, never the raw text
  const generic = e instanceof ApiError && isErrorCode(e.body?.error) && !Array.isArray(e.body?.errors) ? [detailText({ code: e.body.error })] : [T.apiError.generic];
  return generic;
}
/** all problems on one line */
export const apiErrorText = (e: unknown): string => apiErrorList(e).join(' · ');
