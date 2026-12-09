// Data grid for the position list. TanStack Table (v8, MIT) builds the header/cell model; TanStack Virtual (MIT) renders only the visible rows
// once the list is long (ADMIN can open ~2,900). Sorting and filtering stay outside (URL / API), so the grid never changes which rows exist.
// Pattern reference: shadcn/ui "Data Table" https://ui.shadcn.com/docs/components/data-table
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table';
import { useWindowVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface GridColumn<T> {
  id: string;
  header: string;          // column title (also the label shown on a mobile card)
  label?: string;          // label on the mobile card when it differs from the header
  sortKey?: string;        // present = clickable header
  cell: (row: T) => ReactNode;
  cellProps?: (row: T) => { onClick?: (e: React.MouseEvent) => void; title?: string };
}
export const VIRTUALIZE_FROM = 120; // below this many rows everything is rendered (plain table)
const EST = 64;

export function DataGrid<T>({ rows, columns, getKey, rowClass, onRowClick, sort, onSort, label }: {
  rows: T[]; columns: GridColumn<T>[]; getKey: (r: T) => string; rowClass?: (r: T) => string; onRowClick?: (r: T) => void;
  sort: { key: string; dir: 'asc' | 'desc' }; onSort: (key: string) => void; label: string;
}) {
  const defs: ColumnDef<T>[] = columns.map(c => ({ id: c.id, header: c.header, cell: ctx => c.cell(ctx.row.original) }));
  const table = useReactTable({ data: rows, columns: defs, getCoreRowModel: getCoreRowModel(), manualSorting: true, getRowId: r => getKey(r) });
  const model = table.getRowModel().rows;
  const virtual = model.length >= VIRTUALIZE_FROM;
  const wrap = useRef<HTMLDivElement>(null);
  const [margin, setMargin] = useState(0);
  useLayoutEffect(() => { if (virtual && wrap.current) setMargin(wrap.current.getBoundingClientRect().top + window.scrollY); }, [virtual, rows.length]);
  const v = useWindowVirtualizer({
    count: virtual ? model.length : 0, estimateSize: () => EST, overscan: 10, scrollMargin: margin,
    // a mobile card has a CSS margin: include it, otherwise the spacer rows drift
    measureElement: el => { const cs = getComputedStyle(el); return el.getBoundingClientRect().height + parseFloat(cs.marginTop) + parseFloat(cs.marginBottom); },
  });
  const items = virtual ? v.getVirtualItems() : model.map((_, i) => ({ index: i, start: 0, end: 0 }));
  const padTop = virtual && items.length ? items[0].start - margin : 0;
  const padBottom = virtual && items.length ? v.getTotalSize() - items[items.length - 1].end : 0;
  const hdr = table.getHeaderGroups()[0].headers;

  return <div className="tablewrap" ref={wrap}>
    <table className="dt" aria-label={label} aria-rowcount={model.length}>
      <thead><tr>{hdr.map((h, i) => {
        const c = columns[i]; const on = c.sortKey && sort.key === c.sortKey;
        return <th key={h.id} className={c.sortKey ? 'sortable' : undefined} aria-sort={c.sortKey ? (on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none') : undefined}
          onClick={c.sortKey ? () => onSort(c.sortKey!) : undefined}>
          {c.sortKey ? <span className="thbtn">{c.header}{on ? (sort.dir === 'asc' ? <ArrowUp aria-hidden="true" /> : <ArrowDown aria-hidden="true" />) : <ChevronsUpDown className="idle" aria-hidden="true" />}</span> : c.header}
        </th>; })}</tr></thead>
      <tbody>
        {padTop > 0 && <tr className="vspace" aria-hidden="true"><td colSpan={columns.length} style={{ height: padTop }} /></tr>}
        {items.map(it => {
          const row = model[it.index]; const r = row.original;
          return <tr key={row.id} data-index={it.index} ref={virtual ? v.measureElement : undefined} className={cn('row', rowClass?.(r))} onClick={onRowClick ? () => onRowClick(r) : undefined}>
            {row.getVisibleCells().map((cell, i) => { const c = columns[i]; const p = c.cellProps?.(r);
              return <td key={cell.id} data-label={c.label ?? c.header} title={p?.title} onClick={p?.onClick}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>; })}
          </tr>; })}
        {padBottom > 0 && <tr className="vspace" aria-hidden="true"><td colSpan={columns.length} style={{ height: padBottom }} /></tr>}
      </tbody>
    </table>
  </div>;
}
