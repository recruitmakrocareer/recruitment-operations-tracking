// Workload page: open positions and their average age per Recruiter, as a sortable table (DataGrid = TanStack Table). The numbers come straight from /api/kpi
// (`workload`, averages computed on the server); sorting here only reorders them. A Recruiter name opens the list with the same filters.
// AREA_HR only sees the work inside their own scope, so the page says so (it is not a Recruiter's full workload).
import { useState } from 'react';
import { DataGrid, type GridColumn } from '@/components/DataGrid';
import { EmptyState } from '@/components/EmptyState';
import { Unlisted } from '@/components/Unlisted';
import { KPI, T, biParts } from '@/labels';
import { DashGate } from '../DashGate';
import { useDash } from '../DashContext';

const NONE = '__none__'; // the value /api/vacancies reads as "no Recruiter"
interface WlRow { recruiter: string | null; open: number; avg_aging: number | null; aging_n: number; unlisted?: boolean }
type WlSort = { key: string; dir: 'asc' | 'desc' };
const GET: Record<string, (r: WlRow) => string | number | null> = { recruiter: r => r.recruiter, open: r => r.open, avg: r => r.avg_aging, cycles: r => r.aging_n };
/** reorder only: empty values (no recruiter / no average) stay last whatever the direction */
export function sortWorkload(rows: WlRow[], s: WlSort): WlRow[] {
  const get = GET[s.key]; if (!get) return rows; const dir = s.dir === 'desc' ? -1 : 1;
  return [...rows].sort((a, b) => { const x = get(a), y = get(b); if (x === null && y === null) return 0; if (x === null) return 1; if (y === null) return -1;
    return dir * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'th', { numeric: true })); });
}

export function WorkloadPage() {
  const d = useDash(); const scope = biParts(KPI.workloadScope); const title = biParts(KPI.workloadTitle); const W = T.dash.workload;
  const [sort, setSort] = useState<WlSort>({ key: 'open', dir: 'desc' });
  const toggle = (key: string) => setSort(s => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'recruiter' ? 'asc' : 'desc' }));
  return <DashGate>{({ kpi }) => {
    const rows = ((kpi.workload ?? []) as WlRow[]).map(w => ({ ...w, aging_n: w.aging_n ?? 0 }));
    const cols: GridColumn<WlRow>[] = [
      { id: 'recruiter', header: T.grid.recruiter.head, tip: T.grid.recruiter.tip, sortKey: 'recruiter', width: '44%', cell: r => <><button type="button" className="inline-flex min-h-6 cursor-pointer items-center border-0 bg-transparent p-0 text-left font-normal text-inherit underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40" title={T.common.clickToOpen}
        onClick={() => d.drill(new URLSearchParams({ open: '1', recruiter: r.recruiter ?? NONE }).toString())}>{r.recruiter ?? T.dash.noRecruiterBar}</button>{r.unlisted && <Unlisted />}</>  },
      { id: 'open', header: W.colOpen, sortKey: 'open', align: 'right', width: '20%', cell: r => r.open },
      { id: 'avg', header: W.colAvg, sortKey: 'avg', align: 'right', width: '18%', cell: r => (r.avg_aging === null ? <span title={W.none}>-</span> : r.avg_aging) },
      { id: 'cycles', header: W.colCycles, sortKey: 'cycles', align: 'right', width: '18%', cell: r => r.aging_n },
    ];
    return <>
      {d.me.role === 'AREA_HR' && <p role="note" data-testid="workload-scope" title={scope.sub} className="m-0 mb-3 rounded-md border border-dashed border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">{scope.main}</p>}
      <div data-testid="workload-page">
        <h3 className="mb-2 text-sm font-semibold" title={title.sub}>{title.main}</h3>
        {rows.length === 0 ? <EmptyState kind="empty" message={biParts(KPI.workloadEmpty).main} className="min-h-0 py-4" />
          : <DataGrid label={W.label} rows={sortWorkload(rows, sort)} getKey={r => r.recruiter ?? NONE} sort={sort} onSort={toggle} columns={cols} />}
      </div>
    </>;
  }}</DashGate>;
}
