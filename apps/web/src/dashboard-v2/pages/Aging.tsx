// Aging page (V2-P3). Section A = Stock (as-of, NOT affected by the Date Range). Section B = Time to Fill (Flow, follows the shared Date Range).
// Section B reuses the validated P1 Time to Fill row component (ttfView / TTF_MIN_SAMPLE) and the same flow slice as Overview, so the numbers are identical under identical filters + range.
import { AlertTriangle, CheckCircle2, Lock } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { DataCard, type CardState } from '../components/DataCard';
import { DateRangePopover } from '../components/DateRangePopover';
import { Sub } from '../components/Metric';
import { nf, pct, useLang, useT } from '../ctx';
import { AGING_BUCKETS, type AgingBucket } from '../agingClassify';
import { fmtRange, type ResolvedRange } from '../dates';
import { L } from '../labels';
import { planLabel, STAGE } from '../labelsP2';
import { BUCKET, LP3 } from '../labelsP3';
import { agingReconciled } from '../p3Compute';
import type { AgingStockData, TopItem } from '../p3Types';
import type { FlowData } from '../types';
import type { Slice } from '../useOverview';
import type { PSlice } from '../usePipeline';
import { TtfRow } from './Overview';

const Section = ({ id, title, sub, children, aside }: { id: string; title: string; sub: string; children: React.ReactNode; aside?: React.ReactNode }) =>
  <section aria-labelledby={`sec-${id}`} data-testid={`section-${id}`} className="mb-5">
    <div className="mb-2 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-border pb-1.5"><div><h2 id={`sec-${id}`} className="m-0 text-lg font-bold leading-tight text-[var(--navy)]">{title}</h2><p className="m-0 text-[13px] text-muted-foreground">{sub}</p></div>{aside}</div>{children}
  </section>;
/** One colour per bucket PLUS the label, count and share as text (never colour alone). Not Started + Insufficient Data are neutral / hatched-style greys. */
const BAR: Record<AgingBucket, string> = { b0_30: '#43938F', b31_60: '#306FC7', b61_90: '#F6C24A', b90p: '#DA3832', notStarted: '#9aa5b8', insufficient: '#566074' };


function Distribution({ d, onBucket }: { d: AgingStockData; onBucket: (b: AgingBucket) => void }) {
  const t = useT(), { lang } = useLang(), ok = agingReconciled(d), sum = AGING_BUCKETS.reduce((a, b) => a + d.buckets[b], 0);
  const text = AGING_BUCKETS.map(b => `${t(BUCKET[b])} ${nf(d.buckets[b], lang)}`).join(', ');
  return <div data-testid="dist-body" data-ok={ok} data-total={d.open}>
    <p className="sr-only" data-testid="dist-text">{t(LP3.ag.chartText(text))}</p>
    <ul data-testid="dist-list" role="list" aria-label={t(LP3.ag.distTitle)} className="m-0 list-none p-0">
      {AGING_BUCKETS.map(b => { const c = d.buckets[b], share = d.open > 0 ? c / d.open : 0, label = t(BUCKET[b]);
        return <li key={b} className="border-b border-border last:border-b-0">
          <button type="button" data-testid={`bucket-${b}`} data-count={c} disabled={c === 0} aria-label={t(LP3.ag.openBucket(label, c))} onClick={() => onBucket(b)} className="grid min-h-12 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded px-1 py-2 text-left enabled:hover:bg-[var(--blue-l)] disabled:cursor-default">
            <span className="min-w-0 break-words text-sm font-medium">{label}</span>
            <span className="text-right text-sm"><b data-testid={`count-${b}`} className="text-lg tabular-nums">{nf(c, lang)}</b> <span data-testid={`share-${b}`} className="text-[13px] text-muted-foreground">{pct(share, lang)}</span></span>
            <span aria-hidden="true" className="col-span-2 block h-1.5 overflow-hidden rounded-full bg-[var(--grey-l)]"><span className={cn('block h-full rounded-full', share > 0 && 'border border-[#566074]')} style={{ width: `${Math.round(share * 100)}%`, background: BAR[b] }} /></span>
          </button></li>; })}
    </ul>
    <p data-testid="dist-recon" role="status" className={cn('m-0 mt-2 inline-flex items-center gap-1 text-sm font-semibold', ok ? 'text-[#2d7470]' : 'text-[#DA3832]')}>{ok ? <CheckCircle2 className="size-4" aria-hidden="true" /> : <AlertTriangle className="size-4" aria-hidden="true" />}{ok ? t(LP3.ag.distSum(d.open)) : t(LP3.ag.distBad(sum - d.open))}</p>
    <Sub>{t(LP3.ag.distNotStarted)}</Sub><Sub>{t(LP3.ag.distInsufficient)}</Sub>
  </div>;
}

