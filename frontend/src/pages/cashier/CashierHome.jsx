import { useNavigate } from 'react-router-dom';
import { sessionApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { useRealtime } from '../../hooks/useRealtime';
import { money, timeOnly } from '../../utils/format';
import { PageLoading } from '../../components/ui';

export default function CashierHome() {
  const navigate = useNavigate();
  const { data, loading, reload } = useAsync(() => sessionApi.list({ status: 'OPEN' }), []);
  useRealtime({ 'request.created': () => reload(true), 'session.updated': () => reload(true), 'order.updated': () => reload(true), 'order.created': () => reload(true), 'payment.completed': () => reload(true) });
  if (loading) return <PageLoading />;
  const sorted = [...data].filter((s) => s.type !== 'TAKEAWAY').sort((a, b) => (b.status === 'PAYMENT_REQUESTED') - (a.status === 'PAYMENT_REQUESTED'));
  const reqCount = sorted.filter((s) => s.status === 'PAYMENT_REQUESTED').length;

  return (
    <div className="c-page">
      <div className="c-head">
        <div>
          <h1>Thanh toán</h1>
          <p>
            {sorted.length} bàn đang phục vụ{reqCount ? ` · ${reqCount} bàn yêu cầu thanh toán (hiển thị đầu tiên)` : ''}
          </p>
        </div>
      </div>
      {!sorted.length ? (
        <div className="c-empty">Không có bàn nào đang phục vụ.</div>
      ) : (
        <div className="c-tables">
          {sorted.map((s) => {
            const req = s.status === 'PAYMENT_REQUESTED';
            return (
              <button key={s.id} type="button" className={`c-table ${req ? 'req' : ''}`} onClick={() => navigate(`/cashier/${s.id}`)}>
                <div className="top">
                  <span className="code">{s.tableName}</span>
                  {req ? <span className="c-pill yellow">Yêu cầu thanh toán</span> : <span className="c-pill brand">Đang phục vụ</span>}
                </div>
                <span className="sub">
                  {s.customerName} · {s.guestCount} khách · từ {timeOnly(s.openedAt)}
                  {s.mergedTableNames?.length ? ` · gộp ${s.mergedTableNames.join(', ')}` : ''}
                </span>
                <span className="items">
                  {s.itemCount ?? 0} món · {s.orderCount} đơn
                </span>
                {s.pendingOrders > 0 && <span className="warn">{s.pendingOrders} đơn chưa xác nhận</span>}
                <div className="foot">
                  <b>{money(s.total)}</b>
                  <span className="c-go">Tính tiền →</span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
