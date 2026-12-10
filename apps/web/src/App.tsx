import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError, type Me, type Row } from './api';
import { apiErrorList, apiErrorText } from './apiError';
import { clearActing } from './acting';
import { actionName, fieldName, fmtAsOf, fmtClock, fmtDate, fmtDmy, fmtDt } from './format';
import { textProblem } from './validate';
import { ConfirmDialog, type ConfirmOpts } from './components/ConfirmDialog';
import { canShowVoid, taStarted } from './voidCycle';
import { DataStatus } from './components/DataStatus';
import { StatusBadge, ClosedBadge } from './components/StatusBadge';
import { KpiCard } from './components/KpiCard';
import { BarCard } from './components/BarCard';
import { DashboardShell } from './dashboard/DashboardShell';
import { PlanStrip } from './dashboard/PlanStrip';
import { hasDashboard, voidCardMode } from './dashboard/config';
import { UnsupportedNote } from './dashboard/UnsupportedNote';
import { FilterBar } from './dashboard/FilterBar';
import { TtfGroups } from './dashboard/TtfGroups';
import { useDashData } from './dashboard/useDashData';
import { EMPTY_DASH_FILTERS, hasDashFilter, mergeDrill, parseDashFilters, sameFilters, sanitizeFilters, toApiQuery, toUrlQuery, urlWantsDashboard, type DashFilters } from './dashboard/filters';
import { SkeletonCards, SkeletonTable } from './components/Skeleton';
import { EmptyState } from './components/EmptyState';
import { FilterToolbar, type FilterChip, type FilterField } from './components/FilterToolbar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CheckCircle2, Download, Info, Loader2 } from 'lucide-react';
import { InfoTip } from '@/components/ui/tooltip';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { DataGrid, type GridColumn } from './components/DataGrid';
import { InlineSelect, type CellState } from './components/InlineSelect';
import { sortRows, type SortState } from './gridSort';
import { roleName, scopeText, reasonName, dqText, codeParts, optLabel, cellLabel, APP, setViewerRole, T, KPI, FRESH, AREA, TTF_MIN_SAMPLE, biParts, type Bi } from './labels';
import { allowedStatuses, defaultStatus, isInternalDone, OTHER_REASON, statusGroup } from './plans';

/** fields shown in the drawer, and their labels in the viewer's language */
const FIELD_KEYS = ['recruitment_status', 'fulfillment_plan', 'internal_status', 'recruiter', 'start_date'];
const fieldLabel = (k: string): string | undefined => ({ recruitment_status: T.progress, fulfillment_plan: T.plan, internal_status: T.drawer.internalStatus, recruiter: 'Recruiter', start_date: T.drawer.startDate } as Record<string, string>)[k];
const DOMAIN: Record<string, string> = { fulfillment_plan: 'fulfillment_plan', internal_status: 'internal_status' };
const DATES = new Set(['start_date']);
/** display order in the detail drawer: Progress Status first */
const ORDER = ['recruitment_status', 'fulfillment_plan', 'internal_status', 'recruiter', 'start_date'];

/** ask for the acting name only when a save needs it; resolves to a valid name, or null if the user cancels */
/** can this user edit the Recruitment Status of a vacancy with this plan? (External -> TA/ADMIN, Internal -> HR/ADMIN, Hold -> automatic) */
const canEditStatus = (me: Me, plan?: string | null) => { const g = statusGroup(plan); return g === 'external' ? me.status_edit.external : g === 'internal' ? me.status_edit.internal : false; };
/** status pill: main text + small second language underneath (store HR: Thai main, English small; others: English main, Thai small) */
const statusPill = (v?: string | null) => (v ? <StatusBadge code={v} /> : '-');
/** Done (Promote / Transfer) that has not reached its effective date yet: the position still counts as vacant */
const pendingBadge = (r: Row) => (isInternalDone(r.recruitment_status) && r.effective_date && r.is_open !== false ? <Badge variant="success-light" className="mt-1">{codeParts(r.recruitment_status).main} · {T.list.effective(fmtDmy(r.effective_date))}</Badge> : null);
/** External status of a vacancy HR cannot edit: read-only (it starts as Recruiting; only TA / ADMIN move it on) */
const externalReadOnly = (r: Row) => statusPill(r.recruitment_status);

