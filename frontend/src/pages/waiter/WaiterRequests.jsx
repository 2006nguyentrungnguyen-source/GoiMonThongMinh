import { useNavigate } from 'react-router-dom';
import { requestApi, tableApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { useRealtime } from '../../hooks/useRealtime';
import { useToast } from '../../store/ToastContext';
import { ago, timeOnly } from '../../utils/format';
import { PageHeader, PageLoading, ErrorState } from '../../components/ui';
import { Pill } from './OrderCard';

export default function WaiterRequests() {
  const toast = useToast();
  const navigate = useNavigate();
  const { data, loading, error, reload } = useAsync(async () => {
    const [reqs, board] = await Promise.all([requestApi.list(), tableApi.list().catch(() => [])]);
    const guestBySession = new Map(board.filter((t) => t.session).map((t) => [t.session.id, t.session.customerName]));
    return reqs.map((r) => ({ ...r, customerName: guestBySession.get(r.sessionId) || '' }));
  }, []);
  useRealtime({ 'request.created': () => reload(true), 'request.resolved': () => reload(true), 'connection.open': () => reload(true) });

  if (loading) return <PageLoading />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  const resolve = async (r) => {
    try {
      await requestApi.resolve(r.id);
      toast.success(r.type === 'PAYMENT' ? `Đã báo thu ngân in hóa đơn bàn ${r.tableName}` : `Đã xử lý yêu cầu bàn ${r.tableName}`);
      reload(true);
    } catch (e) {
      toast.error(e);
    }
  };

  const open = data.filter((r) => r.status === 'PENDING');
  const done = data.filter((r) => r.status !== 'PENDING').slice(0, 12);

  const card = (r) => {
    const pay = r.type === 'PAYMENT';
    const msg = pay ? `Khách yêu cầu thanh toán${r.note ? ` · “${r.note}”` : ''}` : r.note ? `“${r.note}”` : 'Khách cần nhân viên tới bàn';
    return (
      <div key={r.id} className="w-card" style={{ opacity: r.status === 'PENDING' ? 1 : 0.7 }}>
        <div className="w-card-head">
          <div>
            <b style={{ fontSize: 18 }}>Bàn {r.tableName}</b>
            <div className="w-sub">
              {r.customerName ? `${r.customerName} · ` : ''}
              {ago(r.createdAt)}
            </div>
          </div>
          <Pill lg v={pay ? ['Yêu cầu thanh toán', 'yellow'] : ['Gọi nhân viên', 'blue']} />
        </div>
        <div className="w-msg">{msg}</div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', alignItems: 'center' }}>
          {r.status === 'PENDING' ? (
            <>
              {pay && r.tableId && (
                <button type="button" className="w-btn outline" onClick={() => navigate(`/waiter?table=${r.tableId}`)}>
                  Mở hóa đơn
                </button>
              )}
              <button type="button" className="w-btn green" onClick={() => resolve(r)}>
                {pay ? '✓ Đã báo thu ngân' : '✓ Đã xử lý'}
              </button>
            </>
          ) : (
            <span className="w-sub">Đã xử lý lúc {timeOnly(r.resolvedAt)}</span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="w-stack" style={{ gap: 20 }}>
      <PageHeader title="Yêu cầu của khách" subtitle="Gọi nhân viên và yêu cầu thanh toán từ các bàn" />
      <div className="w-grid" style={{ marginTop: -20 }}>
        {open.length ? open.map(card) : <div className="w-empty">Không có yêu cầu nào đang chờ.</div>}
      </div>
      {done.length > 0 && (
        <>
          <h3 style={{ margin: '8px 0 0', fontSize: 18 }}>Đã xử lý gần đây</h3>
          <div className="w-grid">{done.map(card)}</div>
        </>
      )}
    </div>
  );
}