// V2-P4 wording (Data Quality + Position). Same p(th, en) pairs as labels.ts.
// REUSED BY REFERENCE (never redefined here): the Gate 1 DQ wording (TB.dq code names, TB.dash.quality.*, TB.grid.* column heads), V1 L.state, L.plans (via planLabel), L.region, L.badges.
// `// TH-REVIEW` = proposed Thai wording that Bank has not approved yet. Plan names are NEVER written in this file (planLabel() is the single source).
import { TB } from '@/labels';
import { L, type Bi } from './labels';
const p = (th: string, en: string): Bi => ({ th, en });
const n = (x: number) => x.toLocaleString('en-US');

/** D17: the five V1 codes keep their Gate 1 names; any other code -> "Other data issue" (Gate 1) */
export const DQ_CODE_LABEL: Record<string, Bi> = { HEADCOUNT: TB.dq.HEADCOUNT, NO_PLAN: TB.dq.NO_PLAN, INT_STATUS: TB.dq.INT_STATUS, EXT_STATUS: TB.dq.EXT_STATUS, STATUS_MISMATCH: TB.dq.STATUS_MISMATCH };
export const dqCodeLabel = (c: string): Bi => DQ_CODE_LABEL[c] ?? TB.dash.quality.otherIssue;
const Q = TB.dash.quality;

