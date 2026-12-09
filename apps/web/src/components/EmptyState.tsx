import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Inbox, SearchX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { T } from '../labels';
import { cn } from '@/lib/utils';

/**
 * kind: empty = ไม่มีข้อมูล | filtered = ตัวกรองไม่มีผลลัพธ์ (ปุ่ม "ล้างตัวกรอง") | error = โหลดไม่สำเร็จ (ปุ่ม "ลองใหม่") | unconfigured = ยังไม่ได้กำหนดค่า
 */
export function EmptyState({ kind, message, onClear, onRetry, children, className }: { kind: 'empty' | 'filtered' | 'error' | 'unconfigured' | 'ok'; message?: ReactNode; onClear?: () => void; onRetry?: () => void; children?: ReactNode; className?: string }) {
  const text = message ?? { empty: T.emptyState.empty, filtered: T.emptyState.filtered, error: T.emptyState.error, unconfigured: T.emptyState.unconfigured, ok: '' }[kind];
  const Icon = { empty: Inbox, filtered: SearchX, error: AlertTriangle, unconfigured: Inbox, ok: CheckCircle2 }[kind];
  const title = kind === 'empty' || kind === 'error' || kind === 'unconfigured' ? T.emptyState.title[kind] : null; // filtered / ok: the description alone says it
  return <div className={cn('flex min-h-0 flex-col items-center gap-2 rounded-lg border border-dashed border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground', kind === 'error' && 'border-destructive text-destructive', className)} role={kind === 'error' ? 'alert' : 'status'}>
    <Icon className="size-6" aria-hidden="true" />
    {title && <div className="font-semibold text-foreground">{title}</div>}
    {text && <div>{text}</div>}
    {kind === 'filtered' && !message && <div className="text-xs">{T.emptyState.filteredHint}</div>}
    {kind === 'filtered' && onClear && <Button variant="secondary" className="mt-1" onClick={onClear}>{T.emptyState.clear}</Button>}
    {kind === 'error' && onRetry && <Button variant="secondary" className="mt-1" onClick={onRetry}>{T.emptyState.retry}</Button>}
    {children}
  </div>;
}
