export const Skeleton = ({ w, h = 14 }: { w?: number | string; h?: number }) => <span className="skeleton" aria-hidden="true" style={{ width: w, height: h }} />;
/** placeholder rows while a table loads (screen readers hear "กำลังโหลด") */
export function SkeletonTable({ cols = 7, rows = 8 }: { cols?: number; rows?: number }) {
  return <div className="tablewrap" role="status" aria-live="polite"><span className="sr-only">กำลังโหลดข้อมูล…</span>
    <table aria-hidden="true"><tbody>{Array.from({ length: rows }, (_, i) => <tr key={i}>{Array.from({ length: cols }, (_, j) => <td key={j}><Skeleton w={j === 2 ? '80%' : '60%'} /></td>)}</tr>)}</tbody></table></div>;
}
export function SkeletonCards({ n = 5 }: { n?: number }) {
  return <div className="tiles" role="status" aria-live="polite"><span className="sr-only">กำลังโหลดข้อมูล…</span>{Array.from({ length: n }, (_, i) => <div className="tile" key={i} aria-hidden="true"><Skeleton h={30} w="50%" /><br /><Skeleton w="80%" /></div>)}</div>;
}
