// Status badges on the shadcn Badge. ALWAYS text + icon (never colour only); the small second language sits under the main line.
import type { LucideIcon } from 'lucide-react';
import { Briefcase, CheckCircle2, CircleDot, FileSearch, Hourglass, Lock, MessageSquare, PauseCircle, Rocket, Search, Handshake, ArrowRightLeft, TrendingUp, Minus } from 'lucide-react';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { codeParts } from '@/labels';

type Icon = LucideIcon;
const LOOK: Record<string, { variant: NonNullable<BadgeProps['variant']>; icon: Icon }> = {
  'External Recruit': { variant: 'primary-light', icon: Briefcase }, 'Internal Promote': { variant: 'primary-light', icon: TrendingUp }, 'Internal Transfer': { variant: 'primary-light', icon: ArrowRightLeft },
  Hold: { variant: 'warning-light', icon: PauseCircle },
  Recruiting: { variant: 'info', icon: Search }, 'Review CV': { variant: 'info', icon: FileSearch }, Interview: { variant: 'info', icon: MessageSquare },
  Hiring: { variant: 'success', icon: Handshake }, Onboarding: { variant: 'success', icon: Rocket }, Closed: { variant: 'neutral', icon: Lock },
  'In Progress': { variant: 'info', icon: CircleDot }, 'Promote Done': { variant: 'success', icon: CheckCircle2 }, 'Transfer Done': { variant: 'success', icon: CheckCircle2 },
};
const FALLBACK = { variant: 'neutral', icon: CircleDot } as const;

/** Status badge: main text + small second language underneath (store HR: Thai main; others: English main). */
export function StatusBadge({ code, role }: { code?: string | null; role?: string }) {
  if (!code) return <Badge variant="neutral" aria-label="ไม่มีสถานะ"><Minus aria-hidden="true" />-</Badge>;
  const { main, sub } = codeParts(code, role);
  const { variant, icon: I } = LOOK[code] ?? FALLBACK;
  return <span className="inline-flex flex-col items-start gap-px"><Badge variant={variant}><I aria-hidden="true" />{main}</Badge>{sub && <small className="text-[10.5px] leading-tight text-muted-foreground">{sub}</small>}</span>;
}
/** "รอ TA": waiting for the recruitment team */
export function WaitBadge({ en, th }: { en: string; th: string }) {
  return <span className="inline-flex flex-col items-start gap-px"><Badge variant="warning-light"><Hourglass aria-hidden="true" />{en}</Badge><small className="text-[10.5px] leading-tight text-muted-foreground">{th}</small></span>;
}
/** "ไม่ว่าง": the position is filled / closed */
export const ClosedBadge = ({ text = 'ไม่ว่าง' }: { text?: string }) => <Badge variant="neutral"><CircleDot aria-hidden="true" />{text}</Badge>;
