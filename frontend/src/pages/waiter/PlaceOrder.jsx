import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { sessionApi, menuApi, categoryApi, orderApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { useToast } from '../../store/ToastContext';
import { money, stripVN } from '../../utils/format';
import { PageLoading, ErrorState } from '../../components/ui';
import DishTile from './DishTile';

/** Nhân viên gọi món hộ khách – đơn được xác nhận ngay và chuyển xuống bếp */
export default function PlaceOrder() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const session = useAsync(() => sessionApi.get(sessionId), [sessionId]);
  const items = useAsync(() => menuApi.list(), []);
  const cats = useAsync(() => categoryApi.list(), []);
  const [cat, setCat] = useState('ALL');
  const [q, setQ] = useState('');
  const [cart, setCart] = useState([]);
  const [sending, setSending] = useState(false);

  const filtered = useMemo(() => (items.data || []).filter((m) => (cat === 'ALL' || m.categoryId === cat) && (!q || stripVN(m.name).includes(stripVN(q)))), [items.data, cat, q]);

  if (session.loading || items.loading) return <PageLoading />;
  if (session.error) return <ErrorState error={session.error} />;
  if (items.error) return <ErrorState error={items.error} onRetry={items.reload} />;

  const addItem = (m) =>
    setCart((c) => {
      const f = c.find((x) => x.menuItemId === m.id && !x.note);
      return f ? c.map((x) => (x === f ? { ...x, quantity: x.quantity + 1 } : x)) : [...c, { key: `${m.id}-${Date.now()}`, menuItemId: m.id, name: m.name, price: m.price, quantity: 1, note: '' }];
    });
  const upd = (key, patch) => setCart((c) => c.map((x) => (x.key === key ? { ...x, ...patch } : x)).filter((x) => x.quantity > 0));
  const total = cart.reduce((a, x) => a + x.price * x.quantity, 0);

  const submit = async () => {
    setSending(true);
    try {
      const o = await orderApi.create({ sessionId: Number(sessionId), items: cart.map(({ menuItemId, quantity, note }) => ({ menuItemId, quantity, note })) });
      toast.success(`Đã gửi đơn ${o.code} xuống bếp`);
      navigate('/waiter');
    } catch (e) {
      toast.error(e);
    } finally {
      setSending(false);
    }
  };

  const s = session.data;
  const usedCats = (cats.data || []).filter((c) => (items.data || []).some((m) => m.categoryId === c.id));
  return (
    <>
      <div className="w-head">
        <div>
          <h1>Gọi món hộ · Bàn {s.tableName}</h1>
          <p>
            {s.customerName} · {s.guestCount} khách – đơn do nhân viên tạo được xác nhận ngay
          </p>
        </div>
        <button type="button" className="w-back" onClick={() => navigate('/waiter')}>
          ← Sơ đồ bàn
        </button>
      </div>
      <div className="w-split">
        <div className="main">
          <label className="w-search">
            <Search size={18} />
            <input aria-label="Tìm món" placeholder="Tìm món..." value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <div className="w-chips">
            <button type="button" className={`w-chip ${cat === 'ALL' ? 'on' : ''}`} onClick={() => setCat('ALL')}>
              Tất cả
            </button>
            {usedCats.map((c) => (
              <button key={c.id} type="button" className={`w-chip ${cat === c.id ? 'on' : ''}`} onClick={() => setCat(c.id)}>
                {c.name}
              </button>
            ))}
          </div>
          <div className="w-dishes">
            {filtered.map((m) => (
              <DishTile key={m.id} item={m} onAdd={addItem} />
            ))}
            {!filtered.length && <div className="w-empty">Không tìm thấy món phù hợp.</div>}
          </div>
        </div>
        <div className="w-panel">
          <h3>Món đã chọn</h3>
          {!cart.length && <span className="w-sub" style={{ fontSize: 13 }}>Bấm + ở món để thêm.</span>}
          {cart.map((c) => (
            <div key={c.key} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="w-line">
                <span style={{ flex: 1, minWidth: 0 }}>
                  <b>{c.name}</b>
                  <br />
                  <span className="w-sub">{money(c.price)}</span>
                </span>
                <span className="w-qty">
                  <button type="button" aria-label="Giảm" onClick={() => upd(c.key, { quantity: c.quantity - 1 })}>
                    −
                  </button>
                  <b>{c.quantity}</b>
                  <button type="button" aria-label="Tăng" onClick={() => upd(c.key, { quantity: c.quantity + 1 })}>
                    +
                  </button>
                </span>
                <button type="button" className="w-icon" aria-label={`Bỏ ${c.name}`} onClick={() => upd(c.key, { quantity: 0 })}>
                  <X size={16} />
                </button>
              </div>
              <input className="w-input" style={{ height: 32, fontSize: 13 }} placeholder="Ghi chú cho bếp" maxLength={200} value={c.note} onChange={(e) => upd(c.key, { note: e.target.value })} />
            </div>
          ))}
          <div className="w-total">
            <span>Tổng</span>
            <b>{money(total)}</b>
          </div>
          <button type="button" className="w-btn lg" disabled={!cart.length || sending} onClick={submit}>
            {sending ? 'Đang gửi...' : 'Gửi bếp'}
          </button>
        </div>
      </div>
    </>
  );
}
