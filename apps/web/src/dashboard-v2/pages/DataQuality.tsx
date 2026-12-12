// Data Quality page (V2-P4). Stock only (as-of): the Date Range never reaches this page. Mock data.
// Two SEPARATE answers (like V1 /api/kpi + /api/vacancies): the KPI (authoritative, never recomputed from the table) and the list of positions behind it.
// The page compares the FULL scoped total of the list with the KPI (same scope, same filters, same refresh epoch); it never compares a locally filtered subset or the loaded rows.
// D17: closed records are in the denominator only; they never carry an issue, are never in the table or the code counts.
import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { cellLabel } from '@/labels';
import { DataCard, type CardState } from '../components/DataCard';
import { P4Table, type P4Col } from '../components/P4Table';
import { Big, Sub } from '../components/Metric';
import { nf, pct, useLang, useT } from '../ctx';
import { DQ_CODES } from '../dqRules';
import { L } from '../labels';
import { planLabel } from '../labelsP2';
import { dqCodeLabel, LP4 } from '../labelsP4';
import { dqReconcile } from '../p4Compute';
import type { DqKpi, DqList, DqRow } from '../p4Types';
import type { Plan } from '../types';
import { useNarrow } from '../useNarrow';
import type { PSlice } from '../usePipeline';

const OTHER = 'OTHER';
const isKnown = (c: string) => (DQ_CODES as readonly string[]).includes(c);
const TEMPLATE = 'minmax(130px,1.2fr) minmax(90px,.8fr) minmax(100px,1fr) minmax(80px,.7fr) minmax(110px,1fr) minmax(90px,.8fr) minmax(90px,.8fr) minmax(150px,1.3fr) 44px';
const Section = ({ id, title, sub, children, aside }: { id: string; title: string; sub: string; children: React.ReactNode; aside?: React.ReactNode }) =>
  <section aria-labelledby={`sec-${id}`} data-testid={`section-${id}`} className="mb-5">
    <div className="mb-2 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-border pb-1.5"><div><h2 id={`sec-${id}`} className="m-0 text-lg font-bold leading-tight text-[var(--navy)]">{title}</h2><p className="m-0 text-[13px] text-muted-foreground">{sub}</p></div>{aside}</div>{children}
  </section>;

