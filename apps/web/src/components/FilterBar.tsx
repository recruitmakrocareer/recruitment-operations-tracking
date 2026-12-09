// Filter toolbar: search + selects + export in one card, active-filter chips underneath. shadcn Input / Select / Button / Badge.
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

const ALL = '__all__'; // Radix Select cannot hold an empty-string value

/** one filter dropdown: '' = "all" (the URL / API contract stays ''), other values pass through unchanged */
export function FilterSelect({ value, onChange, options, allLabel, ariaLabel, className }: {
  value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; allLabel: string; ariaLabel: string; className?: string;
}) {
  const label = value ? options.find(o => o.value === value)?.label ?? value : allLabel;
  return <Select value={value || ALL} onValueChange={v => onChange(v === ALL ? '' : v)}>
    <SelectTrigger aria-label={ariaLabel} title={ariaLabel} className={cn('w-full sm:w-auto sm:min-w-32 sm:max-w-48', value && 'border-primary bg-secondary', className)}><SelectValue>{label}</SelectValue></SelectTrigger>
    <SelectContent><SelectItem value={ALL}>{allLabel}</SelectItem>{options.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
  </Select>;
}

/** filter controls in work order + count + active-filter chips. Children = the controls (search first, export last). */
export function FilterBar({ children, count, chips, onClear, hasFilter, alert }: {
  children: ReactNode; count: ReactNode; chips?: { key: string; text: string; onRemove: () => void }[]; onClear?: () => void; hasFilter?: boolean; alert?: boolean;
}) {
  return <>
    <div role="search" aria-label="ตัวกรองรายการ" className="mb-3 grid grid-cols-2 items-center gap-2 rounded-lg border border-border bg-card p-3 shadow-sm sm:flex sm:flex-wrap">
      {children}
      {hasFilter && onClear && <Button variant="secondary" onClick={onClear} className={cn(alert && 'border-destructive text-destructive')}>ล้างตัวกรอง</Button>}
      <span className="col-span-2 text-sm text-muted-foreground sm:ml-auto sm:whitespace-nowrap" aria-live="polite">{count}</span>
    </div>
    {chips && chips.length > 0 && <div className="mb-3 flex flex-wrap items-center gap-2" aria-label="ตัวกรองที่ใช้อยู่">
      {chips.map(c => <Badge key={c.key} variant="primary-light" size="lg" className="border-primary py-1 pl-3 pr-1">{c.text}
        <button type="button" aria-label={`ลบตัวกรอง ${c.text}`} onClick={c.onRemove} className="inline-flex size-5 items-center justify-center rounded-full border-0 bg-transparent text-secondary-foreground hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"><X className="size-3" aria-hidden="true" /></button>
      </Badge>)}
    </div>}
  </>;
}
