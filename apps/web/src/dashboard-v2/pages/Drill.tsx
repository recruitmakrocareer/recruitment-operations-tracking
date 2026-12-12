// Drill Down page (V2-P2). Same committed filter set as Pipeline. Mock data. Sorting only ever re-orders the records that are loaded.
import { useId, useMemo, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Breadcrumb, type Crumb, type CrumbLevel } from '../components/Breadcrumb';
import { DataCard } from '../components/DataCard';
import { COLS, DrillGrid, type Sort, type SortCol } from '../components/DrillGrid';
import { useT } from '../ctx';
import { L } from '../labels';
import { LP2, planLabel, STAGE } from '../labelsP2';
import { AGING_BUCKETS, type AgingBucket } from '../agingClassify';
import { BUCKET, LP3 } from '../labelsP3';
import { EXT_STAGES, INT_STAGES, LEGACY_STAGE, NO_RECRUITER, NO_RECRUITER_ALL, type DrillData, type DrillRow, type DrillQuery, type PlanFilter, type StageKey } from '../pipelineTypes';
import { sortByStoreCode } from '../storeSort';
import { useNarrow } from '../useNarrow';
import type { Filters, Store } from '../types';
import type { PSlice } from '../usePipeline';

const selCls = 'min-h-9 min-w-0 max-w-full rounded-md border border-input bg-white px-2 text-sm max-lg:min-h-11';
const PLANS: PlanFilter[] = ['', 'External Recruit', 'internal', 'Internal Promote', 'Internal Transfer', 'Hold', 'No Plan'];
const val = (r: DrillRow, c: SortCol): string | number | null => c === 'store' ? r.storeName : c === 'region' ? `${r.group} ${r.subregion}` : c === 'department' ? r.department : c === 'position' ? r.position : c === 'plan' ? r.plan : c === 'stage' ? r.stage : c === 'recruiter' ? r.recruiter : c === 'aging' ? r.agingDays : c === 'opened' ? r.openedOn : r.storeCode;
/** stable sort of the LOADED rows; missing values last in both directions; store code uses the numeric comparator */
export function sortRows(rows: DrillRow[], s: Sort | null): DrillRow[] {
  if (!s) return rows;
  if (s.col === 'storeCode') return sortByStoreCode(rows, r => r.storeCode, s.dir);
  return rows.map((r, i) => ({ r, i })).sort((a, b) => {
    const x = val(a.r, s.col), y = val(b.r, s.col), mx = x === null || x === '', my = y === null || y === '';
    if (mx || my) return mx && my ? a.i - b.i : mx ? 1 : -1;
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en', { numeric: true });
    return c !== 0 ? (s.dir === 'asc' ? c : -c) : a.i - b.i;
  }).map(o => o.r);
}

