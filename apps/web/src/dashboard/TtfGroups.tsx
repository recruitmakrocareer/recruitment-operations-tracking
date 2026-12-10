// Time to Fill by plan group (C2b). Shows what the server sent in time_to_fill_by_group: no target, no pass / fail. Always "indicative only".
import { Badge } from '@/components/ui/badge';
import { T, TTF_MIN_SAMPLE } from '@/labels';

interface G { cycles: number; avg_days: number | null }
export function TtfGroups({ groups }: { groups: { external: G; internal: G } }) {
  const L = T.dash.ttfGroups;
  const row = (id: 'external' | 'internal', label: string, g: G, color: string) => <li key={id} data-group={id} data-cycles={g.cycles} className="flex items-baseline justify-between gap-3 border-b border-border py-2 last:border-b-0">
    <span className="inline-flex min-w-0 items-center gap-2 text-sm"><i aria-hidden="true" className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: color }} /><span className="break-words">{label}</span></span>
    <span className="text-right"><b className="text-2xl font-bold tabular-nums">{g.avg_days === null ? '-' : g.avg_days}</b> <small className="text-xs text-muted-foreground">{T.units.day}</small>
      <small className="block text-xs text-muted-foreground">{g.cycles === 0 ? L.none : L.cycles(g.cycles)}{g.cycles > 0 && g.cycles < TTF_MIN_SAMPLE ? ` · ${T.dash.indicative}` : ''}</small></span>
  </li>;
  return <section className="card" data-testid="ttf-groups" aria-label={L.title}>
    <h3 className="flex flex-wrap items-center gap-2">{L.title}<Badge variant="warning-light" data-testid="ttf-indicative">{T.dash.indicative}</Badge></h3>
    <ul className="m-0 list-none p-0">{row('external', L.external, groups.external, 'var(--blue)')}{row('internal', L.internal, groups.internal, 'var(--green)')}</ul>
    <p className="mt-2 text-xs text-muted-foreground">{L.note}</p>
  </section>;
}
