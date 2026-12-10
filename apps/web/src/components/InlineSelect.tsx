// Inline-edit select for table cells: shadcn Select + visible Saving / Saved / Error state inside the cell.
import { AlertCircle, Check, Loader2 } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { T } from '@/labels';

export type CellState = 'idle' | 'saving' | 'saved' | 'error';
const NONE = '__empty__'; // Radix Select cannot hold an empty-string value
export interface InlineOption { value: string; label: string; short?: string } // short = text shown in the cell; label = full text in the dropdown and tooltip

export function InlineSelect({ value, options, emptyLabel, emptyShort, onChange, state = 'idle', ariaLabel, disabled }: {
  value: string; options: InlineOption[]; emptyLabel: string; emptyShort?: string; onChange: (v: string | null) => void; state?: CellState; ariaLabel: string; disabled?: boolean;
}) {
  const sel = options.find(o => o.value === value); const label = sel?.label;
  const shown = sel ? (sel.short ?? sel.label) : value ? value : (emptyShort ?? emptyLabel);
  return <div className="inlsel">
    <Select value={value || NONE} onValueChange={v => onChange(v === NONE ? null : v)} disabled={disabled || state === 'saving'}>
      <SelectTrigger className={cn('qe h-8 w-auto max-w-full justify-start gap-1 rounded-md border-transparent bg-transparent px-2 -mx-2 text-sm hover:bg-secondary focus-visible:bg-secondary focus-visible:ring-2 focus-visible:ring-ring max-[900px]:h-11 max-[900px]:mx-0', state === 'error' && 'border-destructive')} aria-label={ariaLabel} title={label ?? (value || emptyLabel)}>
        <SelectValue>{shown}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>{emptyLabel}</SelectItem>
        {options.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
    <span className="cellstate" role="status" aria-live="polite">
      {state === 'saving' && <><Loader2 aria-hidden="true" />{T.common.saving}</>}
      {state === 'saved' && <span className="ok"><Check aria-hidden="true" />{T.common.savedCell}</span>}
      {state === 'error' && <span className="err"><AlertCircle aria-hidden="true" />{T.common.saveFailed}</span>}
    </span>
  </div>;
}