export const LP4 = {
  grid: { store: TB.grid.store.head, department: TB.grid.department.head, position: TB.grid.position.head, level: TB.grid.level.head, plan: TB.grid.plan.head, status: TB.grid.status.head, recruiter: TB.grid.recruiter.head },
  dq: {
    title: L.pages.quality, sub: p('ตำแหน่งที่ข้อมูลไม่ครบหรือไม่สอดคล้องกัน ตามกฎคุณภาพข้อมูลเดิมของระบบ', 'Vacancy records whose data is incomplete or inconsistent, under the existing Data Quality rules'), // TH-REVIEW
    kpiRows: Q.cardCount, kpiRate: Q.cardRate, // Gate 1 approved
    rowsDef: p('จำนวนรายการตำแหน่งว่างที่เปิดอยู่และมีปัญหาข้อมูลอย่างน้อย 1 ประเภท นับรายการละ 1 ครั้ง แม้มีหลายปัญหา', 'Open vacancy records with at least 1 data issue. Each record is counted once, even with several issues.'), // TH-REVIEW
    rateDef: p('จำนวนรายการที่มีปัญหาข้อมูล ÷ รายการตำแหน่งว่างที่ใช้คำนวณได้ทั้งหมด (เปิดอยู่และปิดแล้ว)', 'Records with data issues ÷ all eligible vacancy records (open and closed).'), // TH-REVIEW
    /** mandatory denominator statement: grain, scope, closed included (D17) */
    denom: (total: number, closed: number) => p(`อัตรานี้คำนวณจากรายการตำแหน่งว่าง (vacancy record) ทั้งหมด ${n(total)} รายการในขอบเขตและตัวกรองที่เลือก รวมรายการที่ปิดแล้ว ${n(closed)} รายการ รายการที่ปิดแล้วนับในตัวหาร แต่ไม่มีปัญหาข้อมูลตามกฎเดิม`, `Rate = records with data issues ÷ ${n(total)} eligible vacancy records in the selected scope and filters, including ${n(closed)} closed records. Closed records are in the denominator but never carry a data issue under the existing rule.`), // TH-REVIEW
    basis: Q.basis, // Gate 1 approved short basis
    unitRecords: p('หน่วยนับ: รายการตำแหน่งว่าง (vacancy record)', 'Unit: vacancy record'), // TH-REVIEW
    rateUnavailable: p('คำนวณอัตราไม่ได้ ไม่มีรายการตำแหน่งว่างที่ใช้คำนวณได้', 'Rate not available: there are no eligible vacancy records'), // TH-REVIEW
    codesTitle: p('ปัญหาข้อมูลตามประเภท', 'Data issues by type'), codesDef: p('จำนวนรายการที่ไม่ซ้ำกันของแต่ละประเภทปัญหา', 'Distinct records per issue type.'), // TH-REVIEW
    legend: p('รายการหนึ่งอาจมีได้หลายประเภทปัญหา ผลรวมของแต่ละประเภทจึงอาจมากกว่าจำนวนรายการที่มีปัญหา', 'A record can have more than one issue type, so the per-type counts can add up to more than the number of records with issues.'), // TH-REVIEW
    codeCount: (label: string, c: number) => p(`${label}: ${n(c)} รายการ`, `${label}: ${n(c)} records`), // TH-REVIEW
    filterBy: (label: string, c: number) => p(`กรองตาราง: ${label} (${n(c)})`, `Filter the table: ${label} (${n(c)})`), // TH-REVIEW
    table: Q.table, colIssues: Q.colIssues, otherIssue: Q.otherIssue,
    tableSub: p('หนึ่งรายการต่อหนึ่งตำแหน่งว่างที่เปิดอยู่และมีปัญหาข้อมูล', 'One entry per open vacancy record with a data issue'), // TH-REVIEW
    chipsLabel: p('กรองตามประเภทปัญหา', 'Filter by issue type'), chipAll: p('ทุกประเภท', 'All types'), // TH-REVIEW
    chipActive: (label: string) => p(`กรองอยู่: ${label}`, `Filtering: ${label}`), chipClear: (label: string) => p(`ล้างตัวกรองประเภทปัญหา ${label}`, `Clear the issue type filter: ${label}`), // TH-REVIEW
    shown: (x: number, y: number) => p(`แสดง ${n(x)} จาก ${n(y)} รายการ`, `Showing ${n(x)} of ${n(y)} records`), // TH-REVIEW
    noneMatch: p('ไม่มีรายการที่โหลดแล้วตรงกับประเภทปัญหานี้', 'None of the loaded records match this issue type'), // TH-REVIEW
    viewRecord: (store: string, position: string) => p(`ดูรายละเอียดตำแหน่ง ${position} สาขา ${store} ใน Drill Down`, `View ${position} at ${store} in Drill Down`), // TH-REVIEW
    positive: Q.positive, noPositions: Q.noPositions, loadingList: Q.loading, loadError: Q.loadError,
    reconOk: (c: number) => p(`ตรงกัน: ${n(c)} รายการ ทั้งตัวเลขสรุปและรายการ`, `Reconciled: ${n(c)} records in both the summary and the list`), // TH-REVIEW
    mismatch: Q.mismatch, insufficient: Q.insufficient, incomplete: Q.incomplete,
    truncated: Q.truncated, sortNote: Q.sortNote,
    filterOnLoaded: p('ตัวกรองประเภทปัญหาใช้กับรายการที่โหลดแล้วเท่านั้น', 'The issue type filter applies to the loaded records only'), // TH-REVIEW
    kpiOnly: p('ตัวเลขสรุปมาจากข้อมูลต้นทางโดยตรง ไม่ได้นับจากรายการในตาราง', 'The summary figures come straight from the source; they are not counted from the table.'), // TH-REVIEW
  },
  pos: {
    title: L.pages.position, sub: p('ตำแหน่งงานหนึ่งตำแหน่ง เทียบตำแหน่งว่างกับกรอบอัตรากำลังในขอบเขตเดียวกัน', 'One position: vacancies against Budget Headcount in the same scope'), // TH-REVIEW
    selectorLabel: p('เลือกตำแหน่งงาน', 'Select a position'), allPositions: p('ทุกตำแหน่งงานในขอบเขต', 'All positions in scope'), // TH-REVIEW
    optionText: (name: string, level: string, records: number) => p(`${name} · ${level} (${n(records)} รายการ)`, `${name} · ${level} (${n(records)} records)`), // TH-REVIEW
    cleared: p('ตำแหน่งงานที่เลือกไม่อยู่ในขอบเขตนี้แล้ว จึงล้างการเลือกให้', 'The selected position is not available in this scope any more, so the selection was cleared.'), // TH-REVIEW
    stockNote: p('สถานะปัจจุบัน — ไม่ใช้ช่วงเวลา (Date Range) ที่เลือก', 'Stock as of now — the Date Range is not applied'), // TH-REVIEW
    grainTitle: p('หน่วยนับของตัวเลข', 'What each number counts'), // TH-REVIEW
    gRecords: p('รายการตำแหน่งว่าง', 'Vacancy Records'), gVac: p('จำนวนคนที่ว่าง', 'Vacancy Headcount'), gBud: p('จำนวนคนที่ว่างและอยู่ในกรอบอัตรากำลัง', 'Budgeted Vacancy Headcount'), gBudget: L.cards.budget, // TH-REVIEW (Budget Headcount = approved P1 term)
    uRecords: p('รายการ', 'records'), uHc: p('คน', 'headcount'), // TH-REVIEW
    defRecords: p('จำนวนรายการตำแหน่งว่างที่เปิดอยู่ของตำแหน่งนี้ นับเป็นรายการ', 'Open vacancy records of this position, counted in records.'), // TH-REVIEW
    defVac: p('ผลรวมจำนวนคนที่ว่างของรายการที่เปิดอยู่ (1 รายการอาจมีมากกว่า 1 คน)', 'Sum of the headcount of the open records (one record can ask for more than one person).'), // TH-REVIEW
    defBud: p('ส่วนของจำนวนคนที่ว่างซึ่งอยู่ในกรอบอัตรากำลัง ใช้เป็นตัวตั้งของอัตราตำแหน่งว่าง', 'The part of the vacancy headcount that is inside the budget. It is the numerator of the Vacancy Rate.'), // TH-REVIEW
    defBudget: p('จำนวนคนตามกรอบอัตรากำลังของตำแหน่งนี้ในขอบเขตเดียวกัน (ข้อมูลทดสอบแยกเฉพาะหน้านี้)', 'Budget Headcount of this position in the same scope (a separate mock budget used by this page only).'), // TH-REVIEW
    rate: L.cards.rate, rateDef: p('จำนวนคนที่ว่างและอยู่ในกรอบ ÷ อัตรากำลังตามกรอบของตำแหน่งและขอบเขตเดียวกัน ไม่ใช่จำนวนรายการ ÷ จำนวนคน', 'Budgeted Vacancy Headcount ÷ Budget Headcount of the same position and scope. Not records ÷ headcount.'), // TH-REVIEW
    rateOf: L.rateOf,
    noBudget: p('คำนวณอัตราไม่ได้ เพราะไม่มีกรอบอัตรากำลังของตำแหน่งนี้ในขอบเขตนี้', 'Rate not available: there is no Budget Headcount for this position in this scope'), // TH-REVIEW
    zeroVacancy: p('ไม่มีตำแหน่งว่างที่เปิดอยู่ของตำแหน่งนี้ในขอบเขตนี้', 'No open vacancy records for this position in this scope'), // TH-REVIEW
    insufficient: p('ข้อมูลต้นทางของตำแหน่งนี้ไม่สอดคล้องกัน จึงยังไม่แสดงอัตรา', 'The source data for this position is inconsistent, so the rate is not shown'), // TH-REVIEW
    regionTitle: p('ตามภูมิภาค', 'By region'), regionSub: p('จำนวนรายการตำแหน่งว่างที่เปิดอยู่ของตำแหน่งที่เลือก เรียงจากมากไปน้อย', 'Open vacancy records of the selected position, highest first'), // TH-REVIEW
    regionNote: p('อัตราแสดงเฉพาะภูมิภาคที่มีกรอบอัตรากำลังของตำแหน่งนี้', 'The rate is shown only for regions that have a Budget Headcount for this position'), // TH-REVIEW
    regionReconOk: (r: number) => p(`ตรงกัน: ผลรวมของภูมิภาค ${n(r)} รายการ = ตำแหน่งที่เลือก`, `Reconciled: the regions add up to ${n(r)} records = the selected position`), // TH-REVIEW
    regionReconBad: p('ผลรวมของภูมิภาคไม่ตรงกับตำแหน่งที่เลือก', 'The regions do not add up to the selected position'), // TH-REVIEW
    regionFilter: (label: string) => p(`ดูเฉพาะภูมิภาค ${label} ในตารางด้านล่าง`, `Show only ${label} in the table below`), // TH-REVIEW
    regionChip: (label: string) => p(`ภูมิภาค: ${label}`, `Region: ${label}`), regionClear: (label: string) => p(`ล้างตัวกรองภูมิภาค ${label}`, `Clear the region filter: ${label}`), // TH-REVIEW
    na: p('ไม่มี', 'n/a'), // TH-REVIEW
    colRecords: p('รายการ', 'Records'), colVac: p('คนที่ว่าง', 'Vacancy HC'), colBud: p('คนที่ว่างในกรอบ', 'Budgeted Vacancy HC'), colBudget: p('กรอบอัตรากำลัง', 'Budget HC'), colRate: p('อัตรา', 'Rate'), colRegion: L.filters.region, // TH-REVIEW
    tableTitle: p('รายการตำแหน่งว่างที่เปิดอยู่', 'Open vacancy records'), tableSub: p('หนึ่งรายการต่อหนึ่งตำแหน่งว่างที่เปิดอยู่ของตำแหน่งที่เลือก', 'One entry per open vacancy record of the selected position'), // TH-REVIEW
    tableNone: p('ไม่มีรายการตำแหน่งว่างที่เปิดอยู่ในตัวกรองนี้', 'No open vacancy records match this filter'), // TH-REVIEW
    viewRecord: (store: string, dept: string) => p(`ดูรายละเอียดตำแหน่งว่าง สาขา ${store} แผนก ${dept} ใน Drill Down`, `View the record at ${store}, ${dept} in Drill Down`), // TH-REVIEW
    shown: (x: number, y: number) => p(`แสดง ${n(x)} จาก ${n(y)} รายการ`, `Showing ${n(x)} of ${n(y)} records`), // TH-REVIEW
  },
};
