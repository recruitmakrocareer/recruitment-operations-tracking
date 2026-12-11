import { ClipboardList, Gauge, GitBranch, LayoutDashboard, Search, ShieldCheck, TrendingUp, Users, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import type { ComponentType } from 'react';
import { cn } from '@/lib/utils';
import { useT } from '../ctx';
import { L } from '../labels';

export const PAGES = [
  { id: 'overview', icon: LayoutDashboard }, { id: 'pipeline', icon: GitBranch }, { id: 'drill', icon: Search }, { id: 'position', icon: ClipboardList },
  { id: 'aging', icon: Gauge }, { id: 'workload', icon: Users }, { id: 'trend', icon: TrendingUp }, { id: 'quality', icon: ShieldCheck },
] as { id: string; icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }> }[];

export function NavList({ page, onPage, collapsed, dark = false }: { page: string; onPage: (id: string) => void; collapsed: boolean; dark?: boolean }) {
  const t = useT();
  return <ul className="m-0 flex list-none flex-col gap-1 p-0">
    {PAGES.map(({ id, icon: Icon }) => { const on = page === id, name = t(L.pages[id]);
      return <li key={id}><button type="button" data-nav={id} aria-current={on ? 'page' : undefined} title={collapsed ? name : undefined} aria-label={collapsed ? name : undefined} onClick={() => onPage(id)}
        className={cn('flex min-h-11 w-full items-center gap-3 rounded-md border-l-4 px-3 [@media(min-width:1024px)_and_(max-height:640px)]:min-h-9 text-left text-sm font-medium', collapsed && 'justify-center px-0', dark ? (on ? 'border-[var(--yellow)] bg-white font-semibold text-[var(--navy)]' : 'border-transparent text-white hover:bg-white/15') : (on ? 'border-[var(--yellow)] bg-primary text-primary-foreground' : 'border-transparent text-foreground hover:bg-[var(--blue-l)]'))}>
        <span className="inline-flex size-5 shrink-0 items-center justify-center"><Icon className="size-[18px]" aria-hidden={true} /></span>{!collapsed && <span className="min-w-0 break-words">{name}</span>}</button></li>; })}
  </ul>;
}

export function Sidebar({ page, onPage, collapsed, onToggle, canToggle, footer }: { page: string; onPage: (id: string) => void; collapsed: boolean; onToggle: () => void; canToggle: boolean; footer: string }) {
  const t = useT();
  return <aside data-testid="v2-sidebar" data-collapsed={collapsed} aria-label={t(L.nav.label)} className={cn('sticky top-0 flex h-screen shrink-0 flex-col border-r border-[#14305c] bg-[var(--navy)] text-white', collapsed ? 'w-16' : 'w-60')}>
    <div className={cn('flex h-14 items-center gap-2 border-b border-white/20 px-3 [@media(min-width:1024px)_and_(max-height:640px)]:h-12', collapsed && 'justify-center px-0')}>
      <span aria-hidden="true" className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-white text-sm font-bold text-[var(--navy)]">TA</span>
      {!collapsed && <span className="min-w-0 text-sm font-bold leading-tight text-white">{t(L.brand)}<span className="block text-[13px] font-normal text-white/80">{t(L.dashboard)} V2</span></span>}
    </div>
    <div role="navigation" aria-label={t(L.nav.label)} className="flex-1 overflow-y-auto overscroll-contain px-2 py-3 [@media(max-height:640px)]:py-1.5"><NavList dark page={page} onPage={onPage} collapsed={collapsed} /></div>
    <div className="border-t border-white/20 p-2">
      {!collapsed && <p className="m-0 mb-1 px-2 text-[13px] text-white/80">{footer}</p>}
      {canToggle && <button type="button" data-testid="sidebar-toggle" aria-expanded={!collapsed} aria-label={t(collapsed ? L.nav.expand : L.nav.collapse)} title={t(collapsed ? L.nav.expand : L.nav.collapse)} onClick={onToggle}
        className={cn('flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-sm text-white hover:bg-white/15 [@media(min-width:1024px)_and_(max-height:640px)]:min-h-9', collapsed && 'justify-center px-0')}>
        {collapsed ? <PanelLeftOpen className="size-[18px]" aria-hidden="true" /> : <PanelLeftClose className="size-[18px]" aria-hidden="true" />}{!collapsed && <span>{t(L.nav.collapse)}</span>}</button>}
    </div>
  </aside>;
}
