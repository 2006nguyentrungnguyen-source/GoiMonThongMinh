import { useEffect } from 'react';
import { Link, NavLink, useOutletContext } from 'react-router-dom';
import { BellRing, BookOpen, ShoppingBag, ReceiptText, ConciergeBell, X, Star } from 'lucide-react';
import { useGuest } from '../../store/GuestContext';

/** Nhãn món: mã nhãn -> [chữ hiển thị, màu] */
export const TAGS = { signature: ['Đặc biệt', 'brand'], spicy: ['Cay', 'red'], healthy: ['Chay', 'green'] };

export function placeOf(session) {
  const name = session?.table?.name || session?.tableName;
  const area = session?.table?.area || session?.area;
  return [name && `Bàn ${name}`, area].filter(Boolean).join(' · ');
}

/** Đầu trang: bàn + lời chào, nút "Gọi phục vụ" */
export function CustHeader({ action = true }) {
  const { session } = useGuest();
  return (
    <header className="k-head">
      <div>
        <div className="k-head-sub">{placeOf(session)}</div>
        <div className="k-head-title">Xin chào, {session?.customerName}</div>
      </div>
      {action && (
        <Link to="/support?open=1" className="k-btn-head">
          <BellRing size={16} /> Gọi phục vụ
        </Link>
      )}
    </header>
  );
}

/** Thanh điều hướng đáy */
export function TabBar() {
  const { totals } = useGuest();
  const cls = ({ isActive }) => (isActive ? 'active' : '');
  return (
    <nav className="k-tabs" aria-label="Điều hướng">
      <NavLink to="/menu" className={cls}>
        <BookOpen size={22} />
        Thực đơn
      </NavLink>
      <NavLink to="/cart" className={cls}>
        <span className="ic">
          <ShoppingBag size={22} />
          {totals.count > 0 && <span className="badge-n">{totals.count}</span>}
        </span>
        Giỏ hàng
      </NavLink>
      <NavLink to="/orders" className={cls}>
        <ReceiptText size={22} />
        Đơn của tôi
      </NavLink>
      <NavLink to="/support" className={cls}>
        <ConciergeBell size={22} />
        Tiện ích
      </NavLink>
    </nav>
  );
}

/** Hộp thoại trượt từ dưới lên */
export function Sheet({ open, title, onClose, children, bare = false, label }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="k-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="k-sheet" role="dialog" aria-modal="true" aria-label={label || title}>
        {bare ? (
          children
        ) : (
          <div className="k-sheet-pad">
            <div className="k-sheet-head">
              <h2>{title}</h2>
              <button type="button" className="k-icon-btn" aria-label="Đóng" onClick={onClose}>
                <X size={22} />
              </button>
            </div>
            {children}
          </div>
        )}
      </div>
    </div>
  );
}

/** Chọn số sao 1–5 */
export function StarPicker({ value, onChange, label }) {
  return (
    <div className="k-stars" role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} sao`} onClick={() => onChange(n)}>
          <Star size={32} fill={n <= value ? 'var(--saffron)' : 'none'} color={n <= value ? 'var(--saffron)' : 'var(--line-strong)'} />
        </button>
      ))}
    </div>
  );
}

/** Thông báo nổi của giao diện khách (do CustomerLayout cung cấp) */
export const useNotify = () => useOutletContext()?.notify || (() => {});
