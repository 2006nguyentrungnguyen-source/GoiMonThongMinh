import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Printer, CheckCircle2 } from 'lucide-react';
import { sessionApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { useRealtime } from '../../hooks/useRealtime';
import { useToast } from '../../store/ToastContext';
import { useAuth } from '../../store/AuthContext';
import { money } from '../../utils/format';
import { PAYMENT_METHOD } from '../../constants';
import { PageLoading, ErrorState } from '../../components/ui';
import PayPanel from '../../components/PayPanel';
import PrintDialog from '../../components/PrintDialog';
import { CModal } from './parts';


/**
 * Chia hóa đơn thành các phần cần thu. Phần cuối luôn lấy số còn lại để không lệch do làm tròn.
 * Chia đều: tính trên tổng hóa đơn, bỏ qua các phần đã thu (theo splitLabel).
 */
function buildParts(mode, bill, { people, picked, custom }) {
  const rem = bill.remaining;
  const full = [{ label: null, amount: rem }];
  if (rem <= 0) return [];
  if (mode === 'EQUAL') {
    const n = Math.max(2, Math.min(20, Number(people) || 2));
    const each = Math.floor(bill.total / n / 1000) * 1000;
    const paidLabels = bill.payments.filter((p) => p.status === 'PAID').map((p) => p.splitLabel);
    const parts = Array.from({ length: n }, (_, i) => ({ label: `Người ${i + 1}/${n}`, amount: each })).filter((p) => !paidLabels.includes(p.label));
    if (!parts.length) return full;
    parts[parts.length - 1].amount = rem - each * (parts.length - 1);
    return parts[parts.length - 1].amount > 0 ? parts : full;
  }
  if (mode === 'ITEMS') {
    const sel = bill.items.filter((l) => picked.includes(l.menuItemId + '-' + l.price));
    const selAmount = sel.reduce((a, l) => a + l.amount, 0);
    if (!selAmount) return full;
    const first = Math.min(rem, Math.round(selAmount * (bill.subtotal ? bill.total / bill.subtotal : 1)));
    return [{ label: `Theo món (${sel.map((l) => l.name).join(', ').slice(0, 60)})`, amount: first }, ...(rem - first > 0 ? [{ label: 'Phần còn lại', amount: rem - first }] : [])];
  }
  if (mode === 'CUSTOM') {
    const a = Math.min(rem, Math.max(0, Math.round(Number(custom) || 0)));
    if (!a) return full;
    return [{ label: `Thu ${a.toLocaleString('vi-VN')}đ`, amount: a }, ...(rem - a > 0 ? [{ label: 'Phần còn lại', amount: rem - a }] : [])];
  }
  return full;
}

export default function Checkout() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const [promo, setPromo] = useState('');
  const [applied, setApplied] = useState(undefined);
  const bill = useAsync(() => sessionApi.bill(sessionId, applied !== undefined ? { promoCode: applied } : {}), [sessionId, applied]);
  const [splitOn, setSplitOn] = useState(false);
  const [mode, setMode] = useState('FULL');
  const [people, setPeople] = useState(2);
  const [picked, setPicked] = useState([]);
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState('');
  const [printInv, setPrintInv] = useState(null);
  const [askAfterPrint, setAskAfterPrint] = useState(false);
  const [closeAsk, setCloseAsk] = useState(false);
  const [closed, setClosed] = useState(false);

  useRealtime({ 'order.updated': () => bill.reload(true), 'order.created': () => bill.reload(true) });

  useEffect(() => {
    if (bill.data && applied === undefined && bill.data.promoCode) setPromo(bill.data.promoCode);
  }, [bill.data, applied]);

  const parts = useMemo(() => (bill.data ? buildParts(splitOn ? mode : 'FULL', bill.data, { people, picked, custom }) : []), [bill.data, splitOn, mode, people, picked, custom]);

  if (bill.loading && !bill.data) return <PageLoading />;
  if (bill.error) return <ErrorState error={bill.error} onRetry={bill.reload} />;
  const b = bill.data;
  const nextPart = parts[0];
  const promoLocked = b.paid > 0;
  const paidList = b.payments.filter((p) => p.status === 'PAID');
  const fullyPaid = b.remaining <= 0 && b.total > 0;
  // Hóa đơn 0đ: không có món nào tính tiền (đã hủy hết, tách hết sang bàn khác, hoặc khách chưa gọi gì).
  // Không có gì để thu nhưng vẫn phải đóng được phiên để giải phóng bàn.
  const emptyBill = b.remaining <= 0 && b.total <= 0;
  const itemsMode = splitOn && mode === 'ITEMS';

  const closeSession = async () => {
    setBusy('close');
    try {
      await sessionApi.close(sessionId);
      toast.success(`Đã kết thúc phiên, bàn ${b.tableName} đã trống`);
      setCloseAsk(false);
      setClosed(true);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy('');
    }
  };
  const closePrint = () => {
    setPrintInv(null);
    if (askAfterPrint) {
      setAskAfterPrint(false);
      setCloseAsk(true);
    }
  };

  return (
    <div className="c-page">
      <div className="c-head">
        <div>
          <h1>Thanh toán · Bàn {b.tableName}</h1>
          <p>
            {b.customerName}
            {b.phone ? ` · ${b.phone}` : ''} · {b.guestCount} khách
            {b.mergedTableNames?.length ? ` · gộp ${b.mergedTableNames.join(', ')}` : ''}
          </p>
        </div>
        <button type="button" className="c-back" onClick={() => navigate('/cashier')}>
          ← Danh sách bàn
        </button>
      </div>

      {b.pendingOrders > 0 && <div className="c-warn">Bàn còn {b.pendingOrders} đơn chờ xác nhận. Phục vụ cần xác nhận hoặc từ chối trước khi thanh toán.</div>}

      {(fullyPaid || closed) && (
        <div className="c-done" role="status" style={{ maxWidth: 720 }}>
          <CheckCircle2 size={32} style={{ flex: 'none' }} />
          <div>
            <b>{closed ? `Đã kết thúc phiên · bàn ${b.tableName} đã trống` : `Đã thu đủ ${money(b.paid)}`}</b>
            <div>{paidList.map((p) => `${p.code} · ${PAYMENT_METHOD[p.method]} ${money(p.amount)}`).join(' + ')}</div>
          </div>
        </div>
      )}

      <div className="c-cols">
        {/* ===== Chi tiết hóa đơn ===== */}
        <div className="c-card">
          <h3>Chi tiết hóa đơn</h3>
          <div style={{ overflowX: 'auto' }}>
            <table className="c-tbl">
              <thead>
                <tr>
                  {itemsMode && <th aria-label="Chọn" />}
                  <th>Món</th>
                  <th>SL</th>
                  <th>Đơn giá</th>
                  <th>Thành tiền</th>
                </tr>
              </thead>
              <tbody>
                {b.items.map((l) => {
                  const k = l.menuItemId + '-' + l.price;
                  return (
                    <tr key={k}>
                      {itemsMode && (
                        <td>
                          <input type="checkbox" aria-label={`Chọn ${l.name}`} checked={picked.includes(k)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, k] : p.filter((x) => x !== k)))} />
                        </td>
                      )}
                      <td>{l.name}</td>
                      <td>{l.quantity}</td>
                      <td>{money(l.price)}</td>
                      <td className="b">{money(l.amount)}</td>
                    </tr>
                  );
                })}
                {!b.items.length && (
                  <tr>
                    <td colSpan={5} style={{ color: 'var(--ink-muted)' }}>
                      Chưa có món đã xác nhận.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="c-field">
            Mã khuyến mãi
            <div className="c-row">
              <input
                className={`c-input ${b.promoError ? 'bad' : b.promoCode ? 'ok' : ''}`}
                style={{ flex: 1 }}
                aria-label="Mã khuyến mãi"
                placeholder="VD: CHAOMUNG10"
                value={promo}
                disabled={promoLocked}
                onChange={(e) => setPromo(e.target.value.toUpperCase())}
                onKeyDown={(e) => e.key === 'Enter' && promo.trim() && setApplied(promo.trim().toUpperCase())}
              />
              {b.promoCode && !promoLocked ? (
                <button type="button" className="c-btn" onClick={() => { setPromo(''); setApplied(''); }}>
                  Gỡ mã
                </button>
              ) : (
                <button type="button" className="c-btn" disabled={promoLocked || !promo.trim()} onClick={() => setApplied(promo.trim().toUpperCase())}>
                  Áp dụng
                </button>
              )}
            </div>
            {b.promoError && <span className="c-msg-bad">{b.promoError}</span>}
            {!b.promoError && b.promoCode && <span className="c-msg-ok">✓ Đã áp dụng {b.promoCode} – giảm {money(b.discount)}</span>}
            {promoLocked && <span style={{ fontSize: 12, color: 'var(--ink-muted)', fontWeight: 400 }}>Đã thu tiền một phần, không đổi được mã.</span>}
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
                <span>Phí phục vụ ({b.serviceFeePercent}%)</span>
                <span>{money(b.serviceFee)}</span>
              </div>
            )}
            {b.vat > 0 && (
              <div>
                <span>VAT ({b.vatPercent}%)</span>
                <span>{money(b.vat)}</span>
              </div>
            )}
          </div>
          <div className="c-total">
            <div className="grand">
              <span>Tổng cộng</span>
              <span>{money(b.total)}</span>
            </div>
            {b.discount > 0 && (
              <div className="muted">
                <span>Đã tiết kiệm</span>
                <span>{money(b.discount)}</span>
              </div>
            )}
            {b.paid > 0 && (
              <div style={{ color: 'var(--accent)', fontWeight: 600 }}>
                <span>Đã thu</span>
                <span>{money(b.paid)}</span>
              </div>
            )}
            <div className="rest">
              <span>Còn lại</span>
              <span>{money(Math.max(0, b.remaining))}</span>
            </div>
          </div>

          {paidList.length > 0 && (
            <div className="c-paid-list">
              <b>Các lần thanh toán</b>
              {paidList.map((p) => (
                <div key={p.id}>
                  <span>
                    {p.code} · {PAYMENT_METHOD[p.method]}
                    {p.splitLabel ? ` · ${p.splitLabel}` : ''}
                  </span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <b>{money(p.amount)}</b>
                    <button type="button" className="c-icon" aria-label={`In lại ${p.code}`} title="In lại" onClick={() => setPrintInv(p)}>
                      <Printer size={16} />
                    </button>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ===== Thanh toán ===== */}
        <div className="c-card">
          {closed ? (
            <>
              <h3>Đã kết thúc phiên</h3>
              <p style={{ margin: 0, color: 'var(--ink-muted)' }}>Bàn {b.tableName} đã trống. Khách mới quét mã trên bàn để bắt đầu gọi món.</p>
              <button type="button" className="c-btn primary tall" onClick={() => navigate('/cashier')}>
                Về danh sách bàn
              </button>
            </>
          ) : fullyPaid ? (
            <>
              <h3>Đã thu đủ tiền</h3>
              <p style={{ margin: 0, color: 'var(--ink-muted)' }}>Kết thúc phiên để giải phóng bàn cho khách mới.</p>
              <button type="button" className="c-btn primary tall" onClick={() => setCloseAsk(true)}>
                Kết thúc phiên bàn
              </button>
              {paidList.length > 0 && (
                <button type="button" className="c-btn tall" onClick={() => setPrintInv(paidList[paidList.length - 1])}>
                  <Printer size={16} /> In lại hóa đơn
                </button>
              )}
            </>
          ) : emptyBill ? (
            <>
              <h3>Hóa đơn 0đ</h3>
              <p style={{ margin: 0, color: 'var(--ink-muted)' }}>
                Bàn {b.tableName} chưa có món nào cần thu tiền (khách chưa gọi, món đã hủy hoặc đã tách sang bàn khác). Kết thúc phiên để giải phóng bàn.
              </p>
              {b.pendingOrders > 0 && <span className="c-msg-bad">Bàn còn đơn chờ xác nhận, cần xử lý xong mới kết thúc phiên được.</span>}
              <button type="button" className="c-btn primary tall" disabled={b.pendingOrders > 0} onClick={() => setCloseAsk(true)}>
                Kết thúc phiên bàn
              </button>
              {paidList.length > 0 && (
                <button type="button" className="c-btn tall" onClick={() => setPrintInv(paidList[paidList.length - 1])}>
                  <Printer size={16} /> In lại hóa đơn
                </button>
              )}
            </>
          ) : (
            <>
              <div className="c-card-head">
                <h3>Thanh toán</h3>
                <button type="button" className="c-btn sm" onClick={() => { setSplitOn((v) => !v); setMode(splitOn ? 'FULL' : 'EQUAL'); }}>
                  {splitOn ? 'Không tách' : 'Tách hóa đơn'}
                </button>
              </div>
              {splitOn && (
                <>
                  <div className="c-chips">
                    {[
                      ['EQUAL', 'Chia đều'],
                      ['ITEMS', 'Theo món'],
                      ['CUSTOM', 'Số tiền tùy chọn'],
                    ].map(([v, l]) => (
                      <button key={v} type="button" className={`c-chip ${mode === v ? 'on' : ''}`} onClick={() => setMode(v)}>
                        {l}
                      </button>
                    ))}
                  </div>
                  {mode === 'EQUAL' && (
                    <label className="c-field">
                      Số người
                      <input className="c-input" type="number" min={2} max={20} value={people} onChange={(e) => setPeople(e.target.value)} />
                    </label>
                  )}
                  {mode === 'ITEMS' && <span style={{ fontSize: 13, color: 'var(--ink-muted)' }}>Tích chọn các món ở hóa đơn bên trái. Phí phục vụ, VAT và giảm giá chia theo tỷ lệ.</span>}
                  {mode === 'CUSTOM' && (
                    <label className="c-field">
                      Số tiền thu lần này
                      <input className="c-input" inputMode="numeric" value={custom} onChange={(e) => setCustom(e.target.value.replace(/\D/g, ''))} />
                    </label>
                  )}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {parts.map((p, i) => (
                      <div key={i} className={`c-part ${i === 0 ? 'cur' : ''}`}>
                        <span>
                          {i === 0 ? '▶ ' : ''}
                          {p.label || 'Toàn bộ hóa đơn'}
                        </span>
                        <span>{money(p.amount)}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
              <PayPanel
                key={`${b.paid}-${nextPart?.amount}-${nextPart?.label}`}
                sessionId={sessionId}
                amount={nextPart?.amount}
                splitLabel={nextPart?.label}
                placeLabel={b.tableName}
                promoCode={promoLocked ? undefined : b.promoCode || ''}
                disabled={!nextPart || b.pendingOrders > 0 || !b.items.length}
                onPrint={setPrintInv}
                onPaid={async (res) => {
                  setPrintInv(res.payment);
                  const nb = await bill.reload(true);
                  const rem = (nb && nb.remaining) ?? res.bill?.remaining;
                  if (rem !== undefined && rem <= 0) setAskAfterPrint(true);
                  if (mode === 'ITEMS') setPicked([]);
                  if (mode === 'CUSTOM') setCustom('');
                }}
              />
            </>
          )}
        </div>
      </div>

      <PrintDialog invoice={printInv} cashierName={user?.fullName} onClose={closePrint} />
      <CModal open={closeAsk} title="Kết thúc phiên bàn?" onClose={() => setCloseAsk(false)}>
        <p>Bàn {b.tableName} sẽ chuyển về trống. Khách mới quét mã trên bàn để bắt đầu gọi món.</p>
        <div className="acts">
          <button type="button" className="c-btn" onClick={() => setCloseAsk(false)}>
            Hủy
          </button>
          <button type="button" className="c-btn primary" disabled={busy === 'close'} onClick={closeSession}>
            Kết thúc
          </button>
        </div>
      </CModal>
    </div>
  );
}