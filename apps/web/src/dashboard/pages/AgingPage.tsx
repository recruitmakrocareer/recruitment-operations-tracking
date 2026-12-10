// Aging page (C3a): open records by days since recruiting started. Numbers come straight from /api/kpi (`aging`, already computed on the server).
import { BarCard } from '@/components/BarCard';
import { T } from '@/labels';
import { DashGate } from '../DashGate';
import { useDash } from '../DashContext';

const NOT_STARTED = 'ยังไม่เริ่มสรรหา'; // key sent by /api/kpi (shown through T.dash.notStarted)

export function AgingPage() {
  const d = useDash();
  return <DashGate>{({ kpi }) => <div className="tiles" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))' }} data-testid="aging-page">
    <BarCard title={T.dash.aging} color="var(--yellow)" empty={T.dash.cardEmpty}
      items={Object.entries((kpi.aging ?? {}) as Record<string, number>).map(([key, v]) => ({ key, label: key === NOT_STARTED ? T.dash.notStarted : key, value: v, unit: T.units.item,
        drill: () => d.drill(new URLSearchParams({ aging: key === NOT_STARTED ? 'not_started' : key }).toString()) }))} />
  </div>}</DashGate>;
}
