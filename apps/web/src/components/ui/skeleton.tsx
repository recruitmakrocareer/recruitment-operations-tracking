// shadcn/ui Skeleton (https://ui.shadcn.com/docs/components/skeleton): static block (no pulse animation); parent sets aria-busy
import * as React from 'react';
import { cn } from '@/lib/utils';
export function Skeleton({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) { return <div aria-hidden="true" className={cn('rounded-md bg-muted', className)} {...p} />; }
