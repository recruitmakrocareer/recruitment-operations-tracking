// Confirmation on shadcn AlertDialog (https://ui.shadcn.com/docs/components/alert-dialog). Resolves true on confirm, false on cancel / Esc.
// The confirm button is disabled right after the first click ("กำลังส่ง…") so a double click cannot submit twice.
import { useRef, useState } from 'react';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { T } from '@/labels';

export interface ConfirmOpts { title?: string; message: string; confirmLabel: string; cancelLabel: string; danger?: boolean; /** extra amber line (warn, never block) */ warning?: string; /** optional free-text box; its text comes back as the 2nd argument of onAnswer */ noteLabel?: string; noteMax?: number }
export function ConfirmDialog({ opts, onAnswer }: { opts: ConfirmOpts; onAnswer: (yes: boolean, note?: string) => void }) {
  const [sending, setSending] = useState(false); const done = useRef(false); const [note, setNote] = useState('');
  const answer = (yes: boolean) => { if (done.current) return; done.current = true; if (yes) setSending(true); onAnswer(yes, opts.noteLabel ? note.trim() : undefined); };
  return <AlertDialog open onOpenChange={o => { if (!o) answer(false); }}>
    <AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>{opts.title ?? T.common.confirm}</AlertDialogTitle><AlertDialogDescription>{opts.message}</AlertDialogDescription></AlertDialogHeader>
      {opts.warning && <div role="note" className="rounded-md border border-warning bg-[var(--st-wait-bg)] px-3 py-2 text-sm font-semibold text-warning-foreground">{opts.warning}</div>}
      {opts.noteLabel && <div className="grid gap-1"><label htmlFor="confirm-note" className="text-sm font-medium">{opts.noteLabel}</label>
        <textarea id="confirm-note" value={note} maxLength={opts.noteMax ?? 300} onChange={e => setNote(e.target.value)} className="min-h-20 w-full rounded-md border border-input bg-card p-3 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40" /></div>}
      <AlertDialogFooter>
        <AlertDialogCancel disabled={sending}>{opts.cancelLabel}</AlertDialogCancel>
        <Button variant={opts.danger ? 'destructive' : 'default'} disabled={sending} onClick={() => answer(true)}>{sending ? T.common.sending : opts.confirmLabel}</Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
