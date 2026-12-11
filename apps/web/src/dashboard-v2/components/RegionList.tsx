// Open by Region. Default = Subregion view (composite identity regional_group + subregion). Toggle = Regional Group. Counts derive from data.
// Rev03: sort toggle (Count / Name), compact rows (name | bar | value), group label for colliding subregion names, full name never truncated.
import { useState } from 'react';
import { byGroup, collidingSubregions } from '../compute';
import type { RegionCount } from '../types';
import { L } from '../labels';
import { cn } from '@/lib/utils';
import { nf, pct, useLang, useT } from '../ctx';

export function RegionList({ rows, open }: { rows: RegionCount[]; open: number }) {
  const t = useT(), { lang } = useLang(); const [view, setView] = useState<'subregion' | 'group'>('subregion'), [sort, setSort] = useState<'count' | 'name'>('count');
  const colliding = collidingSubregions(rows);
  const raw = view === 'subregion' ? rows.map(r => ({ key: `${r.group}|${r.subregion}`, label: r.subregion, group: r.group, sub: colliding.has(r.subregion) ? t(L.region.groupOf(r.group)) : '', count: r.count }))
    : byGroup(rows).map(g => ({ key: g.group, label: g.group, group: g.group, sub: '', count: g.count }));
  const items = [...raw].sort((a, b) => sort === 'count' ? b.count - a.count || a.label.localeCompare(b.label) || a.group.localeCompare(b.group) : a.label.localeCompare(b.label) || a.group.localeCompare(b.group));
  const gmax = Math.max(1, ...items.map(i => i.count));
  const seg = 'inline-flex min-h-8 items-center rounded px-2.5 text-[13px] font-medium max-lg:min-h-11';
  const on = 'bg-primary text-primary-foreground', off = 'text-foreground hover:bg-[var(--blue-l)]';
  return <div data-testid="region-list" data-view={view} data-sort={sort}>
    <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2">
      <div role="group" aria-label={t(L.region.view)} className="inline-flex rounded-md border border-input bg-white p-0.5">
        {(['subregion', 'group'] as const).map(v => <button key={v} type="button" aria-pressed={view === v} data-view-btn={v} onClick={() => setView(v)} className={cn(seg, view === v ? on : off)}>{t(v === 'subregion' ? L.region.subregion : L.region.group)}</button>)}
      </div>
      <div role="group" aria-label={t(L.sort.label)} className="inline-flex items-center gap-1 text-[13px] text-muted-foreground">{t(L.sort.label)}
        <span className="inline-flex rounded-md border border-input bg-white p-0.5">{(['count', 'name'] as const).map(k => <button key={k} type="button" aria-pressed={sort === k} data-sort-btn={k} onClick={() => setSort(k)} className={cn(seg, sort === k ? on : off)}>{t(L.sort[k])}</button>)}</span></div>
    </div>
    <ul className="m-0 grid list-none grid-cols-1 gap-x-8 p-0 min-[1024px]:grid-cols-2 min-[1360px]:grid-cols-3" aria-label={t(L.cards.byRegion)}>
      {items.map(i => { const full = `${i.label}${i.sub ? ` (${i.sub})` : ''}: ${nf(i.count, lang)} · ${t(L.share(pct(open ? i.count / open : 0, lang)))}`;
        return <li key={i.key} data-region={i.key} data-count={i.count} title={full} aria-label={full} className="grid min-h-9 grid-cols-[minmax(7rem,12rem)_minmax(3rem,1fr)_2.25rem] items-center gap-x-3 border-b border-border py-0.5 text-sm">
          <span className="min-w-0 break-words leading-[1.2]">{i.label}{i.sub && <span className="block text-[13px] leading-[1.2] text-muted-foreground">{i.sub}</span>}</span>
          <span className="h-2 rounded-full bg-[var(--grey-l)]" aria-hidden="true"><span className="block h-full rounded-full bg-[var(--blue)]" style={{ width: `${(i.count / gmax) * 100}%` }} /></span>
          <b className="text-right tabular-nums">{nf(i.count, lang)}</b>
        </li>; })}
    </ul>
    <p className="m-0 mt-1 text-right text-[13px] text-muted-foreground" data-testid="region-total">Σ {nf(items.reduce((a, b) => a + b.count, 0), lang)} / {nf(open, lang)}</p>
  </div>;
}
