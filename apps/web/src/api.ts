export type Row = Record<string, any>;
export interface Me { email: string; name: string; role: string; stores: string[] | null; editable: string[]; can_report_vacancy: boolean; can_add_position: boolean; can_comment: boolean; can_config_owners: boolean; can_reopen: boolean; can_void: boolean; status_edit: { external: boolean; internal: boolean } }
export class ApiError extends Error { constructor(public status: number, public body: any) { super(`HTTP ${status}${typeof body?.error === 'string' ? ' ' + body.error : ''}`); /* developer-only: people read apiErrorText(e), never this */ } }

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const dev = localStorage.getItem('devUser');
  const r = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json', ...(dev ? { 'x-dev-user': dev } : {}), ...init?.headers } });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new ApiError(r.status, body);
  return body as T;
}
export const api = {
  devUsers: () => call<{ users: { email: string; role: string }[] }>('/api/dev-users'),
  me: () => call<Me>('/api/me'),
  lookups: () => call<{ domains: Record<string, { code: string; label: string }[]>; stores: { code: string; name: string; name_en: string | null; last_confirmed_on: string | null }[]; departments: string[]; levels: string[]; recruiters: string[]; facets: { levels: string[]; regions: string[]; recruiters: string[] } }>('/api/lookups'),
  list: (qs: string, signal?: AbortSignal) => call<{ rows: Row[]; total?: number; truncated?: boolean; facets?: { total: number; by_status: Record<string, number>; no_recruiter: number } }>(`/api/vacancies?${qs}`, { signal }),
  exportXlsx: async (qs: string) => {
    const dev = localStorage.getItem('devUser');
    const r = await fetch(`/api/vacancies/export.xlsx?${qs}`, { headers: dev ? { 'x-dev-user': dev } : {} });
    if (!r.ok) throw new ApiError(r.status, await r.json().catch(() => null));
    const name = /filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') ?? '')?.[1] ?? 'Vacancy.xlsx';
    return { blob: await r.blob(), name };
  },
  /** extra = { note, effective_date } for Promote/Transfer Done and for a Hold plan */
  patch: (id: number, row_version: string, changes: Row, extra: Row = {}) => call<Row>(`/api/vacancies/${id}`, { method: 'PATCH', body: JSON.stringify({ row_version, changes, ...extra }) }),
  create: (b: Row) => call<Row>('/api/vacancies', { method: 'POST', body: JSON.stringify(b) }),
  kpi: (qs = '', signal?: AbortSignal) => call<Row>(`/api/kpi${qs ? `?${qs}` : ''}`, { signal }),
  comments: (id: number) => call<{ rows: Row[] }>(`/api/vacancies/${id}/comments`),
  addComment: (id: number, body: string) => call<Row>(`/api/vacancies/${id}/comments`, { method: 'POST', body: JSON.stringify({ body }) }),
  owners: () => call<{ rows: Row[]; recruiters: string[] }>('/api/admin/owners'),
  setOwner: (department: string, recruiter: string) => call<{ department: string; recruiter: string | null; filled: number }>('/api/admin/owners', { method: 'PUT', body: JSON.stringify({ department, recruiter }) }),
  cycles: (id: number) => call<{ rows: Row[] }>(`/api/vacancies/${id}/cycles`),
  /** info = { vacancy_reason, vacancy_reason_note, incumbent_effective_date, requested_start_date } (all mandatory) */
  voidCycle: (id: number, note: string) => call<{ vacancy_id: number; cycle_no: number; restored: 'filled' | 'closed' }>(`/api/vacancies/${id}/void`, { method: 'POST', body: JSON.stringify({ note }) }),
  voids: (store = '') => call<{ days: number; total: number; by_store: { store_code: string; store_name: string; count: number }[]; recent: Row[] }>(`/api/admin/voids${store ? `?store=${encodeURIComponent(store)}` : ''}`),
  reopen: (id: number, row_version: string, info: Row) => call<Row>(`/api/vacancies/${id}/reopen`, { method: 'POST', body: JSON.stringify({ ...info, row_version }) }),
  vacancy: (id: number) => call<Row>(`/api/vacancies/${id}`),
  recruiters: () => call<{ rows: Row[]; unlisted: { display_name: string; vacancies: number }[] }>('/api/admin/recruiters'),
  addRecruiter: (display_name: string, email: string) => call<Row>('/api/admin/recruiters', { method: 'POST', body: JSON.stringify({ display_name, email: email || null }) }),
  updateRecruiter: (id: number, changes: Row) => call<Row>(`/api/admin/recruiters/${id}`, { method: 'PATCH', body: JSON.stringify({ ...changes }) }),
  deleteRecruiter: (id: number) => call<Row>(`/api/admin/recruiters/${id}`, { method: 'DELETE' }),
  budgetSummary: (qs = '', signal?: AbortSignal) => call<Row>(`/api/budget/summary?${qs}`, { signal }),
  budgetStore: (code: string) => call<{ store_code: string; rows: Row[] }>(`/api/budget/store/${code}`),
  budgetNoBudget: (qs = '', signal?: AbortSignal) => call<{ rows: Row[]; groups: number; open_vacancy_hc: number }>(`/api/budget/no-budget${qs ? `?${qs}` : ''}`, { signal }),
  audit: (id: number) => call<{ rows: Row[] }>(`/api/vacancies/${id}/audit`),
};
