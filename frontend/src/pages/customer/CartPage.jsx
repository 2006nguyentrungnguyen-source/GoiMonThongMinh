import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShoppingBag } from 'lucide-react';
import { publicApi } from '../../api';
import { useGuest } from '../../store/GuestContext';
import { useToast } from '../../store/ToastContext';
import { money } from '../../utils/format';
import { useNotify } from './parts';

export default function CartPage() {
  const { cart, totals, setQty, setNote, remove, clear } = useGuest();
  const toast = useToast();
  const notify = useNotify();
  const navigate = useNavigate();
  const [sending, setSending] = useState(false);
  const [problems, setProblems] = useState({});

  const submit = async () => {
    setSending(true);
    setProblems({});
    try {
      const order = await publicApi.placeOrder({ items: cart.map((c) => ({ menuItemId: c.menuItemId, quantity: c.quantity, note: c.note })) });
      clear();
      notify(`Đã gửi đơn ${order.code} xuống bếp. Theo dõi món ở mục Đơn của tôi.`);
      navigate('/orders');
    } catch (e) {
      if (e.details?.length) {
        const map = {};
        e.details.forEach((d) => {
          const idx = Number((String(d.field || '').match(/items\[(\d+)\]/) || [])[1]);
          if (!Number.isNaN(idx) && cart[idx]) map[cart[idx].key] = d.message;
        });
        setProblems(map);
      }
      toast.error(e);
    } finally {
      setSending(false);
    }
  };

  if (!cart.length)
    return (
      <div className="k-body">
        <div className="k-title-row">
          <h1 className="k-h1">Giỏ hàng</h1>
          <span>0 món</span>
        </div>
        <div className="k-empty" style={{ gap: 12 }}>
          <span className="k-empty-icon" style={{ width: 80, height: 80 }}>
            <ShoppingBag size={34} />
          </span>
          <b style={{ fontSize: 18 }}>Giỏ hàng đang trống</b>
          <span>Chọn món ở thực đơn rồi bấm + để thêm vào giỏ.</span>
          <Link to="/menu" className="k-btn md">
            Xem thực đơn
          </Link>
        </div>
      </div>
    );

  return (
    <>
      <div className="k-body">
        <div className="k-title-row">
          <h1 className="k-h1">Giỏ hàng</h1>
          <span>{totals.count} món</span>
        </div>
        {cart.map((c) => (
          <div key={c.key} className="k-cart-item">
            <div className="k-cart-top">
              <img src={c.imageUrl} alt="" />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="n">{c.name}</div>
                <div className="p">{money(c.price)}</div>
              </div>
              <span className="t">{money(c.price * c.quantity)}</span>
            </div>
            <input className="k-cart-note" aria-label={`Ghi chú ${c.name}`} placeholder="Ghi chú cho món này" maxLength={200} value={c.note} onChange={(e) => setNote(c.key, e.target.value)} />
            {problems[c.key] && <span className="k-err">{problems[c.key]}</span>}
            <div className="k-cart-row">
              <button type="button" className="k-del" onClick={() => remove(c.key)}>
                Xóa
              </button>
              <div className="k-stepper">
                <button type="button" aria-label="Giảm" onClick={() => setQty(c.key, Math.max(1, c.quantity - 1))}>
                  −
                </button>
                <span>{c.quantity}</span>
                <button type="button" aria-label="Tăng" onClick={() => setQty(c.key, c.quantity + 1)}>
                  +
                </button>
              </div>
            </div>
          </div>
        ))}
        <Link to="/menu" className="k-link">
          + Thêm món khác
        </Link>
      </div>
      <div className="k-cart-sum">
        <div className="row">
          <span>Tạm tính</span>
          <b>{money(totals.amount)}</b>
        </div>
        <button type="button" className="k-btn" disabled={sending} onClick={submit}>
          {sending ? 'Đang gửi...' : 'Gửi đơn cho nhà hàng'}
        </button>
      </div>
    </>
  );
}
