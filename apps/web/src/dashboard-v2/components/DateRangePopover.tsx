// Date Range popover: presets + Custom (react-day-picker 10 in range mode, Asia/Bangkok civil dates).
import { useEffect, useRef, useState } from 'react';
import * as D from '@radix-ui/react-dialog';
import { DayPicker, type DateRange as RdpRange } from 'react-day-picker';
import { th as dfTh } from 'react-day-picker/locale';
import { enUS } from 'react-day-picker/locale';
import 'react-day-picker/style.css';
import { CalendarDays, Check } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { useLang, useT } from '../ctx';
import { L } from '../labels';
import { customRange, fmtRange, presetRange, PRESETS, type ResolvedRange, type CivilDate } from '../dates';

// react-day-picker returns local-midnight Dates; the Y/M/D parts the user clicked are the civil date we want (no time-zone conversion).
const toCivil = (d: Date): CivilDate => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** short (<=700px high) or narrow (<=480px wide) viewport: the Custom calendar opens as a centred dialog instead of an anchored popover, so nothing is clipped and no nested scrolling is needed */
const COMPACT = '(max-height: 700px), (max-width: 480px)';
const useCompact = () => { const [c, setC] = useState(() => typeof matchMedia === 'function' && matchMedia(COMPACT).matches); useEffect(() => { const m = matchMedia(COMPACT), f = () => setC(m.matches); m.addEventListener('change', f); f(); return () => m.removeEventListener('change', f); }, []); return c; };
const fromCivil = (c: CivilDate) => { const [y, m, d] = c.split('-').map(Number); return new Date(y, m - 1, d); };

export function DateRangePopover({ value, today, onChange }: { value: ResolvedRange; today: CivilDate; onChange: (r: ResolvedRange) => void }) {
  const t = useT(), { lang } = useLang(), th = lang === 'th';
  const [open, setOpen] = useState(false), [custom, setCustom] = useState(false), [draft, setDraft] = useState<RdpRange | undefined>(undefined);
  const compact = useCompact(), trigRef = useRef<HTMLButtonElement>(null), dlg = open && custom && compact;
  const incomplete = value.partial && value.preset !== 'custom';
  const label = t(L.range.presets[value.preset]);
  const chip = value.preset === 'thisWeek' ? t(L.range.weekToDate) : value.preset === 'thisMonth' ? t(L.partial.month) : value.preset === 'thisQuarter' ? t(L.partial.quarter) : t(L.range.partial);
  const choose = (p: Exclude<typeof PRESETS[number], 'custom'>) => { onChange(presetRange(p, today)); setOpen(false); setCustom(false); };
  const applyCustom = () => { if (draft?.from) { onChange(customRange(toCivil(draft.from), toCivil(draft.to ?? draft.from))); setOpen(false); setCustom(false); } };
  const customBody = <div data-testid="range-custom">
        <p className="m-0 mb-2 text-[13px] text-muted-foreground">{t(L.range.pick)}</p>
        <DayPicker mode="range" selected={draft} onSelect={setDraft} locale={th ? dfTh : enUS} weekStartsOn={1} defaultMonth={fromCivil(value.from)} max={31 * 12} endMonth={fromCivil(today)} disabled={{ after: fromCivil(today) }}
          style={{ ['--rdp-accent-color' as string]: '#306FC7', ['--rdp-accent-background-color' as string]: '#e8f0fb' }} />
        <div className="sticky bottom-0 -mx-4 -mb-4 mt-3 flex justify-end gap-2 border-t border-border bg-white px-4 pb-4 pt-3">
          <button type="button" onClick={() => setCustom(false)} className="min-h-10 rounded-md border border-input bg-white px-3 text-sm max-lg:min-h-11">{t(L.range.cancel)}</button>
          <button type="button" data-testid="range-apply" disabled={!draft?.from} onClick={applyCustom} className="min-h-10 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground disabled:opacity-50 max-lg:min-h-11">{t(L.range.apply)}</button>
        </div>
      </div>;
  return <><Popover open={open && !dlg} onOpenChange={o => { setOpen(o); if (!o) setCustom(false); }}>
    <PopoverTrigger asChild>
      <button ref={trigRef} type="button" data-testid="range-trigger" className="inline-flex min-h-11 flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md border border-input bg-white px-3 py-1.5 text-left text-sm text-foreground hover:bg-[var(--blue-l)] max-sm:w-full">
        <CalendarDays className="size-4 shrink-0 text-primary" aria-hidden="true" />
        <span className="text-[13px] text-muted-foreground">{t(L.range.label)}</span><b className="font-semibold">{label}</b><span className="text-[13px] text-muted-foreground tabular-nums" data-testid="range-dates">({fmtRange(value, th)})</span>
        {incomplete && <Badge variant="warning-light" size="sm" className="text-xs" data-testid="range-partial" title={t(L.range.partial)}>{chip}</Badge>}
      </button>
    </PopoverTrigger>
    <PopoverContent align="start" className={cn('v2-pop max-h-[min(85vh,var(--radix-popover-content-available-height))] max-w-[calc(100vw-1rem)] overflow-auto overscroll-contain', custom ? 'w-auto' : 'w-[22rem] max-w-[95vw]')} collisionPadding={8} data-testid="range-popover">
      {!custom ? <ul className="m-0 flex list-none flex-col gap-0.5 p-0" aria-label={t(L.range.label)}>
        {PRESETS.map(p => <li key={p}><button type="button" data-preset={p} aria-pressed={value.preset === p}
          onClick={() => (p === 'custom' ? (setDraft({ from: fromCivil(value.from), to: fromCivil(value.to) }), setCustom(true)) : choose(p))}
          className={cn('flex min-h-10 w-full items-center justify-between gap-3 rounded px-2.5 text-left text-sm hover:bg-[var(--blue-l)] max-lg:min-h-11', value.preset === p && 'bg-[var(--blue-l)] font-semibold text-[var(--blue-d)]')}>
          {<span className="inline-flex items-center gap-1.5">{value.preset === p ? <Check className="size-4 text-primary" aria-hidden="true" /> : <span className="size-4" aria-hidden="true" />}{t(L.range.presets[p])}</span>}
          {p !== 'custom' && <span className="text-[13px] text-muted-foreground tabular-nums">{fmtRange(presetRange(p, today), th)}</span>}</button></li>)}
      </ul> : customBody}
    </PopoverContent>
  </Popover>
    <D.Root open={dlg} onOpenChange={o => { if (!o) { setOpen(false); setCustom(false); } }}><D.Portal>
      <D.Overlay className="fixed inset-0 z-[70] bg-black/40" />
      <D.Content data-testid="range-dialog" aria-describedby={undefined} onCloseAutoFocus={e => { e.preventDefault(); trigRef.current?.focus(); }}
        className="v2-pop fixed left-1/2 top-1/2 z-[71] max-h-[calc(100dvh-1rem)] w-auto max-w-[calc(100vw-1rem)] -translate-x-1/2 -translate-y-1/2 overflow-auto overscroll-contain rounded-lg border border-border bg-white p-4 shadow-xl focus-visible:outline-none">
        <D.Title className="m-0 mb-1 text-base font-bold text-[var(--navy)]">{t(L.range.label)}</D.Title>
        {customBody}
      </D.Content></D.Portal></D.Root></>;
}
