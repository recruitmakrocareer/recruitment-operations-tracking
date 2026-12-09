import type { ReactNode } from 'react';

/** table with a sticky header; on narrow screens every row becomes a card (td[data-label] shows the column name) */
export function DataTable({ head, children, label }: { head: ReactNode; children: ReactNode; label: string }) {
  return <div className="tablewrap"><table className="dt" aria-label={label}><thead><tr>{head}</tr></thead><tbody>{children}</tbody></table></div>;
}
