// Column header for DataGrid. Visual + a11y pattern adapted from ReUI data-grid-column-header (MIT, © 2025 Keenthemes Inc):
// a ghost button with a direction icon; native <button> gives Enter/Space; aria-sort lives on the <th>. Sorting itself stays
// outside (URL / API), so this only reports the click. Pinning / moving / hiding / filter menu from the original are not used.
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export type SortDir = 'asc' | 'desc';
export function ariaSort(on: boolean, dir: SortDir): 'ascending' | 'descending' | 'none' { return on ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'; }

export function DataGridColumnHeader({ title, sortable, active, dir, onSort, className }: {
  title: string; sortable: boolean; active: boolean; dir: SortDir; onSort?: () => void; className?: string;
}) {
  if (!sortable) return <span className={cn('inline-flex h-6 items-center text-[0.8125rem] font-semibold', className)}>{title}</span>;
  const Icon = active ? (dir === 'asc' ? ArrowUp : ArrowDown) : ChevronsUpDown;
  return <button type="button" onClick={onSort} data-active={active || undefined}
    className={cn('inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-transparent px-2 -mx-2 font-[inherit] text-[0.8125rem] font-semibold text-inherit',
      'hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring data-[active]:text-foreground', className)}>
    {title}<Icon aria-hidden="true" className={cn('size-3.5 shrink-0', active ? 'opacity-100' : 'opacity-60')} />
  </button>;
}
