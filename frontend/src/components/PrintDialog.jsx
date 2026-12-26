import { useEffect, useRef, useState } from 'react';
import { X, Printer } from 'lucide-react';
import Invoice from './Invoice';

/** Hộp thoại in hóa đơn: xem trước, chọn số bản, đánh dấu "BẢN IN LẠI" (theo thiết kế "In hóa đơn") */
export default function PrintDialog({ invoice, reprint = false, cashierName, onClose }) {
  const [copies, setCopies] = useState(1);
  const [markReprint, setMarkReprint] = useState(reprint);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!invoice) return undefined;
    setCopies(1);
    setMarkReprint(reprint);
    const k = (e) => e.key === 'Escape' && closeRef.current();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [invoice, reprint]);

  if (!invoice) return null;
  const pending = invoice.status === 'PENDING';
  const title = pending ? `In hóa đơn tạm tính ${invoice.code}` : `In hóa đơn ${invoice.code}`;

  return (
    <>
      <div className="c-modal-wrap no-print" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <div className="c-modal wide" role="dialog" aria-modal="true" aria-label={title}>
          <div className="c-preview">
            <Invoice invoice={invoice} reprint={markReprint} cashierName={cashierName} />
          </div>
          <div className="c-print-opts">
            <div className="c-card-head">
              <h2>{title}</h2>
              <button type="button" className="c-icon" aria-label="Đóng" onClick={onClose}>
                <X size={20} />
              </button>
            </div>
            <div className="c-field">
              Số bản
              <div className="c-step">
                <button type="button" aria-label="Bớt bản" onClick={() => setCopies((x) => Math.max(1, x - 1))}>
                  −
                </button>
                <b>{copies}</b>
                <button type="button" aria-label="Thêm bản" onClick={() => setCopies((x) => Math.min(5, x + 1))}>
                  +
                </button>
              </div>
            </div>
            {!pending && (
              <label className="c-check">
                <input type="checkbox" checked={markReprint} onChange={(e) => setMarkReprint(e.target.checked)} />
                Đánh dấu “BẢN IN LẠI”
              </label>
            )}
            <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Chọn máy in (ví dụ máy in quầy 80mm) trong hộp thoại in của trình duyệt.</span>
            <div style={{ flex: 1 }} />
            <div className="acts">
              <button type="button" className="c-btn" onClick={onClose}>
                Hủy
              </button>
              <button type="button" className="c-btn primary" onClick={() => window.print()}>
                <Printer size={16} /> In {copies} bản
              </button>
            </div>
          </div>
        </div>
      </div>
      <div className="print-only print-area">
        {Array.from({ length: copies }, (_, i) => (
          <Invoice key={i} invoice={invoice} reprint={markReprint} cashierName={cashierName} />
        ))}
      </div>
    </>
  );
}