export function DataQuality({ kpi, list, onRetry, onOpen }: { kpi: PSlice<DqKpi>; list: PSlice<DqList>; onRetry: () => void; onOpen: (r: DqRow) => void }) {
  const t = useT(), { lang, role } = useLang(), narrow = useNarrow(900), [chip, setChip] = useState('');
  const k = kpi.data, l = list.data;
  // an unusable KPI (missing / non-finite totals) is Insufficient Data, never 0 and never an all-clear
  const usable = !!k && Number.isFinite(k.total) && Number.isFinite(k.dqRows), kst: CardState = kpi.state === 'ok' && !usable ? 'insufficient' : kpi.state;
  const recon = dqReconcile(kpi, list);
  const rate = usable && k.total > 0 && k.dqRate !== null && Number.isFinite(k.dqRate) ? k.dqRate : null;
  const rows = l ? l.rows.filter(r => !chip || (chip === OTHER ? r.issues.some(c => !isKnown(c)) : r.issues.includes(chip))) : [];
  const chipLabel = chip ? t(chip === OTHER ? dqCodeLabel(OTHER) : dqCodeLabel(chip)) : '';
  const codeRows = k ? [...DQ_CODES.map(c => ({ code: c as string, count: k.codes[c] })), ...(k.other > 0 ? [{ code: OTHER, count: k.other }] : [])] : [];
  const cols: P4Col<DqRow>[] = [
    { id: 'store', head: t(LP4.grid.store), cell: r => <span data-testid="dq-store" className="break-words">{r.storeCode ? <span className="tabular-nums">{r.storeCode} · </span> : null}{r.storeName}</span> },
    { id: 'department', head: t(LP4.grid.department), cell: r => r.department },
    { id: 'position', head: t(LP4.grid.position), cell: r => r.position },
    { id: 'level', head: t(LP4.grid.level), cell: r => r.level },
    { id: 'plan', head: t(LP4.grid.plan), cell: r => r.plan ? t(planLabel(r.plan as Plan)) : <span data-testid="dq-plan-blank" className="text-muted-foreground">—</span> },
    { id: 'status', head: t(LP4.grid.status), cell: r => r.status ? cellLabel(r.status, role) : <span className="text-muted-foreground">—</span> },
    { id: 'recruiter', head: t(LP4.grid.recruiter), cell: r => r.recruiter ?? <span className="text-muted-foreground">—</span> },
    { id: 'issues', head: t(LP4.dq.colIssues), cell: r => <ul data-testid="dq-issues" className="m-0 list-none p-0">{r.issues.map(c => <li key={c} data-code={isKnown(c) ? c : OTHER}>⚠ {t(dqCodeLabel(c))}</li>)}</ul> },
  ];
  const lock = <Badge variant="secondary" size="lg" className="gap-1 text-[13px]" data-testid="dq-fixed"><Lock className="size-3" aria-hidden="true" />{t(L.secA.sub)}</Badge>;
  const warn = (id: string, text: string, tone: 'bad' | 'warn') => <p role="status" data-testid={id} className={cn('m-0 mb-2 flex items-start gap-1.5 rounded-md border px-3 py-2 text-sm', tone === 'bad' ? 'border-[var(--red)] bg-[#fdecea]' : 'border-[var(--yellow)] bg-[var(--yellow-l)]')}><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span>{text}</span></p>;
  return <>
    <Section id="dq-a" title={t(LP4.dq.title)} sub={t(LP4.dq.sub)} aside={lock}>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <DataCard id="dq-rows" accent="#DA3832" def={LP4.dq.rowsDef} title={t(LP4.dq.kpiRows)} state={kst} onRetry={onRetry} badges={{ stock: true, unit: 'records' }}>
          {k && usable && <><Big testid="dq-rows-value" unit={t(LP4.dq.unitRecords)}>{nf(k.dqRows, lang)}</Big><Sub>{t(LP4.dq.kpiOnly)}</Sub></>}
        </DataCard>
        <DataCard id="dq-rate" accent="#F6C24A" def={LP4.dq.rateDef} title={t(LP4.dq.kpiRate)} state={kst} onRetry={onRetry} badges={{ stock: true, unit: 'percent' }}>
          {k && usable && (rate === null ? <p data-testid="dq-rate-na" className="m-0 text-sm font-semibold text-[#8a5a00]">{t(LP4.dq.rateUnavailable)}</p> : <Big testid="dq-rate-value">{pct(rate, lang)}</Big>)}
          {k && usable && <Sub><span data-testid="dq-denom" data-total={k.total} data-closed={k.closed}>{t(LP4.dq.denom(k.total, k.closed))}</span></Sub>}
        </DataCard>
      </div>
      {kst === 'empty' && <p data-testid="dq-rate-empty-note" className="m-0 mt-2 text-sm text-muted-foreground">{t(LP4.dq.rateUnavailable)}</p>}
    </Section>
    <Section id="dq-codes" title={t(LP4.dq.codesTitle)} sub={t(LP4.dq.codesDef)}>
      <DataCard id="dq-codes" accent="#306FC7" title={t(LP4.dq.codesTitle)} state={kst} onRetry={onRetry} badges={{ stock: true, unit: 'records' }}>
        {k && usable && <div data-testid="dq-code-body"><ul role="list" aria-label={t(LP4.dq.codesTitle)} className="m-0 grid list-none grid-cols-1 gap-x-6 p-0 md:grid-cols-2">
          {codeRows.map(c => <li key={c.code} data-testid="dq-code" data-code={c.code} data-count={c.count} className="border-b border-border"><button type="button" data-testid="dq-code-btn" aria-pressed={chip === c.code} aria-label={t(LP4.dq.filterBy(t(dqCodeLabel(c.code)), c.count))} disabled={c.count === 0 && chip !== c.code} onClick={() => setChip(x => (x === c.code ? '' : c.code))}
            className={cn('flex min-h-11 w-full items-center justify-between gap-3 rounded px-1 py-1.5 text-left text-sm enabled:hover:bg-[var(--blue-l)] disabled:cursor-default', chip === c.code && 'bg-[var(--blue-l)] font-semibold')}><span className="min-w-0 break-words">{t(dqCodeLabel(c.code))}</span><b className="text-lg tabular-nums">{nf(c.count, lang)}</b></button></li>)}</ul>
          <Sub><span data-testid="dq-legend">{t(LP4.dq.legend)}</span></Sub></div>}
      </DataCard>
    </Section>
    <Section id="dq-table" title={t(LP4.dq.table)} sub={t(LP4.dq.tableSub)}>
      <DataCard id="dq-table" accent="#306FC7" title={t(LP4.dq.table)} state={list.state} onRetry={onRetry} badges={{ stock: true, unit: 'records' }} className="mb-5">
        {l && <div data-testid="dq-table-body" data-recon={recon} data-total={l.total} data-loaded={l.loaded}>
          {recon === 'insufficient' && warn('dq-warn', t(LP4.dq.insufficient), 'warn')}
          {recon === 'mismatch' && warn('dq-warn', t(LP4.dq.mismatch), 'bad')}
          {recon === 'incomplete' && warn('dq-warn', t(LP4.dq.incomplete), 'warn')}
          {recon === 'truncated' && warn('dq-warn', `${t(LP4.dq.truncated(l.loaded, l.total))}`, 'warn')}
          {recon === 'reconciled' && l.total > 0 && <p role="status" data-testid="dq-recon-ok" className="m-0 mb-2 inline-flex items-center gap-1 text-sm font-semibold text-[#2d7470]"><CheckCircle2 className="size-4" aria-hidden="true" />{t(LP4.dq.reconOk(l.total))}</p>}
          {recon === 'none' ? <p data-testid="dq-no-positions" className="m-0 py-6 text-center text-sm text-muted-foreground">{t(LP4.dq.noPositions)}</p>
            : recon === 'reconciled' && l.total === 0 ? <p data-testid="dq-positive" className="m-0 flex items-center justify-center gap-1.5 py-6 text-center text-sm font-semibold text-[#2d7470]"><CheckCircle2 className="size-4" aria-hidden="true" />{t(LP4.dq.positive)}</p>
            : l.rows.length > 0 && <>
              <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2" data-testid="dq-controls">
                <p data-testid="dq-shown" data-shown={rows.length} data-total={l.total} className="m-0 text-sm font-semibold"><Badge variant="secondary" size="lg" className="text-[13px]">{t(LP4.dq.shown(rows.length, l.total))}</Badge></p>
                {chip && <span data-testid="dq-chip" data-code={chip} className="inline-flex items-center gap-1 rounded-full border border-primary bg-[var(--blue-l)] py-0.5 pl-3 pr-1 text-[13px] font-medium">{t(LP4.dq.chipActive(chipLabel))}<button type="button" data-testid="dq-chip-clear" aria-label={t(LP4.dq.chipClear(chipLabel))} onClick={() => setChip('')} className="inline-flex size-11 items-center justify-center rounded-full hover:bg-white min-[1025px]:size-9"><X className="size-4" aria-hidden="true" /></button></span>}
                <span data-testid="dq-filter-note" className="text-[13px] text-muted-foreground">{t(LP4.dq.filterOnLoaded)}{l.truncated ? ` · ${t(LP4.dq.sortNote)}` : ''}</span>
              </div>
              {rows.length === 0 ? <p data-testid="dq-nomatch" className="m-0 py-6 text-center text-sm text-muted-foreground">{t(LP4.dq.noneMatch)}</p>
                : <P4Table testid="dq" label={t(LP4.dq.table)} cols={cols} template={TEMPLATE} rows={rows} narrow={narrow} onOpen={onOpen} viewLabel={r => t(LP4.dq.viewRecord(r.storeName, r.position))} />}
            </>}
        </div>}
      </DataCard>
    </Section>
  </>;
}
