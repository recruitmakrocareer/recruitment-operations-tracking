import type { ReactNode } from 'react';

/**
 * kind: empty = ไม่มีข้อมูล | filtered = ตัวกรองไม่มีผลลัพธ์ (ปุ่ม "ล้างตัวกรอง") | error = โหลดไม่สำเร็จ (ปุ่ม "ลองใหม่") | unconfigured = ยังไม่ได้กำหนดค่า
 */
export function EmptyState({ kind, message, onClear, onRetry, children }: { kind: 'empty' | 'filtered' | 'error' | 'unconfigured'; message?: ReactNode; onClear?: () => void; onRetry?: () => void; children?: ReactNode }) {
  const text = message ?? { empty: 'ไม่มีข้อมูล', filtered: 'ไม่พบรายการตามตัวกรองที่เลือก', error: 'โหลดข้อมูลไม่สำเร็จ', unconfigured: 'ยังไม่ได้กำหนดค่า' }[kind];
  return <div className={`empty ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
    <div>{text}</div>
    {kind === 'filtered' && onClear && <button className="sec" onClick={onClear}>ล้างตัวกรอง</button>}
    {kind === 'error' && onRetry && <button className="sec" onClick={onRetry}>ลองใหม่</button>}
    {children}
  </div>;
}
