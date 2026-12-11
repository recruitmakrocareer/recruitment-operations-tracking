// Page containers for Pipeline and Drill Down: each owns its data hook, so a page only fetches while it is on screen.
import type { CrumbLevel } from '../components/Breadcrumb';
import type { PipelineAdapter } from '../pipelineAdapter';
import type { DrillQuery, PlanFilter, StageKey } from '../pipelineTypes';
import type { Filters, MasterData, PreviewState, V2Role } from '../types';
import { useDrill, usePipeline } from '../usePipeline';
import { Drill } from './Drill';
import { Pipeline } from './Pipeline';

interface Common { adapter: PipelineAdapter; role: V2Role; filters: Filters; preview: PreviewState; nonce: number; onRetry: () => void }
export function PipelinePage({ onOpenDrill, ...c }: Common & { onOpenDrill: (plan: PlanFilter, stage: StageKey | '') => void }) {
  const slice = usePipeline(c.adapter, c.role, c.filters, c.preview, c.nonce);
  return <Pipeline slice={slice} onOpenDrill={onOpenDrill} onRetry={c.onRetry} />;
}
export function DrillPage({ drill, onDrill, master, root, onCrumb, clamped, ...c }: Common & { drill: DrillQuery; onDrill: (p: Partial<DrillQuery>) => void; master: MasterData | null; root: string; onCrumb: (l: CrumbLevel) => void; clamped: boolean }) {
  const slice = useDrill(c.adapter, c.role, c.filters, drill, c.preview, c.nonce);
  return <Drill slice={slice} drill={drill} onDrill={onDrill} filters={c.filters} stores={master?.stores ?? []} root={root} onCrumb={onCrumb} onRetry={c.onRetry} clamped={clamped} />;
}
