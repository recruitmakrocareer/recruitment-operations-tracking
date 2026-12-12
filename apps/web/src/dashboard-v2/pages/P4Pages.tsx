// Page containers for Data Quality and Position: each owns its data hooks, so a page only fetches while it is on screen.
import type { P4Adapter } from '../p4Adapter';
import type { DqRow, PosRow } from '../p4Types';
import type { Filters, PreviewState, V2Role } from '../types';
import { useDqKpi, useDqList, usePosition } from '../useP4';
import { DataQuality } from './DataQuality';
import { Position } from './Position';

interface Common { adapter: P4Adapter; role: V2Role; filters: Filters; preview: PreviewState; nonce: number; onRetry: () => void }
export function QualityPage({ onOpen, ...c }: Common & { onOpen: (r: DqRow) => void }) {
  const kpi = useDqKpi(c.adapter, c.role, c.filters, c.preview, c.nonce), list = useDqList(c.adapter, c.role, c.filters, c.preview, c.nonce);
  return <DataQuality kpi={kpi} list={list} onRetry={c.onRetry} onOpen={onOpen} />;
}
export function PositionPage({ positionKey, onSelect, onOpen, ...c }: Common & { positionKey: string; onSelect: (k: string) => void; onOpen: (r: PosRow) => void }) {
  const slice = usePosition(c.adapter, c.role, c.filters, positionKey, c.preview, c.nonce);
  return <Position slice={slice} positionKey={positionKey} onSelect={onSelect} onOpen={onOpen} onRetry={c.onRetry} />;
}
