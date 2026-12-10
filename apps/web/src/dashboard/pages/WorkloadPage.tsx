// Workload page: open positions and their average age per Recruiter. Numbers come straight from /api/kpi (`workload`, averages computed on the server).
// AREA_HR only sees the work inside their own scope, so the page says so (it is not a Recruiter's full workload).
import { BarCard } from '@/components/BarCard';
import { Badge } from '@/components/ui/badge';
import { KPI, T, biParts } from '@/labels';
import { DashGate } from '../DashGate';
import { useDash } from '../DashContext';

const NONE = '__none__'; // the value /api/vacancies reads as "no Recruiter"

export function WorkloadPage() {
  const d = useDash(); const scope = biParts(KPI.workloadScope); const title = biParts(KPI.workloadTitle);
  return <DashGate>{({ kpi }) => <>
    {d.me.role === 'AREA_HR' && <p role="note" data-testid="workload-scope" title={scope.sub} className="m-0 rounded-md border border-dashed border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">{scope.main}</p>}
    <div className="tiles" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))' }} data-testid="workload-page">
      <BarCard title={<span title={title.sub}>{title.main}</span>} color="var(--blue)" empty={biParts(KPI.workloadEmpty).main}
        items={((kpi.workload ?? []) as Record<string, any>[]).map(w => { const nt = KPI.workloadNote(w.avg_aging, w.aging_n ?? 0); const name = w.recruiter ?? T.dash.noRecruiterBar;
          return { key: w.recruiter ?? NONE, label: <>{name}{w.unlisted && <> <Badge variant="warning-light" size="sm" className="ml-1.5" title={T.common.notListedHint}>{T.common.notListed}</Badge></>}</>,
            title: `${name} · ${biParts(nt).main} / ${biParts(nt).sub}`, value: w.open, unit: T.units.item, drill: () => d.drill(new URLSearchParams({ open: '1', recruiter: w.recruiter ?? NONE }).toString()), note: w.avg_aging === null ? '-' : biParts(nt).main }; })} />
    </div>
  </>}</DashGate>;
}
