// Mobile navigation drawer: Radix Dialog (focus trap, Esc to close, focus restored to the opener, scroll lock).
import * as D from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
export function Sheet({ open, onOpenChange, title, closeLabel, children }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; closeLabel: string; children: ReactNode }) {
  return <D.Root open={open} onOpenChange={onOpenChange}><D.Portal>
    <D.Overlay className="fixed inset-0 z-[60] bg-black/40" />
    <D.Content data-testid="v2-drawer" aria-describedby={undefined} onCloseAutoFocus={e => { e.preventDefault(); document.querySelector<HTMLElement>('[data-testid=hamburger]')?.focus(); }} className="fixed inset-y-0 left-0 z-[61] flex w-[min(86vw,300px)] flex-col bg-white shadow-xl focus-visible:outline-none">
      <div className="flex items-center justify-between border-b border-border px-4 py-3"><D.Title className="m-0 text-base font-bold text-[var(--navy)]">{title}</D.Title>
        <D.Close aria-label={closeLabel} className="inline-flex size-11 items-center justify-center rounded-md hover:bg-[var(--blue-l)] focus-visible:shadow-[var(--focus)]"><X className="size-5" aria-hidden="true" /></D.Close></div>
      <div className="flex-1 overflow-y-auto p-2">{children}</div>
    </D.Content></D.Portal></D.Root>;
}
