// All user-visible wording that is shared or likely to change lives here (one file). Codes / field names / API values never change:
// only the text shown to people. Plan / status codes keep their English name; the Thai explanation is added consistently ("EN · ไทย").

/** Thai explanation of every Fulfillment Plan and Progress Status code. Same text as db/seed/lookup.csv (used by Excel + dropdown data). */
export const TH: Record<string, string> = {
  'External Recruit': 'สรรหาจากภายนอก',
  'Internal Promote': 'เลื่อนตำแหน่งพนักงานภายใน',
  'Internal Transfer': 'โยกย้ายพนักงานภายใน',
  'Hold': 'ชะลอการเติมอัตรา',
  'Recruiting': 'กำลังสรรหา',
  'Review CV': 'คัดกรองใบสมัคร',
  'Interview': 'สัมภาษณ์',
  'Hiring': 'เสนอจ้าง',
  'Onboarding': 'เตรียมเริ่มงาน',
  'Closed': 'ปิดการสรรหา',
  'In Progress': 'กำลังดำเนินการ',
  'Promote Done': 'เลื่อนตำแหน่งเรียบร้อย',
  'Transfer Done': 'โยกย้ายเรียบร้อย',
};
/** External plan without a status yet */
export const WAIT_TA = { en: 'รอ TA', th: 'รอทีมสรรหาอัปเดต' };

let viewerRole = '';
export const setViewerRole = (r: string) => { viewerRole = r; };
/** store HR roles read Thai first: Thai is the main line, English the small one */
export const thaiFirst = (role = viewerRole) => role === 'HR_STORE' || role === 'AREA_HR';

/** main / sub text of a plan or status code for the current viewer */
export function codeParts(code: string, role = viewerRole): { main: string; sub: string } {
  const th = TH[code] ?? '';
  return thaiFirst(role) && th ? { main: th, sub: code } : { main: code, sub: th };
}
/** one-line label for dropdown options, filters and chips: "EN · ไทย" (Thai first for store HR) */
export function optLabel(code: string, role = viewerRole): string {
  const th = TH[code]; if (!th) return code;
  return thaiFirst(role) ? `${th} · ${code}` : `${code} · ${th}`;
}
export const WAIT_TA_OPT = `${WAIT_TA.en} · ${WAIT_TA.th}`;

export const ROLE_TH: Record<string, string> = {
  ADMIN: 'ผู้ดูแลระบบ (ADMIN)', TA: 'ทีมสรรหา (TA)', EXEC: 'ผู้บริหาร (EXEC)', AREA_HR: 'HR เขต (AREA_HR)', HR_STORE: 'HR สาขา (HR_STORE)',
};
/** one-line "what am I looking at" for the header */
export const scopeText = (role: string, stores: string[] | null, storeName?: string) =>
  stores === null ? 'ข้อมูลทุกสาขา'
    : stores.length === 1 ? `สาขา ${stores[0]}${storeName ? ` ${storeName}` : ''}`
    : `ข้อมูล ${stores.length} สาขาในความรับผิดชอบ`;

