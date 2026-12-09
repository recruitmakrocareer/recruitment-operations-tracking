import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError, type Me, type Row } from './api';

const QUEUES = ['TA', 'INT', 'HOLD', 'PENDING', 'CLOSED', 'UNCLASS'];
const FIELD_LABEL: Record<string, string> = {
  vacancy_confirmed: 'ยืนยัน Vacancy', fulfillment_plan: 'แผนการเติมตำแหน่ง', current_coverage: 'Coverage ปัจจุบัน', internal_status: 'สถานะ Internal',
  internal_decision_date: 'วันที่ตัดสินใจ (Internal)', hiring_priority: 'ความเร่งด่วน', external_required: 'ต้องสรรหาภายนอก', hr_remark: 'หมายเหตุ HR',
  headcount: 'จำนวน (HC)', recruitment_status: 'สถานะสรรหา', recruiter: 'Recruiter', offer_date: 'วันที่เสนอ Offer', start_date: 'วันเริ่มงาน', recruit_remark: 'หมายเหตุ TA',
};
const DOMAIN: Record<string, string> = {
  vacancy_confirmed: 'vacancy_confirmed', fulfillment_plan: 'fulfillment_plan', current_coverage: 'current_coverage', internal_status: 'internal_status',
  hiring_priority: 'hiring_priority', external_required: 'external_required', recruitment_status: 'recruitment_status',
};
const DATES = new Set(['internal_decision_date', 'offer_date', 'start_date']);
const LONG = new Set(['hr_remark', 'recruit_remark']);

export default function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [err, setErr] = useState('');
  const [devUsers, setDevUsers] = useState<{ email: string; role: string }[] | null>(null);
  const [tab, setTab] = useState<'list' | 'dash'>('list');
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
        <nav><button className={tab === 'list' ? 'on' : ''} onClick={() => setTab('list')}>รายการ</button><button className={tab === 'dash' ? 'on' : ''} onClick={() => setTab('dash')}>Dashboard</button></nav>
        <span className="who">{localStorage.getItem('devUser') && <button onClick={() => { localStorage.removeItem('devUser'); location.reload(); }} style={{ marginRight: 8 }}>สลับผู้ใช้</button>}<i className={`live ${live ? 'ok' : ''}`} /> {me.name} · {me.role}</span>
      </header>
      <main>{tab === 'list' ? <List me={me} tick={tick} flash={flash.current} /> : <Dash tick={tick} />}</main>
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
        <div className="tile red"><b>{k.critical_exposure}</b><span>Critical + No Coverage</span></div>
        <div className="tile yellow"><b>{(k.dq_rate * 100).toFixed(1)}%</b><span>แถวข้อมูลไม่ครบ ({k.dq_rows})</span></div>
        <div className="tile"><b>{(k.confirmed_7d * 100).toFixed(0)}%</b><span>ยืนยันภายใน 7 วัน</span></div>
      </div>
      <div className="tiles" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))' }}>
        {bars('Queue Group', k.by_queue)}{bars('Hiring Priority', k.by_priority, 'var(--green)')}
        {bars('Aging (วัน)', k.aging, 'var(--yellow)')}{bars('Critical ตาม Region', k.critical_by_region, 'var(--red)')}
        {bars('Pipeline (TA)', k.pipeline)}{bars('Vacancy ตาม Region', k.by_region, 'var(--green)')}
      </div>
    </>
  );
}

