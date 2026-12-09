import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError, type Me, type Row } from './api';

const QUEUES = ['TA', 'INT', 'HOLD', 'PENDING', 'CLOSED', 'UNCLASS'];
const FIELD_LABEL: Record<string, string> = {
  recruitment_status: 'สถานะสรรหา (Recruitment Status)', fulfillment_plan: 'Fulfillment Plan', internal_status: 'สถานะ Promote/Transfer',
  recruiter: 'Recruiter', start_date: 'วันเริ่มงาน',
};
const DOMAIN: Record<string, string> = { fulfillment_plan: 'fulfillment_plan', internal_status: 'internal_status', recruitment_status: 'recruitment_status' };
const DATES = new Set(['start_date']);
const INTERNAL_PLANS = new Set(['Internal Promote', 'Internal Transfer']);
/** display order in the detail drawer: Recruitment Status first */
const ORDER = ['recruitment_status', 'fulfillment_plan', 'internal_status', 'recruiter', 'start_date'];
const fmtDt = (iso?: string | null) => (iso ? new Date(iso.endsWith('Z') ? iso : iso + 'Z').toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '');

export default function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [err, setErr] = useState('');
  const [devUsers, setDevUsers] = useState<{ email: string; role: string }[] | null>(null);
  const [tab, setTab] = useState<'list' | 'dash' | 'owners'>('list');
  const [live, setLive] = useState(false);
  const [tick, setTick] = useState(0);
  const flash = useRef<Set<number>>(new Set());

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
  return (
    <>
      <header>
        <h1>Vacancy Management · CP AXTRA</h1>
        <nav><button className={tab === 'list' ? 'on' : ''} onClick={() => setTab('list')}>รายการ</button><button className={tab === 'dash' ? 'on' : ''} onClick={() => setTab('dash')}>Dashboard</button>{me.can_config_owners && <button className={tab === 'owners' ? 'on' : ''} onClick={() => setTab('owners')}>ตั้งค่า Owner</button>}</nav>
        <span className="who">{localStorage.getItem('devUser') && <button onClick={() => { localStorage.removeItem('devUser'); location.reload(); }} style={{ marginRight: 8 }}>สลับผู้ใช้</button>}<i className={`live ${live ? 'ok' : ''}`} /> {me.name} · {me.role}</span>
      </header>
      <main>{tab === 'list' ? <List me={me} tick={tick} flash={flash.current} /> : tab === 'dash' ? <Dash tick={tick} /> : <Owners />}</main>
    </>
  );
}

function Owners() {
  const [data, setData] = useState<{ rows: Row[]; recruiters: string[] } | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [name, setName] = useState(localStorage.getItem('actingName') ?? '');
  const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState('');
  const load = useCallback(() => { api.owners().then(setData).catch(e => setErr(e instanceof ApiError ? e.message : String(e))); }, []);
  useEffect(load, [load]);
  const save = async (dept: string) => {
    setBusy(dept); setMsg(''); setErr('');
    try {
      localStorage.setItem('actingName', name);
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
        <label>ชื่อผู้ดำเนินการ (จำเป็น)</label> <input value={name} onChange={e => setName(e.target.value)} placeholder="ชื่อ-นามสกุล" />
        {msg && <div className="ok">{msg}</div>}{err && <div className="err">{err}</div>}
      </div>
      <datalist id="owner-recruiters">{data.recruiters.map(n => <option key={n} value={n} />)}</datalist>
      <div className="tablewrap"><table><thead><tr><th>Department</th><th>ตำแหน่งทั้งหมด</th><th>ยังไม่มี Recruiter</th><th>Default Owner</th><th></th></tr></thead>
        <tbody>{data.rows.map(r => { const cur = draft[r.department] ?? r.recruiter ?? ''; const changed = cur !== (r.recruiter ?? '');
          return <tr key={r.department}><td>{r.department}</td><td>{r.vacancies}</td><td>{r.unassigned}</td>
            <td><input className="qe" list="owner-recruiters" value={cur} maxLength={100} placeholder="ระบุชื่อ Recruiter" onChange={e => setDraft({ ...draft, [r.department]: e.target.value })} />
              {r.recruiter && r.acting_name && <div><small>ตั้งโดย {r.acting_name}</small></div>}</td>
            <td><button className="pri" disabled={!changed || name.trim().length < 2 || busy === r.department} onClick={() => save(r.department)}>บันทึก</button></td></tr>; })}
        </tbody></table></div>
    </>
  );
}

function Dash({ tick }: { tick: number }) {
  const [k, setK] = useState<Row | null>(null);
  useEffect(() => { api.kpi().then(setK); }, [tick]);
  if (!k) return <>กำลังโหลด…</>;
  const bars = (title: string, m: Record<string, number>, color = 'var(--blue)') => {
    const mx = Math.max(1, ...Object.values(m));
    return <div className="card"><h3>{title}</h3>{Object.entries(m).sort((a, b) => b[1] - a[1]).map(([n, v]) =>
      <div className="bar" key={n}><em>{n}</em><i style={{ width: `${(v / mx) * 70}%`, background: color }} />{v}</div>)}</div>;
  };
  return (
    <>
      <div className="tiles">
        <div className="tile"><b>{k.total}</b><span>Vacancy ทั้งหมด</span></div>
        <div className="tile green"><b>{k.open}</b><span>ยังเปิดอยู่ (ไม่รวม CLOSED)</span></div>
        <div className="tile yellow"><b>{(k.dq_rate * 100).toFixed(1)}%</b><span>แถวข้อมูลไม่ครบ ({k.dq_rows})</span></div>
        <div className="tile"><b>{(k.confirmed_7d * 100).toFixed(0)}%</b><span>ยืนยันภายใน 7 วัน</span></div>
      </div>
      <div className="tiles" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))' }}>
        {bars('Queue Group', k.by_queue)}
        {bars('Aging (วัน)', k.aging, 'var(--yellow)')}
        {bars('Pipeline (TA)', k.pipeline)}{bars('Vacancy ตาม Region', k.by_region, 'var(--green)')}
      </div>
    </>
  );
}

