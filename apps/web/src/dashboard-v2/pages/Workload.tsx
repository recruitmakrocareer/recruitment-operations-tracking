// Workload page (V2-P3). Stock only (as-of): the Date Range never reaches this page. Mock data.
// Leaderboard = ARIA table (div + roles; legacy CSS styles bare <table>) on desktop, cards at <= 900px. Sorting is client-side only (no request).
import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, CheckCircle2, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DataCard } from '../components/DataCard';
import { Big, Sub } from '../components/Metric';
import { nf, pct, useLang, useT } from '../ctx';
import { L } from '../labels';
import { LP3 } from '../labelsP3';
import { planLabel } from '../labelsP2';
import type { WorkloadData, WorkloadRow } from '../p3Types';
import { PLANS, type Plan } from '../types';
import { useNarrow } from '../useNarrow';
import type { PSlice } from '../usePipeline';

export type WCol = 'recruiter' | 'open' | Plan | 'aging' | 'share';
export const WCOLS: WCol[] = ['recruiter', 'open', ...PLANS, 'aging', 'share'];
export interface WSort { col: WCol; dir: 'asc' | 'desc' }
const TEMPLATE = 'minmax(150px,1.4fr) 64px repeat(5,minmax(78px,1fr)) minmax(96px,1fr) minmax(86px,0.9fr) 56px';
const val = (r: WorkloadRow, c: WCol): string | number | null => c === 'recruiter' ? r.recruiter : c === 'open' ? r.open : c === 'aging' ? r.avgAging : c === 'share' ? r.share : r.byPlan[c];
/** stable client-side sort of the recruiter rows; missing values (e.g. no valid aging) last in BOTH directions. No Recruiter + footer are never part of it. */
export function sortWorkload(rows: WorkloadRow[], s: WSort | null): WorkloadRow[] {
  if (!s) return rows;
  return rows.map((r, i) => ({ r, i })).sort((a, b) => {
    const x = val(a.r, s.col), y = val(b.r, s.col), mx = x === null || x === '', my = y === null || y === '';
    if (mx || my) return mx && my ? a.i - b.i : mx ? 1 : -1;
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en', { numeric: true });
    return c !== 0 ? (s.dir === 'asc' ? c : -c) : a.i - b.i;
  }).map(o => o.r);
}
/** rows + No Recruiter + footer must agree on every column; false for an empty scope (never "Reconciled" for zero) */
export const workloadReconciled = (d: WorkloadData) => d.totalOpen > 0 && d.rows.reduce((a, r) => a + r.open, 0) + d.noRecruiterRow.open === d.totalOpen && d.assignedOpen + d.noRecruiter === d.totalOpen
  && PLANS.every(p => d.rows.reduce((a, r) => a + r.byPlan[p], 0) + d.noRecruiterRow.byPlan[p] === d.footer.byPlan[p]) && d.footer.open === d.totalOpen;

function Cell({ r, c, kind }: { r: WorkloadRow; c: WCol; kind: 'row' | 'none' | 'foot' }) {
  const t = useT(), { lang } = useLang();
  if (c === 'recruiter') return <span className="flex min-w-0 flex-wrap items-center gap-x-2" data-testid={`w-name`}>{kind === 'row' ? <span className="break-words font-medium" data-testid="w-recruiter">{r.recruiter}</span> : kind === 'none' ? <span className="break-words font-medium text-[#8a5a00]" data-testid="w-none">{t(LP3.wl.noRecruiter)}</span> : <b>{t(LP3.wl.total)}</b>}</span>;
  if (c === 'open') return <b className="tabular-nums" data-testid={`w-open`}>{nf(r.open, lang)}</b>;
  if (c === 'aging') return r.avgAging === null ? <span data-testid="w-aging" data-kind="insufficient" className="font-medium text-[#8a5a00]">{t(LP3.common.insufficient)}</span> : <span data-testid="w-aging" data-kind="days" data-agingn={r.agingN} className="tabular-nums">{t(LP3.common.avgDays(r.avgAging))}</span>;
  if (c === 'share') return <span data-testid="w-share" className="tabular-nums">{pct(r.share, lang)}</span>;
  return <span data-testid={`w-plan`} data-plan={c} className="tabular-nums">{nf(r.byPlan[c], lang)}</span>;
}
const colName = (t: ReturnType<typeof useT>, c: WCol) => c === 'recruiter' || c === 'open' || c === 'aging' || c === 'share' ? t(LP3.wl.cols[c]) : t(planLabel(c));

