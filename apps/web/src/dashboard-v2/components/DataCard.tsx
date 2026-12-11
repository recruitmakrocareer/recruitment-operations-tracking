// KPI / data card standard for every V2 card: header (label + metric definition + unit chip), context badge line, body, and the four mandatory states.
//   one header layout, one min height per group, one value style (see Metric.tsx), one unit vocabulary: headcount / records / cycles / percent / days.
import type { ReactNode } from 'react';
import { Info, RefreshCw } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { HelpTip } from './HelpTip';
import { cn } from '@/lib/utils';
import { useLang, useT } from '../ctx';
import { fmtAsOf } from '../dates';
import { MOCK_NOW_MS } from '../fixtures';
import { L, type Bi } from '../labels';

export type CardState = 'loading' | 'empty' | 'error' | 'insufficient' | 'ok';
export type Unit = 'records' | 'headcount' | 'cycles' | 'percent' | 'days';
export interface Badges { stock?: boolean; range?: string; unit?: Unit }
const UNIT_LABEL: Record<Unit, Bi> = { records: L.badges.records, headcount: L.badges.headcount, cycles: L.badges.cycles, percent: { th: '%', en: '%' }, days: L.badges.days };

export function DataCard({ id, title, state, onRetry, badges, className, highlight, accent, def, tall, children }: { id: string; title: string; state: CardState; onRetry?: () => void; badges?: Badges; className?: string; highlight?: boolean; /** left accent colour (Rev02 card edge) */ accent?: string; /** metric definition (tooltip) */ def?: Bi; /** reserve two title lines so values stay aligned across a row of narrow cards */ tall?: boolean; children: ReactNode }) {
  const t = useT(), { lang } = useLang();
  return <section data-testid={`card-${id}`} data-state={state} aria-labelledby={`h-${id}`} aria-busy={state === 'loading'}
    style={state === 'error' ? undefined : accent ? { borderLeftWidth: 4, borderLeftColor: accent } : undefined}
    className={cn('flex min-h-[148px] min-w-0 flex-col rounded-xl border bg-card p-4 shadow-[var(--sh)]', highlight ? 'border-primary/50 bg-[var(--blue-l)]' : 'border-border', state === 'error' && 'border-t-4 border-t-[var(--red)]', className)}>
    <div className={cn('flex items-start justify-between gap-2', tall && '[@media(min-width:1280px)_and_(max-width:1439px)]:min-h-10')}>
      <h3 id={`h-${id}`} className="m-0 flex min-w-0 items-center gap-1 text-[14px] font-semibold leading-snug text-foreground">
        <span className="min-w-0 break-words">{title}</span>
        {def && <HelpTip testid={`def-${id}`} name={t(L.help.about(title))} content={<p className="m-0">{t(def)}</p>} />}
      </h3>
      {badges?.unit && <Badge variant="secondary" size="lg" className="shrink-0 text-[13px]" data-badge="unit">{t(UNIT_LABEL[badges.unit])}</Badge>}
    </div>
    {(badges?.stock || badges?.range) && <div className="mt-1 flex flex-wrap items-center gap-1">
      {badges.stock && <Badge variant="primary-light" size="lg" className="text-[13px]" data-badge="stock">{t(L.header.as_of)} {fmtAsOf(MOCK_NOW_MS, lang === 'th')}</Badge>}
      {badges.range && <Badge size="lg" data-badge="range" className="text-[13px] border-[var(--green)]/40 bg-[var(--green-l)] text-[#1f5a56]">{t(L.badges.range)}: {badges.range}</Badge>}
    </div>}
    <div className="mt-2 flex min-h-[64px] flex-1 flex-col">
      {state === 'loading' && <div role="status" aria-label={t(L.state.loading)} data-testid="state-loading" className="space-y-2"><Skeleton className="h-9 w-24" /><Skeleton className="h-3 w-full" /><Skeleton className="h-3 w-2/3" /><span className="sr-only">{t(L.state.loading)}</span></div>}
      {state === 'empty' && <div role="status" data-testid="state-empty" className="py-2 text-center"><b className="block text-3xl leading-none text-[#566074]" aria-hidden="true">—</b><p className="m-0 mt-2 text-sm text-muted-foreground">{t(L.state.empty)}</p></div>}
      {state === 'insufficient' && <div role="status" data-testid="state-insufficient" className="py-2"><b className="block text-3xl leading-none text-foreground" aria-hidden="true">—</b><Badge variant="warning" size="xl" className="mt-2">{t(L.state.insufficient)}</Badge><p className="mt-2 mb-0 text-[13px] text-muted-foreground">{t(L.state.insufficientHint)}</p></div>}
      {state === 'error' && <div role="alert" data-testid="state-error" className="py-1"><p className="m-0 mb-2 text-sm font-semibold text-[var(--red-d)]">{t(L.state.error)}</p>
        <button type="button" onClick={onRetry} data-testid="retry" className="inline-flex min-h-10 items-center gap-1 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-[var(--blue-d)] max-lg:min-h-11"><RefreshCw className="size-3.5" aria-hidden="true" />{t(L.state.retry)}</button></div>}
      {state === 'ok' && children}
    </div>
  </section>;
}
