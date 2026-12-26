import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BellRing, CreditCard, CheckCircle2 } from 'lucide-react';
import { publicApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { useRealtime } from '../../hooks/useRealtime';
import { useGuest } from '../../store/GuestContext';
import { useToast } from '../../store/ToastContext';
import { money, timeOnly } from '../../utils/format';
import { Sheet, useNotify } from './parts';

const activeTotal = (orders = []) =>
  orders
    .filter((o) => !['CANCELLED', 'REJECTED'].includes(o.status))
    .flatMap((o) => o.items)
    .filter((i) => i.status !== 'CANCELLED')
    .reduce((a, i) => a + i.price * i.quantity, 0);

export default function SupportPage() {
  const { session } = useGuest();
  const toast = useToast();
  const notify = useNotify();
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(params.get('open') === '1');
  const [type, setType] = useState('CALL_STAFF');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const requests = useAsync(() => publicApi.requests().catch(() => []), []);
  const orders = useAsync(() => publicApi.orders().catch(() => []), []);

  useEffect(() => {
    if (params.get('open')) setParams({}, { replace: true });
  }, [params, setParams]);

  useRealtime({
    'request.updated': () => requests.reload(true),
    'request.resolved': () => requests.reload(true),
    'order.updated': () => orders.reload(true),
    'connection.open': () => requests.reload(true),
  });

  const table = session?.table?.name || session?.tableName;
  const last = (requests.data || [])[0];
  const show = last && (last.status === 'PENDING' || (last.resolvedAt && Date.now() - new Date(last.resolvedAt).getTime() < 10 * 60 * 1000));

  const openSheet = (t) => {
    setType(t);
    setOpen(true);
  };
  const send = async () => {
    setSending(true);
    try {
      await publicApi.request({ type, note: note.trim() });
      setOpen(false);
      setNote('');
      notify('Đã gửi yêu cầu tới nhân viên');
      requests.reload(true);
    } catch (e) {
      toast.error(e);
    } finally {
      setSending(false);
    }
  };

  const cancelReq = async () => {
    setSending(true);
    try {
      await publicApi.cancelRequest(last.id);
      notify('Đã hủy yêu cầu');
      requests.reload(true);
    } catch (e) {
      toast.error(e);
      requests.reload(true);
    } finally {
      setSending(false);
    }
  };

  let sent = null;
  if (show) {
    const pay = last.type === 'PAYMENT';
    if (last.status !== 'PENDING')
      sent = {
        title: pay ? 'Thu ngân đang in hóa đơn cho bạn' : 'Nhân viên đang đến bàn của bạn',
        text: pay
          ? `Nhân viên đã báo thu ngân lúc ${timeOnly(last.resolvedAt)}, hóa đơn sẽ được đưa đến bàn ${table}.`
          : `Nhân viên đã nhận yêu cầu lúc ${timeOnly(last.resolvedAt)}${last.note ? ` – “${last.note}”` : ''}.`,
      };
    else
      sent = {
        title: pay ? 'Đã gửi yêu cầu thanh toán' : 'Đã gọi nhân viên',
        text: pay ? `Nhân viên sẽ báo thu ngân in hóa đơn và đưa đến bàn ${table}.` : `Nhân viên sẽ tới bàn ${table} trong giây lát.`,
      };
  }

  return (
    <div className="k-body">
      <h1 className="k-h1">Tiện ích</h1>
      <div className="k-util-grid">
        <button type="button" className="k-util-btn" onClick={() => openSheet('CALL_STAFF')}>
          <BellRing size={26} />
          <b>Gọi nhân viên</b>
        </button>
        <button type="button" className="k-util-btn" onClick={() => openSheet('PAYMENT')}>
          <CreditCard size={26} />
          <b>Yêu cầu thanh toán</b>
        </button>
      </div>
      {sent && (
        <div role="status" className="k-sent">
          <CheckCircle2 size={24} style={{ flex: 'none' }} />
          <div>
            <b>{sent.title}</b>
            <div>{sent.text}</div>
            {last.status === 'PENDING' && (
              <button type="button" className="k-btn-outline-green" disabled={sending} onClick={cancelReq}>
                Hủy yêu cầu
              </button>
            )}
          </div>
        </div>
      )}

      <Sheet open={open} title="Bạn cần hỗ trợ gì?" onClose={() => setOpen(false)}>
        <div className="k-seg">
          <button type="button" className={type === 'CALL_STAFF' ? 'on' : ''} onClick={() => setType('CALL_STAFF')}>
            Gọi nhân viên
          </button>
          <button type="button" className={type === 'PAYMENT' ? 'on' : ''} onClick={() => setType('PAYMENT')}>
            Yêu cầu thanh toán
          </button>
        </div>
        {type === 'PAYMENT' && (
          <>
            <div className="k-sum-line">
              <span>Tạm tính cả phiên</span>
              <b>{money(activeTotal(orders.data))}</b>
            </div>
          </>
        )}
        <label className="k-field">
          Lời nhắn (không bắt buộc)
          <textarea className="k-textarea" rows={2} maxLength={200} placeholder="VD: Cho thêm chén, khăn giấy..." value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <button type="button" className="k-btn" disabled={sending} onClick={send}>
          {sending ? 'Đang gửi...' : 'Gửi yêu cầu'}
        </button>
        <Link to="/review" className="k-link" style={{ padding: 4 }}>
          Đánh giá trải nghiệm
        </Link>
      </Sheet>
    </div>
  );
}