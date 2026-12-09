// KPI card on the shadcn Card look (https://ui.shadcn.com/docs/components/card). Flat, no gradient, no animation.
import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

const TONE = {
  blue: { bar: 'border-l-primary', num: 'text-[var(--navy)]' },
  green: { bar: 'border-l-accent', num: 'text-accent' },
  yellow: { bar: 'border-l-warning', num: 'text-warning-foreground' },
  red: { bar: 'border-l-destructive', num: 'text-destructive' },
} as const;

/**
 * KPI card. loading -> skeleton (never a 0); value null/undefined -> "ข้อมูลไม่เพียงพอ" (never 0 or "-").
 * unit = หน่วย (รายการ / คน / วัน / %), basis = one line on how it is calculated, hints = extra small lines.
 */
export function KpiCard({ label, value, unit, loading, tone = 'blue', basis, hints, onClick, cta, insufficient = 'ข้อมูลไม่เพียงพอ' }: {
  label: ReactNode; value?: ReactNode | null; unit?: string; loading?: boolean; tone?: keyof typeof TONE;
  basis?: ReactNode; hints?: ReactNode; onClick?: () => void; cta?: string; insufficient?: string;
}) {
  const t = TONE[tone];
  const body = loading ? <Skeleton className="my-1 h-8 w-24" />
    : value === null || value === undefined ? <b className="block text-base font-semibold text-muted-foreground">{insufficient}</b>
    : <b className={cn('block text-3xl font-bold leading-tight', t.num)}>{value}{unit && <span className="ml-1 text-sm font-medium text-muted-foreground">{unit}</span>}</b>;
  const cls = cn('tile flex flex-col gap-1 rounded-lg border border-border border-l-4 bg-card p-4 text-card-foreground shadow-sm', t.bar,
    onClick && 'cursor-pointer hover:border-primary hover:bg-secondary/40 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40');
  const inner = <>
    <span className="text-xs font-medium text-muted-foreground">{label}</span>
    {body}
    {!loading && basis && <small className="block text-[11px] leading-snug text-muted-foreground">{basis}</small>}
    {!loading && hints}
    {!loading && onClick && <small className="mt-1 inline-flex items-center gap-0.5 text-xs font-semibold text-primary">{cta ?? 'ดูรายการ →'}<ChevronRight className="size-3" aria-hidden="true" /></small>}
  </>;
  return onClick
    ? <div className={cls} role="button" tabIndex={0} aria-busy={loading || undefined} onClick={onClick} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } }}>{inner}</div>
    : <div className={cls} aria-busy={loading || undefined}>{inner}</div>;
}
