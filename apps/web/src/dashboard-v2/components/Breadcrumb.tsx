// Drill Down breadcrumb. Root = Authorized Scope Root (D12): never a hard-coded "Country". Levels: Root > Region > Store > Department > Position.
import { ChevronRight } from 'lucide-react';
import { useT } from '../ctx';
import { LP2 } from '../labelsP2';

export type CrumbLevel = 'root' | 'region' | 'store' | 'department' | 'position';
export interface Crumb { level: CrumbLevel; label: string }
export function Breadcrumb({ crumbs, onGo }: { crumbs: Crumb[]; onGo: (l: CrumbLevel) => void }) {
  const t = useT();
  return <nav aria-label={t(LP2.drill.crumbs)} data-testid="breadcrumb"><ol className="m-0 flex list-none flex-wrap items-center gap-x-1 gap-y-1 p-0 text-sm">
    {crumbs.map((c, i) => { const last = i === crumbs.length - 1;
      return <li key={c.level} className="flex min-w-0 items-center gap-1" data-crumb={c.level}>
        {i > 0 && <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
        {last ? <span aria-current="page" className="min-w-0 break-words font-semibold text-foreground">{c.label}</span>
          : <button type="button" aria-label={t(LP2.drill.crumbGo(c.label))} onClick={() => onGo(c.level)} className="min-h-9 min-w-0 break-words rounded px-1 font-medium text-primary underline max-lg:min-h-11">{c.label}</button>}
      </li>; })}
  </ol></nav>;
}
