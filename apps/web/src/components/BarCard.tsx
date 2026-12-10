// Card with clickable horizontal bars (Dashboard breakdowns). Every bar is a button that drills into the list.
import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { T } from '@/labels';

export interface BarItem { key: string; label: ReactNode; value: number; unit: string; drill: () => void; note?: ReactNode; extra?: ReactNode; /** full text for the tooltip when the label is cut */ title?: string }
export function BarCard({ title, items, color, empty }: { title: ReactNode; items: BarItem[]; color: string; empty?: ReactNode }) {
  const mx = Math.max(1, ...items.map(i => i.value));
  return <Card>
    <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
    <CardContent className="flex flex-col gap-0.5">
      {items.length === 0 && <small className="text-muted-foreground">{empty}</small>}
      {items.map(i => <button key={i.key} type="button" onClick={i.drill} title={T.common.clickToOpen}
        className="flex w-full items-center gap-2 rounded-md border-0 bg-transparent px-1.5 py-1 text-left text-xs hover:bg-secondary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40">
        <em title={i.title ?? (typeof i.label === 'string' ? i.label : undefined)} className="min-w-24 max-w-40 shrink-0 truncate not-italic text-muted-foreground">{i.label}</em>
        <i className="block h-3 min-w-[3px] rounded-full" style={{ width: `${(i.value / mx) * 55}%`, background: color }} />
        <span className="font-semibold text-foreground">{i.value}</span><span className="text-muted-foreground">{i.unit}</span>
        {i.note && <small title={i.title} className="min-w-0 break-words text-muted-foreground">{i.note}</small>}{i.extra}
        <ChevronRight className="ml-auto size-3.5 shrink-0 text-primary" aria-hidden="true" />
      </button>)}
    </CardContent>
  </Card>;
}
