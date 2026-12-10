// Filter toolbar ported from kuratlielia/arc-library "filter-toolbar" (MIT) — vendor/21st/filter-toolbar/.../filter-toolbar.tsx
// Kept from the original: removable chips with focus hand-off to the neighbour / trigger, screen-reader announcement of every change,
// two-step "add filter" menu (field -> value) with roving focus, ArrowUp/Down/Home/End, type-ahead, ArrowRight to drill in, ArrowLeft / Back to return,
// Escape closes and gives focus back to the trigger, outside click closes, panel flips up / shifts when there is no room.
// Dropped: motion + arc-motion-tokens (no animation), CSS Module (now Tailwind + project tokens), the sliding highlight (plain :focus / :hover style).
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { Check, ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { T } from '@/labels';

export interface FilterChip { id: string; label: string; value?: string }
/** One value a field can take. `hint` sits at the end of the row. */
export interface FilterOption { value: string; label?: string; hint?: string | number }
export interface FilterField { id: string; label: string; options: FilterOption[] }

const optionText = (e: FilterOption) => e.label ?? e.value;
const chipText = (c: FilterChip) => (c.value ? `${c.label}: ${c.value}` : c.label);

/** Thai sentence for the live region: what was added / changed / removed. */
export function describeChange(before: FilterChip[], after: FilterChip[]): string {
  const removed = before.filter(o => !after.some(f => f.id === o.id));
  if (!after.length && removed.length > 1) return T.filter.cleared;
  const added = after.filter(f => !before.some(o => o.id === f.id));
  const changed = after.filter(f => before.some(o => o.id === f.id && o.value !== f.value));
  return [...added.map(f => T.filter.added(chipText(f))), ...changed.map(f => T.filter.changed(f.label, f.value ?? '-')), ...removed.map(o => T.filter.removed(chipText(o)))].join(' · ');
}

type Row = { key: string; label: string; meta?: ReactNode; checked?: boolean; drill?: boolean };
type FocusRequest = 'first' | 'last' | 'checked' | 'panel' | { key: string };

/** A roving list: one tab stop, arrows move, type-ahead jumps. */
function MenuList({ rows, labelledBy, onChoose, onBack, radio }: { rows: Row[]; labelledBy: string; onChoose: (row: Row, keyboard: boolean) => void; onBack?: (keyboard: boolean) => void; radio?: boolean }) {
  const list = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const [current, setCurrent] = useState(() => Math.max(0, rows.findIndex(r => r.checked)));
  const items = () => Array.from(list.current?.querySelectorAll<HTMLElement>('[data-row]') ?? []);
  const move = (item: HTMLElement | undefined) => {
    const node = list.current; if (!item || !node) return;
    item.focus({ preventScroll: true });
    if (item.offsetTop < node.scrollTop) node.scrollTop = item.offsetTop;
    else if (item.offsetTop + item.offsetHeight > node.scrollTop + node.clientHeight) node.scrollTop = item.offsetTop + item.offsetHeight - node.clientHeight;
  };
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const all = items(), index = all.indexOf(document.activeElement as HTMLElement);
    const go = (n: number) => { e.preventDefault(); move(all[n]); };
    if (e.key === 'ArrowDown') return go(index < 0 ? 0 : (index + 1) % all.length);
    if (e.key === 'ArrowUp') return go(index < 0 ? all.length - 1 : (index - 1 + all.length) % all.length);
    if (e.key === 'Home') return go(0);
    if (e.key === 'End') return go(all.length - 1);
    if (e.key === 'ArrowRight' && index >= 0 && rows[index]?.drill) { e.preventDefault(); onChoose(rows[index], true); return; }
    if (e.key === 'ArrowLeft' && onBack) { e.preventDefault(); onBack(true); return; }
    if (e.key.length === 1 && /\S/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const now = performance.now();
      typed.current = { text: now - typed.current.at < 700 ? typed.current.text + e.key.toLowerCase() : e.key.toLowerCase(), at: now };
      const off = index + (typed.current.text.length > 1 ? 0 : 1);
      const match = [...all.slice(off), ...all.slice(0, off)].find(i => (i.dataset.text ?? '').toLowerCase().startsWith(typed.current.text));
      if (match) go(all.indexOf(match));
    }
  }
  function onFocus(e: FocusEvent<HTMLDivElement>) {
    const item = (e.target as HTMLElement).closest<HTMLElement>('[data-row]');
    if (item) setCurrent(items().indexOf(item));
  }
  return <div ref={list} role="menu" aria-labelledby={labelledBy} onKeyDown={onKeyDown} onFocus={onFocus} className="flex max-h-64 flex-col gap-0.5 overflow-y-auto p-1">
    {rows.map((row, i) => <button key={row.key} type="button" role={radio ? 'menuitemradio' : 'menuitem'} aria-checked={radio ? !!row.checked : undefined}
      tabIndex={i === current ? 0 : -1} data-row={row.key} data-text={row.label}
      onPointerMove={e => { if (document.activeElement !== e.currentTarget) e.currentTarget.focus({ preventScroll: true }); }}
      onClick={(e: MouseEvent<HTMLButtonElement>) => onChoose(row, e.detail === 0)}
      className="flex w-full items-center gap-2 rounded-sm border-0 bg-transparent px-2 py-1.5 text-left text-sm text-foreground hover:bg-secondary focus-visible:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
      <span className="min-w-0 flex-1 truncate">{row.label}</span>
      {row.meta ? <span className="inline-flex max-w-[50%] min-w-0 items-center gap-1.5 text-xs text-muted-foreground">{row.meta}</span> : null}
    </button>)}
  </div>;
}

