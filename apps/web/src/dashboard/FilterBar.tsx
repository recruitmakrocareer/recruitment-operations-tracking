// Dashboard filter bar (C2b): Region / Store / Department chosen from the user's own lookups (never typed), shown as removable chips, with a clear button.
// Reuses FilterToolbar (shadcn-style toolbar already used by the list). On small screens the bar folds into an open / close panel.
import { useId, useState } from 'react';
import { ChevronDown, ChevronUp, SlidersHorizontal } from 'lucide-react';
import { FilterToolbar, type FilterChip, type FilterField } from '@/components/FilterToolbar';
import { T, isThaiView } from '@/labels';
import { EMPTY_DASH_FILTERS, FILTER_KEYS, NONE_REGION, countDashFilters, type DashFilters, type FilterKey } from './filters';

export interface FilterBarOptions { regions: string[]; stores: { code: string; name: string }[]; departments: string[] }

export function FilterBar({ value, options, onChange }: { value: DashFilters; options: FilterBarOptions; onChange: (f: DashFilters) => void }) {
  const [open, setOpen] = useState(false); const panel = useId();
  const F = T.dash.fbar; const n = countDashFilters(value);
  // a store name is Thai data: the English reader gets the code (the name stays one hover away), the Thai reader gets both
  const storeLabel = (s: { code: string; name: string }) => (isThaiView() ? `${s.code} ${s.name}` : s.code);
  const fields: FilterField[] = [
    { id: 'region', label: F.region, options: [...options.regions.map(r => ({ value: r, label: r })), { value: NONE_REGION, label: F.noRegion }] },
    { id: 'store', label: F.store, options: options.stores.map(s => ({ value: s.code, label: storeLabel(s) })) },
    { id: 'department', label: F.department, options: options.departments.map(d => ({ value: d, label: d })) },
  ];
  const chips: FilterChip[] = FILTER_KEYS.filter(k => value[k]).map(k => {
    const fd = fields.find(x => x.id === k)!; return { id: k, label: fd.label, value: fd.options.find(o => o.value === value[k])?.label ?? value[k] };
  });
  return <div data-testid="dash-filters" className="mb-3">
    <button type="button" data-testid="dash-filters-toggle" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(o => !o)}
      className="mb-2 inline-flex h-9 w-full items-center justify-between gap-2 rounded-md border border-primary bg-card px-3 text-sm font-semibold text-primary hover:bg-secondary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring md:hidden">
      <span className="inline-flex items-center gap-2"><SlidersHorizontal className="size-4" aria-hidden="true" />{open ? F.hide : F.show(n)}</span>
      {open ? <ChevronUp className="size-4" aria-hidden="true" /> : <ChevronDown className="size-4" aria-hidden="true" />}
    </button>
    <div id={panel} className={open ? '' : 'hidden md:block'}>
      <FilterToolbar label={F.group} filters={chips} onRemove={id => onChange({ ...value, [id as FilterKey]: '' })} onClearAll={() => onChange({ ...EMPTY_DASH_FILTERS })}
        count={<span className="text-xs">{F.scopeNote}</span>}
        addFilter={{ fields, onAdd: (_c, field, v) => onChange({ ...value, [field.id as FilterKey]: v }), align: 'start' }} />
    </div>
  </div>;
}
