// V2-P3 wording (Workload + Aging). Same p(th, en) pairs as labels.ts. Approved V2-P1 / V2-P2 labels are reused (L.state, L.ttf, planLabel -> L.plans, STAGE), never redefined here.
// Plan names are NEVER written in this file (planLabel() is the single source). `// TH-REVIEW` = proposed Thai wording not yet approved by Bank.
import type { AgingBucket } from './agingClassify';
import { L, type Bi } from './labels';
import { LP2 } from './labelsP2';
const p = (th: string, en: string): Bi => ({ th, en });
const n = (x: number) => x.toLocaleString('en-US');
const d1 = (x: number) => x.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const BUCKET: Record<AgingBucket, Bi> = {
  b0_30: p('0–30 วัน', '0–30 days'), b31_60: p('31–60 วัน', '31–60 days'), b61_90: p('61–90 วัน', '61–90 days'), b90p: p('มากกว่า 90 วัน', '> 90 days'), // TH-REVIEW
  notStarted: p('ยังไม่เริ่มสรรหา', 'Not Started'), // TH-REVIEW
  insufficient: L.state.insufficient, // approved canonical label, reused (never redefined)
};
export const LP3 = {
  common: {
    grain: p('หน่วยนับ', 'Unit'), // TH-REVIEW
    recordsGrain: p('นับเป็นรายการตำแหน่งว่างที่เปิดอยู่', 'Counted as open vacancy records'), // TH-REVIEW
    recruitersGrain: p('นับผู้สรรหาที่ไม่ซ้ำกัน ที่มีตำแหน่งว่างเปิดอยู่อย่างน้อย 1 รายการ', 'Counted as distinct recruiters with at least 1 open record'), // TH-REVIEW
    openDrill: (label: string, c: number) => p(`ดูรายละเอียด ${label} (${n(c)} รายการ)`, `View ${label} in Drill Down (${n(c)} records)`), // TH-REVIEW
    insufficient: L.state.insufficient, // approved canonical label, reused
    days: (x: number) => p(`${n(x)} วัน`, `${n(x)} days`), avgDays: (x: number) => p(`${d1(x)} วัน`, `${d1(x)} days`), // TH-REVIEW (same unit wording as the Drill Down days label)
  },
  wl: {
    title: p('ภาระงานผู้สรรหา', 'Recruiter Workload'), sub: p('ตำแหน่งว่างที่เปิดอยู่ของผู้สรรหาแต่ละคน แยกตามแผนการเติม', 'Open vacancies of each recruiter, split by fulfillment plan'), // TH-REVIEW
    kpiRecruiters: p('จำนวนผู้สรรหา', 'Total Recruiters'), kpiOpen: p('ตำแหน่งว่างที่เปิดอยู่ทั้งหมด', 'Total Open'), kpiAvg: p('เฉลี่ยตำแหน่งว่างที่เปิดต่อผู้สรรหา', 'Avg Open per Recruiter'), // TH-REVIEW
    defRecruiters: p('จำนวนผู้สรรหาที่ไม่ซ้ำกัน (ชื่อมาตรฐาน) ที่มีตำแหน่งว่างเปิดอยู่อย่างน้อย 1 รายการในขอบเขตข้อมูล', 'Distinct recruiters (canonical name) with at least 1 open record in scope.'), // TH-REVIEW
    defOpen: p('ตำแหน่งว่างที่เปิดอยู่ทั้งหมดในขอบเขต = ที่มีผู้สรรหา + ที่ยังไม่มีผู้สรรหา', 'All open records in scope = Assigned Open + No Recruiter.'), // TH-REVIEW
    defAvg: p('ตำแหน่งว่างที่มีผู้สรรหา ÷ จำนวนผู้สรรหา (ไม่รวมรายการที่ยังไม่มีผู้สรรหาในตัวตั้ง)', 'Assigned Open ÷ Total Recruiters. Records without a recruiter are not in the numerator.'), // TH-REVIEW
    avgBasis: (a: number, r: number) => p(`ที่มีผู้สรรหา ${n(a)} ÷ ผู้สรรหา ${n(r)} คน`, `Assigned Open ${n(a)} ÷ ${n(r)} recruiters`), // TH-REVIEW
    openBasis: (a: number, u: number) => p(`ที่มีผู้สรรหา ${n(a)} + ยังไม่มีผู้สรรหา ${n(u)}`, `Assigned ${n(a)} + No Recruiter ${n(u)}`), // TH-REVIEW
    avgNone: p('ไม่มีผู้สรรหาที่มีตำแหน่งว่างเปิดอยู่ จึงคำนวณค่าเฉลี่ยไม่ได้', 'No recruiter has an open record, so the average cannot be calculated'), // TH-REVIEW
    boardTitle: p('ตารางภาระงานผู้สรรหา', 'Recruiter Leaderboard'), // TH-REVIEW
    cols: { recruiter: p('ผู้สรรหา', 'Recruiter'), open: p('เปิดอยู่', 'Open'), aging: p('อายุตำแหน่งว่างเฉลี่ย', 'Avg Vacancy Aging'), share: p('สัดส่วนจากทั้งหมด', 'Share of Open') } as Record<string, Bi>, // TH-REVIEW
    noRecruiter: LP2.drill.none, // same label as the Drill Down recruiter filter (reused)
    noRecruiterNote: p('ไม่ใช่บุคคล: ตำแหน่งว่างที่ยังไม่ได้มอบหมายผู้สรรหา', 'Not a person: open records not yet assigned to a recruiter'), // TH-REVIEW
    total: p('รวมทั้งหมด', 'Total'), // TH-REVIEW
    viewRecruiter: (name: string) => p(`ดูตำแหน่งว่างของ ${name}`, `View vacancies of ${name}`), // TH-REVIEW
    viewNone: p('ดูตำแหน่งว่างที่ยังไม่มีผู้สรรหา', 'View vacancies with no recruiter'), // TH-REVIEW
    sortBy: (col: string, dir: string) => p(`เรียงตาม ${col} ${dir === 'asc' ? 'น้อยไปมาก' : 'มากไปน้อย'}`, `Sort by ${col}, ${dir === 'asc' ? 'ascending' : 'descending'}`), // TH-REVIEW (same wording as the Drill Down sort button)
    reconOk: (t: number) => p(`ตรงกัน: ผลรวมของผู้สรรหาทุกคน + ยังไม่มีผู้สรรหา = ${n(t)} รายการ`, `Reconciled: recruiters + No Recruiter = ${n(t)} records`), // TH-REVIEW
    reconBad: (diff: number) => p(`ไม่ตรงกัน ผลต่าง ${n(Math.abs(diff))} รายการ`, `Not reconciled: difference of ${n(Math.abs(diff))} records`), // TH-REVIEW
    holdNoPlanNote: (a: string, b: string) => p(`${a} และ ${b} แสดงแยกคนละคอลัมน์ ไม่รวมกัน`, `${a} and ${b} are separate columns and are never merged`), // TH-REVIEW (plan names are passed in from planLabel())
    agingBasis: p('อายุเฉลี่ยคำนวณจากรายการที่เริ่มสรรหาและมีวันที่ถูกต้องเท่านั้น', 'Average uses only records that started recruiting with a valid start date'), // TH-REVIEW
    noRows: p('ไม่มีผู้สรรหาที่ได้รับมอบหมาย', 'No assigned recruiters in this scope'), // TH-REVIEW
    sortLabel: L.sort.label, // reused
    tableLabel: p('ตารางภาระงานผู้สรรหา', 'Recruiter workload table'), cardsLabel: p('ภาระงานผู้สรรหา', 'Recruiter workload'), // TH-REVIEW
  },
  ag: {
    secA: p('ตำแหน่งว่างที่เปิดอยู่ ณ ปัจจุบัน', 'Open vacancies as of now'), secASub: p('ไม่เปลี่ยนตามช่วงเวลาที่เลือก', 'Not affected by the Date Range'), // TH-REVIEW
    secB: p('ระยะเวลาสรรหา', 'Time to Fill'), secBSub: p('ตามช่วงเวลาที่เลือก', 'Follows the selected Date Range'), // TH-REVIEW (title = approved "Time to Fill")
    distTitle: p('อายุตำแหน่งว่าง', 'Vacancy Aging'), distDef: p('จำนวนวันปฏิทิน (เวลาไทย) นับจากวันที่เริ่มสรรหา ผลรวมทุกช่วงเท่ากับตำแหน่งว่างที่เปิดอยู่', 'Calendar days (Bangkok) since recruiting started. All buckets add up to the open records in scope.'), // TH-REVIEW
    distNotStarted: p('ยังไม่เริ่มสรรหา คือยังไม่มีวันเริ่ม ไม่นับเป็นข้อมูลไม่เพียงพอ', 'Not Started means recruiting has not begun. It is not the same as Insufficient Data.'), // TH-REVIEW
    distInsufficient: p('ข้อมูลไม่เพียงพอ คือเริ่มสรรหาแล้วแต่วันที่เริ่มหายไป ไม่ถูกต้อง หรืออยู่ในอนาคต', 'Insufficient Data means recruiting started but the start date is missing, invalid or in the future.'), // TH-REVIEW
    distSum: (t: number) => p(`ผลรวมทุกช่วง ${n(t)} รายการ ตรงกับตำแหน่งว่างที่เปิดอยู่`, `All buckets total ${n(t)} records, matching Open Vacancies`), // TH-REVIEW
    distBad: (diff: number) => p(`ไม่ตรงกัน ผลต่าง ${n(Math.abs(diff))} รายการ`, `Not reconciled: difference of ${n(Math.abs(diff))} records`), // TH-REVIEW
    chartText: (parts: string) => p(`กราฟแท่งอายุตำแหน่งว่าง: ${parts}`, `Vacancy Aging bar chart: ${parts}`), // TH-REVIEW
    openBucket: (label: string, c: number) => p(`ดูรายละเอียดช่วง ${label} (${n(c)} รายการ)`, `View ${label} in Drill Down (${n(c)} records)`), // TH-REVIEW
    stageTitle: p('อายุในสถานะปัจจุบัน', 'Stage Aging'), stageDef: p('จำนวนวันที่รายการอยู่ในสถานะปัจจุบัน นับเฉพาะรายการที่มีวันที่เข้าสู่สถานะที่เชื่อถือได้ ไม่ใช้วันที่เริ่มสรรหาแทน', 'Days a record has been in its current stage. Only records with a reliable stage-entry date count; the recruiting start date is never used instead.'), // TH-REVIEW
    stageCols: { stage: p('สถานะ', 'Stage'), n: p('ข้อมูลที่เชื่อถือได้', 'Reliable'), avg: p('เฉลี่ย', 'Average') } as Record<string, Bi>, // TH-REVIEW
    stageReliable: (k: number, N: number) => p(`${n(k)} จาก ${n(N)} รายการมีวันที่เข้าสถานะที่เชื่อถือได้`, `${n(k)} of ${n(N)} records with reliable stage dates`), // TH-REVIEW
    stageNone: p('ไม่มีข้อมูลที่เชื่อถือได้', 'No reliable data'), // TH-REVIEW
    closing: p('ขั้นตอนปิดงาน', 'Closing step'), // TH-REVIEW
    stageExcluded: p('รายการที่ข้อมูลไม่เพียงพอไม่ถูกนำไปคิดค่าเฉลี่ย', 'Records with Insufficient Data are excluded from the averages'), // TH-REVIEW
    extGroup: L.ttf.external, intGroup: L.ttf.internal, // reused (L.ttf)
    topTitle: p('ตำแหน่งว่างที่เปิดนานที่สุด 5 อันดับ', 'Top 5 Longest Aging'), topDef: p('จัดอันดับตามอายุตำแหน่งว่างที่ถูกต้อง จากมากไปน้อย ไม่รวมรายการที่ยังไม่เริ่มสรรหาและข้อมูลไม่เพียงพอ', 'Ranked by valid Vacancy Aging, longest first. Not Started and Insufficient Data records are not ranked.'), // TH-REVIEW
    topEmpty: p('ไม่มีรายการที่จัดอันดับได้', 'No rankable records'), // TH-REVIEW
    topView: (name: string, d: number) => p(`ดูรายการตำแหน่งว่างของสาขา ${name} (${n(d)} วัน) ใน Drill Down`, `View this vacancy of store ${name} in Drill Down (${n(d)} days)`), // TH-REVIEW
    topBasis: p('จัดอันดับจากทุกรายการในขอบเขต ไม่ใช่เฉพาะรายการที่โหลดใน Drill Down', 'Ranked over every in-scope record, not only the records loaded in Drill Down'), // TH-REVIEW
    rank: (i: number) => p(`อันดับ ${i}`, `#${i}`), // TH-REVIEW
    ttfBasis: (c: number) => p(`จำนวนข้อมูลตัวอย่างในช่วงเวลานี้ ${n(c)} รอบ`, `Sample in this Date Range: ${n(c)} cycles`), // TH-REVIEW
    ttfTitle: L.cards.ttf, // approved canonical label, reused
  },
  ctl: { vacancyChip: (id: string) => p(`ตำแหน่งว่างรหัส ${id}`, `Vacancy ${id}`), vacancyClear: (id: string) => p(`ล้างตัวกรองตำแหน่งว่างรหัส ${id}`, `Clear vacancy filter ${id}`), // TH-REVIEW
    agingFilter: p('อายุตำแหน่งว่าง', 'Vacancy Aging'), allAging: p('ทุกช่วง', 'All buckets'), noneAll: p('ยังไม่มีผู้สรรหา (ทุกแผน)', 'No Recruiter (all open records)') }, // TH-REVIEW
};
