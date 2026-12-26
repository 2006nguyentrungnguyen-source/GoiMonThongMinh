import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Trash2 } from 'lucide-react';
import { customerApi, reviewApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { useToast } from '../../store/ToastContext';
import { money, dateTime, dateOnly, place } from '../../utils/format';
import { exportCSV } from '../../utils/exporter';
import { Button, ConfirmDialog, PageHeader, PageLoading, SearchInput, Pagination, Empty, SubNav, Stars, ErrorState } from '../../components/ui';

export function CustomerTabs() {
  const stats = useAsync(() => reviewApi.stats(), []);
  return (
    <SubNav
      label="Khách hàng"
      items={[
        { to: '/manager/customers', label: 'Danh sách khách' },
        { to: '/manager/reviews', label: `Đánh giá${stats.data ? ` (${stats.data.total})` : ''}` },
      ]}
    />
  );
}

function Detail({ c, onChanged }) {
  const toast = useToast();
  const [delVisit, setDelVisit] = useState(null);
  const [busy, setBusy] = useState(false);
  const history = useAsync(() => customerApi.orders(c.id), [c.id]);
  const review = useAsync(() => reviewApi.list({ q: c.fullName, page: 1, pageSize: 10 }), [c.id]);
  const last = review.data?.data?.find((r) => r.customerName === c.fullName);
  const fav = {};
  (history.data?.sessions || []).forEach((s) => s.items.forEach((i) => (fav[i.name] = (fav[i.name] || 0) + i.quantity)));
  const favs = Object.entries(fav).sort((a, b) => b[1] - a[1]).slice(0, 4);

  const removeVisit = async () => {
    setBusy(true);
    try {
      await customerApi.removeVisit(c.id, delVisit.id);
      toast.success(`Đã xóa lượt ghé ${dateOnly(delVisit.openedAt).slice(0, 5)} · ${place(delVisit.tableName)}`);
      setDelVisit(null);
      history.reload(true);
      onChanged();
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="panel" aria-label={`Chi tiết khách ${c.fullName}`}>
      <div>
        <h3>{c.fullName}</h3>
        <span className="small muted">{c.phone} · {c.visitCount} lượt · {money(c.totalSpent)}</span>
      </div>
      <b className="small">Lịch sử gọi món</b>
      {history.loading ? <PageLoading /> : !history.data?.sessions?.length ? <span className="small muted">Chưa có lần gọi món nào.</span> : (
        <div className="stack" style={{ gap: 8, maxHeight: 280, overflowY: 'auto' }}>
          {history.data.sessions.slice(0, 8).map((s) => (
            <div key={s.id} style={{ border: '1px solid var(--line)', borderRadius: 10, padding: '10px 12px' }}>
              <div className="row-between small">
                <b>{dateOnly(s.openedAt).slice(0, 5)} · {place(s.tableName)}</b>
                <span className="row" style={{ gap: 6 }}>
                  <b className="price">{money(s.total)}</b>
                  <Button size="sm" variant="ghost" icon={Trash2} aria-label={`Xóa lượt ${dateOnly(s.openedAt).slice(0, 5)} ${place(s.tableName)}`} title={s.status === 'CLOSED' ? 'Xóa lượt này' : 'Khách đang được phục vụ, chưa xóa được'} disabled={s.status !== 'CLOSED'} onClick={() => setDelVisit(s)} />
                </span>
              </div>
              <div className="xs muted" style={{ marginTop: 2 }}>{s.items.map((i) => `${i.name}${i.quantity > 1 ? ` ×${i.quantity}` : ''}`).join(', ')}</div>
            </div>
          ))}
        </div>
      )}
      {favs.length > 0 && (
        <>
          <b className="small">Hay gọi</b>
          <div className="row wrap" style={{ gap: 6 }}>{favs.map(([n, q]) => <span key={n} className="badge">{n} ×{q}</span>)}</div>
        </>
      )}
      <b className="small">Đánh giá gần nhất</b>
      {review.loading ? null : last ? (
        <div style={{ background: 'var(--surface-100)', border: '1px solid var(--line)', borderRadius: 10, padding: '10px 12px' }} className="stack">
          <div className="row-between"><Stars value={last.rating} size={14} /><span className="xs muted">{dateOnly(last.createdAt).slice(0, 5)}</span></div>
          <span className="small">{last.comment || <span className="muted">(Không có nhận xét)</span>}</span>
          <Link to="/manager/reviews" className="small bold">Xem tất cả đánh giá →</Link>
        </div>
      ) : <span className="small muted">Khách chưa để lại đánh giá.</span>}
      <ConfirmDialog
        open={!!delVisit}
        danger
        title={delVisit ? `Xóa lượt ${dateOnly(delVisit.openedAt).slice(0, 5)} · ${place(delVisit.tableName)}?` : 'Xóa lượt ghé?'}
        message={delVisit ? `Xóa lượt ghé của ${c.fullName} (${money(delVisit.total)}), kèm đơn, hóa đơn, thanh toán, yêu cầu và đánh giá của lượt này. Doanh thu và số lượt ghé trong báo cáo sẽ giảm theo. Không khôi phục được.` : ''}
        confirmText="Xóa lượt"
        loading={busy}
        onClose={() => setDelVisit(null)}
        onConfirm={removeVisit}
      />
    </aside>
  );
}

export default function Customers() {
  const [params, setParams] = useState({ q: '', page: 1, pageSize: 15, sort: 'lastVisitAt' });
  const { data, loading, error, reload } = useAsync(() => customerApi.list(params), [params.q, params.page, params.sort]);
  const [selId, setSelId] = useState(null);
  const rows = data?.data || [];
  const sel = rows.find((c) => c.id === selId) || rows[0];
  useEffect(() => { if (rows.length && !rows.some((c) => c.id === selId)) setSelId(rows[0].id); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const cols = [
    { key: 'fullName', label: 'Họ tên' },
    { key: 'phone', label: 'Số điện thoại' },
    { key: 'visitCount', label: 'Lượt ghé' },
    { key: 'totalSpent', label: 'Tổng chi (đ)' },
    { key: 'lastVisitAt', label: 'Lần gần nhất', format: dateTime },
  ];
  const exportAll = async () => {
    const all = await customerApi.list({ ...params, page: 1, pageSize: 100 });
    exportCSV(all.data, cols, 'khach-hang.csv');
  };

  return (
    <>
      <PageHeader title="Khách hàng" subtitle="Khách được ghi nhận qua số điện thoại khi quét QR" actions={<Button variant="secondary" icon={Download} onClick={exportAll}>Xuất CSV</Button>} />
      <CustomerTabs />
      <div className="split">
        <div className="stack">
          <div className="row wrap">
            <div className="grow"><SearchInput value={params.q} onChange={(q) => setParams((p) => ({ ...p, q, page: 1 }))} placeholder="Tìm theo tên hoặc số điện thoại..." /></div>
            <select className="select" style={{ width: 190 }} aria-label="Sắp xếp" value={params.sort} onChange={(e) => setParams((p) => ({ ...p, sort: e.target.value, page: 1 }))}>
              <option value="lastVisitAt">Mới ghé gần đây</option>
              <option value="totalSpent">Chi tiêu nhiều nhất</option>
              <option value="visitCount">Ghé nhiều nhất</option>
            </select>
          </div>
          {loading ? <PageLoading /> : error ? <ErrorState error={error} onRetry={reload} /> : !rows.length ? <div className="card"><Empty title="Không có khách hàng" /></div> : (
            <>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Khách</th><th>Lượt ghé</th><th>Tổng chi</th><th>Lần gần nhất</th></tr></thead>
                  <tbody>
                    {rows.map((c) => (
                      <tr key={c.id} className={sel?.id === c.id ? 'selected' : ''}>
                        <td><button type="button" className="link-btn" onClick={() => setSelId(c.id)}>{c.fullName}</button><br /><span className="small muted">{c.phone}</span></td>
                        <td>{c.visitCount}</td>
                        <td className="price">{money(c.totalSpent)}</td>
                        <td>{dateOnly(c.lastVisitAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination meta={data.meta} onPage={(page) => setParams((p) => ({ ...p, page }))} />
            </>
          )}
        </div>
        {sel ? <Detail key={sel.id} c={sel} onChanged={() => reload(true)} /> : <div />}
      </div>
    </>
  );
}