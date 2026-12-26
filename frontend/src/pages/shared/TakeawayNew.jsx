import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { Search, Trash2, CheckCircle2, Printer, PackagePlus } from 'lucide-react';
import { menuApi, categoryApi, takeawayApi, sessionApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { useToast } from '../../store/ToastContext';
import { money, stripVN } from '../../utils/format';
import { rules, validate } from '../../utils/validators';
import DishTile from '../waiter/DishTile';
import { useAuth } from '../../store/AuthContext';
import { Button, PageLoading } from '../../components/ui';
import PayPanel from '../../components/PayPanel';
import PrintDialog from '../../components/PrintDialog';

/**
 * Đơn mang về tại quầy: chọn món → tạo đơn → thu tiền trước (tiền mặt / QR) → đơn mới chuyển xuống bếp.
 * Phục vụ (#19): /waiter/takeaway/new tạo đơn, thu ngân thu tiền.
 * Thu ngân (#25): /cashier/takeaway/new tạo đơn, /cashier/takeaway/:id thu tiền.
 */
export default function TakeawayNew() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const canCollect = user.role !== 'WAITER';
  const base = canCollect ? '/cashier/takeaway' : '/waiter/takeaway';
  const items = useAsync(() => menuApi.list(), []);
  const cats = useAsync(() => categoryApi.list(), []);
  const [cat, setCat] = useState('ALL');
  const [q, setQ] = useState('');
  const [cart, setCart] = useState([]);
  const [info, setInfo] = useState({ customerName: '', phone: '', note: '', promoCode: '' });
  const [errors, setErrors] = useState({});
  const [creating, setCreating] = useState(false);
  const [order, setOrder] = useState(null); // { id, pickupCode, bill }
  const [paid, setPaid] = useState(null);
  const [printInv, setPrintInv] = useState(null);

  useEffect(() => {
    if (!id) return;
    Promise.all([sessionApi.get(id), sessionApi.bill(id)])
      .then(([s, bill]) => setOrder({ id: s.id, pickupCode: s.pickupCode, customerName: s.customerName, bill }))
      .catch((e) => toast.error(e));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const filtered = useMemo(() => (items.data || []).filter((m) => (cat === 'ALL' || m.categoryId === cat) && (!q || stripVN(m.name).includes(stripVN(q)))), [items.data, cat, q]);
  const subtotal = cart.reduce((a, x) => a + x.price * x.quantity, 0);

  const addItem = (m) =>
    setCart((c) => {
      const f = c.find((x) => x.menuItemId === m.id && !x.note);
      return f ? c.map((x) => (x === f ? { ...x, quantity: Math.min(50, x.quantity + 1) } : x)) : [...c, { key: `${m.id}-${Date.now()}`, menuItemId: m.id, name: m.name, price: m.price, quantity: 1, note: '' }];
    });
  const upd = (key, patch) => setCart((c) => c.map((x) => (x.key === key ? { ...x, ...patch } : x)).filter((x) => x.quantity > 0));

  const create = async () => {
    const errs = validate(info, { phone: [rules.phoneVN()], customerName: [rules.maxLen(100)] });
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setCreating(true);
    try {
      const res = await takeawayApi.create({
        customerName: info.customerName.trim(),
        phone: info.phone.replace(/\s/g, ''),
        note: info.note,
        promoCode: info.promoCode.trim() || undefined,
        items: cart.map(({ menuItemId, quantity, note }) => ({ menuItemId, quantity, note })),
      });
      setOrder({ id: res.id, pickupCode: res.pickupCode, customerName: res.customerName, bill: res.bill });
      navigate(`${base}/${res.id}`, { replace: true });
    } catch (e) {
      if (e.fieldErrors && Object.keys(e.fieldErrors).length) setErrors(e.fieldErrors);
      toast.error(e);
    } finally {
      setCreating(false);
    }
  };

  if (items.loading || (id && !order)) return <PageLoading />;

  /* ---------- Bước 3: đã thu tiền ---------- */
  if (paid) {
    return (
      <div className="card" style={{ maxWidth: 520, margin: '24px auto', textAlign: 'center' }}>
        <div className="stack" style={{ alignItems: 'center' }}>
          <CheckCircle2 size={56} color="var(--accent)" />
          <h2>Đã thu tiền, đơn đã chuyển xuống bếp</h2>
          <div className="muted small">Mã nhận món</div>
          <div style={{ fontSize: 56, fontWeight: 800, letterSpacing: 2, color: 'var(--brand)', lineHeight: 1 }}>{order.pickupCode}</div>
          <p className="small muted">Đưa mã này cho khách. Khi bếp làm xong, giao món ở màn hình Đơn mang về.</p>
          <div className="row wrap" style={{ justifyContent: 'center' }}>
            <Button variant="secondary" icon={Printer} onClick={() => setPrintInv(paid)}>
              In hóa đơn
            </Button>
            <Button icon={PackagePlus} onClick={() => { setPaid(null); setOrder(null); setCart([]); setInfo({ customerName: '', phone: '', note: '', promoCode: '' }); navigate(`${base}/new`, { replace: true }); }}>
              Tạo đơn mới
            </Button>
            <Link className="btn btn-ghost" to={base}>
              Danh sách đơn mang về
            </Link>
          </div>
        </div>
        <PrintDialog invoice={printInv} cashierName={user?.fullName} onClose={() => setPrintInv(null)} />
      </div>
    );
  }

  /* ---------- Phục vụ: đã tạo đơn, chuyển thu ngân thu tiền ---------- */
  if (order && !canCollect) {
    return (
      <div className="card" style={{ maxWidth: 520, margin: '24px auto', textAlign: 'center' }}>
        <div className="stack" style={{ alignItems: 'center' }}>
          <CheckCircle2 size={56} color="var(--accent)" />
          <h2>Đã tạo đơn mang về</h2>
          <div className="muted small">Mã nhận món</div>
          <div style={{ fontSize: 56, fontWeight: 800, letterSpacing: 2, color: 'var(--brand)', lineHeight: 1 }}>{order.pickupCode}</div>
          <div className="price" style={{ fontSize: 'var(--fs-xl)' }}>{money(order.bill.remaining)}</div>
          <p className="small muted">Mời khách thanh toán tại quầy thu ngân. Thu tiền xong đơn mới chuyển xuống bếp.</p>
          <div className="row wrap" style={{ justifyContent: 'center' }}>
            <Button icon={PackagePlus} onClick={() => { setOrder(null); setCart([]); setInfo({ customerName: '', phone: '', note: '', promoCode: '' }); navigate(`${base}/new`, { replace: true }); }}>
              Tạo đơn mới
            </Button>
            <Link className="btn btn-ghost" to={base}>
              Danh sách đơn mang về
            </Link>
          </div>
        </div>
      </div>
    );
  }

  /* ---------- Bước 2: thu tiền trước ---------- */
  if (order) {
    const b = order.bill;
    return (
      <div className="c-page">
        <div className="c-head">
          <div>
            <h1>Thu tiền đơn mang về · {order.pickupCode}</h1>
            <p>
              {order.customerName}
              {order.phone ? ` · ${order.phone}` : ''} · đơn chỉ chuyển xuống bếp sau khi thu đủ tiền
            </p>
          </div>
          <button type="button" className="c-back" onClick={() => navigate(base)}>
            ← Danh sách
          </button>
        </div>
        <div className="c-cols">
          <div className="c-card">
            <h3>Chi tiết đơn</h3>
            <div style={{ overflowX: 'auto' }}>
              <table className="c-tbl">
                <thead>
                  <tr>
                    <th>Món</th>
                    <th>SL</th>
                    <th>Đơn giá</th>
                    <th>Thành tiền</th>
                  </tr>
                </thead>
                <tbody>
                  {b.items.map((l) => (
                    <tr key={`${l.menuItemId}-${l.price}`}>
                      <td>{l.name}</td>
                      <td>{l.quantity}</td>
                      <td>{money(l.price)}</td>
                      <td className="b">{money(l.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="c-sum">
              <div>
                <span>Tạm tính</span>
                <span>{money(b.subtotal)}</span>
              </div>
              {b.discount > 0 && (
                <div className="green">
                  <span>Khuyến mãi ({b.promoCode})</span>
                  <span>−{money(b.discount)}</span>
                </div>
              )}
              {b.serviceFee > 0 && (
                <div>
                  <span>Phí phục vụ</span>
                  <span>{money(b.serviceFee)}</span>
                </div>
              )}
              {b.vat > 0 && (
                <div>
                  <span>VAT</span>
                  <span>{money(b.vat)}</span>
                </div>
              )}
            </div>
            <div className="c-total">
              <div className="grand">
                <span>Cần thu</span>
                <span>{money(b.remaining)}</span>
              </div>
              {b.discount > 0 && (
                <div className="muted">
                  <span>Đã tiết kiệm</span>
                  <span>{money(b.discount)}</span>
                </div>
              )}
            </div>
          </div>
          <div className="c-card">
            <h3>Thanh toán</h3>
            <PayPanel sessionId={order.id} amount={b.remaining} placeLabel={order.pickupCode} onPrint={setPrintInv} onPaid={(res) => { setPaid(res.payment); setPrintInv(res.payment); }} />
          </div>
        </div>
        <PrintDialog invoice={printInv} cashierName={user?.fullName} onClose={() => setPrintInv(null)} />
      </div>
    );
  }

  /* ---------- Bước 1: chọn món ---------- */
  const usedCats = (cats.data || []).filter((c) => (items.data || []).some((m) => m.categoryId === c.id));
  return (
    <>
      <div className="w-head">
        <div>
          <h1>Tạo đơn mang về</h1>
          <p>{canCollect ? 'Khách gọi món tại quầy và thanh toán trước khi bếp làm' : 'Nhận món khách gọi tại quầy, chuyển thu ngân thu tiền'}</p>
        </div>
        <button type="button" className="w-back" onClick={() => navigate(base)}>
          ← Danh sách đơn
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
          <div className="w-dishes sm">
            {filtered.map((m) => (
              <DishTile key={m.id} item={m} onAdd={addItem} />
            ))}
            {!filtered.length && <div className="w-empty">Không tìm thấy món phù hợp.</div>}
          </div>
        </div>
        <div className="w-panel" style={{ flex: '1 1 320px' }}>
          <div className="w-fields" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
            <label className="w-field">
              Tên khách
              <input className="w-input" placeholder="Khách mang về" maxLength={100} value={info.customerName} onChange={(e) => setInfo({ ...info, customerName: e.target.value })} />
              {errors.customerName && <span style={{ color: 'var(--danger)', fontWeight: 500 }}>{errors.customerName}</span>}
            </label>
            <label className="w-field">
              Số điện thoại
              <input className="w-input" type="tel" placeholder="Không bắt buộc" value={info.phone} onChange={(e) => setInfo({ ...info, phone: e.target.value })} />
              {errors.phone && <span style={{ color: 'var(--danger)', fontWeight: 500 }}>{errors.phone}</span>}
            </label>
          </div>
          {!cart.length && <span className="w-sub" style={{ fontSize: 13 }}>Bấm + ở món để thêm vào đơn.</span>}
          {cart.map((c) => (
            <div key={c.key} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="w-line">
                <span style={{ flex: 1, minWidth: 0 }}>
                  <b>{c.name}</b>
                  <br />
                  <span className="w-sub">{money(c.price * c.quantity)}</span>
                </span>
                <span className="w-qty">
                  <button type="button" aria-label="Giảm" onClick={() => upd(c.key, { quantity: c.quantity - 1 })}>
                    −
                  </button>
                  <b>{c.quantity}</b>
                  <button type="button" aria-label="Tăng" onClick={() => upd(c.key, { quantity: Math.min(50, c.quantity + 1) })}>
                    +
                  </button>
                </span>
                <button type="button" className="w-icon" aria-label={`Bỏ ${c.name}`} onClick={() => upd(c.key, { quantity: 0 })}>
                  <Trash2 size={16} />
                </button>
              </div>
              <input className="w-input" style={{ height: 32, fontSize: 13 }} placeholder="Ghi chú: ít cay, không hành..." maxLength={200} value={c.note} onChange={(e) => upd(c.key, { note: e.target.value })} />
            </div>
          ))}
          <div className="w-fields" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
            <label className="w-field">
              Mã khuyến mãi
              <input className="w-input" placeholder="Không bắt buộc" value={info.promoCode} onChange={(e) => setInfo({ ...info, promoCode: e.target.value.toUpperCase() })} />
              {errors.promoCode && <span style={{ color: 'var(--danger)', fontWeight: 500 }}>{errors.promoCode}</span>}
            </label>
            <label className="w-field">
              Ghi chú đơn
              <input className="w-input" maxLength={300} placeholder="Không bắt buộc" value={info.note} onChange={(e) => setInfo({ ...info, note: e.target.value })} />
            </label>
          </div>
          <div className="w-total">
            <span>Tổng{info.promoCode ? ' (trước khuyến mãi)' : ''}</span>
            <b style={{ fontSize: 20 }}>{money(subtotal)}</b>
          </div>
          {!canCollect && <div className="w-note-blue">Đơn sẽ chuyển sang thu ngân để thu tiền. Bếp chỉ làm sau khi khách đã thanh toán.</div>}
          <button type="button" className="w-btn lg" disabled={!cart.length || creating} onClick={create}>
            {creating ? 'Đang tạo...' : canCollect ? `Tạo đơn & thu ${money(subtotal)}` : 'Gửi đơn cho thu ngân'}
          </button>
        </div>
      </div>
    </>
  );
}