/** modal that asks for a required Note (and optionally the effective date) -- used by Promote/Transfer Done and by the Hold plan */
interface NoteOpts { title: string; message: string; withDate?: boolean; submitLabel: string }
const NoteCtx = createContext<(o: NoteOpts) => Promise<{ date: string | null; note: string } | null>>(async () => null);
const useAskNote = () => useContext(NoteCtx);
function NoteModal({ opts, onAnswer }: { opts: NoteOpts; onAnswer: (r: { date: string | null; note: string } | null) => void }) {
  const [date, setDate] = useState(''); const [note, setNote] = useState('');
  const noteErr = note.trim() ? textProblem(note, 'Note') : T.note.needNote;
  const dateErr = opts.withDate && !date ? T.note.needDate : null;
  return (
    <Dialog open onOpenChange={o => { if (!o) onAnswer(null); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{opts.title}</DialogTitle><DialogDescription>{opts.message}</DialogDescription></DialogHeader>
        {opts.withDate && <div className="grid gap-1"><label htmlFor="note-date" className="text-sm font-medium">{T.note.dateLabel}</label><Input id="note-date" type="date" value={date} onChange={e => setDate(e.target.value)} />
          <small className="text-muted-foreground">{T.note.dateHint}</small></div>}
        <div className="grid gap-1"><label htmlFor="note-body" className="text-sm font-medium">{T.note.bodyLabel}</label>
          <textarea id="note-body" autoFocus maxLength={1800} value={note} onChange={e => setNote(e.target.value)} className="min-h-24 w-full rounded-md border border-input bg-card p-3 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40" />
          {note.trim() && noteErr && <div className="text-sm text-destructive">{noteErr}</div>}</div>
        <DialogFooter><Button variant="secondary" onClick={() => onAnswer(null)}>{T.common.cancel}</Button>
          <Button disabled={!!noteErr || !!dateErr} onClick={() => onAnswer({ date: opts.withDate ? date : null, note: note.trim() })}>{opts.submitLabel}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}



/** Recruiter picker: active master names only; a legacy name that is not in the list stays selectable-as-is and is flagged */
function RecruiterSelect({ value, options, onChange, disabled, className }: { value: string; options: string[]; onChange: (v: string | null) => void; disabled?: boolean; className?: string }) {
  const unlisted = value !== '' && !options.some(o => o.toLowerCase() === value.toLowerCase());
  return <select className={className} disabled={disabled} value={value} onChange={e => onChange(e.target.value || null)}>
    <option value="">{T.common.none}</option>
    {unlisted && <option value={value}>{T.common.notListedFn(value)}</option>}
    {options.map(n => <option key={n} value={n}>{n}</option>)}</select>;
}
/** dropdown of known values (e.g. the store's Budget) that still lets the user type any other value */
function ComboSelect({ value, options, onChange }: { value: string; options: string[]; onChange: (v: string) => void }) {
  const [other, setOther] = useState(false);
  const isOther = other || (value !== '' && !options.includes(value));
  return <>
    <select value={isOther ? '__other__' : value} onChange={e => { if (e.target.value === '__other__') { setOther(true); onChange(''); } else { setOther(false); onChange(e.target.value); } }}>
      <option value="">{T.common.pick}</option>{options.map(o => <option key={o} value={o}>{o}</option>)}<option value="__other__">{T.common.other}</option></select>
    {isOther && <input style={{ marginTop: 6 }} autoFocus={other && value === ''} value={value} maxLength={80} placeholder={T.common.typeOwn} onChange={e => onChange(e.target.value)} />}
  </>;
}
const Unlisted = () => <Badge variant="warning-light" size="sm" className="ml-1.5" title={T.common.notListedHint}>{T.common.notListed}</Badge>;

/** in-page confirmation (replaces window.confirm): resolves true when the user confirms, false on cancel / Esc / click outside */
const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false);
const useConfirm = () => useContext(ConfirmCtx);


export default function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [hdrStores, setHdrStores] = useState<{ code: string; name: string }[]>([]);
  useEffect(() => { if (me?.stores?.length === 1) api.lookups().then(l => setHdrStores(l.stores)).catch(() => undefined); }, [me]);
  if (me) setViewerRole(me.role); // status wording: store HR read Thai first
  const [err, setErr] = useState('');
  const [devUsers, setDevUsers] = useState<{ email: string; role: string }[] | null>(null);
  const [tab, setTab] = useState<'list' | 'dash' | 'owners'>(() => (urlWantsDashboard(location.search) ? 'dash' : 'list')); // a shared Dashboard link opens the Dashboard
  const [live, setLive] = useState(false);
  const [updatedAt, setUpdatedAt] = useState(() => new Date()); // last time the data was (re)loaded: shown to every role
  const [tick, setTick] = useState(0);
  const flash = useRef<Set<number>>(new Set());
  const [confirmAsk, setConfirmAsk] = useState<{ opts: ConfirmOpts; resolve: (yes: boolean) => void } | null>(null);
  const [noteAsk, setNoteAsk] = useState<{ opts: NoteOpts; resolve: (r: { date: string | null; note: string } | null) => void } | null>(null);
  useEffect(clearActing, []); // the acting-name feature is gone: drop every stored name

  useEffect(() => { api.me().then(setMe).catch(async e => {
    if (e instanceof ApiError && e.status === 401) { try { setDevUsers((await api.devUsers()).users); return; } catch { /* not dev mode */ } }
    setErr(apiErrorText(e));
  }); }, []);
  useEffect(() => { setUpdatedAt(new Date()); }, [tick]);
  // coming back to the tab: reload (the stream may have been paused while the tab was hidden)
  useEffect(() => { const onVis = () => { if (document.visibilityState === 'visible') setTick(t => t + 1); }; document.addEventListener('visibilitychange', onVis); return () => document.removeEventListener('visibilitychange', onVis); }, []);
  useEffect(() => {
    if (!me) return;
    const dev = localStorage.getItem('devUser'); // EventSource cannot send the x-dev-user header: dev mode passes it in the query string
    const es = new EventSource(`/api/events${dev ? `?dev_user=${encodeURIComponent(dev)}` : ''}`);
    es.onopen = () => setLive(true); es.onerror = () => setLive(false);
    es.onmessage = ev => { try { const e = JSON.parse(ev.data); flash.current.add(e.id); setTick(t => t + 1); setTimeout(() => flash.current.delete(e.id), 2500); } catch { /* ignore */ } };
    return () => es.close();
  }, [me]);

  if (devUsers) return (
    <main><div className="login">
      <div className="brand"><img src="/brand/ta-connect-logo-white.png" alt={APP.name} className="logo" /><p>{APP.tagline} · Demo</p></div>
      <div className="body">
        <div className="warn">{T.loginWarn}</div>
        {devUsers.map(u => <button key={u.email} className="user" onClick={() => { localStorage.setItem('devUser', u.email); location.reload(); }}><Badge variant="neutral">{u.role}</Badge>{u.email}</button>)}
      </div>
    </div></main>);
  if (err) return <main><EmptyState kind="error" message={err} onRetry={() => location.reload()} /></main>;
  if (!me) return <main><SkeletonCards n={3} /></main>;
  const hasDash = hasDashboard(me); // DASHBOARD_ROLES (dashboard/config.ts): store HR works from the list only
  const view = tab === 'dash' && !hasDash ? 'list' : tab; // a Dashboard request from HR_STORE falls back to the list
  return (
    <ConfirmCtx.Provider value={opts => new Promise<boolean>(resolve => setConfirmAsk({ opts, resolve }))}>
    <NoteCtx.Provider value={opts => new Promise(resolve => setNoteAsk({ opts, resolve }))}>
      <header>
        <div className="brand"><h1><picture><source media="(max-width:760px)" srcSet="/brand/ta-connect-icon-white.png" /><img src="/brand/ta-connect-logo-white.png" alt={APP.name} className="logo" /></picture><span className="brandname" aria-hidden="true">{APP.name}</span></h1><small><span className="tagline">{APP.tagline} · </span>{roleName(me.role)}{me.role === 'EXEC' && <span className="rolebadge">{T.readOnly}</span>}</small></div>
        <nav aria-label={T.nav.menu}>
          <button aria-current={view === 'list' ? 'page' : undefined} className={view === 'list' ? 'on' : ''} onClick={() => setTab('list')}>{T.nav.list}</button>
          {hasDash && <button aria-current={view === 'dash' ? 'page' : undefined} className={view === 'dash' ? 'on' : ''} onClick={() => setTab('dash')}>{T.nav.dash}</button>}
          {me.can_config_owners && <button aria-current={view === 'owners' ? 'page' : undefined} className={view === 'owners' ? 'on' : ''} onClick={() => setTab('owners')}>{T.nav.owners}</button>}</nav>
        <span className="who">{localStorage.getItem('devUser') && <button onClick={() => { localStorage.removeItem('devUser'); location.reload(); }} style={{ marginRight: 8 }}>{T.switchUser}</button>}<DataStatus live={live} at={updatedAt} onRefresh={() => setTick(t => t + 1)} />
          {(() => { const sc = scopeText(me.stores, me.stores?.length === 1 ? hdrStores.find(x => x.code === me.stores![0])?.name : undefined); return <span className="whoname"><b>{me.name}</b> · <span className="scope" title={sc}>{sc}</span></span>; })()}
        </span>
      </header>
      <main>{view === 'list' ? <List me={me} tick={tick} flash={flash.current} /> : view === 'dash' ? <DashboardShell overview={<Dash me={me} tick={tick} onDrill={qs => { history.pushState(null, '', qs ? `${location.pathname}?${qs}` : location.pathname); setTab('list'); }} />} /> : <Owners me={me} />}</main>
      {noteAsk && <NoteModal opts={noteAsk.opts} onAnswer={r => { noteAsk.resolve(r); setNoteAsk(null); }} />}
      {confirmAsk && <ConfirmDialog opts={confirmAsk.opts} onAnswer={yes => { confirmAsk.resolve(yes); setConfirmAsk(null); }} />}
    </NoteCtx.Provider>
    </ConfirmCtx.Provider>
  );
}


/** result of saving one department's Default Owner (shown under the row; a failed row keeps what the user typed) */
type RowResult = { state: 'saving' | 'ok' | 'fail'; msg: string };
function Owners({ me }: { me: Me }) {
  void me;
  const confirm = useConfirm();
  const [data, setData] = useState<{ rows: Row[]; recruiters: string[] } | null>(null);
  const [master, setMaster] = useState<{ rows: Row[]; unlisted: { display_name: string; vacancies: number }[] } | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [result, setResult] = useState<Record<string, RowResult>>({});
  const [find, setFind] = useState('');
  const [newName, setNewName] = useState(''); const [newEmail, setNewEmail] = useState('');
  const [editing, setEditing] = useState<{ id: number; name: string; email: string } | null>(null);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState('');
  const [summary, setSummary] = useState<{ ok: number; fail: number } | null>(null);
  const load = useCallback(() => {
    api.owners().then(setData).catch(e => setErr(apiErrorText(e)));
    api.recruiters().then(setMaster).catch(e => setErr(apiErrorText(e)));
  }, []);
  useEffect(load, [load]);
  const errText = apiErrorText;
  const fail = (e: unknown) => setErr(errText(e));
  const current = (r: Row) => draft[r.department] ?? r.recruiter ?? '';
  const changedDepts = (data?.rows ?? []).filter(r => current(r) !== (r.recruiter ?? '')).map(r => r.department as string);
  /** save one department through the existing PUT /api/admin/owners; the result is kept per row */
  const saveOne = async (dept: string): Promise<boolean> => {
    setResult(m => ({ ...m, [dept]: { state: 'saving', msg: T.owners.rowSaving } }));
    try {
      const r = await api.setOwner(dept, draft[dept] ?? '');
      setResult(m => ({ ...m, [dept]: { state: 'ok', msg: r.recruiter ? T.owners.rowOk(r.filled) : T.owners.rowCleared } }));
      setDraft(d => { const n = { ...d }; delete n[dept]; return n; });
      return true;
    } catch (e) { setResult(m => ({ ...m, [dept]: { state: 'fail', msg: T.owners.rowFail(errText(e)) } })); return false; }
  };
  const saveRow = async (dept: string) => { setBusy(dept); setSummary(null); await saveOne(dept); setBusy(''); load(); };
  /** "Save all changes": only the rows that were edited, one by one, so each row gets its own success / failure */
  const saveAll = async () => {
    setBusy('all'); setMsg(''); setErr(''); setSummary(null); let ok = 0, bad = 0;
    for (const dept of changedDepts) { if (await saveOne(dept)) ok++; else bad++; }
    setSummary({ ok, fail: bad }); setBusy(''); load();
  };
  /** run a Recruiter-list change: API -> reload */
  const act = async (key: string, fn: () => Promise<string>) => {
    setBusy(key); setMsg(''); setErr('');
    try { setMsg(await fn()); load(); } catch (e) { fail(e); } finally { setBusy(''); }
  };
  if (!data || !master) return err ? <EmptyState kind="error" message={err} onRetry={() => { setErr(''); load(); }} /> : <SkeletonTable cols={5} rows={6} />;
  const q = find.trim().toLowerCase();
  const shown = data.rows.filter(r => !q || String(r.department).toLowerCase().includes(q));
  return (
    <>
      {msg && <div className="ok" onClick={() => setMsg('')}>{msg}</div>}{err && <div className="err" onClick={() => setErr('')}>{err}</div>}
      <div className="card"><h3>{T.owners.listTitle}</h3>
        <p><small>{T.owners.listHelp}</small></p>
        <div className="addrow">
          <input placeholder={T.owners.newName} aria-label={T.owners.newName} value={newName} maxLength={100} onChange={e => setNewName(e.target.value)} />
          <input placeholder={T.owners.newEmail} aria-label={T.owners.newEmail} value={newEmail} maxLength={256} onChange={e => setNewEmail(e.target.value)} />
          <Button disabled={!newName.trim() || busy === 'add'} onClick={() => act('add', async () => { await api.addRecruiter(newName.trim(), newEmail.trim()); setNewName(''); setNewEmail(''); return T.owners.added(newName.trim()); })}>{T.owners.add}</Button>
        </div>
        {master.unlisted.length > 0 && <div className="warn">{T.owners.unlistedWarn(master.unlisted.map(u => `${u.display_name} (${u.vacancies})`).join(', '))}</div>}
      </div>
      <div className="tablewrap" style={{ marginBottom: 16 }}><table className="cardtbl"><thead><tr><th>{T.owners.colName}</th><th>{T.owners.colEmail}</th>
        <th><span className="inline-flex items-center gap-1">{T.owners.colUsage}<InfoTip trigger={<button type="button" className="infobtn hit" aria-label={T.owners.usageInfo}><Info className="size-3.5" aria-hidden="true" /></button>}>{T.owners.usageTip}</InfoTip></span></th>
        <th>{T.owners.colOwnerOf}</th><th>{T.owners.colState}</th><th></th></tr></thead>
        <tbody>{master.rows.map(r => { const ed = editing?.id === r.recruiter_id ? editing : null; const k = `r${r.recruiter_id}`;
          return <tr key={r.recruiter_id} className={r.is_active ? '' : 'inactive'}>
            <td data-label={T.owners.colName}>{ed ? <input value={ed.name} aria-label={T.owners.colName} maxLength={100} onChange={e => setEditing({ ...ed, name: e.target.value })} /> : <span className="trunc" title={r.display_name}>{r.display_name}</span>}</td>
            <td data-label={T.owners.colEmail}>{ed ? <input value={ed.email} aria-label={T.owners.colEmail} maxLength={256} onChange={e => setEditing({ ...ed, email: e.target.value })} /> : <span className="trunc" title={r.email ?? ''}>{r.email ?? '-'}</span>}</td>
            <td className="usage" data-label={T.owners.colUsage} title={T.owners.usageTip}>{T.owners.usage(r.open_vacancies, r.vacancies)}<span className="cardonly"><InfoTip trigger={<button type="button" className="infobtn hit" aria-label={T.owners.usageInfo}><Info className="size-3.5" aria-hidden="true" /></button>}>{T.owners.usageTip}</InfoTip></span></td><td data-label={T.owners.colOwnerOf}>{r.owner_departments}</td>
            <td data-label={T.owners.colState}><Badge variant={r.is_active ? 'success-light' : 'warning-light'}>{r.is_active ? T.owners.active : T.owners.inactive}</Badge></td>
            <td className="rowbtns" data-label="">{ed
              ? <><Button disabled={busy === k} onClick={() => act(k, async () => { const x = await api.updateRecruiter(r.recruiter_id, { display_name: ed.name, email: ed.email }); setEditing(null); return x.renamed_vacancies ? T.owners.renamed(x.display_name, x.renamed_vacancies) : T.owners.saved; })}>{T.common.save}</Button> <Button variant="secondary" onClick={() => setEditing(null)}>{T.common.cancel}</Button></>
              : <><Button variant="secondary" onClick={() => setEditing({ id: r.recruiter_id, name: r.display_name, email: r.email ?? '' })}>{T.owners.edit}</Button>{' '}
                <Button variant="secondary" disabled={busy === k} onClick={() => act(k, async () => { await api.updateRecruiter(r.recruiter_id, { is_active: !r.is_active }); return T.owners.toggled(!!r.is_active, r.display_name); })}>{r.is_active ? T.owners.deactivate : T.owners.activate}</Button>{' '}
                <Button variant="destructive" disabled={busy === k || r.vacancies > 0 || r.owner_departments > 0} title={r.vacancies > 0 || r.owner_departments > 0 ? T.owners.inUse : ''}
                  onClick={async () => { if (await confirm({ title: T.owners.deleteTitle, message: T.owners.deleteMsg(r.display_name), confirmLabel: T.owners.delete, cancelLabel: T.common.cancel, danger: true })) act(k, async () => { await api.deleteRecruiter(r.recruiter_id); return T.owners.deleted(r.display_name); }); }}>{T.owners.delete}</Button></>}</td></tr>; })}
        </tbody></table></div>
      <div className="card"><h3>{T.owners.defTitle}</h3>
        <p><small>{T.owners.defHelp}</small></p>
        <div className="ownerbar">
          <Input className="sm:w-64" placeholder={T.owners.filter} aria-label={T.owners.filterLabel} value={find} onChange={e => setFind(e.target.value)} />
          <span className="unsaved" role="status" aria-live="polite" data-unsaved={changedDepts.length}>{changedDepts.length ? T.owners.unsaved(changedDepts.length) : T.owners.noChanges}</span>
          <Button variant="secondary" disabled={!changedDepts.length || busy !== ''} onClick={() => { setDraft({}); setSummary(null); }}>{T.owners.discardAll}</Button>
          <Button disabled={!changedDepts.length || busy !== ''} onClick={saveAll}>{busy === 'all' ? <><Loader2 aria-hidden="true" />{T.common.saving}</> : T.owners.saveAll}</Button>
        </div>
        {summary && <div className={summary.fail ? 'err' : 'ok'} role="status" onClick={() => setSummary(null)}>{T.owners.summary(summary.ok, summary.fail)}{summary.fail > 0 && <> · {T.owners.failedRows}</>}</div>}
      </div>
      <div className="tablewrap"><table className="cardtbl"><thead><tr><th>{T.owners.colDept}</th><th>{T.owners.colAll}</th><th>{T.owners.colUnassigned}</th><th>{T.owners.colOwner}</th><th></th></tr></thead>
        <tbody>{shown.length === 0 && <tr><td colSpan={5}>{T.owners.noMatch}</td></tr>}
          {shown.map(r => { const cur = current(r); const changed = cur !== (r.recruiter ?? ''); const res = result[r.department];
          return <tr key={r.department} className={res?.state === 'fail' ? 'rowfail' : changed ? 'rowchanged' : ''} data-dept={r.department} data-state={res?.state}><td data-label={T.owners.colDept}><span className="trunc" title={r.department}>{r.department}</span></td><td data-label={T.owners.colAll}>{r.vacancies}</td><td data-label={T.owners.colUnassigned}>{r.unassigned}</td>
            <td data-label={T.owners.colOwner}><RecruiterSelect className="qe" value={cur} options={data.recruiters} onChange={v => setDraft({ ...draft, [r.department]: v ?? '' })} />{r.recruiter_unlisted && cur === r.recruiter && <Unlisted />}
              {r.recruiter && r.acting_name && <div><small>{T.owners.setBy(r.acting_name)}</small></div>}
              {res && <div role={res.state === 'fail' ? 'alert' : 'status'} className={`rowmsg ${res.state}`}>{res.msg}</div>}</td>
            <td data-label=""><Button disabled={!changed || busy !== ''} onClick={() => saveRow(r.department)}>{T.owners.saveRow}</Button></td></tr>; })}
        </tbody></table></div>
    </>
  );
}

/** Dashboard filters survive a switch to the list and back inside the same page (memory only: no localStorage; the URL carries them for sharing) */
let dashMemory: DashFilters = EMPTY_DASH_FILTERS;

function Dash({ me, tick, onDrill }: { me: Me; tick: number; onDrill: (qs: string) => void }) {
  const [reload, setReload] = useState(0);
  const [lk, setLk] = useState<Awaited<ReturnType<typeof api.lookups>> | null>(null); const [lkErr, setLkErr] = useState(false);
  const [raw, setRaw] = useState<DashFilters>(() => (urlWantsDashboard(location.search) ? parseDashFilters(location.search) : dashMemory));
  const [nbState, setNbState] = useState<{ qs: string; v: { rows: Row[]; groups: number; open_vacancy_hc: number } } | null>(null);
  const [vd, setVd] = useState<Awaited<ReturnType<typeof api.voids>> | null>(null); const [vdStore, setVdStore] = useState('');
  useEffect(() => { setLkErr(false); api.lookups().then(setLk).catch(() => setLkErr(true)); }, [tick, reload]);
  // filter options = the user's own lookups (already limited to their scope by the API); nothing is typed and nothing is hard-coded
  const options = useMemo(() => (lk ? { regions: lk.facets.regions, stores: lk.stores.map(s => ({ code: s.code, name: s.name, name_en: s.name_en ?? null })), departments: lk.departments } : null), [lk]);
  const filters = useMemo(() => (options ? sanitizeFilters(raw, { regions: options.regions, stores: options.stores.map(s => s.code), departments: options.departments }) : EMPTY_DASH_FILTERS), [raw, options]);
  useEffect(() => { if (options && !sameFilters(raw, filters)) setRaw(filters); }, [options, raw, filters]); // a value that is not in the user's lookups is dropped (URL included)
  useEffect(() => {
    if (!options) return; dashMemory = filters;
    const qs = toUrlQuery(filters); history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`);
  }, [options, filters]);
  const qs = toApiQuery(filters); const filtered = hasDashFilter(filters);
  const st = useDashData(qs, !!options, tick, reload); // /api/kpi + /api/budget/summary as one pair
  const voidMode = voidCardMode(me.role, filtered);
  useEffect(() => { if (voidMode === 'data') api.voids(vdStore).then(r => setVd(Array.isArray(r?.by_store) && Array.isArray(r?.recent) ? r : null)).catch(() => setVd(null)); }, [tick, voidMode, reload, vdStore]); // with a filter this endpoint is not called at all
  useEffect(() => {
    if (!options || !(me.role === 'ADMIN' || me.role === 'TA')) return;
    const ac = new AbortController();
    api.budgetNoBudget(qs, ac.signal).then(v => { if (!ac.signal.aborted) setNbState({ qs, v }); }).catch(() => { if (!ac.signal.aborted) setNbState(null); });
    return () => ac.abort();
  }, [qs, !!options, tick, reload, me.role]);
  const nb = nbState && nbState.qs === qs ? nbState.v : null; // never a table of another filter set
  const drill = (dq: string) => onDrill(mergeDrill(dq, filters)); // a card opens the list with the same Region / Store / Department
  const head = (at?: Date) => <div className="pagehead"><h2>{T.nav.dash}</h2>{me.role === 'EXEC' && <span className="readonly-badge" title={T.readOnlyHint}>{T.readOnly}</span>}{at && <span className="asof">{T.dash.asOf(fmtAsOf(at))}</span>}</div>;
  const bar = options ? <FilterBar value={filters} options={options} onChange={f => setRaw(f)} /> : null;
  if (lkErr) return <>{head()}<EmptyState kind="error" message={T.dash.loadError} onRetry={() => setReload(n => n + 1)} /></>;
  if (!options || st.status === 'idle' || st.status === 'loading' || st.qs !== qs) return <>{head()}{bar}<div aria-busy="true" data-testid="dash-loading"><SkeletonCards n={5} /><SkeletonCards n={4} /></div></>;
  if (st.status === 'error') return <>{head()}{bar}<EmptyState kind="error" message={<>{T.dash.loadError}<br /><small data-testid="dash-error-detail">{st.message}</small></>} onRetry={() => setReload(n => n + 1)} /></>;
  const k = st.kpi; const bud = st.bud; const asOf = st.at;
  if (filtered && k.total === 0 && bud.budget_hc === 0) return <>{head(asOf)}{bar}<EmptyState kind="filtered" message={T.dash.fbar.empty} onClear={() => setRaw({ ...EMPTY_DASH_FILTERS })}><small>{T.dash.fbar.emptyHint}</small></EmptyState></>;
  const q = (o: Record<string, string>) => new URLSearchParams(o).toString();
  /** ⓘ tooltip body: the definition in both languages (viewer's language first) + where the numbers are counted from */
  const tip = (b: Bi, withScope = true) => { const m = biParts(b); const sc = biParts(KPI.scope(me.stores === null, filtered)); return <div className="grid gap-0.5"><span>{m.main}</span><span className="opacity-80">{m.sub}</span>{withScope && <span className="mt-1 border-t border-white/30 pt-1">{sc.main} · {sc.sub}</span>}</div>; };
  /** every bar / card opens the list with the filter that yields exactly the same rows */
  const bars = (title: string, m: Record<string, number>, color: string, keepOrder: boolean, qsOf: (key: string) => string, label: (key: string) => string = key => (T.dash.internalKeys as Record<string, string>)[key] ?? key) =>
    <BarCard title={title} color={color} items={(keepOrder ? Object.entries(m) : Object.entries(m).sort((a, b) => b[1] - a[1])).map(([n, v]) => ({ key: n, label: label(n), value: v, unit: T.units.item, drill: () => drill(qsOf(n)) }))} />;
  const NONE_ST = 'ยังไม่ระบุสถานะ'; // key sent by /api/kpi (shown through T.dash.noStatus)
  const NOT_STARTED = 'ยังไม่เริ่มสรรหา'; // key sent by /api/kpi (shown through T.dash.notStarted)
  const stFilter = (key: string) => (key === NONE_ST ? NONE : key);
  const wl: Row[] = k.workload ?? [];
  return (
    <>
      {head(asOf)}
      {bar}
      <p className="scopeline text-xs text-muted-foreground" title={`${biParts(KPI.scope(me.stores === null, filtered)).sub}`} data-testid="scopeline">{biParts(KPI.scope(me.stores === null, filtered)).main}</p>
      <div className="tiles">
        <KpiCard unitKind="records" empty={k.total === 0} label={T.dash.total} value={k.total} unit={T.units.item} onClick={() => drill('')} basis={biParts(KPI.total(k.budget_positions_total ?? 0)).main} info={tip(KPI.total(k.budget_positions_total ?? 0))} infoLabel={biParts(KPI.info).main} />
        <KpiCard unitKind="records" empty={k.total === 0} tone="green" label={T.dash.open} value={k.open} unit={T.units.item} onClick={() => drill(q({ open: '1' }))} basis={biParts(KPI.open).main} info={tip(KPI.open)} infoLabel={biParts(KPI.info).main} />
        <KpiCard unitKind="percent" empty={k.total === 0} tone="yellow" label={T.dash.dq(k.dq_rows)} value={`${(k.dq_rate * 100).toFixed(1)}%`} basis={<>{biParts(KPI.dq).main}<span className="block">{T.dash.dqUnit}</span></>} info={tip(KPI.dq)} infoLabel={biParts(KPI.info).main} />
        <KpiCard unitKind="days" tone="green" label={T.dash.timeToFill} value={k.time_to_fill.avg_days} unit={T.units.day} badge={k.time_to_fill.cycles > 0 && k.time_to_fill.cycles < TTF_MIN_SAMPLE ? T.dash.indicative : undefined} infoLabel={biParts(KPI.info).main}
          basis={<>{biParts(KPI.ttf(k.time_to_fill.avg_days, k.time_to_fill.cycles)).main}{k.time_to_fill.cycles < TTF_MIN_SAMPLE && <b className="mt-1 block font-semibold text-warning-foreground" title={biParts(KPI.ttfSmall).sub}>{biParts(KPI.ttfSmall).main}</b>}</>}
          info={<>{tip(KPI.ttf(k.time_to_fill.avg_days, k.time_to_fill.cycles))}{k.time_to_fill.cycles < TTF_MIN_SAMPLE && tip(KPI.ttfSmall, false)}</>} />
      </div>
      {k.time_to_fill_by_group && <TtfGroups groups={k.time_to_fill_by_group} />}
      {bud && <>
        <div className="tiles">
          <KpiCard unitKind="people" label={T.dash.budgetHc} value={bud.budget_hc.toLocaleString('th-TH')} unit={T.units.person} basis={biParts(KPI.budgetHc).main} info={tip(KPI.budgetHc)} infoLabel={biParts(KPI.info).main} />
          <KpiCard unitKind="people" tone="green" label={T.dash.openHc} value={bud.open_vacancy_hc.toLocaleString('th-TH')} unit={T.units.person} onClick={() => drill(q({ open: '1' }))}
            hints={<>{bud.no_budget_hc > 0 && <small className="block text-xs font-semibold text-destructive">{T.dash.noBudgetHc(bud.no_budget_hc)}</small>}<small className="block break-words text-[11px] leading-snug text-muted-foreground" title={biParts(KPI.openHc).sub}>{biParts(KPI.openHc).main}</small></>} info={tip(KPI.openHc)} infoLabel={biParts(KPI.info).main} />
          <KpiCard unitKind="percent" tone="yellow" label={T.dash.rate} value={bud.vacancy_rate === null ? null : `${(bud.vacancy_rate * 100).toFixed(1)}%`} basis={<>{biParts(KPI.rate).main}<span className="block">{T.dash.rateUnit}</span></>} info={tip(KPI.rate)} infoLabel={biParts(KPI.info).main} />
          <KpiCard unitKind="groups" tone={bud.over_budget_groups > 0 ? 'red' : undefined} label={T.dash.overBudget} value={bud.over_budget_groups} unit={T.units.group} basis={biParts(KPI.overBudget).main} info={tip(KPI.overBudget)} infoLabel={biParts(KPI.info).main} />
        </div>
        <div className="card"><h3>{T.dash.byLevel} <small className="cta-inline">{T.dash.drillHint}</small></h3>
          <div className="tablewrap" style={{ maxHeight: 'none' }}><table><thead><tr><th>{T.dash.colLevel}</th><th>{T.dash.colBudget}</th><th>{T.dash.colOpenHc}</th><th>{T.dash.colRate}</th><th></th></tr></thead>
            <tbody>{(bud.by_level as Row[]).map(l => <tr key={l.key} className="row" tabIndex={0} onClick={() => drill(q({ level: l.key, open: '1' }))} onKeyDown={e => { if (e.key === 'Enter') drill(q({ level: l.key, open: '1' })); }}><td>{l.key}</td><td>{l.budget_hc}</td><td>{l.vacancy_hc}{l.no_budget_hc > 0 && <small className="nb">{T.dash.noBudgetOfLevel(l.no_budget_hc)}</small>}</td>
              <td>{l.vacancy_rate === null ? '-' : `${(l.vacancy_rate * 100).toFixed(1)}%`}</td>
              <td className="ratebar"><i style={{ width: `${Math.min(100, (l.vacancy_rate ?? 0) * 100)}%` }} /></td></tr>)}</tbody></table></div></div>
      </>}
      {nb && nb.groups === 0 && <div className="card"><h3>{T.dash.noBudgetTitle}</h3><EmptyState kind="ok" message={T.dash.noBudgetEmpty} className="min-h-0 py-4" /></div>}
      {nb && nb.groups > 0 && <div className="card"><h3>{T.dash.noBudgetCard(nb.groups, nb.open_vacancy_hc)}</h3>
        <div className="tablewrap" style={{ maxHeight: 320 }}><table><thead><tr><th>{T.dash.colStore}</th><th>{T.dash.colDept}</th><th>{T.dash.colLevel}</th><th>{T.dash.colOpenHcShort}</th><th>{T.dash.colAllPositions}</th></tr></thead>
          <tbody>{nb.rows.map(r => <tr key={`${r.store_code}|${r.department}|${r.level}`} className="row" onClick={() => drill(q({ store: r.store_code, department: r.department, level: r.level }))}>
            <td>{r.store_code} {r.store_name}</td><td>{r.department}</td><td>{r.level}</td><td>{r.vacancy_hc}</td><td>{r.vacancy_rows}</td></tr>)}</tbody></table></div></div>}
      {voidMode === 'unsupported' && <UnsupportedNote testId="void-unsupported" title={T.dash.voidTitle} message={T.dash.fbar.unsupported} />}
      {vd && voidMode === 'data' && <div className="card" data-testid="void-card"><h3>{T.dash.voidTitle} {vd.total > 0 && <small className="cta-inline">{T.dash.voidHint}</small>}</h3>
        {vd.total === 0 ? <EmptyState kind="empty" message={T.dash.voidEmpty} className="min-h-0 py-4" /> : <>
          <div className="tablewrap" style={{ maxHeight: 240 }}><table><thead><tr><th>{T.dash.voidColStore}</th><th>{T.dash.voidColCount}</th></tr></thead>
            <tbody>{vd.by_store.map(r => <tr key={r.store_code} className="row" tabIndex={0} aria-selected={vdStore === r.store_code} onClick={() => setVdStore(vdStore === r.store_code ? '' : r.store_code)} onKeyDown={e => { if (e.key === 'Enter') setVdStore(vdStore === r.store_code ? '' : r.store_code); }}><td>{r.store_code} {r.store_name}</td><td>{r.count}</td></tr>)}</tbody></table></div>
          <h3>{T.dash.voidLatest} {vdStore ? `· ${vdStore}` : `· ${T.dash.voidAll}`}</h3>
          <div className="tablewrap" style={{ maxHeight: 280 }}><table><thead><tr><th>{T.dash.voidColStore}</th><th>{T.dash.voidColPos}</th><th>{T.dash.voidColBy}</th><th>{T.dash.voidColAt}</th><th>{T.dash.voidColNote}</th></tr></thead>
            <tbody>{vd.recent.map(r => <tr key={`${r.vacancy_id}-${r.cycle_no}`}><td>{r.store_code} {r.store_name}</td><td>{r.position_title}</td><td>{r.voided_by}</td><td>{fmtDt(r.voided_at)}</td><td>{r.void_note ?? ''}</td></tr>)}</tbody></table></div></>}</div>}
      <div className="tiles" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))' }}>
        {bars(T.dash.aging, k.aging, 'var(--yellow)', true, key => q({ aging: key === NOT_STARTED ? 'not_started' : key }), key => (key === NOT_STARTED ? T.dash.notStarted : key))}
        {bars(T.dash.pipeline, k.pipeline, 'var(--blue)', true, key => q({ group: 'external', cycle: 'open', status: stFilter(key) }), key => (key === NONE_ST ? T.dash.noStatus : optLabel(key)))}
        {bars(T.dash.internal, k.pipeline_internal, 'var(--green)', true, key => (key === 'In Progress' ? q({ group: 'internal', status: 'In Progress' }) : key === 'Done' ? q({ group: 'internal', status: '__done__', open: '0' }) : q({ group: 'internal', status: '__done__', cycle: 'open' })))}
        {bars(T.dash.byRegion, k.by_region, 'var(--green)', false, key => q({ region: key === '-' ? NONE : key }), key => (key === '-' ? T.dash.noRegion : key))}
        <PlanStrip byPlan={k.by_plan ?? {}} open={k.open} onDrill={drill} />
        <BarCard title={<span title={biParts(KPI.workloadTitle).sub}>{biParts(KPI.workloadTitle).main}</span>} color="var(--blue)" empty={biParts(KPI.workloadEmpty).main}
          items={wl.map(w => { const nt = KPI.workloadNote(w.avg_aging, w.aging_n ?? 0); return { key: w.recruiter ?? NONE, label: <>{w.recruiter ?? T.dash.noRecruiterBar}{w.unlisted && <> <Unlisted /></>}</>, title: `${w.recruiter ?? T.dash.noRecruiterBar} · ${biParts(nt).main} / ${biParts(nt).sub}`, value: w.open, unit: T.units.item, drill: () => drill(q({ open: '1', recruiter: w.recruiter ?? NONE })), note: w.avg_aging === null ? '-' : biParts(nt).main }; })} />
      </div>
    </>
  );
}

const NONE = '__none__';
const AREA_STORE_KEY = 'taconnect.areaStore';
const filterName = (k: string): string => (k === 'plan' ? T.plan : k === 'recruiter' ? 'Recruiter' : k === 'level' ? T.filter.fields.level : k === 'region' ? 'Region' : (T.filter.names as Record<string, string>)[k] ?? k);
const EMPTY_FILTERS = { q: '', store: '', plan: '', status: '', recruiter: '', level: '', region: '', department: '', aging: '', group: '', cycle: '', open: '' };
/** filters that come from Dashboard drill-down: shown as removable chips instead of dropdowns */
const CHIPS: Record<string, (v: string) => string> = {
  department: v => T.filter.chips.department(v),
  aging: v => (v === 'not_started' ? T.filter.chips.agingNone : T.filter.chips.agingDays(v)), group: v => (v === 'external' ? T.filter.chips.groupExternal : v === 'internal' ? T.filter.chips.groupInternal : v),
  cycle: v => (v === 'open' ? T.filter.chips.cycleOpen : v), };
const readFilters = () => { const p = new URLSearchParams(location.search); return Object.fromEntries(Object.entries(EMPTY_FILTERS).map(([k]) => [k, p.get(k) ?? ''])) as typeof EMPTY_FILTERS; };
const SORT_KEYS = ['store', 'department', 'position', 'level', 'plan', 'status', 'recruiter'];
const readSort = (): SortState => { const p = new URLSearchParams(location.search); const key = p.get('sort') ?? ''; return { key: SORT_KEYS.includes(key) ? key : '', dir: p.get('dir') === 'desc' ? 'desc' : 'asc' }; };

/** TA quick filters: what needs action next (filters only; no new rule). Each chip changes only its own filter, so the count on it is exactly what switching to it shows. */
const QUICK: { id: string; status?: string; set: Record<string, string> }[] = [
  { id: 'norec', set: { recruiter: NONE, open: '1' } },
  ...['Recruiting', 'Review CV', 'Interview', 'Hiring', 'Onboarding'].map(c => ({ id: c, status: c, set: { status: c } })),
];
interface Facets { total: number; by_status: Record<string, number>; no_recruiter: number }
/** remembers window scroll while a Drawer is open and puts it back when it closes */
function ScrollKeeper({ open }: { open: boolean }) {
  const y = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (open) { y.current = window.scrollY; return; }
    const back = y.current; y.current = null;
    if (back !== null) { window.scrollTo(0, back); requestAnimationFrame(() => window.scrollTo(0, back)); }
  }, [open]);
  return null;
}
function List({ me, tick, flash }: { me: Me; tick: number; flash: Set<number> }) {
  const confirm = useConfirm();
  const [rows, setRows] = useState<Row[]>([]);
  const [facets, setFacets] = useState<Facets | null>(null);
  const [loaded, setLoaded] = useState(false); const [loadErr, setLoadErr] = useState(''); const [cut, setCut] = useState<number | null>(null); // total when the API cut the list at its cap
  // always start at the top (no browser scroll restoration, no carry-over from the dashboard); coming back from a Drawer restores the old position
  useLayoutEffect(() => { if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; window.scrollTo(0, 0); }, []);
  const [lk, setLk] = useState<Awaited<ReturnType<typeof api.lookups>> | null>(null);
  // filters + sort live in the URL (?plan=...&sort=store&dir=desc) so a link restores the same view
  const [f, setF] = useState(readFilters);
  const [sort, setSort] = useState(readSort);
  useEffect(() => {
    const p = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]);
    if (sort.key) { p.set('sort', sort.key); p.set('dir', sort.dir); }
    const qs = p.toString(); history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`);
  }, [f, sort]);
  // AREA_HR: a store is chosen first (remembered); "all my stores" is the secondary link. The API limits every answer to the user's own stores either way.
  const isArea = me.role === 'AREA_HR';
  const [allScope, setAllScope] = useState(false);
  const gated = isArea && !f.store && !allScope && !Object.entries(f).some(([k, v]) => v && k !== 'store'); // no store chosen and nothing else asked for: do not show a list
  const pickStore = (code: string) => { setAllScope(code === ''); setF(x => ({ ...x, store: code })); try { if (code) localStorage.setItem(AREA_STORE_KEY, code); } catch { /* storage blocked: the choice is just not remembered */ } };
  useEffect(() => {
    if (!isArea || f.store || Object.entries(f).some(([k, v]) => v && k !== 'store')) return;
    try { const v = localStorage.getItem(AREA_STORE_KEY); if (v && me.stores?.includes(v)) setF(x => ({ ...x, store: v })); } catch { /* ignore */ }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [sel, setSel] = useState<Row | null>(null);
  const [viewing, setViewing] = useState<Row | null>(null); // history of a closed vacancy, opened from its group's "ไม่ว่าง" row (read-only)
  const [adding, setAdding] = useState<false | Row>(false); // {} = blank form, otherwise prefilled ("แจ้งตำแหน่งว่าง")
  useEffect(() => { api.lookups().then(setLk); }, []);
  const load = useCallback(() => {
    if (gated) { setRows([]); setCut(null); setLoadErr(''); setLoaded(true); return; }
    const p = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]);
    p.set('include_filled', '1'); // every role sees every position; the "Position state" filter (open=1 / open=0) narrows it
    if (me.role === 'TA') p.set('facets', '1'); // counts for the quick chips: same filters, minus the chip's own
    api.list(p.toString()).then(r => { setRows(r.rows); setFacets(r.facets ?? null); setCut(r.truncated ? (r.total ?? r.rows.length) : null); setLoadErr(''); setLoaded(true); }).catch(e => { setLoadErr(apiErrorText(e)); setLoaded(true); });
  }, [f, gated, me.role]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load, tick]);
  // size of the unfiltered Budget view of the same store, so the counter can say "N of M"
  const [baseTotal, setBaseTotal] = useState<number | null>(null);
  const filterKeys = Object.entries(f).filter(([k, v]) => v && k !== 'store').map(([k]) => k);
  const filterSig = `${f.store}|${filterKeys.length > 0}|${tick}`;
  useEffect(() => {
    if (filterKeys.length === 0) { setBaseTotal(null); return; }
    const p = new URLSearchParams({ include_filled: '1' }); if (f.store) p.set('store', f.store);
    let live = true; api.list(p.toString()).then(r => { if (live) setBaseTotal(positionTotal(r.rows)); }).catch(() => {});
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterSig]);
  // feedback after an action: sonner toasts (one slot: a new message replaces the previous one; errors stay until closed)
  const setToast = useCallback((t: string) => { toast.dismiss('fb'); if (t) toast.error(t, { id: 'fb', duration: Infinity }); }, []);
  const setOk = useCallback((t: string) => { toast.dismiss('fb'); if (t) toast.success(t, { id: 'fb', duration: 5000 }); }, []);
  const [saving, setSaving] = useState<string | null>(null);
  const [cellSt, setCellSt] = useState<Record<string, CellState>>({}); // Saved / Error marker per cell, cleared after a few seconds
  const markCell = (key: string, st: CellState) => { setCellSt(m => ({ ...m, [key]: st })); setTimeout(() => setCellSt(m => { const { [key]: _gone, ...rest } = m; return rest; }), st === 'error' ? 6000 : 2500); };
  const cs = (r: Row, field: string): CellState => (saving === `${r.vacancy_id}:${field}` ? 'saving' : cellSt[`${r.vacancy_id}:${field}`] ?? 'idle');
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
  /** Quick edit: change a field straight from the table (same PATCH, audit and RBAC as the drawer) */
  const askNote = useAskNote();
  const quickSave = async (r: Row, field: string, value: string | null) => {
    if ((r[field] ?? '') === (value ?? '')) return;
    // Hold plan and Promote / Transfer Done need a Note (Done also an effective date)
    let extra: Row = {};
    if (field === 'fulfillment_plan' && value === 'Hold') {
      const a = await askNote({ title: T.note.holdTitle, message: T.note.holdMsg, submitLabel: T.note.holdOk }); if (!a) return; extra = { note: a.note };
    } else if (field === 'recruitment_status' && isInternalDone(value)) {
      const a = await askNote({ title: T.note.doneTitle(String(value)), message: T.note.doneMsg, withDate: true, submitLabel: T.note.doneOk(String(value)) }); if (!a) return; extra = { note: a.note, effective_date: a.date };
    }
    const key = `${r.vacancy_id}:${field}`; setSaving(key); setToast('');
    try {
      const nr = await api.patch(r.vacancy_id, r.row_version, { [field]: value }, extra); setRows(rs => rs.map(x => (x.vacancy_id === nr.vacancy_id ? nr : x)));
      markCell(key, 'saved');
      if (nr.cleared?.includes('recruitment_status')) setOk(T.list.planChanged);
    }
    catch (e) {
      markCell(key, 'error');
      if (e instanceof ApiError && e.status === 409) { setToast(T.list.stale); setRows(rs => rs.map(x => (x.vacancy_id === r.vacancy_id ? e.body.current : x))); }
      else setToast(apiErrorText(e));
    } finally { setSaving(null); }
  };
  const planText = (c?: string | null) => (c ? <span title={optLabel(c)}>{cellLabel(c)}</span> : '-');
  const quickSelect = (r: Row, field: 'fulfillment_plan' | 'recruitment_status') => {
    if (!lk) return '-';
    if (field === 'fulfillment_plan') {
      if (!me.editable.includes(field)) return planText(r[field]);
      return <InlineSelect ariaLabel={T.plan} value={r[field] ?? ''} emptyLabel={T.common.pick} state={cs(r, field)} onChange={v => quickSave(r, field, v)}
        options={(lk.domains.fulfillment_plan ?? []).map(o => ({ value: o.code, label: optLabel(o.code), short: cellLabel(o.code) }))} />;
    }
    // status depends on the plan: External -> TA/ADMIN only (HR read-only), Internal -> HR (In Progress / Done), Hold -> automatic, no plan -> "-"
    const g = statusGroup(r.fulfillment_plan);
    if (g === 'none') return '-';
    if (g === 'hold') return statusPill('Hold');
    if (!canEditStatus(me, r.fulfillment_plan)) return g === 'external' ? externalReadOnly(r) : <>{statusPill(r.recruitment_status)}{pendingBadge(r)}</>;
    const dom = lk.domains[g === 'external' ? 'recruitment_status' : 'internal_progress'] ?? [];
    const ok = allowedStatuses(r.fulfillment_plan);
    return <><InlineSelect ariaLabel={T.progress} value={r.recruitment_status ?? ''} emptyLabel={T.common.pick} state={cs(r, field)} onChange={v => quickSave(r, field, v)}
      options={dom.filter(o => ok.includes(o.code)).map(o => ({ value: o.code, label: optLabel(o.code), short: cellLabel(o.code) }))} />{pendingBadge(r)}</>;
  };
  const quickRecruiter = (r: Row) => (me.editable.includes('recruiter')
    ? <><InlineSelect ariaLabel="Recruiter" value={r.recruiter ?? ''} emptyLabel={T.common.none} state={cs(r, 'recruiter')} onChange={v => quickSave(r, 'recruiter', v)}
        options={[...(r.recruiter && !(lk?.recruiters ?? []).some(o => o.toLowerCase() === r.recruiter.toLowerCase()) ? [{ value: r.recruiter, label: T.common.notListedFn(r.recruiter) }] : []), ...(lk?.recruiters ?? []).map(n => ({ value: n, label: n }))]} />{r.recruiter_unlisted && <Unlisted />}</>
    : <>{r.recruiter ?? '-'}{r.recruiter_unlisted && <> <Unlisted /></>}</>);
  // store header box (HR_STORE / AREA_HR); the weekly store-confirmation UI was removed (API endpoint kept, not called)
  const canConfirm = me.role === 'HR_STORE' || me.role === 'AREA_HR';
  const confirmStore = f.store || (me.stores && me.stores.length === 1 ? me.stores[0] : '');
  const confirmInfo = lk?.stores.find(x => x.code === confirmStore);
  const posTotal = useMemo(() => positionTotal(rows), [rows]);
  const hasFilter = Object.entries(f).some(([k, v]) => v);
  const sortedRows = useMemo(() => sortRows(rows, sort), [rows, sort]);
  const toggleSort = (key: string) => setSort(s => (s.key !== key ? { key, dir: 'asc' } : s.dir === 'asc' ? { key, dir: 'desc' } : { key: '', dir: 'asc' }));
  const exportQs = () => { const p = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]); return p.toString(); };
  const [exporting, setExporting] = useState(false);
  const busyNow = saving !== null || exporting;
  useEffect(() => { if (busyNow) toast.loading(T.list.saving, { id: 'saving' }); else toast.dismiss('saving'); return () => { toast.dismiss('saving'); }; }, [busyNow]);
  const doExport = async () => {
    setExporting(true); setToast('');
    try {
      const { blob, name } = await api.exportXlsx(exportQs());
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); setOk(T.list.exported);
    } catch (e) { setToast(apiErrorText(e)); } finally { setExporting(false); }
  };
  const closedOf = (r: Row) => r.row_type === 'closed' || r.is_open === false;
  const noEdit = (r: Row) => ({ title: closedOf(r) ? T.list.closedNoEdit : undefined, onClick: stop });
  const cols: GridColumn<Row>[] = [
    { id: 'store', header: T.grid.store.head, tip: T.grid.store.tip, sortKey: 'store', width: '11%', cell: r => <div className="cellval"><span className="trunc" title={r.store_name}>{r.store_name}</span><small>{r.store_code}</small></div> },
    { id: 'department', header: T.grid.department.head, tip: T.grid.department.tip, sortKey: 'department', width: '9%', cell: r => r.department },
    { id: 'position', header: T.grid.position.head, tip: T.grid.position.tip, sortKey: 'position', width: '20%', cell: r => <div className="cellval"><span className="trunc" title={r.position_title}>{r.position_title}</span>{r.row_type === 'open' && r.vacancy_reason && <div className="opened-info">{(T.reasonShort as Record<string, string>)[r.vacancy_reason] ?? r.vacancy_reason}{r.requested_start_date ? T.list.startFrom(fmtDmy(r.requested_start_date)) : ''}</div>}{r.dq.length > 0 && <div className="dq">⚠ {r.dq.map((d: Row) => dqText(d.code, d.message_th)).join(' · ')}</div>}</div> },
    { id: 'level', header: T.grid.level.head, tip: T.grid.level.tip, sortKey: 'level', width: '11%', cell: r => r.level },
    { id: 'plan', header: T.grid.plan.head, tip: T.grid.plan.tip, sortKey: 'plan', width: '19%', cellProps: r => (r.row_type === 'filled' ? {} : noEdit(r)),
      cell: r => (r.row_type === 'filled' ? '-' : closedOf(r) ? planText(r.fulfillment_plan) : quickSelect(r, 'fulfillment_plan')) },
    { id: 'status', header: T.grid.status.head, tip: T.grid.status.tip, sortKey: 'status', width: '18%', cellProps: r => (r.row_type === 'filled' ? {} : noEdit(r)),
      cell: r => (r.row_type === 'filled' ? <Badge variant="neutral">{T.list.filledBadge(r.filled_hc, r.budget_hc)}</Badge> : closedOf(r) ? (r.recruitment_status ? <>{statusPill(r.recruitment_status)} <ClosedBadge /></> : <ClosedBadge />) : quickSelect(r, 'recruitment_status')) },
    { id: 'recruiter', header: T.grid.recruiter.head, tip: T.grid.recruiter.tip, sortKey: 'recruiter', width: '12%', cellProps: r => noEdit(r),
      cell: r => (r.row_type === 'filled'
        ? (me.can_report_vacancy && <Button variant="secondary" onClick={() => setAdding({ store_code: r.store_code, department: r.department, level: r.level, position_title: r.position_title, ...(r.closed_vacancy_id ? { closed_vacancy_id: r.closed_vacancy_id } : {}) })}>{T.list.report}</Button>)
        : closedOf(r) ? (r.recruiter ?? '-') : quickRecruiter(r)) },
  ];
  const withCur = (opts: string[], cur: string) => (cur && !opts.includes(cur) ? [cur, ...opts] : opts);
  const statusOpts = withCur([...new Set([...(lk?.domains.recruitment_status ?? []), ...(lk?.domains.internal_progress ?? []), ...(lk?.domains.hold_status ?? [])].map(o => o.code))], f.status === NONE ? '' : f.status);
  const NOT_SET = T.common.notSet;
  const filterFields: FilterField[] = [
    ...((me.stores === null || me.stores.length > 1) && !isArea ? [{ id: 'store', label: T.filter.fields.store, options: (lk?.stores ?? []).map(x => ({ value: x.code, label: `${x.code} ${x.name}` })) }] : []),
    { id: 'open', label: T.filter.fields.open, options: [{ value: '1', label: T.filter.openYes }, { value: '0', label: T.filter.openNo }] },
    { id: 'plan', label: T.filter.fields.plan, options: withCur((lk?.domains.fulfillment_plan ?? []).map(o => o.code), f.plan).map(c => ({ value: c, label: optLabel(c) })) },
    { id: 'status', label: T.filter.fields.status, options: [{ value: NONE, label: NOT_SET, ...(facets ? { hint: facets.by_status[NONE] ?? 0 } : {}) }, ...statusOpts.map(c => ({ value: c, label: optLabel(c), ...(facets ? { hint: facets.by_status[c] ?? 0 } : {}) }))] },
    { id: 'recruiter', label: T.filter.fields.recruiter, options: [{ value: NONE, label: T.common.noRecruiter }, ...withCur(lk?.facets.recruiters ?? [], f.recruiter === NONE ? '' : f.recruiter).map(c => ({ value: c, label: c }))] },
    { id: 'level', label: T.filter.fields.level, options: withCur(lk?.facets.levels ?? [], f.level).map(c => ({ value: c, label: c })) },
    { id: 'region', label: T.filter.fields.region, options: withCur(lk?.facets.regions ?? [], f.region).map(c => ({ value: c, label: c })) },
  ];
  const chipsList: FilterChip[] = [
    ...filterFields.filter(fd => f[fd.id as keyof typeof f]).map(fd => { const v = f[fd.id as keyof typeof f]; return { id: fd.id, label: fd.label, value: fd.options.find(o => o.value === v)?.label ?? v }; }),
    ...Object.entries(CHIPS).filter(([k]) => f[k as keyof typeof f]).map(([k, fmt]) => ({ id: k, label: fmt(f[k as keyof typeof f]) })),
  ];
  const removeChip = (id: string) => setF({ ...f, [id]: '' });
  return (
    <>
      <div className="pagehead"><h2>{T.nav.list}</h2>{me.role === 'EXEC' && <span className="readonly-badge" title={T.readOnlyHint}>{T.readOnly}</span>}</div>
      {isArea && <div className="areapick mb-3" role="group" aria-label={biParts(AREA.pickTitle).main}>
        <div className="mb-1 text-sm font-semibold" title={biParts(AREA.pickTitle).sub}>{biParts(AREA.pickTitle).main}</div>
        <div className="flex flex-wrap items-center gap-2">
          {(lk?.stores ?? []).filter(x => me.stores?.includes(x.code)).map(x => <Button key={x.code} size="sm" variant={f.store === x.code ? 'default' : 'secondary'} aria-pressed={f.store === x.code} title={`${x.code} ${x.name}`} onClick={() => pickStore(x.code)}><b>{x.code}</b>&nbsp;<span className="trunc">{x.name}</span></Button>)}
          <button type="button" className={`ml-2 text-sm underline underline-offset-2 hover:text-primary ${allScope ? 'font-semibold text-primary' : 'text-muted-foreground'}`} aria-pressed={allScope} title={biParts(AREA.all).sub} onClick={() => pickStore('')}>{biParts(AREA.all).main}</button>
        </div></div>}
      {canConfirm && !isArea && <div className="storebox"><b className="trunc" title={confirmStore ? T.list.storeLine(confirmStore, confirmInfo?.name) : T.list.openTitle}>{confirmStore ? T.list.storeLine(confirmStore, confirmInfo?.name) : T.list.openTitle}</b></div>}
      {me.role === 'TA' && <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label={T.quick.group} title={T.quick.hint}>{QUICK.map(q => { const on = Object.entries(q.set).every(([k, v]) => f[k as keyof typeof f] === v);
        const n = facets ? (q.status ? facets.by_status[q.status] ?? 0 : facets.no_recruiter) : null; const label = q.status ? codeParts(q.status).main : T.quick.noRecruiter;
        return <Button key={q.id} size="sm" variant={on ? 'default' : 'secondary'} className={`rounded-full max-[900px]:min-h-11 ${n === 0 && !on ? 'opacity-60' : ''}`} aria-pressed={on} data-count={n ?? undefined}
          onClick={() => setF(on ? { ...f, ...Object.fromEntries(Object.keys(q.set).map(k => [k, ''])) } : { ...f, ...q.set })}>{label}{n !== null && <span className="ml-1.5 rounded-full bg-background/70 px-1.5 text-xs font-semibold tabular-nums text-foreground">{n.toLocaleString('en-US')}</span>}</Button>; })}</div>}
      <FilterToolbar filters={chipsList} onRemove={removeChip} onClearAll={() => setF({ ...EMPTY_FILTERS })} canClear={hasFilter} alert={baseTotal !== null && posTotal < baseTotal}
        count={<span aria-live="polite">{loaded ? (baseTotal !== null && posTotal < baseTotal ? <b className="rounded-md border border-warning bg-[var(--st-wait-bg)] px-2 py-0.5 font-semibold text-warning-foreground">{T.list.filtering(posTotal, baseTotal ?? 0, filterKeys.map(filterName).join(', '))}</b> : T.list.count(rows.filter(r => r.row_type === 'open').length, posTotal)) : <Skeleton className="h-4 w-32" />}</span>}
        addFilter={{ fields: filterFields, onAdd: (_c, field, value) => setF({ ...f, [field.id]: value }), align: 'start' }}
        start={<Input placeholder={T.filter.search} aria-label={T.filter.search} className="col-span-2 sm:w-56" value={f.q} onChange={e => setF({ ...f, q: e.target.value })} />}>
        <Button variant="secondary" onClick={doExport} disabled={exporting}><Download aria-hidden="true" />{exporting ? T.common.exporting : T.list.exportExcel}</Button>
      </FilterToolbar>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        {me.can_add_position && <Button onClick={() => setAdding({})}>{T.list.addPosition}</Button>}
      </div>
      {loaded && cut !== null && <div role="alert" className="mb-3 rounded-md border border-warning bg-[var(--st-wait-bg)] px-3 py-2 text-sm font-semibold text-warning-foreground">{T.list.truncated(rows.filter(r => r.row_type !== 'filled').length, cut)}</div>}
      {gated ? <EmptyState kind="filtered" message={biParts(AREA.pickEmpty).main}><small>{biParts(AREA.pickHint).main}</small></EmptyState> : !loaded ? <SkeletonTable cols={7} /> : loadErr ? <EmptyState kind="error" message={T.list.loadError} onRetry={load} /> : sortedRows.length === 0 ? <DataGrid label={T.grid.listLabel} rows={sortedRows} getKey={r => r.row_key ?? String(r.vacancy_id)} sort={sort} onSort={toggleSort} columns={cols}
        empty={<EmptyState kind={hasFilter ? 'filtered' : 'empty'} message={hasFilter ? undefined : T.list.empty} onClear={() => setF({ ...EMPTY_FILTERS })} />} /> :
      <DataGrid label={T.grid.listLabel} rows={sortedRows} getKey={r => r.row_key ?? String(r.vacancy_id)} sort={sort} onSort={toggleSort} columns={cols}
        rowClass={r => `${r.row_type === 'filled' ? `filled${r.closed_vacancy_id ? ' hasclosed' : ''}` : closedOf(r) ? 'closedrow' : ''} ${flash.has(r.vacancy_id) ? 'flash' : ''}`}
        onRowClick={r => { if (r.row_type !== 'filled') setSel(r); else if (r.closed_vacancy_id) api.vacancy(r.closed_vacancy_id).then(setViewing).catch(() => setToast(T.list.historyFail)); }} />}
      <ScrollKeeper open={!!(sel || viewing || adding)} />
      {sel && lk && <Drawer me={me} lk={lk} row={sel} onDone={setOk} onClose={() => { setSel(null); load(); }} />}
      {viewing && lk && <Drawer me={me} lk={lk} row={viewing} readonly onClose={() => setViewing(null)} />}
      {adding && lk && <Drawer me={me} lk={lk} row={null} prefill={adding} onDone={setOk} onClose={() => { setAdding(false); load(); }} />}
    </>
  );
}

