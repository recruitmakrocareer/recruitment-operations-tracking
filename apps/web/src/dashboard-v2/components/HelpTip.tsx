// Reusable accessible help (KPI definitions, Small Sample explanation).
// Trigger is a real <button>. Opens on: mouse hover, keyboard focus, click / tap / Enter / Space (click pins it open so it also works without hover).
// Closes on: Escape, outside click / tap, leaving (when not pinned), blur (when not pinned). Focus stays on (or returns to) the trigger.
// Semantics: disclosure pattern (button aria-expanded + aria-controls while open -> role=region). Deliberately NO aria-haspopup (Radix Trigger would add "dialog", which this non-modal region is not), hence Popover.Anchor + own button.
// Content is a non-modal Radix Popover (collision-aware, viewport-limited height, scrolls internally on short viewports). No native title attribute.
import { useId, useRef, useState, type ReactNode } from 'react';
import { Info } from 'lucide-react';
import { Anchor as PopoverAnchor } from '@radix-ui/react-popover';
import { Popover, PopoverContent } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

export function HelpTip({ name, content, testid, children, className, triggerClassName }: { name: string; content: ReactNode; testid: string; children?: ReactNode; className?: string; triggerClassName?: string }) {
  const trig = useRef<HTMLButtonElement>(null), [open, setOpen] = useState(false), pinned = useRef(false), uid = useId(), id = `${uid}-help`;
  const show = () => setOpen(true);
  const hide = () => { pinned.current = false; setOpen(false); };
  return <Popover open={open} onOpenChange={o => { if (!o) hide(); else show(); }}>
        <PopoverAnchor asChild>
          <button ref={trig} type="button" data-testid={testid} aria-label={name} aria-expanded={open} aria-controls={open ? id : undefined}
            onPointerEnter={e => { if (e.pointerType === 'mouse') show(); }} onPointerLeave={e => { if (e.pointerType === 'mouse' && !pinned.current) setOpen(false); }}
            onFocus={e => { if (e.currentTarget.matches(':focus-visible')) show(); }} onBlur={() => { if (!pinned.current) setOpen(false); }}
            onClick={e => { e.preventDefault(); if (pinned.current) hide(); else { pinned.current = true; show(); } }}
            className={cn(children ? 'inline-flex items-center rounded' : '-my-1 inline-flex size-7 shrink-0 items-center justify-center rounded text-muted-foreground max-lg:-my-2 max-lg:size-11', triggerClassName)}>
            {children ?? <Info className="size-3.5" aria-hidden="true" />}
          </button>
        </PopoverAnchor>
    <PopoverContent id={id} data-testid={`${testid}-content`} role="region" aria-label={name} side="bottom" align="start" sideOffset={4} collisionPadding={8} avoidCollisions
      onInteractOutside={e => { if (trig.current?.contains(e.target as Node)) e.preventDefault(); }} onOpenAutoFocus={e => e.preventDefault()} onCloseAutoFocus={e => e.preventDefault()}
      onPointerEnter={show} onPointerLeave={() => { if (!pinned.current) setOpen(false); }}
      className={cn('v2-pop max-h-[min(var(--radix-popover-content-available-height),20rem)] w-72 max-w-[calc(100vw-1rem)] overflow-auto p-3 text-[13px] leading-snug', className)}>{content}</PopoverContent>
  </Popover>;
}
