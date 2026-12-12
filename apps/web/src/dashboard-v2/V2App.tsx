// Dashboard V2 (prototype, MOCK DATA ONLY). Mounted by mount.tsx; never imports V1 modules that talk to the API.
import { useEffect, useMemo, useState } from 'react';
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
import { DrillPage, PipelinePage } from './pages/P2Pages';
import { createPipelineAdapter } from './pipelineAdapter';
import { EMPTY_DRILL, type DrillQuery, type PlanFilter, type StageKey } from './pipelineTypes';
import type { CrumbLevel } from './components/Breadcrumb';
import { LP2 } from './labelsP2';
import { createP3Adapter } from './p3Adapter';
import { AgingPage, WorkloadPage } from './pages/P3Pages';
import { createP4Adapter } from './p4Adapter';
import { PositionPage, QualityPage } from './pages/P4Pages';
import { NO_RECRUITER_ALL } from './pipelineTypes';
import type { AgingBucket } from './agingClassify';
import type { TopItem } from './p3Types';

const TODAY = bangkokDate(MOCK_NOW_MS);

function Placeholder({ page }: { page: string }) {
  const t = useT();
  return <div data-testid="placeholder" className="rounded-lg border border-dashed border-border bg-white p-8 text-center"><h2 className="m-0 mb-1 text-base font-semibold">{t(L.pages[page])}</h2><p className="m-0 font-medium text-[var(--yellow-ink)]">{t(L.placeholder.title)}</p><p className="m-0 mt-1 text-sm text-muted-foreground">{t(L.placeholder.body)}</p></div>;
}

/** prototype deep link: ?role=AREA_HR&page=drill&region=..&store=..&department=.. (values outside the role's scope are removed once master data is known) */
const initUrl = () => { const q = new URLSearchParams(location.search); const r = q.get('role') === 'AREA_HR' ? 'AREA_HR' : 'ADMIN'; const pg = q.get('page'); return { role: r as V2Role, page: pg === 'pipeline' || pg === 'drill' || pg === 'workload' || pg === 'aging' || pg === 'position' || pg === 'quality' ? pg : 'overview', filters: { region: q.get('region') ?? '', store: q.get('store') ?? '', department: q.get('department') ?? '' } as Filters }; };