function List({ me, tick, flash }: { me: Me; tick: number; flash: Set<number> }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [lk, setLk] = useState<Awaited<ReturnType<typeof api.lookups>> | null>(null);
  const [f, setF] = useState({ q: '', store: '', queue: '', priority: '' });
  const [sel, setSel] = useState<Row | null>(null);
  const [adding, setAdding] = useState(false);
  useEffect(() => { api.lookups().then(setLk); }, []);
  const load = useCallback(() => {
    const p = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]);
    api.list(p.toString()).then(r => setRows(r.rows));
  }, [f]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load, tick]);
  const prio = useMemo(() => lk?.domains.hiring_priority ?? [], [lk]);
  return (
    <>
      <div className="filters">
        <input placeholder="ค้นหา ตำแหน่ง/แผนก/สาขา" value={f.q} onChange={e => setF({ ...f, q: e.target.value })} />
        {(me.stores === null || me.stores.length > 1) && <select value={f.store} onChange={e => setF({ ...f, store: e.target.value })}><option value="">ทุกสาขา</option>{lk?.stores.map(s => <option key={s.code} value={s.code}>{s.code} {s.name}</option>)}</select>}
        <select value={f.queue} onChange={e => setF({ ...f, queue: e.target.value })}><option value="">ทุก Queue</option>{QUEUES.map(q => <option key={q}>{q}</option>)}</select>
        <select value={f.priority} onChange={e => setF({ ...f, priority: e.target.value })}><option value="">ทุก Priority</option>{prio.map(p => <option key={p.code} value={p.code}>{p.label}</option>)}</select>
        {me.can_create && <button className="pri" onClick={() => setAdding(true)}>+ เพิ่มตำแหน่ง</button>}
        <span style={{ marginLeft: 'auto', color: 'var(--mut)' }}>{rows.length} แถว</span>
      </div>
      <div className="tablewrap"><table><thead><tr><th>No.</th><th>สาขา</th><th>แผนก / ตำแหน่ง</th><th>HC</th><th>Queue</th><th>Priority</th><th>Coverage</th><th>สถานะสรรหา</th><th>อัปเดต</th></tr></thead>
        <tbody>{rows.map(r => (
          <tr key={r.vacancy_id} className={`row ${flash.has(r.vacancy_id) ? 'flash' : ''}`} onClick={() => setSel(r)}>
            <td>{r.vacancy_no}</td><td>{r.store_code} {r.store_name}</td>
            <td>{r.department} · {r.position_title} <small>({r.level})</small>{r.dq.length > 0 && <div className="dq">⚠ {r.dq.map((d: Row) => d.message_th).join(' · ')}</div>}</td>
            <td>{r.headcount}</td><td><span className={`pill ${r.queue_group}`}>{r.queue_group}</span></td>
            <td className={r.critical_exposure ? 'crit' : ''}>{r.hiring_priority ?? '-'}</td><td>{r.current_coverage ?? '-'}</td><td>{r.recruitment_status ?? '-'}</td>
            <td>{r.updated_by_name ?? ''}<br /><small>{(r.updated_at ?? '').slice(0, 10)}</small></td>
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
  useEffect(() => { if (row) api.audit(row.vacancy_id).then(r => setAudit(r.rows)); }, [row]);
  const fields = isNew ? me.editable.filter(f => f in FIELD_LABEL) : me.editable;
  const val = (k: string) => (k in draft ? draft[k] : cur[k]) ?? '';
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
  const input = (k: string) => {
    const dom = DOMAIN[k];
    if (dom) return <select value={val(k)} onChange={e => setDraft({ ...draft, [k]: e.target.value || null })}><option value="" />{lk.domains[dom]?.map(o => <option key={o.code} value={o.code}>{o.label}</option>)}</select>;
    if (DATES.has(k)) return <input type="date" value={val(k)} onChange={e => setDraft({ ...draft, [k]: e.target.value || null })} />;
    if (LONG.has(k)) return <textarea rows={3} value={val(k)} onChange={e => setDraft({ ...draft, [k]: e.target.value })} />;
    if (k === 'headcount') return <input type="number" min={1} max={99} value={val(k)} onChange={e => setDraft({ ...draft, [k]: e.target.value })} />;
    return <input value={val(k)} onChange={e => setDraft({ ...draft, [k]: e.target.value })} />;
  };
  const dirty = Object.keys(draft).length > 0 && name.trim().length >= 2;
  return (
    <div className="drawer">
      <button onClick={onClose} style={{ float: 'right' }}>ปิด</button>
      <h3>{isNew ? 'เพิ่มตำแหน่งใหม่' : `${cur.vacancy_no} · ${cur.store_code} ${cur.store_name}`}</h3>
      {!isNew && <p>{cur.department} · {cur.position_title} ({cur.level}) · Queue <b>{cur.queue_group}</b></p>}
      {isNew && <>
        <label>สาขา</label><select value={draft.store_code ?? ''} onChange={e => setDraft({ ...draft, store_code: e.target.value })}><option value="" />{lk.stores.map(s => <option key={s.code} value={s.code}>{s.code} {s.name}</option>)}</select>
        <label>แผนก</label><input list="dep" value={draft.department ?? ''} onChange={e => setDraft({ ...draft, department: e.target.value })} /><datalist id="dep">{lk.departments.map(d => <option key={d} value={d} />)}</datalist>
        <label>Level</label><input list="lvl" value={draft.level ?? ''} onChange={e => setDraft({ ...draft, level: e.target.value })} /><datalist id="lvl">{lk.levels.map(d => <option key={d} value={d} />)}</datalist>
        <label>ชื่อตำแหน่ง</label><input value={draft.position_title ?? ''} onChange={e => setDraft({ ...draft, position_title: e.target.value })} />
      </>}
      {fields.map(k => <div key={k}><label>{FIELD_LABEL[k] ?? k}</label>{input(k)}</div>)}
      <label>ชื่อผู้ดำเนินการ (จำเป็น — บัญชีสาขาใช้ร่วมกัน)</label>
      <input value={name} onChange={e => setName(e.target.value)} placeholder="ชื่อ-นามสกุล ผู้แก้ไข" />
      {err.map((e, i) => <div className="err" key={i}>{e}</div>)}
      <p><button className="pri" disabled={!dirty || busy} onClick={save}>{busy ? 'กำลังบันทึก…' : 'บันทึก'}</button></p>
      {audit.length > 0 && <><h3>ประวัติการแก้ไข</h3><table><tbody>{audit.map((a, i) => <tr key={i}><td>{a.at_utc.slice(0, 16).replace('T', ' ')}</td><td>{a.acting_name}</td><td>{a.action} {a.field}</td><td>{a.old_value ?? ''} → {a.new_value ?? ''}</td></tr>)}</tbody></table></>}
    </div>
  );
}
