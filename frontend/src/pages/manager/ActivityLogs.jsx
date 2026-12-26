import { useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { logApi, userApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { dateTime, timeOnly, dateOnly, isoDate } from '../../utils/format';
import { exportCSV } from '../../utils/exporter';
import { ROLE_LABEL } from '../../constants';
import { Button, ConfirmDialog, PageHeader, PageLoading, Pagination, Badge, Empty, ErrorState } from '../../components/ui';
import { useToast } from '../../store/ToastContext';

const ACTIONS = { LOGIN: ['Đăng nhập', 'default'], LOGOUT: ['Đăng xuất', 'default'], CREATE: ['Tạo mới', 'info'], UPDATE: ['Cập nhật', 'brand'], DELETE: ['Xóa', 'danger'], PAYMENT: ['Thanh toán', 'success'] };
const ENTITY = { menu_item: 'món', category: 'danh mục', table: 'bàn', promotion: 'khuyến mãi', user: 'tài khoản', order: 'đơn', order_item: 'món trong đơn', payment: 'hóa đơn', session: 'phiên bàn', settings: 'cài đặt', shift: 'ca làm việc', cash_slip: 'phiếu chi', auth: '' };
const actLabel = (l) => {
  const base = ACTIONS[l.action]?.[0] || l.action;
  const e = ENTITY[l.entity] ?? l.entity;
  return ['LOGIN', 'LOGOUT', 'PAYMENT'].includes(l.action) || !e ? base : `${base} ${e}`;
};

export default function ActivityLogs() {
  const [params, setParams] = useState({ date: '', username: '', action: '', page: 1, pageSize: 20 });
  const users = useAsync(() => userApi.list({}), []);
  const query = { q: params.username || undefined, action: params.action, page: params.page, pageSize: params.pageSize, from: params.date || undefined, to: params.date || undefined };
  const { data, loading, error, reload } = useAsync(() => logApi.list(query), [params.date, params.username, params.action, params.page]);
  const who = (username) => users.data?.find((u) => u.username === username);
  const set = (k) => (e) => setParams((p) => ({ ...p, [k]: e.target.value, page: 1 }));
  const toast = useToast();
  const [delOne, setDelOne] = useState(null);
  const [delDay, setDelDay] = useState(false);
  const [busy, setBusy] = useState(false);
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
  const dayText = params.date ? params.date.split('-').reverse().join('/') : '';
  const filterText = [params.username && `người dùng ${params.username === 'guest' ? 'Khách' : who(params.username)?.fullName || params.username}`, params.action && `thao tác "${ACTIONS[params.action]?.[0]}"`].filter(Boolean).join(', ');

  const cols = [
    { key: 'createdAt', label: 'Thời gian', format: dateTime },
    { key: 'username', label: 'Người thực hiện', format: (u) => who(u)?.fullName || (u === 'guest' ? 'Khách' : u) },
    { key: 'action', label: 'Thao tác' },
    { key: 'entity', label: 'Đối tượng' },
    { key: 'detail', label: 'Chi tiết' },
    { key: 'ip', label: 'IP' },
  ];

  return (
    <>
      <PageHeader
        title="Nhật ký hoạt động"
        subtitle="Ghi lại thao tác quan trọng của nhân viên và khách"
        actions={
          <>
            <Button variant="danger" icon={Trash2} disabled={!params.date || !data?.meta?.total} title={params.date ? '' : 'Chọn ngày để xóa nhật ký của ngày đó'} onClick={() => setDelDay(true)}>
              {params.date ? `Xóa nhật ký ngày ${dayText}` : 'Xóa nhật ký theo ngày'}
            </Button>
            <Button variant="secondary" icon={Download} onClick={async () => { const all = await logApi.list({ ...query, page: 1, pageSize: 100 }); exportCSV(all.data, cols, `nhat-ky${params.date ? `_${params.date}` : ''}.csv`); }}>Xuất CSV</Button>
          </>
        }
      />
      <div className="filters">
        <input type="date" className="input" aria-label="Ngày" value={params.date} max={isoDate()} onChange={set('date')} />
        {params.date !== isoDate() && <Button variant="ghost" onClick={() => setParams((p) => ({ ...p, date: isoDate(), page: 1 }))}>Hôm nay</Button>}
        <select className="select" aria-label="Người thực hiện" value={params.username} onChange={set('username')}>
          <option value="">Mọi người dùng</option>
          <option value="guest">Khách</option>
          {(users.data || []).map((u) => <option key={u.id} value={u.username}>{u.fullName} ({ROLE_LABEL[u.role]})</option>)}
        </select>
        <select className="select" aria-label="Loại thao tác" value={params.action} onChange={set('action')}>
          <option value="">Mọi thao tác</option>
          {Object.entries(ACTIONS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
        </select>
        {(params.date || params.username || params.action) && <Button variant="ghost" onClick={() => setParams({ date: '', username: '', action: '', page: 1, pageSize: 20 })}>Xóa lọc</Button>}
      </div>
      {loading ? <PageLoading /> : error ? <ErrorState error={error} onRetry={reload} /> : !data.data.length ? <div className="card"><Empty title="Không có hoạt động phù hợp" /></div> : (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Thời gian</th><th>Người thực hiện</th><th>Thao tác</th><th>Chi tiết</th><th /></tr></thead>
              <tbody>
                {data.data.map((l) => {
                  const u = who(l.username);
                  return (
                    <tr key={l.id}>
                      <td className="nowrap"><b>{timeOnly(l.createdAt)}</b> <span className="muted small">{dateOnly(l.createdAt).slice(0, 5)}</span></td>
                      <td className="nowrap"><b>{u?.fullName || (l.username === 'guest' ? 'Khách' : l.username)}</b> <span className="muted small">· {u ? ROLE_LABEL[u.role] : l.username === 'guest' ? 'Khách' : '—'}</span></td>
                      <td><Badge tone={ACTIONS[l.action]?.[1]}>{actLabel(l)}</Badge></td>
                      <td>{l.detail}</td>
                      <td className="right"><Button size="sm" variant="ghost" icon={Trash2} aria-label="Xóa dòng nhật ký" title="Xóa dòng này" onClick={() => setDelOne(l)} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination meta={data.meta} onPage={(page) => setParams((p) => ({ ...p, page }))} />
        </>
      )}

      <ConfirmDialog
        open={!!delOne}
        danger
        title="Xóa dòng nhật ký này?"
        message={delOne ? `${dateTime(delOne.createdAt)} · ${actLabel(delOne)} · ${delOne.detail || ''}` : ''}
        confirmText="Xóa"
        loading={busy}
        onClose={() => setDelOne(null)}
        onConfirm={() => run(() => logApi.remove(delOne.id), () => 'Đã xóa dòng nhật ký', () => setDelOne(null))}
      />
      <ConfirmDialog
        open={delDay}
        danger
        title={`Xóa nhật ký ngày ${dayText}?`}
        message={`Xóa ${data?.meta?.total || 0} dòng nhật ký của ngày ${dayText}${filterText ? ` (đang lọc: ${filterText})` : ''}. Không khôi phục được.`}
        confirmText="Xóa tất cả"
        loading={busy}
        onClose={() => setDelDay(false)}
        onConfirm={() => run(() => logApi.removeMany({ from: params.date, to: params.date, q: query.q, action: params.action || undefined }), (r) => `Đã xóa ${r.deleted} dòng nhật ký`, () => setDelDay(false))}
      />
    </>
  );
}
