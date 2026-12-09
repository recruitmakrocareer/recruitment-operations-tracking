// Confirmation on shadcn AlertDialog (https://ui.shadcn.com/docs/components/alert-dialog). Resolves true on confirm, false on cancel / Esc.
// The confirm button is disabled right after the first click ("กำลังส่ง…") so a double click cannot submit twice.
import { useRef, useState } from 'react';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';

export interface ConfirmOpts { title?: string; message: string; confirmLabel: string; cancelLabel: string; danger?: boolean }
export function ConfirmDialog({ opts, onAnswer }: { opts: ConfirmOpts; onAnswer: (yes: boolean) => void }) {
  const [sending, setSending] = useState(false); const done = useRef(false);
  const answer = (yes: boolean) => { if (done.current) return; done.current = true; if (yes) setSending(true); onAnswer(yes); };
  return <AlertDialog open onOpenChange={o => { if (!o) answer(false); }}>
    <AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>{opts.title ?? 'ยืนยัน'}</AlertDialogTitle><AlertDialogDescription>{opts.message}</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel disabled={sending}>{opts.cancelLabel}</AlertDialogCancel>
        <Button variant={opts.danger ? 'destructive' : 'default'} disabled={sending} onClick={() => answer(true)}>{sending ? 'กำลังส่ง…' : opts.confirmLabel}</Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
