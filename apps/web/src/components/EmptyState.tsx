import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Inbox, SearchX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { T } from '../labels';
import { cn } from '@/lib/utils';

const ICON = { empty: Inbox, filtered: SearchX, error: AlertTriangle, unconfigured: Inbox, ok: CheckCircle2 } as const;

/** kind: empty = ไม่มีข้อมูล | filtered = ตัวกรองไม่มีผลลัพธ์ | error = โหลดไม่สำเร็จ | unconfigured = ยังไม่ได้กำหนดค่า | ok = เสร็จครบ */
export function EmptyState({ kind, message, onClear, onRetry, children, className }: {
  kind: 'empty' | 'filtered' | 'error' | 'unconfigured' | 'ok';
  message?: ReactNode; onClear?: () => void; onRetry?: () => void; children?: ReactNode; className?: string;
}) {
  const text = message ?? { empty: T.emptyState.empty, filtered: T.emptyState.filtered, error: T.emptyState.error, unconfigured: T.emptyState.unconfigured, ok: '' }[kind];
  const Icon = ICON[kind];
  const title = kind === 'empty' || kind === 'error' || kind === 'unconfigured' ? T.emptyState.title[kind] : null; // filtered / ok: the description alone
  const actions = <>
    {kind === 'filtered' && onClear && <Button variant="secondary" onClick={onClear}>{T.emptyState.clear}</Button>}
    {kind === 'error' && onRetry && <Button variant="secondary" onClick={onRetry}>{T.emptyState.retry}</Button>}
    {children}
  </>;
  return <Empty className={cn('min-h-0 rounded-xl border border-dashed border-border bg-card px-5 py-6 shadow-sm', kind === 'error' && 'border-destructive/40', className)} role={kind === 'error' ? 'alert' : 'status'}>
    <EmptyHeader>
      <EmptyMedia variant="icon" className={kind === 'error' ? 'bg-destructive/10 text-destructive' : undefined}><Icon aria-hidden="true" /></EmptyMedia>
      {title && <EmptyTitle>{title}</EmptyTitle>}
      <EmptyDescription className={kind === 'error' ? 'text-destructive' : undefined}>{text}</EmptyDescription>
      {kind === 'filtered' && !message && <EmptyDescription className="-mt-1 text-xs">{T.emptyState.filteredHint}</EmptyDescription>}
    </EmptyHeader>
    {(kind === 'filtered' && onClear) || (kind === 'error' && onRetry) || children ? <EmptyContent>{actions}</EmptyContent> : null}
  </Empty>;
}
