import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
/** primary KPI value: 32px bold tabular, unit beside it in 13px muted */
export const Big = ({ children, unit, tone, testid }: { children: ReactNode; unit?: ReactNode; tone?: 'default' | 'good' | 'bad'; testid?: string }) =>
  <div className="flex flex-wrap items-baseline gap-x-2"><b data-testid={testid} className={cn('text-[32px] font-bold leading-tight tabular-nums', tone === 'bad' ? 'text-[var(--red-d)]' : tone === 'good' ? 'text-[var(--green-d)]' : 'text-foreground')}>{children}</b>{unit && <span className="text-[13px] text-muted-foreground">{unit}</span>}</div>;
export const Sub = ({ children }: { children: ReactNode }) => <p className="m-0 mt-1 text-[13px] leading-snug text-muted-foreground">{children}</p>;
