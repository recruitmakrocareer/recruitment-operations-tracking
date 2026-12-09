import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError, type Me, type Row } from './api';
import { clearLegacyActing, getActing, saveActing } from './acting';
import { ACTION_TH, FIELD_TH, fmtDate, fmtDt } from './format';
import { textProblem } from './validate';
import { allowedStatuses, REOPEN_REASONS, statusGroup } from './plans';

const QUEUES = ['TA', 'INT', 'HOLD', 'PENDING', 'CLOSED', 'UNCLASS'];
const FIELD_LABEL: Record<string, string> = {
  recruitment_status: 'สถานะสรรหา (Recruitment Status)', fulfillment_plan: 'Fulfillment Plan', internal_status: 'สถานะ Promote/Transfer',
  recruiter: 'Recruiter', start_date: 'วันเริ่มงาน',
};
const DOMAIN: Record<string, string> = { fulfillment_plan: 'fulfillment_plan', internal_status: 'internal_status' };
const DATES = new Set(['start_date']);
/** display order in the detail drawer: Recruitment Status first */
const ORDER = ['recruitment_status', 'fulfillment_plan', 'internal_status', 'recruiter', 'start_date'];

/** ask for the acting name only when a save needs it; resolves to a valid name, or null if the user cancels */
/** can this user edit the Recruitment Status of a vacancy with this plan? (External -> TA/ADMIN, Internal -> HR/ADMIN, Hold/Cancel -> nobody) */
const canEditStatus = (me: Me, plan?: string | null) => { const g = statusGroup(plan); return g === 'external' ? me.status_edit.external : g === 'internal' ? me.status_edit.internal : false; };
const statusPill = (v?: string | null) => (v ? <span className={`pill st-${String(v).replace(/\s/g, '')}`}>{v}</span> : '-');

const ActingCtx = createContext<{ ensure: () => Promise<string | null> }>({ ensure: async () => null });
const useActing = () => useContext(ActingCtx);

export default function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [err, setErr] = useState('');
  const [devUsers, setDevUsers] = useState<{ email: string; role: string }[] | null>(null);
  const [tab, setTab] = useState<'list' | 'dash' | 'owners'>('list');
  const [live, setLive] = useState(false);
  const [tick, setTick] = useState(0);
  const flash = useRef<Set<number>>(new Set());
  const [ask, setAsk] = useState<{ initial: string; resolve: (n: string | null) => void } | null>(null);
  const [, setAck] = useState(0); // bump to re-render after the name changes (localStorage is not React state)
  useEffect(clearLegacyActing, []);

  useEffect(() => { api.me().then(setMe).catch(async e => {
    if (e instanceof ApiError && e.status === 401) { try { setDevUsers((await api.devUsers()).users); return; } catch { /* not dev mode */ } }
    setErr(e instanceof ApiError ? e.message : String(e));
  }); }, []);
  useEffect(() => {
    if (!me) return;
    const es = new EventSource('/api/events');
    es.onopen = () => setLive(true); es.onerror = () => setLive(false);
    es.onmessage = ev => { try { const e = JSON.parse(ev.data); flash.current.add(e.id); setTick(t => t + 1); setTimeout(() => flash.current.delete(e.id), 2500); } catch { /* ignore */ } };
    return () => es.close();
  }, [me]);

  if (devUsers) return (
    <main><div className="login">
      <div className="brand"><h2>Vacancy Management · CP AXTRA</h2><p>Operations Recruitment · Demo</p></div>
      <div className="body">
        <div className="warn">โหมดทดสอบ (Demo) ไม่ใช่ระบบจริง เลือกบทบาทเพื่อเข้าใช้งาน</div>
        {devUsers.map(u => <button key={u.email} className="user" onClick={() => { localStorage.setItem('devUser', u.email); location.reload(); }}><span className={`pill ${u.role}`} style={{ marginLeft: 0 }}>{u.role}</span>{u.email}</button>)}
      </div>
    </div></main>);
  if (err) return <main><div className="err">{err}</div></main>;
  if (!me) return <main>กำลังโหลด…</main>;
  const stored = getActing(me.email);
  const ensure = () => (!textProblem(stored, 'ชื่อผู้ดำเนินการ') ? Promise.resolve(stored) : new Promise<string | null>(resolve => setAsk({ initial: stored, resolve })));
  const change = () => setAsk({ initial: stored, resolve: () => undefined });
  const finish = (name: string | null) => { if (name) { saveActing(me.email, name); setAck(n => n + 1); } ask?.resolve(name); setAsk(null); };
  return (
    <ActingCtx.Provider value={{ ensure }}>
      <header>
        <h1>Vacancy Management · CP AXTRA</h1>
        <nav><button className={tab === 'list' ? 'on' : ''} onClick={() => setTab('list')}>รายการ</button><button className={tab === 'dash' ? 'on' : ''} onClick={() => setTab('dash')}>Dashboard</button>{me.can_config_owners && <button className={tab === 'owners' ? 'on' : ''} onClick={() => setTab('owners')}>ตั้งค่า Owner</button>}</nav>
        <span className="who">{localStorage.getItem('devUser') && <button onClick={() => { localStorage.removeItem('devUser'); location.reload(); }} style={{ marginRight: 8 }}>สลับผู้ใช้</button>}<i className={`live ${live ? 'ok' : ''}`} /> {me.name} · {me.role}{me.role !== 'EXEC' && <> · ผู้ดำเนินการ: {stored || 'ยังไม่ระบุชื่อ'} <button onClick={change}>เปลี่ยน</button></>}</span>
      </header>
      <main>{tab === 'list' ? <List me={me} tick={tick} flash={flash.current} /> : tab === 'dash' ? <Dash tick={tick} /> : <Owners me={me} />}</main>
      {ask && <NameModal email={me.email} initial={ask.initial} onSubmit={finish} onCancel={() => finish(null)} />}
    </ActingCtx.Provider>
  );
}

