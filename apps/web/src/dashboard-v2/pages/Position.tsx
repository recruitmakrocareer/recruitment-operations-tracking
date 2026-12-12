// Position page (V2-P4). Stock only (as-of): the Date Range is NOT applied and never reaches this page. Mock data.
// Four labelled grains: Vacancy Records · Vacancy Headcount · Budgeted Vacancy Headcount · Budget Headcount.
// Vacancy Rate = Budgeted Vacancy Headcount / Budget Headcount of the SAME position + scope. Never records / headcount, never a position's vacancy / the organization-wide budget.
// The position selector and the region filter are page-local: they never change the shared filters.
import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { DataCard } from '../components/DataCard';
import { P4Table, type P4Col } from '../components/P4Table';
import { Big, Sub } from '../components/Metric';
import { nf, pct, useLang, useT } from '../ctx';
import { L } from '../labels';
import { planLabel } from '../labelsP2';
import { LP4 } from '../labelsP4';
import { collidingSubregionNames, regionsReconcile, rollupGroups } from '../p4Compute';
import type { PositionData, PosRegion, PosRow, PosSummary } from '../p4Types';
import { useNarrow } from '../useNarrow';
import type { PSlice } from '../usePipeline';

const TEMPLATE = 'minmax(150px,1.3fr) minmax(100px,.9fr) minmax(110px,1fr) minmax(100px,.9fr) 90px 110px 44px';
const Section = ({ id, title, sub, children, aside }: { id: string; title: string; sub: string; children: React.ReactNode; aside?: React.ReactNode }) =>
  <section aria-labelledby={`sec-${id}`} data-testid={`section-${id}`} className="mb-5">
    <div className="mb-2 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-border pb-1.5"><div><h2 id={`sec-${id}`} className="m-0 text-lg font-bold leading-tight text-[var(--navy)]">{title}</h2><p className="m-0 text-[13px] text-muted-foreground">{sub}</p></div>{aside}</div>{children}
  </section>;
const selCls = 'min-h-11 min-w-0 max-w-full rounded-md border border-input bg-white px-2 text-sm min-[1025px]:min-h-9';

function RatePart({ s }: { s: PosSummary }) {
  const t = useT(), { lang } = useLang();
  if (s.rateState === 'ok' && s.rate !== null) return <><Big testid="pos-rate-value">{pct(s.rate, lang)}</Big><Sub>{t(L.rateOf(s.budgetedVacancyHc, s.budgetHc))}</Sub></>;
  if (s.rateState === 'noBudget') return <p data-testid="pos-rate-na" className="m-0 text-sm font-semibold text-[#8a5a00]">{t(LP4.pos.noBudget)}</p>;
  return <><Badge variant="warning" size="xl" data-testid="pos-rate-insufficient">{t(L.state.insufficient)}</Badge><Sub>{t(LP4.pos.insufficient)}</Sub></>;
}

