// V2-P4 record table: ARIA table (div + roles; legacy CSS styles bare <table>) on desktop, cards at <= 900px. Same entries, same fields.
// One entry per record. The only interactive element of an entry is its "view record" button (>= 44px at <= 1024px); the entry itself is not a click target, so keyboard and pointer reach the same action.
import type { ReactNode } from 'react';
import { Search } from 'lucide-react';

export interface P4Col<R> { id: string; head: string; cell: (r: R) => ReactNode }
export function P4Table<R extends { id: string }>({ testid, label, cols, template, rows, narrow, onOpen, viewLabel, minWidth = 960 }: { testid: string; label: string; cols: P4Col<R>[]; template: string; rows: R[]; narrow: boolean; onOpen: (r: R) => void; viewLabel: (r: R) => string; minWidth?: number }) {
  const btn = (r: R) => <button type="button" data-testid={`${testid}-open`} aria-label={viewLabel(r)} title={viewLabel(r)} onClick={() => onOpen(r)} className="inline-flex size-11 items-center justify-center rounded-md border border-input bg-white text-primary hover:bg-[var(--blue-l)] min-[1025px]:size-9"><Search className="size-4" aria-hidden="true" /></button>;
  if (narrow) return <ul data-testid={`${testid}-cards`} data-view="cards" aria-label={label} className="m-0 grid list-none grid-cols-1 gap-2 p-0">
    {rows.map(r => <li key={r.id} data-testid={`${testid}-card`} data-id={r.id} className="rounded-lg border border-border bg-white p-3 text-sm">
      <div className="flex items-start justify-between gap-2"><div className="min-w-0 font-semibold">{cols[0].cell(r)}</div>{btn(r)}</div>
      <dl className="m-0 mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-[13px]">{cols.slice(1).map(c => <div key={c.id} className="contents"><dt className="text-muted-foreground">{c.head}</dt><dd className="m-0 min-w-0 break-words">{c.cell(r)}</dd></div>)}</dl></li>)}
  </ul>;
  return <div data-testid={`${testid}-scroll`} data-view="table" tabIndex={0} role="region" aria-label={label} className="relative overflow-x-auto rounded-lg border border-border bg-white">
    <div role="table" data-testid={`${testid}-table`} aria-label={label} aria-rowcount={rows.length + 1} style={{ minWidth }} className="text-sm">
      <div role="rowgroup"><div role="row" className="grid items-center gap-x-3 border-b border-border bg-[var(--grey-l)] px-3 py-1.5" style={{ gridTemplateColumns: template }}>
        {cols.map(c => <div key={c.id} role="columnheader" className="min-w-0 break-words text-[13px] font-semibold">{c.head}</div>)}<div role="columnheader" aria-hidden="true" />
      </div></div>
      <div role="rowgroup">{rows.map(r => <div key={r.id} role="row" data-testid={`${testid}-row`} data-id={r.id} className="grid items-start gap-x-3 border-b border-border px-3 py-2 last:border-b-0" style={{ gridTemplateColumns: template }}>
        {cols.map(c => <div key={c.id} role="cell" className="min-w-0 break-words">{c.cell(r)}</div>)}<div role="cell">{btn(r)}</div></div>)}</div>
    </div></div>;
}
