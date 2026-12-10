// Pipeline page (C3a): External pipeline (TA) + Internal (Promote / Transfer). Numbers come straight from /api/kpi (`pipeline`, `pipeline_internal`),
// which follows Region / Store / Department. Every bar opens the list with the same filter set. No new KPI is calculated here.
import { BarCard } from '@/components/BarCard';
import { T, codeParts } from '@/labels';
import { DashGate } from '../DashGate';
import { useDash } from '../DashContext';

const NONE = '__none__'; // the value /api/kpi and /api/vacancies read as "none"
const NO_STATUS_KEY = 'ยังไม่ระบุสถานะ'; // key sent by /api/kpi (shown through T.dash.noStatus)

/** a pipeline status in the viewer's language; the other language goes to the tooltip (never "EN · TH" on one line) */
export function pipelineLabel(key: string): { label: string; title?: string } {
  if (key === NO_STATUS_KEY) return { label: T.dash.noStatus };
  const { main, sub } = codeParts(key);
  return { label: main, title: sub ? `${main} · ${sub}` : undefined };
}
const bi = (o: Record<string, string>) => new URLSearchParams(o).toString();

export function PipelinePage() {
  const d = useDash();
  return <DashGate>{({ kpi }) => {
    const ext = Object.entries((kpi.pipeline ?? {}) as Record<string, number>); const int = Object.entries((kpi.pipeline_internal ?? {}) as Record<string, number>);
    const internalLabel = (key: string) => (T.dash.internalKeys as Record<string, string>)[key] ?? key;
    return <div className="tiles" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))' }} data-testid="pipeline-page">
      <BarCard title={T.dash.pipeline} color="var(--blue)" empty={T.dash.cardEmpty}
        items={ext.map(([key, v]) => { const l = pipelineLabel(key); return { key, label: l.label, title: l.title, value: v, unit: T.units.item, drill: () => d.drill(bi({ group: 'external', cycle: 'open', status: key === NO_STATUS_KEY ? NONE : key })) }; })} />
      <BarCard title={T.dash.internal} color="var(--green)" empty={T.dash.cardEmpty}
        items={int.map(([key, v]) => ({ key, label: internalLabel(key), value: v, unit: T.units.item,
          drill: () => d.drill(key === 'In Progress' ? bi({ group: 'internal', status: 'In Progress' }) : key === 'Done' ? bi({ group: 'internal', status: '__done__', open: '0' }) : bi({ group: 'internal', status: '__done__', cycle: 'open' })) }))} />
    </div>;
  }}</DashGate>;
}