/** small modal asking who is acting; Enter submits; name is stored per user (email) */
function NameModal({ email, initial, onSubmit, onCancel }: { email: string; initial: string; onSubmit: (name: string) => void; onCancel: () => void }) {
  const [name, setName] = useState(initial);
  const problem = textProblem(name, 'ชื่อผู้ดำเนินการ');
  const submit = (e: { preventDefault: () => void }) => { e.preventDefault(); if (!problem) onSubmit(name.trim()); };
  return (
    <div className="modal" onMouseDown={e => { if (e.target === e.currentTarget) onCancel(); }}>
      <form className="modalbox" onSubmit={submit}>
        <h3>ระบุชื่อผู้ดำเนินการ</h3>
        <p><small>ระบบบันทึกชื่อนี้ในทุกการแก้ไข / Note ({email}) เพราะบัญชีสาขาใช้ร่วมกันหลายคน ชื่อจะถูกจำไว้เฉพาะบัญชีนี้ในเครื่องนี้</small></p>
        <input autoFocus style={{ width: '100%' }} value={name} onChange={e => setName(e.target.value)} placeholder="ชื่อ-นามสกุล ผู้ดำเนินการ" maxLength={100} />
        {name.trim() !== '' && problem && <div className="err">{problem}</div>}
        <p style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}><button type="button" onClick={onCancel}>ยกเลิก</button><button className="pri" type="submit" disabled={!!problem}>บันทึกชื่อ</button></p>
      </form>
    </div>
  );
}

function Owners({ me }: { me: Me }) {
  const [data, setData] = useState<{ rows: Row[]; recruiters: string[] } | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const { ensure } = useActing();
  const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState('');
  const load = useCallback(() => { api.owners().then(setData).catch(e => setErr(e instanceof ApiError ? e.message : String(e))); }, []);
  useEffect(load, [load]);
  const save = async (dept: string) => {
    const name = await ensure(); if (!name) return;
    setBusy(dept); setMsg(''); setErr('');
    try {
      const r = await api.setOwner(dept, draft[dept] ?? '', name);
      setMsg(r.recruiter ? `${dept}: ตั้ง Owner = ${r.recruiter} และเติม Recruiter ให้ ${r.filled} ตำแหน่งที่ยังว่าง` : `${dept}: ยกเลิกค่า Default Owner แล้ว`);
      setDraft(d => { const n = { ...d }; delete n[dept]; return n; }); load();
    } catch (e) { setErr(e instanceof ApiError ? (e.body?.errors?.join(' · ') ?? e.message) : String(e)); } finally { setBusy(''); }
  };
  if (!data) return <>{err ? <div className="err">{err}</div> : 'กำลังโหลด…'}</>;
  return (
    <>
      <div className="card"><h3>Default Recruiter (Owner) ตามแผนก</h3>
        <p><small>ตำแหน่งใหม่ของแผนกจะได้ Recruiter นี้อัตโนมัติ และเมื่อบันทึก ระบบจะเติมให้ตำแหน่งที่ยังไม่มี Recruiter (ไม่รวม CLOSED) ตำแหน่งที่มี Recruiter อยู่แล้วจะไม่ถูกทับ ปล่อยว่างแล้วบันทึกเพื่อยกเลิก</small></p>
        {msg && <div className="ok">{msg}</div>}{err && <div className="err">{err}</div>}
      </div>
      <datalist id="owner-recruiters">{data.recruiters.map(n => <option key={n} value={n} />)}</datalist>
      <div className="tablewrap"><table><thead><tr><th>Department</th><th>ตำแหน่งทั้งหมด</th><th>ยังไม่มี Recruiter</th><th>Default Owner</th><th></th></tr></thead>
        <tbody>{data.rows.map(r => { const cur = draft[r.department] ?? r.recruiter ?? ''; const changed = cur !== (r.recruiter ?? '');
          return <tr key={r.department}><td>{r.department}</td><td>{r.vacancies}</td><td>{r.unassigned}</td>
            <td><input className="qe" list="owner-recruiters" value={cur} maxLength={100} placeholder="ระบุชื่อ Recruiter" onChange={e => setDraft({ ...draft, [r.department]: e.target.value })} />
              {r.recruiter && r.acting_name && <div><small>ตั้งโดย {r.acting_name}</small></div>}</td>
            <td><button className="pri" disabled={!changed || busy === r.department} onClick={() => save(r.department)}>บันทึก</button></td></tr>; })}
        </tbody></table></div>
    </>
  );
}

