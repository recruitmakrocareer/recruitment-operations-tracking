import { ArrowDownRight, ArrowUpRight, Info, Minus } from 'lucide-react';
import { HelpTip } from '../components/HelpTip';
import { Badge } from '@/components/ui/badge';
import { DataCard, type CardState } from '../components/DataCard';
import { Big, Sub } from '../components/Metric';
import { PlanBar } from '../components/PlanBar';
import { RegionList } from '../components/RegionList';
import { DateRangePopover } from '../components/DateRangePopover';
import { fmtRange, type ResolvedRange } from '../dates';
import { L } from '../labels';
import { nf, pct, useLang, useT } from '../ctx';
import { ttfView } from '../ttf';
import type { FlowData, StockData, TtfGroup } from '../types';
import type { Slice } from '../useOverview';

const Section = ({ id, title, sub, children, aside }: { id: string; title: string; sub: string; children: React.ReactNode; aside?: React.ReactNode }) =>
  <section aria-labelledby={`sec-${id}`} data-testid={`section-${id}`} className="mb-5">
    <div className="mb-2 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-border pb-1.5"><div><h2 id={`sec-${id}`} className="m-0 text-lg font-bold leading-tight text-[var(--navy)]">{title}</h2><p className="m-0 text-[13px] text-muted-foreground">{sub}</p></div>{aside}</div>
    {children}
  </section>;

/** Net Vacancy Movement: sign + icon + words + colour (never colour alone). Positive = backlog grows (red), negative = backlog shrinks (green), zero = neutral. */
function NetMovement({ v }: { v: number }) {
  const t = useT(), { lang } = useLang(), kind = v > 0 ? 'up' : v < 0 ? 'down' : 'zero';
  const Icon = kind === 'up' ? ArrowUpRight : kind === 'down' ? ArrowDownRight : Minus;
  // text colours chosen for AA on white: brand red #DA3832 = 4.57:1; brand green #43938F is only 3.62:1, so text uses its darker shade #2d7470 (5.46:1) and the brand green stays on the icon / accent bar
  const color = kind === 'up' ? 'text-[#DA3832]' : kind === 'down' ? 'text-[#2d7470]' : 'text-[#566074]', accent = kind === 'up' ? '#DA3832' : kind === 'down' ? '#43938F' : '#9aa5b8';
  return <div data-testid="net-body" data-kind={kind} className="border-l-4 pl-3" style={{ borderColor: accent }}>
    <div className={`flex flex-wrap items-baseline gap-x-2 ${color}`}><b data-testid="v-net" className="text-[32px] font-bold leading-tight tabular-nums">{v > 0 ? '+' : v < 0 ? '−' : ''}{nf(Math.abs(v), lang)}</b><span className="text-[13px]">{t(L.unit.rec)}</span></div>
    <p className={`m-0 mt-1 inline-flex items-center gap-1 text-sm font-semibold ${color}`} data-testid="net-text"><Icon className="size-4" aria-hidden="true" />{t(L.net[kind])}</p>
    <Sub>{t(L.net.hint)}</Sub><Sub>{t(L.net.note)}</Sub>
  </div>;
}

export function TtfRow({ label, g, testid }: { label: string; g: TtfGroup; testid: string }) {
  const t = useT(), { lang } = useLang(), v = ttfView(g.avgDays, g.n);
  return <li data-testid={testid} data-kind={v.kind} data-n={v.n} className="flex items-baseline justify-between gap-3 border-b border-border py-2 last:border-b-0">
    <span className="min-w-0 break-words text-sm">{label}</span>
    <span className="text-right">{v.kind === 'none' ? <b className="text-sm font-semibold text-muted-foreground" data-testid={`${testid}-value`}>{t(L.ttf.notEnough)}</b> : <><b className="text-2xl font-bold tabular-nums" data-testid={`${testid}-value`}>{nf(v.avgDays as number, lang)}</b> <span className="text-[13px] text-muted-foreground">{t(L.unit.day)}</span></>}
      <span className="block text-[13px] text-muted-foreground">{t(L.ttf.cycles(v.n))}{v.kind === 'small' && <HelpTip testid={`${testid}-warn`} name={t(L.ttf.smallHelp)} content={<p className="m-0">{t(L.ttf.smallHelp)}</p>} className="ml-1" triggerClassName="ml-1 align-middle"><Badge variant="warning-light" size="sm" className="gap-1 text-xs">{t(L.ttf.small)}<Info className="size-3" aria-hidden="true" /></Badge></HelpTip>}</span></span>
  </li>;
}

