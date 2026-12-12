// Pipeline page (V2-P2). Stock only (as-of): the Date Range never reaches this page. Mock data.
import { useRef, useState, type KeyboardEvent } from 'react';
import { CheckCircle2, AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DataCard } from '../components/DataCard';
import { StageList } from '../components/StageList';
import { Big, Sub } from '../components/Metric';
import { nf, useLang, useT } from '../ctx';
import { L } from '../labels';
import { LP2, planLabel } from '../labelsP2';
import { isReconciled } from '../pipelineCompute';
import { LEGACY_STAGE, type PipelineData, type PlanFilter, type StageKey } from '../pipelineTypes';
import type { PSlice } from '../usePipeline';

const Section = ({ id, title, sub, children }: { id: string; title: string; sub: string; children: React.ReactNode }) =>
  <section aria-labelledby={`sec-${id}`} data-testid={`section-${id}`} className="mb-5">
    <div className="mb-2 border-b border-border pb-1.5"><h2 id={`sec-${id}`} className="m-0 text-lg font-bold leading-tight text-[var(--navy)]">{title}</h2><p className="m-0 text-[13px] text-muted-foreground">{sub}</p></div>{children}
  </section>;

type View = 'all' | 'promote' | 'transfer';
const VIEWS: View[] = ['all', 'promote', 'transfer'];

function Recon({ d, onOpen }: { d: PipelineData; onOpen: (p: PlanFilter) => void }) {
  const t = useT(), { lang } = useLang(), ok = isReconciled(d), sum = d.external.total + d.internal.total + d.hold + d.noPlan;
  const term = (key: string, label: string, v: number, plan: PlanFilter) => <li key={key} className="flex-1"><button type="button" data-testid={`recon-${key}`} data-count={v} onClick={() => onOpen(plan)} className="flex min-h-12 w-full flex-col items-start rounded-md border border-border bg-white px-3 py-1.5 text-left hover:bg-[var(--blue-l)]"><span className="text-[13px] text-muted-foreground">{label}</span><b className="text-2xl tabular-nums">{nf(v, lang)}</b></button></li>;
  return <div data-testid="recon-body" data-ok={ok}>
    <ul aria-label={t(LP2.pipe.equation)} className="m-0 flex list-none flex-wrap items-stretch gap-2 p-0">
      {term('external', t(planLabel('External Recruit')), d.external.total, 'External Recruit')}
      {term('internal', t(planLabel('internal')), d.internal.total, 'internal')}
      {term('hold', t(planLabel('Hold')), d.hold, 'Hold')}
      {term('noplan', t(planLabel('No Plan')), d.noPlan, 'No Plan')}
      <li className="flex-1"><button type="button" data-testid="recon-open" data-count={d.open} onClick={() => onOpen('')} className="flex min-h-12 w-full flex-col items-start rounded-md border-2 border-primary bg-[var(--blue-l)] px-3 py-1.5 text-left"><span className="text-[13px] text-[var(--blue-d)]">= {t(L.cards.open)}</span><b className="text-2xl tabular-nums">{nf(d.open, lang)}</b></button></li>
    </ul>
    <p data-testid="recon-status" className={cn('m-0 mt-2 inline-flex items-center gap-1 text-sm font-semibold', ok ? 'text-[#2d7470]' : 'text-[#DA3832]')} role="status">
      {ok ? <CheckCircle2 className="size-4" aria-hidden="true" /> : <AlertTriangle className="size-4" aria-hidden="true" />}{ok ? t(LP2.pipe.reconOk(d.open)) : t(LP2.pipe.reconBad(sum - d.open))}</p>
  </div>;
}