/** Room the panel may use: the viewport narrowed by any clipping ancestor. */
function roomFor(node: HTMLElement) {
  const room = { left: 0, top: 0, right: document.documentElement.clientWidth, bottom: window.innerHeight };
  for (let p = node.parentElement; p && p !== document.body; p = p.parentElement) {
    const st = getComputedStyle(p);
    if (st.overflowX === 'visible' && st.overflowY === 'visible') continue;
    const b = p.getBoundingClientRect();
    if (st.overflowX !== 'visible') { room.left = Math.max(room.left, b.left); room.right = Math.min(room.right, b.right); }
    if (st.overflowY !== 'visible') { room.top = Math.max(room.top, b.top); room.bottom = Math.min(room.bottom, b.bottom); }
  }
  return room;
}

/** "Add filter" button + popover: pick a field, then a value. A second pick for the same field replaces the first. */
export function FilterMenu({ fields, onSelect, active = [], label = T.filter.add, align = 'start' }: {
  fields: FilterField[]; onSelect: (filter: FilterChip, field: FilterField, value: string) => void; active?: FilterChip[]; label?: string; align?: 'start' | 'end';
}) {
  const id = useId(), panelId = `${id}panel`, titleId = `${id}title`;
  const root = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null);
  const focusNext = useRef<FocusRequest | null>(null);
  const [open, setOpen] = useState(false);
  const [fieldId, setFieldId] = useState<string | null>(null);
  const [place, setPlace] = useState({ up: false, shiftEnd: align === 'end' });
  const field = fields.find(f => f.id === fieldId) ?? null;

  const openMenu = useCallback((focus: FocusRequest) => { focusNext.current = focus; setFieldId(null); setOpen(true); }, []);
  const closeMenu = useCallback((restore: false | 'keyboard' | 'pointer') => {
    setOpen(false); setFieldId(null);
    if (restore) trigger.current?.focus({ preventScroll: true, focusVisible: restore === 'keyboard' } as FocusOptions);
  }, []);

  // choose a side with room (flip up / right-align) once the panel exists
  useLayoutEffect(() => {
    const btn = trigger.current, box = panel.current; if (!open || !btn || !box) return;
    const r = btn.getBoundingClientRect(), room = roomFor(root.current ?? btn), gutter = 12;
    const below = room.bottom - r.bottom, above = r.top - room.top;
    const needRight = r.left + box.offsetWidth > room.right - gutter, canRight = r.right - box.offsetWidth >= room.left + gutter;
    setPlace({ up: below < box.offsetHeight + gutter && above > below, shiftEnd: align === 'end' ? canRight || !needRight : needRight && canRight });
  }, [open, fieldId, align]);

  // focus moves into the panel once it exists: an item for keyboard users, the dialog itself for the pointer
  useLayoutEffect(() => {
    const req = focusNext.current, box = panel.current; if (!req || !box || !open) return;
    focusNext.current = null;
    if (req === 'panel') { box.focus({ preventScroll: true }); return; }
    const items = Array.from(box.querySelectorAll<HTMLElement>('[data-row]'));
    const next = req === 'first' ? items[0] : req === 'last' ? items.at(-1) : req === 'checked' ? items.find(i => i.getAttribute('aria-checked') === 'true') ?? items[0] : items.find(i => i.dataset.row === req.key) ?? items[0];
    next?.focus({ preventScroll: true });
  }, [open, fieldId]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const node = root.current, hit = e.target as Element | null;
      if (!node || (hit && node.contains(hit))) return;
      closeMenu(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [closeMenu, open]);

  function onPanelKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.defaultPrevented) return;
    const items = Array.from(panel.current?.querySelectorAll<HTMLElement>('[data-row]') ?? []);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); (e.key === 'ArrowDown' ? items[0] : items.at(-1))?.focus({ preventScroll: true }); }
    if (e.key === 'ArrowLeft' && field) { e.preventDefault(); goBack(true); }
  }
  function goBack(keyboard: boolean) { if (!field) return; focusNext.current = keyboard ? { key: field.id } : 'panel'; setFieldId(null); }
  function chooseField(row: Row, keyboard: boolean) { focusNext.current = keyboard ? 'checked' : 'panel'; setFieldId(row.key); }
  function chooseValue(row: Row, keyboard: boolean) {
    if (!field) return;
    onSelect({ id: field.id, label: field.label, value: row.label }, field, row.key);
    closeMenu(keyboard ? 'keyboard' : 'pointer');
  }

  const current = (f: FilterField) => active.find(a => a.id === f.id)?.value;
  const fieldRows: Row[] = fields.map(f => ({ key: f.id, label: f.label, drill: true,
    meta: <>{current(f) ? <span className="truncate">{current(f)}</span> : null}<ChevronRight className="size-4" aria-hidden="true" /></> }));
  const valueRows: Row[] = field ? field.options.map(o => {
    const text = optionText(o), checked = current(field) === text;
    return { key: o.value, label: text, checked, meta: o.hint != null || checked ? <>{o.hint != null ? <span className="tabular-nums">{o.hint}</span> : null}<Check className={cn('size-4 text-foreground', !checked && 'opacity-0')} aria-hidden="true" /></> : null };
  }) : [];

  return <div ref={root} className="relative inline-block"
    onKeyDown={e => { if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); closeMenu('keyboard'); } }}
    onBlur={e => { const next = e.relatedTarget as Node | null; if (open && next && !root.current?.contains(next)) closeMenu(false); }}>
    <button ref={trigger} type="button" data-filter-trigger="" aria-haspopup="dialog" aria-expanded={open} aria-controls={panelId}
      onClick={e => { if (open) closeMenu(false); else openMenu(e.detail === 0 ? 'first' : 'panel'); }}
      onKeyDown={e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); openMenu(e.key === 'ArrowDown' ? 'first' : 'last'); } }}
      className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border border-primary bg-card px-3 text-sm font-semibold text-primary hover:bg-secondary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40">
      <Plus className="size-4" aria-hidden="true" />{label}
    </button>
    {open && <div ref={panel} id={panelId} role="dialog" aria-labelledby={titleId} tabIndex={-1} onKeyDown={onPanelKeyDown}
      className={cn('absolute z-40 w-64 max-w-[calc(100vw-1.5rem)] rounded-md border border-border bg-popover text-popover-foreground shadow-md focus-visible:outline-none', place.up ? 'bottom-full mb-1' : 'top-full mt-1', place.shiftEnd ? 'right-0' : 'left-0')}>
      <div className="flex items-center gap-1 border-b border-border px-2 py-1.5">
        {field && <button type="button" aria-label={T.filter.back} onClick={e => goBack(e.detail === 0)} className="inline-flex size-7 items-center justify-center rounded-sm border-0 bg-transparent text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><ChevronLeft className="size-4" aria-hidden="true" /></button>}
        <span id={titleId} className="text-sm font-semibold">{field ? field.label : label}</span>
      </div>
      {field ? <MenuList key={field.id} rows={valueRows} labelledBy={titleId} radio onChoose={chooseValue} onBack={goBack} /> : <MenuList key="fields" rows={fieldRows} labelledBy={titleId} onChoose={chooseField} />}
    </div>}
  </div>;
}

