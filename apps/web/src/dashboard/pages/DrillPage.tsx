// Drill Down page (C3b): a flat table of the positions behind the numbers, from the ONE endpoint GET /api/vacancies with the Dashboard filters
// (Region / Store / Department, never level or subregion). Default = open positions (open=1); "All" = open + closed as the API returns them.
// Sorting is done here on the rows already received (no new KPI, no grouping). A row does nothing when clicked; there is no side panel and no export.
// Not shown on purpose: Aging (days per position) - /api/vacancies does not send it and it must not be calculated here; DQ codes (Data Quality page).
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { DataGrid, type GridColumn } from '@/components/DataGrid';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonTable } from '@/components/Skeleton';
import { StatusBadge, ClosedBadge } from '@/components/StatusBadge';
import { Unlisted } from '@/components/Unlisted';
import type { Row } from '@/api';
import { fmtAsOf } from '@/format';
import { sortRows, type SortState } from '@/gridSort';
import { T, cellLabel, optLabel, isThaiView } from '@/labels';
import { useDash } from '../DashContext';
import { EMPTY_DASH_FILTERS, storeLabel } from '../filters';
import { useDrillRows, type DrillView } from '../useDrillRows';

export function DrillPage() {
  const d = useDash(); const D = T.dash.drill;
  const [view, setView] = useState<DrillView>('open'); const [sort, setSort] = useState<SortState>({ key: '', dir: 'asc' });
  const st = useDrillRows(d.qs, view, !!d.options, d.tick, d.reloadKey);
  const toggleSort = (key: string) => setSort(s => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));
  const storeOf = (code: string) => d.options?.stores.find(s => s.code === String(code).trim());
  const closedOf = (r: Row) => r.is_open === false;
  const cols: GridColumn<Row>[] = [
    { id: 'store', header: T.grid.store.head, tip: T.grid.store.tip, sortKey: 'store', width: '16%', cell: r => { const s = storeOf(r.store_code); return <div className="cellval"><span className="trunc" title={storeLabel(s ?? { code: r.store_code }, isThaiView())}>{(isThaiView() ? s?.name : s?.name_en) || r.store_code}</span><small>{r.store_code}</small></div>; } },
    { id: 'department', header: T.grid.department.head, tip: T.grid.department.tip, sortKey: 'department', width: '10%', cell: r => r.department },
    { id: 'position', header: T.grid.position.head, tip: T.grid.position.tip, sortKey: 'position', width: '20%', cell: r => <span className="trunc" title={r.position_title}>{r.position_title}</span> },
    { id: 'level', header: T.grid.level.head, tip: T.grid.level.tip, sortKey: 'level', width: '10%', cell: r => r.level },
    { id: 'plan', header: T.grid.plan.head, tip: T.grid.plan.tip, sortKey: 'plan', width: '14%', cell: r => (r.fulfillment_plan ? <span title={optLabel(r.fulfillment_plan)}>{cellLabel(r.fulfillment_plan)}</span> : '-') },
    { id: 'status', header: T.grid.status.head, tip: T.grid.status.tip, sortKey: 'status', width: '16%', cell: r => (closedOf(r) ? <>{r.recruitment_status ? <StatusBadge code={r.recruitment_status} role={d.me.role} compact /> : null} <ClosedBadge /></> : r.recruitment_status ? <StatusBadge code={r.recruitment_status} role={d.me.role} compact /> : '-') },
    { id: 'recruiter', header: T.grid.recruiter.head, tip: T.grid.recruiter.tip, sortKey: 'recruiter', width: '14%', cell: r => <>{r.recruiter || '-'}{r.recruiter_unlisted && <Unlisted />}</> },
  ];
  const ready = st.status === 'ready' ? st : null;
  return <div data-testid="drill-page">
    <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label={D.view}>
      <span className="text-sm font-semibold text-muted-foreground">{D.view}</span>
      {(['open', 'all'] as const).map(v => <Button key={v} size="sm" variant={view === v ? 'default' : 'secondary'} className="max-[900px]:min-h-11" aria-pressed={view === v} data-view={v} onClick={() => setView(v)}>{v === 'open' ? D.openOnly : D.all}</Button>)}
      {ready && <span className="ml-auto text-xs text-muted-foreground" aria-live="polite"><b data-testid="drill-count" data-n={ready.rows.length} className="text-foreground">{D.count(ready.total)}</b> · {T.dash.asOf(fmtAsOf(ready.at))}</span>}
    </div>
    {ready?.truncated && <div role="alert" data-testid="drill-truncated" className="mb-3 rounded-md border border-warning bg-[var(--st-wait-bg)] px-3 py-2 text-sm font-semibold text-warning-foreground">{T.dash.drill.truncated(ready.rows.length, ready.total)}</div>}
    {st.status === 'error' ? <EmptyState kind="error" message={<>{D.loadError}<br /><small data-testid="dash-error-detail">{st.message}</small></>} onRetry={d.reload} />
      : !ready ? <div aria-busy="true" data-testid="dash-loading"><SkeletonTable cols={7} /></div>
      : ready.rows.length === 0 ? <EmptyState kind="filtered" message={D.empty} onClear={d.filtered ? () => d.setFilters({ ...EMPTY_DASH_FILTERS }) : undefined}>{d.filtered && <small>{T.dash.fbar.emptyHint}</small>}</EmptyState>
      : <DataGrid label={T.grid.listLabel} rows={sortRows(ready.rows, sort, { storeBy: 'code' })} getKey={r => r.row_key ?? String(r.vacancy_id)} sort={sort} onSort={toggleSort} columns={cols} />}
  </div>;
}
