import { useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { paymentApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { useToast } from '../../store/ToastContext';
import { useAuth } from '../../store/AuthContext';
import { money, dateTime, timeOnly, isoDate, place, stripVN } from '../../utils/format';
import { exportCSV } from '../../utils/exporter';
import { PAYMENT_METHOD, PAYMENT_STATUS } from '../../constants';
import { PageLoading } from '../../components/ui';
import PrintDialog from '../../components/PrintDialog';
import { CModal } from './parts';

const PILL = { PAID: 'green', REFUNDED: 'red', PENDING: 'yellow' };

export default function InvoiceHistory() {
  const toast = useToast();
  const { user } = useAuth();
  const [date, setDate] = useState(isoDate());
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [inv, setInv] = useState(null);
  const [refund, setRefund] = useState(null);
  const [reason, setReason] = useState('');
  const [refundMethod, setRefundMethod] = useState('CASH');
  const [reasonErr, setReasonErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [delOne, setDelOne] = useState(null);
  const [delAll, setDelAll] = useState(false);
  const { data, loading, reload } = useAsync(() => paymentApi.list({ from: date, to: date, status: status || undefined }), [date, status]);

  const kw = stripVN(q.trim().toLowerCase());
  const rows = (data || []).filter((p) => !kw || stripVN([p.code, p.tableName, p.pickupCode, p.customerName, p.phone].filter(Boolean).join(' ').toLowerCase()).includes(kw));
  const total = rows.filter((p) => p.status === 'PAID').reduce((a, p) => a + p.amount, 0);

  const openRefund = (p) => {
    setRefund(p);
    setReason('');
    setReasonErr('');
    setRefundMethod(p.method === 'VIETQR' ? 'VIETQR' : 'CASH');
  };
  const doRefund = async () => {
    if (reason.trim().length < 3) return setReasonErr('Nhập lý do (tối thiểu 3 ký tự)');
    setBusy(true);
    try {
      await paymentApi.refund(refund.id, { reason: reason.trim(), refundMethod });
      toast.success(`Đã hủy hóa đơn ${refund.code} và ghi nhận hoàn ${money(refund.amount)}`);
      setRefund(null);
      reload(true);
    } catch (e) {
      if (e.fieldErrors?.reason) setReasonErr(e.fieldErrors.reason);
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  const doDelete = async (fn, msg) => {
    setBusy(true);
    try {
      const r = await fn();
      toast.success(r?.skippedOpen ? `${msg}. Bỏ qua ${r.skippedOpen} hóa đơn của bàn chưa kết thúc phiên.` : msg);
      setDelOne(null);
      setDelAll(false);
      reload(true);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };
  const dayText = `ngày ${date.split('-').reverse().join('/')}`;

  const cols = [
    { key: 'code', label: 'Mã HĐ' },
    { key: 'paidAt', label: 'Thời gian', format: dateTime },
    { key: 'tableName', label: 'Bàn / loại', format: (v, r) => place(v, r.orderType) },
    { key: 'customerName', label: 'Khách' },
    { key: 'method', label: 'Phương thức', format: (v) => PAYMENT_METHOD[v] },
    { key: 'discount', label: 'Giảm giá' },
    { key: 'amount', label: 'Tổng' },
    { key: 'status', label: 'Trạng thái', format: (v) => PAYMENT_STATUS[v]?.label || v },
  ];

  return (
    <div className="c-page">
      <div className="c-head">
        <div>
          <h1>Lịch sử hóa đơn</h1>
          <p>Tra cứu, in lại, hủy và hoàn tiền</p>
        </div>
        <div className="c-row">
          <button type="button" className="c-btn" disabled={!rows.length} onClick={() => exportCSV(rows, cols, `hoa-don_${date}.csv`)}>
            <Download size={16} /> Xuất CSV
          </button>
          <button type="button" className="c-btn danger-soft" disabled={!data?.length} onClick={() => setDelAll(true)}>
            <Trash2 size={16} /> Xóa hóa đơn {dayText}
          </button>
        </div>
      </div>

      <div className="c-filters">
        {/* bỏ trống ô ngày thì giữ ngày cũ, tránh tải/xóa hóa đơn không theo ngày nào */}
        <input className="c-input" type="date" aria-label="Ngày" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        <select className="c-select" aria-label="Trạng thái" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Tất cả trạng thái</option>
          <option value="PAID">Đã thanh toán</option>
          <option value="REFUNDED">Đã hủy / hoàn</option>
        </select>
        <input className="c-input c-search" placeholder="Mã HĐ, bàn, SĐT..." value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {data && (
        <span className="c-summary">
          <b>{rows.length}</b> hóa đơn · thực thu <b>{money(total)}</b>
        </span>
      )}

      {loading ? (
        <PageLoading />
      ) : (
        <div className="c-hist">
          <table>
            <thead>
              <tr>
                <th>Mã HĐ</th>
                <th>Giờ</th>
                <th>Bàn / loại</th>
                <th>Khách</th>
                <th>Phương thức</th>
                <th className="r">Tổng</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <td className="code">{p.code}</td>
                  <td title={dateTime(p.paidAt || p.createdAt)}>{timeOnly(p.paidAt || p.createdAt)}</td>
                  <td>{place(p.tableName, p.orderType)}</td>
                  <td>{p.customerName}</td>
                  <td>
                    {PAYMENT_METHOD[p.method]}
                    {p.splitLabel ? <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{p.splitLabel}</div> : null}
                  </td>
                  <td className={`r amt ${p.status === 'REFUNDED' ? 'strike' : ''}`}>{money(p.amount)}</td>
                  <td>
                    <span className={`c-pill ${PILL[p.status] || 'brand'}`}>{PAYMENT_STATUS[p.status]?.label || p.status}</span>
                    {p.refundReason && <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 4 }}>{p.refundReason}</div>}
                  </td>
                  <td className="acts">
                    <span style={{ display: 'inline-flex', gap: 6 }}>
                      <button type="button" className="c-btn xs" onClick={() => setInv(p)}>
                        In lại
                      </button>
                      {p.status === 'PAID' && (
                        <button type="button" className="c-btn xs danger-soft" onClick={() => openRefund(p)}>
                          Hủy / hoàn
                        </button>
                      )}
                      <button type="button" className="c-btn xs" aria-label={`Xóa hóa đơn ${p.code}`} title="Xóa hóa đơn" onClick={() => setDelOne(p)}>
                        <Trash2 size={15} />
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', color: 'var(--ink-muted)', padding: 32 }}>
                    Không có hóa đơn phù hợp.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <CModal open={!!refund} title={`Hủy hóa đơn ${refund?.code || ''}?`} onClose={() => setRefund(null)}>
        <div className="box">
          {place(refund?.tableName, refund?.orderType)} · {refund?.customerName} · {timeOnly(refund?.paidAt)} · <b>{money(refund?.amount)}</b> · {PAYMENT_METHOD[refund?.method]}
        </div>
        <p>
          Hóa đơn sẽ bị trừ khỏi doanh thu và ghi vào nhật ký.
          {refund?.orderType === 'TAKEAWAY' ? ' Đơn mang về chưa giao sẽ bị hủy, bếp ngừng làm.' : ''}
        </p>
        <label className="c-field">
          Hình thức hoàn tiền
          <select className="c-select" value={refundMethod} onChange={(e) => setRefundMethod(e.target.value)}>
            <option value="CASH">Tiền mặt</option>
            <option value="VIETQR">Chuyển khoản</option>
          </select>
        </label>
        <label className="c-field">
          <span>
            Lý do <span style={{ color: 'var(--danger)' }}>*</span>
          </span>
          <textarea
            className="c-textarea"
            rows={3}
            placeholder="VD: Thu nhầm số tiền, khách trả lại món..."
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setReasonErr('');
            }}
          />
          {reasonErr && <span className="c-msg-bad">{reasonErr}</span>}
        </label>
        <div className="acts">
          <button type="button" className="c-btn" onClick={() => setRefund(null)}>
            Đóng
          </button>
          <button type="button" className="c-btn danger" disabled={busy} onClick={doRefund}>
            Xác nhận hủy & hoàn tiền
          </button>
        </div>
      </CModal>

      <CModal open={!!delOne} title={`Xóa hóa đơn ${delOne?.code || ''}?`} onClose={() => setDelOne(null)}>
        <div className="box">
          {place(delOne?.tableName, delOne?.orderType)} · {delOne?.customerName} · {timeOnly(delOne?.paidAt)} · <b>{money(delOne?.amount)}</b>
        </div>
        <p>Hóa đơn bị xóa khỏi lịch sử, doanh thu và báo cáo sẽ trừ đi phần này. Việc xóa được ghi vào nhật ký hoạt động. Không khôi phục được.</p>
        <div className="acts">
          <button type="button" className="c-btn" onClick={() => setDelOne(null)}>
            Đóng
          </button>
          <button type="button" className="c-btn danger" disabled={busy} onClick={() => doDelete(() => paymentApi.remove(delOne.id), `Đã xóa hóa đơn ${delOne.code}`)}>
            Xóa hóa đơn
          </button>
        </div>
      </CModal>
      <CModal open={delAll} title={`Xóa hóa đơn ${dayText}?`} onClose={() => setDelAll(false)}>
        <p>
          Xóa {status ? 'tất cả' : <b>{data?.length || 0}</b>} hóa đơn {dayText}, gồm cả đã thanh toán và đã hoàn (không tính bộ lọc trạng thái và ô tìm kiếm). Hóa đơn của bàn chưa kết thúc phiên được giữ lại. Doanh thu và báo cáo sẽ trừ đi phần này. Không khôi phục được.
        </p>
        <div className="acts">
          <button type="button" className="c-btn" onClick={() => setDelAll(false)}>
            Đóng
          </button>
          <button type="button" className="c-btn danger" disabled={busy} onClick={() => doDelete(() => paymentApi.removeRange(date, date), `Đã xóa hóa đơn ${dayText}`)}>
            Xóa tất cả
          </button>
        </div>
      </CModal>

      <PrintDialog invoice={inv} reprint cashierName={user?.fullName} onClose={() => setInv(null)} />
    </div>
  );
}