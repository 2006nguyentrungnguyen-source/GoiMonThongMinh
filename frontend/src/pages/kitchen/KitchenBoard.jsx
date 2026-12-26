import { useEffect, useState } from 'react';
import { Undo2, Ban, Maximize2, Minimize2, ChefHat } from 'lucide-react';
import { kitchenApi, orderApi, menuApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { useRealtime } from '../../hooks/useRealtime';
import { useInterval } from '../../hooks/useInterval';
import { useToast } from '../../store/ToastContext';
import { minutesSince, timeOnly } from '../../utils/format';
import { ConfirmDialog, PageLoading, ErrorState } from '../../components/ui';
import { CModal } from '../cashier/parts';

const REASONS = ['Hết nguyên liệu', 'Khách đổi ý', 'Làm hỏng món', 'Ghi nhầm món'];

const COLS = [
  { status: 'QUEUED', title: 'Chờ làm', next: 'COOKING', nextLabel: 'Bắt đầu nấu', empty: 'Không có món đang chờ' },
  { status: 'COOKING', title: 'Đang nấu', next: 'READY', nextLabel: 'Xong', green: true, back: 'QUEUED', empty: 'Không có món đang nấu' },
  { status: 'READY', title: 'Chờ mang ra', back: 'COOKING', empty: 'Không có món chờ mang ra' },
];
const LATE_MIN = 15;
const clock = () => new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

export default function KitchenBoard() {
  const toast = useToast();
  const { data, loading, error, reload, setData } = useAsync(() => kitchenApi.items(), []);
  const [soldOut, setSoldOut] = useState(null);
  // hủy món (chỉ món chưa nấu)
  const [cancelIt, setCancelIt] = useState(null);
  const [reason, setReason] = useState('');
  const [alsoSoldOut, setAlsoSoldOut] = useState(false);
  const [reasonErr, setReasonErr] = useState('');
  const [full, setFull] = useState(false);
  const [busy, setBusy] = useState(null);
  const [, tick] = useState(0);
  useInterval(() => tick((x) => x + 1), 30000);
  useRealtime({ 'order.created': () => reload(true), 'order.updated': () => reload(true), 'order_item.updated': () => reload(true), 'connection.open': () => reload(true) });

  // thoát toàn màn hình bằng Esc của trình duyệt -> tắt luôn chế độ toàn màn hình của trang
  useEffect(() => {
    const onChange = () => !document.fullscreenElement && setFull(false);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const toggleFull = async () => {
    if (!full) {
      setFull(true);
      try {
        await document.documentElement.requestFullscreen?.();
      } catch {
        /* trình duyệt không cho: vẫn che sidebar */
      }
    } else {
      setFull(false);
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    }
  };

  if (loading) return <PageLoading />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  const move = async (it, status) => {
    setBusy(it.id);
    setData((d) => d.map((x) => (x.id === it.id ? { ...x, status } : x)));
    try {
      await orderApi.setItemStatus(it.id, status);
    } catch (e) {
      toast.error(e);
      reload(true);
    } finally {
      setBusy(null);
    }
  };

  const markSoldOut = async () => {
    try {
      await menuApi.setAvailability(soldOut.menuItemId, false);
      toast.success(`Đã báo hết: ${soldOut.name}. Thực đơn của khách cập nhật ngay.`);
      setSoldOut(null);
    } catch (e) {
      toast.error(e);
    }
  };

  const openCancel = (it) => {
    setCancelIt(it);
    setReason('');
    setAlsoSoldOut(false);
    setReasonErr('');
  };
  const doCancel = async () => {
    if (reason.trim().length < 3) return setReasonErr('Chọn hoặc nhập lý do hủy');
    const it = cancelIt;
    setBusy(it.id);
    try {
      await orderApi.cancelItem(it.id, reason.trim());
      if (alsoSoldOut) await menuApi.setAvailability(it.menuItemId, false);
      toast.success(`Đã hủy ${it.quantity} × ${it.name}${alsoSoldOut ? ' và báo hết món' : ''}. Phục vụ và khách đã được báo.`);
      setCancelIt(null);
      reload(true);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(null);
    }
  };

  const empty = !data.some((x) => COLS.some((c) => c.status === x.status));

  const board = (
    <div className="kb-page">
      <div className="kb-head">
        <div>
          <h1>
            Màn hình bếp{full ? ` · ${clock()}` : ''}
          </h1>
          <p>{empty ? 'Hết món cần làm – món mới sẽ hiện ở đây kèm chuông báo' : `Món được sắp theo thời gian xác nhận, quá ${LATE_MIN} phút được đánh dấu đỏ`}</p>
        </div>
        <button type="button" className="kb-full-btn" onClick={toggleFull}>
          {full ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
          {full ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
        </button>
      </div>
      <div className="kb-cols">
        {COLS.map((col) => {
          const items = data.filter((x) => x.status === col.status);
          return (
            <section key={col.status} className="kb-col" aria-label={col.title}>
              <div className="kb-col-head">
                <h2>{col.title}</h2>
                <b>{items.length}</b>
              </div>
              {items.map((it) => {
                const mins = minutesSince(it.orderedAt);
                const late = col.status !== 'READY' && mins >= LATE_MIN;
                const take = it.orderType === 'TAKEAWAY';
                return (
                  <div key={it.id} className={`kb-card ${late ? 'late' : ''}`}>
                    <div className="kb-card-top">
                      <span className="kb-where">
                        <b>{take ? it.tableName : `Bàn ${it.tableName}`}</b>
                        {take && <span className="kb-take">MANG VỀ</span>}
                      </span>
                      <span className="kb-time">
                        ⏱ {mins}′ · {timeOnly(it.orderedAt)}
                      </span>
                    </div>
                    <b className="kb-dish">
                      {it.quantity} × {it.name}
                    </b>
                    {it.note && <div className="kb-note">Ghi chú: {it.note}</div>}
                    {it.orderNote && <div className="kb-order-note">Đơn: {it.orderNote}</div>}
                    <div className="kb-actions">
                      <span className="kb-icons">
                        <button type="button" className="kb-icon" aria-label="Lùi trạng thái" title="Lùi trạng thái" disabled={!col.back || busy === it.id} onClick={() => move(it, col.back)}>
                          <Undo2 size={18} />
                        </button>
                        {col.status === 'QUEUED' && (
                          <button type="button" className="kb-icon danger" aria-label="Hủy món" title="Hủy món" disabled={busy === it.id} onClick={() => openCancel(it)}>
                            <Ban size={18} />
                          </button>
                        )}
                        {col.status === 'COOKING' && (
                          <button type="button" className="kb-icon danger" aria-label="Báo hết món" title="Báo hết món" onClick={() => setSoldOut(it)}>
                            <Ban size={18} />
                          </button>
                        )}
                      </span>
                      {col.next ? (
                        <button type="button" className={`kb-btn ${col.green ? 'green' : ''}`} disabled={busy === it.id} onClick={() => move(it, col.next)}>
                          {col.nextLabel}
                        </button>
                      ) : (
                        <span className="kb-wait">Chờ phục vụ mang ra</span>
                      )}
                    </div>
                  </div>
                );
              })}
              {!items.length && (
                <div className="kb-empty">
                  <ChefHat size={32} />
                  {col.empty}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );

  return (
    <>
      {full ? <div className="kb-full">{board}</div> : board}
      <ConfirmDialog
        open={!!soldOut}
        danger
        title="Báo hết món"
        message={`Ngừng bán "${soldOut?.name}"? Khách sẽ không gọi được món này nữa. Phục vụ cần hủy món trong các đơn đang chờ và báo khách. Mở bán lại ở trang "Báo hết món".`}
        confirmText="Báo hết"
        onConfirm={markSoldOut}
        onClose={() => setSoldOut(null)}
      />
      <CModal open={!!cancelIt} title={`Hủy món: ${cancelIt?.quantity} × ${cancelIt?.name}`} onClose={() => setCancelIt(null)}>
        <p>
          {cancelIt?.orderType === 'TAKEAWAY' ? `Đơn mang về ${cancelIt?.tableName}` : `Bàn ${cancelIt?.tableName}`}. Món bị hủy không tính tiền, phục vụ và khách nhận thông báo ngay.
        </p>
        <div className="c-field">
          Lý do hủy
          <div className="c-chips">
            {REASONS.map((r) => (
              <button key={r} type="button" className={`c-chip ${reason === r ? 'on' : ''}`} onClick={() => { setReason(r); setReasonErr(''); if (r === 'Hết nguyên liệu') setAlsoSoldOut(true); }}>
                {r}
              </button>
            ))}
          </div>
          <textarea className="c-textarea" rows={2} placeholder="Hoặc nhập lý do khác..." value={reason} onChange={(e) => { setReason(e.target.value); setReasonErr(''); }} />
          {reasonErr && <span className="c-msg-bad">{reasonErr}</span>}
        </div>
        <label className="c-check">
          <input type="checkbox" checked={alsoSoldOut} onChange={(e) => setAlsoSoldOut(e.target.checked)} />
          Báo hết món luôn (khách không gọi được món này nữa)
        </label>
        <div className="acts">
          <button type="button" className="c-btn" onClick={() => setCancelIt(null)}>
            Đóng
          </button>
          <button type="button" className="c-btn danger" disabled={busy === cancelIt?.id} onClick={doCancel}>
            Hủy món
          </button>
        </div>
      </CModal>
    </>
  );
}
