// Data grid for the position list. TanStack Table (v8, MIT) builds the header/cell model; TanStack Virtual (MIT) renders only the visible rows
// once the list is long (ADMIN can open ~2,900). Sorting and filtering stay outside (URL / API), so the grid never changes which rows exist.
// Header button, row/cell look, skeleton and empty row follow ReUI data-grid (MIT) - see docs/ui-components.md.
// Pattern reference: shadcn/ui "Data Table" https://ui.shadcn.com/docs/components/data-table
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table';
import { useWindowVirtualizer } from '@tanstack/react-virtual';
import { DataGridColumnHeader, ariaSort } from './DataGridColumnHeader';
import { cn } from '@/lib/utils';

export interface GridColumn<T> {
  id: string;
  header: string;          // column title (also the label shown on a mobile card)
  label?: string;          // label on the mobile card when it differs from the header
  sortKey?: string;        // present = clickable header
  width?: string;          // desktop column width (% of table); table-layout is fixed so long text can ellipsize
  align?: 'right';         // numeric columns: right aligned (tabular-nums is on for the whole grid)
  tip?: string;            // tooltip on the header (full / English name)
  cell: (row: T) => ReactNode;
  cellProps?: (row: T) => { onClick?: (e: React.MouseEvent) => void; title?: string };
}
export const VIRTUALIZE_FROM = 120; // below this many rows everything is rendered (plain table)
const EST_ROW = 52, EST_CARD = 360; // first guess only; every row is measured, so spacers stay exact

export function DataGrid<T>({ rows, columns, getKey, rowClass, onRowClick, sort, onSort, label, empty }: {
  rows: T[]; columns: GridColumn<T>[]; getKey: (r: T) => string; rowClass?: (r: T) => string; onRowClick?: (r: T) => void;
  sort: { key: string; dir: 'asc' | 'desc' }; onSort: (key: string) => void; label: string;
  empty?: ReactNode; // shown inside the table (header stays) when there are no rows
}) {
  const defs: ColumnDef<T>[] = columns.map(c => ({ id: c.id, header: c.header, cell: ctx => c.cell(ctx.row.original) }));
  const table = useReactTable({ data: rows, columns: defs, getCoreRowModel: getCoreRowModel(), manualSorting: true, getRowId: r => getKey(r) });
  const model = table.getRowModel().rows;
  const virtual = model.length >= VIRTUALIZE_FROM;
  const wrap = useRef<HTMLDivElement>(null);
  const [margin, setMargin] = useState(0);
  useLayoutEffect(() => { if (virtual && wrap.current) setMargin(wrap.current.getBoundingClientRect().top + window.scrollY); }, [virtual, rows.length]);
  const v = useWindowVirtualizer({
    count: virtual ? model.length : 0, estimateSize: () => (window.matchMedia('(max-width:900px)').matches ? EST_CARD : EST_ROW), overscan: 10, scrollMargin: margin,
    // a mobile card has a CSS margin: include it, otherwise the spacer rows drift
    measureElement: el => { const cs = getComputedStyle(el); return el.getBoundingClientRect().height + parseFloat(cs.marginTop) + parseFloat(cs.marginBottom); },
  });
  const items = virtual ? v.getVirtualItems() : model.map((_, i) => ({ index: i, start: 0, end: 0 }));
  const padTop = virtual && items.length ? items[0].start - margin : 0;
  const padBottom = virtual && items.length ? v.getTotalSize() - items[items.length - 1].end : 0;
  const hdr = table.getHeaderGroups()[0].headers;

  return <div className="tablewrap" ref={wrap}>
    <table className="dt" aria-label={label} aria-rowcount={model.length}>
      <colgroup>{columns.map(c => <col key={c.id} style={c.width ? { width: c.width } : undefined} />)}</colgroup>
      <thead><tr>{hdr.map((h, i) => {
        const c = columns[i]; const on = c.sortKey && sort.key === c.sortKey;
        return <th key={h.id} scope="col" className={cn(c.sortKey && 'sortable', c.align === 'right' && 'num')} aria-sort={c.sortKey ? ariaSort(!!on, sort.dir) : undefined}>
          <DataGridColumnHeader title={c.header} tip={c.tip} sortable={!!c.sortKey} active={!!on} dir={sort.dir} onSort={() => onSort(c.sortKey!)} />
        </th>; })}</tr></thead>
      <tbody>
        {model.length === 0 && empty && <tr className="emptyrow"><td colSpan={columns.length}>{empty}</td></tr>}
        {padTop > 0 && <tr className="vspace" aria-hidden="true"><td colSpan={columns.length} style={{ height: padTop }} /></tr>}
        {items.map(it => {
          const row = model[it.index]; const r = row.original;
          return <tr key={row.id} data-index={it.index} ref={virtual ? v.measureElement : undefined} className={cn('row', rowClass?.(r))} onClick={onRowClick ? () => onRowClick(r) : undefined}>
            {row.getVisibleCells().map((cell, i) => { const c = columns[i]; const p = c.cellProps?.(r);
              return <td key={cell.id} className={c.align === 'right' ? 'num' : undefined} data-label={c.label ?? c.header} title={p?.title} onClick={p?.onClick}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>; })}
          </tr>; })}
        {padBottom > 0 && <tr className="vspace" aria-hidden="true"><td colSpan={columns.length} style={{ height: padBottom }} /></tr>}
      </tbody>
    </table>
  </div>;
}
