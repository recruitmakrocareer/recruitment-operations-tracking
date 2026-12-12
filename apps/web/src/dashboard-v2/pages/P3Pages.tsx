// Page containers for Workload and Aging: each owns its data hook, so a page only fetches while it is on screen.
import type { AgingBucket } from '../agingClassify';
import type { P3Adapter } from '../p3Adapter';
import type { TopItem } from '../p3Types';
import type { ResolvedRange } from '../dates';
import type { FlowData, Filters, PreviewState, V2Role } from '../types';
import type { Slice } from '../useOverview';
import { useAgingStock, useWorkload } from '../useP3';
import { Aging } from './Aging';
import { Workload } from './Workload';

interface Common { adapter: P3Adapter; role: V2Role; filters: Filters; preview: PreviewState; nonce: number; onRetry: () => void }
export function WorkloadPage({ onDrill, ...c }: Common & { onDrill: (recruiter: string | null) => void }) {
  const slice = useWorkload(c.adapter, c.role, c.filters, c.preview, c.nonce);
  return <Workload slice={slice} onDrill={onDrill} onRetry={c.onRetry} />;
}
export function AgingPage({ flow, range, today, onRange, onBucket, onTop, ...c }: Common & { flow: Slice<FlowData>; range: ResolvedRange; today: string; onRange: (r: ResolvedRange) => void; onBucket: (b: AgingBucket) => void; onTop: (i: TopItem) => void }) {
  const slice = useAgingStock(c.adapter, c.role, c.filters, c.preview, c.nonce);
  return <Aging slice={slice} flow={flow} range={range} today={today} onRange={onRange} onBucket={onBucket} onTop={onTop} onRetry={c.onRetry} />;
}
