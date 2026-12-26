import { useEffect, useState } from 'react';
import { Ban, X } from 'lucide-react';
import { orderApi } from '../../api';
import { useToast } from '../../store/ToastContext';
import { money, ago, place } from '../../utils/format';

const REASONS = ['Hết món trong đơn', 'Bếp quá tải, không kịp phục vụ', 'Khách gọi nhầm / trùng đơn', 'Lý do khác'];

export const ITEM_PILL = {
  PENDING: ['Chờ xác nhận', 'yellow'],
  QUEUED: ['Chờ bếp', 'blue'],
  COOKING: ['Đang nấu', 'brand'],
  READY: ['Đã xong', 'green'],
  SERVED: ['Đã mang ra', 'gray'],
  CANCELLED: ['Đã hủy', 'red'],
};
export function orderPill(o) {
  if (o.status === 'PENDING') return ['Chờ xác nhận', 'yellow'];
  if (o.status === 'REJECTED') return ['Bị từ chối', 'red'];
  if (o.status === 'CANCELLED') return ['Đã hủy', 'red'];
  if (o.status === 'COMPLETED') return ['Hoàn tất', 'green'];
  if (o.items.some((i) => i.status === 'COOKING')) return ['Đang nấu', 'brand'];
  return ['Đã xác nhận', 'blue'];
}
export const Pill = ({ v, lg }) => <span className={`w-pill ${v[1]} ${lg ? 'lg' : ''}`}>{v[0]}</span>;

