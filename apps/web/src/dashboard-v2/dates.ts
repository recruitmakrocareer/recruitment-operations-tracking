// Dashboard V2 date helpers. Every boundary is a civil date (YYYY-MM-DD) in Asia/Bangkok (fixed UTC+7, no DST).
// Pure Date.UTC arithmetic: the result never depends on the browser / server time zone.
export type CivilDate = string;
const DAY = 86400000, BKK = 7 * 3600000;
const toUtc = (d: CivilDate) => { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y, m - 1, dd); };
const fromUtc = (ms: number): CivilDate => new Date(ms).toISOString().slice(0, 10);
/** civil date in Asia/Bangkok of an instant */
export const bangkokDate = (instantMs: number): CivilDate => fromUtc(instantMs + BKK);
/** hh:mm in Asia/Bangkok of an instant */
export const bangkokClock = (instantMs: number): string => new Date(instantMs + BKK).toISOString().slice(11, 16);
export const addDays = (d: CivilDate, n: number): CivilDate => fromUtc(toUtc(d) + n * DAY);
/** ISO weekday: Monday = 1 ... Sunday = 7 */
export const isoWeekday = (d: CivilDate): number => { const w = new Date(toUtc(d)).getUTCDay(); return w === 0 ? 7 : w; };
export const startOfWeek = (d: CivilDate): CivilDate => addDays(d, 1 - isoWeekday(d));
export const startOfMonth = (d: CivilDate): CivilDate => `${d.slice(0, 7)}-01`;
export const endOfMonth = (d: CivilDate): CivilDate => { const [y, m] = d.split('-').map(Number); return fromUtc(Date.UTC(y, m, 1) - DAY); };
export const startOfQuarter = (d: CivilDate): CivilDate => { const [y, m] = d.split('-').map(Number); return `${y}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, '0')}-01`; };
export const startOfYear = (d: CivilDate): CivilDate => `${d.slice(0, 4)}-01-01`;
export const addMonths = (d: CivilDate, n: number): CivilDate => { const [y, m] = d.split('-').map(Number); const t = y * 12 + (m - 1) + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}-01`; };
export const inRange = (d: CivilDate | null | undefined, r: { from: CivilDate; to: CivilDate }) => !!d && d >= r.from && d <= r.to;
export const daysBetween = (a: CivilDate, b: CivilDate) => Math.round((toUtc(b) - toUtc(a)) / DAY);

export const PRESETS = ['today', 'thisWeek', 'lastWeek', 'thisMonth', 'lastMonth', 'thisQuarter', 'ytd', 'custom'] as const;
export type Preset = (typeof PRESETS)[number];
export interface DateRange { from: CivilDate; to: CivilDate }
export interface ResolvedRange extends DateRange { preset: Preset; /** true when the period has not finished yet (Week to Date / Month to Date ...) */ partial: boolean }

/** resolve a preset against "today" (Asia/Bangkok civil date). Week = Monday - Sunday. Open periods end today. */
export function presetRange(preset: Exclude<Preset, 'custom'>, today: CivilDate): ResolvedRange {
  switch (preset) {
    case 'today': return { preset, from: today, to: today, partial: false };
    case 'thisWeek': { const from = startOfWeek(today), end = addDays(from, 6); return { preset, from, to: today < end ? today : end, partial: today < end }; }
    case 'lastWeek': { const from = addDays(startOfWeek(today), -7); return { preset, from, to: addDays(from, 6), partial: false }; }
    case 'thisMonth': { const end = endOfMonth(today); return { preset, from: startOfMonth(today), to: today, partial: today < end }; }
    case 'lastMonth': { const from = addMonths(startOfMonth(today), -1); return { preset, from, to: endOfMonth(from), partial: false }; }
    case 'thisQuarter': { const from = startOfQuarter(today), end = endOfMonth(addMonths(from, 2)); return { preset, from, to: today, partial: today < end }; }
    case 'ytd': return { preset, from: startOfYear(today), to: today, partial: today < `${today.slice(0, 4)}-12-31` };
  }
}
export function customRange(a: CivilDate, b: CivilDate): ResolvedRange { const [from, to] = a <= b ? [a, b] : [b, a]; return { preset: 'custom', from, to, partial: false }; }

const MON_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MON_TH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']; // TH-REVIEW: Gregorian year kept (matches Rev02 "11 Dec 2026")
export const fmtDate = (d: CivilDate, th: boolean) => { const [y, m, dd] = d.split('-').map(Number); return `${dd} ${(th ? MON_TH : MON_EN)[m - 1]} ${y}`; };
export const fmtRange = (r: DateRange, th: boolean) => (r.from === r.to ? fmtDate(r.from, th) : `${fmtDate(r.from, th)} – ${fmtDate(r.to, th)}`);
export const fmtAsOf = (instantMs: number, th: boolean) => `${fmtDate(bangkokDate(instantMs), th)}, ${bangkokClock(instantMs)}`;