export function Drill({ slice, drill, onDrill, filters, stores, root, onCrumb, onRetry, clamped }: { slice: PSlice<DrillData>; drill: DrillQuery; onDrill: (p: Partial<DrillQuery>) => void; filters: Filters; stores: Store[]; root: string; onCrumb: (l: CrumbLevel) => void; onRetry: () => void; clamped: boolean }) {
  const t = useT(), uid = useId(), narrow = useNarrow(900), [sort, setSort] = useState<Sort | null>(null);
  const d = slice.data, lists = useRef<{ recruiters: string[]; positions: string[] }>({ recruiters: [], positions: [] });
  if (d) lists.current = { recruiters: d.recruiters, positions: d.positions };
  const rows = useMemo(() => (d ? sortRows(d.rows, sort) : []), [d, sort]);
  const store = stores.find(s => s.code === filters.store);
  const crumbs: Crumb[] = [{ level: 'root', label: root }, ...(filters.region ? [{ level: 'region' as const, label: filters.region }] : []), ...(filters.store ? [{ level: 'store' as const, label: store ? `${store.code} · ${store.name}` : filters.store }] : []), ...(filters.department ? [{ level: 'department' as const, label: filters.department }] : []), ...(drill.position ? [{ level: 'position' as const, label: drill.position }] : [])];
  const onSort = (c: SortCol) => setSort(s => (s?.col === c ? { col: c, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { col: c, dir: 'asc' }));
  const stageOpts = drill.plan === 'External Recruit' ? [EXT_STAGES] : drill.plan === 'internal' || drill.plan === 'Internal Promote' || drill.plan === 'Internal Transfer' ? [INT_STAGES] : drill.plan === '' ? [EXT_STAGES, INT_STAGES] : [];
  const withLegacy = (g: readonly StageKey[], i: number): readonly StageKey[] => (d?.hasLegacy && (i === 0 || stageOpts.length === 1) && g === EXT_STAGES ? [...g, LEGACY_STAGE] : g);
  const stageGroup = (g0: readonly StageKey[], i: number) => { const g = withLegacy(g0, i); return stageOpts.length === 2 ? <optgroup key={i} label={t(planLabel(i === 0 ? 'External Recruit' : 'internal'))}>{g.map(s => <option key={s} value={s}>{t(STAGE[s])}</option>)}</optgroup> : g.map(s => <option key={s} value={s}>{t(STAGE[s])}</option>); };
  const counting = slice.state === 'loading';
  return <>
    {clamped && <p role="status" data-testid="scope-clamped" className="m-0 mb-3 rounded-md border border-[var(--yellow)] bg-[var(--yellow-l)] px-3 py-2 text-sm">{t(LP2.drill.scopeClamped)}</p>}
    <section aria-labelledby="sec-drill" data-testid="section-drill" className="mb-5">
      <div className="mb-2 border-b border-border pb-1.5"><h2 id="sec-drill" className="m-0 text-lg font-bold leading-tight text-[var(--navy)]">{t(LP2.drill.title)}</h2><p className="m-0 text-[13px] text-muted-foreground">{t(LP2.drill.sub)}</p></div>
      <Breadcrumb crumbs={crumbs} onGo={onCrumb} />
      <div role="group" aria-label={t(LP2.drill.perSection)} data-testid="drill-filters" className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-muted-foreground">
        {drill.vacancyId && <span data-testid="d-vacancy-chip" data-id={drill.vacancyId} className="inline-flex items-center gap-1 rounded-full border border-primary bg-[var(--blue-l)] py-0.5 pl-3 pr-1 text-[13px] font-medium text-foreground">{t(LP3.ctl.vacancyChip(drill.vacancyId))}<button type="button" data-testid="d-vacancy-clear" aria-label={t(LP3.ctl.vacancyClear(drill.vacancyId))} onClick={() => onDrill({ vacancyId: '' })} className="inline-flex size-11 items-center justify-center rounded-full hover:bg-white min-[1025px]:size-9"><X className="size-4" aria-hidden="true" /></button></span>}
        <label className="flex items-center gap-2">{t(LP2.drill.plan)}<select data-testid="d-plan" className={selCls} value={drill.plan} onChange={e => { const plan = e.target.value as PlanFilter; onDrill({ plan, stage: '' }); }}>{PLANS.map(x => <option key={x} value={x}>{t(planLabel(x))}</option>)}</select></label>
        {stageOpts.length > 0 && <label className="flex items-center gap-2">{t(LP2.drill.stage)}<select data-testid="d-stage" className={selCls} value={drill.stage} onChange={e => onDrill({ stage: e.target.value as StageKey | '' })}><option value="">{t(LP2.drill.allStages)}</option>{stageOpts.map(stageGroup)}</select></label>}
        <label className="flex items-center gap-2">{t(LP2.drill.recruiter)}<select data-testid="d-recruiter" className={selCls} value={drill.recruiter} onChange={e => onDrill({ recruiter: e.target.value })}><option value="">{t(LP2.drill.allRecruiters)}</option><option value={NO_RECRUITER}>{t(LP2.drill.none)}</option>{drill.recruiter === NO_RECRUITER_ALL && <option value={NO_RECRUITER_ALL}>{t(LP3.ctl.noneAll)}</option>}{lists.current.recruiters.map(r => <option key={r} value={r}>{r}</option>)}</select></label>
        <label className="flex items-center gap-2">{t(LP2.drill.position)}<select data-testid="d-position" className={selCls} value={drill.position} onChange={e => onDrill({ position: e.target.value })}><option value="">{t(LP2.drill.allPositions)}</option>{lists.current.positions.map(r => <option key={r} value={r}>{r}</option>)}</select></label>
        <label className="flex items-center gap-2">{t(LP3.ctl.agingFilter)}<select data-testid="d-aging" className={selCls} value={drill.aging ?? ''} onChange={e => onDrill({ aging: e.target.value as AgingBucket | '' })}><option value="">{t(LP3.ctl.allAging)}</option>{AGING_BUCKETS.map(b => <option key={b} value={b}>{t(BUCKET[b])}</option>)}</select></label>
        {narrow && <label className="flex items-center gap-2">{t(L.sort.label)}<select data-testid="d-sort" className={selCls} value={sort ? `${sort.col}:${sort.dir}` : ''} onChange={e => { const [col, dir] = e.target.value.split(':'); setSort(col ? { col: col as SortCol, dir: dir as 'asc' | 'desc' } : null); }}><option value="">—</option>{COLS.flatMap(c => (['asc', 'desc'] as const).map(dr => <option key={c + dr} value={`${c}:${dr}`}>{t(LP2.drill.cols[c])} {dr === 'asc' ? '↑' : '↓'}</option>))}</select></label>}
      </div>
    </section>
    <DataCard id="drill" accent="#306FC7" title={t(LP2.drill.title)} state={slice.state} onRetry={onRetry} badges={{ stock: true, unit: 'records' }} className="mb-5">
      {d && <>
        <p data-testid="drill-count" data-total={d.total} data-loaded={d.loaded} className="m-0 mb-2 flex flex-wrap items-center gap-2 text-sm font-semibold"><Badge variant="secondary" size="lg" className="text-[13px]">{t(LP2.drill.count(d.total))}</Badge></p>
        {d.truncated && <p role="status" data-testid="drill-truncated" className="m-0 mb-2 flex items-start gap-1.5 rounded-md border border-[var(--yellow)] bg-[var(--yellow-l)] px-3 py-2 text-sm"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span>{t(LP2.drill.truncated(d.loaded, d.total))} <span data-testid="sort-scope">{t(LP2.drill.sortScope(d.loaded))}</span></span></p>}
        {d.rows.length === 0 ? <p data-testid="drill-nomatch" className="m-0 py-6 text-center text-sm text-muted-foreground">{t(LP2.drill.noMatch)}</p> : <DrillGrid rows={rows} sort={sort} onSort={onSort} narrow={narrow} />}
      </>}
      {counting && <span className="sr-only" id={uid}>{t(LP2.drill.loadingCount)}</span>}
    </DataCard>
  </>;
}