function StageAging({ d }: { d: AgingStockData }) {
  const t = useT(), { lang } = useLang(), grp = (title: string, stages: AgingStockData['stages'], id: string) => <div data-testid={`sa-${id}`} className="min-w-0"><h4 className="m-0 mb-1 text-sm font-semibold">{title}</h4>
    <ul className="m-0 list-none p-0">{stages.map(s => <li key={s.stage} data-testid={`sa-${s.stage}`} data-n={s.n} data-total={s.N} data-closing={s.closing ? '1' : '0'} className={cn('flex items-start justify-between gap-3 border-b border-border py-2 text-sm last:border-b-0', s.closing && 'border-l-4 border-l-[#43938F] pl-2')}>
      <span className="min-w-0"><span className="break-words font-medium">{t(STAGE[s.stage])}</span>{s.closing && <Badge variant="secondary" size="sm" className="ml-2 text-xs" data-badge="closing">{t(LP3.ag.closing)}</Badge>}
        <span className="block text-[13px] text-muted-foreground" data-testid={`sa-n-${s.stage}`}>{t(LP3.ag.stageReliable(s.n, s.N))}</span></span>
      <span className="shrink-0 text-right">{s.avgDays === null ? <b data-testid={`sa-avg-${s.stage}`} data-kind="insufficient" className="text-sm font-semibold text-[#8a5a00]">{s.N === 0 ? '—' : t(LP3.common.insufficient)}</b> : <b data-testid={`sa-avg-${s.stage}`} data-kind="days" className="text-lg tabular-nums">{t(LP3.common.avgDays(s.avgDays))}</b>}</span></li>)}</ul></div>;
  return <div data-testid="stage-body"><div className="grid grid-cols-1 gap-4 md:grid-cols-2">{grp(t(LP3.ag.extGroup), d.stages.filter(s => s.stage.startsWith('ext.')), 'ext')}{grp(t(LP3.ag.intGroup), d.stages.filter(s => s.stage.startsWith('int.')), 'int')}</div>
    {d.legacy > 0 && <p data-testid="sa-legacy" data-count={d.legacy} className="m-0 mt-2 text-[13px] text-muted-foreground">{t(STAGE['ext.legacy'])}: {nf(d.legacy, lang)} · {t(LP3.common.insufficient)}</p>}<Sub>{t(LP3.ag.stageExcluded)}</Sub></div>;
}