type Lk = Awaited<ReturnType<typeof api.lookups>>;
const INFO_KEYS = ['vacancy_reason', 'vacancy_reason_note', 'incumbent_effective_date', 'requested_start_date'] as const;
/** the three facts required every time a position is opened: reason (+ text when "อื่นๆ"), employee effective date, requested recruiting start */
function openInfoProblems(v: Row): string[] {
  const out: string[] = [];
  if (!v.vacancy_reason) out.push(T.form.problems.reason);
  else if (v.vacancy_reason === OTHER_REASON) { const m = textProblem(String(v.vacancy_reason_note ?? '').trim(), T.form.problems.reasonOther); if (m) out.push(m); }
  if (!v.incumbent_effective_date) out.push(T.form.problems.effective);
  if (!v.requested_start_date) out.push(T.form.problems.start);
  return out;
}
const reasonLabel = (lk: Lk, code?: string | null) => (code ? reasonName(code, lk.domains.vacancy_reason?.find(o => o.code === code)?.label) : '-');
/** one-line summary of a cycle's opening info, e.g. "พนักงานลาออก · มีผล 01/12/2569 · เริ่มสรรหา 15/12/2569" */
const infoLine = (lk: Lk, c: Row) => (c.vacancy_reason
  ? `${c.vacancy_reason === OTHER_REASON && c.vacancy_reason_note ? T.drawer.infoLine.other(c.vacancy_reason_note) : reasonLabel(lk, c.vacancy_reason)} · ${T.drawer.infoLine.effective} ${c.incumbent_effective_date ? fmtDmy(c.incumbent_effective_date) : '-'} · ${T.drawer.infoLine.start} ${c.requested_start_date ? fmtDmy(c.requested_start_date) : '-'}`
  : '');
