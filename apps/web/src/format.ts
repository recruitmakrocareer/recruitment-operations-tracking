// One date/time format per language, always Asia/Bangkok: Thai view (store HR) = Buddhist year, e.g. "9 ธ.ค. 2569 14:56"; English view (ADMIN / EXEC / TA) = Gregorian, e.g. "9 Dec 2026 14:56".
import { T, isThaiView } from './labels';
const parts = (d: Date, withTime: boolean) => {
  const o: Intl.DateTimeFormatOptions = { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: 'numeric', ...(withTime ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } : {}) };
  const m: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat(isThaiView() ? 'th-TH' : 'en-GB', o).formatToParts(d)) m[p.type] = p.value;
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
/** dd/mm/yyyy (Thai view: พ.ศ.) e.g. 30/10/2569 (calendar date, no time-zone shift) */
export function fmtDmy(ymd?: string | null): string {
  if (!ymd) return '';
  const [y, mo, da] = ymd.slice(0, 10).split('-');
  return y && mo && da ? `${da}/${mo}/${isThaiView() ? Number(y) + 543 : y}` : ymd;
}
/** wording of an audit-log field / action in the viewer's language (unknown codes show as they are) */
export const fieldName = (f: string) => T.audit.fields[f] ?? f;
export const actionName = (a: string) => T.audit.actions[a as keyof typeof T.audit.actions] ?? a;
/** "HH:mm" Bangkok time of a moment */
export const fmtClock = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
/** "dd/mm/พ.ศ. HH:mm น." in Bangkok time, for "ข้อมูล ณ ..." */
export function fmtAsOf(d: Date): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d).map(x => [x.type, x.value]));
  return T.date.clock(isThaiView() ? `${p.day}/${p.month}/${Number(p.year) + 543} ${p.hour}:${p.minute}` : `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`);
}