function Dash({ tick }: { tick: number }) {
  const [k, setK] = useState<Row | null>(null);
  useEffect(() => { api.kpi().then(setK); }, [tick]);
  if (!k) return <>กำลังโหลด…</>;
  const bars = (title: string, m: Record<string, number>, color = 'var(--blue)', keepOrder = false) => {
    const mx = Math.max(1, ...Object.values(m));
    return <div className="card"><h3>{title}</h3>{(keepOrder ? Object.entries(m) : Object.entries(m).sort((a, b) => b[1] - a[1])).map(([n, v]) =>
      <div className="bar" key={n}><em>{n}</em><i style={{ width: `${(v / mx) * 70}%`, background: color }} />{v}</div>)}</div>;
  };
  return (
    <>
      <div className="tiles">
        <div className="tile"><b>{k.total}</b><span>Vacancy ทั้งหมด</span></div>
        <div className="tile green"><b>{k.open}</b><span>ยังเปิดอยู่ (ไม่รวม CLOSED)</span></div>
        <div className="tile yellow"><b>{(k.dq_rate * 100).toFixed(1)}%</b><span>แถวข้อมูลไม่ครบ ({k.dq_rows})</span></div>
        <div className="tile"><b>{(k.confirmed_7d * 100).toFixed(0)}%</b><span>ยืนยันภายใน 7 วัน</span></div>
        <div className="tile green"><b>{k.time_to_fill.avg_days === null ? '-' : k.time_to_fill.avg_days}</b><span>Time to Fill เฉลี่ย (วัน) · จาก {k.time_to_fill.cycles} รอบที่ปิดแล้ว</span></div>
      </div>
      <div className="tiles" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))' }}>
        {bars('Queue Group', k.by_queue)}
        {bars('Aging (วัน นับจากเริ่มสรรหา · รอบที่ยังไม่ปิด)', k.aging, 'var(--yellow)', true)}
        {bars('Pipeline (TA) · External / Parallel ที่ยังไม่ปิด', k.pipeline, 'var(--blue)', true)}
        {bars('Internal (Promote / Transfer)', k.pipeline_internal, 'var(--green)', true)}
        {bars('Vacancy ตาม Region', k.by_region, 'var(--green)')}
      </div>
    </>
  );
}

const NONE = '__none__';
const EMPTY_FILTERS = { q: '', store: '', queue: '', plan: '', status: '', recruiter: '', level: '', region: '' };
const readFilters = () => { const p = new URLSearchParams(location.search); return Object.fromEntries(Object.entries(EMPTY_FILTERS).map(([k]) => [k, p.get(k) ?? ''])) as typeof EMPTY_FILTERS; };
const readSort = () => { const p = new URLSearchParams(location.search); const key = p.get('sort') ?? ''; return { key: SORT_COLS.some(c => c.key === key) ? key : '', dir: p.get('dir') === 'desc' ? 'desc' as const : 'asc' as const }; };
const SORT_COLS: { key: string; get: (r: Row) => string }[] = [
  { key: 'store', get: r => r.store_name ?? '' }, { key: 'department', get: r => r.department ?? '' }, { key: 'position', get: r => r.position_title ?? '' }, { key: 'level', get: r => r.level ?? '' },
  { key: 'plan', get: r => r.fulfillment_plan ?? '' }, { key: 'status', get: r => (allowedStatuses(r.fulfillment_plan).includes(r.recruitment_status) ? r.recruitment_status : '') ?? '' }, { key: 'recruiter', get: r => r.recruiter ?? '' },
];