export function Pipeline({ slice, onOpenDrill, onRetry }: { slice: PSlice<PipelineData>; onOpenDrill: (plan: PlanFilter, stage: StageKey | '') => void; onRetry: () => void }) {
  const t = useT(), { lang } = useLang(), d = slice.data, [view, setView] = useState<View>('all'), radios = useRef<(HTMLButtonElement | null)[]>([]);
  const intStages = !d ? [] : view === 'all' ? d.internal.all : view === 'promote' ? d.internal.promoteStages : d.internal.transferStages;
  const intTotal = !d ? 0 : view === 'all' ? d.internal.total : view === 'promote' ? d.internal.promote : d.internal.transfer;
  const intPlan: PlanFilter = view === 'all' ? 'internal' : view === 'promote' ? 'Internal Promote' : 'Internal Transfer';
  const key = (e: KeyboardEvent, i: number) => { const n = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i + 1) % 3 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (i + 2) % 3 : e.key === 'Home' ? 0 : e.key === 'End' ? 2 : -1; if (n < 0) return; e.preventDefault(); setView(VIEWS[n]); radios.current[n]?.focus(); };
  const badges = { stock: true, unit: 'records' as const };
  return <>
    <Section id="recon" title={t(LP2.pipe.reconTitle)} sub={t(LP2.pipe.reconSub)}>
      <DataCard id="recon" accent="#306FC7" def={LP2.pipe.reconDef} title={t(LP2.pipe.reconTitle)} state={slice.state} onRetry={onRetry} badges={badges}>{d && <Recon d={d} onOpen={(plan) => onOpenDrill(plan, '')} />}</DataCard>
    </Section>
    <Section id="ext" title={t(LP2.pipe.extTitle)} sub={t(L.secA.sub)}>
      <DataCard id="ext" accent="#306FC7" def={LP2.pipe.extDef} title={t(LP2.pipe.extTitle)} state={slice.state} onRetry={onRetry} badges={badges}>
        {d && <><Big testid="v-ext-total" unit={t(L.unit.rec)}>{nf(d.external.total, lang)}</Big>
          <StageList testid="ext-stages" stages={d.external.stages} total={d.external.total} onOpen={s => onOpenDrill('External Recruit', s)} />
          {d.external.legacy > 0 && <div data-testid="ext-legacy" className="mt-2 border-t border-dashed border-border pt-2"><StageList testid="ext-legacy-list" accent="#c5ccd8" stages={[{ stage: LEGACY_STAGE, count: d.external.legacy }]} total={d.external.total} onOpen={s => onOpenDrill('External Recruit', s)} /><Sub>{t(LP2.pipe.legacyHelp)}</Sub></div>}
          <Sub><span data-testid="ext-sum" data-total={d.external.stages.reduce((a, s) => a + s.count, 0) + d.external.legacy}>{t(LP2.pipe.stagesSum(d.external.stages.reduce((a, s) => a + s.count, 0) + d.external.legacy))}</span></Sub></>}
      </DataCard>
    </Section>
    <Section id="int" title={t(LP2.pipe.intTitle)} sub={t(L.secA.sub)}>
      <DataCard id="int" accent="#43938F" def={LP2.pipe.intDef} title={t(LP2.pipe.intTitle)} state={slice.state} onRetry={onRetry} badges={badges}>
        {d && <>
          <div role="radiogroup" aria-label={t(LP2.pipe.toggle)} data-testid="int-toggle" className="mb-2 flex flex-wrap gap-1.5">
            {VIEWS.map((v, i) => <button key={v} ref={el => { radios.current[i] = el; }} type="button" role="radio" aria-checked={view === v} tabIndex={view === v ? 0 : -1} data-view={v} onKeyDown={e => key(e, i)} onClick={() => setView(v)}
              className={cn('min-h-9 rounded-md border px-3 text-sm font-medium max-lg:min-h-11', view === v ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-white hover:bg-[var(--grey-l)]')}>{t(v === 'all' ? LP2.pipe.allInternal : planLabel(v === 'promote' ? 'Internal Promote' : 'Internal Transfer'))}</button>)}</div>
          <Big testid="v-int-total" unit={t(L.unit.rec)}>{nf(intTotal, lang)}</Big>
          {view === 'all' && <p data-testid="int-breakdown" className="m-0 mt-1 text-[13px] text-muted-foreground">{t(LP2.pipe.breakdown)}: {t(planLabel('Internal Promote'))} <b data-testid="v-int-promote" className="text-foreground">{nf(d.internal.promote, lang)}</b> + {t(planLabel('Internal Transfer'))} <b data-testid="v-int-transfer" className="text-foreground">{nf(d.internal.transfer, lang)}</b> = <b className="text-foreground">{nf(d.internal.total, lang)}</b></p>}
          {intTotal === 0 ? <Sub>{t(LP2.pipe.emptyInternal)}</Sub> : <StageList testid="int-stages" accent="#43938F" stages={intStages} total={intTotal} onOpen={s => onOpenDrill(intPlan, s)} />}
          {intTotal > 0 && <Sub><span data-testid="int-sum">{t(LP2.pipe.stagesSum(intStages.reduce((a, s) => a + s.count, 0)))}</span></Sub>}</>}
      </DataCard>
    </Section>
  </>;
}