export const T = {
  nav: { list: 'รายการตำแหน่ง', dash: 'Dashboard ภาพรวม', owners: 'ตั้งค่า Owner / Recruiter' },
  readOnly: 'อ่านอย่างเดียว',
  readOnlyHint: 'หน้านี้สำหรับดูภาพรวม แก้ไขข้อมูลไม่ได้',
  progress: 'สถานะความคืบหน้า (Progress Status)',
  progressShort: 'สถานะความคืบหน้า',
  units: { item: 'รายการ', person: 'คน', day: 'วัน' },
  titles: { newPosition: 'เพิ่มตำแหน่งใหม่', reportVacancy: 'แจ้งตำแหน่งว่าง', reopen: 'เปิดหาทดแทน' },
  dash: {
    total: 'ตำแหน่งในระบบ (รายการ)',
    open: 'ตำแหน่งที่ยังเปิดอยู่ (รายการ)',
    openHcHint: '1 รายการอาจมีมากกว่า 1 คน ตัวเลข 2 การ์ดนี้จึงไม่จำเป็นต้องเท่ากัน',
    dq: (n: number) => `รายการข้อมูลไม่ครบ (${n} รายการ)`,
    confirmed: 'ยืนยันภายใน 7 วัน',
    timeToFill: (n: number) => `Time to Fill เฉลี่ย (วัน) · จาก ${n} รอบที่ปิดแล้ว`,
    budgetHc: 'อัตรา Budget (คน) · Section Manager ขึ้นไป',
    openHc: 'จำนวนอัตราว่าง (คน) · Open Vacancy HC',
    noBudgetHc: (n: number) => `ไม่มี Budget ${n} คน`,
    noRegion: 'ไม่ระบุ Region',
    noBudgetTitle: 'ตำแหน่งที่ไม่มี Budget',
    noBudgetEmpty: 'ทุกตำแหน่งมี Budget รองรับแล้ว',
    rate: 'Vacancy Rate · อัตราว่าง (กลุ่มที่มี Budget) ÷ อัตรา Budget',
    overBudget: 'กลุ่มที่อัตราว่างเกิน Budget',
    byLevel: 'อัตราว่างเทียบกับ Budget แยกตามระดับตำแหน่ง (คลิกเพื่อดูรายการ)',
    colLevel: 'ระดับตำแหน่ง', colBudget: 'อัตรา Budget (คน)', colOpenHc: 'อัตราว่าง (คน)', colRate: 'อัตราว่าง (%)',
    noBudgetOfLevel: (n: number) => ` (ไม่มี Budget ${n} คน)`,
    noBudgetCard: (groups: number, hc: number) => `ตำแหน่งที่ไม่มี Budget · ${groups} รายการ · อัตราว่าง ${hc} คน`,
    colStore: 'สาขา', colDept: 'แผนก', colOpenHcShort: 'อัตราว่าง (คน)', colAllPositions: 'ตำแหน่งทั้งหมด (รายการ)',
    aging: 'ระยะเวลาที่เปิดสรรหา (วัน) · รายการที่ยังไม่ปิด',
    notStarted: 'ยังไม่เริ่มสรรหา',
    pipeline: 'Pipeline (TA) · External Recruit ที่ยังไม่ปิด (รายการ)',
    internal: 'Internal (Promote / Transfer) (รายการ)',
    byRegion: 'ตำแหน่งตาม Region (รายการ)',
    byPlan: 'สรุปตาม Fulfillment Plan (รายการ · ที่ยังเปิดอยู่ + ไม่ว่าง)',
    workload: 'จำนวนตำแหน่งเปิดและระยะเวลาเฉลี่ย (วัน) แยกตาม Recruiter',
    avgDays: (v: number | string) => `เฉลี่ย ${v} วัน`,
  },
  list: {
    count: (open: number, total: number) => `ว่าง ${open} · ทั้งหมด ${total} ตำแหน่ง`,
    rows: (n: number) => `${n} รายการ`,
    stale: 'มีคนแก้ตำแหน่งนี้ไปก่อนแล้ว โหลดค่าล่าสุดให้แล้ว กรุณาลองอีกครั้ง',
    staleDrawer: 'มีคนแก้ตำแหน่งนี้ไปก่อนแล้ว — โหลดค่าล่าสุดให้แล้ว กรุณาตรวจและกดบันทึกอีกครั้ง',
    staleReopen: 'มีคนแก้ตำแหน่งนี้ไปก่อนแล้ว โหลดค่าล่าสุดให้แล้ว',
    filledToggle: 'ตำแหน่งตาม Manpower Budget ที่ไม่ว่าง (ไม่ใช้กับตัวกรอง Plan / สถานะ / Recruiter)',
    budgetOnlyHint: 'เพิ่มเฉพาะ Budget — ตำแหน่งจะแสดงเป็น "ไม่ว่าง" จนกว่าจะแจ้งตำแหน่งว่าง',
  },
};
