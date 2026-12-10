// shadcn/ui Tooltip (https://ui.shadcn.com/docs/components/tooltip); no animation
import * as React from 'react';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { cn } from '@/lib/utils';
export const TooltipProvider = TooltipPrimitive.Provider;
export const Tooltip = TooltipPrimitive.Root;
export const TooltipTrigger = TooltipPrimitive.Trigger;
export const TooltipContent = React.forwardRef<React.ElementRef<typeof TooltipPrimitive.Content>, React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Content>>(({ className, sideOffset = 4, ...props }, ref) => (
  <TooltipPrimitive.Portal><TooltipPrimitive.Content ref={ref} sideOffset={sideOffset} className={cn('z-50 max-w-xs rounded-md bg-[var(--navy)] px-3 py-1.5 text-xs text-white shadow-md', className)} {...props} /></TooltipPrimitive.Portal>
));
TooltipContent.displayName = 'TooltipContent';

/**
 * ⓘ info tip that works on a touch screen: a tap / click toggles it, hover (mouse) and keyboard focus open it,
 * Esc or a tap outside closes it. Built on Radix Popover (a Radix Tooltip never opens on a tap).
 * The box is kept inside the screen (collision padding) and below the sticky header, so it never covers the tabs.
 */
export function InfoTip({ trigger, children, className }: { trigger: React.ReactElement; children: React.ReactNode; className?: string }) {
  const [open, setOpen] = React.useState(false); const byPointer = React.useRef(false);
  const header = typeof document !== 'undefined' && open ? Math.max(0, document.querySelector('header')?.getBoundingClientRect().bottom ?? 0) : 0;
  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild
        onPointerEnter={(e: React.PointerEvent) => { if (e.pointerType === 'mouse') setOpen(true); }}
        onPointerLeave={(e: React.PointerEvent) => { if (e.pointerType === 'mouse') setOpen(false); }}
        onPointerDown={() => { byPointer.current = true; }}
        onFocus={() => { if (!byPointer.current) setOpen(true); byPointer.current = false; }} /* keyboard / script focus opens it; a tap or click opens it through the click toggle instead */
        onBlur={() => setOpen(false)}>{trigger}</PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content role="tooltip" side="bottom" align="center" sideOffset={6} collisionPadding={{ top: header + 8, right: 8, bottom: 8, left: 8 }}
          onOpenAutoFocus={e => e.preventDefault()} onCloseAutoFocus={e => e.preventDefault()}
          className={cn('z-50 w-max max-w-[min(20rem,calc(100vw-16px))] whitespace-normal break-words rounded-md bg-[var(--navy)] px-3 py-2 text-xs text-white shadow-md focus-visible:outline-none', className)}>{children}</PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
