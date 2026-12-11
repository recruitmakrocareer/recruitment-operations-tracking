// Open by Fulfillment Plan: ONE stacked bar (recharts) with in-bar values, tooltip (hover / tap), and a legend that is the text alternative:
// swatch + name + count + share, plus a total line that reconciles to Open Vacancies. Category is never colour-only (names + values are always printed).
import { Bar, BarChart, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { PLANS, type Plan } from '../types';
import { L } from '../labels';
import { nf, pct, useLang, useT } from '../ctx';

export const PLAN_HEX: Record<Plan, string> = { 'External Recruit': '#306FC7', 'Internal Promote': '#43938F', 'Internal Transfer': '#8bc2be', Hold: '#F6C24A', 'No Plan': '#9aa5b8' };
const OUTLINE = '#4b5568'; // 1px segment outline: boundaries stay >= 3:1 against white / each other even where a light fill is not
const lum = (hex: string) => { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
/** label colour with the higher contrast on a fill: white or ink #1d2433 */
export const inkOn = (fill: string) => { const l = lum(fill), w = 1.05 / (l + 0.05), d = (l + 0.05) / (lum('#1d2433') + 0.05); return w >= d ? '#ffffff' : '#1d2433'; };

export function PlanBar({ byPlan, open }: { byPlan: Record<Plan, number>; open: number }) {
  const t = useT(), { lang } = useLang();
  const row = Object.fromEntries(PLANS.map(p => [p, byPlan[p]])), total = PLANS.reduce((a, p) => a + byPlan[p], 0);
  const share = (n: number) => pct(open ? n / open : 0, lang);
  const Tip = ({ active, payload }: { active?: boolean; payload?: { dataKey?: string; value?: number }[] }) => {
    if (!active || !payload?.length) return null; const p = payload[0].dataKey as Plan, n = Number(payload[0].value);
    return <div data-testid="plan-tip" className="rounded-md border border-border bg-white px-2.5 py-1.5 text-[13px] shadow-md"><b>{t(L.plans[p])}</b>: {nf(n, lang)} · {share(n)}</div>;
  };
  return <div data-testid="plan-bar">
    <div className="h-9 w-full" role="img" aria-label={PLANS.map(p => `${t(L.plans[p])} ${nf(byPlan[p], lang)}`).join(', ')}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart data={[row]} layout="vertical" margin={{ top: 0, right: 1, bottom: 0, left: 1 }} barCategoryGap={0}>
          <XAxis type="number" hide domain={[0, Math.max(open, 1)]} /><YAxis type="category" hide dataKey={() => ''} />
          <Tooltip cursor={false} content={<Tip />} wrapperStyle={{ zIndex: 30, outline: 'none' }} allowEscapeViewBox={{ x: false, y: true }} />
          {PLANS.map(p => <Bar key={p} dataKey={p} stackId="plan" isAnimationActive={false} fill={PLAN_HEX[p]} stroke={OUTLINE} strokeWidth={1}>
            <LabelList dataKey={p} content={((props: { x?: number | string; y?: number | string; width?: number | string; height?: number | string; value?: unknown }) => { const w = Number(props.width), n = Number(props.value); return w >= 26 && n > 0 ? <text x={Number(props.x) + w / 2} y={Number(props.y) + Number(props.height) / 2} textAnchor="middle" dominantBaseline="central" fontSize={13} fontWeight={700} fill={inkOn(PLAN_HEX[p])}>{n}</text> : <g />; }) as never} />
          </Bar>)}
        </BarChart>
      </ResponsiveContainer>
    </div>
    <ul className="m-0 mt-3 grid list-none grid-cols-1 gap-x-6 gap-y-1 p-0 sm:grid-cols-2">
      {PLANS.map(p => <li key={p} data-plan={p} data-count={byPlan[p]} title={`${t(L.plans[p])}: ${nf(byPlan[p], lang)} · ${share(byPlan[p])}`} className="flex items-center justify-between gap-2 text-sm"><span className="inline-flex min-w-0 items-center gap-2"><i aria-hidden="true" className="inline-block size-3 shrink-0 rounded-sm border" style={{ background: PLAN_HEX[p], borderColor: OUTLINE }} /><span className="break-words">{t(L.plans[p])}</span></span><span className="shrink-0 tabular-nums"><b>{nf(byPlan[p], lang)}</b> <span className="text-[13px] text-muted-foreground">· {share(byPlan[p])}</span></span></li>)}
    </ul>
    <p data-testid="plan-total" data-total={total} className="m-0 mt-2 border-t border-border pt-1.5 text-[13px] text-muted-foreground">{t(L.planTotal(total))}</p>
  </div>;
}