function DrillBtn({ r, onDrill }: { r: WorkloadRow; onDrill: (recruiter: string | null) => void }) {
  const t = useT(), label = r.recruiter ? t(LP3.wl.viewRecruiter(r.recruiter)) : t(LP3.wl.viewNone);
  return <button type="button" data-testid="w-drill" aria-label={label} title={label} disabled={r.open === 0} onClick={() => onDrill(r.recruiter)} className="inline-flex size-11 items-center justify-center rounded-md border border-input bg-white text-primary enabled:hover:bg-[var(--blue-l)] disabled:opacity-50 min-[1025px]:size-9"><Search className="size-4" aria-hidden="true" /></button>;
}

function Board({ d, onDrill }: { d: WorkloadData; onDrill: (recruiter: string | null) => void }) {
  const t = useT(), narrow = useNarrow(900), [sort, setSort] = useState<WSort | null>(null), rows = useMemo(() => sortWorkload(d.rows, sort), [d, sort]);
  const onSort = (c: WCol) => setSort(s => (s?.col === c ? { col: c, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { col: c, dir: c === 'recruiter' ? 'asc' : 'desc' }));
  const all: { r: WorkloadRow; kind: 'row' | 'none' | 'foot' }[] = [...rows.map(r => ({ r, kind: 'row' as const })), { r: d.noRecruiterRow, kind: 'none' }, { r: d.footer, kind: 'foot' }];
  if (narrow) return <>
    <label className="mb-2 flex items-center gap-2 text-[13px] text-muted-foreground">{t(LP3.wl.sortLabel)}<select data-testid="w-sort" className="min-h-11 min-w-0 max-w-full rounded-md border border-input bg-white px-2 text-sm" value={sort ? `${sort.col}:${sort.dir}` : ''} onChange={e => { const [col, dir] = e.target.value.split(':'); setSort(col ? { col: col as WCol, dir: dir as 'asc' | 'desc' } : null); }}><option value="">—</option>{WCOLS.flatMap(c => (['asc', 'desc'] as const).map(dr => <option key={c + dr} value={`${c}:${dr}`}>{colName(t, c)} {dr === 'asc' ? '↑' : '↓'}</option>))}</select></label>
    <ul data-testid="w-cards" data-view="cards" aria-label={t(LP3.wl.cardsLabel)} className="m-0 grid list-none grid-cols-1 gap-2 p-0">
      {all.map(({ r, kind }) => <li key={r.recruiter ?? kind} data-testid={kind === 'row' ? 'w-card' : kind === 'none' ? 'w-card-none' : 'w-card-foot'} data-open={r.open} className={cn('rounded-lg border p-3 text-sm', kind === 'foot' ? 'border-primary/50 bg-[var(--blue-l)]' : 'border-border bg-white')}>
        <p className="m-0 flex items-center justify-between gap-2 font-semibold"><Cell r={r} c="recruiter" kind={kind} />{kind !== 'foot' && <DrillBtn r={r} onDrill={onDrill} />}</p>
        <dl className="m-0 mt-1 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 text-[13px]">{WCOLS.filter(c => c !== 'recruiter').map(c => <div key={c} className="contents"><dt className="text-muted-foreground">{colName(t, c)}</dt><dd className="m-0 text-right"><Cell r={r} c={c} kind={kind} /></dd></div>)}</dl>
        {kind === 'none' && <p className="m-0 mt-1 text-xs text-muted-foreground">{t(LP3.wl.noRecruiterNote)}</p>}
      </li>)}
    </ul></>;
  return <div data-testid="w-scroll" data-view="table" tabIndex={0} role="region" aria-label={t(LP3.wl.tableLabel)} className="relative overflow-x-auto rounded-lg border border-border bg-white">
    <div role="table" data-testid="w-table" aria-label={t(LP3.wl.tableLabel)} aria-rowcount={all.length + 1} className="min-w-[1040px] text-sm">
      <div role="rowgroup"><div role="row" className="grid gap-x-3 border-b border-border bg-[var(--grey-l)] px-3 py-1" style={{ gridTemplateColumns: TEMPLATE }}>
        {WCOLS.map(c => { const on = sort?.col === c, Icon = !on ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown;
          return <div key={c} role="columnheader" aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} className="min-w-0"><button type="button" data-sort={c} aria-label={t(LP3.wl.sortBy(colName(t, c), on && sort.dir === 'asc' ? 'desc' : 'asc'))} onClick={() => onSort(c)} className="inline-flex min-h-9 items-center gap-1 rounded text-left text-[13px] font-semibold"><span className="break-words">{colName(t, c)}</span><Icon className="size-3.5 shrink-0" aria-hidden="true" /></button></div>; })}
        <div role="columnheader" className="min-w-0"><span className="sr-only">{t(LP3.wl.viewNone)}</span></div>
      </div></div>
      <div role="rowgroup">{all.map(({ r, kind }) => <div key={r.recruiter ?? kind} role="row" data-testid={kind === 'row' ? 'w-row' : kind === 'none' ? 'w-row-none' : 'w-row-foot'} data-open={r.open} className={cn('grid items-center gap-x-3 border-b border-border px-3 py-2 last:border-b-0', kind === 'foot' && 'bg-[var(--blue-l)] font-semibold')} style={{ gridTemplateColumns: TEMPLATE }}>
        {WCOLS.map(c => <div key={c} role="cell" className="min-w-0"><Cell r={r} c={c} kind={kind} />{c === 'recruiter' && kind === 'none' && <span className="block text-xs font-normal text-muted-foreground">{t(LP3.wl.noRecruiterNote)}</span>}</div>)}
        <div role="cell">{kind !== 'foot' && <DrillBtn r={r} onDrill={onDrill} />}</div></div>)}</div>
    </div></div>;
}