export function Position({ slice, positionKey, onSelect, onOpen, onRetry }: { slice: PSlice<PositionData>; positionKey: string; onSelect: (k: string) => void; onOpen: (r: PosRow) => void; onRetry: () => void }) {
  const t = useT(), { lang } = useLang(), narrow = useNarrow(900), d = slice.data;
  const [view, setView] = useState<'subregion' | 'group'>('subregion'), [regionKey, setRegionKey] = useState(''), [cleared, setCleared] = useState(false);
  // a selected position that is not available in the new scope is cleared (never shown, never leaking an out-of-scope position)
  useEffect(() => { if (d?.selectionCleared) { setCleared(true); setRegionKey(''); onSelect(''); } }, [d]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (k: string) => { setCleared(false); setRegionKey(''); onSelect(k); };
  const keyOf = (r: { group: string; subregion: string }) => (view === 'group' ? r.group : `${r.group}|${r.subregion}`);
  const regions: PosRegion[] = d ? (view === 'group' ? rollupGroups(d.regions) : d.regions) : [], coll = collidingSubregionNames(d?.regions ?? []);
  const label = (r: PosRegion) => (view === 'group' ? r.group : r.subregion);
  const rows = d ? d.rows.filter(r => !regionKey || keyOf(r) === regionKey) : [];
  const activeRegion = regions.find(r => keyOf(r) === regionKey);
  const s = d?.summary, st = slice.state;
  const grain = (id: string, title: string, def: typeof LP4.pos.defRecords, value: number | undefined, unit: string, accent: string) =>
    <DataCard id={id} accent={accent} def={def} title={title} state={st} onRetry={onRetry} badges={{ stock: true }} tall>{value !== undefined && <Big testid={`${id}-value`} unit={unit}>{nf(value, lang)}</Big>}</DataCard>;
  const cols: P4Col<PosRow>[] = [
    { id: 'store', head: t(LP4.grid.store), cell: r => <span className="break-words">{r.storeCode ? <span className="tabular-nums">{r.storeCode} · </span> : null}{r.storeName}</span> },
    { id: 'department', head: t(LP4.grid.department), cell: r => r.department },
    { id: 'plan', head: t(LP4.grid.plan), cell: r => t(planLabel(r.plan)) },
    { id: 'recruiter', head: t(LP4.grid.recruiter), cell: r => r.recruiter ?? <span className="text-muted-foreground">—</span> },
    { id: 'vac', head: t(LP4.pos.colVac), cell: r => <span data-testid="pos-hc" className="tabular-nums">{nf(r.headcount, lang)}</span> },
    { id: 'bud', head: t(LP4.pos.colBud), cell: r => <span className="tabular-nums">{nf(r.budgetedHc, lang)}</span> },
  ];
  const seg = 'inline-flex min-h-11 items-center rounded px-2.5 text-[13px] font-medium min-[1025px]:min-h-8', on = 'bg-primary text-primary-foreground', off = 'text-foreground hover:bg-[var(--blue-l)]';
  const lock = <Badge variant="secondary" size="lg" className="gap-1 text-[13px]" data-testid="pos-fixed"><Lock className="size-3" aria-hidden="true" />{t(LP4.pos.stockNote)}</Badge>;
  const recon = d ? regionsReconcile(d) : false;
  return <>
    <Section id="pos-a" title={t(LP4.pos.title)} sub={t(LP4.pos.sub)} aside={lock}>
      <label className="mb-3 flex flex-wrap items-center gap-2 text-sm font-medium">{t(LP4.pos.selectorLabel)}
        <select data-testid="pos-select" className={cn(selCls, 'min-w-[220px]')} value={d ? d.selectedKey : positionKey} disabled={!d} onChange={e => pick(e.target.value)}>
          <option value="">{t(LP4.pos.allPositions)}</option>{(d?.options ?? []).map(o => <option key={o.key} value={o.key} data-name={o.name}>{t(LP4.pos.optionText(o.name, o.level, o.records))}</option>)}
        </select></label>
      {cleared && <p role="status" data-testid="pos-cleared" className="m-0 mb-3 rounded-md border border-[var(--yellow)] bg-[var(--yellow-l)] px-3 py-2 text-sm">{t(LP4.pos.cleared)}</p>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5" data-testid="pos-grains">
        {grain('pos-records', t(LP4.pos.gRecords), LP4.pos.defRecords, s?.records, t(LP4.pos.uRecords), '#306FC7')}
        {grain('pos-vac', t(LP4.pos.gVac), LP4.pos.defVac, s?.vacancyHc, t(LP4.pos.uHc), '#306FC7')}
        {grain('pos-bud', t(LP4.pos.gBud), LP4.pos.defBud, s?.budgetedVacancyHc, t(LP4.pos.uHc), '#43938F')}
        {grain('pos-budget', t(LP4.pos.gBudget), LP4.pos.defBudget, s?.budgetHc, t(LP4.pos.uHc), '#43938F')}
        <DataCard id="pos-rate" accent="#F6C24A" def={LP4.pos.rateDef} title={t(LP4.pos.rate)} state={st} onRetry={onRetry} badges={{ stock: true, unit: 'percent' }} tall>{s && <RatePart s={s} />}</DataCard>
      </div>
      {s && s.records === 0 && st === 'ok' && <p data-testid="pos-zero" className="m-0 mt-2 text-sm text-muted-foreground">{t(LP4.pos.zeroVacancy)}</p>}
    </Section>
    <Section id="pos-regions" title={t(LP4.pos.regionTitle)} sub={t(LP4.pos.regionSub)}>
      <DataCard id="pos-regions" accent="#306FC7" title={t(LP4.pos.regionTitle)} state={st} onRetry={onRetry} badges={{ stock: true, unit: 'records' }}>
        {d && <div data-testid="pos-region-body" data-view={view} data-ok={recon}>
          <div role="group" aria-label={t(L.region.view)} className="mb-2 inline-flex rounded-md border border-input bg-white p-0.5">
            {(['subregion', 'group'] as const).map(v => <button key={v} type="button" aria-pressed={view === v} data-view-btn={v} onClick={() => { setView(v); setRegionKey(''); }} className={cn(seg, view === v ? on : off)}>{t(v === 'subregion' ? L.region.subregion : L.region.group)}</button>)}</div>
          {regions.length === 0 ? <p data-testid="pos-region-empty" className="m-0 py-3 text-sm text-muted-foreground">{t(LP4.pos.zeroVacancy)}</p> :
            <ul role="list" aria-label={t(LP4.pos.regionTitle)} className="m-0 list-none p-0">
              <li aria-hidden="true" className="hidden grid-cols-[minmax(130px,1.4fr)_repeat(5,minmax(70px,1fr))] gap-x-3 border-b border-border px-1 pb-1 text-[13px] font-semibold text-muted-foreground min-[900px]:grid"><span>{t(LP4.pos.colRegion)}</span><span className="text-right">{t(LP4.pos.colRecords)}</span><span className="text-right">{t(LP4.pos.colVac)}</span><span className="text-right">{t(LP4.pos.colBud)}</span><span className="text-right">{t(LP4.pos.colBudget)}</span><span className="text-right">{t(LP4.pos.colRate)}</span></li>
              {regions.map(r => { const k = keyOf(r), on_ = regionKey === k, name = label(r), g = view === 'subregion' && coll.has(r.subregion) ? t(L.region.groupOf(r.group)) : '';
                return <li key={k} data-testid="pos-region" data-key={k} data-records={r.records} data-vac={r.vacancyHc} data-bud={r.budgetedVacancyHc} data-budget={r.budgetHc} className="border-b border-border">
                  <button type="button" data-testid="pos-region-btn" aria-pressed={on_} aria-label={t(LP4.pos.regionFilter(`${name}${g ? ` (${g})` : ''}`))} onClick={() => setRegionKey(x => (x === k ? '' : k))} className={cn('grid min-h-11 w-full grid-cols-2 items-center gap-x-3 gap-y-0.5 rounded px-1 py-1.5 text-left text-sm enabled:hover:bg-[var(--blue-l)] min-[900px]:grid-cols-[minmax(130px,1.4fr)_repeat(5,minmax(70px,1fr))]', on_ && 'bg-[var(--blue-l)] font-semibold')}>
                    <span className="col-span-2 min-w-0 break-words font-medium min-[900px]:col-span-1">{name}{g && <span className="block text-[13px] font-normal text-muted-foreground">{g}</span>}</span>
                    <span className="tabular-nums min-[900px]:text-right"><span className="text-[13px] text-muted-foreground min-[900px]:hidden">{t(LP4.pos.colRecords)}: </span><b data-testid="pos-region-records">{nf(r.records, lang)}</b></span>
                    <span className="tabular-nums min-[900px]:text-right"><span className="text-[13px] text-muted-foreground min-[900px]:hidden">{t(LP4.pos.colVac)}: </span>{nf(r.vacancyHc, lang)}</span>
                    <span className="tabular-nums min-[900px]:text-right"><span className="text-[13px] text-muted-foreground min-[900px]:hidden">{t(LP4.pos.colBud)}: </span>{nf(r.budgetedVacancyHc, lang)}</span>
                    <span className="tabular-nums min-[900px]:text-right"><span className="text-[13px] text-muted-foreground min-[900px]:hidden">{t(LP4.pos.colBudget)}: </span>{nf(r.budgetHc, lang)}</span>
                    <span className="tabular-nums min-[900px]:text-right" data-testid="pos-region-rate" data-state={r.rateState}><span className="text-[13px] text-muted-foreground min-[900px]:hidden">{t(LP4.pos.colRate)}: </span>{r.rateState === 'ok' && r.rate !== null ? pct(r.rate, lang) : r.rateState === 'insufficient' ? t(L.state.insufficient) : t(LP4.pos.na)}</span>
                  </button></li>; })}
            </ul>}
          <p data-testid="pos-region-recon" role="status" className={cn('m-0 mt-2 inline-flex items-center gap-1 text-sm font-semibold', recon ? 'text-[#2d7470]' : 'text-[#DA3832]')}>{recon ? <CheckCircle2 className="size-4" aria-hidden="true" /> : <AlertTriangle className="size-4" aria-hidden="true" />}{recon ? t(LP4.pos.regionReconOk(d.summary.records)) : t(LP4.pos.regionReconBad)}</p>
          <Sub>{t(LP4.pos.regionNote)}</Sub>
        </div>}
      </DataCard>
    </Section>
    <Section id="pos-table" title={t(LP4.pos.tableTitle)} sub={t(LP4.pos.tableSub)}>
      <DataCard id="pos-table" accent="#306FC7" title={t(LP4.pos.tableTitle)} state={st} onRetry={onRetry} badges={{ stock: true, unit: 'records' }} className="mb-5">
        {d && <div data-testid="pos-table-body" data-total={d.rows.length} data-shown={rows.length}>
          <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2"><Badge variant="secondary" size="lg" className="text-[13px]" data-testid="pos-shown">{t(LP4.pos.shown(rows.length, d.rows.length))}</Badge>
            {regionKey && <span data-testid="pos-region-chip" data-key={regionKey} className="inline-flex items-center gap-1 rounded-full border border-primary bg-[var(--blue-l)] py-0.5 pl-3 pr-1 text-[13px] font-medium">{t(LP4.pos.regionChip(activeRegion ? label(activeRegion) : regionKey))}<button type="button" data-testid="pos-region-clear" aria-label={t(LP4.pos.regionClear(activeRegion ? label(activeRegion) : regionKey))} onClick={() => setRegionKey('')} className="inline-flex size-11 items-center justify-center rounded-full hover:bg-white min-[1025px]:size-9"><X className="size-4" aria-hidden="true" /></button></span>}</div>
          {rows.length === 0 ? <p data-testid="pos-table-none" className="m-0 py-6 text-center text-sm text-muted-foreground">{t(d.rows.length === 0 ? LP4.pos.zeroVacancy : LP4.pos.tableNone)}</p>
            : <P4Table testid="pos" label={t(LP4.pos.tableTitle)} cols={cols} template={TEMPLATE} rows={rows} narrow={narrow} minWidth={820} onOpen={onOpen} viewLabel={r => t(LP4.pos.viewRecord(r.storeName, r.department))} />}
        </div>}
      </DataCard>
    </Section>
  </>;
}
