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
import type { ErrorCode } from '../../api/src/errorCodes';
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

/** a Thai / English pair */
export interface Bi { th: string; en: string }
const p = (th: string, en: string): Bi => ({ th, en });
/** the pair of the current viewer's language: Thai for store HR and before login, English for ADMIN / EXEC / TA */
const pick = (b: Bi) => (viewerRole === '' || thaiFirst() ? b.th : b.en);
const isBi = (x: unknown): x is Bi => !!x && typeof x === 'object' && typeof (x as Bi).th === 'string' && typeof (x as Bi).en === 'string';
type Loc<X> = X extends Bi ? string : X extends (...a: infer A) => Bi ? (...a: A) => string : X extends object ? { [K in keyof X]: Loc<X[K]> } : X;
/** turns a tree of Bi pairs (and functions returning one) into the same tree of strings in the viewer's language, read at access time */
function localize<X>(node: X): Loc<X> {
  if (isBi(node)) return pick(node) as Loc<X>;
  if (typeof node === 'function') return ((...a: unknown[]) => pick((node as (...a: unknown[]) => Bi)(...a))) as Loc<X>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    if (isBi(v)) Object.defineProperty(out, k, { get: () => pick(v), enumerable: true });
    else out[k] = localize(v);
  }
  return out as Loc<X>;
}
/** Bi of any key path, for tests and for places that need both languages */
/** bilingual text: the first language is the viewer's (Thai for HR_STORE / AREA_HR, English for ADMIN / EXEC / TA), the other language is the second line / tooltip. Business terms (Time to Fill, Vacancy Rate, HC ...) stay in English in both. */
export const biParts = (b: Bi, role = viewerRole) => (thaiFirst(role) ? { main: b.th, sub: b.en } : { main: b.en, sub: b.th });
const nf = (n: number) => n.toLocaleString('th-TH');
/** minimum number of closed cycles before Time to Fill is read as more than an indication */
export const TTF_MIN_SAMPLE = 10;
/** Dashboard KPI definitions: one line under the number (main language) + tooltip (both languages). Numbers come from the API, never from here. */
export const KPI = {
  /** `filtered` = at least one Dashboard filter (Region / Store / Department) is on: the numbers are no longer "all stores" / "your stores" */
  scope: (allStores: boolean, filtered = false): Bi => (filtered ? { th: 'นับตามตัวกรองที่เลือก', en: 'Counted for the selected filters' } : allStores ? { th: 'นับจากทุกสาขา', en: 'Counted across all stores' } : { th: 'นับจากสาขาในสิทธิ์ของคุณ', en: 'Counted from the stores you have access to' }),
  /** `budgetHc` = SUM of Budget HC (people) of the stores in scope: a different unit from the record count beside it, so the text says "not a ratio" */
  total: (budgetHc: number): Bi => ({ th: `ตำแหน่งที่เคยแจ้งว่างทั้งหมด รวมที่ปิดแล้ว (นับเป็นรายการ) · จากอัตรา Budget ทั้งหมด ${nf(budgetHc)} คน (นับเป็นคน) หน่วยต่างกัน ไม่ใช่สัดส่วน`, en: `Every position ever reported vacant, including closed ones (counted as records) · out of ${nf(budgetHc)} budgeted headcount (counted as people). Different units, not a ratio` }),
  open: { th: 'ตำแหน่งที่ยังเปิดอยู่ นับเป็นรายการ (1 รายการอาจมีหลายคน)', en: 'Open positions counted as records (one record can cover several people)' } as Bi,
  openHc: { th: 'Open Vacancy HC: อัตราว่างที่ยังเปิด นับเป็นจำนวนคน', en: 'Open Vacancy HC: open vacancies counted in people' } as Bi,
  dq: { th: 'สัดส่วนรายการที่ข้อมูลไม่ครบหรือไม่สอดคล้องกัน ÷ ตำแหน่งทั้งหมดในระบบ รวมตำแหน่งที่ปิดแล้ว (ไม่ใช่เฉพาะตำแหน่งที่ยังเปิด)', en: 'Share of records with missing or inconsistent data ÷ all positions in the system, including closed ones (not only open positions)' } as Bi,
  ttf: (days: number | null, n: number): Bi => ({ th: days === null ? 'ยังไม่มีรอบที่ปิดแล้ว' : `เฉลี่ย ${days} วัน (วันปฏิทิน) จาก ${nf(n)} รอบ`, en: days === null ? 'No closed cycle yet' : `Average ${days} calendar days from ${nf(n)} cycles` }),
  ttfSmall: { th: `ตัวอย่างน้อย (น้อยกว่า ${TTF_MIN_SAMPLE} รอบ) ใช้ดูแนวโน้มเบื้องต้นเท่านั้น`, en: `Small sample (fewer than ${TTF_MIN_SAMPLE} cycles): indicative only` } as Bi,
  budgetHc: { th: 'อัตรา Budget ของสาขาในสิทธิ์ นับเป็นจำนวนคน', en: 'Budget HC of the stores in scope, counted in people' } as Bi,
  rate: { th: 'Vacancy Rate = อัตราว่างที่มี Budget ÷ อัตรา Budget', en: 'Vacancy Rate = open HC with a Budget ÷ Budget HC' } as Bi,
  overBudget: { th: 'จำนวนกลุ่ม (สาขา × แผนก × ระดับ) ที่อัตราว่างมากกว่า Budget', en: 'Groups (store × department × level) whose open HC is above Budget' } as Bi,
  info: { th: 'คำอธิบายตัวเลข', en: 'What this number means' } as Bi,
  workloadTitle: { th: 'อายุเฉลี่ยของตำแหน่งที่ยังเปิด (วันปฏิทิน นับจากวันเริ่มสรรหา) แยกตาม Recruiter', en: 'Average age of open positions (calendar days since recruiting started) by Recruiter' } as Bi,
  workloadNote: (avg: number | null, n: number): Bi => ({ th: avg === null ? 'ยังไม่มีตำแหน่งที่เริ่มสรรหา' : `เฉลี่ย ${avg} วัน (${nf(n)} รอบ)`, en: avg === null ? 'No position started yet' : `avg ${avg} days (${nf(n)} cycles)` }),
  workloadEmpty: { th: 'ไม่มีตำแหน่งที่ยังเปิด', en: 'No open positions' } as Bi,
  /** AREA_HR only: the API limits every answer to the user's own stores */
  workloadScope: { th: 'แสดงเฉพาะงานในขอบเขตสาขาของคุณ ไม่ใช่ภาระงานทั้งหมดของ Recruiter', en: 'Shows only the work inside your own scope, not the full workload of each Recruiter' } as Bi,
};
/** data freshness shown in the header (replaces the old "live" dot) */
export const FRESH = {
  live: (t: string): Bi => ({ th: `อัปเดตอัตโนมัติ · ล่าสุด ${t}`, en: `Auto-updating · last ${t}` }),
  snapshot: (t: string): Bi => ({ th: `ข้อมูล ณ ${t} (snapshot)`, en: `Data as of ${t} (snapshot)` }),
  refresh: { th: 'รีเฟรช', en: 'Refresh' } as Bi,
  test: { th: 'ทดสอบ', en: 'Test' } as Bi,
};
/** AREA_HR store picker */
export const AREA = {
  pickTitle: { th: 'สาขาของฉัน', en: 'My stores' } as Bi,
  pickEmpty: { th: 'เลือกสาขาเพื่อดูรายการ', en: 'Choose a store to see its positions' } as Bi,
  pickHint: { th: 'เลือกสาขาด้านบน หรือดูรวมทุกสาขาในความรับผิดชอบ', en: 'Choose a store above, or view all the stores you look after' } as Bi,
  all: { th: 'ดูรวมทุกสาขาของฉัน', en: 'View all my stores' } as Bi,
};
/** Every user-visible string below is a Thai / English pair: `T.x` resolves to the viewer's language (Thai first for HR_STORE / AREA_HR, English for ADMIN / EXEC / TA; before login: Thai).
 *  Business terms (Time to Fill, Vacancy Rate, HC, Budget, Recruiter ...) stay in English in both. Status / plan names keep the "EN · ไทย" form of optLabel. */