export function Workload({ slice, onDrill, onRetry }: { slice: PSlice<WorkloadData>; onDrill: (recruiter: string | null) => void; onRetry: () => void }) {
  const t = useT(), { lang } = useLang(), d = slice.data, ok = !!d && workloadReconciled(d);
  const badges = { stock: true, unit: 'records' as const }, st = slice.state;
  const avgState = st === 'ok' && d && d.avgOpenPerRecruiter === null ? 'insufficient' : st;
  return <section aria-labelledby="sec-wl" data-testid="section-workload" className="mb-5">
    <div className="mb-2 border-b border-border pb-1.5"><h2 id="sec-wl" className="m-0 text-lg font-bold leading-tight text-[var(--navy)]">{t(LP3.wl.title)}</h2><p className="m-0 text-[13px] text-muted-foreground">{t(LP3.wl.sub)}</p></div>
    <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
      <DataCard id="w-recruiters" tall accent="#306FC7" def={LP3.wl.defRecruiters} title={t(LP3.wl.kpiRecruiters)} state={st} onRetry={onRetry} badges={{ stock: true }}>
        {d && <><Big testid="v-w-recruiters">{nf(d.totalRecruiters, lang)}</Big><Sub><span data-testid="grain-recruiters">{t(LP3.common.grain)}: {t(LP3.common.recruitersGrain)}</span></Sub></>}</DataCard>
      <DataCard id="w-open" tall highlight accent="#306FC7" def={LP3.wl.defOpen} title={t(LP3.wl.kpiOpen)} state={st} onRetry={onRetry} badges={badges}>
        {d && <><Big testid="v-w-open" unit={t(L.unit.rec)}>{nf(d.totalOpen, lang)}</Big><Sub><span data-testid="w-open-basis" data-assigned={d.assignedOpen} data-none={d.noRecruiter}>{t(LP3.wl.openBasis(d.assignedOpen, d.noRecruiter))}</span></Sub><Sub><span data-testid="grain-open">{t(LP3.common.grain)}: {t(LP3.common.recordsGrain)}</span></Sub></>}</DataCard>
      <DataCard id="w-avg" tall accent="#306FC7" def={LP3.wl.defAvg} title={t(LP3.wl.kpiAvg)} state={avgState} onRetry={onRetry} badges={badges}>
        {d && d.avgOpenPerRecruiter !== null && <><Big testid="v-w-avg" unit={t(L.unit.rec)}>{nf(d.avgOpenPerRecruiter, lang)}</Big><Sub><span data-testid="w-avg-basis" data-num={d.assignedOpen} data-den={d.totalRecruiters}>{t(LP3.wl.avgBasis(d.assignedOpen, d.totalRecruiters))}</span></Sub><Sub><span data-testid="grain-avg">{t(LP3.common.grain)}: {t(LP3.common.recordsGrain)}</span></Sub></>}
        {d && d.avgOpenPerRecruiter === null && <p data-testid="w-avg-none" className="m-0 text-[13px] text-muted-foreground">{t(LP3.wl.avgNone)}</p>}</DataCard>
    </div>
    <DataCard id="w-board" accent="#306FC7" title={t(LP3.wl.boardTitle)} state={st} onRetry={onRetry} badges={badges}>
      {d && <>
        <p data-testid="w-recon" data-ok={ok} role="status" className={cn('m-0 mb-2 inline-flex items-center gap-1 text-sm font-semibold', ok ? 'text-[#2d7470]' : 'text-[#DA3832]')}>{ok ? <CheckCircle2 className="size-4" aria-hidden="true" /> : <AlertTriangle className="size-4" aria-hidden="true" />}{ok ? t(LP3.wl.reconOk(d.totalOpen)) : t(LP3.wl.reconBad(d.rows.reduce((a, r) => a + r.open, 0) + d.noRecruiterRow.open - d.totalOpen))}</p>
        <Sub>{t(LP3.wl.holdNoPlanNote(t(planLabel('Hold')), t(planLabel('No Plan'))))}</Sub><Sub>{t(LP3.wl.agingBasis)}</Sub>
        <div className="mt-2"><Board d={d} onDrill={onDrill} /></div></>}
    </DataCard>
  </section>;
}