function List({ me, tick, flash }: { me: Me; tick: number; flash: Set<number> }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [lk, setLk] = useState<Awaited<ReturnType<typeof api.lookups>> | null>(null);
  // filters + sort live in the URL (?plan=...&sort=store&dir=desc) so a link restores the same view
  const [f, setF] = useState(readFilters);
  const [sort, setSort] = useState(readSort);
  useEffect(() => {
    const p = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]);
    if (sort.key) { p.set('sort', sort.key); p.set('dir', sort.dir); }
    const qs = p.toString(); history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`);
  }, [f, sort]);
  const [sel, setSel] = useState<Row | null>(null);
  const [adding, setAdding] = useState(false);
  useEffect(() => { api.lookups().then(setLk); }, []);
  const load = useCallback(() => {
    const p = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]);
    api.list(p.toString()).then(r => setRows(r.rows));
  }, [f]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load, tick]);
  const [toast, setToast] = useState('');
  const [ok, setOk] = useState('');
  const [saving, setSaving] = useState<string | null>(null);
  const { ensure } = useActing();
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
  /** Quick edit: change a field straight from the table (same PATCH, audit and RBAC as the drawer) */
  const quickSave = async (r: Row, field: string, value: string | null) => {
    if ((r[field] ?? '') === (value ?? '')) return;
    const name = await ensure(); if (!name) return;
    const key = `${r.vacancy_id}:${field}`; setSaving(key); setToast('');
    try {
      const nr = await api.patch(r.vacancy_id, r.row_version, name, { [field]: value }); setRows(rs => rs.map(x => (x.vacancy_id === nr.vacancy_id ? nr : x)));
      if (nr.cleared?.includes('recruitment_status')) setOk('ล้างสถานะเดิมแล้ว เพราะเปลี่ยน Plan');
    }
    catch (e) {
      if (e instanceof ApiError && e.status === 409) { setToast('มีคนแก้แถวนี้ไปก่อนแล้ว โหลดค่าล่าสุดให้แล้ว กรุณาลองอีกครั้ง'); setRows(rs => rs.map(x => (x.vacancy_id === r.vacancy_id ? e.body.current : x))); }
      else setToast(e instanceof ApiError ? (e.body?.errors?.join(' · ') ?? e.message) : String(e));
    } finally { setSaving(null); }
  };
  const quickSelect = (r: Row, field: 'fulfillment_plan' | 'recruitment_status') => {
    if (!lk) return '-';
    if (field === 'fulfillment_plan') {
      if (!me.editable.includes(field)) return r[field] ? lbl(field, r[field]) : '-';
      return <select className="qe" disabled={saving === `${r.vacancy_id}:${field}`} value={r[field] ?? ''} onChange={e => quickSave(r, field, e.target.value || null)}>
        <option value="">- เลือก -</option>{(lk.domains.fulfillment_plan ?? []).map(o => <option key={o.code} value={o.code}>{o.label}</option>)}</select>;
    }
    // status depends on the plan: External/Parallel -> recruitment_status, Internal -> internal_progress, Hold/Cancel -> locked "-"
    const g = statusGroup(r.fulfillment_plan);
    if (g === 'none') return '-';
    if (!canEditStatus(me, r.fulfillment_plan)) return statusPill(r.recruitment_status);
    const dom = lk.domains[g === 'external' ? 'recruitment_status' : 'internal_progress'] ?? [];
    const ok = allowedStatuses(r.fulfillment_plan);
    return <select className="qe" disabled={saving === `${r.vacancy_id}:${field}`} value={r.recruitment_status ?? ''} onChange={e => quickSave(r, field, e.target.value || null)}>
      <option value="">- เลือก -</option>{dom.filter(o => ok.includes(o.code)).map(o => <option key={o.code} value={o.code}>{o.label}</option>)}</select>;
  };
  const quickText = (r: Row, field: string) => me.editable.includes(field)
    ? <input className="qe" list="recruiters" defaultValue={r[field] ?? ''} key={`${r.vacancy_id}:${r.row_version}`} placeholder="ระบุชื่อ Recruiter" maxLength={100}
        onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} onBlur={e => quickSave(r, field, e.target.value.trim() || null)} />
    : (r[field] ?? '-');
  // weekly store confirmation (HR_STORE / AREA_HR): confirms every open vacancy of the store is accurate
  const canConfirm = me.role === 'HR_STORE' || me.role === 'AREA_HR';
  const confirmStore = f.store || (me.stores && me.stores.length === 1 ? me.stores[0] : '');
  const confirmInfo = lk?.stores.find(x => x.code === confirmStore);
  const doConfirm = async () => {
    if (!window.confirm(`ยืนยันว่าข้อมูลตำแหน่งงานของสาขา ${confirmStore} ${confirmInfo?.name ?? ''} ถูกต้องและเป็นปัจจุบัน?`)) return;
    const name = await ensure(); if (!name) return;
    setSaving('confirm'); setToast(''); setOk('');
    try { const r = await api.confirmStore(confirmStore, name); setOk(`ยืนยันข้อมูลสาขา ${r.store_code} แล้ว (${r.confirmed} ตำแหน่ง) เมื่อ ${fmtDate(r.confirmed_on)}`); api.lookups().then(setLk); load(); }
    catch (e) { setToast(e instanceof ApiError ? (e.body?.errors?.join(' · ') ?? e.message) : String(e)); } finally { setSaving(null); }
  };
  const hasFilter = Object.values(f).some(Boolean);
  const sortedRows = useMemo(() => {
    const col = SORT_COLS.find(c => c.key === sort.key); if (!col) return rows;
    const dir = sort.dir === 'desc' ? -1 : 1;
    return [...rows].sort((a, b) => {
      const x = col.get(a), y = col.get(b);
      if (!x && !y) return 0; if (!x) return 1; if (!y) return -1; // empty values last
      return dir * x.localeCompare(y, 'th', { numeric: true });
    });
  }, [rows, sort]);
  const toggleSort = (key: string) => setSort(s => (s.key !== key ? { key, dir: 'asc' } : s.dir === 'asc' ? { key, dir: 'desc' } : { key: '', dir: 'asc' }));
  const th = (key: string, label: string) => <th className="sortable" onClick={() => toggleSort(key)} aria-sort={sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>{label}<span className="arrow">{sort.key === key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</span></th>;
  const [exporting, setExporting] = useState(false);
  const doExport = async () => {
    setExporting(true); setToast('');
    try {
      const { blob, name } = await api.exportXlsx(new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString());
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (e) { setToast(e instanceof ApiError ? (e.body?.message ?? e.message) : String(e)); } finally { setExporting(false); }
  };
  const withCur = (opts: string[], cur: string) => (cur && !opts.includes(cur) ? [cur, ...opts] : opts);
  const statusOpts = withCur([...new Set([...(lk?.domains.recruitment_status ?? []), ...(lk?.domains.internal_progress ?? [])].map(o => o.code))], f.status === NONE ? '' : f.status);
  const lbl = (dom: string, code: string) => lk?.domains[dom]?.find(o => o.code === code)?.label ?? code;
  return (
    <>
      <div className="filters">
        <input placeholder="ค้นหา ตำแหน่ง/แผนก/สาขา" value={f.q} onChange={e => setF({ ...f, q: e.target.value })} />
        {(me.stores === null || me.stores.length > 1) && <select value={f.store} onChange={e => setF({ ...f, store: e.target.value })}><option value="">ทุกสาขา</option>{lk?.stores.map(s => <option key={s.code} value={s.code}>{s.code} {s.name}</option>)}</select>}
        <select value={f.queue} onChange={e => setF({ ...f, queue: e.target.value })}><option value="">ทุก Queue</option>{QUEUES.map(q => <option key={q}>{q}</option>)}</select>
        <select value={f.plan} onChange={e => setF({ ...f, plan: e.target.value })} title="Fulfillment Plan"><option value="">ทุก Plan</option>{withCur((lk?.domains.fulfillment_plan ?? []).map(o => o.code), f.plan).map(c => <option key={c} value={c}>{lbl('fulfillment_plan', c)}</option>)}</select>
        <select value={f.status} onChange={e => setF({ ...f, status: e.target.value })} title="สถานะ"><option value="">ทุกสถานะ</option><option value={NONE}>ยังไม่ระบุ</option>{statusOpts.map(c => <option key={c} value={c}>{c}</option>)}</select>
        <select value={f.recruiter} onChange={e => setF({ ...f, recruiter: e.target.value })} title="Recruiter"><option value="">ทุก Recruiter</option><option value={NONE}>ยังไม่มี Recruiter</option>{withCur(lk?.facets.recruiters ?? [], f.recruiter === NONE ? '' : f.recruiter).map(c => <option key={c}>{c}</option>)}</select>
        <select value={f.level} onChange={e => setF({ ...f, level: e.target.value })} title="Position Level"><option value="">ทุก Level</option>{withCur(lk?.facets.levels ?? [], f.level).map(c => <option key={c}>{c}</option>)}</select>
        <select value={f.region} onChange={e => setF({ ...f, region: e.target.value })} title="Region"><option value="">ทุก Region</option>{withCur(lk?.facets.regions ?? [], f.region).map(c => <option key={c}>{c}</option>)}</select>
        {hasFilter && <button onClick={() => setF({ ...EMPTY_FILTERS })}>ล้างตัวกรอง</button>}
        <button onClick={doExport} disabled={exporting}>{exporting ? 'กำลังส่งออก…' : 'Export Excel'}</button>
        {me.can_create && <button className="pri" onClick={() => setAdding(true)}>+ เพิ่มตำแหน่ง</button>}
        {canConfirm && <><button className="pri conf" disabled={!confirmStore || saving === 'confirm'} onClick={doConfirm}>ยืนยันข้อมูลสาขาถูกต้อง</button>
          <small>{confirmStore ? `สาขา ${confirmStore}: ยืนยันล่าสุด ${confirmInfo?.last_confirmed_on ? fmtDate(confirmInfo.last_confirmed_on) : 'ยังไม่เคยยืนยัน'}` : 'เลือกสาขาก่อนจึงจะยืนยันได้'}</small></>}
        <span style={{ marginLeft: 'auto', color: 'var(--mut)' }}>{rows.length} แถว</span>
      </div>
      <datalist id="recruiters">{[...new Set(rows.map(r => r.recruiter).filter(Boolean))].map(n => <option key={n} value={n} />)}</datalist>
      {toast && <div className="err" onClick={() => setToast('')}>{toast}</div>}
      {ok && <div className="ok" onClick={() => setOk('')}>{ok}</div>}
      <div className="tablewrap"><table><thead><tr>{th('store', 'Store Name')}{th('department', 'Department')}{th('position', 'Position')}{th('level', 'Position Level')}{th('plan', 'Fulfillment Plan')}{th('status', 'Recruitment Status')}{th('recruiter', 'Recruiter')}</tr></thead>
        <tbody>{sortedRows.map(r => (
          <tr key={r.vacancy_id} className={`row ${flash.has(r.vacancy_id) ? 'flash' : ''}`} onClick={() => setSel(r)}>
            <td>{r.store_name}<br /><small>{r.store_code}</small></td>
            <td>{r.department}</td>
            <td>{r.position_title}{r.dq.length > 0 && <div className="dq">⚠ {r.dq.map((d: Row) => d.message_th).join(' · ')}</div>}</td>
            <td>{r.level}</td>
            <td onClick={stop}>{quickSelect(r, 'fulfillment_plan')}</td>
            <td onClick={stop}>{quickSelect(r, 'recruitment_status')}</td>
            <td onClick={stop}>{quickText(r, 'recruiter')}</td>
          </tr>))}
        </tbody></table></div>
      {sel && lk && <Drawer me={me} lk={lk} row={sel} onClose={() => { setSel(null); load(); }} />}
      {adding && lk && <Drawer me={me} lk={lk} row={null} onClose={() => { setAdding(false); load(); }} />}
    </>
  );
}

function Drawer({ me, lk, row, onClose }: { me: Me; lk: Awaited<ReturnType<typeof api.lookups>>; row: Row | null; onClose: () => void }) {
  const isNew = row === null;
  const [cur, setCur] = useState<Row>(row ?? { headcount: 1 });
  const [draft, setDraft] = useState<Row>({});
  const { ensure } = useActing();
  const [err, setErr] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [audit, setAudit] = useState<Row[]>([]);
  const [cycles, setCycles] = useState<Row[]>([]);
  const [reopening, setReopening] = useState<{ reason: string; text: string } | null>(null);
  const [notes, setNotes] = useState<Row[]>([]);
  const [note, setNote] = useState('');
  const loadNotes = useCallback(() => { if (row && me.can_comment) api.comments(row.vacancy_id).then(r => setNotes(r.rows)).catch(() => setNotes([])); }, [row, me.can_comment]);
  const loadHistory = useCallback((id: number) => { api.audit(id).then(r => setAudit(r.rows)); api.cycles(id).then(r => setCycles(r.rows)); }, []);
  useEffect(() => { if (row) loadHistory(row.vacancy_id); loadNotes(); }, [row, loadNotes, loadHistory]);
  const plan: string | null = ('fulfillment_plan' in draft ? draft.fulfillment_plan : cur.fulfillment_plan) ?? null;
  const planStatuses = allowedStatuses(plan);
  // status shown for the (draft) plan: a status that does not fit the plan is shown cleared (the server clears it on save)
  const effStatus: string = 'recruitment_status' in draft ? (draft.recruitment_status ?? '') : (planStatuses.includes(cur.recruitment_status) ? cur.recruitment_status : '');
  const val = (k: string) => (k === 'recruitment_status' ? effStatus : ((k in draft ? draft[k] : cur[k]) ?? ''));
  const editable = (k: string) => (k === 'recruitment_status' ? !isNew : me.editable.includes(k) && (!isNew || k in FIELD_LABEL));
  // conditional fields: Promote/Transfer status only for Internal plans; start date only when Onboarding
  // one status field only, by plan: External/Parallel = Recruitment Status, Internal = Promote/Transfer status, Hold/Cancel/none = hidden
  const group = statusGroup(plan);
  const visible = (k: string) => (k === 'internal_status' ? false : k === 'recruitment_status' ? group !== 'none' : k === 'start_date' ? val('recruitment_status') === 'Onboarding' : true);
  const statusLabel = group === 'internal' ? 'สถานะ Promote/Transfer' : 'สถานะสรรหา (Recruitment Status)';
  const fields = ORDER.filter(k => editable(k) && visible(k));
  const canSave = isNew || fields.some(k => k !== 'recruitment_status' || canEditStatus(me, plan));
  const save = async () => {
    const name = await ensure(); if (!name) return;
    setBusy(true); setErr([]);
    try {
      if (isNew) await api.create({ ...draft, store_code: draft.store_code, department: draft.department, level: draft.level, position_title: draft.position_title, acting_name: name });
      else { const r = await api.patch(cur.vacancy_id, cur.row_version, name, draft); setCur(r); setDraft({}); loadHistory(cur.vacancy_id); }
      onClose();
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status === 409) { setCur(e.body.current); setErr(['มีคนแก้แถวนี้ไปก่อนแล้ว — โหลดค่าล่าสุดให้แล้ว กรุณาตรวจและกดบันทึกอีกครั้ง']); }
        else setErr(e.body?.errors ?? [e.message]);
      } else setErr([String(e)]);
    } finally { setBusy(false); }
  };
  const doReopen = async () => {
    if (!reopening) return;
    const name = await ensure(); if (!name) return;
    setBusy(true); setErr([]);
    try { const r = await api.reopen(cur.vacancy_id, cur.row_version, name, reopening.reason, reopening.text); setCur(r); setDraft({}); setReopening(null); loadHistory(cur.vacancy_id); }
    catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.body?.current) { setCur(e.body.current); setErr(['มีคนแก้แถวนี้ไปก่อนแล้ว โหลดค่าล่าสุดให้แล้ว']); }
      else setErr(e instanceof ApiError ? (e.body?.errors ?? [e.message]) : [String(e)]);
    } finally { setBusy(false); }
  };
  const addNote = async () => {
    const name = await ensure(); if (!name) return;
    setBusy(true); setErr([]);
    try { await api.addComment(cur.vacancy_id, name, note); setNote(''); loadNotes(); }
    catch (e) { setErr(e instanceof ApiError ? (e.body?.errors ?? [e.message]) : [String(e)]); }
    finally { setBusy(false); }
  };
  const input = (k: string) => {
    if (k === 'recruitment_status') {
      const g = statusGroup(plan);
      if (g === 'none') return <input value="-" disabled title="Plan นี้ไม่มีสถานะ" />;
      if (!canEditStatus(me, plan)) return <input value={effStatus || '-'} disabled />;
      const dom = lk.domains[g === 'external' ? 'recruitment_status' : 'internal_progress'] ?? [];
      return <select value={effStatus} onChange={e => setDraft({ ...draft, recruitment_status: e.target.value || null })}><option value="" />{dom.filter(o => planStatuses.includes(o.code)).map(o => <option key={o.code} value={o.code}>{o.label}</option>)}</select>;
    }
    const dom = DOMAIN[k];
    if (dom) return <select value={val(k)} onChange={e => setDraft({ ...draft, [k]: e.target.value || null })}><option value="" />{lk.domains[dom]?.map(o => <option key={o.code} value={o.code}>{o.label}</option>)}</select>;
    if (DATES.has(k)) return <input type="date" value={val(k)} onChange={e => setDraft({ ...draft, [k]: e.target.value || null })} />;
    return <input value={val(k)} onChange={e => setDraft({ ...draft, [k]: e.target.value })} />;
  };
  const noteProblem = note.trim() ? textProblem(note, 'Note') : null;
  const dirty = Object.keys(draft).length > 0;
  const unsaved = dirty || note.trim() !== '' || reopening !== null;
  // Esc / click outside close the drawer; unsaved edits ask first
  const tryClose = useCallback(() => { if (!unsaved || window.confirm('มีข้อมูลที่ยังไม่ได้บันทึก ต้องการปิดโดยไม่บันทึกหรือไม่?')) onClose(); }, [unsaved, onClose]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.modal')) tryClose(); };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, [tryClose]);
  return (
    <>
    <div className="backdrop" onMouseDown={tryClose} />
    <div className="drawer">
      <button onClick={tryClose} style={{ float: 'right' }}>ปิด</button>
      <h3>{isNew ? 'เพิ่มตำแหน่งใหม่' : `${cur.vacancy_no} · ${cur.store_code} ${cur.store_name}`}</h3>
      {!isNew && <p>{cur.department} · {cur.position_title} ({cur.level}) · Queue <b>{cur.queue_group}</b></p>}
      {!isNew && group !== 'none' && <div className="statusbox">
        <span>{statusLabel}</span><b>{effStatus || '-'}</b>
        <small>{cur.recruitment_status_changed_at ? `เปลี่ยนล่าสุด ${fmtDt(cur.recruitment_status_changed_at)} โดย ${cur.recruitment_status_changed_by ?? '-'}` : 'ยังไม่เคยบันทึกการเปลี่ยนสถานะ'}</small>
      </div>}
      {isNew && <>
        <label>สาขา</label><select value={draft.store_code ?? ''} onChange={e => setDraft({ ...draft, store_code: e.target.value })}><option value="" />{lk.stores.map(s => <option key={s.code} value={s.code}>{s.code} {s.name}</option>)}</select>
        <label>แผนก</label><input list="dep" value={draft.department ?? ''} onChange={e => setDraft({ ...draft, department: e.target.value })} /><datalist id="dep">{lk.departments.map(d => <option key={d} value={d} />)}</datalist>
        <label>Level</label><input list="lvl" value={draft.level ?? ''} onChange={e => setDraft({ ...draft, level: e.target.value })} /><datalist id="lvl">{lk.levels.map(d => <option key={d} value={d} />)}</datalist>
        <label>ชื่อตำแหน่ง</label><input value={draft.position_title ?? ''} onChange={e => setDraft({ ...draft, position_title: e.target.value })} />
      </>}
      {fields.map(k => <div key={k}><label>{k === 'recruitment_status' ? statusLabel : (FIELD_LABEL[k] ?? k)}</label>{input(k)}</div>)}
      {!isNew && cur.start_date && !fields.includes('start_date') && cur.recruitment_status === 'Onboarding' && <p>วันเริ่มงาน: <b>{fmtDate(cur.start_date)}</b></p>}
      {err.map((e, i) => <div className="err" key={i}>{e}</div>)}
      {(isNew || canSave) && <p><button className="pri" disabled={!dirty || busy} onClick={save}>{busy ? 'กำลังบันทึก…' : 'บันทึก'}</button></p>}
      {!isNew && me.can_reopen && cur.cycle_closed_at && (reopening
        ? <div className="reopenbox"><b>เปิดหาทดแทน (รอบที่ {(cur.cycle_no ?? 1) + 1})</b>
            <label>เหตุผล (จำเป็น)</label>
            <select value={reopening.reason} onChange={e => setReopening({ ...reopening, reason: e.target.value })}><option value="" />{REOPEN_REASONS.map(([c, t]) => <option key={c} value={c}>{t}</option>)}</select>
            {reopening.reason === 'other' && <input style={{ marginTop: 6, width: '100%' }} placeholder="ระบุเหตุผล" maxLength={200} value={reopening.text} onChange={e => setReopening({ ...reopening, text: e.target.value })} />}
            <small>ระบบจะล้าง Plan / สถานะ / Recruiter (Recruiter เติมจาก Default Owner ของแผนก) และเริ่มรอบใหม่ ประวัติรอบเดิมยังอยู่</small>
            <p><button className="pri" disabled={busy || !reopening.reason || (reopening.reason === 'other' && !!textProblem(reopening.text, 'เหตุผล'))} onClick={doReopen}>ยืนยันเปิดหาทดแทน</button> <button onClick={() => setReopening(null)}>ยกเลิก</button></p></div>
        : <p><button className="pri" onClick={() => setReopening({ reason: '', text: '' })}>เปิดหาทดแทน</button></p>)}
      {cycles.length > 0 && <><h3>รอบการสรรหา</h3><table className="cycles"><thead><tr><th>รอบ</th><th>เปิดรอบ</th><th>เริ่มสรรหา</th><th>ปิด</th><th>วัน</th></tr></thead>
        <tbody>{cycles.map(c => <tr key={c.cycle_no}><td>{c.cycle_no}</td><td>{fmtDt(c.opened_at)}{c.reopen_reason && <div><small>{c.reopen_reason}{c.reopened_by ? ` · ${c.reopened_by}` : ''}</small></div>}</td>
          <td>{c.recruiting_started_at ? fmtDt(c.recruiting_started_at) : 'ยังไม่เริ่ม'}</td><td>{c.closed_at ? fmtDt(c.closed_at) : 'ยังไม่ปิด'}</td><td>{c.days ?? '-'}</td></tr>)}</tbody></table></>}
      {!isNew && me.can_comment && <>
        <h3>Note / Comment</h3>
        <textarea rows={3} value={note} maxLength={2000} placeholder="เพิ่ม Note (ระบบบันทึกชื่อผู้เขียนและเวลา)" onChange={e => setNote(e.target.value)} />
        <p><button className="pri" disabled={busy || !note.trim() || !!noteProblem} onClick={addNote}>เพิ่ม Note</button></p>
        {noteProblem && <div className="err">{noteProblem}</div>}
        {notes.map(n => <div className="note" key={n.comment_id}><div className="meta"><b>{n.author_name}</b> <span className="pill">{n.author_role}</span> · {fmtDt(n.created_at)}</div><div>{n.body}</div></div>)}
      </>}
      {audit.length > 0 && <><h3>ประวัติการแก้ไข</h3><table><tbody>{audit.map((a, i) => <tr key={i}><td>{fmtDt(a.at_utc)}</td><td>{a.acting_name}</td><td>{ACTION_TH[a.action] ?? a.action}{a.field ? ` · ${FIELD_TH[a.field] ?? a.field}` : ''}</td><td>{a.action === 'UPDATE' ? `${a.old_value ?? '-'} → ${a.new_value ?? '-'}` : a.action === 'REOPEN' ? `${a.new_value ?? ''}` : (a.new_value ?? '')}{a.note && <div><small>{a.note}</small></div>}</td></tr>)}</tbody></table></>}
    </div>
    </>
  );
}
