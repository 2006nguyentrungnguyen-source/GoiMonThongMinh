import { useEffect } from 'react';

/** Hộp thoại kiểu thiết kế thu ngân */
export function CModal({ open, title, onClose, children }) {
  useEffect(() => {
    if (!open) return undefined;
    const k = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="c-modal-wrap no-print" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="c-modal" role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}
