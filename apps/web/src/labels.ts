// All user-visible wording that is shared or likely to change lives here (one file). Codes / field names / API values never change:
// only the text shown to people. Plan / status codes keep their English name; the Thai explanation is added consistently ("EN · ไทย").

/** Thai explanation of every Fulfillment Plan and Progress Status code. Same text as db/seed/lookup.csv (used by Excel + dropdown data). */
export const APP = { name: 'TA Connect', tagline: 'Recruitment Operations & Vacancy Tracking' };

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
/** short single-language name for table cells only (dropdown, filters, Drawer, Excel keep optLabel): Thai for store HR, English code otherwise */
const TH_SHORT: Record<string, string> = { 'External Recruit': 'สรรหาภายนอก', 'Internal Promote': 'เลื่อนตำแหน่งภายใน', 'Internal Transfer': 'โยกย้ายภายใน', 'Hold': 'ชะลอ' };
export function cellLabel(code: string, role = viewerRole): string { return thaiFirst(role) ? (TH_SHORT[code] ?? TH[code] ?? code) : code; }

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
  plan: 'แผนการเติมอัตรา',
  progress: 'สถานะความคืบหน้า (Progress Status)',
  emptyState: {
    // headings only where they add meaning (empty / error / unconfigured); filtered and ok show just the description
    title: { empty: 'ไม่มีข้อมูล', error: 'เกิดข้อผิดพลาด', unconfigured: 'ยังไม่ได้กำหนดค่า' },
    empty: 'ยังไม่มีรายการให้แสดงในส่วนนี้', filtered: 'ไม่พบตำแหน่งตามตัวกรองที่เลือก', filteredHint: 'ลองเปลี่ยนเงื่อนไข หรือล้างตัวกรองเพื่อดูตำแหน่งทั้งหมด', error: 'โหลดข้อมูลไม่สำเร็จ', unconfigured: 'โปรดติดต่อผู้ดูแลระบบเพื่อกำหนดค่า',
    clear: 'ล้างตัวกรอง', retry: 'ลองใหม่',
  },
  progressShort: 'สถานะความคืบหน้า',
  /** data grid column headers (table only): short Thai title + tooltip with the full / English name. Drawer, filters and Excel keep the full names. */
  grid: {
    store: { th: 'สาขา', tip: 'Store' }, department: { th: 'แผนก', tip: 'Department' }, position: { th: 'ตำแหน่ง', tip: 'Position' },
    level: { th: 'ระดับตำแหน่ง', tip: 'Position Level' }, plan: { th: 'แผนการเติมอัตรา', tip: 'แผนการเติมอัตรา' },
    status: { th: 'สถานะ', tip: 'สถานะความคืบหน้า (Progress Status)' }, recruiter: { th: 'ผู้รับผิดชอบ', tip: 'Recruiter' },
  },
  units: { item: 'รายการ', person: 'คน', day: 'วัน', group: 'กลุ่ม' },
  filter: {
    group: 'ตัวกรอง', active: 'ตัวกรองที่ใช้อยู่', add: 'เพิ่มตัวกรอง', none: 'ยังไม่ได้ใช้ตัวกรอง', clearAll: 'ล้างตัวกรอง', back: 'กลับไปเลือกหัวข้อ',
    search: 'ค้นหา ตำแหน่ง/แผนก/สาขา',
    remove: (t: string) => `ลบตัวกรอง ${t}`, added: (t: string) => `เพิ่มตัวกรอง ${t}`, changed: (l: string, v: string) => `${l} เปลี่ยนเป็น ${v}`, removed: (t: string) => `ลบตัวกรอง ${t}`, cleared: 'ล้างตัวกรองทั้งหมดแล้ว',
    openYes: 'ว่าง', openNo: 'ไม่ว่าง',
    fields: { open: 'สถานะตำแหน่ง', store: 'สาขา', plan: 'แผนการเติมอัตรา', status: 'สถานะความคืบหน้า', recruiter: 'Recruiter', level: 'Position Level', region: 'Region' },
  },
  titles: { newPosition: 'เพิ่มตำแหน่งใหม่', reportVacancy: 'แจ้งตำแหน่งว่าง', reopen: 'เปิดหาทดแทน', reportDone: 'แจ้งตำแหน่งว่างเรียบร้อยแล้ว', reopenDone: 'เปิดหาทดแทนเรียบร้อยแล้ว' },
  confirm: {
    report: (pos: string, store: string) => `ยืนยันแจ้งตำแหน่งว่าง ${pos} สาขา ${store}? ตำแหน่งจะถูกนับเป็นตำแหน่งว่างและส่งให้ทีมสรรหาทันที`,
    reportOk: 'ยืนยันแจ้งตำแหน่งว่าง', reopenMsg: 'ยืนยันเปิดหาทดแทนตำแหน่งนี้? ตำแหน่งจะกลับมาเป็นตำแหน่งว่างและเริ่มรอบสรรหาใหม่', reopenOk: 'ยืนยันเปิดหาทดแทน', cancel: 'ยกเลิก',
  },
  /** ยกเลิกการแจ้ง: void a cycle that HR reported by mistake (nothing is deleted) */
  voidCycle: {
    button: 'ยกเลิกการแจ้ง', title: 'ยกเลิกการแจ้งตำแหน่งงานว่าง?',
    message: 'ใช้เมื่อแจ้งผิด ตำแหน่งจะกลับเป็นสถานะก่อนแจ้ง และระบบจะบันทึกว่าสาขาใดเป็นผู้ยกเลิก',
    taStarted: 'TA เริ่มดำเนินการแล้ว', noteLabel: 'หมายเหตุ (ไม่บังคับ)', confirm: 'ยืนยันยกเลิกการแจ้ง', done: 'ยกเลิกการแจ้งแล้ว',
    failed: 'ยกเลิกการแจ้งไม่สำเร็จ', badge: 'ยกเลิกการแจ้ง', by: (n: string) => `โดย ${n}`,
  },
  dash: {
    voidTitle: 'ยกเลิกการแจ้งตามสาขา (90 วัน)', voidEmpty: 'ยังไม่มีการยกเลิกการแจ้งใน 90 วันที่ผ่านมา', voidHint: 'คลิกสาขาเพื่อดูรายการ',
    voidColStore: 'สาขา', voidColCount: 'จำนวน (รายการ)', voidColPos: 'ตำแหน่ง', voidColBy: 'ผู้ยกเลิก', voidColAt: 'เวลา', voidColNote: 'หมายเหตุ', voidAll: 'ทุกสาขา', voidLatest: 'รายการล่าสุด',
    total: 'ตำแหน่งในระบบ (รายการ)',
    open: 'ตำแหน่งที่ยังเปิดอยู่ (รายการ)',
    openHcHint: '1 รายการอาจมีมากกว่า 1 คน ตัวเลข 2 การ์ดนี้จึงไม่จำเป็นต้องเท่ากัน',
    dq: (n: number) => `รายการข้อมูลไม่ครบ (${n} รายการ)`,
    timeToFill: 'Time to Fill เฉลี่ย (วัน)',
    budgetHc: 'อัตรา Budget (คน) · Section Manager ขึ้นไป',
    openHc: 'จำนวนอัตราว่าง (คน) · Open Vacancy HC',
    noBudgetHc: (n: number) => `ไม่มี Budget ${n} คน`,
    noRegion: 'ไม่ระบุ Region',
    noBudgetTitle: 'ตำแหน่งที่ไม่มี Budget',
    noBudgetEmpty: 'ทุกตำแหน่งมี Budget รองรับแล้ว',
    rate: 'Vacancy Rate · อัตราว่างเทียบ Budget',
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
    byPlan: 'สรุปตามแผนการเติมอัตรา (รายการ · ที่ยังเปิดอยู่ + ไม่ว่าง)',
    workload: 'จำนวนตำแหน่งเปิดและระยะเวลาเฉลี่ย (วัน) แยกตาม Recruiter',
    asOf: (t: string) => `ข้อมูล ณ ${t}`,
    loadError: 'โหลด Dashboard ไม่สำเร็จ กรุณาลองใหม่',
    drillHint: 'คลิกที่รายการเพื่อดูรายการ →',
    dqBasis: 'รายการที่ข้อมูลไม่ครบ ÷ ตำแหน่งในระบบทั้งหมด',
    timeToFillBasis: (n: number) => `เฉลี่ยจาก ${n} รอบการสรรหาที่ปิดแล้ว`,
    rateBasis: 'อัตราว่างที่มี Budget ÷ อัตรา Budget',
    avgDays: (v: number | string) => `เฉลี่ย ${v} วัน`,
  },
  list: {
    truncated: (shown: number, total: number) => `แสดง ${shown.toLocaleString('th-TH')} จาก ${total.toLocaleString('th-TH')} รายการ — ข้อมูลเกินขีดจำกัดของหน้ารายการ กรุณาเพิ่มตัวกรอง (เช่น สาขา แผนก) เพื่อดูครบ`,
    count: (open: number, total: number) => `ว่าง ${open} · ทั้งหมด ${total} ตำแหน่ง`,
    rows: (n: number) => `${n} รายการ`,
    stale: 'มีคนแก้ตำแหน่งนี้ไปก่อนแล้ว โหลดค่าล่าสุดให้แล้ว กรุณาลองอีกครั้ง',
    staleDrawer: 'มีคนแก้ตำแหน่งนี้ไปก่อนแล้ว — โหลดค่าล่าสุดให้แล้ว กรุณาตรวจและกดบันทึกอีกครั้ง',
    staleReopen: 'มีคนแก้ตำแหน่งนี้ไปก่อนแล้ว โหลดค่าล่าสุดให้แล้ว',
    saving: 'กำลังบันทึก…', saved: 'บันทึกเรียบร้อยแล้ว', exported: 'Export Excel เรียบร้อยแล้ว', loadError: 'โหลดรายการไม่สำเร็จ กรุณาลองใหม่', empty: 'ยังไม่มีตำแหน่งในขอบเขตของคุณ',
    closedNoEdit: 'ตำแหน่งนี้ปิดแล้ว แก้ไขไม่ได้ — ใช้ "แจ้งตำแหน่งว่าง" เพื่อเปิดรอบใหม่',
    budgetOnlyHint: 'เพิ่มเฉพาะ Budget — ตำแหน่งจะแสดงเป็น "ไม่ว่าง" จนกว่าจะแจ้งตำแหน่งว่าง',
  },
};
