import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { sessionApi, tableApi } from '../../api';
import { useToast } from '../../store/ToastContext';
import { money, timeOnly } from '../../utils/format';
import { PageLoading } from '../../components/ui';
import { Pill, orderPill } from './OrderCard';

const TABLE_PILL = {
  AVAILABLE: ['Trống', 'gray'],
  OCCUPIED: ['Có khách', 'brand'],
  PAYMENT_REQUESTED: ['Chờ thanh toán', 'yellow'],
};

function Drawer({ narrow, label, onClose, children }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="w-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className={`w-drawer ${narrow ? 'narrow' : ''}`} role="dialog" aria-modal="true" aria-label={label}>
        {children}
      </aside>
    </div>
  );
}

function Head({ table, sub, onClose }) {
  return (
    <div className="w-drawer-head">
      <div>
        <h2>
          Bàn {table.name} <Pill v={table.mergedInto ? ['Đã gộp', 'blue'] : TABLE_PILL[table.status] || [table.status, 'gray']} />
        </h2>
        <div className="w-sub">{sub}</div>
      </div>
      <button type="button" className="w-icon" aria-label="Đóng" onClick={onClose}>
        <X size={22} />
      </button>
    </div>
  );
}

/** Mở bàn trống cho khách vãng lai */
function OpenTable({ table, onClose, onChanged }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [n, setN] = useState(2);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const over = n > (table.seats || 99);

  const open = async (thenOrder) => {
    const p = phone.replace(/\s/g, '');
    if (p && !/^0\d{9}$/.test(p)) return setErr('Số điện thoại không hợp lệ (VD: 0912345678)');
    setBusy(true);
    try {
      const s = await sessionApi.open({ tableId: table.id, customerName: name.trim() || 'Khách lẻ', phone: p, guestCount: n });
      toast.success(`Đã mở bàn ${table.name}`);
      onChanged();
      if (thenOrder) navigate(`/waiter/order-for/${s.id}`);
      else onClose();
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
    return null;
  };

  return (
    <Drawer narrow label={`Mở bàn ${table.name}`} onClose={onClose}>
      <Head table={table} sub={`${table.area} · ${table.seats} chỗ`} onClose={onClose} />
      <div className="w-note-blue">Dùng cho khách vãng lai không quét QR. Khách vẫn có thể quét QR sau để tự gọi thêm.</div>
      <label className="w-field lg">
        <span>
          Tên khách <span className="opt">(không bắt buộc)</span>
        </span>
        <input className="w-input lg" placeholder="Khách lẻ" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="w-field lg">
        <span>
          Số điện thoại <span className="opt">(không bắt buộc)</span>
        </span>
        <input className="w-input lg" inputMode="tel" placeholder="Để tích điểm" value={phone} onChange={(e) => { setPhone(e.target.value); setErr(''); }} />
        {err && <span style={{ color: 'var(--danger)', fontWeight: 500 }}>{err}</span>}
      </label>
      <div className="w-field lg">
        Số khách
        <div className="w-stepper">
          <button type="button" aria-label="Bớt khách" onClick={() => setN((x) => Math.max(1, x - 1))}>
            −
          </button>
          <b>{n}</b>
          <button type="button" aria-label="Thêm khách" onClick={() => setN((x) => Math.min(50, x + 1))}>
            +
          </button>
          <span className="opt" style={{ fontSize: 12, color: over ? 'var(--danger)' : undefined }}>
            {over ? 'Vượt số chỗ – cân nhắc gộp bàn' : `Tối đa ${table.seats} chỗ`}
          </span>
        </div>
      </div>
      <div style={{ flex: 1 }} />
      <button type="button" className="w-btn lg" disabled={busy} onClick={() => open(true)}>
        Mở bàn &amp; gọi món
      </button>
      <button type="button" className="w-btn outline tall" disabled={busy} onClick={() => open(false)}>
        Chỉ mở bàn
      </button>
    </Drawer>
  );
}

export default function TableDetail({ table, tables, onClose, onChanged }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [detail, setDetail] = useState(null);
  const [tab, setTab] = useState('move');
  const [target, setTarget] = useState('');
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);
  const sessionId = table?.session?.id;

  useEffect(() => {
    setDetail(null);
    setTab('move');
    setPicked([]);
    setTarget('');
    if (sessionId) sessionApi.get(sessionId).then(setDetail).catch((e) => toast.error(e));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, table?.session?.total]);

  if (!table) return null;
  if (!table.session && !table.mergedInto) return <OpenTable table={table} onClose={onClose} onChanged={onChanged} />;

  if (table.mergedInto)
    return (
      <Drawer narrow label={`Bàn ${table.name}`} onClose={onClose}>
        <Head table={table} sub={`${table.area} · ${table.seats} chỗ`} onClose={onClose} />
        <div className="w-note-blue">Bàn này đã được gộp vào bàn {table.mergedInto}. Mở bàn {table.mergedInto} để xem đơn và gọi món.</div>
      </Drawer>
    );

  const others = tables.filter((t) => t.id !== table.id && !t.mergedInto);
  const free = others.filter((t) => !t.session);
  const busyTables = others.filter((t) => t.session);
  const items = detail?.orders.filter((o) => !['REJECTED', 'CANCELLED'].includes(o.status)).flatMap((o) => o.items.filter((i) => i.status !== 'CANCELLED')) || [];
  const targetName = tables.find((t) => t.id === Number(target))?.name;

  const run = async (fn, msg) => {
    setBusy(true);
    try {
      await fn();
      toast.success(msg);
      onChanged();
      onClose();
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };
  const doMove = () => (target ? run(() => tableApi.merge({ sourceTableId: table.id, targetTableId: Number(target) }), `Đã chuyển bàn ${table.name} sang ${targetName}`) : toast.error('Chọn bàn đích'));
  const doMerge = () => (target ? run(() => tableApi.merge({ sourceTableId: Number(target), targetTableId: table.id }), `Đã gộp bàn ${targetName} vào ${table.name}`) : toast.error('Chọn bàn cần gộp'));
  const doSplit = () =>
    !target || !picked.length ? toast.error('Chọn món và bàn đích') : run(() => tableApi.split({ sessionId, targetTableId: Number(target), orderItemIds: picked, guestCount: 1 }), `Đã tách ${picked.length} món sang ${targetName}`);

  const chooseTab = (t) => {
    setTab(t);
    setTarget('');
  };

  return (
    <Drawer label={`Bàn ${table.name}`} onClose={onClose}>
      <Head table={table} sub={`${table.area} · ${table.seats} chỗ · mở phiên ${timeOnly(table.session.openedAt)}${detail?.mergedTableNames?.length ? ` · gộp ${detail.mergedTableNames.join(', ')}` : ''}`} onClose={onClose} />
      {!detail ? (
        <PageLoading />
      ) : (
        <>
          <div className="w-fields">
            <label className="w-field">
              Tên khách
              <input className="w-input" readOnly value={detail.customerName || ''} />
            </label>
            <label className="w-field">
              Số điện thoại
              <input className="w-input" readOnly value={detail.phone || ''} placeholder="—" />
            </label>
            <label className="w-field">
              Số khách
              <input className="w-input" readOnly value={detail.guestCount || ''} />
            </label>
          </div>
          <button type="button" className="w-btn tall" onClick={() => navigate(`/waiter/order-for/${sessionId}`)}>
            + Gọi món hộ khách
          </button>

          <div className="w-seg" role="tablist">
            {[
              ['move', 'Chuyển bàn'],
              ['merge', 'Gộp bàn'],
              ['split', 'Tách bàn'],
            ].map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => chooseTab(k)}>
                {l}
              </button>
            ))}
          </div>

          {tab === 'move' && (
            <div className="w-stack" style={{ gap: 10 }}>
              <span className="w-sub" style={{ fontSize: 13 }}>
                Chuyển toàn bộ phiên và đơn sang bàn trống khác.
              </span>
              <label className="w-field lg">
                Bàn đích (trống)
                <select className="w-select" value={target} onChange={(e) => setTarget(e.target.value)}>
                  <option value="">-- Chọn bàn --</option>
                  {free.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} · {t.seats} chỗ · {t.area}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="w-btn dark md" disabled={busy || !free.length} onClick={doMove}>
                Chuyển bàn
              </button>
            </div>
          )}
          {tab === 'merge' && (
            <div className="w-stack" style={{ gap: 10 }}>
              <span className="w-sub" style={{ fontSize: 13 }}>
                Gộp phiên của bàn khác vào {table.name}, hóa đơn tính chung.
              </span>
              <label className="w-field lg">
                Bàn cần gộp
                <select className="w-select" value={target} onChange={(e) => setTarget(e.target.value)}>
                  <option value="">-- Chọn bàn --</option>
                  {busyTables.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} · {t.session.customerName} · {money(t.session.total)}
                    </option>
                  ))}
                </select>
              </label>
              {!busyTables.length && <span className="w-sub">Không có bàn nào khác đang có khách.</span>}
              <button type="button" className="w-btn dark md" disabled={busy || !busyTables.length} onClick={doMerge}>
                Gộp bàn
              </button>
            </div>
          )}
          {tab === 'split' && (
            <div className="w-stack" style={{ gap: 10 }}>
              <b style={{ fontSize: 14 }}>Tách món sang bàn trống</b>
              {!items.length && <span className="w-sub">Bàn chưa có món nào để tách.</span>}
              {items.map((it) => (
                <label key={it.id} className="w-check">
                  <input type="checkbox" checked={picked.includes(it.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, it.id] : p.filter((x) => x !== it.id)))} />
                  {it.quantity} × {it.name}
                  <span>{money(it.price * it.quantity)}</span>
                </label>
              ))}
              <label className="w-field lg">
                Bàn đích (trống)
                <select className="w-select" value={target} onChange={(e) => setTarget(e.target.value)}>
                  <option value="">-- Chọn bàn --</option>
                  {free.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} · {t.seats} chỗ
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="w-btn dark md" disabled={busy || !picked.length || !target} onClick={doSplit}>
                Tách {picked.length} món{targetName ? ` sang ${targetName}` : ''}
              </button>
            </div>
          )}

          <div className="w-section">
            <b style={{ fontSize: 15 }}>Đơn hàng</b>
            {!detail.orders.length && <span className="w-sub">Chưa có đơn.</span>}
            {detail.orders.map((o) => (
              <div key={o.id} className="w-line">
                <span>
                  {o.code} · {o.items.filter((i) => i.status !== 'CANCELLED').length} món
                </span>
                <Pill v={orderPill(o)} />
              </div>
            ))}
            <div className="w-line" style={{ fontSize: 15 }}>
              <span>Tạm tính</span>
              <b>{money(detail.total)}</b>
            </div>
          </div>
        </>
      )}
    </Drawer>
  );
}