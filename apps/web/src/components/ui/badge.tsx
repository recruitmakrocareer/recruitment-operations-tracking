// shadcn/ui Badge (https://ui.shadcn.com/docs/components/badge). Every badge carries text; tones map to CP AXTRA palette (AA contrast).
import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
export const badgeVariants = cva('inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold [&_svg]:size-3', {
  variants: { tone: {
    default: 'border-transparent bg-primary text-primary-foreground',
    info: 'border-transparent bg-secondary text-secondary-foreground',
    success: 'border-transparent bg-accent text-accent-foreground',
    warning: 'border-transparent bg-[var(--st-wait-bg)] text-warning-foreground',
    danger: 'border-transparent bg-destructive text-destructive-foreground',
    neutral: 'border-transparent bg-[var(--st-closed-bg)] text-[var(--st-closed-ink)]',
    outline: 'border-border text-foreground',
  } },
  defaultVariants: { tone: 'default' },
});
export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}
export function Badge({ className, tone, ...props }: BadgeProps) { return <span className={cn(badgeVariants({ tone }), className)} {...props} />; }
