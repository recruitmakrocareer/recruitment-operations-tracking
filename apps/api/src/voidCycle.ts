// "ยกเลิกการแจ้ง" helpers (pure; no DB). A voided cycle never existed for any calculation (vm.vacancy_cycle.voided_at IS NOT NULL).

/** vacancy fields a new cycle resets; written into the REOPEN audit (old_value) so a later void can restore them */
export interface CycleSnapshot { plan: string | null; status: string | null; recruiter: string | null; headcount: number | null; startDate: string | null }

const dash = (x: string | number | null | undefined) => (x === null || x === undefined || x === '' ? '-' : String(x));
export const snapshotText = (s: CycleSnapshot) =>
  `แผนการเติมอัตรา=${dash(s.plan)}; สถานะ=${dash(s.status)}; Recruiter=${dash(s.recruiter)}; HC=${dash(s.headcount)}; เริ่มงาน=${dash(s.startDate)}`;

/** parse snapshotText (older REOPEN audits carry only plan / status / recruiter; '-' = empty) */
export function parseSnapshot(text: string | null | undefined): CycleSnapshot {
  const m: Record<string, string | null> = {};
  for (const part of String(text ?? '').split('; ')) { const i = part.indexOf('='); if (i > 0) { const v = part.slice(i + 1).trim(); m[part.slice(0, i).trim()] = v === '-' || v === '' ? null : v; } }
  const hc = m['HC'] ? Number(m['HC']) : null;
  return { plan: m['แผนการเติมอัตรา'] ?? null, status: m['สถานะ'] ?? null, recruiter: m['Recruiter'] ?? null, headcount: hc !== null && Number.isInteger(hc) && hc > 0 ? hc : null, startDate: m['เริ่มงาน'] ?? null };
}

/** roles that may void a cycle (the store scope is checked separately; EXEC is read-only) */
export const canVoid = (role: string) => role === 'HR_STORE' || role === 'AREA_HR' || role === 'TA' || role === 'ADMIN';
export const VOID_DAYS = 90;
export const VOID_MSG = {
  forbidden: 'ไม่มีสิทธิ์ยกเลิกการแจ้งตำแหน่งนี้',
  closed: 'รอบนี้ปิดแล้ว ยกเลิกการแจ้งไม่ได้',
  already: 'รอบนี้ถูกยกเลิกการแจ้งไปแล้ว',
  noteTooLong: 'หมายเหตุยาวเกิน 300 ตัวอักษร',
};
