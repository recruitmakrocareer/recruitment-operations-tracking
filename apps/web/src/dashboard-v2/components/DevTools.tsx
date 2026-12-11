// Developer Tools: prototype-only controls (role view, language, card state preview). Collapsed by default; mounted only while open.
import { useId } from 'react';
import { Wrench } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useT } from '../ctx';
import { L, type Lang } from '../labels';
import { LP2 } from '../labelsP2';
import type { PreviewState, V2Role } from '../types';

export function DevToggle({ open, onToggle, panelId }: { open: boolean; onToggle: () => void; panelId: string }) {
  const t = useT();
  return <button type="button" data-testid="devtools-toggle" aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={onToggle}
    className={cn('inline-flex min-h-9 items-center gap-1.5 rounded-md border border-input px-2.5 text-[13px] font-medium max-lg:min-h-11', open ? 'bg-[var(--yellow-l)]' : 'bg-white hover:bg-[var(--grey-l)]')}><Wrench className="size-4" aria-hidden="true" />{t(L.dev.toggle)}</button>;
}

export function DevPanel({ id, role, lang, preview, onRole, onLang, onPreview, onStale }: { id: string; role: V2Role; lang: Lang; preview: PreviewState; onRole: (r: V2Role) => void; onLang: (l: Lang) => void; onPreview: (s: PreviewState) => void; onStale: () => void }) {
  const t = useT(), uid = useId();
  const seg = (a: boolean) => cn('min-h-8 rounded border px-2.5 text-[13px] font-medium max-lg:min-h-11', a ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-white');
  return <div id={id} role="region" aria-label={t(L.dev.toggle)} data-testid="proto-controls" className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-md border border-dashed border-[var(--yellow)] bg-[var(--yellow-l)]/50 px-3 py-2 text-[13px]">
    <div role="group" aria-label={t(L.proto.role)} className="flex flex-wrap items-center gap-1.5"><span>{t(L.proto.role)}:</span>
      {(['ADMIN', 'AREA_HR'] as V2Role[]).map(r => <button key={r} type="button" data-role-btn={r} aria-pressed={role === r} onClick={() => onRole(r)} className={seg(role === r)}>{r}</button>)}
      <span className="text-muted-foreground" data-testid="role-note">({t(L.proto.roleNote)})</span></div>
    <div role="group" aria-label={t(L.proto.lang)} className="flex items-center gap-1.5"><span>{t(L.proto.lang)}:</span>
      {(['en', 'th'] as Lang[]).map(l => <button key={l} type="button" data-lang-btn={l} aria-pressed={lang === l} onClick={() => onLang(l)} className={seg(lang === l)}>{l.toUpperCase()}</button>)}</div>
    <label htmlFor={`${uid}-st`} className="flex items-center gap-1.5">{t(L.proto.state)}:
      <select id={`${uid}-st`} data-testid="state-preview" value={preview} onChange={e => onPreview(e.target.value as PreviewState)} className="min-h-8 rounded-md border border-input bg-white px-2 text-[13px] max-lg:min-h-11">{(Object.keys(L.proto.states) as PreviewState[]).map(k => <option key={k} value={k}>{t(L.proto.states[k])}</option>)}</select></label>
    <button type="button" data-testid="sim-stale" onClick={onStale} className={seg(false)}>{t(LP2.drill.slow)}</button>
    <span className="text-muted-foreground">{t(L.dev.hint)}</span>
  </div>;
}