function OpenInfoForm({ lk, value, onChange }: { lk: Lk; value: Row; onChange: (v: Row) => void }) {
  const set = (k: string, v: string) => onChange({ ...value, [k]: v || null, ...(k === 'vacancy_reason' && v !== OTHER_REASON ? { vacancy_reason_note: null } : {}) });
  return <div className="infobox">
    <label>{T.form.reason}</label>
    <select value={value.vacancy_reason ?? ''} onChange={e => set('vacancy_reason', e.target.value)}><option value="" />{(lk.domains.vacancy_reason ?? []).map(o => <option key={o.code} value={o.code}>{reasonName(o.code, o.label)}</option>)}</select>
    {value.vacancy_reason === OTHER_REASON && <input style={{ marginTop: 6, width: '100%' }} placeholder={T.form.reasonOther} maxLength={200} value={value.vacancy_reason_note ?? ''} onChange={e => set('vacancy_reason_note', e.target.value)} />}
    <label htmlFor="f-effective">{T.form.effective}</label><input id="f-effective" type="date" aria-describedby="f-effective-help" value={value.incumbent_effective_date ?? ''} onChange={e => set('incumbent_effective_date', e.target.value)} />
    <small id="f-effective-help" className="helper">{T.form.effectiveHelp}</small>
    <label htmlFor="f-start">{T.form.start}</label><input id="f-start" type="date" aria-describedby="f-start-help" value={value.requested_start_date ?? ''} onChange={e => set('requested_start_date', e.target.value)} />
    <small id="f-start-help" className="helper">{T.form.startHelp}</small>
  </div>;
}
/** counter "M ตำแหน่ง": one per Budget group (open vacancies and the not-vacant row of a group count once) + every vacancy without a Budget */
function positionTotal(rows: Row[]): number {
  const groups = new Set<string>(); let n = 0;
  for (const r of rows) { if (r.has_budget === false) n++; else groups.add(`${String(r.store_code).trim()}|${r.department}|${r.level}`); }
  return n + groups.size;
}

