// Pipeline stage rows: label (+ Auto / Manual badge for internal steps), count, share of the pipeline total, proportional bar. Each row opens Drill Down.
// Count and share are always printed as text; the bar is decoration (never colour / length alone).
import { Badge } from '@/components/ui/badge';
import { nf, pct, useLang, useT } from '../ctx';
import { LP2, STAGE } from '../labelsP2';
import { STAGE_MODE, type IntStage, type StageCount, type StageKey } from '../pipelineTypes';

export function StageList({ stages, total, onOpen, testid, accent = '#306FC7' }: { stages: StageCount[]; total: number; onOpen: (s: StageKey) => void; testid: string; accent?: string }) {
  const t = useT(), { lang } = useLang();
  return <ul data-testid={testid} className="m-0 list-none p-0">
    {stages.map(s => { const label = t(STAGE[s.stage]), share = total > 0 ? s.count / total : 0, mode = STAGE_MODE[s.stage as IntStage];
      return <li key={s.stage} className="border-b border-border last:border-b-0">
        <button type="button" data-testid={`stage-${s.stage}`} data-count={s.count} disabled={s.count === 0} aria-label={t(LP2.pipe.openStage(label, s.count))} onClick={() => onOpen(s.stage)}
          className="grid min-h-12 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded px-1 py-2 text-left enabled:hover:bg-[var(--blue-l)] disabled:cursor-default max-lg:min-h-12">
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-sm"><span className="min-w-0 break-words font-medium">{label}</span>
            {mode && <Badge variant={mode === 'auto' ? 'primary-light' : 'secondary'} size="sm" className="text-xs" data-badge={mode}>{t(mode === 'auto' ? LP2.pipe.auto : LP2.pipe.manual)}</Badge>}</span>
          <span className="text-right text-sm"><b data-testid={`count-${s.stage}`} className="text-lg tabular-nums">{nf(s.count, lang)}</b> <span data-testid={`share-${s.stage}`} className="text-[13px] text-muted-foreground">{pct(share, lang)}</span></span>
          <span aria-hidden="true" className="col-span-2 block h-1.5 overflow-hidden rounded-full bg-[var(--grey-l)]"><span className="block h-full rounded-full" style={{ width: `${Math.round(share * 100)}%`, background: accent }} /></span>
        </button></li>; })}
  </ul>;
}
