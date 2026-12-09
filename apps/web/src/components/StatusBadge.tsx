import { codeParts } from '../labels';

/** Status pill: ALWAYS has text (never colour only); the small second language sits under it. kind = visual group. */
export function StatusBadge({ code, role, icon }: { code?: string | null; role?: string; icon?: string }) {
  if (!code) return <span className="pill grey" aria-label="ไม่มีสถานะ">-</span>;
  const { main, sub } = codeParts(code, role);
  return <span className="stk"><span className={`pill st-${String(code).replace(/\s/g, '')}`}>{icon ? <span aria-hidden="true">{icon} </span> : null}{main}</span>{sub && <small className="sub">{sub}</small>}</span>;
}
/** "รอ TA" and "ไม่ว่าง" badges (same component family) */
export function WaitBadge({ en, th }: { en: string; th: string }) {
  return <span className="stk"><span className="pill wait"><span aria-hidden="true">⏳ </span>{en}</span><small className="sub">{th}</small></span>;
}
export const ClosedBadge = ({ text = 'ไม่ว่าง' }: { text?: string }) => <span className="pill grey"><span aria-hidden="true">● </span>{text}</span>;
