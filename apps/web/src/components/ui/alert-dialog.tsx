// shadcn/ui AlertDialog (https://ui.shadcn.com/docs/components/alert-dialog) on @radix-ui/react-alert-dialog; no animation
import * as React from 'react';
import * as P from '@radix-ui/react-alert-dialog';
import { cn } from '@/lib/utils';
import { buttonVariants } from './button';
export const AlertDialog = P.Root;
export const AlertDialogTrigger = P.Trigger;
export const AlertDialogContent = React.forwardRef<React.ElementRef<typeof P.Content>, React.ComponentPropsWithoutRef<typeof P.Content>>(({ className, ...props }, ref) => (
  <P.Portal>
    <P.Overlay className="fixed inset-0 z-50 bg-black/40" />
    <P.Content ref={ref} className={cn('fixed left-1/2 top-1/2 z-50 grid w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 rounded-lg border border-border bg-popover p-6 shadow-lg focus-visible:outline-none', className)} {...props} />
  </P.Portal>
));
AlertDialogContent.displayName = 'AlertDialogContent';
export const AlertDialogHeader = ({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) => <div className={cn('flex flex-col gap-1.5', className)} {...p} />;
export const AlertDialogFooter = ({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) => <div className={cn('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)} {...p} />;
export const AlertDialogTitle = React.forwardRef<React.ElementRef<typeof P.Title>, React.ComponentPropsWithoutRef<typeof P.Title>>(({ className, ...p }, ref) => <P.Title ref={ref} className={cn('text-lg font-semibold text-foreground', className)} {...p} />);
AlertDialogTitle.displayName = 'AlertDialogTitle';
export const AlertDialogDescription = React.forwardRef<React.ElementRef<typeof P.Description>, React.ComponentPropsWithoutRef<typeof P.Description>>(({ className, ...p }, ref) => <P.Description ref={ref} className={cn('text-sm text-muted-foreground', className)} {...p} />);
AlertDialogDescription.displayName = 'AlertDialogDescription';
export const AlertDialogAction = React.forwardRef<React.ElementRef<typeof P.Action>, React.ComponentPropsWithoutRef<typeof P.Action>>(({ className, ...p }, ref) => <P.Action ref={ref} className={cn(buttonVariants(), className)} {...p} />);
AlertDialogAction.displayName = 'AlertDialogAction';
export const AlertDialogCancel = React.forwardRef<React.ElementRef<typeof P.Cancel>, React.ComponentPropsWithoutRef<typeof P.Cancel>>(({ className, ...p }, ref) => <P.Cancel ref={ref} className={cn(buttonVariants({ variant: 'secondary' }), className)} {...p} />);
AlertDialogCancel.displayName = 'AlertDialogCancel';
