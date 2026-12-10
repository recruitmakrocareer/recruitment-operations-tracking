// KPI cards composed from shadcn/ui Card + Skeleton primitives.
import type { KeyboardEvent, ReactNode } from 'react';
import { ChevronRight, Info } from 'lucide-react';
import { InfoTip } from '@/components/ui/tooltip';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { T, KPI, biParts } from '@/labels';

const TONE = {
  blue: { bar: 'border-l-primary', num: 'text-[var(--navy)]' },
  green: { bar: 'border-l-accent', num: 'text-accent' },
  yellow: { bar: 'border-l-warning', num: 'text-warning-foreground' },
  red: { bar: 'border-l-destructive', num: 'text-destructive' },
} as const;

/** States: loading -> skeleton (never a 0) | error -> message + retry button | empty -> "ไม่พบข้อมูล" | null value -> "ข้อมูลไม่เพียงพอ" | badge -> small note such as "ใช้อ้างอิงเบื้องต้น".
 *  `unitKind` says what the number counts (records / people / days / percent / groups) and is exposed as data-unit. */
export function KpiCard({ label, value, unit, unitKind, loading, error, onRetry, empty, badge, tone = 'blue', basis, hints, onClick, cta, insufficient = T.common.insufficient, info, infoLabel = biParts(KPI.info).main }: {
  label: ReactNode; value?: ReactNode | null; unit?: string; unitKind?: 'records' | 'people' | 'days' | 'percent' | 'groups'; loading?: boolean; error?: boolean; onRetry?: () => void; empty?: boolean; badge?: ReactNode; tone?: keyof typeof TONE;
  basis?: ReactNode; hints?: ReactNode; onClick?: () => void; cta?: string; insufficient?: string;
  /** ⓘ tooltip (reachable by keyboard): what the number counts, in both languages */ info?: ReactNode; infoLabel?: string;
}) {
  const t = TONE[tone];
  const body = loading ? <Skeleton className="my-1 h-8 w-24" />
    : error ? <span role="alert" className="flex flex-wrap items-center gap-2"><b className="text-base font-semibold text-destructive">{T.dash.cardError}</b>{onRetry && <Button type="button" size="sm" variant="secondary" onClick={e => { e.stopPropagation(); onRetry(); }} onKeyDown={e => e.stopPropagation()}>{T.emptyState.retry}</Button>}</span>
    : empty ? <b className="block text-base font-semibold text-muted-foreground">{T.dash.cardEmpty}</b>
    : value === null || value === undefined ? <b className="block text-base font-semibold text-muted-foreground">{insufficient}</b>
    : <b className={cn('block text-3xl font-bold leading-tight tabular-nums', t.num)}>{value}{unit && <span className="ml-1 text-sm font-medium text-muted-foreground">{unit}</span>}</b>;
  const className = cn('tile flex flex-col border-l-4 transition-colors', t.bar,
    onClick && 'cursor-pointer hover:border-primary hover:bg-secondary/40 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40');
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick?.(); } };
  const clickable = onClick && !error && !empty && !loading;
  return <Card className={className} data-unit={unitKind} data-state={loading ? 'loading' : error ? 'error' : empty ? 'empty' : 'ok'} aria-busy={loading || undefined} role={clickable ? 'button' : undefined} tabIndex={clickable ? 0 : undefined} onClick={clickable ? onClick : undefined} onKeyDown={clickable ? onKeyDown : undefined}>
    <CardHeader className="gap-1 p-4 pb-1"><CardTitle className="flex items-start justify-between gap-2 break-words text-xs font-medium text-muted-foreground"><span className="min-w-0" title={typeof label === 'string' ? label : undefined}>{label}</span>
      {info && <InfoTip trigger={<button type="button" aria-label={infoLabel} onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()} className="hit shrink-0 rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"><Info className="size-3.5" aria-hidden="true" /></button>}>{info}</InfoTip>}</CardTitle></CardHeader>
    <CardContent className="flex flex-col gap-1 p-4 pt-1">
      {body}
      {!loading && badge && <Badge variant="warning-light" className="w-fit">{badge}</Badge>}
      {!loading && basis && <small title={typeof basis === 'string' ? basis : undefined} className="block break-words text-[11px] leading-snug text-muted-foreground">{basis}</small>}
      {!loading && hints}
      {!loading && clickable && <small className="mt-1 inline-flex items-center gap-0.5 text-xs font-semibold text-primary">{cta ?? T.common.viewList}<ChevronRight className="size-3" aria-hidden="true" /></small>}
    </CardContent>
  </Card>;
}