function TopList({ items, id, title, onOpen }: { items: TopItem[]; id: string; title: string; onOpen: (i: TopItem) => void }) {
  const t = useT(), { lang } = useLang();
  return <div data-testid={`top-${id}`} data-count={items.length} className="min-w-0"><h4 className="m-0 mb-1 text-sm font-semibold">{title}</h4>
    {items.length === 0 ? <p data-testid={`top-${id}-empty`} className="m-0 py-2 text-sm text-muted-foreground">{t(LP3.ag.topEmpty)}</p> :
      <ol className="m-0 list-none p-0">{items.map((i, ix) => <li key={i.id} data-testid="top-item" data-id={i.id} data-days={i.days} className="border-b border-border last:border-b-0">
        <button type="button" data-testid="top-open" aria-label={t(LP3.ag.topView(`${i.storeCode ?? ''} ${i.storeName}`.trim(), i.days))} onClick={() => onOpen(i)} className="grid min-h-12 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 rounded px-1 py-2 text-left text-sm enabled:hover:bg-[var(--blue-l)]">
          <span className="text-[13px] font-semibold text-muted-foreground tabular-nums">{t(LP3.ag.rank(ix + 1))}</span>
          <span className="min-w-0 break-words"><b>{i.storeCode ? `${i.storeCode} · ` : ''}{i.storeName}</b><span className="block text-[13px] text-muted-foreground">{i.position} · {i.department} · {t(planLabel(i.plan))}</span></span>
          <b className="text-lg tabular-nums">{t(LP3.common.days(i.days))}</b></button></li>)}</ol>}</div>;
}

export function Aging({ slice, flow, range, today, onRange, onBucket, onTop, onRetry }: { slice: PSlice<AgingStockData>; flow: Slice<FlowData>; range: ResolvedRange; today: string; onRange: (r: ResolvedRange) => void; onBucket: (b: AgingBucket) => void; onTop: (i: TopItem) => void; onRetry: () => void }) {
  const t = useT(), { lang } = useLang(), d = slice.data, f = flow.data, th = lang === 'th', rb = { range: fmtRange(range, th) }, st: CardState = slice.state, badges = { stock: true, unit: 'records' as const };
  const lock = <Badge variant="secondary" size="lg" className="gap-1 text-[13px]" data-testid="sec-a-fixed"><Lock className="size-3" aria-hidden="true" />{t(LP3.ag.secASub)}</Badge>;
  return <>
    <Section id="ag-a" title={t(LP3.ag.secA)} sub={t(LP3.ag.secASub)} aside={lock}>
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <DataCard id="ag-dist" accent="#306FC7" def={LP3.ag.distDef} title={t(LP3.ag.distTitle)} state={st} onRetry={onRetry} badges={badges}>{d && <Distribution d={d} onBucket={onBucket} />}</DataCard>
        <DataCard id="ag-stage" accent="#43938F" def={LP3.ag.stageDef} title={t(LP3.ag.stageTitle)} state={st} onRetry={onRetry} badges={badges}>{d && <StageAging d={d} />}</DataCard>
        <DataCard id="ag-top" className="xl:col-span-2" accent="#F6C24A" def={LP3.ag.topDef} title={t(LP3.ag.topTitle)} state={st} onRetry={onRetry} badges={badges}>
          {d && <div data-testid="top-body"><div className="grid grid-cols-1 gap-4 md:grid-cols-2"><TopList id="external" title={t(planLabel('External Recruit'))} items={d.top.external} onOpen={onTop} /><TopList id="internal" title={t(planLabel('internal'))} items={d.top.internal} onOpen={onTop} /></div><Sub>{t(LP3.ag.topBasis)}</Sub></div>}</DataCard>
      </div>
    </Section>
    <Section id="ag-b" title={t(LP3.ag.secB)} sub={t(LP3.ag.secBSub)} aside={<DateRangePopover value={range} today={today} onChange={onRange} />}>
      <DataCard id="ttf" accent="#F6C24A" def={L.defs.ttf} title={t(L.cards.ttf)} state={flow.state} onRetry={onRetry} badges={{ ...rb, unit: 'days' }}>
        {f && <><ul className="m-0 list-none p-0" data-testid="ttf-body"><TtfRow testid="ttf-external" label={t(L.ttf.external)} g={f.ttf.external} /><TtfRow testid="ttf-internal" label={t(L.ttf.internal)} g={f.ttf.internal} /></ul>
          <Sub><span data-testid="ttf-sample" data-n={f.ttf.external.n + f.ttf.internal.n}>{t(LP3.ag.ttfBasis(f.ttf.external.n + f.ttf.internal.n))}</span></Sub></>}
      </DataCard>
    </Section>
  </>;
}
