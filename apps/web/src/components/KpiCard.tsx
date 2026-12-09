import type { ReactNode } from 'react';

/**
 * KPI card. loading -> skeleton (never a 0); value null/undefined -> "ข้อมูลไม่เพียงพอ" (never 0 or "-").
 * unit = หน่วย (รายการ / คน / วัน / %), basis = one line on how it is calculated, hints = extra small lines.
 */
export function KpiCard({ label, value, unit, loading, tone, basis, hints, onClick, cta, insufficient = 'ข้อมูลไม่เพียงพอ' }: {
  label: ReactNode; value?: ReactNode | null; unit?: string; loading?: boolean; tone?: 'blue' | 'green' | 'yellow' | 'red';
  basis?: ReactNode; hints?: ReactNode; onClick?: () => void; cta?: string; insufficient?: string;
}) {
  const body = loading ? <span className="skeleton skel-num" aria-hidden="true" /> : value === null || value === undefined ? <b className="insufficient">{insufficient}</b> : <b>{value}{unit && <span className="unit"> {unit}</span>}</b>;
  const cls = `tile ${tone ?? ''} ${onClick ? 'click' : ''}`;
  const inner = <>{body}<span className="lbl">{label}</span>{!loading && basis && <small className="hint basis">{basis}</small>}{!loading && hints}{!loading && onClick && <small className="cta">{cta ?? 'ดูรายการ →'}</small>}</>;
  return onClick
    ? <div className={cls} role="button" tabIndex={0} aria-busy={loading || undefined} onClick={onClick} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } }}>{inner}</div>
    : <div className={cls} aria-busy={loading || undefined}>{inner}</div>;
}
