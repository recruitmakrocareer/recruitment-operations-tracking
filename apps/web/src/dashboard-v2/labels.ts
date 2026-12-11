// Dashboard V2 wording. Same p(th, en) pair pattern as apps/web/src/labels.ts. Reuses the Gate 1 Thai terms (แดชบอร์ด, ภาพรวม ...).
// `// TH-REVIEW` = proposed new Thai wording that Bank has not approved yet.
import { TH as GATE1_TH } from '@/labels';
import type { Plan, V2Role } from './types';
export interface Bi { th: string; en: string }
const p = (th: string, en: string): Bi => ({ th, en });
export type Lang = 'th' | 'en';
export const pick = (b: Bi, lang: Lang) => b[lang];
/** language by role: AREA_HR reads Thai, ADMIN / TA / EXEC read English first. The EN / TH toggle is a review aid only. */
export const defaultLang = (role: V2Role): Lang => (role === 'AREA_HR' ? 'th' : 'en');

export const L = {
  badge: p('ต้นแบบ / ข้อมูลทดสอบ', 'Prototype / Mock Data'), // the ONE persistent indicator (header)
  mock: p('ข้อมูลทดสอบ', 'Mock Data'),
  brand: p('TA Connect', 'TA Connect'),
  dashboard: p('แดชบอร์ด', 'Dashboard'), // Gate 1 term
  pages: {
    overview: p('ภาพรวม', 'Overview'), pipeline: p('ความคืบหน้าการสรรหา', 'Pipeline'), drill: p('รายละเอียดตำแหน่งงาน', 'Drill Down'), // approved (= Gate 1 dashPages)
    position: p('วิเคราะห์รายตำแหน่ง', 'Position'), aging: p('ระยะเวลาตำแหน่งว่าง', 'Aging'), workload: p('ภาระงานสรรหา', 'Workload'), trend: p('แนวโน้มการสรรหา', 'Trend'), quality: p('คุณภาพข้อมูล', 'Data Quality'), // approved by Bank (Gate 1 terms reused for Aging / Workload / Data Quality)
  } as Record<string, Bi>,
  placeholder: { title: p('ยังไม่พัฒนาในเฟสนี้', 'Not implemented in this milestone'), body: p('หน้านี้เป็นตัวแทนเพื่อดูโครงสร้างเมนูเท่านั้น', 'This page is a placeholder so the navigation structure can be reviewed.') },
  nav: { label: p('เมนูแดชบอร์ด', 'Dashboard menu'), open: p('เปิดเมนู', 'Open menu'), close: p('ปิดเมนู', 'Close menu'), collapse: p('ย่อเมนู', 'Collapse menu'), expand: p('ขยายเมนู', 'Expand menu') },
  header: { as_of: p('ข้อมูล ณ', 'As of'), tz: p('เวลา กรุงเทพฯ (Asia/Bangkok)', 'Bangkok time (Asia/Bangkok)') },
  filters: { label: p('ตัวกรองทั้งหน้า', 'Page filters'), region: p('ภูมิภาค', 'Region'), store: p('สาขา', 'Store'), department: p('แผนก', 'Department'), allRegions: p('ทุกภูมิภาค', 'All regions'), allStores: p('ทุกสาขา', 'All stores'), allDepartments: p('ทุกแผนก', 'All departments'), clear: p('ล้างตัวกรอง', 'Clear filters') },
  proto: {
    group: p('ตัวควบคุมต้นแบบ', 'Prototype controls'), role: p('มุมมองบทบาท', 'Role view'), roleNote: p('ตัวควบคุมต้นแบบ — ไม่ใช่การกำหนดสิทธิ์', 'Prototype control — not authorization'),
    lang: p('ภาษา', 'Language'), state: p('ดูสถานะการ์ด', 'State preview'),
    states: { live: p('ข้อมูลปกติ', 'Live mock data'), loading: p('กำลังโหลด', 'Loading'), empty: p('ไม่พบข้อมูล', 'Empty'), error: p('เกิดข้อผิดพลาด', 'Error'), insufficient: p('ข้อมูลไม่เพียงพอ', 'Insufficient Data') } as Record<string, Bi>,
  },
  role: { ADMIN: p('ผู้ดูแลระบบ (ADMIN)', 'Administrator (ADMIN)'), AREA_HR: p('เอชอาร์เขต (AREA_HR)', 'Area HR (AREA_HR)') } as Record<V2Role, Bi>,
  secA: { title: p('สถานะตำแหน่งว่างปัจจุบัน', 'Current Vacancy Status'), sub: p('ภาพรวม ณ ปัจจุบัน — ไม่เปลี่ยนตามช่วงเวลา', 'Stock as of now — not affected by the Date Range') },
  secB: { title: p('ผลการสรรหา', 'Recruitment Performance'), sub: p('การเคลื่อนไหวในช่วงเวลาที่เลือก', 'Flow within the selected Date Range') },
  badges: { stock: p('สถานะปัจจุบัน', 'As of now'), range: p('ช่วงเวลา', 'Date Range'), records: p('รายการ', 'records'), headcount: p('คน', 'headcount'), cycles: p('รอบ', 'cycles'), days: p('วัน', 'days') },
  cards: {
    budget: p('กรอบอัตรากำลัง', 'Budget Headcount'), open: p('ตำแหน่งว่าง', 'Open Vacancies'), rate: p('อัตราตำแหน่งว่าง', 'Vacancy Rate'), byPlan: p('ตามแผนการเติม', 'Open by Fulfillment Plan'), byRegion: p('ตามภูมิภาค', 'Open by Region'),
    opened: p('ตำแหน่งเปิดใหม่', 'Newly Opened'), closed: p('ตำแหน่งที่ปิดแล้ว', 'Closed'), net: p('การเปลี่ยนแปลงสุทธิ', 'Net Vacancy Movement'), placement: p('การเติมตำแหน่งสำเร็จ', 'Placement Success'), ttf: p('ระยะเวลาสรรหา', 'Time to Fill'), // approved by Bank
  },
  unit: { hc: p('คน', 'headcount'), rec: p('รายการ', 'records'), cyc: p('รอบ', 'cycles'), day: p('วัน', 'days'), n: (n: number) => p(`n = ${n}`, `n = ${n}`) },
  rateTip: p('คำนวณจากอัตรากำลังตามงบที่ว่าง ÷ อัตรากำลังตามงบทั้งหมด (headcount) ไม่ใช่จำนวนรายการ', 'Budgeted vacant headcount ÷ Budget Headcount (headcount basis, not the number of vacancy records).'),
  rateOf: (a: number, b: number) => p(`${a.toLocaleString('en-US')} จาก ${b.toLocaleString('en-US')} คน`, `${a.toLocaleString('en-US')} of ${b.toLocaleString('en-US')} headcount`),
  /** Thai plan names are the approved Gate 1 terms (TH map in apps/web/src/labels.ts); only "No Plan" reuses the Gate 1 noPlan wording without its "(still open)" suffix */
  plans: { 'External Recruit': p(GATE1_TH['External Recruit'], 'External Recruit'), 'Internal Promote': p(GATE1_TH['Internal Promote'], 'Internal Promote'), 'Internal Transfer': p(GATE1_TH['Internal Transfer'], 'Internal Transfer'), Hold: p(GATE1_TH['Hold'], 'Hold'), 'No Plan': p('ยังไม่ระบุแผนการเติมอัตรา', 'No Plan') } as Record<Plan, Bi>,
  region: { view: p('มุมมอง', 'View'), subregion: p('ภูมิภาคย่อย', 'Subregion'), group: p('กลุ่มภูมิภาค', 'Regional Group'), groupOf: (g: string) => p(`กลุ่ม ${g}`, `Group: ${g}`) },
  range: {
    label: p('ช่วงเวลา', 'Date Range'), apply: p('ใช้ช่วงเวลานี้', 'Apply'), cancel: p('ยกเลิก', 'Cancel'), custom: p('กำหนดเอง', 'Custom'), pick: p('เลือกวันเริ่มต้นและวันสิ้นสุด', 'Pick a start and an end date'),
    weekToDate: p('สัปดาห์นี้ (ถึงวันนี้)', 'Week to Date'), partial: p('ยังไม่ครบช่วง', 'Period not complete'),
    presets: { today: p('วันนี้', 'Today'), thisWeek: p('สัปดาห์นี้', 'This Week'), lastWeek: p('สัปดาห์ก่อน', 'Last Week'), thisMonth: p('เดือนนี้', 'This Month'), lastMonth: p('เดือนก่อน', 'Last Month'), thisQuarter: p('ไตรมาสนี้', 'This Quarter'), ytd: p('ตั้งแต่ต้นปี', 'Year to Date'), custom: p('กำหนดเอง', 'Custom') } as Record<string, Bi>
  },
  placement: { external: p('สรรหาภายนอก', 'External'), internal: p('ภายในรวม', 'Internal total'), promote: p('เลื่อนตำแหน่ง', 'Promote'), transfer: p('โยกย้าย', 'Transfer'), awaiting: (n: number) => p(`รอยืนยันวันเริ่มงานอีก ${n} รายการ`, `${n} awaiting a confirmed start-work event`), none: p('รอเหตุการณ์ยืนยันการเริ่มงาน', 'Awaiting confirmed start-work event'), basis: p('นับจากเหตุการณ์ยืนยันการเริ่มงาน ไม่ใช่วันที่มีผลหรือวันปิด', 'Counted from the confirmed start-work event, not effective date or close date') },
  ttf: { external: p('สรรหาภายนอก', 'External'), internal: p('ภายใน', 'Internal'), notEnough: p('ข้อมูลไม่เพียงพอ', 'Not enough data'), small: p('จำนวนข้อมูลตัวอย่างน้อย', 'Small Sample'), smallHint: p('ใช้อ้างอิงเบื้องต้น', 'Indicative only') /* Gate 1 term (T.dash.indicative) */, smallHelp: p('จำนวนข้อมูลตัวอย่างน้อย — ควรใช้เป็นข้อมูลอ้างอิงเบื้องต้น เนื่องจากมีจำนวนรอบการสรรหาที่เข้าเกณฑ์จำกัด', 'Small Sample — Interpret with caution due to limited completed recruitment cycles.') /* TH-REVIEW (Rev04 proposed wording) */, cycles: (n: number) => p(`n = ${n} รอบ`, `n = ${n} cycles`) },
  state: { loading: p('กำลังโหลดข้อมูล…', 'Loading…'), empty: p('ไม่พบข้อมูล', 'No data found'), error: p('โหลดข้อมูลไม่สำเร็จ', 'Could not load data'), retry: p('ลองใหม่', 'Retry'), insufficient: p('ข้อมูลไม่เพียงพอ', 'Insufficient Data'), insufficientHint: p('ยังไม่มีข้อมูลที่ยืนยันแล้วสำหรับการ์ดนี้', 'No confirmed data is available for this card yet') },
  net: { hint: p('ตำแหน่งเปิดใหม่ − ตำแหน่งที่ปิดแล้ว', 'Newly Opened − Closed'), up: p('ตำแหน่งว่างสะสมเพิ่มขึ้น', 'Backlog increasing'), down: p('ตำแหน่งว่างสะสมลดลง', 'Backlog decreasing'), zero: p('ไม่มีการเปลี่ยนแปลงสุทธิ', 'No net change'), note: p('เป็นตัวเลขสถานะตำแหน่งว่าง ไม่ใช่การประเมินผลงานของผู้สรรหา', 'A vacancy-flow figure, not a recruiter performance judgment') }, // TH-REVIEW (status wording)
  help: { about: (x: string) => p(`คำอธิบาย: ${x}`, `About: ${x}`), close: p('กด Esc เพื่อปิด', 'Press Esc to close') }, // TH-REVIEW
  dev: { toggle: p('เครื่องมือนักพัฒนา', 'Developer Tools'), hint: p('ใช้ทดสอบต้นแบบเท่านั้น', 'For prototype testing only') }, // TH-REVIEW
  fx: {
    searchStore: p('ค้นหารหัสหรือชื่อสาขา', 'Search store code or name'), noMatch: p('ไม่พบสาขาที่ตรงกัน', 'No matching store'), more: (n: number) => p(`แสดง ${n} รายการแรก พิมพ์เพื่อกรองเพิ่ม`, `Showing the first ${n}; keep typing to narrow`),
    clearOne: (x: string) => p(`ล้าง ${x}`, `Clear ${x}`), active: p('ตัวกรองที่ใช้อยู่', 'Active filters'), count: (n: number) => p(`${n} สาขา`, `${n} stores`),
  }, // TH-REVIEW
  defs: {
    budget: p('จำนวนคน (headcount) ตามกรอบอัตรากำลังของสาขาและแผนกในขอบเขตที่เลือก', 'People (headcount) in the budget of the stores and departments in scope.'),
    open: p('จำนวนรายการตำแหน่งว่างที่เปิดอยู่ ณ ปัจจุบัน นับเป็นรายการ ไม่ใช่จำนวนคน', 'Vacancy records open right now. Counted in records, not people.'),
    plan: p('ตำแหน่งว่างที่เปิดอยู่แยกตามแผนการเติม ผลรวมต้องเท่ากับตำแหน่งว่างที่เปิดอยู่', 'Open vacancy records split by Fulfillment Plan. The parts add up to Open Vacancies.'),
    region: p('ตำแหน่งว่างที่เปิดอยู่แยกตามภูมิภาคย่อย (หรือกลุ่มภูมิภาค) ระบุกลุ่มเมื่อชื่อภูมิภาคย่อยซ้ำกัน', 'Open vacancy records by subregion (or regional group). The group is shown where subregion names repeat.'),
    opened: p('รายการตำแหน่งที่เปิดในช่วงเวลาที่เลือก', 'Vacancy records opened inside the selected Date Range.'),
    closed: p('รายการตำแหน่งที่ปิดในช่วงเวลาที่เลือก', 'Vacancy records closed inside the selected Date Range.'),
    net: p('ตำแหน่งเปิดใหม่ ลบ ตำแหน่งที่ปิดแล้ว เป็นตัวเลขการไหลของตำแหน่งว่าง ไม่ใช่การประเมินผลงานผู้สรรหา', 'Newly Opened minus Closed. A vacancy-flow figure, not a recruiter performance judgment.'),
    placement: p('นับจากเหตุการณ์ยืนยันการเริ่มงานในช่วงเวลาที่เลือก ไม่ใช่วันที่มีผลหรือวันปิด', 'Counted from the confirmed start-work event inside the Date Range, not effective date or close date.'),
    ttf: p('จำนวนวันปฏิทินเฉลี่ยของรอบที่ปิดสำเร็จในช่วงเวลาที่เลือก แสดงจำนวนรอบ (n) ถ้าน้อยกว่า 10 รอบ ใช้อ้างอิงเบื้องต้น', 'Average calendar days of the cycles filled inside the Date Range, with the number of cycles (n). Fewer than 10 cycles is indicative only.'),
  }, // TH-REVIEW
  planTotal: (n: number) => p(`รวม ${n.toLocaleString('en-US')} = ตำแหน่งว่างที่เปิดอยู่ (ตรงกัน)`, `Total ${n.toLocaleString('en-US')} = Open Vacancies (reconciled)`), // TH-REVIEW
  sort: { label: p('เรียงตาม', 'Sort by'), count: p('จำนวน', 'Count'), name: p('ชื่อ', 'Name') },
  share: (pct: string) => p(`${pct} ของตำแหน่งว่าง`, `${pct} of open`),
  partial: { month: p('เดือนนี้ (ถึงวันนี้)', 'Month to Date'), quarter: p('ไตรมาสนี้ (ถึงวันนี้)', 'Quarter to Date'), year: p('ตั้งแต่ต้นปี', 'Year to Date') }, // TH-REVIEW
  chartAlt: (what: string) => p(`ตารางข้อมูลของแผนภูมิ: ${what}`, `Chart data table: ${what}`),
  empty: { scope: p('ไม่มีข้อมูลในขอบเขตที่เลือก', 'No data in the selected scope') },
};
