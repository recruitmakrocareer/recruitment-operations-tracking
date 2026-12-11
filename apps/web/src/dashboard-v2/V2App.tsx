// Dashboard V2 (prototype, MOCK DATA ONLY). Mounted by mount.tsx; never imports V1 modules that talk to the API.
import { useMemo, useState } from 'react';
import { Menu } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { createMockAdapter } from './adapter';
import { Ctx, useT } from './ctx';
import { bangkokDate, fmtAsOf, presetRange, type ResolvedRange } from './dates';
import { MOCK_NOW_MS } from './fixtures';
import { defaultLang, L, type Lang } from './labels';
import { EMPTY_FILTERS, type Filters, type PreviewState, type V2Role } from './types';
import { useOverview } from './useOverview';
import { useMode } from './useMode';
import { NavList, Sidebar } from './components/Sidebar';
import { Sheet } from './components/Sheet';
import { DevPanel, DevToggle } from './components/DevTools';
import { FilterToolbar } from './components/FilterToolbar';
import { Overview } from './pages/Overview';

const TODAY = bangkokDate(MOCK_NOW_MS);

function Placeholder({ page }: { page: string }) {
  const t = useT();
  return <div data-testid="placeholder" className="rounded-lg border border-dashed border-border bg-white p-8 text-center"><h2 className="m-0 mb-1 text-base font-semibold">{t(L.pages[page])}</h2><p className="m-0 font-medium text-[var(--yellow-ink)]">{t(L.placeholder.title)}</p><p className="m-0 mt-1 text-sm text-muted-foreground">{t(L.placeholder.body)}</p></div>;
}

export function V2App() {
  const [role, setRole] = useState<V2Role>('ADMIN'), [langOv, setLangOv] = useState<Lang | null>(null), lang = langOv ?? defaultLang(role);
  const [page, setPage] = useState('overview'), [collapsedPref, setCollapsed] = useState(false), [drawer, setDrawer] = useState(false);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS), [range, setRange] = useState<ResolvedRange>(() => presetRange('thisMonth', TODAY));
  const [dev, setDev] = useState(false), [preview, setPreview] = useState<PreviewState>('live'), [nonce, setNonce] = useState(0);
  const adapter = useMemo(() => createMockAdapter(), []);
  const mode = useMode(), collapsed = mode === 'tablet' || (mode === 'desktop' && collapsedPref);
  const { master, stock, flow } = useOverview(adapter, role, filters, range, preview, nonce);
  const t = (b: { th: string; en: string }) => b[lang];
  const th = lang === 'th';
  const stores = (master?.stores ?? []).filter(s => !filters.region || s.group === filters.region);
  const setF = (p: Partial<Filters>) => setFilters(f => { const n = { ...f, ...p }; if (p.region !== undefined && n.store && !(master?.stores ?? []).some(s => s.code === n.store && (!n.region || s.group === n.region))) n.store = ''; return n; });
  const switchRole = (r: V2Role) => { setRole(r); setLangOv(null); setFilters(EMPTY_FILTERS); };
  const onRetry = () => { setPreview('live'); setNonce(n => n + 1); };
  const footer = `${role === 'AREA_HR' ? 'AREA_HR' : 'TA'} | ${th ? 'ไทย' : 'English'}`;
  const choose = (id: string) => { setPage(id); setDrawer(false); };

  return <Ctx.Provider value={{ role, lang }}>
    <div data-testid="v2-root" data-role={role} data-lang={lang} data-mode={mode} lang={lang} className="flex min-h-screen bg-background text-foreground">
      {mode !== 'mobile' && <Sidebar page={page} onPage={choose} collapsed={collapsed} onToggle={() => setCollapsed(c => !c)} canToggle={mode === 'desktop'} footer={footer} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <div role="banner" className="border-b border-border bg-white px-4 py-3 md:px-6">
          <div className="mx-auto w-full max-w-[1600px]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              {mode === 'mobile' && <button type="button" data-testid="hamburger" aria-label={t(L.nav.open)} aria-haspopup="dialog" onClick={() => setDrawer(true)} className="inline-flex size-11 items-center justify-center rounded-md border border-input bg-white"><Menu className="size-5" aria-hidden="true" /></button>}
              <h1 className="m-0 text-[22px] font-bold leading-tight text-[var(--navy)]" data-testid="page-title">{t(L.pages[page])}</h1>
              <Badge variant="primary-light" size="lg" className="text-[13px]" data-testid="role-badge">{t(L.role[role])}</Badge>
              <Badge variant="warning" size="lg" className="text-[13px]" data-testid="mock-badge">{t(L.badge)}</Badge>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <span data-testid="as-of" title={t(L.header.tz)} className="rounded-full border border-border bg-[var(--grey-l)] px-3 py-1 text-[13px] font-medium">{t(L.header.as_of)} {fmtAsOf(MOCK_NOW_MS, th)}</span>
                <DevToggle open={dev} onToggle={() => setDev(d => !d)} panelId="v2-devtools" />
              </div>
            </div>
            {dev && <DevPanel id="v2-devtools" role={role} lang={lang} preview={preview} onRole={switchRole} onLang={setLangOv} onPreview={setPreview} />}
            <div className="mt-2 border-t border-border pt-2">
              <FilterToolbar filters={filters} regions={master?.regions ?? []} stores={stores} departments={master?.departments ?? []} onChange={setF} onClear={() => setFilters(EMPTY_FILTERS)} />
            </div>
          </div>
        </div>
        <div role="main" data-testid="v2-main" className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-4 md:px-6">
          {page === 'overview' ? <Overview stock={stock} flow={flow} range={range} today={TODAY} onRange={setRange} onRetry={onRetry} /> : <Placeholder page={page} />}
        </div>
      </div>
      <Sheet open={drawer && mode === 'mobile'} onOpenChange={setDrawer} title={t(L.brand) + ' · ' + t(L.dashboard)} closeLabel={t(L.nav.close)}><NavList page={page} onPage={choose} collapsed={false} /><p className="m-0 px-3 pt-2 text-xs text-muted-foreground">{footer}</p></Sheet>
    </div>
  </Ctx.Provider>;
}
