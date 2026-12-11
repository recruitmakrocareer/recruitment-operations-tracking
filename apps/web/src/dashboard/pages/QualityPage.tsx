// Data Quality page (C3c). Two sources, one filter key:
//   /api/kpi        -> the numbers (dq_rows, dq_rate, total). The single source of truth: nothing here counts, rates or overwrites them.
//   /api/vacancies  -> the positions behind dq_rows (?open=1 + the Dashboard filters; closed positions never carry issues), kept only when dq[] is not empty.
// The two answers are separate HTTP requests, so they can disagree (data changed in between, or the list hit its cap). The page compares them and says so;
// it never hides rows, never rewrites a KPI and never shows an all-clear when it cannot be sure (loading, error, truncated or mismatch).
// State order: KPI loading/error (DashGate) > list loading > list error > truncated/mismatch > no positions > positive empty > rows.
import { useState } from 'react';
import { KpiCard } from '@/components/KpiCard';
import { DataGrid, type GridColumn } from '@/components/DataGrid';
import { EmptyState } from '@/components/EmptyState';
import { SkeletonTable } from '@/components/Skeleton';
import { StatusBadge } from '@/components/StatusBadge';
import { Unlisted } from '@/components/Unlisted';
import { UnsupportedNote } from '../UnsupportedNote';
import type { Row } from '@/api';
import { sortRows, type SortState } from '@/gridSort';
import { T, cellLabel, optLabel, isThaiView } from '@/labels';
import { DashGate } from '../DashGate';
import { useDash } from '../DashContext';
import { EMPTY_DASH_FILTERS, storeLabel } from '../filters';
import { drillQuery, useDrillRows } from '../useDrillRows';

type Issue = { code: string; message_th?: string };
const issuesOf = (r: Row): Issue[] => (Array.isArray(r.dq) ? (r.dq as Issue[]) : []);
/** Quality-specific issue text: a known code is localized; an unknown code gets the neutral fallback (message_th is Thai-only and is never shown) */
const issueLabel = (code: string): string => (T.dq as Record<string, string>)[code] ?? T.dash.quality.otherIssue;
/** one row per vacancy (first one wins), only those with at least one issue; every issue of the row is kept */
export function issueRows(rows: Row[]): Row[] {
  const seen = new Map<string, Row>();
  for (const r of rows) { if (issuesOf(r).length === 0) continue; const k = String(r.vacancy_id ?? r.row_key); if (!seen.has(k)) seen.set(k, r); }
  return [...seen.values()];
}

