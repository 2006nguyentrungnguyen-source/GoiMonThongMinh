import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { takeawayApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { useRealtime } from '../../hooks/useRealtime';
import { useToast } from '../../store/ToastContext';
import { useAuth } from '../../store/AuthContext';
import { money, timeOnly, isoDate } from '../../utils/format';
import { PageLoading, ErrorState } from '../../components/ui';
import { Pill, WModal } from '../waiter/OrderCard';

const ACTIVE = ['AWAITING_PAYMENT', 'PREPARING', 'READY'];
const FILTERS = [
  ['ACTIVE', 'Đang xử lý', (t) => ACTIVE.includes(t.stage)],
  ['DELIVERED', 'Đã giao', (t) => t.stage === 'DELIVERED'],
  ['CANCELLED', 'Đã hủy', (t) => t.stage === 'CANCELLED'],
];
function stagePill(t) {
  if (t.stage === 'AWAITING_PAYMENT') return ['Chờ thanh toán', 'yellow'];
  if (t.stage === 'PREPARING') return t.readyCount > 0 || t.order?.items.some((i) => i.status === 'COOKING') ? ['Đang làm', 'brand'] : ['Chờ bếp', 'blue'];
  if (t.stage === 'READY') return ['Sẵn sàng giao', 'green'];
  if (t.stage === 'DELIVERED') return ['Đã giao', 'gray'];
  return ['Đã hủy', 'red'];
}

export default function TakeawayList() {
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const canCollect = user.role !== 'WAITER';
  const base = canCollect ? '/cashier/takeaway' : '/waiter/takeaway';
  const [date, setDate] = useState(isoDate());
  const [filter, setFilter] = useState('ACTIVE');
  const { data, loading, error, reload } = useAsync(() => takeawayApi.list({ date }), [date]);
  const [cancel, setCancel] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(null);
  useRealtime({ 'order.updated': () => reload(true), 'order_item.updated': () => reload(true), 'session.updated': () => reload(true), 'payment.completed': () => reload(true), 'connection.open': () => reload(true) });

  if (loading) return <PageLoading />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  const list = data.filter(FILTERS.find((f) => f[0] === filter)[2]);
  const activeCount = data.filter(FILTERS[0][2]).length;

  const run = async (t, fn, msg) => {
    setBusy(t.id);
    try {
      await fn();
      toast.success(msg);
      reload(true);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div className="w-head">
        <div>
          <h1>Đơn mang về</h1>
          <p>{canCollect ? 'Thu tiền trước, bếp làm xong thì giao cho khách theo mã nhận món' : 'Đơn tạo tại quầy – giao cho khách khi bếp làm xong'}</p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="date" className="w-input" style={{ height: 44 }} aria-label="Ngày" value={date} onChange={(e) => setDate(e.target.value)} />
          <button type="button" className="w-btn tall" onClick={() => navigate(`${base}/new`)}>
            + Tạo đơn mang về
          </button>
        </div>
      </div>
      <div className="w-stack" style={{ gap: 20 }}>
        <div className="w-chips" role="tablist">
          {FILTERS.map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={filter === k} className={`w-chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>
              {label}
              {k === 'ACTIVE' ? ` (${activeCount})` : ''}
            </button>
          ))}
        </div>
        <div className="w-grid sm">
          {!list.length && <div className="w-empty">Không có đơn mang về.</div>}
          {list.map((t) => {
            const items = (t.order?.items || []).filter((i) => i.status !== 'CANCELLED');
            const paid = !['AWAITING_PAYMENT', 'CANCELLED'].includes(t.stage);
            return (
              <div key={t.id} className="w-card" style={t.stage === 'READY' ? { border: '2px solid var(--accent)' } : undefined}>
                <div className="w-card-head">
                  <div>
                    <b>{t.pickupCode}</b>
                    <div className="w-sub">
                      {t.customerName}
                      {t.phone ? ` · ${t.phone}` : ''} · {timeOnly(t.openedAt)}
                    </div>
                  </div>
                  <Pill lg v={stagePill(t)} />
                </div>
                <div style={{ fontSize: 14, lineHeight: 1.6 }}>
                  {items.map((i) => (
                    <div key={i.id}>
                      {i.quantity} × {i.name}
                    </div>
                  ))}
                </div>
                {t.stage === 'PREPARING' && (
                  <div className="w-sub">
                    Bếp xong {t.readyCount}/{t.itemCount} món
                  </div>
                )}
                {t.cancelReason && <div className="w-sub" style={{ color: 'var(--danger)' }}>Lý do hủy: {t.cancelReason}</div>}
                <div className="w-foot">
                  <span>
                    <b>{money(t.total)}</b>{' '}
                    {paid && (
                      <span className="w-pill green" style={{ fontSize: 11, padding: '2px 6px', marginLeft: 4 }}>
                        Đã thu
                      </span>
                    )}
                  </span>
                  <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    {t.stage === 'AWAITING_PAYMENT' && !canCollect && <span className="w-sub">Chờ thu ngân thu tiền</span>}
                    {t.stage === 'AWAITING_PAYMENT' && canCollect && (
                      <>
                        <button type="button" className="w-btn outline" style={{ padding: '0 10px' }} onClick={() => { setCancel(t); setReason(''); }}>
                          Hủy đơn
                        </button>
                        <button type="button" className="w-btn" onClick={() => navigate(`${base}/${t.id}`)}>
                          Thu tiền
                        </button>
                      </>
                    )}
                    {t.stage === 'READY' && (
                      <button type="button" className="w-btn green" style={{ padding: '0 12px' }} disabled={busy === t.id} onClick={() => run(t, () => takeawayApi.deliver(t.id), `Đã giao đơn ${t.pickupCode}`)}>
                        Giao cho khách
                      </button>
                    )}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <WModal open={!!cancel} title={`Hủy đơn ${cancel?.pickupCode || ''}?`} onClose={() => setCancel(null)}>
        <span className="w-sub" style={{ fontSize: 13 }}>
          Đơn chưa thu tiền sẽ bị hủy và không chuyển xuống bếp.
        </span>
        <label className="w-field lg">
          Lý do
          <textarea className="w-textarea" rows={2} maxLength={200} placeholder="Khách không lấy nữa" value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="w-btn outline md" onClick={() => setCancel(null)}>
            Đóng
          </button>
          <button
            type="button"
            className="w-btn danger md"
            disabled={busy === cancel?.id}
            onClick={async () => {
              const t = cancel;
              setCancel(null);
              await run(t, () => takeawayApi.cancel(t.id, reason.trim() || 'Khách không lấy nữa'), 'Đã hủy đơn');
            }}
          >
            Hủy đơn
          </button>
        </div>
      </WModal>
    </>
  );
}