export function Overview({ stock, flow, range, today, onRange, onRetry }: { stock: Slice<StockData>; flow: Slice<FlowData>; range: ResolvedRange; today: string; onRange: (r: ResolvedRange) => void; onRetry: () => void }) {
  const t = useT(), { lang } = useLang(), th = lang === 'th';
  const s = stock.data, f = flow.data, rangeText = fmtRange(range, th), rb = { range: rangeText };
  const st = (x: Slice<unknown>): CardState => x.state;
  const rate = s?.vacancyRate;
  const placementState: CardState = flow.state === 'ok' && f && f.placement.external + f.placement.internal === 0 && f.placement.awaiting > 0 ? 'insufficient' : st(flow);
  return <>
    <Section id="a" title={t(L.secA.title)} sub={t(L.secA.sub)}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1.1fr)_minmax(0,1.8fr)]">
        <DataCard id="budget" tall accent="#1b3f78" def={L.defs.budget} title={t(L.cards.budget)} state={st(stock)} onRetry={onRetry} badges={{ stock: true, unit: 'headcount' }}>
          <Big testid="v-budget" unit={t(L.unit.hc)}>{nf(s?.budgetHc ?? 0, lang)}</Big>
          <div className="mt-auto pt-2" data-testid="budget-support">
          <Sub>{rate === null || rate === undefined ? null : <span data-testid="v-rate">{t(L.cards.rate)}: <b>{pct(rate, lang)}</b></span>}
            {s && <HelpTip testid="help-rate" name={t(L.help.about(t(L.cards.rate)))} content={<p className="m-0">{t(L.rateTip)}</p>} />}</Sub>
          {s && <Sub>{t(L.rateOf(s.vacancyHcBudgeted, s.budgetHc))}</Sub>}
          </div>
        </DataCard>
        <DataCard id="open" tall highlight accent="#306FC7" def={L.defs.open} title={t(L.cards.open)} state={st(stock)} onRetry={onRetry} badges={{ stock: true, unit: 'records' }}>
          <Big testid="v-open" unit={t(L.unit.rec)}>{nf(s?.open ?? 0, lang)}</Big>
          {s && <div className="mt-auto pt-2" data-testid="open-support"><Sub>{s.budgetHc > 0 && <span>{t(L.cards.budget)}: {nf(s.budgetHc, lang)} {t(L.unit.hc)}</span>}</Sub></div>}
        </DataCard>
        <DataCard id="plan" className="sm:col-span-2 xl:col-span-1" def={L.defs.plan} title={t(L.cards.byPlan)} state={st(stock)} onRetry={onRetry} badges={{ stock: true, unit: 'records' }}>
          {s && <PlanBar byPlan={s.byPlan} open={s.open} />}
        </DataCard>
        <DataCard id="region" className="sm:col-span-2 xl:col-span-3" def={L.defs.region} title={t(L.cards.byRegion)} state={st(stock)} onRetry={onRetry} badges={{ stock: true, unit: 'records' }}>
          {s && <RegionList rows={s.byRegion} open={s.open} />}
        </DataCard>
      </div>
    </Section>
    <Section id="b" title={t(L.secB.title)} sub={t(L.secB.sub)} aside={<DateRangePopover value={range} today={today} onChange={onRange} />}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <DataCard id="opened" tall accent="#c5ccd8" className="xl:col-span-2" def={L.defs.opened} title={t(L.cards.opened)} state={st(flow)} onRetry={onRetry} badges={{ ...rb, unit: 'records' }}><Big testid="v-opened" unit={t(L.unit.rec)}>{nf(f?.newlyOpened ?? 0, lang)}</Big></DataCard>
        <DataCard id="closed" tall accent="#c5ccd8" className="xl:col-span-2" def={L.defs.closed} title={t(L.cards.closed)} state={st(flow)} onRetry={onRetry} badges={{ ...rb, unit: 'records' }}><Big testid="v-closed" unit={t(L.unit.rec)}>{nf(f?.closed ?? 0, lang)}</Big></DataCard>
        <DataCard id="net" tall accent="#c5ccd8" className="sm:col-span-2 xl:col-span-2" def={L.defs.net} title={t(L.cards.net)} state={st(flow)} onRetry={onRetry} badges={{ ...rb, unit: 'records' }}>
          {f && <NetMovement v={f.netMovement} />}</DataCard>
        <DataCard id="placement" accent="#43938F" className="sm:col-span-2 xl:col-span-3" def={L.defs.placement} title={t(L.cards.placement)} state={placementState} onRetry={onRetry} badges={{ ...rb, unit: 'records' }}>
          {f && <div data-testid="placement-body"><ul className="m-0 list-none p-0">
            <li className="flex items-baseline justify-between gap-3 border-b border-border py-1.5 text-sm"><span>{t(L.placement.internal)}</span><b data-testid="v-pl-internal" className="text-2xl tabular-nums">{nf(f.placement.internal, lang)}</b></li>
            <li className="flex justify-between gap-3 py-1 pl-3 text-[13px] text-muted-foreground"><span>{t(L.placement.promote)}</span><b data-testid="v-pl-promote" className="tabular-nums text-foreground">{nf(f.placement.promote, lang)}</b></li>
            <li className="flex justify-between gap-3 border-b border-border py-1 pl-3 text-[13px] text-muted-foreground"><span>{t(L.placement.transfer)}</span><b data-testid="v-pl-transfer" className="tabular-nums text-foreground">{nf(f.placement.transfer, lang)}</b></li>
            <li className="flex items-baseline justify-between gap-3 py-1.5 text-sm"><span>{t(L.placement.external)}</span><b data-testid="v-pl-external" className="text-2xl tabular-nums">{nf(f.placement.external, lang)}</b></li></ul>
            {f.placement.awaiting > 0 && <Sub>{t(L.placement.awaiting(f.placement.awaiting))}</Sub>}<Sub>{t(L.placement.basis)}</Sub></div>}
        </DataCard>
        <DataCard id="ttf" accent="#F6C24A" className="sm:col-span-2 xl:col-span-3" def={L.defs.ttf} title={t(L.cards.ttf)} state={st(flow)} onRetry={onRetry} badges={{ ...rb, unit: 'days' }}>
          {f && <ul className="m-0 list-none p-0" data-testid="ttf-body"><TtfRow testid="ttf-external" label={t(L.ttf.external)} g={f.ttf.external} /><TtfRow testid="ttf-internal" label={t(L.ttf.internal)} g={f.ttf.internal} /></ul>}
        </DataCard>
      </div>
    </Section>
  </>;
}