function Drawer({ me, lk, row, onClose, prefill, readonly, onDone }: { me: Me; lk: Awaited<ReturnType<typeof api.lookups>>; row: Row | null; onClose: () => void; prefill?: Row; readonly?: boolean; onDone?: (msg: string) => void }) {
  const isNew = row === null;
  const [cur, setCur] = useState<Row>(row ?? { headcount: 1 });
  const [draft, setDraft] = useState<Row>(prefill ?? {});
  const [err, setErr] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [addBudget, setAddBudget] = useState(false); const [makeVacancy, setMakeVacancy] = useState(true); const [budgetHc, setBudgetHc] = useState('1');
  const [audit, setAudit] = useState<Row[]>([]);
  const [cycles, setCycles] = useState<Row[]>([]);
  const [reopening, setReopening] = useState<Row | null>(null);
  const [voidAsk, setVoidAsk] = useState(false);
  const [reported, setReported] = useState<{ created: Row; info: Row } | null>(null); // set after a vacancy was reported: the drawer shows what was saved
  useEffect(() => { if (reported) toast.dismiss('fb'); }, [reported]); // the summary panel is the confirmation: the toast would sit on top of its Done button on a phone
  const [notes, setNotes] = useState<Row[]>([]);
  const [note, setNote] = useState('');
  const loadNotes = useCallback(() => { if (row && me.can_comment) api.comments(row.vacancy_id).then(r => setNotes(r.rows)).catch(() => setNotes([])); }, [row, me.can_comment]);
  const loadHistory = useCallback((id: number) => { api.audit(id).then(r => setAudit(r.rows)); api.cycles(id).then(r => setCycles(r.rows)); }, []);
  useEffect(() => { if (row) loadHistory(row.vacancy_id); loadNotes(); }, [row, loadNotes, loadHistory]);
  const plan: string | null = ('fulfillment_plan' in draft ? draft.fulfillment_plan : cur.fulfillment_plan) ?? null;
  const planStatuses = allowedStatuses(plan);
  // status shown for the (draft) plan: a status that does not fit the plan is shown cleared (the server clears it on save)
  // a plan chosen in the form shows the status the server will set for it (Internal -> In Progress, Hold -> Hold, External -> waits for TA)
  const planPicked = 'fulfillment_plan' in draft && (draft.fulfillment_plan ?? null) !== (cur.fulfillment_plan ?? null);
  const effStatus: string = planPicked ? (defaultStatus(plan) ?? '') : 'recruitment_status' in draft ? (draft.recruitment_status ?? '') : (planStatuses.includes(cur.recruitment_status) ? cur.recruitment_status : '');
  const val = (k: string) => (k === 'recruitment_status' ? effStatus : ((k in draft ? draft[k] : cur[k]) ?? ''));
  const editable = (k: string) => !readonly && (k === 'recruitment_status' ? !isNew : me.editable.includes(k) && (!isNew || FIELD_KEYS.includes(k)));
  // conditional fields: Promote/Transfer status only for Internal plans; start date only when Onboarding
  // one status field only, by plan: External = Recruitment Status (TA), Internal = In Progress / Done, Hold = automatic, none = hidden
  const group = statusGroup(plan);
  const visible = (k: string) => (k === 'internal_status' ? false : k === 'recruitment_status' ? group !== 'none' : k === 'start_date' ? val('recruitment_status') === 'Onboarding' : true);
  const statusLabel = group === 'internal' ? T.drawer.statusInternal : group === 'hold' ? T.drawer.statusAuto : T.progress;
  const fields = ORDER.filter(k => editable(k) && visible(k));
  const canSave = isNew || fields.some(k => k !== 'recruitment_status' || canEditStatus(me, plan));
  const askNote = useAskNote();
  const save = async () => {
    // a Hold plan, or Promote / Transfer Done, needs a Note (Done also an effective date): ask before saving
    const changes: Row = { ...draft }; let extra: Row = {};
    if (planPicked) delete changes.recruitment_status; // the server sets the default status of the new plan
    if (plan === 'Hold' && (planPicked || isNew)) {
      const a = await askNote({ title: T.note.holdPlanTitle, message: T.note.holdMsg, submitLabel: T.note.holdOk }); if (!a) return; extra = { note: a.note };
    } else if (!planPicked && isInternalDone(changes.recruitment_status) && changes.recruitment_status !== cur.recruitment_status) {
      const a = await askNote({ title: T.note.doneTitle(String(changes.recruitment_status)), message: T.note.doneMsg, withDate: true, submitLabel: T.note.doneOk(String(changes.recruitment_status)) }); if (!a) return; extra = { note: a.note, effective_date: a.date };
    }
    if (isNew && (!me.can_add_position || locked || makeVacancy)) { // reporting a vacancy: check the facts first, then ask once
      const pb = openInfoProblems(draft); if (pb.length) { setErr(pb); return; }
      if (!(await confirm({ title: T.titles.reportVacancy, message: T.confirm.report(String(draft.position_title ?? ''), String(draft.store_code ?? '')), confirmLabel: T.confirm.reportOk, cancelLabel: T.confirm.cancel }))) return;
    }
    let createdRow: Row = {}; const reportsVacancy = isNew && (!me.can_add_position || locked || makeVacancy);
    setBusy(true); setErr([]);
    try {
      if (isNew) {
        if (!me.can_add_position || locked || makeVacancy) { const pb = openInfoProblems(draft); if (pb.length) { setErr(pb); setBusy(false); return; } }
        const adminExtra: Row = me.can_add_position && !locked ? { add_to_budget: addBudget, create_vacancy: makeVacancy, ...(addBudget ? { budget_hc: Number(budgetHc) } : {}) } : {};
        if (adminExtra.add_to_budget && !(Number.isInteger(Number(budgetHc)) && Number(budgetHc) >= 1)) { setErr([T.form.problems.budgetHc]); setBusy(false); return; }
        if (me.can_add_position && !locked && !addBudget && !makeVacancy) { setErr([T.form.problems.pickOne]); setBusy(false); return; }
        createdRow = await api.create({ ...draft, ...(!me.can_add_position || locked || makeVacancy ? {} : Object.fromEntries(INFO_KEYS.map(k => [k, undefined]))), store_code: draft.store_code, department: draft.department, level: draft.level, position_title: draft.position_title, ...extra, ...adminExtra });
      }
      else { const r = await api.patch(cur.vacancy_id, cur.row_version, changes, extra); setCur(r); setDraft({}); loadHistory(cur.vacancy_id); }
      onDone?.(isNew ? T.titles.reportDone : T.list.saved);
      if (reportsVacancy) { setReported({ created: createdRow, info: { ...draft } }); return; } // HR sees a summary + next steps; closing the panel closes the drawer
      onClose();
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status === 409) { setCur(e.body.current); setErr([T.list.staleDrawer]); }
        else setErr(apiErrorList(e));
      } else setErr(apiErrorList(e));
    } finally { setBusy(false); }
  };
  const doReopen = async () => {
    if (!reopening) return;
    if (!(await confirm({ title: T.titles.reopen, message: T.confirm.reopenMsg, confirmLabel: T.confirm.reopenOk, cancelLabel: T.confirm.cancel }))) return;
    setBusy(true); setErr([]);
    try { const r = await api.reopen(cur.vacancy_id, cur.row_version, reopening); setCur(r); setDraft({}); setReopening(null); loadHistory(cur.vacancy_id); onDone?.(T.titles.reopenDone); }
    catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.body?.current) { setCur(e.body.current); setErr([T.list.staleReopen]); }
      else setErr(apiErrorList(e));
    } finally { setBusy(false); }
  };
  const doVoid = async (note: string) => {
    setVoidAsk(false); setBusy(true); setErr([]);
    try { await api.voidCycle(cur.vacancy_id, note); onDone?.(T.voidCycle.done); onClose(); } // the list reloads on close
    catch (e) { setErr(apiErrorList(e)); }
    finally { setBusy(false); }
  };
  const addNote = async () => {
    setBusy(true); setErr([]);
    try { await api.addComment(cur.vacancy_id, note); setNote(''); loadNotes(); }
    catch (e) { setErr(apiErrorList(e)); }
    finally { setBusy(false); }
  };
  const input = (k: string) => {
    if (k === 'recruitment_status') {
      const g = statusGroup(plan);
      if (g === 'none') return <input value="-" disabled title={T.drawer.noStatusPlan} />;
      if (g === 'hold') return <input value="Hold" disabled title={T.drawer.holdAuto} />;
      if (planPicked) return <input value={effStatus ? optLabel(effStatus) : '-'} disabled title={T.drawer.defaultAfterSave} />;
      if (!canEditStatus(me, plan)) return <input value={effStatus ? optLabel(effStatus) : '-'} disabled title={g === 'external' ? T.drawer.externalByTa : undefined} />;
      const dom = lk.domains[g === 'external' ? 'recruitment_status' : 'internal_progress'] ?? [];
      return <select value={effStatus} onChange={e => setDraft({ ...draft, recruitment_status: e.target.value || null })}><option value="" />{dom.filter(o => planStatuses.includes(o.code)).map(o => <option key={o.code} value={o.code}>{optLabel(o.code)}</option>)}</select>;
    }
    if (k === 'recruiter') return <><RecruiterSelect value={val(k)} options={lk.recruiters} onChange={v => setDraft({ ...draft, recruiter: v })} />{cur.recruiter_unlisted && !('recruiter' in draft) && <Unlisted />}</>;
    const dom = DOMAIN[k];
    if (dom) return <select value={val(k)} onChange={e => setDraft({ ...draft, [k]: e.target.value || null })}><option value="" />{lk.domains[dom]?.map(o => <option key={o.code} value={o.code}>{k === 'fulfillment_plan' ? optLabel(o.code) : o.label}</option>)}</select>;
    if (DATES.has(k)) return <input type="date" value={val(k)} onChange={e => setDraft({ ...draft, [k]: e.target.value || null })} />;
    return <input value={val(k)} onChange={e => setDraft({ ...draft, [k]: e.target.value })} />;
  };
  const [budget, setBudget] = useState<Row[] | null>(null);
  // Budget of the store: drawer table for an existing vacancy, department / level suggestions for a new one
  const budgetStoreCode = String(isNew ? (draft.store_code ?? '') : (row?.store_code ?? '')).trim();
  useEffect(() => { setBudget(null); if (budgetStoreCode) api.budgetStore(budgetStoreCode).then(r => setBudget(r.rows)).catch(() => setBudget(null)); }, [budgetStoreCode]);
  /** opened from a "not vacant" row: store / department / level / title are fixed, only the plan and the opening info can change */
  const locked = isNew && !!prefill?.store_code && !!prefill?.department && !!prefill?.level;
  // ADMIN "Add position" only: Save / Close stay in a sticky footer inside the drawer (errors are shown there too, with a height cap)
  const stickyFoot = me.can_add_position && isNew && !locked && !readonly;
  const footRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = footRef.current; const dr = el?.closest<HTMLElement>('.drawer'); if (!el || !dr) return;
    const set = () => { const h = `${Math.ceil(el.getBoundingClientRect().height)}px`; dr.style.setProperty('--dfoot-h', h); document.documentElement.style.setProperty('--dfoot-h', h); };
    set(); const ro = new ResizeObserver(set); ro.observe(el);
    return () => { ro.disconnect(); document.documentElement.style.removeProperty('--dfoot-h'); };
  }, [stickyFoot, reported]);
  const uniq = (xs: string[]) => [...new Set(xs)].sort((a, b) => a.localeCompare(b, 'th'));
  const budgetDepts = budget && budget.length ? uniq(budget.map(b => b.department)) : lk.departments;
  const levelsOfDept = budget && budget.length ? uniq(budget.filter(b => !draft.department || b.department === draft.department).map(b => b.level)) : [];
  const budgetLevels = levelsOfDept.length ? levelsOfDept : budget && budget.length ? uniq(budget.map(b => b.level)) : lk.levels;
  const noteProblem = note.trim() ? textProblem(note, 'Note') : null;
  const dirty = Object.keys(draft).length > 0;
  const unsaved = Object.keys(draft).some(k => draft[k] !== (prefill ?? {})[k]) || note.trim() !== '' || reopening !== null; // a prefilled new-position form is not "unsaved" until edited
  // Esc / click outside close the drawer; unsaved edits ask first
  const confirm = useConfirm(); const asking = useRef(false);
  const tryClose = useCallback(async () => {
    if (asking.current) return;
    if (unsaved && !reported) { asking.current = true; const discard = await confirm({ title: T.confirm.unsavedTitle, message: T.confirm.unsavedMsg, confirmLabel: T.confirm.discard, cancelLabel: T.confirm.keepEditing, danger: true }); asking.current = false; if (!discard) return; }
    onClose();
  }, [unsaved, reported, onClose, confirm]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.modal')) tryClose(); };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, [tryClose]);
  return (
    <>
    <div className="backdrop" onMouseDown={tryClose} />
    <div className={stickyFoot ? 'drawer drawer--foot' : 'drawer'}>
      {!stickyFoot && <Button variant="ghost" size="sm" onClick={tryClose} className="float-right">{T.common.close}</Button>}
      {reported ? <ReportedPanel lk={lk} data={reported} onClose={onClose} /> : <>
      <h3>{isNew ? (locked ? (prefill?.closed_vacancy_id ? T.titles.reopen : T.titles.reportVacancy) : T.titles.newPosition) : `${cur.vacancy_no} · ${cur.store_code} ${cur.store_name}`}</h3>
      {!isNew && <p>{cur.department} · {cur.position_title} ({cur.level}) · {cur.is_open === false ? <b>{T.drawer.closed}</b> : <b>{T.drawer.open}</b>}</p>}
      {!isNew && group !== 'none' && <div className="statusbox">
        <span>{statusLabel}</span><b>{effStatus ? optLabel(effStatus) : '-'}</b>{pendingBadge(cur)}
        <small>{cur.recruitment_status_changed_at ? T.drawer.changedLast(fmtDt(cur.recruitment_status_changed_at), cur.recruitment_status_changed_by ?? '-') : T.drawer.neverChanged}</small>
      </div>}
      {isNew && <>
        <label>{T.form.store}</label><select disabled={locked} value={draft.store_code ?? ''} onChange={e => setDraft({ ...draft, store_code: e.target.value, department: '', level: '' })}><option value="" />{lk.stores.map(s => <option key={s.code} value={s.code}>{s.code} {s.name}</option>)}</select>
        <label>{T.form.department}{!locked && budget && budget.length > 0 && <small>{T.form.departmentHint}</small>}</label>{locked ? <input disabled value={draft.department ?? ''} /> : <ComboSelect key={`dep-${draft.store_code}`} value={draft.department ?? ''} options={budgetDepts} onChange={v => setDraft({ ...draft, department: v })} />}
        <label>{T.form.level}</label>{locked ? <input disabled value={draft.level ?? ''} /> : <ComboSelect key={`lvl-${draft.store_code}`} value={draft.level ?? ''} options={budgetLevels} onChange={v => setDraft({ ...draft, level: v })} />}
        <label>{T.form.title}</label><input disabled={locked} value={draft.position_title ?? ''} onChange={e => setDraft({ ...draft, position_title: e.target.value })} />
        {me.can_add_position && !locked && <div className="adminbox">
          <label className="chk"><input type="checkbox" checked={makeVacancy} onChange={e => setMakeVacancy(e.target.checked)} /> {T.form.makeVacancy}</label>
          <label className="chk"><input type="checkbox" checked={addBudget} onChange={e => setAddBudget(e.target.checked)} /> {T.form.addBudget}</label>
          {addBudget && <><label>{T.form.budgetHc}</label><input type="number" min={1} step={1} value={budgetHc} onChange={e => setBudgetHc(e.target.value)} /></>}
          {!addBudget && makeVacancy && <small>{T.form.noBudgetHint}</small>}
          {addBudget && !makeVacancy && <small>{T.list.budgetOnlyHint}</small>}
        </div>}
      </>}
      {isNew && (!me.can_add_position || locked || makeVacancy) && <><h3>{T.form.openInfo}</h3>
        {prefill?.closed_vacancy_id && <div className="warn">{T.form.hadClosed}</div>}
        <OpenInfoForm lk={lk} value={draft} onChange={v => setDraft(v)} /></>}
      {(locked ? fields.filter(k => k === 'fulfillment_plan') : fields).map(k => <div key={k}><label>{k === 'recruitment_status' ? statusLabel : (fieldLabel(k) ?? k)}</label>{input(k)}</div>)}
      {!isNew && cur.start_date && !fields.includes('start_date') && cur.recruitment_status === 'Onboarding' && <p>{T.drawer.startDateLine} <b>{fmtDate(cur.start_date)}</b></p>}
      {stickyFoot ? <div className="dfoot" ref={footRef} data-testid="dfoot">
        {err.length > 0 && <div className="dfoot-errs" role="alert">{err.map((e, i) => <div className="err" key={i}>{e}</div>)}</div>}
        <div className="dfoot-btns">
          <Button disabled={!dirty || busy} onClick={save}>{busy ? <><Loader2 aria-hidden="true" />{T.common.saving}</> : T.common.save}</Button>
          <Button variant="ghost" onClick={tryClose}>{T.common.close}</Button>
        </div></div> : <>
      {err.map((e, i) => <div className="err" key={i}>{e}</div>)}
      {!readonly && (isNew || canSave) && <p><Button disabled={!dirty || busy} onClick={save}>{busy ? <><Loader2 aria-hidden="true" />{T.common.saving}</> : T.common.save}</Button></p>}</>}
      {!isNew && !readonly && me.can_reopen && cur.cycle_closed_at && (reopening
        ? <div className="reopenbox"><b>{T.drawer.reopenRound((cur.cycle_no ?? 1) + 1)}</b>
            <OpenInfoForm lk={lk} value={reopening} onChange={setReopening} />
            <small>{T.drawer.reopenNote}</small>
            <p><Button disabled={busy || openInfoProblems(reopening).length > 0} onClick={doReopen}>{T.confirm.reopenOk}</Button> <Button variant="secondary" onClick={() => setReopening(null)}>{T.common.cancel}</Button></p></div>
        : <p><Button onClick={() => setReopening({})}>{T.titles.reopen}</Button></p>)}
      {!isNew && canShowVoid(me, cur, readonly) && <p><Button variant="destructive" disabled={busy} onClick={() => setVoidAsk(true)}>{T.voidCycle.button}</Button></p>}
      {voidAsk && <ConfirmDialog opts={{ title: T.voidCycle.title, message: T.voidCycle.message, warning: taStarted(cur) ? T.voidCycle.taStarted : undefined, noteLabel: T.voidCycle.noteLabel, noteMax: 300, confirmLabel: T.voidCycle.confirm, cancelLabel: T.confirm.cancel, danger: true }} onAnswer={(yes, note) => { if (yes) void doVoid(note ?? ''); else setVoidAsk(false); }} />}
      {!isNew && budget && budget.length > 0 && <details className="budget"><summary>{T.drawer.budgetOf(cur.store_code)}</summary>
        <table><thead><tr><th>{T.drawer.colDept}</th><th>{T.drawer.colLevel}</th><th>{T.drawer.colBudget}</th><th>{T.drawer.colOpen}</th><th>{T.drawer.colRate}</th></tr></thead>
          <tbody>{budget.map(b => <tr key={`${b.department}|${b.level}`} className={b.department === cur.department && b.level === cur.level ? 'me' : ''}>
            <td>{b.department}</td><td>{b.level}</td><td>{b.no_budget ? <Badge variant="destructive">{T.drawer.noBudget}</Badge> : b.budget_hc}</td><td>{b.vacancy_hc}</td>
            <td>{b.vacancy_rate === null ? '-' : `${(b.vacancy_rate * 100).toFixed(0)}%`}{!b.no_budget && b.vacancy_hc > b.budget_hc && <Badge variant="destructive" className="ml-1">{T.drawer.over}</Badge>}</td></tr>)}</tbody></table></details>}
      {!isNew && cycles.some(c => c.vacancy_reason && !c.voided_at) && <><h3>{T.drawer.openInfoTitle}</h3><table className="cycles"><tbody>
        {cycles.filter(c => c.vacancy_reason && !c.voided_at).map(c => <tr key={c.cycle_no}><td>{T.drawer.cycleN(c.cycle_no)}{c.cycle_no === cur.cycle_no && !cur.cycle_closed_at ? T.drawer.current : ''}</td><td>{infoLine(lk, c)}</td></tr>)}</tbody></table></>}
      {cycles.length > 0 && <><h3>{T.drawer.cyclesTitle}</h3><table className="cycles"><thead><tr><th>{T.drawer.cCycle}</th><th>{T.drawer.cOpened}</th><th>{T.drawer.cStarted}</th><th>{T.drawer.cClosed}</th><th>{T.drawer.cDays}</th></tr></thead>
        <tbody>{cycles.map(c => <tr key={c.cycle_no} className={c.voided_at ? 'opacity-60' : undefined}><td>{c.cycle_no}{c.voided_at && <div><Badge variant="neutral">{T.voidCycle.badge}</Badge></div>}{!!c.is_test && <div><Badge variant="warning-light" title={biParts(FRESH.test).sub}>{biParts(FRESH.test).main}</Badge></div>}</td><td>{fmtDt(c.opened_at)}{c.reopen_reason && <div><small>{c.reopen_reason}{c.reopened_by ? ` · ${c.reopened_by}` : ''}</small></div>}</td>
          <td>{c.recruiting_started_at ? fmtDt(c.recruiting_started_at) : T.common.notStarted}</td><td>{c.voided_at ? <small>{fmtDt(c.voided_at)}{c.voided_by ? ` · ${T.voidCycle.by(c.voided_by)}` : ''}{c.void_note ? ` · ${c.void_note}` : ''}</small> : c.closed_at ? fmtDt(c.closed_at) : T.common.notClosed}</td><td>{c.voided_at ? '-' : (c.days ?? '-')}</td></tr>)}</tbody></table></>}
      {!isNew && me.can_comment && <>
        <h3>{T.drawer.notesTitle}</h3>
        <textarea rows={3} value={note} maxLength={2000} placeholder={T.note.placeholder} onChange={e => setNote(e.target.value)} />
        <p><Button disabled={busy || !note.trim() || !!noteProblem} onClick={addNote}>{T.note.add}</Button></p>
        {noteProblem && <div className="err">{noteProblem}</div>}
        {notes.map(n => <div className="note" key={n.comment_id}><div className="meta"><b>{n.author_name}</b> <Badge variant="neutral">{n.author_role}</Badge> · {fmtDt(n.created_at)}</div><div>{n.body}</div></div>)}
      </>}
      {audit.length > 0 && <><h3>{T.drawer.historyTitle}</h3><table><tbody>{audit.map((a, i) => <tr key={i} className={a.is_test ? 'opacity-60' : undefined}><td>{fmtDt(a.at_utc)}{!!a.is_test && <div><Badge variant="warning-light" title={biParts(FRESH.test).sub}>{biParts(FRESH.test).main}</Badge></div>}</td><td>{a.acting_name}</td><td>{actionName(a.action)}{a.field ? ` · ${fieldName(a.field)}` : ''}</td><td>{a.action === 'UPDATE' ? `${a.old_value ?? '-'} → ${a.new_value ?? '-'}` : a.action === 'REOPEN' ? `${a.new_value ?? ''}` : a.action === 'VOID' ? `${a.new_value ?? ''}${a.old_value ? T.drawer.beforeVoid(a.old_value) : ''}` : (a.new_value ?? '')}{a.note && <div><small>{a.note}</small></div>}</td></tr>)}</tbody></table></>}
      </>}
    </div>
    </>
  );
}