export interface FilterToolbarProps {
  filters: FilterChip[];
  onRemove: (id: string) => void;
  onClearAll?: () => void;
  /** show "ล้างตัวกรอง" even when there is no chip (e.g. only a search text is set) */
  canClear?: boolean;
  alert?: boolean;
  /** leading control (search box) */
  start?: ReactNode;
  /** trailing controls (Export ...) */
  children?: ReactNode;
  /** result counter, announced politely */
  count?: ReactNode;
  addFilter?: { fields: FilterField[]; onAdd: (filter: FilterChip, field: FilterField, value: string) => void; label?: string; align?: 'start' | 'end' };
  label?: string;
}

export function FilterToolbar({ filters, onRemove, onClearAll, canClear, alert, start, children, count, addFilter, label = T.filter.group }: FilterToolbarProps) {
  const root = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<number | null>(null);
  const [seen, setSeen] = useState(filters);
  const [message, setMessage] = useState('');
  if (seen !== filters) { setSeen(filters); const next = describeChange(seen, filters); if (next) setMessage(next); }
  // a removed chip hands focus to its neighbour, or to the Add filter trigger once the list is empty
  useLayoutEffect(() => {
    const index = pendingFocus.current, node = root.current; if (index === null || !node) return;
    pendingFocus.current = null;
    const next = filters[Math.min(index, filters.length - 1)];
    (next ? node.querySelector<HTMLElement>(`[data-chip-remove="${CSS.escape(next.id)}"]`) : node.querySelector<HTMLElement>('[data-filter-trigger]'))?.focus({ preventScroll: true });
  }, [filters]);
  const showClear = (canClear ?? filters.length > 0) && !!onClearAll;
  return <div ref={root} role="group" aria-label={label} className="mb-3 flex flex-col gap-2 rounded-lg border border-border bg-card p-3 shadow-sm">
    <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
      {start}
      {addFilter && <FilterMenu fields={addFilter.fields} onSelect={addFilter.onAdd} active={filters} label={addFilter.label} align={addFilter.align} />}
      {children}
      {showClear && <button type="button" onClick={() => { pendingFocus.current = -1; onClearAll?.(); }}
        className={cn('inline-flex h-9 items-center whitespace-nowrap rounded-md border border-transparent bg-transparent px-3 text-sm font-semibold text-primary hover:bg-secondary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40', alert && 'border-destructive text-destructive')}>{T.filter.clearAll}</button>}
      <span className="col-span-2 text-sm text-muted-foreground sm:ml-auto sm:whitespace-nowrap">{count}</span>
    </div>
    <div role="list" aria-label={T.filter.active} className="flex min-h-7 flex-wrap items-center gap-2">
      {filters.map((c, index) => <span role="listitem" key={c.id} className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-secondary py-0.5 pl-3 pr-1 text-xs font-medium text-secondary-foreground">
        <span>{c.label}{c.value ? <><span aria-hidden="true"> · </span><span className="font-semibold">{c.value}</span></> : null}</span>
        <button type="button" data-chip-remove={c.id} aria-label={T.filter.remove(chipText(c))} onClick={e => { if (document.activeElement === e.currentTarget) pendingFocus.current = index; onRemove(c.id); }}
          className="hit inline-flex size-5 items-center justify-center rounded-full border-0 bg-transparent text-secondary-foreground hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X className="size-3" aria-hidden="true" /></button>
      </span>)}
      {filters.length === 0 && <span className="text-xs text-muted-foreground">{T.filter.none}</span>}
    </div>
    <span className="sr-only" role="status" aria-live="polite">{message}</span>
  </div>;
}
