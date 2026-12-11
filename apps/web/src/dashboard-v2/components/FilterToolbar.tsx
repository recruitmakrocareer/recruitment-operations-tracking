// Global filter toolbar: one compact row (Region · Store combobox · Department) + active-filter chips + Clear filters. Not sticky (decision recorded in report).
import { X } from 'lucide-react';
import { useT } from '../ctx';
import { L } from '../labels';
import type { Filters } from '../types';
import { StoreCombobox, type StoreOpt } from './StoreCombobox';

const selectCls = 'min-h-9 min-w-0 max-w-full rounded-md border border-input bg-white px-2 text-sm max-lg:min-h-11';

export function FilterToolbar({ filters, regions, stores, departments, onChange, onClear }: { filters: Filters; regions: string[]; stores: StoreOpt[]; departments: string[]; onChange: (p: Partial<Filters>) => void; onClear: () => void }) {
  const t = useT(), has = !!(filters.region || filters.store || filters.department);
  const store = stores.find(s => s.code === filters.store);
  const chips = [filters.region && { k: 'region' as const, label: `${t(L.filters.region)}: ${filters.region}` }, filters.store && { k: 'store' as const, label: `${t(L.filters.store)}: ${store ? `${store.code} · ${store.name}` : filters.store}` }, filters.department && { k: 'department' as const, label: `${t(L.filters.department)}: ${filters.department}` }].filter(Boolean) as { k: keyof Filters; label: string }[];
  const lab = 'flex min-w-0 max-w-full flex-1 items-center gap-2 text-[13px] text-muted-foreground max-sm:basis-full sm:flex-none';
  return <div data-testid="global-filters" role="group" aria-label={t(L.filters.label)}>
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <label className={lab}><span>{t(L.filters.region)}</span>
        <select data-testid="f-region" className={`${selectCls} flex-1 sm:flex-none`} value={filters.region} onChange={e => onChange({ region: e.target.value })}><option value="">{t(L.filters.allRegions)}</option>{regions.map(r => <option key={r} value={r}>{r}</option>)}</select></label>
      <div className={lab}><label htmlFor="v2-f-store">{t(L.filters.store)}</label><StoreCombobox inputId="v2-f-store" stores={stores} value={filters.store} onChange={c => onChange({ store: c })} /></div>
      <label className={lab}><span>{t(L.filters.department)}</span>
        <select data-testid="f-department" className={`${selectCls} flex-1 sm:flex-none`} value={filters.department} onChange={e => onChange({ department: e.target.value })}><option value="">{t(L.filters.allDepartments)}</option>{departments.map(d => <option key={d} value={d}>{d}</option>)}</select></label>
      {has && <button type="button" data-testid="f-clear" onClick={onClear} className="min-h-9 rounded-md px-2 text-sm font-medium text-primary underline max-lg:min-h-11">{t(L.filters.clear)}</button>}
    </div>
    {chips.length > 0 && <ul data-testid="filter-chips" aria-label={t(L.fx.active)} className="m-0 mt-2 flex list-none flex-wrap gap-2 p-0">
      {chips.map(c => <li key={c.k} data-chip={c.k} className="inline-flex items-center gap-1 rounded-full border border-[var(--blue)]/40 bg-[var(--blue-l)] py-0.5 pl-3 pr-1 text-[13px] text-[var(--blue-d)]"><span className="break-words">{c.label}</span>
        <button type="button" data-chip-remove={c.k} aria-label={t(L.fx.clearOne(c.label))} onClick={() => onChange({ [c.k]: '' } as Partial<Filters>)} className="inline-flex size-7 items-center justify-center rounded-full hover:bg-white max-lg:size-11"><X className="size-3.5" aria-hidden="true" /></button></li>)}
    </ul>}
  </div>;
}