export function QualityPage() {
  const d = useDash(); const Q = T.dash.quality;
  const [retry, setRetry] = useState(0); const [sort, setSort] = useState<SortState>({ key: '', dir: 'asc' });
  // the table's own Retry only re-asks /api/vacancies (a counter local to this page); Live Refresh (tick) refreshes both sources
  const list = useDrillRows(d.qs, 'open', !!d.options, d.tick, retry);
  const toggleSort = (key: string) => setSort(s => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));
  const storeOf = (code: string) => d.options?.stores.find(s => s.code === String(code).trim());
  const cols: GridColumn<Row>[] = [
    { id: 'store', header: T.grid.store.head, tip: T.grid.store.tip, sortKey: 'store', width: '13%', cell: r => { const s = storeOf(r.store_code); return <div className="cellval"><span className="trunc" title={storeLabel(s ?? { code: r.store_code }, isThaiView())}>{(isThaiView() ? s?.name : s?.name_en) || r.store_code}</span><small>{r.store_code}</small></div>; } },
    { id: 'department', header: T.grid.department.head, tip: T.grid.department.tip, sortKey: 'department', width: '9%', cell: r => r.department },
    { id: 'position', header: T.grid.position.head, tip: T.grid.position.tip, sortKey: 'position', width: '15%', cell: r => <span className="trunc" title={r.position_title}>{r.position_title}</span> },
    { id: 'level', header: T.grid.level.head, tip: T.grid.level.tip, sortKey: 'level', width: '9%', cell: r => r.level },
    { id: 'plan', header: T.grid.plan.head, tip: T.grid.plan.tip, sortKey: 'plan', width: '12%', cell: r => (r.fulfillment_plan ? <span title={optLabel(r.fulfillment_plan)}>{cellLabel(r.fulfillment_plan)}</span> : '-') },
    { id: 'status', header: T.grid.status.head, tip: T.grid.status.tip, sortKey: 'status', width: '13%', cell: r => (r.recruitment_status ? <StatusBadge code={r.recruitment_status} role={d.me.role} compact /> : '-') },
    { id: 'recruiter', header: T.grid.recruiter.head, tip: T.grid.recruiter.tip, sortKey: 'recruiter', width: '11%', cell: r => <>{r.recruiter || '-'}{r.recruiter_unlisted && <Unlisted />}</> },
    { id: 'issues', header: Q.colIssues, tip: Q.colIssues, sortKey: 'issues', width: '18%', cell: r => <ul className="m-0 list-none p-0" data-testid="quality-issues">{issuesOf(r).map(i => <li key={i.code}>⚠ {issueLabel(i.code)}</li>)}</ul> },
  ];
  const sorted = (rows: Row[]) => (sort.key === 'issues'
    ? [...rows].sort((a, b) => (sort.dir === 'desc' ? -1 : 1) * issuesOf(a).map(i => issueLabel(i.code)).join('|').localeCompare(issuesOf(b).map(i => issueLabel(i.code)).join('|'), undefined, { numeric: true }))
    : sortRows(rows, sort, { storeBy: 'code' }));

  return <div data-testid="quality-page"><DashGate keepEmpty>{({ kpi }) => {
    // a usable number is a finite JS number: a missing / null / text total is NOT 0 (it would read as "no positions" or as an all-clear)
    const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const total = num(kpi.total); const y = num(kpi.dq_rows); const rate = num(kpi.dq_rate);
    const usable = total !== null && y !== null;
    const current = list.status === 'ready' && list.key === drillQuery(d.qs, 'open') ? list : null;
    const rows = current ? issueRows(current.rows) : [];
    const x = rows.length;
    const truncated = !!current?.truncated;
    const box = 'mb-3 rounded-md border border-warning bg-[var(--st-wait-bg)] px-3 py-2 text-sm font-semibold text-warning-foreground';
    // one warning at most: summary unusable > counts differ (list complete) > truncated (counts comparable) > truncated (counts not comparable)
    let warn: { id: string; text: string } | null = null;
    if (current) {
      if (!usable) warn = { id: 'quality-insufficient', text: Q.insufficient };
      else if (!truncated && x !== y) warn = { id: 'quality-mismatch', text: Q.mismatch };
      else if (truncated && (x > y! || (x === 0 && y === 0))) warn = { id: 'quality-incomplete', text: Q.incomplete };
      else if (truncated) warn = { id: 'quality-truncated', text: Q.truncated(x, y!) };
    }
    let body;
    if (list.status === 'error') body = <EmptyState kind="error" message={<>{Q.loadError}<br /><small data-testid="quality-error-detail">{list.message}</small></>} onRetry={() => setRetry(n => n + 1)} />;
    else if (!current) body = <div aria-busy="true" role="status" aria-label={Q.loading} data-testid="quality-table-loading"><SkeletonTable cols={8} /></div>;
    else {
      const clear = d.filtered ? () => d.setFilters({ ...EMPTY_DASH_FILTERS }) : undefined;
      body = <>{warn && <div role="alert" data-testid={warn.id} className={box}>{warn.text}</div>}{
        warn ? null
        : total === 0 && x === 0 ? <EmptyState kind="filtered" message={Q.noPositions} onClear={clear}>{clear && <small>{T.dash.fbar.emptyHint}</small>}</EmptyState>
        // the all-clear needs EVERY condition: both answers current + usable total > 0 + dq_rows 0 + no issue row + not truncated + no mismatch (warn is null)
        : total !== null && total > 0 && y === 0 && x === 0 ? <p role="status" data-testid="quality-positive" className="my-4 rounded-md border border-border bg-muted/40 px-3 py-4 text-sm font-semibold">{Q.positive}</p>
        : null}{x > 0 && <DataGrid label={Q.table} rows={sorted(rows)} getKey={r => r.row_key ?? String(r.vacancy_id)} sort={sort} onSort={toggleSort} columns={cols} />}</>;
    }
    return <>
      <div className="tiles" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))' }}>
        <KpiCard unitKind="records" tone="yellow" label={Q.cardCount} value={y !== null ? y.toLocaleString(isThaiView() ? 'th-TH' : 'en-US') : null} unit={T.units.item} />
        {/* same convention as the Overview DQ card: no positions (total = 0) -> the shared "No data found" state, never 0.0% (nothing to rate); an unusable total or rate -> "Not enough data" */}
        <KpiCard unitKind="percent" tone="yellow" label={Q.cardRate} empty={total === 0} value={total !== null && rate !== null ? `${(rate * 100).toFixed(1)}%` : null} />
      </div>
      <p className="mt-1 text-xs text-muted-foreground" data-testid="quality-basis">{Q.basis}</p>
      <section className="card mt-3" aria-labelledby="quality-table-h"><h3 id="quality-table-h">{Q.table}</h3>{body}</section>
      <UnsupportedNote testId="quality-breakdown" title={Q.breakdownTitle} message={Q.breakdownNote} />
    </>;
  }}</DashGate></div>;
}
