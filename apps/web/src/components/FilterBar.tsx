import type { ReactNode } from 'react';

/** filter controls in work order + count + active-filter chips. Children = the controls (search first). */
export function FilterBar({ children, count, chips, onClear, hasFilter, alert }: {
  children: ReactNode; count: ReactNode; chips?: { key: string; text: string; onRemove: () => void }[]; onClear?: () => void; hasFilter?: boolean; alert?: boolean;
}) {
  return <>
    <div className="filters" role="search" aria-label="ตัวกรองรายการ">{children}
      {hasFilter && onClear && <button className={`sec${alert ? ' alert' : ''}`} onClick={onClear}>ล้างตัวกรอง</button>}
      <span className="count" aria-live="polite">{count}</span></div>
    {chips && chips.length > 0 && <div className="actions" aria-label="ตัวกรองที่ใช้อยู่">{chips.map(c => <span className="chip" key={c.key}>{c.text}<button aria-label={`ลบตัวกรอง ${c.text}`} onClick={c.onRemove}>×</button></span>)}</div>}
  </>;
}
