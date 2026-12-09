import { useEffect } from 'react';

export interface ConfirmOpts { title?: string; message: string; confirmLabel: string; cancelLabel: string; danger?: boolean }
/** in-page confirmation (replaces window.confirm): true on confirm, false on cancel / Esc / click outside */
export function ConfirmDialog({ opts, onAnswer }: { opts: ConfirmOpts; onAnswer: (yes: boolean) => void }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onAnswer(false); } };
    window.addEventListener('keydown', h, true); return () => window.removeEventListener('keydown', h, true);
  }, [onAnswer]);
  return (
    <div className="modal confirm" role="dialog" aria-modal="true" aria-label={opts.title ?? 'ยืนยัน'} onMouseDown={e => { if (e.target === e.currentTarget) onAnswer(false); }}>
      <div className="modalbox">
        {opts.title && <h3>{opts.title}</h3>}
        <p>{opts.message}</p>
        <p style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button autoFocus className="sec" onClick={() => onAnswer(false)}>{opts.cancelLabel}</button>
          <button className={opts.danger ? 'pri danger' : 'pri'} onClick={() => onAnswer(true)}>{opts.confirmLabel}</button>
        </p>
      </div>
    </div>
  );
}