export function V2App() {
  const init = useMemo(initUrl, []);
  const [role, setRole] = useState<V2Role>(init.role), [langOv, setLangOv] = useState<Lang | null>(null), lang = langOv ?? defaultLang(role);
  const [page, setPage] = useState(init.page), [collapsedPref, setCollapsed] = useState(false), [drawer, setDrawer] = useState(false);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS), [range, setRange] = useState<ResolvedRange>(() => presetRange('thisMonth', TODAY));
  const [dev, setDev] = useState(false), [preview, setPreview] = useState<PreviewState>('live'), [nonce, setNonce] = useState(0);
  const adapter = useMemo(() => createMockAdapter(), []), padapter = useMemo(() => createPipelineAdapter(), []), p3 = useMemo(() => createP3Adapter(), []), p4 = useMemo(() => createP4Adapter(), []);
  const [posKey, setPosKey] = useState('');
  const [drill, setDrill] = useState<DrillQuery>(EMPTY_DRILL), [clamped, setClamped] = useState(false), [rootInfo, setRootInfo] = useState<{ kind: 'all' | 'area'; name: string | null }>({ kind: 'all', name: null });
  // prototype / test hook (latency queue, failNext, legacy fixture, call counters). Exists ONLY in a Vite dev server or a build made with VITE_DASHBOARD_V2_PREVIEW=1 (same condition as the entry gate); a normal production build contains neither the hook nor a way to set it.
  useEffect(() => { if (import.meta.env.DEV || import.meta.env.VITE_DASHBOARD_V2_PREVIEW === '1') (window as unknown as { __v2Pipeline?: unknown }).__v2Pipeline = padapter; }, [padapter]);
  // V2-P3 test hook, same gate as __v2Pipeline: Vite dev server or a build made with VITE_DASHBOARD_V2_PREVIEW=1 only.
  useEffect(() => { if (import.meta.env.DEV || import.meta.env.VITE_DASHBOARD_V2_PREVIEW === '1') (window as unknown as { __v2P3?: unknown }).__v2P3 = p3; }, [p3]);
  // V2-P4 test hook, same gate as __v2Pipeline / __v2P3: Vite dev server or a build made with VITE_DASHBOARD_V2_PREVIEW=1 only.
  useEffect(() => { if (import.meta.env.DEV || import.meta.env.VITE_DASHBOARD_V2_PREVIEW === '1') (window as unknown as { __v2P4?: unknown }).__v2P4 = p4; }, [p4]);
  useEffect(() => { let live = true; padapter.getScopeRoot(role).then(r => live && setRootInfo(r)); return () => { live = false; }; }, [padapter, role]);
  const mode = useMode(), collapsed = mode === 'tablet' || (mode === 'desktop' && collapsedPref);
  const { master, stock, flow } = useOverview(adapter, role, filters, range, preview, nonce);
  const t = (b: { th: string; en: string }) => b[lang];
  const th = lang === 'th';
  const stores = (master?.stores ?? []).filter(s => !filters.region || s.group === filters.region);
  const setF = (p: Partial<Filters>) => setFilters(f => { const n = { ...f, ...p }; if (p.region !== undefined && n.store && !(master?.stores ?? []).some(s => s.code === n.store && (!n.region || s.group === n.region))) n.store = ''; return n; });
  const switchRole = (r: V2Role) => { setRole(r); setLangOv(null); setFilters(EMPTY_FILTERS); setUrlF(null); setDrill(EMPTY_DRILL); setClamped(false); setPosKey(''); };
  // Deep-link filters are NOT applied (nor rendered, nor queried) until master data for the role is known. Then each value is validated against the role's authorized scope:
  // valid ones are applied, a region / store this role cannot see is dropped and announced. Nothing outside the scope is ever put in the DOM, in a chip or in a request.
  const [urlF, setUrlF] = useState<Filters | null>(init.filters.region || init.filters.store || init.filters.department ? init.filters : null);
  useEffect(() => {
    if (!master || !urlF) return;
    const okR = !urlF.region || master.regions.includes(urlF.region), okS = !urlF.store || master.stores.some(s => s.code === urlF.store && (!okR || !urlF.region || s.group === urlF.region)), okD = !urlF.department || master.departments.includes(urlF.department);
    setFilters({ region: okR ? urlF.region : '', store: okR && okS ? urlF.store : '', department: okD ? urlF.department : '' }); if (!okR || !okS || !okD) setClamped(true); setUrlF(null);
  }, [master, urlF]);
  const openDrill = (plan: PlanFilter, stage: StageKey | '') => { setDrill({ ...EMPTY_DRILL, plan, stage }); setPage('drill'); };
  const drillRecruiter = (r: string | null) => { setDrill({ ...EMPTY_DRILL, recruiter: r ?? NO_RECRUITER_ALL }); setPage('drill'); };
  const drillBucket = (b: AgingBucket) => { setDrill({ ...EMPTY_DRILL, aging: b }); setPage('drill'); };
  // Top-5 item -> Drill Down for that ONE vacancy record. Global filters are not touched; every other drill-specific filter (stage, recruiter, aging bucket, position, an earlier vacancyId) is replaced.
  const drillTop = (i: TopItem) => { setDrill({ ...EMPTY_DRILL, vacancyId: i.id }); setPage('drill'); };
  // Data Quality / Position record -> Drill Down for that ONE vacancy record (D16). Same rule as drillTop: global filters untouched, every other drill-specific filter replaced.
  const drillVacancy = (id: string) => { setDrill({ ...EMPTY_DRILL, vacancyId: id }); setPage('drill'); };
  const setD = (p: Partial<DrillQuery>) => setDrill(d => ({ ...d, ...p }));
  const crumb = (l: CrumbLevel) => { if (l === 'root') { setFilters(EMPTY_FILTERS); setD({ position: '' }); } else if (l === 'region') { setFilters(f => ({ ...f, store: '', department: '' })); setD({ position: '' }); } else if (l === 'store') { setFilters(f => ({ ...f, department: '' })); setD({ position: '' }); } else if (l === 'department') setD({ position: '' }); };
  const rootLabel = rootInfo.kind === 'all' ? t(LP2.drill.allRegions) : rootInfo.name ?? t(LP2.drill.myArea);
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
            {dev && <DevPanel id="v2-devtools" role={role} lang={lang} preview={preview} onRole={switchRole} onLang={setLangOv} onPreview={setPreview} onStale={() => padapter.delayNext([1200, 100])} />}
            <div className="mt-2 border-t border-border pt-2">
              <FilterToolbar filters={filters} regions={master?.regions ?? []} stores={stores} departments={master?.departments ?? []} onChange={setF} onClear={() => setFilters(EMPTY_FILTERS)} />
            </div>
          </div>
        </div>
        <div role="main" data-testid="v2-main" className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-4 md:px-6">
          {page === 'overview' ? <Overview stock={stock} flow={flow} range={range} today={TODAY} onRange={setRange} onRetry={onRetry} />
            : page === 'pipeline' ? <PipelinePage adapter={padapter} role={role} filters={filters} preview={preview} nonce={nonce} onRetry={onRetry} onOpenDrill={openDrill} />
            : page === 'workload' ? <WorkloadPage adapter={p3} role={role} filters={filters} preview={preview} nonce={nonce} onRetry={onRetry} onDrill={drillRecruiter} />
            : page === 'aging' ? <AgingPage adapter={p3} role={role} filters={filters} preview={preview} nonce={nonce} onRetry={onRetry} flow={flow} range={range} today={TODAY} onRange={setRange} onBucket={drillBucket} onTop={drillTop} />
            : page === 'quality' ? <QualityPage adapter={p4} role={role} filters={filters} preview={preview} nonce={nonce} onRetry={onRetry} onOpen={r => drillVacancy(r.id)} />
            : page === 'position' ? <PositionPage adapter={p4} role={role} filters={filters} preview={preview} nonce={nonce} onRetry={onRetry} positionKey={posKey} onSelect={setPosKey} onOpen={r => drillVacancy(r.id)} />
            : page === 'drill' ? <DrillPage adapter={padapter} role={role} filters={filters} preview={preview} nonce={nonce} onRetry={onRetry} drill={drill} onDrill={setD} master={master} root={rootLabel} onCrumb={crumb} clamped={clamped} />
            : <Placeholder page={page} />}
        </div>
      </div>
      <Sheet open={drawer && mode === 'mobile'} onOpenChange={setDrawer} title={t(L.brand) + ' · ' + t(L.dashboard)} closeLabel={t(L.nav.close)}><NavList page={page} onPage={choose} collapsed={false} /><p className="m-0 px-3 pt-2 text-xs text-muted-foreground">{footer}</p></Sheet>
    </div>
  </Ctx.Provider>;
}
