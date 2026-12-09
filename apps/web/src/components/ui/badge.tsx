// Badge ported from ReUI (MIT, Keenthemes Inc) — vendor/21st/reui-badge/badge.tsx, https://reui.io/r/badge.json
// Changes: @base-ui/react (useRender / mergeProps) -> Radix Slot (`asChild`); ReUI colour tokens re-mapped to CP AXTRA (AA contrast);
// solid warning uses dark text (white on yellow fails AA); added `neutral` (grey) for closed / "not vacant"; dark-mode variants dropped; no animation.
import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  [
    'relative inline-flex shrink-0 items-center justify-center w-fit border border-transparent font-medium whitespace-nowrap outline-none',
    'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50',
    '[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-3',
  ],
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground',
        outline: 'border-border bg-transparent text-foreground',
        secondary: 'bg-secondary text-secondary-foreground',
        neutral: 'border-[#cdd2de] bg-[var(--st-closed-bg)] text-[var(--st-closed-ink)]',
        info: 'bg-info text-white',
        success: 'bg-success text-white',
        warning: 'bg-warning text-warning-foreground',
        destructive: 'bg-destructive text-white',
        'primary-light': 'border-primary/25 bg-primary/10 text-[var(--blue-d)]',
        'warning-light': 'border-warning bg-[var(--st-wait-bg)] text-warning-foreground',
        'success-light': 'border-success/30 bg-success/10 text-success',
        'info-light': 'border-info/25 bg-info/10 text-[var(--blue-d)]',
        'destructive-light': 'border-destructive/30 bg-destructive/10 text-[var(--red-d)]',
        'primary-outline': 'border-border bg-background text-primary',
        'warning-outline': 'border-border bg-background text-warning-foreground',
        'success-outline': 'border-border bg-background text-success',
        'info-outline': 'border-border bg-background text-[var(--blue-d)]',
        'destructive-outline': 'border-border bg-background text-[var(--red-d)]',
      },
      size: {
        xs: 'px-1 py-0.5 text-[0.6rem] leading-none h-4 min-w-4 gap-1',
        sm: 'px-1 py-0.5 text-[0.625rem] leading-none h-[18px] min-w-[18px] gap-1',
        default: 'px-1.5 py-0.5 text-xs h-5 min-w-5 gap-1',
        lg: 'px-1.5 py-0.5 text-xs h-[22px] min-w-[22px] gap-1',
        xl: 'px-2 py-1 text-sm h-6 min-w-6 gap-1.5',
      },
      /** `default`: small radius. `full`: pill. */
      radius: { default: 'rounded-sm', full: 'rounded-full' },
    },
    defaultVariants: { variant: 'default', size: 'default', radius: 'full' },
  },
);

interface BadgeProps extends React.ComponentProps<'span'>, VariantProps<typeof badgeVariants> { asChild?: boolean }

function Badge({ className, variant, size, radius, asChild = false, ...props }: BadgeProps) {
  const Comp = asChild ? Slot : 'span';
  return <Comp data-slot="badge" className={cn(badgeVariants({ variant, size, radius }), className)} {...props} />;
}

export { Badge, badgeVariants, type BadgeProps };
