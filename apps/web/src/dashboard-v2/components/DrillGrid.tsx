// Drill Down data grid: ARIA table (div + roles; legacy CSS styles bare <table>) on desktop, cards at <= 900px. Same rows, same fields.
// Full store name is always rendered in full (wraps, never truncated), so mouse, keyboard and screen readers all reach it.
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { useT } from '../ctx';
import { LP2, planLabel, STAGE } from '../labelsP2';
import { STAGE_MODE, type DrillRow, type IntStage } from '../pipelineTypes';

export type SortCol = 'storeCode' | 'store' | 'region' | 'department' | 'position' | 'plan' | 'stage' | 'recruiter' | 'aging' | 'opened';
export const COLS: SortCol[] = ['storeCode', 'store', 'region', 'department', 'position', 'plan', 'stage', 'recruiter', 'aging', 'opened'];
export interface Sort { col: SortCol; dir: 'asc' | 'desc' }
const TEMPLATE = '72px minmax(120px,1fr) minmax(120px,1fr) minmax(100px,0.9fr) minmax(100px,0.9fr) minmax(100px,0.9fr) minmax(110px,0.9fr) minmax(90px,0.8fr) minmax(90px,0.8fr) 92px';

function usePlanLabel() { const t = useT(); return (p: DrillRow['plan']) => t(planLabel(p)); }
function Cell({ r, c }: { r: DrillRow; c: SortCol }) {
  const t = useT(), plan = usePlanLabel(), internal = r.plan === 'Internal Promote' || r.plan === 'Internal Transfer';
  switch (c) {
    case 'storeCode': return r.storeCode ? <span data-testid="c-code" className="tabular-nums">{r.storeCode}</span> : <span data-testid="c-code" data-missing="1" className="text-muted-foreground">{t(LP2.drill.missingCode)}</span>;
    case 'store': return <span data-testid="c-store" className="break-words">{r.storeName}</span>;
    case 'region': return <span className="break-words">{r.group} · {r.subregion}</span>;
    case 'department': return <span className="break-words">{r.department}</span>;
    case 'position': return <span className="break-words">{r.position}</span>;
    case 'plan': return <span>{plan(r.plan)}</span>;
    case 'stage': return r.stage ? <span className="flex flex-wrap items-center gap-1"><span>{t(STAGE[r.stage])}</span>{internal && <Badge variant={STAGE_MODE[r.stage as IntStage] === 'auto' ? 'primary-light' : 'secondary'} size="sm" className="text-xs">{t(STAGE_MODE[r.stage as IntStage] === 'auto' ? LP2.pipe.auto : LP2.pipe.manual)}</Badge>}</span> : <span className="text-muted-foreground">—</span>;
    case 'recruiter': return r.recruiter ? <span data-testid="c-recruiter" className="break-words">{r.recruiter}</span> : r.plan === 'Hold' || r.plan === 'No Plan' ? <span className="text-muted-foreground">—</span> : <span data-testid="c-recruiter" data-none="1" className="font-medium text-[#8a5a00]">{t(LP2.drill.none)}</span>;
    case 'aging': return r.agingDays === null ? (r.stage || r.legacy ? <span data-testid="c-aging" data-kind="insufficient" className="font-medium text-[#8a5a00]">{t(LP2.drill.insufficient)}</span> : <span className="text-muted-foreground">—</span>) : <span data-testid="c-aging" data-kind="days" className="tabular-nums">{t(LP2.drill.days(r.agingDays))}</span>;
    case 'opened': return <span className="tabular-nums">{r.openedOn}</span>;
  }
}

export function DrillGrid({ rows, sort, onSort, narrow }: { rows: DrillRow[]; sort: Sort | null; onSort: (c: SortCol) => void; narrow: boolean }) {
  const t = useT(), colName = (c: SortCol) => t(LP2.drill.cols[c]);
  if (narrow) return <ul data-testid="drill-cards" data-view="cards" aria-label={t(LP2.drill.cardsLabel)} className="m-0 grid list-none grid-cols-1 gap-2 p-0">
    {rows.map(r => <li key={r.id} data-testid="drill-card" data-id={r.id} className="rounded-lg border border-border bg-white p-3 text-sm">
      <p className="m-0 flex flex-wrap items-baseline gap-x-2 font-semibold"><Cell r={r} c="storeCode" /><Cell r={r} c="store" /></p>
      <dl className="m-0 mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-[13px]">
        {COLS.filter(c => c !== 'storeCode' && c !== 'store').map(c => <div key={c} className="contents"><dt className="text-muted-foreground">{colName(c)}</dt><dd className="m-0"><Cell r={r} c={c} /></dd></div>)}
      </dl></li>)}
  </ul>;
  return <div data-testid="drill-scroll" data-view="table" tabIndex={0} role="region" aria-label={t(LP2.drill.gridLabel)} className="overflow-x-auto rounded-lg border border-border bg-white">
    <div role="table" data-testid="drill-table" aria-label={t(LP2.drill.gridLabel)} aria-rowcount={rows.length + 1} className="min-w-[960px] text-sm">
      <div role="rowgroup"><div role="row" className="grid gap-x-3 border-b border-border bg-[var(--grey-l)] px-3 py-1" style={{ gridTemplateColumns: TEMPLATE }}>
        {COLS.map(c => { const on = sort?.col === c, Icon = !on ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown;
          return <div key={c} role="columnheader" aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} className="min-w-0">
            <button type="button" data-sort={c} aria-label={t(LP2.drill.sortBy(colName(c), on && sort.dir === 'asc' ? 'desc' : 'asc'))} onClick={() => onSort(c)} className="inline-flex min-h-9 items-center gap-1 rounded text-left text-[13px] font-semibold"><span className="break-words">{colName(c)}</span><Icon className="size-3.5 shrink-0" aria-hidden="true" /></button></div>; })}
      </div></div>
      <div role="rowgroup">{rows.map(r => <div key={r.id} role="row" data-testid="drill-row" data-id={r.id} className="grid items-start gap-x-3 border-b border-border px-3 py-2 last:border-b-0" style={{ gridTemplateColumns: TEMPLATE }}>
        {COLS.map(c => <div key={c} role="cell" className="min-w-0"><Cell r={r} c={c} /></div>)}</div>)}</div>
    </div></div>;
}
