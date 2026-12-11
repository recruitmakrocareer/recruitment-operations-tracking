// Time to Fill presentation contract (mock). Mirrors the validated V1 rule: TTF_MIN_SAMPLE = 10 (apps/web/src/labels.ts, dashboard/TtfGroups.tsx).
//   0 eligible cycles -> "Not enough data" (never 0 days) | 1..9 -> calculated average + Small Sample Warning | >= 10 -> average.
import { TTF_MIN_SAMPLE } from '@/labels';
export type TtfKind = 'none' | 'small' | 'ok';
export interface TtfView { kind: TtfKind; avgDays: number | null; n: number }
export const ttfView = (avgDays: number | null, n: number): TtfView =>
  n <= 0 || avgDays === null ? { kind: 'none', avgDays: null, n: Math.max(0, n) } : { kind: n < TTF_MIN_SAMPLE ? 'small' : 'ok', avgDays, n };
export { TTF_MIN_SAMPLE };