function List({ me, tick, flash }: { me: Me; tick: number; flash: Set<number> }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [lk, setLk] = useState<Awaited<ReturnType<typeof api.lookups>> | null>(null);
  const [f, setF] = useState({ q: '', store: '', queue: '' });
  const [sel, setSel] = useState<Row | null>(null);
  const [adding, setAdding] = useState(false);
  useEffect(() => { api.lookups().then(setLk); }, []);
  const load = useCallback(() => {
    const p = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]);
    api.list(p.toString()).then(r => setRows(r.rows));
  }, [f]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load, tick]);
  const [toast, setToast] = useState('');
  const [saving, setSaving] = useState<string | null>(null);
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
  /** Quick edit: change a field straight from the table (same PATCH, audit and RBAC as the drawer) */
  const quickSave = async (r: Row, field: string, value: string | null) => {
    if ((r[field] ?? '') === (value ?? '')) return;
    let name = localStorage.getItem('actingName') ?? '';
    if (name.trim().length < 2) { name = (window.prompt('ชื่อผู้ดำเนินการ (ชื่อ-นามสกุล) — ระบบบันทึกว่าใครแก้ไข') ?? '').trim(); if (name.length < 2) return; localStorage.setItem('actingName', name); }
    const key = `${r.vacancy_id}:${field}`; setSaving(key); setToast('');
    try { const nr = await api.patch(r.vacancy_id, r.row_version, name, { [field]: value }); setRows(rs => rs.map(x => (x.vacancy_id === nr.vacancy_id ? nr : x))); }
    catch (e) {
      if (e instanceof ApiError && e.status === 409) { setToast('มีคนแก้แถวนี้ไปก่อนแล้ว โหลดค่าล่าสุดให้แล้ว กรุณาลองอีกครั้ง'); setRows(rs => rs.map(x => (x.vacancy_id === r.vacancy_id ? e.body.current : x))); }
      else setToast(e instanceof ApiError ? (e.body?.errors?.join(' · ') ?? e.message) : String(e));
    } finally { setSaving(null); }
  };
  const quickSelect = (r: Row, field: 'fulfillment_plan' | 'recruitment_status') => {
    const opts = lk?.domains[field] ?? [];
    if (!me.editable.includes(field) || !lk) return field === 'recruitment_status'
      ? (r[field] ? <span className={`pill st-${String(r[field]).replace(/\s/g, '')}`}>{r[field]}</span> : '-') : (r[field] ? lbl(field, r[field]) : '-');
    return <select className="qe" disabled={saving === `${r.vacancy_id}:${field}`} value={r[field] ?? ''} onChange={e => quickSave(r, field, e.target.value || null)}>
      <option value="">- เลือก -</option>{opts.map(o => <option key={o.code} value={o.code}>{o.label}</option>)}</select>;
  };
  const quickText = (r: Row, field: string) => me.editable.includes(field)
    ? <input className="qe" list="recruiters" defaultValue={r[field] ?? ''} key={`${r.vacancy_id}:${r.row_version}`} placeholder="ระบุชื่อ Recruiter" maxLength={100}
        onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} onBlur={e => quickSave(r, field, e.target.value.trim() || null)} />
    : (r[field] ?? '-');
  const lbl = (dom: string, code: string) => lk?.domains[dom]?.find(o => o.code === code)?.label ?? code;
  return (
    <>
      <div className="filters">
        <input placeholder="ค้นหา ตำแหน่ง/แผนก/สาขา" value={f.q} onChange={e => setF({ ...f, q: e.target.value })} />
        {(me.stores === null || me.stores.length > 1) && <select value={f.store} onChange={e => setF({ ...f, store: e.target.value })}><option value="">ทุกสาขา</option>{lk?.stores.map(s => <option key={s.code} value={s.code}>{s.code} {s.name}</option>)}</select>}
        <select value={f.queue} onChange={e => setF({ ...f, queue: e.target.value })}><option value="">ทุก Queue</option>{QUEUES.map(q => <option key={q}>{q}</option>)}</select>
        {me.can_create && <button className="pri" onClick={() => setAdding(true)}>+ เพิ่มตำแหน่ง</button>}
        <span style={{ marginLeft: 'auto', color: 'var(--mut)' }}>{rows.length} แถว</span>
      </div>
      <datalist id="recruiters">{[...new Set(rows.map(r => r.recruiter).filter(Boolean))].map(n => <option key={n} value={n} />)}</datalist>
      {toast && <div className="err" onClick={() => setToast('')}>{toast}</div>}
      <div className="tablewrap"><table><thead><tr><th>Store Name</th><th>Department</th><th>Position</th><th>Position Level</th><th>Fulfillment Plan</th><th>Recruitment Status</th><th>Recruiter</th></tr></thead>
        <tbody>{rows.map(r => (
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
  const [name, setName] = useState(localStorage.getItem('actingName') ?? '');
  const [err, setErr] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [audit, setAudit] = useState<Row[]>([]);
  const [notes, setNotes] = useState<Row[]>([]);
  const [note, setNote] = useState('');
  const loadNotes = useCallback(() => { if (row && me.can_comment) api.comments(row.vacancy_id).then(r => setNotes(r.rows)).catch(() => setNotes([])); }, [row, me.can_comment]);
  useEffect(() => { if (row) api.audit(row.vacancy_id).then(r => setAudit(r.rows)); loadNotes(); }, [row, loadNotes]);
  const val = (k: string) => (k in draft ? draft[k] : cur[k]) ?? '';
  const editable = (k: string) => me.editable.includes(k) && (!isNew || k in FIELD_LABEL);
  // conditional fields: Promote/Transfer status only for Internal plans; start date only when Onboarding
  const visible = (k: string) => (k === 'internal_status' ? INTERNAL_PLANS.has(val('fulfillment_plan')) : k === 'start_date' ? val('recruitment_status') === 'Onboarding' : true);
  const fields = ORDER.filter(k => editable(k) && visible(k));
  const save = async () => {
    setBusy(true); setErr([]);
    try {
      localStorage.setItem('actingName', name);
      if (isNew) await api.create({ ...draft, store_code: draft.store_code, department: draft.department, level: draft.level, position_title: draft.position_title, acting_name: name });
      else { const r = await api.patch(cur.vacancy_id, cur.row_version, name, draft); setCur(r); setDraft({}); }
      onClose();
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status === 409) { setCur(e.body.current); setErr(['มีคนแก้แถวนี้ไปก่อนแล้ว — โหลดค่าล่าสุดให้แล้ว กรุณาตรวจและกดบันทึกอีกครั้ง']); }
        else setErr(e.body?.errors ?? [e.message]);
      } else setErr([String(e)]);
    } finally { setBusy(false); }
  };
  const addNote = async () => {
    setBusy(true); setErr([]);
    try { localStorage.setItem('actingName', name); await api.addComment(cur.vacancy_id, name, note); setNote(''); loadNotes(); }
    catch (e) { setErr(e instanceof ApiError ? (e.body?.errors ?? [e.message]) : [String(e)]); }
    finally { setBusy(false); }
  };
  const input = (k: string) => {
    const dom = DOMAIN[k];
    if (dom) return <select value={val(k)} onChange={e => setDraft({ ...draft, [k]: e.target.value || null })}><option value="" />{lk.domains[dom]?.map(o => <option key={o.code} value={o.code}>{o.label}</option>)}</select>;
    if (DATES.has(k)) return <input type="date" value={val(k)} onChange={e => setDraft({ ...draft, [k]: e.target.value || null })} />;
    return <input value={val(k)} onChange={e => setDraft({ ...draft, [k]: e.target.value })} />;
  };
  const dirty = Object.keys(draft).length > 0 && name.trim().length >= 2;
  return (
    <div className="drawer">
      <button onClick={onClose} style={{ float: 'right' }}>ปิด</button>
      <h3>{isNew ? 'เพิ่มตำแหน่งใหม่' : `${cur.vacancy_no} · ${cur.store_code} ${cur.store_name}`}</h3>
      {!isNew && <p>{cur.department} · {cur.position_title} ({cur.level}) · Queue <b>{cur.queue_group}</b></p>}
      {!isNew && <div className="statusbox">
        <span>สถานะสรรหา</span><b>{cur.recruitment_status ?? '-'}</b>
        <small>{cur.recruitment_status_changed_at ? `เปลี่ยนล่าสุด ${fmtDt(cur.recruitment_status_changed_at)} โดย ${cur.recruitment_status_changed_by ?? '-'}` : 'ยังไม่เคยบันทึกการเปลี่ยนสถานะ'}</small>
      </div>}
      {isNew && <>
        <label>สาขา</label><select value={draft.store_code ?? ''} onChange={e => setDraft({ ...draft, store_code: e.target.value })}><option value="" />{lk.stores.map(s => <option key={s.code} value={s.code}>{s.code} {s.name}</option>)}</select>
        <label>แผนก</label><input list="dep" value={draft.department ?? ''} onChange={e => setDraft({ ...draft, department: e.target.value })} /><datalist id="dep">{lk.departments.map(d => <option key={d} value={d} />)}</datalist>
        <label>Level</label><input list="lvl" value={draft.level ?? ''} onChange={e => setDraft({ ...draft, level: e.target.value })} /><datalist id="lvl">{lk.levels.map(d => <option key={d} value={d} />)}</datalist>
        <label>ชื่อตำแหน่ง</label><input value={draft.position_title ?? ''} onChange={e => setDraft({ ...draft, position_title: e.target.value })} />
      </>}
      {fields.map(k => <div key={k}><label>{FIELD_LABEL[k] ?? k}</label>{input(k)}</div>)}
      {!isNew && cur.start_date && !fields.includes('start_date') && cur.recruitment_status === 'Onboarding' && <p>วันเริ่มงาน: <b>{cur.start_date}</b></p>}
      <label>ชื่อผู้ดำเนินการ (จำเป็น — บัญชีสาขาใช้ร่วมกัน)</label>
      <input value={name} onChange={e => setName(e.target.value)} placeholder="ชื่อ-นามสกุล ผู้แก้ไข" />
      {err.map((e, i) => <div className="err" key={i}>{e}</div>)}
      {(isNew || fields.length > 0) && <p><button className="pri" disabled={!dirty || busy} onClick={save}>{busy ? 'กำลังบันทึก…' : 'บันทึก'}</button></p>}
      {!isNew && me.can_comment && <>
        <h3>Note / Comment</h3>
        <textarea rows={3} value={note} maxLength={2000} placeholder="เพิ่ม Note (ระบบบันทึกชื่อผู้เขียนและเวลา)" onChange={e => setNote(e.target.value)} />
        <p><button className="pri" disabled={busy || !note.trim() || name.trim().length < 2} onClick={addNote}>เพิ่ม Note</button></p>
        {notes.map(n => <div className="note" key={n.comment_id}><div className="meta"><b>{n.author_name}</b> <span className="pill">{n.author_role}</span> · {fmtDt(n.created_at)}</div><div>{n.body}</div></div>)}
      </>}
      {audit.length > 0 && <><h3>ประวัติการแก้ไข</h3><table><tbody>{audit.map((a, i) => <tr key={i}><td>{a.at_utc.slice(0, 16).replace('T', ' ')}</td><td>{a.acting_name}</td><td>{a.action} {a.field}</td><td>{a.old_value ?? ''} → {a.new_value ?? ''}</td></tr>)}</tbody></table></>}
    </div>
  );
}
