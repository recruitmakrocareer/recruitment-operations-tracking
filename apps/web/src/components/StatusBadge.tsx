// Status badges on the shadcn Badge. ALWAYS text + icon (never colour only); the small second language sits under the main line.
import type { LucideIcon } from 'lucide-react';
import { Briefcase, CheckCircle2, CircleDot, FileSearch, Hourglass, Lock, MessageSquare, PauseCircle, Rocket, Search, Handshake, ArrowRightLeft, TrendingUp, Minus } from 'lucide-react';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { codeParts } from '@/labels';

type Icon = LucideIcon;
const LOOK: Record<string, { tone: NonNullable<BadgeProps['tone']>; icon: Icon }> = {
  'External Recruit': { tone: 'info', icon: Briefcase }, 'Internal Promote': { tone: 'info', icon: TrendingUp }, 'Internal Transfer': { tone: 'info', icon: ArrowRightLeft },
  Hold: { tone: 'warning', icon: PauseCircle },
  Recruiting: { tone: 'default', icon: Search }, 'Review CV': { tone: 'default', icon: FileSearch }, Interview: { tone: 'default', icon: MessageSquare },
  Hiring: { tone: 'success', icon: Handshake }, Onboarding: { tone: 'success', icon: Rocket }, Closed: { tone: 'neutral', icon: Lock },
  'In Progress': { tone: 'default', icon: CircleDot }, 'Promote Done': { tone: 'success', icon: CheckCircle2 }, 'Transfer Done': { tone: 'success', icon: CheckCircle2 },
};
const FALLBACK = { tone: 'neutral', icon: CircleDot } as const;

/** Status badge: main text + small second language underneath (store HR: Thai main; others: English main). */
export function StatusBadge({ code, role }: { code?: string | null; role?: string }) {
  if (!code) return <Badge tone="neutral" aria-label="ไม่มีสถานะ"><Minus aria-hidden="true" />-</Badge>;
  const { main, sub } = codeParts(code, role);
  const { tone, icon: I } = LOOK[code] ?? FALLBACK;
  return <span className="inline-flex flex-col items-start gap-px"><Badge tone={tone}><I aria-hidden="true" />{main}</Badge>{sub && <small className="text-[10.5px] leading-tight text-muted-foreground">{sub}</small>}</span>;
}
/** "รอ TA": waiting for the recruitment team */
export function WaitBadge({ en, th }: { en: string; th: string }) {
  return <span className="inline-flex flex-col items-start gap-px"><Badge tone="warning" className="border-warning"><Hourglass aria-hidden="true" />{en}</Badge><small className="text-[10.5px] leading-tight text-muted-foreground">{th}</small></span>;
}
/** "ไม่ว่าง": the position is filled / closed */
export const ClosedBadge = ({ text = 'ไม่ว่าง' }: { text?: string }) => <Badge tone="neutral" className="border-[#cdd2de]"><CircleDot aria-hidden="true" />{text}</Badge>;
