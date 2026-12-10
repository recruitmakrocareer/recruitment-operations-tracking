// Open positions by Fulfillment Plan: five groups that add up to the open total, with closed positions kept apart.
// The numbers come straight from /api/kpi `by_plan` (no new formula on the web side).
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { codeParts, T } from '@/labels';
import { CLOSED_KEY, OPEN_PLAN_KEYS, PLAN_COLOR } from './config';

export function PlanStrip({ byPlan, open, onDrill }: { byPlan: Record<string, number>; open: number; onDrill: (qs: string) => void }) {
  const extra = Object.keys(byPlan).filter(k => k !== CLOSED_KEY && !(OPEN_PLAN_KEYS as readonly string[]).includes(k));
  const keys = [...OPEN_PLAN_KEYS, ...extra];
  const items = keys.map(k => ({ key: k, n: byPlan[k] ?? 0 }));
  const sum = items.reduce((a, i) => a + i.n, 0); const closed = byPlan[CLOSED_KEY] ?? 0;
  const label = (k: string) => (k === '__none__' ? T.dash.noPlan : codeParts(k).main);
  const sub = (k: string) => (k === '__none__' ? undefined : codeParts(k).sub || undefined); // the other language, as a tooltip
  const drill = (k: string) => onDrill(new URLSearchParams({ plan: k, open: '1' }).toString());
  return <Card data-testid="plan-strip">
    <CardHeader><CardTitle>{T.dash.planTitle}</CardTitle></CardHeader>
    <CardContent className="flex flex-col gap-3">
      <div role="img" aria-label={T.dash.planBar} className="flex h-3 w-full overflow-hidden rounded-full bg-secondary">
        {items.filter(i => i.n > 0).map(i => <i key={i.key} className="block h-full" style={{ width: `${(i.n / Math.max(1, sum)) * 100}%`, background: PLAN_COLOR[i.key] ?? 'var(--plan-none)' }} />)}
      </div>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {items.map(i => <li key={i.key}><button type="button" data-plan={i.key} onClick={() => drill(i.key)} title={T.common.clickToOpen}
          className="flex w-full items-center gap-2 rounded-md border-0 bg-transparent px-1.5 py-1 text-left text-xs hover:bg-secondary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40">
          <i aria-hidden="true" className="block size-3 shrink-0 rounded-sm" style={{ background: PLAN_COLOR[i.key] ?? 'var(--plan-none)' }} />
          <span className="min-w-0 flex-1 break-words text-muted-foreground" title={sub(i.key)}>{label(i.key)}</span>
          <b className="tabular-nums text-foreground" data-n={i.n}>{i.n}</b><span className="text-muted-foreground">{T.units.item}</span></button></li>)}
      </ul>
      <p data-testid="plan-sum" data-sum={sum} data-open={open} className="m-0 border-t border-border pt-2 text-xs font-semibold text-foreground">{T.dash.planSum(sum)}</p>
      {sum !== open && <p role="alert" className="m-0 text-xs font-semibold text-destructive">{T.dash.planMismatch(sum, open)}</p>}
      <p data-testid="plan-closed" data-closed={closed} className="m-0 rounded-md border border-dashed border-border bg-secondary/40 px-2 py-1.5 text-xs text-muted-foreground">
        <button type="button" data-plan={CLOSED_KEY} onClick={() => onDrill(new URLSearchParams({ open: '0' }).toString())} className="inline-flex min-h-6 items-center border-0 bg-transparent p-0 text-left text-xs text-muted-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40">{T.dash.planClosed(closed)}</button></p>
    </CardContent>
  </Card>;
}
