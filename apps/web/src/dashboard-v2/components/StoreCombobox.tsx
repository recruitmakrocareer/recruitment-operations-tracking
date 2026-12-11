// Searchable Store combobox (ARIA 1.2 combobox + listbox, keyboard, type-to-filter, clear). Built with existing deps only.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useT } from '../ctx';
import { L } from '../labels';

export interface StoreOpt { code: string; name: string }
const MAX = 50;

export function StoreCombobox({ stores, value, onChange, inputId }: { stores: StoreOpt[]; value: string; onChange: (code: string) => void; inputId: string }) {
  const t = useT(), id = useId(), inputRef = useRef<HTMLInputElement>(null), wrapRef = useRef<HTMLDivElement>(null);
  const sel = stores.find(s => s.code === value), selText = sel ? `${sel.code} · ${sel.name}` : '';
  const [open, setOpen] = useState(false), [q, setQ] = useState(''), [act, setAct] = useState(0);
  const typing = open && q !== '';
  const matches = useMemo(() => { const k = q.trim().toLowerCase(); return k ? stores.filter(s => s.code.toLowerCase().includes(k) || s.name.toLowerCase().includes(k)) : stores; }, [q, stores]);
  const shown = matches.slice(0, MAX), opts = [{ code: '', name: t(L.filters.allStores) }, ...shown];
  useEffect(() => { if (!open) return; const h = (e: MouseEvent) => { if (!wrapRef.current?.contains(e.target as Node)) { setOpen(false); setQ(''); } }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h); }, [open]);
  const pick = (code: string) => { onChange(code); setOpen(false); setQ(''); };
  const optId = (i: number) => `${id}-o${i}`;
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (!open) { setOpen(true); setAct(0); } else setAct(a => Math.min(a + 1, opts.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (open) setAct(a => Math.max(a - 1, 0)); }
    else if (e.key === 'Home' && open) { e.preventDefault(); setAct(0); }
    else if (e.key === 'End' && open) { e.preventDefault(); setAct(opts.length - 1); }
    else if (e.key === 'Enter' && open) { e.preventDefault(); pick(opts[act]?.code ?? ''); }
    else if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setOpen(false); setQ(''); }
    else if (e.key === 'Tab') { setOpen(false); setQ(''); }
  };
  return <div ref={wrapRef} className="relative min-w-0 flex-1 sm:flex-none" data-testid="f-store-wrap">
    <div className="relative">
      <input ref={inputRef} id={inputId} type="text" role="combobox" data-testid="f-store" aria-expanded={open} aria-haspopup="listbox" aria-controls={open ? `${id}-lb` : undefined} aria-autocomplete="list" aria-activedescendant={open && opts[act] ? optId(act) : undefined} autoComplete="off"
        placeholder={t(L.fx.searchStore)} value={typing ? q : open ? '' : selText} data-value={value}
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onChange={e => { setQ(e.target.value); setAct(0); setOpen(true); }} onKeyDown={onKey}
        className="min-h-9 w-full min-w-0 sm:min-w-[15rem] rounded-md border border-input bg-white py-0 pl-2 pr-16 text-sm placeholder:text-muted-foreground max-lg:min-h-11" />
      <span className="absolute inset-y-0 right-1 flex items-center">
        {value && <button type="button" data-testid="f-store-clear" aria-label={t(L.fx.clearOne(t(L.filters.store)))} onClick={() => { pick(''); inputRef.current?.focus(); }} className="inline-flex size-8 items-center justify-center rounded text-muted-foreground hover:text-foreground max-lg:size-11"><X className="size-4" aria-hidden="true" /></button>}
        <ChevronDown className="mx-1 size-4 text-muted-foreground" aria-hidden="true" />
      </span>
    </div>
    {open && <div className="absolute z-40 mt-1 w-full min-w-[18rem] rounded-md border border-border bg-white shadow-lg">
      <ul id={`${id}-lb`} role="listbox" aria-label={t(L.filters.store)} data-testid="f-store-list" className="m-0 max-h-72 list-none overflow-auto p-1">
        {opts.map((o, i) => <li key={o.code || 'all'} id={optId(i)} role="option" aria-selected={o.code === value} data-code={o.code} onMouseDown={e => e.preventDefault()} onClick={() => pick(o.code)} onMouseMove={() => setAct(i)}
          className={cn('flex min-h-9 cursor-pointer items-center rounded px-2 text-sm max-lg:min-h-11', i === act && 'bg-[var(--blue-l)]', o.code === value && 'font-semibold')}>{o.code ? <span className="break-words"><b className="tabular-nums">{o.code}</b> · {o.name}</span> : o.name}</li>)}
      </ul>
      {(matches.length === 0 || matches.length > MAX) && <div role="status" data-testid={matches.length === 0 ? 'f-store-empty' : 'f-store-more'} className="border-t border-border px-3 py-2 text-[13px] text-muted-foreground">{matches.length === 0 ? t(L.fx.noMatch) : t(L.fx.more(MAX))}</div>}
    </div>}
  </div>;
}
