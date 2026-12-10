// One date/time format everywhere: Asia/Bangkok, Buddhist year, e.g. "9 ธ.ค. 2569 14:56".
const parts = (d: Date, withTime: boolean) => {
  const o: Intl.DateTimeFormatOptions = { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: 'numeric', ...(withTime ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } : {}) };
  const m: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat('th-TH', o).formatToParts(d)) m[p.type] = p.value;
  return m;
};
/** timestamp from the API (UTC, with or without trailing Z) */
export function fmtDt(iso?: string | null): string {
  if (!iso) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return fmtDate(iso); // a plain date never gets a time or a time-zone shift
  const s = iso.replace(' ', 'T');
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s + 'Z'); // no time zone = UTC
  if (isNaN(d.getTime())) return iso;
  const m = parts(d, true);
  return `${m.day} ${m.month} ${m.year} ${m.hour}:${m.minute}`;
}
/** calendar date 'YYYY-MM-DD' (no time-zone shift) */
export function fmtDate(ymd?: string | null): string {
  if (!ymd) return '';
  const [y, mo, da] = ymd.slice(0, 10).split('-').map(Number);
  if (!y || !mo || !da) return ymd;
  const m = parts(new Date(Date.UTC(y, mo - 1, da, 5)), false); // 12:00 Bangkok
  return `${m.day} ${m.month} ${m.year}`;
}
/** dd/mm/พ.ศ. e.g. 30/10/2569 (calendar date, no time-zone shift) */
export function fmtDmy(ymd?: string | null): string {
  if (!ymd) return '';
  const [y, mo, da] = ymd.slice(0, 10).split('-');
  return y && mo && da ? `${da}/${mo}/${Number(y) + 543}` : ymd;
}
/** Thai labels for fields shown in the audit log (current + retired columns) */
export const FIELD_TH: Record<string, string> = {
  vacancy_info: 'ข้อมูลการเปิดตำแหน่ง', recruitment_status: 'สถานะความคืบหน้า', effective_date: 'วันที่มีผล', fulfillment_plan: 'แผนการเติมอัตรา', internal_status: 'สถานะ Promote/Transfer', recruiter: 'Recruiter',
  start_date: 'วันเริ่มงาน', headcount: 'จำนวน (HC)', department: 'แผนก', level: 'Position Level', position_title: 'ตำแหน่ง', store: 'สาขา', cycle: 'รอบการสรรหา',
  vacancy_confirmed: 'ยืนยัน Vacancy (เดิม)', current_coverage: 'Coverage ปัจจุบัน (เดิม)', internal_decision_date: 'วันที่ตัดสินใจ (เดิม)',
  external_required: 'ต้องสรรหาภายนอก (เดิม)', offer_date: 'วันที่เสนอ Offer (เดิม)', hr_remark: 'หมายเหตุ HR (เดิม)', recruit_remark: 'หมายเหตุ TA (เดิม)',
  hiring_priority: 'ความเร่งด่วน (เดิม)',
};
export const ACTION_TH: Record<string, string> = { CREATE: 'สร้างตำแหน่ง', UPDATE: 'แก้ไข', CONFIRM: 'ยืนยันข้อมูลสาขา', REOPEN: 'เปิดหาทดแทน', VOID: 'ยกเลิกการแจ้ง' };
/** "HH:mm" Bangkok time of a moment */
export const fmtClock = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
/** "dd/mm/พ.ศ. HH:mm น." in Bangkok time, for "ข้อมูล ณ ..." */
export function fmtAsOf(d: Date): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d).map(x => [x.type, x.value]));
  return `${p.day}/${p.month}/${Number(p.year) + 543} ${p.hour}:${p.minute} น.`;
}
