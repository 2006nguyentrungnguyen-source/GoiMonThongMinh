import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Printer, ArrowDownLeft, ArrowUpRight, Clock, CheckCircle2 } from 'lucide-react';
import { shiftApi, paymentApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { useRealtime } from '../../hooks/useRealtime';
import { useToast } from '../../store/ToastContext';
import { useAuth } from '../../store/AuthContext';
import { useSettings } from '../../hooks/useSettings';
import { money, num, timeOnly, dateOnly, dateTime, isoDate, place } from '../../utils/format';
import { PageLoading, ErrorState } from '../../components/ui';
import { CModal } from './parts';

const LAST_KEY = (uid) => `sm_last_shift_${uid}`;
const digits = (v) => String(v || '').replace(/\D/g, '').slice(0, 12);
const fmtInput = (v) => (v === '' ? '' : Number(v).toLocaleString('vi-VN'));
const SLIP_ST = { RECORDED: ['Đã ghi', 'green'], PENDING: ['Chờ duyệt', 'yellow'], APPROVED: ['Đã duyệt', 'green'], REJECTED: ['Từ chối', 'red'] };
const REASONS = {
  OUT: ['Mua đá viên', 'Mua rau, gia vị', 'Tạm ứng nhân viên', 'Trả tiền giao hàng'],
  IN: ['Bổ sung tiền lẻ', 'Thu tiền khác'],
};

/** Ô nhập tiền: gõ số trơn, rời ô thì hiện dấu chấm (tránh nhảy số khi dùng bộ gõ tiếng Việt) */
function MoneyInput({ value, onChange, big, ...rest }) {
  const [typing, setTyping] = useState(false);
  return (
    <input
      className={`c-input ${big ? 'big' : ''}`}
      inputMode="numeric"
      autoComplete="off"
      placeholder="0"
      value={typing ? value : fmtInput(value)}
      onFocus={() => setTyping(true)}
      onBlur={() => setTyping(false)}
      onChange={(e) => onChange(digits(e.target.value))}
      {...rest}
    />
  );
}

/** Số liệu tổng hợp của ca từ danh sách hóa đơn trong ca */
function statsOf(sh, pays) {
  const by = (m) => pays.filter((p) => p.method === m);
  const sum = (arr) => arr.reduce((a, p) => a + p.amount, 0);
  const row = (m) => {
    const all = by(m);
    const ref = all.filter((p) => p.status === 'REFUNDED');
    return { n: all.length, gross: sum(all), refund: sum(ref), refundN: ref.length, net: sum(all) - sum(ref) };
  };
  const cash = row('CASH');
  const qr = row('VIETQR');
  const total = { n: cash.n + qr.n, gross: cash.gross + qr.gross, refund: cash.refund + qr.refund, refundN: cash.refundN + qr.refundN, net: cash.net + qr.net };
  const slips = (sh?.slips || []).filter((x) => ['RECORDED', 'APPROVED'].includes(x.status));
  return { cash, qr, total, slips };
}

/** Phiếu kết ca khổ 80mm (theo thiết kế "Phiếu kết ca") */
function ShiftReceipt({ sh, stats, restaurant }) {
  const r = restaurant || {};
  return (
    <div className="receipt">
      <div className="ctr">
        <b className="name">{(r.restaurantName || 'Nhà hàng').toUpperCase()}</b>
        {r.address && <span>{r.address}</span>}
      </div>
      <div className="dash" />
      <div className="ctr">
        <b className="title">PHIẾU KẾT CA</b>
        <span>
          {sh.name} · {dateOnly(sh.openedAt)}
        </span>
      </div>
      <div className="lr">
        <span>Thu ngân</span>
        <span>{sh.cashierName}</span>
      </div>
      <div className="lr">
        <span>Mở ca</span>
        <span>{timeOnly(sh.openedAt)}</span>
      </div>
      <div className="lr">
        <span>Đóng ca</span>
        <span>{sh.closedAt ? timeOnly(sh.closedAt) : '—'}</span>
      </div>
      <div className="dash" />
      <b>DOANH THU</b>
      <div className="lr">
        <span>Số hóa đơn</span>
        <span>{stats.total.n}</span>
      </div>
      <div className="lr">
        <span>Tiền mặt</span>
        <span>{num(stats.cash.gross)}</span>
      </div>
      <div className="lr">
        <span>VietQR / chuyển khoản</span>
        <span>{num(stats.qr.gross)}</span>
      </div>
      {stats.total.refund > 0 && (
        <div className="lr">
          <span>Hoàn tiền ({stats.total.refundN} HĐ)</span>
          <span>−{num(stats.total.refund)}</span>
        </div>
      )}
      <div className="lr" style={{ fontWeight: 700 }}>
        <span>Thực thu</span>
        <span>{num(stats.total.net)}</span>
      </div>
      <div className="dash" />
      <b>TIỀN MẶT TRONG KÉT</b>
      <div className="lr">
        <span>Tiền đầu ca</span>
        <span>{num(sh.openingCash)}</span>
      </div>
      <div className="lr">
        <span>+ Thu tiền mặt</span>
        <span>{num(stats.cash.gross)}</span>
      </div>
      {stats.cash.refund > 0 && (
        <div className="lr">
          <span>− Hoàn tiền mặt</span>
          <span>{num(stats.cash.refund)}</span>
        </div>
      )}
      {stats.slips.map((x) => (
        <div className="lr" key={x.id}>
          <span>
            {x.type === 'IN' ? '+ Thu' : '− Chi'}: {x.reason}
          </span>
          <span>{num(x.amount)}</span>
        </div>
      ))}
      <div className="lr" style={{ fontWeight: 700 }}>
        <span>Dự kiến</span>
        <span>{num(sh.expectedCash)}</span>
      </div>
      {sh.countedCash !== null && (
        <>
          <div className="lr">
            <span>Đếm được</span>
            <span>{num(sh.countedCash)}</span>
          </div>
          <div className="lr" style={{ fontWeight: 700 }}>
            <span>Chênh lệch</span>
            <span>
              {sh.diff > 0 ? '+' : sh.diff < 0 ? '−' : ''}
              {num(Math.abs(sh.diff))}
            </span>
          </div>
          {sh.note && <div>Ghi chú: {sh.note}</div>}
          <div className="dash" />
          <div className="lr">
            <span>Để lại két ca sau</span>
            <span>{num(sh.leaveCash)}</span>
          </div>
          <div className="lr grand">
            <span>Nộp quản lý</span>
            <span>{num(sh.submitCash)}</span>
          </div>
        </>
      )}
      <div className="dash" />
      <div className="lr" style={{ textAlign: 'center', marginTop: 4 }}>
        <span style={{ flex: 1 }}>
          Thu ngân
          <br />
          <br />
          <b>{sh.cashierName}</b>
        </span>
        <span style={{ flex: 1 }}>
          Quản lý
          <br />
          <br />
          ..................
        </span>
      </div>
    </div>
  );
}

function ReportDialog({ data, restaurant, onClose }) {
  if (!data) return null;
  return (
    <>
      <div className="c-modal-wrap no-print" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <div className="c-modal wide" role="dialog" aria-modal="true" aria-label="In phiếu kết ca">
          <div className="c-preview">
            <ShiftReceipt sh={data.sh} stats={data.stats} restaurant={restaurant} />
          </div>
          <div className="c-print-opts">
            <h2>In phiếu kết ca</h2>
            <span style={{ fontSize: 13, color: 'var(--ink-muted)' }}>In 1 bản để thu ngân và quản lý ký khi bàn giao tiền. Chọn máy in trong hộp thoại in của trình duyệt.</span>
            <div style={{ flex: 1 }} />
            <div className="acts">
              <button type="button" className="c-btn" onClick={onClose}>
                Đóng
              </button>
              <button type="button" className="c-btn primary" onClick={() => window.print()}>
                <Printer size={16} /> In phiếu
              </button>
            </div>
          </div>
        </div>
      </div>
      <div className="print-only print-area">
        <ShiftReceipt sh={data.sh} stats={data.stats} restaurant={restaurant} />
      </div>
    </>
  );
}

export default function Shift() {
  const toast = useToast();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const st = useSettings();
  const threshold = Number(st.expenseApprovalThreshold ?? 200000);

  const load = useCallback(async () => {
    const sh = await shiftApi.current();
    let pays = [];
    if (sh) pays = (await paymentApi.list({ from: isoDate(new Date(sh.openedAt)), to: isoDate() })).filter((p) => p.shiftId === sh.id);
    const history = await shiftApi.mine().catch(() => []);
    return { sh, pays, history };
  }, []);
  const cur = useAsync(load, []);
  useRealtime({ 'shift.updated': () => cur.reload(true), 'payment.completed': () => cur.reload(true) });

  const [last, setLast] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(LAST_KEY(user?.id)) || 'null');
    } catch {
      return null;
    }
  });
  const saveLast = (v) => {
    setLast(v);
    try {
      localStorage.setItem(LAST_KEY(user?.id), JSON.stringify(v));
    } catch {
      /* bỏ qua */
    }
  };

  const [tab, setTab] = useState('sum');
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState(null);
  const [justClosed, setJustClosed] = useState(false);

  // mở ca
  const [openAsk, setOpenAsk] = useState(false);
  const [opening, setOpening] = useState('');
  // phiếu thu / chi
  const [slipAsk, setSlipAsk] = useState(false);
  const [slip, setSlip] = useState({ type: 'OUT', amount: '', reason: '' });
  const [slipErr, setSlipErr] = useState({});
  // đóng ca
  const [closeAsk, setCloseAsk] = useState(false);
  const [counted, setCounted] = useState('');
  const [leave, setLeave] = useState('');
  const [leaveTouched, setLeaveTouched] = useState(false);
  const [note, setNote] = useState('');
  const [closeErr, setCloseErr] = useState({});
  // hủy đóng ca
  const [reopenAsk, setReopenAsk] = useState(null);
  const [reopenReason, setReopenReason] = useState('');
  const [reopenErr, setReopenErr] = useState('');

  useEffect(() => {
    if (openAsk) setOpening(last?.sh?.leaveCash != null ? String(last.sh.leaveCash) : '');
  }, [openAsk, last]);

  if (cur.loading && !cur.data) return <PageLoading />;
  if (cur.error) return <ErrorState error={cur.error} onRetry={cur.reload} />;
  const { sh, pays, history } = cur.data;
  // chỉ hủy đóng được ca gần nhất, khi quản lý chưa nhận tiền và không có ca đang mở
  const reopenId = !sh && history[0]?.status === 'PENDING' ? history[0].id : null;
  const stats = statsOf(sh, pays);
  const pendingSlips = (sh?.slips || []).filter((x) => x.status === 'PENDING');

  const doReopen = async () => {
    if (reopenReason.trim().length < 3) return setReopenErr('Nhập lý do hủy đóng ca (tối thiểu 3 ký tự)');
    setBusy(true);
    try {
      await shiftApi.reopen(reopenAsk.id, reopenReason.trim());
      toast.success('Đã hủy đóng ca, ca được mở lại để sửa');
      setReopenAsk(null);
      setJustClosed(false);
      setReport(null);
      await cur.reload(true);
    } catch (e) {
      if (e.fieldErrors?.reason) setReopenErr(e.fieldErrors.reason);
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };
  const startReopen = (x) => {
    setReopenReason('');
    setReopenErr('');
    setReopenAsk(x);
  };
  const ST = { OPEN: ['Đang mở', 'green'], PENDING: ['Chờ quản lý nhận tiền', 'yellow'], RECEIVED: ['Đã nhận tiền', 'brand'] };
  const signed = (v) => (v == null ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${money(Math.abs(v))}`);

  /* lịch sử ca của thu ngân, có nút hủy đóng ca */
  const historyCard = (
    <div className="c-card" style={{ flex: 'none' }}>
      <div className="c-card-head">
        <h3>Lịch sử ca làm việc</h3>
        <span style={{ fontSize: 13, color: 'var(--ink-muted)' }}>Đóng ca bị sai? Bấm “Hủy đóng ca” ở ca gần nhất khi quản lý chưa nhận tiền</span>
      </div>
      <div className="c-hist" style={{ border: 0 }}>
        <table>
          <thead>
            <tr>
              <th>Ca</th>
              <th>Giờ</th>
              <th className="r">Đầu ca</th>
              <th className="r">Dự kiến</th>
              <th className="r">Đếm được</th>
              <th className="r">Chênh lệch</th>
              <th className="r">Nộp</th>
              <th>Trạng thái</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {history.map((x) => (
              <tr key={x.id}>
                <td className="code">
                  {x.name} {dateOnly(x.openedAt).slice(0, 5)}
                </td>
                <td>
                  {timeOnly(x.openedAt)} – {x.closedAt ? timeOnly(x.closedAt) : 'đang mở'}
                </td>
                <td className="r">{money(x.openingCash)}</td>
                <td className="r">{money(x.expectedCash)}</td>
                <td className="r">{x.countedCash == null ? '—' : money(x.countedCash)}</td>
                <td className="r" style={{ color: x.diff ? 'var(--danger)' : undefined }}>{x.countedCash == null ? '—' : signed(x.diff)}</td>
                <td className="r amt">{x.submitCash == null ? '—' : money(x.submitCash)}</td>
                <td>
                  <span className={`c-pill ${ST[x.status]?.[1] || 'brand'}`}>{ST[x.status]?.[0] || x.status}</span>
                </td>
                <td className="acts">
                  <span style={{ display: 'inline-flex', gap: 6 }}>
                    {x.id === reopenId && (
                      <button type="button" className="c-btn xs danger-soft" onClick={() => startReopen(x)}>
                        Hủy đóng ca
                      </button>
                    )}
                  </span>
                </td>
              </tr>
            ))}
            {!history.length && (
              <tr>
                <td colSpan={9} style={{ textAlign: 'center', color: 'var(--ink-muted)', padding: 24 }}>
                  Chưa có ca nào.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  const doOpen = async () => {
    setBusy(true);
    try {
      await shiftApi.open({ openingCash: Number(opening || 0) });
      toast.success('Đã mở ca, bắt đầu thu tiền');
      setOpenAsk(false);
      setJustClosed(false);
      await cur.reload(true);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  const doSlip = async () => {
    const err = {};
    if (!(Number(slip.amount) > 0)) err.amount = 'Nhập số tiền lớn hơn 0';
    if (slip.reason.trim().length < 3) err.reason = 'Nhập lý do (tối thiểu 3 ký tự)';
    setSlipErr(err);
    if (Object.keys(err).length) return;
    setBusy(true);
    try {
      const v = await shiftApi.createSlip({ type: slip.type, amount: Number(slip.amount), reason: slip.reason.trim() });
      const mine = v.slips[v.slips.length - 1];
      toast.success(mine?.status === 'PENDING' ? 'Đã lưu phiếu chi, đang chờ quản lý duyệt' : `Đã lưu ${slip.type === 'IN' ? 'phiếu thu' : 'phiếu chi'} ${money(slip.amount)}`);
      setSlipAsk(false);
      setSlip({ type: 'OUT', amount: '', reason: '' });
      await cur.reload(true);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  const c = counted === '' ? null : Number(counted);
  const diff = c === null ? null : c - sh?.expectedCash;
  // mặc định để lại két bằng tiền đầu ca, nhưng không vượt quá số đếm được
  const leaveN = leaveTouched ? Number(leave || 0) : c === null ? Number(sh?.openingCash || 0) : Math.min(Number(sh?.openingCash || 0), c);
  const submit = c === null ? null : c - leaveN;

  const startClose = () => {
    setCounted('');
    setLeave('');
    setLeaveTouched(false);
    setNote('');
    setCloseErr({});
    setCloseAsk(true);
  };
  const doClose = async () => {
    const err = {};
    if (c === null) err.counted = 'Nhập số tiền đếm được trong két';
    if (c !== null && leaveN > c) err.leave = 'Tiền để lại không được lớn hơn tiền đếm được';
    if (diff !== null && diff !== 0 && note.trim().length < 3) err.note = 'Tiền bị lệch, ghi rõ lý do để quản lý xem';
    setCloseErr(err);
    if (Object.keys(err).length) return;
    setBusy(true);
    try {
      const v = await shiftApi.close({ countedCash: c, leaveCash: leaveN, note: note.trim() });
      const data = { sh: v, stats: statsOf(v, pays) };
      saveLast(data);
      setCloseAsk(false);
      setJustClosed(true);
      setReport(data);
      toast.success(`Đã đóng ca · nộp quản lý ${money(v.submitCash)}`);
      await cur.reload(true);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  /* ---------- chưa mở ca ---------- */
  if (!sh) {
    const L = last?.sh;
    return (
      <div className="c-page">
        <div className="c-head">
          <div>
            <h1>Ca làm việc</h1>
            <p>{justClosed ? 'Đã đóng ca, bàn giao tiền cho quản lý' : 'Mở ca trước khi thu tiền để đối chiếu tiền mặt cuối ca'}</p>
          </div>
        </div>

        {justClosed && L ? (
          <div className="c-card" style={{ maxWidth: 560, flex: 'none' }}>
            <div className="c-done" style={{ padding: 0, background: 'none' }}>
              <CheckCircle2 size={32} style={{ flex: 'none' }} />
              <div>
                <b>
                  Đã đóng {L.name.toLowerCase()} {dateOnly(L.openedAt)}
                </b>
                <div>
                  Đóng lúc {timeOnly(L.closedAt)} · {L.cashierName}
                </div>
              </div>
            </div>
            <div className="c-sum">
              <div>
                <span>Tiền mặt dự kiến</span>
                <span>{money(L.expectedCash)}</span>
              </div>
              <div>
                <span>Tiền mặt đếm được</span>
                <span>{money(L.countedCash)}</span>
              </div>
              <div style={{ color: L.diff === 0 ? 'var(--accent)' : 'var(--danger)', fontWeight: 600 }}>
                <span>Chênh lệch</span>
                <span>
                  {L.diff > 0 ? '+' : L.diff < 0 ? '−' : ''}
                  {money(Math.abs(L.diff))}
                </span>
              </div>
              <div>
                <span>Để lại két cho ca sau</span>
                <span>{money(L.leaveCash)}</span>
              </div>
            </div>
            <div className="c-total">
              <div className="grand">
                <span>Nộp quản lý</span>
                <span>{money(L.submitCash)}</span>
              </div>
              <div className="muted">
                <span>Quản lý xác nhận đã nhận tiền ở trang Ca làm việc</span>
              </div>
            </div>
            <button type="button" className="c-btn primary tall" onClick={() => setReport(last)}>
              <Printer size={16} /> In phiếu kết ca
            </button>
            <div className="c-row">
              <button type="button" className="c-btn tall" style={{ flex: 1 }} onClick={() => setOpenAsk(true)}>
                Mở ca mới
              </button>
              <button type="button" className="c-btn tall" style={{ flex: 1 }} onClick={() => logout().then(() => navigate('/login'))}>
                Đăng xuất
              </button>
            </div>
          </div>
        ) : (
          <div className="c-empty" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
            <Clock size={36} />
            <b style={{ color: 'var(--ink)', fontSize: 16 }}>Chưa có ca nào đang mở</b>
            <span>Mở ca và nhập tiền mặt đầu ca có trong két.</span>
            <button type="button" className="c-btn primary tall" onClick={() => setOpenAsk(true)}>
              Mở ca làm việc
            </button>
          </div>
        )}

        {historyCard}

        <CModal open={!!reopenAsk} title="Hủy đóng ca để sửa lại?" onClose={() => setReopenAsk(null)}>
          {reopenAsk && (
            <div className="box">
              {reopenAsk.name} {dateOnly(reopenAsk.openedAt).slice(0, 5)} · đóng {timeOnly(reopenAsk.closedAt)} · đếm {money(reopenAsk.countedCash)} · nộp {money(reopenAsk.submitCash)}
            </div>
          )}
          <p>Ca sẽ mở lại như trước khi đóng: số tiền đếm, tiền để lại và ghi chú bị xóa để nhập lại. Bạn có thể thu tiền tiếp, thêm phiếu thu/chi rồi đóng ca lại. Việc hủy được ghi vào nhật ký.</p>
          <div className="c-field">
            Lý do hủy đóng ca
            <div className="c-chips">
              {['Đếm sai tiền', 'Quên lập phiếu chi', 'Nhập sai tiền để lại két', 'Đóng ca nhầm'].map((x) => (
                <button key={x} type="button" className={`c-chip ${reopenReason === x ? 'on' : ''}`} onClick={() => { setReopenReason(x); setReopenErr(''); }}>
                  {x}
                </button>
              ))}
            </div>
            <textarea className="c-textarea" rows={2} placeholder="Hoặc nhập lý do khác..." value={reopenReason} onChange={(e) => { setReopenReason(e.target.value); setReopenErr(''); }} />
            {reopenErr && <span className="c-msg-bad">{reopenErr}</span>}
          </div>
          <div className="acts">
            <button type="button" className="c-btn" onClick={() => setReopenAsk(null)}>
              Đóng
            </button>
            <button type="button" className="c-btn danger" disabled={busy} onClick={doReopen}>
              Hủy đóng ca
            </button>
          </div>
        </CModal>

        <CModal open={openAsk} title="Mở ca làm việc" onClose={() => setOpenAsk(false)}>
          <label className="c-field">
            Tiền mặt đầu ca
            <MoneyInput big value={opening} onChange={setOpening} autoFocus />
          </label>
          <div className="acts">
            <button type="button" className="c-btn" onClick={() => setOpenAsk(false)}>
              Hủy
            </button>
            <button type="button" className="c-btn primary" disabled={busy} onClick={doOpen}>
              Mở ca & bắt đầu thu tiền
            </button>
          </div>
        </CModal>
        <ReportDialog data={report} restaurant={st} onClose={() => setReport(null)} />
      </div>
    );
  }

  /* ---------- đang mở ca ---------- */
  const boxLines = [
    ['Tiền đầu ca', sh.openingCash, ''],
    ['+ Thu tiền mặt', stats.cash.gross, ''],
    ...(stats.cash.refund > 0 ? [['− Hoàn tiền mặt', -stats.cash.refund, 'red']] : []),
    ...stats.slips.map((x) => [`${x.type === 'IN' ? '+ Phiếu thu' : '− Phiếu chi'}: ${x.reason}`, x.type === 'IN' ? x.amount : -x.amount, x.type === 'IN' ? '' : 'red']),
  ];

  return (
    <div className="c-page">
      <div className="c-head">
        <div>
          <h1>Ca làm việc</h1>
          <p>Theo dõi tiền thu trong ca và đối chiếu tiền mặt khi đóng ca</p>
        </div>
      </div>

      <div className="c-card" style={{ flex: 'none', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <b style={{ fontSize: 20 }}>
              {sh.name} · {dateOnly(sh.openedAt).slice(0, 5)}
            </b>
            <span className="c-pill green">● Đang mở</span>
          </div>
          <div style={{ fontSize: 13, color: 'var(--ink-muted)', marginTop: 4 }}>
            {sh.cashierName} · mở {timeOnly(sh.openedAt)} · đầu ca {money(sh.openingCash)}
          </div>
        </div>
        <div className="c-row">
          <button type="button" className="c-btn tall" onClick={() => { setSlipErr({}); setSlipAsk(true); }}>
            Thu / chi tiền mặt
          </button>
          <button type="button" className="c-btn primary tall" onClick={startClose}>
            Đóng ca
          </button>
        </div>
      </div>

      {pendingSlips.length > 0 && (
        <div className="c-warn" style={{ borderColor: 'var(--saffron)', background: 'var(--saffron-tint)', color: '#7a5410' }}>
          ⏳ Đang chờ quản lý duyệt: {pendingSlips.map((x) => `${x.reason} ${money(x.amount)}`).join(', ')}. Chưa trừ vào tiền mặt dự kiến, chưa đóng ca được.
        </div>
      )}

      <div className="c-tables" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
        <div className="c-table" style={{ cursor: 'default' }}>
          <span className="sub">Doanh thu trong ca</span>
          <span className="code">{money(stats.total.net)}</span>
          <span className="sub">
            {stats.total.n} hóa đơn{stats.total.refundN ? ` · ${stats.total.refundN} hoàn tiền` : ''}
          </span>
        </div>
        <div className="c-table" style={{ cursor: 'default' }}>
          <span className="sub">Tiền mặt</span>
          <span className="code">{money(stats.cash.net)}</span>
          <span className="sub">{stats.cash.n} hóa đơn</span>
        </div>
        <div className="c-table" style={{ cursor: 'default' }}>
          <span className="sub">Chuyển khoản (VietQR)</span>
          <span className="code">{money(stats.qr.net)}</span>
          <span className="sub">{stats.qr.n} hóa đơn · thu ngân đã xác nhận</span>
        </div>
        <div className="c-table" style={{ cursor: 'default', borderColor: 'var(--accent)' }}>
          <span className="sub">Tiền mặt trong két (dự kiến)</span>
          <span className="code" style={{ color: 'var(--accent)' }}>
            {money(sh.expectedCash)}
          </span>
          <span className="sub">Để đối chiếu khi đóng ca</span>
        </div>
      </div>

      <div className="c-chips">
        {[
          ['sum', 'Tổng hợp'],
          ['inv', `Hóa đơn trong ca (${pays.length})`],
          ['slip', `Phiếu thu / chi (${sh.slips.length})`],
        ].map(([v, l]) => (
          <button key={v} type="button" className={`c-chip ${tab === v ? 'on' : ''}`} onClick={() => setTab(v)}>
            {l}
          </button>
        ))}
      </div>

      {tab === 'sum' && (
        <div className="c-cols">
          <div className="c-card">
            <h3>Tiền thu theo phương thức thanh toán</h3>
            <div style={{ overflowX: 'auto' }}>
              <table className="c-tbl">
                <thead>
                  <tr>
                    <th>Phương thức</th>
                    <th className="r">Số HĐ</th>
                    <th className="r">Đã thu</th>
                    <th className="r">Hoàn tiền</th>
                    <th className="r">Thực thu</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['Tiền mặt', stats.cash],
                    ['VietQR / chuyển khoản', stats.qr],
                  ].map(([l, x]) => (
                    <tr key={l}>
                      <td>{l}</td>
                      <td className="r">{x.n}</td>
                      <td className="r">{money(x.gross)}</td>
                      <td className="r" style={{ color: x.refund ? 'var(--danger)' : undefined }}>
                        {x.refund ? `−${money(x.refund)}` : '0đ'}
                      </td>
                      <td className="r b">{money(x.net)}</td>
                    </tr>
                  ))}
                  <tr>
                    <td className="b">Tổng</td>
                    <td className="r b">{stats.total.n}</td>
                    <td className="r b">{money(stats.total.gross)}</td>
                    <td className="r b">{stats.total.refund ? `−${money(stats.total.refund)}` : '0đ'}</td>
                    <td className="r b">{money(stats.total.net)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          <div className="c-card">
            <h3>Tiền mặt trong két</h3>
            <div className="c-sum">
              {boxLines.map(([l, v, tone], i) => (
                <div key={i} style={{ color: tone === 'red' ? 'var(--danger)' : undefined }}>
                  <span>{l}</span>
                  <span>
                    {v < 0 ? '−' : ''}
                    {money(Math.abs(v))}
                  </span>
                </div>
              ))}
            </div>
            <div className="c-total">
              <div className="grand">
                <span>= Dự kiến trong két</span>
                <span>{money(sh.expectedCash)}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'inv' && (
        <div className="c-hist">
          <table>
            <thead>
              <tr>
                <th>Giờ</th>
                <th>Hóa đơn</th>
                <th>Bàn</th>
                <th>Phương thức</th>
                <th className="r">Số tiền</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {pays.map((p) => (
                <tr key={p.id}>
                  <td>{timeOnly(p.paidAt)}</td>
                  <td className="code">{p.code}</td>
                  <td>{place(p.tableName, p.orderType)}</td>
                  <td>{p.method === 'CASH' ? 'Tiền mặt' : 'VietQR'}</td>
                  <td className={`r amt ${p.status === 'REFUNDED' ? 'strike' : ''}`}>{money(p.amount)}</td>
                  <td>
                    <span className={`c-pill ${p.status === 'REFUNDED' ? 'red' : 'green'}`}>{p.status === 'REFUNDED' ? 'Đã hoàn' : 'Đã thu'}</span>
                  </td>
                </tr>
              ))}
              {!pays.length && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', color: 'var(--ink-muted)', padding: 32 }}>
                    Chưa có hóa đơn nào trong ca.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'slip' && (
        <div className="c-hist">
          <table>
            <thead>
              <tr>
                <th>Giờ</th>
                <th>Loại</th>
                <th>Lý do</th>
                <th className="r">Số tiền</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {sh.slips.map((x) => (
                <tr key={x.id}>
                  <td title={dateTime(x.at)}>{timeOnly(x.at)}</td>
                  <td>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      {x.type === 'IN' ? <ArrowDownLeft size={16} color="var(--accent)" /> : <ArrowUpRight size={16} color="var(--danger)" />}
                      {x.type === 'IN' ? 'Phiếu thu' : 'Phiếu chi'}
                    </span>
                  </td>
                  <td>{x.reason}</td>
                  <td className="r amt" style={{ color: x.type === 'IN' ? 'var(--accent)' : 'var(--danger)' }}>
                    {x.type === 'IN' ? '+' : '−'}
                    {money(x.amount)}
                  </td>
                  <td>
                    <span className={`c-pill ${SLIP_ST[x.status]?.[1] || 'brand'}`}>{SLIP_ST[x.status]?.[0] || x.status}</span>
                  </td>
                </tr>
              ))}
              {!sh.slips.length && (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', color: 'var(--ink-muted)', padding: 32 }}>
                    Chưa có phiếu thu / chi nào.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {historyCard}

      {/* phiếu thu / chi */}
      <CModal open={slipAsk} title="Phiếu thu / chi tiền mặt" onClose={() => setSlipAsk(false)}>
        <div className="c-methods">
          {[
            ['OUT', 'Phiếu chi', ArrowUpRight],
            ['IN', 'Phiếu thu', ArrowDownLeft],
          ].map(([v, l, Icon]) => (
            <button key={v} type="button" className={`c-method ${slip.type === v ? 'on' : ''}`} style={{ height: 44 }} onClick={() => setSlip((s) => ({ ...s, type: v }))}>
              <Icon size={18} /> {l}
            </button>
          ))}
        </div>
        <label className="c-field">
          Số tiền
          <MoneyInput big value={slip.amount} onChange={(v) => setSlip((s) => ({ ...s, amount: v }))} />
          {slipErr.amount && <span className="c-msg-bad">{slipErr.amount}</span>}
        </label>
        <label className="c-field">
          Lý do
          <input className="c-input" placeholder="VD: Mua đá viên" value={slip.reason} onChange={(e) => setSlip((s) => ({ ...s, reason: e.target.value }))} />
          {slipErr.reason && <span className="c-msg-bad">{slipErr.reason}</span>}
        </label>
        <div className="c-chips">
          {REASONS[slip.type].map((r) => (
            <button key={r} type="button" className="c-chip sm" onClick={() => setSlip((s) => ({ ...s, reason: r }))}>
              {r}
            </button>
          ))}
        </div>
        <p style={{ fontSize: 13 }}>
          {slip.type === 'OUT'
            ? Number(slip.amount) >= threshold
              ? `Phiếu chi từ ${money(threshold)} cần quản lý duyệt. Phiếu chỉ được tính vào két sau khi duyệt.`
              : `Phiếu chi dưới ${money(threshold)} được ghi ngay. Từ ${money(threshold)} trở lên cần quản lý duyệt.`
            : 'Phiếu được ghi vào nhật ký ca và báo cho quản lý.'}
        </p>
        <div className="acts">
          <button type="button" className="c-btn" onClick={() => setSlipAsk(false)}>
            Hủy
          </button>
          <button type="button" className="c-btn primary" disabled={busy} onClick={doSlip}>
            Lưu phiếu
          </button>
        </div>
      </CModal>

      {/* đóng ca */}
      <CModal open={closeAsk} title={`Đóng ${sh.name.toLowerCase()} ${dateOnly(sh.openedAt).slice(0, 5)}`} onClose={() => setCloseAsk(false)}>
        {pendingSlips.length > 0 && <div className="c-warn">Còn {pendingSlips.length} phiếu chi chờ quản lý duyệt, chưa thể đóng ca.</div>}
        <div className="box" style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>Tiền mặt dự kiến trong két</span>
          <b>{money(sh.expectedCash)}</b>
        </div>
        <label className="c-field">
          <span>
            Tiền mặt đếm được <span style={{ fontWeight: 400, color: 'var(--ink-muted)' }}>(tự đếm và nhập)</span>
          </span>
          <MoneyInput big value={counted} onChange={setCounted} autoFocus />
          {closeErr.counted && <span className="c-msg-bad">{closeErr.counted}</span>}
        </label>
        {diff !== null && (
          <div className={`c-change ${diff === 0 ? '' : 'short'}`}>
            <span>{diff === 0 ? 'Khớp tiền' : diff > 0 ? 'Dư tiền' : 'Thiếu tiền'}</span>
            <b>
              {diff > 0 ? '+' : diff < 0 ? '−' : ''}
              {money(Math.abs(diff))}
            </b>
          </div>
        )}
        <label className="c-field">
          Để lại két cho ca sau
          <MoneyInput value={leaveTouched ? leave : String(leaveN)} onChange={(v) => { setLeaveTouched(true); setLeave(v); }} />
          {closeErr.leave && <span className="c-msg-bad">{closeErr.leave}</span>}
        </label>
        <div className="box" style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>Nộp quản lý</span>
          <b>{submit === null ? '—' : money(Math.max(0, submit))}</b>
        </div>
        <label className="c-field">
          <span>Ghi chú {diff ? <span style={{ color: 'var(--danger)' }}>*</span> : null}</span>
          <textarea className="c-textarea" rows={2} placeholder="Tôi đã đếm lại và xác nhận số tiền lệch. Quản lý sẽ thấy ghi chú." value={note} onChange={(e) => setNote(e.target.value)} />
          {closeErr.note && <span className="c-msg-bad">{closeErr.note}</span>}
        </label>
        <div className="acts">
          <button type="button" className="c-btn" onClick={() => setCloseAsk(false)}>
            Tiếp tục bán
          </button>
          <button type="button" className="c-btn primary" disabled={busy || pendingSlips.length > 0} onClick={doClose}>
            Xác nhận đóng ca
          </button>
        </div>
      </CModal>

      <ReportDialog data={report} restaurant={st} onClose={() => setReport(null)} />
    </div>
  );
}