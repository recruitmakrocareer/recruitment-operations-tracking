import { useEffect } from 'react';

/** short feedback after saving / confirming. success auto-hides, error stays until dismissed. */
export function Toast({ kind, text, onClose }: { kind: 'saving' | 'success' | 'error'; text: string; onClose: () => void }) {
  useEffect(() => { if (kind !== 'success') return; const t = setTimeout(onClose, 4000); return () => clearTimeout(t); }, [kind, text, onClose]);
  const icon = kind === 'saving' ? '⏳' : kind === 'success' ? '✓' : '⚠';
  return <div className={`toast ${kind}`} role={kind === 'error' ? 'alert' : 'status'} aria-live={kind === 'error' ? 'assertive' : 'polite'}>
    <span aria-hidden="true">{icon}</span><span>{text}</span>{kind !== 'saving' && <button aria-label="ปิดข้อความ" onClick={onClose}>×</button>}
  </div>;
}