export const TB = {
  nav: { list: p('รายการตำแหน่ง', 'Vacancies'), dash: p('แดชบอร์ด', 'Dashboard'), owners: p('ตั้งค่า Owner / Recruiter', 'Owner / Recruiter settings'), menu: p('เมนูหลัก', 'Main menu') },
  switchUser: p('สลับผู้ใช้', 'Switch user'),
  loginWarn: p('โหมดทดสอบ (Demo) ไม่ใช่ระบบจริง เลือกบทบาทเพื่อเข้าใช้งาน', 'Demo mode, not the live system. Choose a role to sign in'),
  readOnly: p('อ่านอย่างเดียว', 'Read-only'),
  readOnlyHint: p('หน้านี้สำหรับดูภาพรวม แก้ไขข้อมูลไม่ได้', 'Overview only: nothing can be edited here'),
  plan: p('แผนการเติมอัตรา', 'Fulfillment Plan'),
  progress: p('สถานะความคืบหน้า (Progress Status)', 'Progress Status'),
  emptyState: {
    // headings only for empty / error / unconfigured; filtered and ok show the description alone
    title: { empty: p('ยังไม่มีรายการ', 'Nothing here yet'), error: p('โหลดข้อมูลไม่สำเร็จ', 'Could not load the data'), unconfigured: p('ยังไม่ได้ตั้งค่าข้อมูล', 'Not configured yet') },
    empty: p('ยังไม่มีข้อมูลให้แสดงในส่วนนี้', 'There is no data to show here yet'), filtered: p('ไม่พบตำแหน่งตามตัวกรองที่เลือก', 'No positions match the selected filters'),
    filteredHint: p('ลองเปลี่ยนเงื่อนไข หรือล้างตัวกรองเพื่อดูตำแหน่งทั้งหมด', 'Change the conditions, or clear the filters to see every position'),
    error: p('กรุณาลองใหม่อีกครั้ง', 'Please try again'), unconfigured: p('โปรดติดต่อผู้ดูแลระบบเพื่อกำหนดค่า', 'Please ask an administrator to configure it'),
    clear: p('ล้างตัวกรอง', 'Clear filters'), retry: p('ลองใหม่', 'Try again'),
  },
  progressShort: p('สถานะความคืบหน้า', 'Progress Status'),
  common: {
    loading: p('กำลังโหลดข้อมูล…', 'Loading…'), confirm: p('ยืนยัน', 'Confirm'), sending: p('กำลังส่ง…', 'Sending…'), cancel: p('ยกเลิก', 'Cancel'), close: p('ปิด', 'Close'), save: p('บันทึก', 'Save'), saving: p('กำลังบันทึก…', 'Saving…'),
    savedCell: p('บันทึกแล้ว', 'Saved'), saveFailed: p('บันทึกไม่สำเร็จ', 'Save failed'), pick: p('- เลือก -', '- Select -'), none: p('- ไม่ระบุ -', '- None -'), other: p('อื่นๆ (พิมพ์เอง)…', 'Other (type it)…'), typeOwn: p('พิมพ์ค่าเอง', 'Type a value'),
    notListed: p('ไม่อยู่ในรายชื่อ', 'Not in the list'), notListedFn: (n: string) => p(`${n} (ไม่อยู่ในรายชื่อ)`, `${n} (not in the list)`),
    notListedHint: p('ชื่อนี้ไม่อยู่ในรายชื่อ Recruiter ที่ใช้งานอยู่ — ให้ ADMIN เพิ่มชื่อ หรือเลือกชื่อใหม่', 'This name is not in the active Recruiter list: ask an ADMIN to add it, or pick another name'),
    clickToOpen: p('คลิกเพื่อดูรายการ', 'Click to see the list'), noStatusLabel: p('ไม่มีสถานะ', 'No status'), insufficient: p('ข้อมูลไม่เพียงพอ', 'Not enough data'), viewList: p('ดูรายการ →', 'View list →'),
    notSet: p('ยังไม่ระบุ', 'Not set'), noRecruiter: p('ยังไม่มี Recruiter', 'No Recruiter'), vacant: p('ว่าง', 'Vacant'), notVacant: p('ไม่ว่าง', 'Not vacant'), closedParen: p('ไม่ว่าง (ปิดแล้ว)', 'Not vacant (closed)'),
    notStarted: p('ยังไม่เริ่ม', 'Not started'), notClosed: p('ยังไม่ปิด', 'Open'), exporting: p('กำลัง Export…', 'Exporting…'),
  },
  /** data grid column headers (table only): `head` is the column title, `tip` the tooltip in the other language. Drawer, filters and Excel keep the full names. */
  grid: {
    store: { head: p('สาขา', 'Store'), tip: p('Store', 'Store · สาขา') }, department: { head: p('แผนก', 'Department'), tip: p('Department', 'Department · แผนก') }, position: { head: p('ตำแหน่ง', 'Position'), tip: p('Position', 'Position · ตำแหน่ง') },
    level: { head: p('ระดับตำแหน่ง', 'Position Level'), tip: p('Position Level', 'Position Level · ระดับตำแหน่ง') }, plan: { head: p('แผนการเติมอัตรา', 'Fulfillment Plan'), tip: p('แผนการเติมอัตรา (Fulfillment Plan)', 'Fulfillment Plan · แผนการเติมอัตรา') },
    status: { head: p('สถานะ', 'Status'), tip: p('สถานะความคืบหน้า (Progress Status)', 'Progress Status · สถานะความคืบหน้า') }, recruiter: { head: p('ผู้รับผิดชอบ', 'Recruiter'), tip: p('Recruiter', 'Recruiter · ผู้รับผิดชอบ') },
    sortBy: (t: string) => p(`เรียงตาม ${t}`, `Sort by ${t}`), listLabel: p('รายการตำแหน่ง', 'Vacancy list'),
  },
  units: { item: p('รายการ', 'records'), person: p('คน', 'people'), day: p('วัน', 'days'), group: p('กลุ่ม', 'groups'), percent: p('%', '%') },
  /** Dashboard pages (C3a: Overview, Pipeline, Aging and Workload are built) */
  dashPages: {
    menu: p('หน้าของแดชบอร์ด', 'Dashboard pages'),
    overview: p('ภาพรวม', 'Overview'), pipeline: p('ความคืบหน้าการสรรหา', 'Pipeline'), drill: p('รายละเอียดตำแหน่งงาน', 'Drill Down'), aging: p('ระยะเวลาตำแหน่งว่าง', 'Aging'), workload: p('ภาระงานสรรหา', 'Workload'), quality: p('คุณภาพข้อมูล', 'Data Quality'),
    soon: p('กำลังพัฒนา', 'Under development'), soonHint: p('หน้านี้จะเปิดให้ใช้ในรุ่นถัดไป', 'This page will open in a later release'),
  },
  filter: {
    group: p('ตัวกรอง', 'Filters'), active: p('ตัวกรองที่ใช้อยู่', 'Active filters'), add: p('เพิ่มตัวกรอง', 'Add filter'), none: p('ยังไม่ได้ใช้ตัวกรอง', 'No filters applied'), clearAll: p('ล้างตัวกรองทั้งหมด', 'Clear all filters'), back: p('กลับไปเลือกหัวข้อ', 'Back to fields'),
    search: p('ค้นหา ตำแหน่ง/แผนก/สาขา', 'Search position / department / store'),
    remove: (t: string) => p(`ลบตัวกรอง ${t}`, `Remove filter ${t}`), added: (t: string) => p(`เพิ่มตัวกรอง ${t}`, `Filter added: ${t}`), changed: (l: string, v: string) => p(`${l} เปลี่ยนเป็น ${v}`, `${l} changed to ${v}`), removed: (t: string) => p(`ลบตัวกรอง ${t}`, `Filter removed: ${t}`), cleared: p('ล้างตัวกรองทั้งหมดแล้ว', 'All filters cleared'),
    openYes: p('ว่าง', 'Vacant'), openNo: p('ไม่ว่าง', 'Not vacant'),
    fields: { open: p('สถานะตำแหน่ง', 'Position state'), store: p('สาขา', 'Store'), plan: p('แผนการเติมอัตรา', 'Fulfillment Plan'), status: p('สถานะความคืบหน้า', 'Progress Status'), recruiter: p('Recruiter', 'Recruiter'), level: p('Position Level', 'Position Level'), region: p('Region', 'Region') },
    names: { q: p('คำค้น', 'Search'), status: p('สถานะ', 'Status'), department: p('แผนก', 'Department'), aging: p('Aging', 'Aging'), group: p('กลุ่ม', 'Group'), cycle: p('รอบ', 'Cycle'), open: p('สถานะตำแหน่ง', 'Position state'), store: p('สาขา', 'Store') },
    chips: {
      department: (v: string) => p(`แผนก ${v}`, `Department ${v}`), aging: (v: string) => p(`Aging ${v}`, `Aging ${v}`), agingNone: p('Aging ยังไม่เริ่มสรรหา', 'Aging: recruiting not started'), agingDays: (v: string) => p(`Aging ${v} วัน`, `Aging ${v} days`),
      groupExternal: p('External Recruit', 'External Recruit'), groupInternal: p('Internal', 'Internal'), cycleOpen: p('รอบที่ยังไม่ปิด', 'Open cycle'),
    },
  },
  /** TA quick filters */
  quick: { group: p('รายการที่ต้องดำเนินการ', 'Needs action'), noRecruiter: p('ยังไม่มี Recruiter', 'No Recruiter'), countOf: (label: string, n: number) => p(`${label} ${n.toLocaleString('th-TH')}`, `${label} ${n.toLocaleString('en-US')}`), hint: p('จำนวนนับตามตัวกรองอื่นที่ใช้อยู่ (ไม่รวมตัวกรองของชิปนี้)', 'Counted under the other filters in use (not this chip\'s own filter)') },
  titles: { newPosition: p('เพิ่มตำแหน่งใหม่', 'Add a new position'), reportVacancy: p('แจ้งตำแหน่งว่าง', 'Report a vacancy'), reopen: p('เปิดหาทดแทน', 'Reopen for replacement'), reportDone: p('แจ้งตำแหน่งว่างเรียบร้อยแล้ว', 'Vacancy reported'), reopenDone: p('เปิดหาทดแทนเรียบร้อยแล้ว', 'Reopened for replacement') },
  confirm: {
    report: (pos: string, store: string) => p(`ยืนยันแจ้งตำแหน่งว่าง ${pos} สาขา ${store}? ตำแหน่งจะถูกนับเป็นตำแหน่งว่างและส่งให้ทีมสรรหาทันที`, `Report ${pos} at store ${store} as vacant? It will count as an open position and go to the recruitment team right away.`),
    reportOk: p('ยืนยันแจ้งตำแหน่งว่าง', 'Confirm report'), reopenMsg: p('ยืนยันเปิดหาทดแทนตำแหน่งนี้? ตำแหน่งจะกลับมาเป็นตำแหน่งว่างและเริ่มรอบสรรหาใหม่', 'Reopen this position for replacement? It becomes vacant again and a new recruiting cycle starts.'),
    reopenOk: p('ยืนยันเปิดหาทดแทน', 'Confirm reopen'), cancel: p('ยกเลิก', 'Cancel'),
    unsavedTitle: p('มีข้อมูลที่ยังไม่ได้บันทึก', 'Unsaved changes'), unsavedMsg: p('ต้องการปิดโดยทิ้งข้อมูลที่แก้ไขไว้หรือไม่?', 'Close and discard your edits?'), discard: p('ทิ้งข้อมูล', 'Discard'), keepEditing: p('กลับไปแก้ไข', 'Keep editing'),
  },
  /** ยกเลิกการแจ้ง: void a cycle that HR reported by mistake (nothing is deleted) */
  voidCycle: {
    button: p('ยกเลิกการแจ้ง', 'Cancel report'), title: p('ยกเลิกการแจ้งตำแหน่งงานว่าง?', 'Cancel this vacancy report?'),
    message: p('ใช้เมื่อแจ้งผิด ตำแหน่งจะกลับเป็นสถานะก่อนแจ้ง และระบบจะบันทึกว่าสาขาใดเป็นผู้ยกเลิก', 'Use this when the report was a mistake. The position returns to its state before the report and the system records who cancelled it.'),
    taStarted: p('TA เริ่มดำเนินการแล้ว', 'TA has already started working on it'), noteLabel: p('หมายเหตุ (ไม่บังคับ)', 'Note (optional)'), confirm: p('ยืนยันยกเลิกการแจ้ง', 'Confirm cancellation'), done: p('ยกเลิกการแจ้งแล้ว', 'Report cancelled'),
    failed: p('ยกเลิกการแจ้งไม่สำเร็จ', 'Could not cancel the report'), badge: p('ยกเลิกการแจ้ง', 'Report cancelled'), by: (n: string) => p(`โดย ${n}`, `by ${n}`),
  },
  dash: {
    voidTitle: p('ยกเลิกการแจ้งตามสาขา (90 วัน)', 'Cancelled reports by store (90 days)'), voidEmpty: p('ยังไม่มีการยกเลิกการแจ้งใน 90 วันที่ผ่านมา', 'No reports were cancelled in the last 90 days'), voidHint: p('คลิกสาขาเพื่อดูรายการ', 'Click a store to filter'),
    voidColStore: p('สาขา', 'Store'), voidColCount: p('จำนวน (รายการ)', 'Count (records)'), voidColPos: p('ตำแหน่ง', 'Position'), voidColBy: p('ผู้ยกเลิก', 'Cancelled by'), voidColAt: p('เวลา', 'Time'), voidColNote: p('หมายเหตุ', 'Note'), voidAll: p('ทุกสาขา', 'All stores'), voidLatest: p('รายการล่าสุด', 'Latest'),
    total: p('ตำแหน่งในระบบ (รายการ)', 'Positions in the system (records)'),
    open: p('ตำแหน่งที่ยังเปิดอยู่ (รายการ)', 'Open positions (records)'),
    openHcHint: p('1 รายการอาจมีมากกว่า 1 คน ตัวเลข 2 การ์ดนี้จึงไม่จำเป็นต้องเท่ากัน', 'One record can cover more than one person, so these two cards need not match'),
    dq: (n: number) => p(`รายการข้อมูลไม่ครบ (${n} รายการ)`, `Records with incomplete data (${n})`),
    timeToFill: p('Time to Fill เฉลี่ย (วัน)', 'Average Time to Fill (days)'),
    budgetHc: p('อัตรา Budget (คน) · Section Manager ขึ้นไป', 'Budget HC (people) · Section Manager and above'),
    openHc: p('จำนวนอัตราว่าง (คน) · Open Vacancy HC', 'Open Vacancy HC (people)'),
    noBudgetHc: (n: number) => p(`ไม่มี Budget ${n} คน`, `${n} HC without a Budget`),
    noRegion: p('ไม่ระบุ Region', 'No Region'),
    noBudgetTitle: p('ตำแหน่งที่ไม่มี Budget', 'Positions without a Budget'),
    noBudgetEmpty: p('ทุกตำแหน่งมี Budget รองรับแล้ว', 'Every position is covered by a Budget'),
    rate: p('Vacancy Rate · อัตราว่างเทียบ Budget', 'Vacancy Rate · open HC vs Budget'),
    overBudget: p('กลุ่มที่อัตราว่างเกิน Budget', 'Groups with open HC above Budget'),
    byLevel: p('อัตราว่างเทียบกับ Budget แยกตามระดับตำแหน่ง (คลิกเพื่อดูรายการ)', 'Open HC vs Budget by position level (click to see the list)'),
    colLevel: p('ระดับตำแหน่ง', 'Position Level'), colBudget: p('อัตรา Budget (คน)', 'Budget HC (people)'), colOpenHc: p('อัตราว่าง (คน)', 'Open HC (people)'), colRate: p('อัตราว่าง (%)', 'Vacancy Rate (%)'),
    noBudgetOfLevel: (n: number) => p(` (ไม่มี Budget ${n} คน)`, ` (${n} HC without a Budget)`),
    noBudgetCard: (groups: number, hc: number) => p(`ตำแหน่งที่ไม่มี Budget · ${groups} รายการ · อัตราว่าง ${hc} คน`, `Positions without a Budget · ${groups} records · ${hc} open HC`),
    colStore: p('สาขา', 'Store'), colDept: p('แผนก', 'Department'), colOpenHcShort: p('อัตราว่าง (คน)', 'Open HC (people)'), colAllPositions: p('ตำแหน่งทั้งหมด (รายการ)', 'All positions (records)'),
    aging: p('ระยะเวลาที่เปิดสรรหา (วัน) · รายการที่ยังไม่ปิด', 'Days since recruiting started · records still open'),
    notStarted: p('ยังไม่เริ่มสรรหา', 'Recruiting not started'),
    pipeline: p('Pipeline (TA) · External Recruit ที่ยังไม่ปิด (รายการ)', 'Pipeline (TA) · open External Recruit (records)'),
    internal: p('Internal (Promote / Transfer) (รายการ)', 'Internal (Promote / Transfer) (records)'),
    byRegion: p('ตำแหน่งตาม Region (รายการ)', 'Positions by Region (records)'),
    byPlan: p('สรุปตามแผนการเติมอัตรา (รายการ · ที่ยังเปิดอยู่ + ไม่ว่าง)', 'By Fulfillment Plan (records · open + not vacant)'),
    asOf: (t: string) => p(`ข้อมูล ณ ${t}`, `Data as of ${t}`),
    /** card states */
    cardEmpty: p('ไม่พบข้อมูล', 'No data found'), cardError: p('โหลดไม่สำเร็จ', 'Could not load'), indicative: p('ใช้อ้างอิงเบื้องต้น', 'Indicative only'),
    /** what the percentage is made of (unit of the numerator and the denominator) */
    dqUnit: p('หน่วย: รายการ ÷ รายการ', 'Unit: records ÷ records'), rateUnit: p('หน่วย: คน ÷ คน (ไม่ใช่รายการ)', 'Unit: people ÷ people (not records)'),
    /** open positions by Fulfillment Plan */
    planTitle: p('ตำแหน่งที่ยังเปิดอยู่ แยกตามแผนการเติมอัตรา (รายการ)', 'Open positions by Fulfillment Plan (records)'),
    planSum: (n: number) => p(`รวม ${n} รายการ = ตำแหน่งที่ยังเปิดอยู่`, `Total ${n} records = open positions`),
    planClosed: (n: number) => p(`ตำแหน่งที่ปิดแล้ว ${n} รายการ แยกต่างหาก ไม่รวมในยอดที่ยังเปิดอยู่`, `${n} closed records, kept apart: not part of the open total`),
    planClosedLabel: p('ตำแหน่งที่ปิดแล้ว (ไม่รวมในยอดเปิด)', 'Closed positions (not in the open total)'),
    planMismatch: (sum: number, open: number) => p(`ผลรวมแผน ${sum} ไม่เท่ากับตำแหน่งที่ยังเปิดอยู่ ${open} กรุณาตรวจแผนการเติมอัตราที่ไม่อยู่ในรายการ`, `Plan total ${sum} differs from open positions ${open}. Check plans that are not in the lookup list`),
    planBar: p('สัดส่วนแผนการเติมอัตราของตำแหน่งที่ยังเปิดอยู่', 'Share of each Fulfillment Plan among open positions'),
    loadError: p('โหลด Dashboard ไม่สำเร็จ กรุณาลองใหม่', 'Could not load the Dashboard. Please try again'),
    /** C2b: filter bar (Region / Store / Department are sent to /api/kpi and /api/budget/summary) */
    fbar: {
      group: p('ตัวกรอง Dashboard', 'Dashboard filters'), show: (n: number) => p(n ? `ตัวกรอง (${n})` : 'ตัวกรอง', n ? `Filters (${n})` : 'Filters'), hide: p('ซ่อนตัวกรอง', 'Hide filters'),
      region: p('Region', 'Region'), store: p('สาขา', 'Store'), department: p('แผนก', 'Department'), noRegion: p('ไม่ระบุ Region', 'No Region'),
      empty: p('ไม่มีข้อมูลตามตัวกรองที่เลือก', 'No data for the selected filters'), emptyHint: p('ลองเปลี่ยนหรือล้างตัวกรอง', 'Try changing or clearing the filters'),
      scopeNote: p('ตัวเลือกแสดงเฉพาะข้อมูลในขอบเขตของคุณ', 'Options show only data inside your scope'),
      loadingOptions: p('กำลังโหลดตัวเลือกตัวกรอง…', 'Loading filter options…'),
      unsupported: p('รายการนี้ยังไม่รองรับตัวกรอง', 'This item does not support filters yet'),
    },
    /** C2b: Time to Fill by plan group (indicative only: no target, no pass / fail) */
    ttfGroups: {
      title: p('Time to Fill แยกกลุ่มแผน (วัน)', 'Time to Fill by plan group (days)'), external: p('External Recruit', 'External Recruit'), internal: p('Internal (Promote + Transfer)', 'Internal (Promote + Transfer)'),
      cycles: (n: number) => p(`${n} รอบที่ปิดแล้ว`, `${n} closed cycles`), none: p('ยังไม่มีรอบที่ปิด', 'No closed cycle yet'),
      note: p('Hold และตำแหน่งที่ยังไม่ระบุแผนไม่รวมใน 2 กลุ่มนี้ จึงอาจน้อยกว่าค่าเฉลี่ยรวม', 'Hold and positions without a plan are not in these two groups, so they can add up to less than the overall average'),
    },
    /** C3b: Drill Down page (a flat table of /api/vacancies with the Dashboard filters) and the Workload table */
    drill: {
      view: p('มุมมองตำแหน่ง', 'Position view'), openOnly: p('เฉพาะที่ยังเปิด', 'Open only'), all: p('ทั้งหมด (เปิด + ปิดแล้ว)', 'All (open + closed)'),
      count: (n: number) => p(`${n.toLocaleString('th-TH')} รายการ`, `${n.toLocaleString('en-US')} records`),
      truncated: (shown: number, total: number) => p(`แสดง ${shown.toLocaleString('th-TH')} จาก ${total.toLocaleString('th-TH')} รายการ การเรียงลำดับมีผลเฉพาะรายการที่แสดงอยู่ กรุณาปรับตัวกรองเพื่อจำกัดขอบเขตข้อมูล`, `Showing ${shown.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} records. Sorting applies only to the loaded records. Refine your filters to narrow the results.`),
      empty: p('ไม่มีตำแหน่งตามตัวกรองที่เลือก', 'No positions for the selected filters'),
      loadError: p('โหลดรายการตำแหน่งไม่สำเร็จ กรุณาลองใหม่', 'Could not load the positions. Please try again'),
    },
    /** C3c: Data Quality page (KPI cards from /api/kpi + a table of the positions behind dq_rows from /api/vacancies?open=1) */
    quality: {
      title: p('คุณภาพข้อมูล', 'Data Quality'),
      cardCount: p('ตำแหน่งที่พบปัญหาข้อมูล', 'Positions with data issues'), cardRate: p('อัตราตำแหน่งที่พบปัญหาข้อมูล', 'Data issue rate'),
      basis: p('คำนวณจากตำแหน่งทั้งหมดภายใต้ขอบเขตและตัวกรองที่เลือก รวมตำแหน่งที่ปิดแล้ว', 'Calculated across all positions within the selected scope, including closed positions.'),
      table: p('รายการที่ต้องตรวจสอบ', 'Positions requiring attention'), colIssues: p('ปัญหาข้อมูล', 'Data issues'),
      otherIssue: p('ปัญหาข้อมูลอื่น', 'Other data issue'),
      breakdownTitle: p('แยกตามประเภทปัญหา', 'Breakdown by issue type'), breakdownNote: p('ยังไม่มีการแยกตามประเภทปัญหา', 'A breakdown by issue type is not available yet'),
      positive: p('ไม่พบตำแหน่งที่มีปัญหาข้อมูลภายใต้ตัวกรองที่เลือก', 'No positions with data issues under the selected filters.'),
      noPositions: p('ไม่มีตำแหน่งภายใต้ตัวกรองที่เลือก จึงยังไม่มีข้อมูลให้ตรวจสอบ', 'There are no positions under the selected filters, so there is nothing to assess.'),
      /** the sentence every truncated / incomplete warning carries: the table is sorted on the loaded records only */
      sortNote: p('การเรียงลำดับมีผลเฉพาะรายการที่แสดงอยู่', 'Sorting applies only to the loaded records.'),
      truncated: (shown: number, total: number) => p(`แสดง ${shown.toLocaleString('th-TH')} จาก ${total.toLocaleString('th-TH')} ตำแหน่งที่พบปัญหาข้อมูล รายการต้นทางมีจำนวนจำกัด การเรียงลำดับมีผลเฉพาะรายการที่แสดงอยู่ กรุณาปรับตัวกรองเพื่อจำกัดขอบเขตข้อมูล`, `Showing ${shown.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} positions with data issues. The source list is limited. Sorting applies only to the loaded records. Refine your filters to narrow the results.`),
      /** truncated, but the counts cannot be compared (loaded issue rows exceed the KPI, or both are 0): neutral, never "Showing 0 of 0", never an all-clear */
      incomplete: p('รายการอาจไม่ครบ เนื่องจากรายการต้นทางมีจำนวนจำกัด การเรียงลำดับมีผลเฉพาะรายการที่แสดงอยู่ กรุณาปรับตัวกรองเพื่อจำกัดขอบเขตข้อมูล', 'The list may be incomplete because the source list is limited. Sorting applies only to the loaded records. Refine your filters to narrow the results.'),
      /** the summary has no usable total / dq_rows (for example a store outside the user's scope): nothing can be confirmed */
      insufficient: p('ข้อมูลสรุปของขอบเขตที่เลือกไม่ครบ จึงยืนยันไม่ได้ว่ารายการครบถ้วน กรุณากดรีเฟรชหรือปรับตัวกรอง', 'The summary figures are not available for the selected scope, so the list cannot be confirmed as complete. Use Refresh or adjust the filters.'),
      mismatch: p('จำนวนในตารางอาจไม่ตรงกับตัวเลขสรุปด้านบน ข้อมูลอาจเปลี่ยนระหว่างการโหลด หรือรายการอาจไม่ครบ กรุณากดรีเฟรชเพื่อโหลดใหม่', 'The table may not match the summary figures above. The data may have changed while loading, or the list may be incomplete. Use Refresh to reload.'),
      loading: p('กำลังโหลดรายการที่ต้องตรวจสอบ', 'Loading positions requiring attention'),
      loadError: p('โหลดรายการที่ต้องตรวจสอบไม่สำเร็จ กรุณาลองใหม่', 'Could not load the positions requiring attention. Please try again'),
    },
    workload: {
      colOpen: p('ตำแหน่งที่ยังเปิด (รายการ)', 'Open positions (records)'), colAvg: p('อายุเฉลี่ย (วัน)', 'Average age (days)'), colCycles: p('จำนวนรอบที่ใช้คำนวณ', 'Cycles counted'),
      none: p('ยังไม่มีตำแหน่งที่เริ่มสรรหา', 'No position started yet'), label: p('Workload ตาม Recruiter', 'Workload by Recruiter'),
    },
    drillHint: p('คลิกที่รายการเพื่อดูรายการ →', 'Click an item to see the list →'),
    dqBasis: p('รายการที่ข้อมูลไม่ครบ ÷ ตำแหน่งทั้งหมดในระบบ รวมที่ปิดแล้ว', 'Records with incomplete data ÷ all positions in the system, including closed ones'),
    timeToFillBasis: (n: number) => p(`เฉลี่ยจาก ${n} รอบการสรรหาที่ปิดแล้ว`, `Average of ${n} closed recruiting cycles`),
    rateBasis: p('อัตราว่างที่มี Budget ÷ อัตรา Budget', 'Open HC with a Budget ÷ Budget HC'),
    noStatus: p('ยังไม่ระบุสถานะ', 'No status yet'), noPlan: p('ยังไม่ระบุแผนการเติมอัตรา (ที่ยังเปิดอยู่)', 'No Fulfillment Plan (still open)'), closedPlan: p('ไม่ว่าง (ปิดแล้ว)', 'Not vacant (closed)'), noRecruiterBar: p('ยังไม่มี Recruiter', 'No Recruiter'),
    internalKeys: { 'In Progress': p('อยู่ระหว่างดำเนินการ', 'In Progress'), 'Done (รอมีผล)': p('เสร็จสิ้น (รอมีผล)', 'Done (pending effective date)'), Done: p('เสร็จสิ้น', 'Done') },
  },
  list: {
    truncated: (shown: number, total: number) => p(`แสดง ${shown.toLocaleString('th-TH')} จาก ${total.toLocaleString('th-TH')} รายการ — ข้อมูลเกินขีดจำกัดของหน้ารายการ กรุณาเพิ่มตัวกรอง (เช่น สาขา แผนก) เพื่อดูครบ`, `Showing ${shown.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} records: the list limit was reached. Add filters (for example store or department) to see everything.`),
    count: (open: number, total: number) => p(`ว่าง ${open} · ทั้งหมด ${total} ตำแหน่ง`, `${open} vacant · ${total} positions in total`),
    filtering: (shown: number, total: number, names: string) => p(`แสดง ${shown} จาก ${total} ตำแหน่ง · กำลังกรอง ${names}`, `Showing ${shown} of ${total} positions · filtering by ${names}`),
    rows: (n: number) => p(`${n} รายการ`, `${n} records`),
    stale: p('มีคนแก้ตำแหน่งนี้ไปก่อนแล้ว โหลดค่าล่าสุดให้แล้ว กรุณาลองอีกครั้ง', 'Someone changed this position first. The latest values are loaded; please try again.'),
    staleDrawer: p('มีคนแก้ตำแหน่งนี้ไปก่อนแล้ว — โหลดค่าล่าสุดให้แล้ว กรุณาตรวจและกดบันทึกอีกครั้ง', 'Someone changed this position first. The latest values are loaded; please check and save again.'),
    staleReopen: p('มีคนแก้ตำแหน่งนี้ไปก่อนแล้ว โหลดค่าล่าสุดให้แล้ว', 'Someone changed this position first. The latest values are loaded.'),
    saving: p('กำลังบันทึก…', 'Saving…'), saved: p('บันทึกเรียบร้อยแล้ว', 'Saved'), exported: p('Export Excel เรียบร้อยแล้ว', 'Excel export done'), loadError: p('โหลดรายการไม่สำเร็จ กรุณาลองใหม่', 'Could not load the list. Please try again'), empty: p('ยังไม่มีตำแหน่งในขอบเขตของคุณ', 'There are no positions in your scope yet'),
    closedNoEdit: p('ตำแหน่งนี้ปิดแล้ว แก้ไขไม่ได้ — ใช้ "แจ้งตำแหน่งว่าง" เพื่อเปิดรอบใหม่', 'This position is closed and cannot be edited. Use "Report a vacancy" to open a new cycle.'),
    budgetOnlyHint: p('เพิ่มเฉพาะ Budget — ตำแหน่งจะแสดงเป็น "ไม่ว่าง" จนกว่าจะแจ้งตำแหน่งว่าง', 'Budget only: the position shows as "Not vacant" until a vacancy is reported'),
    filledBadge: (have: number, budget: number) => p(`ไม่ว่าง · มีคน ${have}/${budget}`, `Not vacant · ${have}/${budget} filled`), openTitle: p('เลือกสาขาก่อน', 'Choose a store first'), storeLine: (c: string, n?: string) => p(`สาขา ${c}${n ? ` ${n}` : ''}`, `Store ${c}${n ? ` ${n}` : ''}`),
    addPosition: p('+ เพิ่มตำแหน่ง', '+ Add position'), exportExcel: p('Export Excel', 'Export Excel'), report: p('แจ้งตำแหน่งว่าง', 'Report a vacancy'), historyFail: p('เปิดประวัติตำแหน่งไม่ได้', 'Could not open the position history'),
    startFrom: (d: string) => p(` · เริ่มสรรหา ${d}`, ` · recruiting from ${d}`), planChanged: p('เปลี่ยนแผนการเติมอัตราแล้ว ระบบตั้งสถานะเริ่มต้นให้ตามแผนใหม่', 'Plan changed: the default status of the new plan was set'),
    effective: (d: string) => p(`มีผล ${d}`, `effective ${d}`), unlistedOpt: (n: string) => p(`${n} (ไม่อยู่ในรายชื่อ)`, `${n} (not in the list)`),
  },
  /** TA / HR note dialog (Hold plan, Promote / Transfer Done) */
  note: {
    needNote: p('กรุณากรอก Note/Comment', 'Please write a Note / Comment'), needDate: p('กรุณาระบุวันที่มีผล', 'Please enter the effective date'), dateLabel: p('วันที่มีผล (จำเป็น)', 'Effective date (required)'),
    dateHint: p('ก่อนถึงวันที่มีผล ตำแหน่งยังนับเป็นตำแหน่งว่าง · วันนี้หรือย้อนหลังจะปิดทันที', 'Until the effective date the position still counts as vacant. Today or an earlier date closes it at once.'),
    bodyLabel: p('Note / Comment (จำเป็น)', 'Note / Comment (required)'),
    holdTitle: p('เปลี่ยนแผนการเติมอัตราเป็น Hold', 'Change the plan to Hold'), holdMsg: p('กรุณาระบุเหตุผลที่ชะลอการเติมอัตรา (Note/Comment จำเป็น)', 'Please give the reason for holding the vacancy (a Note / Comment is required)'), holdOk: p('บันทึก Hold', 'Save Hold'),
    holdPlanTitle: p('แผนการเติมอัตรา Hold', 'Fulfillment Plan: Hold'),
    doneTitle: (s: string) => p(`เปลี่ยนสถานะเป็น ${s}`, `Change status to ${s}`), doneMsg: p('ระบุวันที่มีผลและ Note/Comment', 'Enter the effective date and a Note / Comment'), doneOk: (s: string) => p(`บันทึก ${s}`, `Save ${s}`),
    add: p('เพิ่ม Note', 'Add Note'), placeholder: p('เพิ่ม Note (ระบบบันทึกชื่อผู้เขียนและเวลา)', 'Add a Note (the author and time are recorded)'),
  },
  /** form for opening a position */
  form: {
    reason: p('สาเหตุที่ว่าง (จำเป็น)', 'Reason for the vacancy (required)'), reasonOther: p('ระบุสาเหตุ', 'Describe the reason'),
    effective: p('วันที่มีผลของพนักงาน (จำเป็น)', 'Employee effective date (required)'),
    effectiveHelp: p('วันที่พนักงานคนเดิมพ้นตำแหน่ง ย้าย หรือโอนมีผลจริง', 'The date the current employee actually leaves, moves or transfers out of the position'),
    start: p('วันที่ต้องการให้เริ่มสรรหา (จำเป็น)', 'Requested recruiting start date (required)'),
    startHelp: p('วันที่อยากให้ TA เริ่มสรรหา อาจเร็วกว่าวันที่มีผลเพื่อหาคนล่วงหน้า', 'The date you want TA to start recruiting; it can be earlier than the effective date so someone is found in advance'),
    problems: { reason: p('กรุณาเลือกสาเหตุที่ว่าง', 'Please choose the reason for the vacancy'), effective: p('กรุณาระบุวันที่มีผลของพนักงาน', 'Please enter the employee effective date'), start: p('กรุณาระบุวันที่ต้องการให้เริ่มสรรหา', 'Please enter the requested recruiting start date'), reasonOther: p('สาเหตุที่ว่าง (อื่นๆ)', 'Reason (Other)'), budgetHc: p('Budget HC ต้องเป็นจำนวนเต็มตั้งแต่ 1', 'Budget HC must be a whole number, 1 or more'), pickOne: p('เลือกอย่างน้อย 1 อย่าง: สร้าง Vacancy หรือ เพิ่มเข้า Budget', 'Choose at least one: create a Vacancy or add to the Budget') },
    openInfo: p('ข้อมูลการเปิดตำแหน่ง', 'Opening details'), store: p('สาขา', 'Store'), department: p('แผนก', 'Department'), departmentHint: p(' · เลือกจาก Budget ของสาขา หรือพิมพ์ค่าอื่น', ' · pick from the store Budget or type another'), level: p('ระดับตำแหน่ง', 'Position Level'), title: p('ชื่อตำแหน่ง', 'Position title'),
    makeVacancy: p('สร้าง Vacancy (แจ้งตำแหน่งว่าง)', 'Create a Vacancy (report as vacant)'), addBudget: p('เพิ่มเข้า Budget ด้วย', 'Also add to the Budget'), budgetHc: p('Budget HC (เพิ่ม)', 'Budget HC (to add)'),
    noBudgetHint: p('ตำแหน่งนี้จะแสดงเป็น "ไม่มี Budget" ถ้าไม่อยู่ใน Budget', 'The position shows as "No Budget" when it is not in the Budget'),
    hadClosed: p('กลุ่มนี้เคยมีตำแหน่งที่ปิดแล้ว — ระบบจะเปิดรอบใหม่ของ Vacancy เดิม (เก็บประวัติรอบก่อนไว้)', 'This group had a closed position: a new cycle of the same Vacancy is opened (earlier cycles are kept)'),
  },
  /** what the person sees right after reporting a vacancy */
  reported: {
    title: p('แจ้งตำแหน่งว่างเรียบร้อยแล้ว', 'Vacancy reported'), summary: p('สรุปที่บันทึก', 'What was saved'),
    store: p('สาขา', 'Store'), position: p('ตำแหน่ง', 'Position'), hc: p('จำนวน', 'Headcount'), hcValue: (n: number) => p(`${n} คน`, `${n} ${n === 1 ? 'person' : 'people'}`), effective: p('วันที่มีผลของพนักงาน', 'Employee effective date'), start: p('วันที่ต้องการให้เริ่มสรรหา', 'Requested recruiting start'), plan: p('แผนการเติมอัตรา', 'Fulfillment Plan'), planNone: p('ยังไม่ระบุ (TA จะกำหนด)', 'Not set yet (TA will set it)'), reason: p('สาเหตุที่ว่าง', 'Reason'),
    nextTitle: p('ขั้นตอนต่อไป', 'What happens next'), next: p('TA จะรับเรื่องและเริ่มสรรหา คุณดูความคืบหน้าได้ในรายการตำแหน่ง', 'TA will pick this up and start recruiting. You can follow the progress in the vacancy list.'),
    undoTitle: p('แจ้งผิด?', 'Reported by mistake?'), undo: p('เปิดตำแหน่งนี้ในรายการ แล้วกดปุ่ม "ยกเลิกการแจ้ง" ระบบจะคืนตำแหน่งกลับเป็นก่อนแจ้ง (ไม่ลบข้อมูล)', 'Open this position in the list and press "Cancel report". The position goes back to how it was before the report (nothing is deleted).'),
    done: p('เสร็จสิ้น', 'Done'),
  },
  /** drawer */
  drawer: {
    open: p('ว่าง', 'Vacant'), closed: p('ไม่ว่าง (ปิดแล้ว)', 'Not vacant (closed)'), statusAuto: p('สถานะ (ตั้งอัตโนมัติ)', 'Status (set automatically)'), statusInternal: p('สถานะ Promote/Transfer', 'Promote / Transfer status'),
    changedLast: (at: string, by: string) => p(`เปลี่ยนล่าสุด ${at} โดย ${by}`, `Last changed ${at} by ${by}`), neverChanged: p('ยังไม่เคยบันทึกการเปลี่ยนสถานะ', 'No status change recorded yet'),
    noStatusPlan: p('แผนการเติมอัตรานี้ไม่มีสถานะ', 'This plan has no status'), holdAuto: p('ตั้งอัตโนมัติเมื่อเลือกแผนการเติมอัตรา Hold', 'Set automatically when the plan is Hold'), defaultAfterSave: p('ระบบตั้งสถานะเริ่มต้นตาม แผนการเติมอัตรา เมื่อบันทึก', 'The default status of the plan is set when you save'), externalByTa: p('สถานะ External จัดการโดย TA / ADMIN', 'External status is managed by TA / ADMIN'),
    startDate: p('วันเริ่มงาน', 'Start date'), startDateLine: p('วันเริ่มงาน:', 'Start date:'), internalStatus: p('สถานะ Promote/Transfer', 'Promote / Transfer status'),
    reopenRound: (n: number) => p(`เปิดหาทดแทน (รอบที่ ${n})`, `Reopen for replacement (cycle ${n})`), reopenNote: p('ระบบจะล้างแผนการเติมอัตรา / สถานะ / Recruiter (Recruiter เติมจาก Default Owner ของแผนก) และเริ่มรอบใหม่ ประวัติรอบเดิมยังอยู่', 'The plan, status and Recruiter are cleared (Recruiter is filled from the department\'s Default Owner) and a new cycle starts. Earlier cycles are kept.'),
    budgetOf: (c: string) => p(`Budget vs Vacancy ของสาขา ${c} (แผนก × Level)`, `Budget vs Vacancy of store ${c} (department × level)`), colDept: p('Department', 'Department'), colLevel: p('Level', 'Level'), colBudget: p('Budget (คน)', 'Budget (people)'), colOpen: p('อัตราว่าง (คน)', 'Open HC (people)'), colRate: p('อัตราว่าง (%)', 'Vacancy Rate (%)'), noBudget: p('ไม่มี Budget', 'No Budget'), over: p('เกิน', 'Over'),
    openInfoTitle: p('ข้อมูลการเปิดตำแหน่ง', 'Opening details'), cycleN: (n: number) => p(`รอบที่ ${n}`, `Cycle ${n}`), current: p(' (ปัจจุบัน)', ' (current)'),
    cyclesTitle: p('รอบการสรรหา', 'Recruiting cycles'), cCycle: p('รอบ', 'Cycle'), cOpened: p('เปิดรอบ', 'Opened'), cStarted: p('เริ่มสรรหา', 'Recruiting started'), cClosed: p('ปิด', 'Closed'), cDays: p('วัน', 'Days'),
    notesTitle: p('Note / Comment', 'Notes / Comments'), historyTitle: p('ประวัติการแก้ไข', 'Change history'), beforeVoid: (v: string) => p(` (ก่อนยกเลิก: ${v})`, ` (before cancellation: ${v})`),
    infoLine: { other: (n: string) => p(`อื่นๆ: ${n}`, `Other: ${n}`), effective: p('มีผล', 'effective'), start: p('เริ่มสรรหา', 'recruiting from') },
    doneBadge: (d: string) => p(`มีผล ${d}`, `effective ${d}`), setBy: (n: string) => p(`ตั้งโดย ${n}`, `set by ${n}`),
  },
  /** audit log wording (action / field) */
  audit: {
    actions: { CREATE: p('สร้างตำแหน่ง', 'Created'), UPDATE: p('แก้ไข', 'Updated'), CONFIRM: p('ยืนยันข้อมูลสาขา', 'Store data confirmed'), REOPEN: p('เปิดหาทดแทน', 'Reopened'), VOID: p('ยกเลิกการแจ้ง', 'Report cancelled') },
    fields: {
      vacancy_info: p('ข้อมูลการเปิดตำแหน่ง', 'Opening details'), recruitment_status: p('สถานะความคืบหน้า', 'Progress Status'), effective_date: p('วันที่มีผล', 'Effective date'), fulfillment_plan: p('แผนการเติมอัตรา', 'Fulfillment Plan'), internal_status: p('สถานะ Promote/Transfer', 'Promote / Transfer status'), recruiter: p('Recruiter', 'Recruiter'),
      start_date: p('วันเริ่มงาน', 'Start date'), headcount: p('จำนวน (HC)', 'Headcount (HC)'), department: p('แผนก', 'Department'), level: p('Position Level', 'Position Level'), position_title: p('ตำแหน่ง', 'Position'), store: p('สาขา', 'Store'), cycle: p('รอบการสรรหา', 'Recruiting cycle'),
      vacancy_confirmed: p('ยืนยัน Vacancy (เดิม)', 'Vacancy confirmed (legacy)'), current_coverage: p('Coverage ปัจจุบัน (เดิม)', 'Current coverage (legacy)'), internal_decision_date: p('วันที่ตัดสินใจ (เดิม)', 'Decision date (legacy)'),
      external_required: p('ต้องสรรหาภายนอก (เดิม)', 'External hire needed (legacy)'), offer_date: p('วันที่เสนอ Offer (เดิม)', 'Offer date (legacy)'), hr_remark: p('หมายเหตุ HR (เดิม)', 'HR remark (legacy)'), recruit_remark: p('หมายเหตุ TA (เดิม)', 'TA remark (legacy)'),
      hiring_priority: p('ความเร่งด่วน (เดิม)', 'Hiring priority (legacy)'),
    } as Record<string, Bi>,
  },
  /** why a record is flagged (code from the API's data-quality rules; the API text is Thai only) */
  dq: { HEADCOUNT: p('Headcount ต้องมากกว่า 0', 'Headcount must be above 0'), NO_PLAN: p('ยังไม่ระบุแผนการเติมอัตรา', 'No Fulfillment Plan yet'), INT_STATUS: p('Internal plan ต้องระบุสถานะ Promote/Transfer', 'An Internal plan needs a Promote / Transfer status'), EXT_STATUS: p('External Recruit ต้องระบุสถานะ', 'External Recruit needs a status'), STATUS_MISMATCH: p('สถานะไม่ตรงกับ Plan', 'The status does not match the plan') } as Record<string, Bi>,
  /** vacancy reasons (code from the lookup table) */
  reasons: { Resignation: p('พนักงานลาออก (Resignation)', 'Resignation'), 'Transfer Out': p('โอนย้าย (Transfer Out)', 'Transfer Out'), Promotion: p('ปรับตำแหน่ง/เลื่อนตำแหน่ง (Promotion)', 'Promotion'), Other: p('อื่นๆ (ระบุ)', 'Other (please specify)') } as Record<string, Bi>,
  reasonShort: { Resignation: p('ลาออก', 'Resignation'), 'Transfer Out': p('โอนย้าย', 'Transfer Out'), Promotion: p('เลื่อนตำแหน่ง', 'Promotion'), Other: p('อื่นๆ', 'Other') } as Record<string, Bi>,
  /** Recruiter / Default Owner settings (ADMIN) */
  owners: {
    listTitle: p('รายชื่อ Recruiter', 'Recruiter list'), listHelp: p('ช่อง Recruiter ในรายการ / drawer / Default Owner เลือกได้เฉพาะชื่อที่ใช้งานอยู่ในรายชื่อนี้ · เปลี่ยนชื่อ = อัปเดตทุกตำแหน่งที่ใช้ชื่อนั้นพร้อมบันทึกประวัติ · ลบได้เมื่อไม่มีตำแหน่งใช้ชื่อนั้น (ไม่เช่นนั้นให้ปิดใช้งาน)', 'The Recruiter field in the list, the drawer and Default Owner only offers the active names here. Renaming updates every position that uses the name and is logged. A name can be deleted only when no position uses it; otherwise deactivate it.'),
    newName: p('ชื่อ Recruiter ใหม่', 'New Recruiter name'), newEmail: p('อีเมล (ถ้ามี)', 'Email (optional)'), add: p('+ เพิ่ม', '+ Add'),
    unlistedWarn: (names: string) => p(`มีชื่อในตำแหน่งงานที่ไม่อยู่ในรายชื่อ: ${names} — เพิ่มชื่อเหล่านี้ในรายชื่อ หรือเปลี่ยน Recruiter ของตำแหน่งนั้น`, `Names used on positions but missing from the list: ${names}. Add them to the list or change the Recruiter on those positions.`),
    colName: p('ชื่อ', 'Name'), colEmail: p('อีเมล', 'Email'), colUsage: p('ตำแหน่งที่ใช้', 'Positions'), colOwnerOf: p('Owner ของแผนก', 'Owner of departments'), colState: p('สถานะ', 'Status'),
    usage: (open: number, total: number) => p(`${open} เปิดอยู่ · ${total} ทั้งหมด`, `${open} open · ${total} total`),
    usageTip: p('open = ตำแหน่งที่ยังเปิดอยู่ที่ Recruiter คนนี้ถืออยู่ · total = ตำแหน่งทั้งหมดที่ใช้ชื่อนี้ รวมที่ปิดแล้ว', 'open = positions still open that this Recruiter holds · total = every position using this name, closed ones included'), usageInfo: p('คำอธิบายคอลัมน์', 'What this column means'),
    active: p('ใช้งาน', 'Active'), inactive: p('ปิดใช้งาน', 'Inactive'), edit: p('แก้ไข', 'Edit'), activate: p('เปิดใช้งาน', 'Activate'), deactivate: p('ปิดใช้งาน', 'Deactivate'), delete: p('ลบ', 'Delete'), inUse: p('ยังมีตำแหน่ง/แผนกใช้ชื่อนี้ — ปิดใช้งานแทน', 'Positions or departments still use this name: deactivate it instead'),
    deleteTitle: p('ลบ Recruiter', 'Delete Recruiter'), deleteMsg: (n: string) => p(`ลบ ${n} ออกจากรายชื่อ?`, `Remove ${n} from the list?`),
    added: (n: string) => p(`เพิ่ม ${n} แล้ว`, `${n} added`), renamed: (n: string, k: number) => p(`เปลี่ยนชื่อเป็น ${n} และอัปเดต ${k} ตำแหน่งแล้ว`, `Renamed to ${n}; ${k} positions updated`), saved: p('บันทึกแล้ว', 'Saved'),
    toggled: (on: boolean, n: string) => p(`${on ? 'ปิดใช้งาน' : 'เปิดใช้งาน'} ${n} แล้ว`, `${n} ${on ? 'deactivated' : 'activated'}`), deleted: (n: string) => p(`ลบ ${n} แล้ว`, `${n} deleted`),
    defTitle: p('Default Recruiter (Owner) ตามแผนก', 'Default Recruiter (Owner) by department'), defHelp: p('ตำแหน่งใหม่ของแผนกจะได้ Recruiter นี้อัตโนมัติ และเมื่อบันทึก ระบบจะเติมให้ตำแหน่งที่ยังไม่มี Recruiter (ไม่รวม CLOSED) ตำแหน่งที่มี Recruiter อยู่แล้วจะไม่ถูกทับ เลือก "- ไม่ระบุ -" แล้วบันทึกเพื่อยกเลิก', 'New positions of a department get this Recruiter automatically, and saving fills the open positions that have no Recruiter yet (closed ones excluded). Positions that already have a Recruiter are never overwritten. Choose "- None -" and save to clear it.'),
    colDept: p('Department', 'Department'), colAll: p('ตำแหน่งทั้งหมด', 'All positions'), colUnassigned: p('ยังไม่มี Recruiter', 'Without a Recruiter'), colOwner: p('Default Owner', 'Default Owner'),
    ownerSet: (d: string, r: string, n: number) => p(`${d}: ตั้ง Owner = ${r} และเติม Recruiter ให้ ${n} ตำแหน่งที่ยังว่าง`, `${d}: Owner set to ${r}; Recruiter filled on ${n} open positions`), ownerCleared: (d: string) => p(`${d}: ยกเลิกค่า Default Owner แล้ว`, `${d}: Default Owner cleared`),
    setBy: (n: string) => p(`ตั้งโดย ${n}`, `set by ${n}`),
    // save-all
    filter: p('ค้นหา Department', 'Search department'), filterLabel: p('ค้นหาแผนก', 'Search departments'), noMatch: p('ไม่พบแผนกตามคำค้น', 'No department matches the search'),
    unsaved: (n: number) => p(`${n} รายการที่ยังไม่ได้บันทึก`, `${n} unsaved ${n === 1 ? 'change' : 'changes'}`), noChanges: p('ไม่มีการเปลี่ยนแปลงที่ยังไม่ได้บันทึก', 'No unsaved changes'),
    saveAll: p('บันทึกทั้งหมด', 'Save all changes'), saveRow: p('บันทึก', 'Save'), discardAll: p('ยกเลิกการแก้ไข', 'Discard edits'),
    rowSaving: p('กำลังบันทึก…', 'Saving…'), rowOk: (n: number) => p(`บันทึกแล้ว · เติม ${n} ตำแหน่ง`, `Saved · ${n} positions filled`), rowCleared: p('ยกเลิก Default Owner แล้ว', 'Default Owner cleared'), rowFail: (why: string) => p(`ไม่สำเร็จ: ${why}`, `Failed: ${why}`),
    summary: (ok: number, fail: number) => p(`บันทึกสำเร็จ ${ok} · ไม่สำเร็จ ${fail}`, `Saved ${ok} · failed ${fail}`), failedRows: p('แผนกที่ไม่สำเร็จคงค่าที่แก้ไว้ และไฮไลต์ไว้ แก้แล้วกดบันทึกอีกครั้งได้', 'Departments that failed keep your edits and are highlighted; fix them and save again.'),
  },
  errors: { generic: p('เกิดข้อผิดพลาด กรุณาลองใหม่', 'Something went wrong. Please try again'), unknownScope: p('ไม่ทราบสาขา', 'Unknown store') },
  /** server problems (error_details[] of the API): one message per code, plus the UI name of the field it is about. Never shows the raw code. */
  apiError: {
    generic: p('บันทึกไม่สำเร็จ กรุณาตรวจสอบข้อมูลแล้วลองใหม่', 'Could not complete this. Please check the entries and try again'),
    check: (field: string) => p(`ตรวจสอบ: ${field}`, `Check: ${field}`),
    /** UI name of an API field */
    field: {
      department: p('แผนก', 'Department'), level: p('ระดับตำแหน่ง', 'Position Level'), position_title: p('ชื่อตำแหน่ง', 'Position title'), store_code: p('สาขา', 'Store'),
      headcount: p('จำนวนอัตรา', 'Headcount'), budget_hc: p('Budget HC', 'Budget HC'), create_vacancy: p('สร้าง Vacancy', 'Create a Vacancy'),
      vacancy_reason: p('สาเหตุที่ว่าง', 'Reason for the vacancy'), vacancy_reason_note: p('สาเหตุที่ว่าง (อื่นๆ)', 'Reason (Other)'),
      incumbent_effective_date: p('วันที่มีผลของพนักงาน', 'Employee effective date'), requested_start_date: p('วันที่ต้องการให้เริ่มสรรหา', 'Requested recruiting start date'),
      effective_date: p('วันที่มีผล', 'Effective date'), recruiter: p('Recruiter', 'Recruiter'), note: p('Note', 'Note'),
      fulfillment_plan: p('แผนการเติมอัตรา', 'Fulfillment Plan'), recruitment_status: p('สถานะ', 'Status'),
      display_name: p('ชื่อ Recruiter', 'Recruiter name'), email: p('อีเมล', 'E-mail'),
    },
    /** message of each code; `x` holds the numeric limits / values the API sent. Called with sample arguments by the labels audit. */
    code: {
      validation: () => p('ข้อมูลไม่ถูกต้อง', 'Some entries are not valid'),
      unauthorized: () => p('กรุณาเข้าสู่ระบบอีกครั้ง', 'Please sign in again'),
      forbidden: () => p('คุณไม่มีสิทธิ์ทำรายการนี้', 'You do not have permission to do this'),
      forbidden_store: () => p('ทำรายการได้เฉพาะสาขาของตัวเอง', 'You can only act on your own stores'),
      not_found: () => p('ไม่พบข้อมูลที่ต้องการ', 'The record was not found'),
      row_version_required: () => p('ข้อมูลไม่เป็นปัจจุบัน กรุณาโหลดใหม่', 'This record is out of date. Please reload'),
      conflict: () => p('มีคนแก้ไขข้อมูลนี้ไปแล้ว กรุณาโหลดใหม่', 'Someone else changed this record. Please reload'),
      in_use: (x: Record<string, unknown>) => p(`ยังมีการใช้งานอยู่ (${x.vacancies ?? 0} ตำแหน่ง, ${x.departments ?? 0} แผนก) ลบไม่ได้`, `Still in use (${x.vacancies ?? 0} positions, ${x.departments ?? 0} departments), so it cannot be removed`),
      field_not_allowed: () => p('คุณไม่มีสิทธิ์แก้ไขช่องนี้', 'You are not allowed to edit this field'),
      status_edit_not_allowed: () => p('role ของคุณเปลี่ยนสถานะของแผนกลุ่มนี้ไม่ได้', 'Your role cannot change the status of this kind of plan'),
      field_required: () => p('ต้องกรอกช่องนี้', 'This field is required'),
      reason_required: () => p('กรุณาเลือกสาเหตุที่ว่าง', 'Please choose the reason for the vacancy'),
      not_in_list: () => p('ค่าที่เลือกไม่อยู่ในรายการ', 'The value is not in the list'),
      type_text: () => p('ต้องเป็นข้อความ', 'This must be text'),
      text_too_short: (x: Record<string, unknown>) => p(`ต้องมีอย่างน้อย ${x.min ?? 2} ตัวอักษร`, `Must have at least ${x.min ?? 2} characters`),
      text_few_letters: (x: Record<string, unknown>) => p(`ต้องมีตัวอักษรอย่างน้อย ${x.min ?? 2} ตัว`, `Must have at least ${x.min ?? 2} letters`),
      text_invalid: () => p('ข้อความไม่ถูกต้อง', 'The text is not valid'),
      text_too_long: (x: Record<string, unknown>) => p(`ยาวเกิน ${x.max ?? ''} ตัวอักษร`, `Longer than ${x.max ?? ''} characters`),
      date_invalid: () => p('วันที่ไม่ถูกต้อง (รูปแบบ ปปปป-ดด-วว)', 'The date is not valid (use YYYY-MM-DD)'),
      int_out_of_range: (x: Record<string, unknown>) => p(`ต้องเป็นจำนวนเต็ม ${x.min ?? 1}–${x.max ?? ''}`, `Must be a whole number from ${x.min ?? 1} to ${x.max ?? ''}`),
      pick_one: () => p('เลือกอย่างน้อย 1 อย่าง: สร้าง Vacancy หรือ เพิ่มเข้า Budget', 'Choose at least one: create a Vacancy or add to the Budget'),
      recruiter_unknown: () => p('ชื่อนี้ไม่อยู่ในรายชื่อ Recruiter', 'This name is not in the Recruiter list'),
      invalid_value: () => p('ค่าที่กรอกไม่ถูกต้อง', 'The value is not valid'),
      email_invalid: () => p('รูปแบบอีเมลไม่ถูกต้อง', 'The e-mail format is not valid'),
      name_duplicate: () => p('มีชื่อนี้อยู่แล้ว', 'This name already exists'),
      note_required: () => p('ต้องกรอก Note', 'A Note is required'),
      effective_date_required: () => p('ต้องระบุวันที่มีผล (ปปปป-ดด-วว)', 'The effective date is required (YYYY-MM-DD)'),
      store_not_found: () => p('ไม่พบสาขานี้', 'The store was not found'),
      out_of_budget: () => p('ตำแหน่งนี้ไม่อยู่ใน Budget หรือว่างครบตาม Budget แล้ว กรุณาติดต่อ Admin', 'This position is not in the Budget, or all Budget slots are already vacant. Please contact Admin'),
      cycle_open: () => p('รอบปัจจุบันยังไม่ปิด เปิดหาทดแทนไม่ได้', 'The current cycle is not closed yet, so it cannot be reopened'),
      cycle_closed: () => p('รอบนี้ปิดแล้ว ยกเลิกไม่ได้', 'This cycle is already closed, so it cannot be cancelled'),
      already_voided: () => p('รายงานนี้ถูกยกเลิกไปแล้ว', 'This report was already cancelled'),
      plan_status_auto: () => p('เปลี่ยนแผนแล้วระบบตั้งสถานะเริ่มต้นให้เอง ไม่ต้องส่งสถานะ', 'After a plan change the system sets the default status; do not send a status'),
      plan_closed: () => p('ตำแหน่งนี้ปิดแล้ว เปลี่ยนแผนไม่ได้ ใช้ "เปิดหาทดแทน"', 'This position is closed, so the plan cannot change. Use "Reopen"'),
      status_type: () => p('สถานะต้องเป็นข้อความ', 'The status must be text'),
      status_none_expected: () => p('แผนนี้ไม่มีสถานะ ต้องเว้นว่าง', 'This plan has no status; leave it empty'),
      status_hold_auto: () => p('สถานะ Hold ตั้งอัตโนมัติตามแผน', 'The Hold status is set automatically by the plan'),
      status_not_allowed: () => p('สถานะนี้ไม่ตรงกับแผนการเติมอัตรา', 'This status does not match the Fulfillment Plan'),
      status_required_internal: () => p('แผนภายในต้องมีสถานะ (In Progress / Done)', 'An internal plan needs a status (In Progress / Done)'),
      status_closed: () => p('ตำแหน่งนี้ปิดแล้ว เปลี่ยนสถานะไม่ได้ ใช้ "เปิดหาทดแทน"', 'This position is closed, so the status cannot change. Use "Reopen"'),
    } satisfies Record<ErrorCode, (x: Record<string, unknown>) => Bi>,
  },
  role: { ADMIN: p('ผู้ดูแลระบบ (ADMIN)', 'Administrator (ADMIN)'), TA: p('ทีมสรรหา (TA)', 'Talent Acquisition (TA)'), EXEC: p('ผู้บริหาร (EXEC)', 'Executive (EXEC)'), AREA_HR: p('HR เขต (AREA_HR)', 'Area HR (AREA_HR)'), HR_STORE: p('HR สาขา (HR_STORE)', 'Store HR (HR_STORE)') } as Record<string, Bi>,
  scope: { all: p('ข้อมูลทุกสาขา', 'All stores'), one: (c: string, n?: string) => p(`สาขา ${c}${n ? ` ${n}` : ''}`, `Store ${c}${n ? ` ${n}` : ''}`), many: (k: number) => p(`ข้อมูล ${k} สาขาในความรับผิดชอบ`, `${k} stores in your care`) },
  skeleton: p('กำลังโหลดข้อมูล…', 'Loading…'),
  date: { notYet: p('ยังไม่ระบุ', 'Not set'), clock: (hhmm: string) => p(`${hhmm} น.`, hhmm) },
  /** text-check messages for Note / free text (same rules as the API) */
  check: { min2: (label: string) => p(`${label}ต้องมีอย่างน้อย 2 ตัวอักษร`, `${label} must have at least 2 characters`), letters2: (label: string) => p(`${label}ต้องมีตัวอักษรอย่างน้อย 2 ตัว`, `${label} must have at least 2 letters`), invalid: (label: string) => p(`${label}ไม่ถูกต้อง กรุณากรอกข้อความจริง (ห้ามพิมพ์ตัวอักษรซ้ำหรือกดคีย์บอร์ดมั่ว)`, `${label} is not valid: please enter real text (no repeated letters or keyboard mashing)`) },
};
export const T = localize(TB);
/** true when the viewer reads Thai first (store HR) or nobody is signed in yet */
export const isThaiView = () => viewerRole === '' || thaiFirst();
export const roleName = (role: string) => T.role[role] ?? role;
/** one-line "what am I looking at" for the header */
export const scopeText = (stores: string[] | null, storeName?: string) => (stores === null ? T.scope.all : stores.length === 1 ? T.scope.one(stores[0], storeName) : T.scope.many(stores.length));
/** vacancy reason text of a lookup code; other values (unknown code) fall back to the label the API sent */
export const reasonName = (code: string, fallback?: string) => T.reasons[code] ?? fallback ?? code;
/** data-quality message of a code from the API (the API sends Thai text only) */
export const dqText = (code: string, fallback: string) => T.dq[code] ?? fallback;

