// V2-P2 wording (Pipeline + Drill Down). Same p(th, en) pairs as labels.ts. Every key here is listed in the P2 terminology inventory.
// `// TH-REVIEW` = proposed Thai wording not yet approved by Bank. Approved V2-P1 labels are reused from labels.ts, never redefined here.
import type { Bi } from './labels';
import type { PlanFilter, StageKey } from './pipelineTypes';
const p = (th: string, en: string): Bi => ({ th, en });
const n = (x: number) => x.toLocaleString('en-US');

export const STAGE: Record<StageKey, Bi> = {
  'ext.unspecified': p('ยังไม่ระบุสถานะ', 'Not specified'), 'ext.recruiting': p('Recruiting', 'Recruiting'), 'ext.reviewCv': p('Review CV', 'Review CV'), 'ext.interview': p('Interview', 'Interview'), 'ext.hiring': p('Hiring', 'Hiring'), 'ext.onboarding': p('Onboarding', 'Onboarding'), // D5 names
  'int.review': p('Review', 'Review'), 'int.interview': p('Interview', 'Interview'), 'int.waitingApprove': p('Waiting Approve', 'Waiting Approve'), 'int.donePending': p('Done (Pending Effective Date)', 'Done (Pending Effective Date)'), 'int.done': p('Done', 'Done'), // D4 names
};
export const LP2 = {
  pipe: {
    reconTitle: p('การกระทบยอดตำแหน่งว่าง', 'Open Vacancy Reconciliation'), reconSub: p('ผลรวมของทุกแผนการเติมต้องเท่ากับตำแหน่งว่างที่เปิดอยู่', 'Every fulfillment plan adds up to Open Vacancies'), // TH-REVIEW
    reconOk: (open: number) => p(`ตรงกัน: ${n(open)} รายการ`, `Reconciled: ${n(open)} records`), // TH-REVIEW
    reconBad: (diff: number) => p(`ไม่ตรงกัน ผลต่าง ${n(Math.abs(diff))} รายการ`, `Not reconciled: difference of ${n(Math.abs(diff))} records`), // TH-REVIEW
    equation: p('สมการกระทบยอด', 'Reconciliation equation'), // TH-REVIEW
    reconDef: p('จำนวนรายการ External + Internal + Hold + No Plan ต้องเท่ากับ Open Vacancies ในทุกตัวกรองและทุกขอบเขตข้อมูล', 'External + Internal + Hold + No Plan must equal Open Vacancies for every filter and scope.'), // TH-REVIEW
    extTitle: p('ไปป์ไลน์สรรหาภายนอก', 'External Recruit Pipeline'), extDef: p('ตำแหน่งว่างที่เติมจากภายนอก แยกตามสถานะการสรรหา ผลรวมทุกสถานะ = จำนวน External Recruit', 'Open External Recruit vacancies by recruiting status. The stages add up to the External Recruit total.'), // TH-REVIEW
    intTitle: p('ไปป์ไลน์ภายใน', 'Internal Pipeline'), intDef: p('ตำแหน่งว่างที่เติมจากภายใน (Promote + Transfer) แยกตามขั้นตอน ขั้นตอน Auto ระบบเปลี่ยนให้ ขั้นตอน Manual ทีมสรรหาเป็นผู้เปลี่ยน', 'Open internal vacancies (Promote + Transfer) by step. Auto steps are moved by the system; Manual steps are moved by the recruiting team.'), // TH-REVIEW
    toggle: p('มุมมองภายใน', 'Internal view'), // TH-REVIEW
    views: { all: p('ภายในทั้งหมด', 'All Internal'), promote: p('เลื่อนตำแหน่งภายใน', 'Internal Promote'), transfer: p('ย้ายภายใน', 'Internal Transfer') } as Record<string, Bi>, // TH-REVIEW (Promote/Transfer = Bank-approved plan names)
    breakdown: p('แยกตามแผน', 'Breakdown by plan'), // TH-REVIEW
    auto: p('อัตโนมัติ', 'Auto'), manual: p('ทำเอง', 'Manual'), // TH-REVIEW
    openStage: (label: string, c: number) => p(`ดูรายละเอียด ${label} (${n(c)} รายการ)`, `View ${label} in Drill Down (${n(c)} records)`), // TH-REVIEW
    stagesSum: (c: number) => p(`รวมทุกสถานะ ${n(c)} รายการ (ตรงกัน)`, `All stages total ${n(c)} records (reconciled)`), // TH-REVIEW
    emptyInternal: p('ไม่มีรายการภายในในขอบเขตนี้', 'No internal records in this scope'), // TH-REVIEW
    hold: p('พักการสรรหา', 'Hold'), noPlan: p('ยังไม่มีแผน', 'No Plan'), // Gate 1 plan names
  },
  drill: {
    title: p('รายการตำแหน่งว่าง', 'Vacancy Records'), sub: p('รายการตำแหน่งว่างที่เปิดอยู่ตามตัวกรองเดียวกับหน้าก่อนหน้า', 'Open vacancy records for the same filters as the previous page'), // TH-REVIEW
    crumbs: p('เส้นทางข้อมูล', 'Data path'), allRegions: p('ทุกภูมิภาค', 'All Regions'), myArea: p('พื้นที่ของฉัน', 'My Area'), // TH-REVIEW
    crumbGo: (name: string) => p(`ย้อนกลับไปที่ ${name}`, `Go back to ${name}`), // TH-REVIEW
    plan: p('แผนการเติม', 'Fulfillment Plan'), stage: p('สถานะ', 'Stage'), recruiter: p('ผู้สรรหา', 'Recruiter'), position: p('ตำแหน่งงาน', 'Position'), all: p('ทั้งหมด', 'All'), none: p('ยังไม่มีผู้สรรหา', 'No Recruiter'), // TH-REVIEW
    plans: { '': p('ทุกแผน', 'All plans'), 'External Recruit': p('สรรหาภายนอก', 'External Recruit'), internal: p('ภายในทั้งหมด', 'All Internal'), 'Internal Promote': p('เลื่อนตำแหน่งภายใน', 'Internal Promote'), 'Internal Transfer': p('ย้ายภายใน', 'Internal Transfer'), Hold: p('พักการสรรหา', 'Hold'), 'No Plan': p('ยังไม่มีแผน', 'No Plan') } as Record<PlanFilter, Bi>,
    allStages: p('ทุกสถานะ', 'All stages'), allRecruiters: p('ทุกคน', 'All recruiters'), allPositions: p('ทุกตำแหน่งงาน', 'All positions'),
    count: (total: number) => p(`พบ ${n(total)} รายการ`, `${n(total)} records`),
    truncated: (loaded: number, total: number) => p(`แสดง ${n(loaded)} จาก ${n(total)} รายการ จำนวนทั้งหมดคือ ${n(total)} แต่โหลดมาเพียงบางส่วน`, `Showing ${n(loaded)} of ${n(total)} records. The total is ${n(total)}, but only part of it is loaded.`), // TH-REVIEW
    sortScope: (loaded: number) => p(`การเรียงลำดับใช้กับ ${n(loaded)} รายการที่โหลดมาเท่านั้น ไม่ใช่ทั้งหมด`, `Sorting applies to the ${n(loaded)} loaded records only, not to all records.`), // TH-REVIEW
    loadingCount: p('กำลังโหลดจำนวนรายการ', 'Loading record count'), // TH-REVIEW
    noMatch: p('ไม่มีรายการตรงกับตัวกรองนี้', 'No records match these filters'), // TH-REVIEW
    cols: { storeCode: p('รหัสสาขา', 'Store code'), store: p('สาขา', 'Store'), region: p('ภูมิภาค', 'Region'), department: p('แผนก', 'Department'), position: p('ตำแหน่งงาน', 'Position'), plan: p('แผนการเติม', 'Plan'), stage: p('สถานะ', 'Stage'), recruiter: p('ผู้สรรหา', 'Recruiter'), aging: p('อายุในสถานะ', 'Stage Aging'), opened: p('วันที่เปิด', 'Opened') } as Record<string, Bi>, // TH-REVIEW (Stage Aging)
    sortBy: (col: string, dir: string) => p(`เรียงตาม ${col} ${dir === 'asc' ? 'น้อยไปมาก' : 'มากไปน้อย'}`, `Sort by ${col}, ${dir === 'asc' ? 'ascending' : 'descending'}`),
    missingCode: p('ไม่มีรหัส', 'No code'), insufficient: p('ข้อมูลไม่เพียงพอ', 'Insufficient data'), insufficientWhy: p('ไม่มีวันที่เข้าสู่สถานะที่เชื่อถือได้', 'No reliable stage-entry date'), // TH-REVIEW
    days: (d: number) => p(`${n(d)} วัน`, `${n(d)} days`),
    gridLabel: p('ตารางรายการตำแหน่งว่าง', 'Vacancy records table'), cardsLabel: p('รายการตำแหน่งว่าง', 'Vacancy records'),
    scopeClamped: p('ตัวกรองที่อยู่นอกขอบเขตข้อมูลของคุณถูกนำออกแล้ว', 'A filter outside your authorized scope was removed'), // TH-REVIEW
    slow: p('จำลองการตอบกลับสลับลำดับ', 'Simulate out-of-order responses'), // dev tool label
    perSection: p('ตัวกรองรายการ', 'Record filters'),
  },
};
