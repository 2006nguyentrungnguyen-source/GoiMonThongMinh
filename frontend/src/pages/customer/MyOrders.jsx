import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ReceiptText } from 'lucide-react';
import { publicApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { useRealtime } from '../../hooks/useRealtime';
import { useToast } from '../../store/ToastContext';
import { money, timeOnly } from '../../utils/format';
import { ITEM_FLOW } from '../../constants';
import { ErrorState, PageLoading } from '../../components/ui';
import { useNotify } from './parts';

const ORDER_PILL = {
  PENDING: ['Chờ xác nhận', 'yellow'],
  CONFIRMED: ['Đã xác nhận', 'blue'],
  COMPLETED: ['Hoàn tất', 'green'],
  REJECTED: ['Bị từ chối', 'red'],
  CANCELLED: ['Đã hủy', 'red'],
};
const ITEM_PILL = {
  PENDING: ['Chờ xác nhận', 'yellow'],
  QUEUED: ['Chờ bếp', 'blue'],
  COOKING: ['Đang nấu', 'brand'],
  READY: ['Đã xong', 'green'],
  SERVED: ['Đã mang ra', 'green'],
  CANCELLED: ['Đã hủy', 'red'],
};
const Pill = ({ map, status }) => {
  const [label, tone] = map[status] || [status, 'gray'];
  return <span className={`k-pill b ${tone}`}>{label}</span>;
};

function Progress({ status }) {
  const idx = ITEM_FLOW.indexOf(status);
  return (
    <div className="k-progress" aria-hidden="true">
      {ITEM_FLOW.map((s, i) => (
        <span key={s} className={i <= idx ? 'on' : ''} />
      ))}
    </div>
  );
}

const sumOf = (o) => o.items.filter((i) => i.status !== 'CANCELLED').reduce((a, i) => a + i.price * i.quantity, 0);

export default function MyOrders() {
  const toast = useToast();
  const notify = useNotify();
  const { data, loading, error, reload } = useAsync(() => publicApi.orders(), []);
  const [busy, setBusy] = useState(null);

  useRealtime({
    'order.created': () => reload(true),
    'order.updated': (o) => {
      reload(true);
      if (o.status === 'REJECTED') notify(`Đơn ${o.code} bị nhà hàng từ chối`, 'bad');
    },
    'order_item.updated': (it) => {
      reload(true);
      if (it.status === 'READY') notify(`${it.name} đã xong, đang mang ra bàn`);
      if (it.status === 'CANCELLED' && it.byRole) notify(`Nhà hàng đã hủy ${it.name}${it.reason ? `: ${it.reason}` : ''}. Món này không tính tiền.`, 'bad');
    },
    'connection.open': () => reload(true),
  });

  const cancelItem = async (it) => {
    setBusy(it.id);
    try {
      await publicApi.cancelItem(it.id);
      notify(`Đã hủy ${it.name}`);
      reload(true);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(null);
    }
  };

  if (loading) return <PageLoading />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data.length)
    return (
      <div className="k-body">
        <div className="k-title-row">
          <h1 className="k-h1">Đơn trong phiên</h1>
          <span>0 đơn</span>
        </div>
        <div className="k-empty">
          <span className="k-empty-icon">
            <ReceiptText size={28} />
          </span>
          <b>Bạn chưa gọi món nào</b>
          <span>Chọn món ở thực đơn rồi gửi đơn cho nhà hàng.</span>
          <Link to="/menu" className="k-btn md">
            Gọi món ngay
          </Link>
        </div>
      </div>
    );

  const total = data.filter((o) => !['CANCELLED', 'REJECTED'].includes(o.status)).reduce((a, o) => a + sumOf(o), 0);

  return (
    <div className="k-body">
      <div className="k-title-row">
        <h1 className="k-h1">Đơn trong phiên</h1>
        <span>{data.length} đơn</span>
      </div>
      {data.map((o) => {
        const dead = o.status === 'REJECTED' || o.status === 'CANCELLED';
        const canCancelItem = (it) => !dead && ['PENDING', 'QUEUED'].includes(it.status);
        const hasCancellable = o.items.some(canCancelItem);
        return (
          <div key={o.id} className={`k-card k-order-card ${dead ? 'rejected' : ''}`}>
            <div className="k-order-head">
              <div>
                <div className="k-order-code">{o.code}</div>
                <div className="k-order-time">
                  Gửi lúc {timeOnly(o.createdAt)}
                  {o.createdBy ? ' · nhân viên gọi hộ' : ''}
                </div>
              </div>
              <Pill map={ORDER_PILL} status={o.status} />
            </div>
            {o.status === 'REJECTED' && o.rejectReason && (
              <div className="k-note red">
                <b>Lý do:</b> {o.rejectReason}
              </div>
            )}
            {o.items.map((it) => {
              const off = dead || it.status === 'CANCELLED';
              if (off)
                return (
                  <div key={it.id} className="k-item-row" style={{ fontSize: 14 }}>
                    <span className="k-muted">
                      <span className="k-strike">
                        {it.quantity} × {it.name}
                      </span>
                      {!dead && (
                        <>
                          {' · '}
                          <span style={{ color: 'var(--danger)', fontWeight: 600 }}>Món bị hủy{it.cancelReason ? `: ${it.cancelReason}` : ''}</span>
                        </>
                      )}
                    </span>
                  </div>
                );
              return (
                <div key={it.id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div className="k-item-row">
                    <div style={{ minWidth: 0 }}>
                      <div className="k-item-name">
                        {it.quantity} × {it.name}
                      </div>
                      {it.note && <div className="k-item-note">Ghi chú: {it.note}</div>}
                    </div>
                    {canCancelItem(it) ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        {it.status === 'QUEUED' && <Pill map={ITEM_PILL} status={it.status} />}
                        <button type="button" className="k-btn-danger-soft" disabled={busy === it.id} onClick={() => cancelItem(it)}>
                          Hủy món
                        </button>
                      </div>
                    ) : (
                      <Pill map={ITEM_PILL} status={it.status} />
                    )}
                  </div>
                  {it.status !== 'PENDING' && <Progress status={it.status} />}
                </div>
              );
            })}
            {hasCancellable && <div className="k-hint">Có thể hủy món khi bếp chưa bắt đầu làm.</div>}
            {dead ? (
              <div className="k-item-row">
                <span className="k-hint" style={{ fontSize: 13 }}>
                  Không tính vào tạm tính
                </span>
                <Link to="/menu" className="k-btn sm">
                  Gọi món khác
                </Link>
              </div>
            ) : (
              <div style={{ fontSize: 15, fontWeight: 700 }}>{money(sumOf(o))}</div>
            )}
          </div>
        );
      })}
      <div className="k-card k-total-card">
        <span>Tạm tính cả phiên</span>
        <b>{money(total)}</b>
      </div>
    </div>
  );
}