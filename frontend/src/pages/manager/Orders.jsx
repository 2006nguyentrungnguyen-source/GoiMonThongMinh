import { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { managerOrderApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { useRealtime } from '../../hooks/useRealtime';
import { useToast } from '../../store/ToastContext';
import { money, timeOnly, isoDate, place } from '../../utils/format';
import { Button, ConfirmDialog, PageHeader, PageLoading, ErrorState, Empty, Badge } from '../../components/ui';

const STATUS = {
  PENDING: ['Chờ xác nhận', 'warning'],
  CONFIRMED: ['Đang phục vụ', 'info'],
  COMPLETED: ['Hoàn tất', 'success'],
  REJECTED: ['Bị từ chối', 'danger'],
  CANCELLED: ['Đã hủy', 'danger'],
  AWAITING_PAYMENT: ['Chờ thanh toán', 'warning'],
};
const FILTERS = [
  ['ALL', 'Tất cả', () => true],
  ['OPEN', 'Đang xử lý', (o) => ['PENDING', 'CONFIRMED', 'AWAITING_PAYMENT'].includes(o.status)],
  ['DONE', 'Hoàn tất', (o) => o.status === 'COMPLETED'],
  ['FAILED', 'Từ chối / hủy', (o) => ['REJECTED', 'CANCELLED'].includes(o.status)],
];

export default function ManagerOrders() {
  const toast = useToast();
  const [date, setDate] = useState(isoDate());
  const [filter, setFilter] = useState('ALL');
  const { data, loading, error, reload } = useAsync(() => managerOrderApi.list({ date }), [date]);
  const [delOne, setDelOne] = useState(null);
  const [delDay, setDelDay] = useState(false);
  const [busy, setBusy] = useState(false);
  useRealtime({ 'order.created': () => reload(true), 'order.updated': () => reload(true), 'payment.completed': () => reload(true) });

  const counts = useMemo(() => Object.fromEntries(FILTERS.map(([k, , fn]) => [k, (data || []).filter(fn).length])), [data]);
  const dayText = date.split('-').reverse().join('/');

  const run = async (fn, msg, close) => {
    setBusy(true);
    try {
      const r = await fn();
      toast.success(msg(r));
      close();
      reload(true);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  // các đơn khác bị xóa kèm (cùng phiên đã có hóa đơn)
  const siblings = (o) => (o.paid || o.sessionClosed ? (data || []).filter((x) => x.sessionId === o.sessionId && x.id !== o.id) : []);
  const list = (data || []).filter(FILTERS.find((f) => f[0] === filter)[2]);
  const revenue = (data || []).filter((o) => o.paid).reduce((a, o) => a + o.total, 0);

  return (
    <>
      <PageHeader
        title="Đơn hàng"
        subtitle="Xem và xóa đơn theo ngày (ví dụ đơn chạy thử)"
        actions={
          <>
            <input type="date" className="input" style={{ width: 170 }} aria-label="Ngày" value={date} max={isoDate()} onChange={(e) => setDate(e.target.value || isoDate())} />
            <Button variant="danger" icon={Trash2} disabled={!data?.length} onClick={() => setDelDay(true)}>
              Xóa tất cả đơn ngày {dayText}
            </Button>
          </>
        }
      />
      <div className="row wrap" style={{ gap: 8, marginBottom: 16 }}>
        {FILTERS.map(([k, label]) => (
          <button key={k} type="button" className={`w-chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>
            {label} ({counts[k] || 0})
          </button>
        ))}
        <span className="grow" />
        <span className="small muted">Đã thu trong ngày: <b style={{ color: 'var(--ink)' }}>{money(revenue)}</b> (tiền món)</span>
      </div>
      {loading ? (
        <PageLoading />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : !list.length ? (
        <div className="card">
          <Empty title={`Không có đơn nào ngày ${dayText}`} />
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Mã đơn</th>
                <th>Bàn</th>
                <th>Khách</th>
                <th>Giờ</th>
                <th>Món</th>
                <th className="right">Tiền món</th>
                <th>Trạng thái</th>
                <th>Thanh toán</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.map((o) => {
                const items = o.items.filter((i) => i.status !== 'CANCELLED');
                return (
                  <tr key={o.id}>
                    <td className="nowrap bold">{o.code}</td>
                    <td className="nowrap">{place(o.tableName, o.orderType)}</td>
                    <td>{o.customerName}</td>
                    <td className="nowrap">{timeOnly(o.createdAt)}</td>
                    <td className="small">{items.map((i) => `${i.quantity}× ${i.name}`).join(', ') || '—'}</td>
                    <td className="right nowrap">{money(o.total)}</td>
                    <td>
                      <Badge tone={STATUS[o.status]?.[1]}>{STATUS[o.status]?.[0] || o.status}</Badge>
                    </td>
                    <td>{o.paid ? <Badge tone="success">Đã thu</Badge> : <span className="muted small">Chưa thu</span>}</td>
                    <td className="right">
                      <Button size="sm" variant="ghost" icon={Trash2} aria-label={`Xóa đơn ${o.code}`} title="Xóa đơn" onClick={() => setDelOne(o)} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={!!delOne}
        danger
        title={`Xóa đơn ${delOne?.code || ''}?`}
        message={
          delOne
            ? delOne.paid || (delOne.sessionClosed && siblings(delOne).length)
              ? `Đơn này đã có hóa đơn. Xóa đơn sẽ xóa luôn hóa đơn, thanh toán${siblings(delOne).length ? ` và các đơn cùng hóa đơn (${siblings(delOne).map((x) => x.code).join(', ')})` : ''}. Doanh thu và báo cáo sẽ trừ đi phần này. Không khôi phục được.`
              : 'Đơn và các món trong đơn sẽ bị xóa. Không khôi phục được.'
            : ''
        }
        confirmText="Xóa đơn"
        loading={busy}
        onClose={() => setDelOne(null)}
        onConfirm={() => run(() => managerOrderApi.remove(delOne.id), (r) => `Đã xóa ${r.codes.join(', ')}`, () => setDelOne(null))}
      />
      <ConfirmDialog
        open={delDay}
        danger
        title={`Xóa tất cả đơn ngày ${dayText}?`}
        message={`Xóa ${data?.length || 0} đơn của ngày ${dayText}, kèm hóa đơn, thanh toán, yêu cầu và đánh giá của các bàn đó. Bàn đang có khách sẽ trở về Trống nếu không còn đơn. Không khôi phục được.`}
        confirmText="Xóa tất cả"
        loading={busy}
        onClose={() => setDelDay(false)}
        onConfirm={() => run(() => managerOrderApi.removeByDate(date), (r) => `Đã xóa ${r.deleted} đơn`, () => setDelDay(false))}
      />
    </>
  );
}