/** Hộp thoại giữa màn hình, đóng bằng Esc hoặc bấm nền */
export function WModal({ open, title, onClose, children, label }) {
  useEffect(() => {
    if (!open) return undefined;
    const k = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="w-modal-wrap" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="w-modal" role="dialog" aria-modal="true" aria-label={label || title}>
        <div className="w-card-head" style={{ alignItems: 'center' }}>
          <h2>{title}</h2>
          <button type="button" className="w-icon" aria-label="Đóng" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Thẻ đơn hàng của phục vụ: xác nhận / từ chối / hủy món / đã mang ra */
export default function OrderCard({ order, onChanged }) {
  const toast = useToast();
  const [busy, setBusy] = useState('');
  const [reject, setReject] = useState(false);
  const [reasonIdx, setReasonIdx] = useState(0);
  const [extra, setExtra] = useState('');
  const [err, setErr] = useState('');
  const [cancelItem, setCancelItem] = useState(null);
  const [cancelReason, setCancelReason] = useState('');

  const act = async (key, fn, msg) => {
    setBusy(key);
    try {
      await fn();
      toast.success(msg);
      onChanged?.();
      return true;
    } catch (e) {
      toast.error(e);
      return false;
    } finally {
      setBusy('');
    }
  };

  const pending = order.status === 'PENDING';
  const dead = order.status === 'REJECTED' || order.status === 'CANCELLED';
  const live = order.items.filter((i) => i.status !== 'CANCELLED');
  // đơn đã xuống bếp nhưng bếp chưa làm món nào vẫn từ chối được (đơn mang về đã thu tiền thì không)
  const canReject = !pending && !dead && order.status === 'CONFIRMED' && order.orderType !== 'TAKEAWAY' && live.length > 0 && live.every((i) => i.status === 'QUEUED');

  const doReject = async () => {
    const other = reasonIdx === REASONS.length - 1;
    if (other && !extra.trim()) return setErr('Nhập lý do cho khách');
    const reason = other ? extra.trim() : extra.trim() ? `${REASONS[reasonIdx]}. ${extra.trim()}` : REASONS[reasonIdx];
    if (await act('reject', () => orderApi.reject(order.id, reason), `Đã từ chối đơn ${order.code}`)) setReject(false);
    return null;
  };

  return (
    <div className={`w-card ${pending ? 'pending' : ''}`}>
      <div className="w-card-head">
        <div>
          <b>{place(order.tableName, order.orderType)}</b> <span className="w-code">· {order.code}</span>
          <div className="w-sub">
            {order.customerName} · {ago(order.createdAt)}
            {order.createdBy ? ' · nhân viên gọi' : ''}
          </div>
        </div>
        <Pill v={orderPill(order)} />
      </div>

      {order.items.map((it) => {
        const off = it.status === 'CANCELLED' || dead;
        const canCancel = !dead && ['PENDING', 'QUEUED'].includes(it.status);
        return (
          <div key={it.id} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className={`w-line ${off ? 'off' : ''}`}>
              <span style={{ minWidth: 0 }}>
                <span className="n">
                  {it.quantity} × {it.name}
                </span>
                {it.note && <div className="w-itemnote">↳ {it.note}</div>}
                {it.status === 'CANCELLED' && it.cancelReason && <div className="w-sub">Hủy: {it.cancelReason}</div>}
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                {!pending && !dead && <Pill v={ITEM_PILL[it.status] || [it.status, 'gray']} />}
                {canCancel && (
                  <button type="button" className="w-icon" aria-label={`Hủy món ${it.name}`} title="Hủy món" onClick={() => { setCancelItem(it); setCancelReason(''); }}>
                    <Ban size={17} />
                  </button>
                )}
              </span>
            </div>
            {it.status === 'READY' && (
              <button type="button" className="w-btn green" disabled={busy === `s${it.id}`} onClick={() => act(`s${it.id}`, () => orderApi.setItemStatus(it.id, 'SERVED'), `Đã mang ${it.name} ra bàn`)}>
                ✓ Đã mang ra
              </button>
            )}
          </div>
        );
      })}
      {order.note && <div className="w-sub">Ghi chú đơn: {order.note}</div>}
      {order.status === 'REJECTED' && order.rejectReason && <div className="w-sub" style={{ color: 'var(--danger)' }}>Lý do: {order.rejectReason}</div>}

      <div className="w-foot">
        <b>{money(order.total)}</b>
        {pending && (
          <span style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="w-btn outline" onClick={() => { setReject(true); setReasonIdx(0); setExtra(''); setErr(''); }}>
              ✕ Từ chối
            </button>
            <button type="button" className="w-btn" disabled={busy === 'confirm'} onClick={() => act('confirm', () => orderApi.confirm(order.id), `Đã xác nhận ${order.code}, chuyển xuống bếp`)}>
              ✓ Xác nhận
            </button>
          </span>
        )}
        {canReject && (
          <button type="button" className="w-btn outline" onClick={() => { setReject(true); setReasonIdx(0); setExtra(''); setErr(''); }}>
            ✕ Từ chối đơn
          </button>
        )}
      </div>

      <WModal open={reject} title={`Từ chối đơn ${order.code} · ${place(order.tableName, order.orderType)}`} onClose={() => setReject(false)}>
        <span className="w-sub" style={{ fontSize: 13 }}>
          Khách sẽ thấy lý do này trong mục “Đơn của tôi”.
        </span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {REASONS.map((r, i) => (
            <label key={r} className={`w-radio ${i === reasonIdx ? 'on' : ''}`}>
              <input type="radio" name={`rs-${order.id}`} checked={i === reasonIdx} onChange={() => { setReasonIdx(i); setErr(''); }} />
              {r}
            </label>
          ))}
        </div>
        <label className="w-field lg">
          Ghi chú thêm cho khách
          <textarea className="w-textarea" rows={2} maxLength={200} placeholder="VD: Mời bạn chọn Lẩu gà lá é thay thế" value={extra} onChange={(e) => { setExtra(e.target.value); setErr(''); }} />
          {err && <span style={{ color: 'var(--danger)', fontWeight: 500 }}>{err}</span>}
        </label>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="w-btn outline md" onClick={() => setReject(false)}>
            Hủy
          </button>
          <button type="button" className="w-btn danger md" disabled={busy === 'reject'} onClick={doReject}>
            Từ chối đơn
          </button>
        </div>
      </WModal>

      <WModal open={!!cancelItem} title={`Hủy món: ${cancelItem?.name || ''}`} onClose={() => setCancelItem(null)}>
        <label className="w-field lg">
          Lý do hủy
          <textarea className="w-textarea" rows={2} maxLength={200} placeholder="Khách đổi ý / hết món..." value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
        </label>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="w-btn outline md" onClick={() => setCancelItem(null)}>
            Đóng
          </button>
          <button
            type="button"
            className="w-btn danger md"
            disabled={busy === 'cancel'}
            onClick={async () => {
              if (await act('cancel', () => orderApi.cancelItem(cancelItem.id, cancelReason.trim() || 'Khách đổi ý'), `Đã hủy ${cancelItem.name}`)) setCancelItem(null);
            }}
          >
            Hủy món
          </button>
        </div>
      </WModal>
    </div>
  );
}
