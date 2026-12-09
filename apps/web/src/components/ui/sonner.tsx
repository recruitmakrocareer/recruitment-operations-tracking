// shadcn/ui Sonner (https://ui.shadcn.com/docs/components/sonner) on sonner (MIT): themed to the palette, no animation
import { Toaster as Sonner, type ToasterProps } from 'sonner';
export function Toaster(props: ToasterProps) {
  return <Sonner position="bottom-right" closeButton richColors={false} duration={5000}
    toastOptions={{ classNames: { toast: '!rounded-md !border !border-border !bg-popover !text-popover-foreground !shadow-md', title: '!text-sm !font-medium', success: '!border-accent', error: '!border-destructive' } }}
    style={{ '--normal-bg': 'var(--popover)', '--normal-text': 'var(--popover-foreground)', '--normal-border': 'var(--border)' } as React.CSSProperties} {...props} />;
}
