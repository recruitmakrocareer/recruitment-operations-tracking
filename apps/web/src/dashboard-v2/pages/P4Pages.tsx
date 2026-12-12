// Page containers for Data Quality and Position: each owns its data hooks, so a page only fetches while it is on screen.
import type { P4Adapter } from '../p4Adapter';
import type { DqRow } from '../p4Types';
import type { Filters, PreviewState, V2Role } from '../types';
import { useDqKpi, useDqList } from '../useP4';
import { DataQuality } from './DataQuality';

interface Common { adapter: P4Adapter; role: V2Role; filters: Filters; preview: PreviewState; nonce: number; onRetry: () => void }
export function QualityPage({ onOpen, ...c }: Common & { onOpen: (r: DqRow) => void }) {
  const kpi = useDqKpi(c.adapter, c.role, c.filters, c.preview, c.nonce), list = useDqList(c.adapter, c.role, c.filters, c.preview, c.nonce);
  return <DataQuality kpi={kpi} list={list} onRetry={c.onRetry} onOpen={onOpen} />;
}