/** shown in the drawer right after a vacancy was reported: what was saved, what happens next, how to undo it (no window.confirm: the cancel flow is the in-page "ยกเลิกการแจ้ง" dialog) */
function ReportedPanel({ lk, data, onClose }: { lk: Lk; data: { created: Row; info: Row }; onClose: () => void }) {
  const { created, info } = data; const R = T.reported;
  const store = lk.stores.find(x => x.code === String(info.store_code ?? '').trim());
  const rows: [string, string][] = [
    [R.store, `${info.store_code ?? ''}${store?.name ? ` ${store.name}` : ''}`], [R.position, `${info.position_title ?? ''}${info.department ? ` · ${info.department}` : ''}${info.level ? ` (${info.level})` : ''}`],
    [R.hc, R.hcValue(Number(created.headcount ?? info.headcount ?? 1))],
    [R.reason, info.vacancy_reason === OTHER_REASON && info.vacancy_reason_note ? T.drawer.infoLine.other(info.vacancy_reason_note) : reasonLabel(lk, info.vacancy_reason)],
    [R.effective, fmtDmy(info.incumbent_effective_date)], [R.start, fmtDmy(info.requested_start_date)],
    [R.plan, info.fulfillment_plan ? optLabel(info.fulfillment_plan) : R.planNone],
  ];
  return <section className="reported" role="status" aria-live="polite" data-testid="reported">
    <h3><CheckCircle2 className="inline size-5 text-accent" aria-hidden="true" /> {R.title}</h3>
    <h4>{R.summary}</h4>
    <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <h4>{R.nextTitle}</h4><p>{R.next}</p>
    <h4>{R.undoTitle}</h4><p>{R.undo}</p>
    <p><Button onClick={onClose}>{R.done}</Button></p>
  </section>;
}
