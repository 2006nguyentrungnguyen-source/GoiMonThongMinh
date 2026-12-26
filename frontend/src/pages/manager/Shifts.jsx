import { useCallback, useEffect, useState } from 'react';
import { shiftApi, REAL_BACKEND } from '../../api';
import { FileSpreadsheet, Hourglass, Check, Trash2 } from 'lucide-react';
import { useToast } from '../../store/ToastContext';
import { money, timeOnly, dateOnly, isoDate } from '../../utils/format';
import { exportXLSX } from '../../utils/exporter';
import { Button, PageHeader, Kpi, Badge, Empty, ConfirmDialog } from '../../components/ui';
import { useRealtime } from '../../hooks/useRealtime';

/** Tính tiền dự kiến trong két và chênh lệch */
function withTotals(sh) {
  const slipsNet = sh.slips.filter((x) => ['RECORDED', 'APPROVED'].includes(x.status)).reduce((a, x) => a + (x.type === 'IN' ? x.amount : -x.amount), 0);
  const expectedCash = sh.openingCash + sh.cash + slipsNet;
  return { ...sh, slipsNet, expectedCash, diff: sh.countedCash == null ? null : sh.countedCash - expectedCash, total: sh.cash + sh.qr };
}

const ST = { OPEN: ['Đang mở', 'info'], PENDING: ['Chờ nhận tiền', 'warning'], RECEIVED: ['Đã nhận tiền', 'success'] };
const SLIP = { RECORDED: ['Đã ghi', 'default'], PENDING: ['Chờ duyệt', 'warning'], APPROVED: ['Đã duyệt', 'success'], REJECTED: ['Từ chối', 'danger'] };
const signed = (n) => (n === null || n === undefined ? '—' : `${n > 0 ? '+' : n < 0 ? '−' : ''}${money(Math.abs(n))}`);
const diffTone = (d) => (d === null || d === undefined ? 'default' : d === 0 ? 'success' : d < 0 ? 'danger' : 'warning');
const title = (s) => `${s.name} ${dateOnly(s.openedAt).slice(0, 5)}`;
const timeRange = (s) => `${timeOnly(s.openedAt)} – ${s.closedAt ? timeOnly(s.closedAt) : 'đang mở'}`;

function Detail({ s, onReceive, onSlip, busy }) {
  const [label, tone] = ST[s.status];
  const pendingSlips = s.slips.filter((x) => x.status === 'PENDING').reduce((a, x) => a + (x.type === 'IN' ? x.amount : -x.amount), 0);
  return (
    <aside className="panel" aria-label={`Chi tiết ${title(s)}`}>
      <div className="row-between" style={{ alignItems: 'flex-start' }}>
        <div><h3>{title(s)}</h3><span className="small muted">{s.cashierName} · {timeRange(s)}</span></div>
        <Badge tone={tone}>{label}</Badge>
      </div>
      <div className="stack" style={{ gap: 8 }}>
        <div className="kv"><span>Tiền mặt (thực thu)</span><span>{money(s.cash)}</span></div>
        <div className="kv"><span>Chuyển khoản</span><span>{money(s.qr)}</span></div>
        <div className="kv" style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}><b style={{ color: 'var(--ink)' }}>Doanh thu ca</b><b>{money(s.total)}</b></div>
      </div>
      <div className="stack" style={{ gap: 8, background: 'var(--surface-100)', border: '1px solid var(--line)', borderRadius: 12, padding: 12 }}>
        <b className="small">Đối chiếu tiền mặt trong két</b>
        <div className="kv"><span>Đầu ca</span><span>{money(s.openingCash)}</span></div>
        <div className="kv"><span>Thu/chi trong ca</span><span>{signed(s.slipsNet)}{pendingSlips ? <span className="muted small"> ({signed(pendingSlips)} chờ duyệt)</span> : null}</span></div>
        <div className="kv"><span>Dự kiến</span><span>{money(s.expectedCash)}</span></div>
        <div className="kv"><span>Đếm được</span><b>{s.countedCash == null ? '—' : money(s.countedCash)}</b></div>
        <div className="kv"><span>Chênh lệch</span>{s.diff == null ? <span>—</span> : <Badge tone={diffTone(s.diff)}>{signed(s.diff)}</Badge>}</div>
      </div>
      <div className="stack" style={{ gap: 8 }}>
        <b className="small">Phiếu thu/chi trong ca ({s.slips.length})</b>
        {!s.slips.length && <span className="small muted">Không có phiếu nào.</span>}
        {s.slips.map((x) => {
          const [sl, stone] = SLIP[x.status];
          const pending = x.status === 'PENDING';
          return (
            <div key={x.id} style={{ borderRadius: 10, padding: '10px 12px', border: pending ? '2px solid var(--saffron)' : '1px solid var(--line)', background: pending ? 'var(--saffron-tint)' : undefined }}>
              <div className="row-between" style={{ alignItems: 'flex-start' }}>
                <span className="small"><b>{timeOnly(x.at)} · {x.type === 'IN' ? 'Thu' : 'Chi'} {money(x.amount)}</b><br /><span className="muted">{x.reason} · {x.by}</span></span>
                <Badge tone={stone}>{sl}</Badge>
              </div>
              {pending && (
                <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
                  <Button size="sm" variant="secondary" className="btn-danger-soft" disabled={busy} onClick={() => onSlip(x, 'reject')}>Từ chối</Button>
                  <Button size="sm" variant="success" disabled={busy} onClick={() => onSlip(x, 'approve')}>Duyệt</Button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {s.note && <div className="note"><b>Ghi chú thu ngân:</b> {s.note}</div>}
      {s.status === 'OPEN' ? (
        <div className="note" style={{ background: 'var(--info-tint)', color: 'var(--info)' }}>Ca đang mở – số liệu cập nhật theo thời gian thực. Đối chiếu tiền mặt khi thu ngân đóng ca.</div>
      ) : (
        <div className="stack" style={{ gap: 8 }}>
          <div className="kv"><span>Để lại két cho ca sau</span><span>{money(s.leaveCash)}</span></div>
          <div className="kv" style={{ fontSize: 16 }}><b style={{ color: 'var(--ink)' }}>Tiền nộp quản lý</b><b>{money(s.submitCash)}</b></div>
          {s.status === 'PENDING' && <Button variant="success" block icon={Check} disabled={busy} onClick={onReceive}>Xác nhận đã nhận {money(s.submitCash)}</Button>}
          {s.status === 'RECEIVED' && s.receivedBy && <span className="xs muted">Đã nhận bởi {s.receivedBy}{s.receivedAt ? ` lúc ${timeOnly(s.receivedAt)} ${dateOnly(s.receivedAt).slice(0, 5)}` : ''}</span>}
        </div>
      )}
    </aside>
  );
}

export default function Shifts() {
  const toast = useToast();
  const [date, setDate] = useState(isoDate());
  const [shifts, setShifts] = useState([]);
  const [selId, setSelId] = useState(null);
  const [receiving, setReceiving] = useState(null);
  const [delOne, setDelOne] = useState(null);
  const [delDay, setDelDay] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!REAL_BACKEND) return setShifts([]);
    try {
      setShifts(await shiftApi.list({ date }));
    } catch (e) {
      toast.error(e.message || 'Không tải được danh sách ca');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);
  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]);
  // thu ngân mở ca, lập phiếu, đóng ca -> cập nhật ngay
  useRealtime({ 'shift.updated': () => load(), 'payment.completed': () => load() });
  const run = async (fn, msg) => {
    setBusy(true);
    try {
      await fn();
      toast.success(msg);
      await load();
    } catch (e) {
      toast.error(e.message || 'Thao tác thất bại');
    } finally {
      setBusy(false);
    }
  };
  const list = shifts.filter((x) => isoDate(x.openedAt) <= date).map(withTotals);
  const sel = list.find((x) => x.id === selId) || list[0];

  const onSlip = (slip, act) =>
    run(() => (act === 'approve' ? shiftApi.approveSlip(slip.id) : shiftApi.rejectSlip(slip.id)), act === 'approve' ? `Đã duyệt phiếu chi ${money(slip.amount)}` : 'Đã từ chối phiếu chi');

  const today = list.filter((x) => isoDate(x.openedAt) === date);
  const open = list.filter((x) => x.status === 'OPEN');
  const withDiff = today.filter((x) => x.diff);
  const pendingCash = list.filter((x) => x.status === 'PENDING').reduce((a, x) => a + x.submitCash, 0);
  const pendingSlips = list.flatMap((x) => x.slips.map((p) => ({ ...p, shift: x }))).filter((p) => p.status === 'PENDING');

  const exportExcel = () =>
    exportXLSX([{ name: 'Ca làm việc', data: list, columns: [
      { key: 'name', label: 'Ca' }, { key: 'openedAt', label: 'Ngày', format: dateOnly }, { key: 'cashierName', label: 'Thu ngân' },
      { key: 'cash', label: 'Tiền mặt (đ)' }, { key: 'qr', label: 'Chuyển khoản (đ)' }, { key: 'total', label: 'Doanh thu (đ)' },
      { key: 'expectedCash', label: 'Dự kiến trong két (đ)' }, { key: 'countedCash', label: 'Đếm được (đ)' }, { key: 'diff', label: 'Chênh lệch (đ)' },
      { key: 'submitCash', label: 'Nộp quản lý (đ)' }, { key: 'status', label: 'Trạng thái', format: (v) => ST[v][0] }, { key: 'note', label: 'Ghi chú' },
    ] }], `ca-lam-viec_${date}.xlsx`);

  return (
    <>
      <PageHeader
        title="Ca làm việc"
        subtitle="Theo dõi tiền mặt và doanh thu theo từng ca thu ngân"
        actions={<><input type="date" className="input" style={{ width: 'auto' }} aria-label="Ngày" value={date} max={isoDate()} onChange={(e) => setDate(e.target.value || isoDate())} /><Button variant="secondary" icon={FileSpreadsheet} disabled={!list.length} onClick={exportExcel}>Xuất Excel</Button><Button variant="danger" icon={Trash2} disabled={!today.some((x) => x.status !== 'OPEN')} onClick={() => setDelDay(true)}>Xóa các ca ngày {dateOnly(date).slice(0, 5)}</Button></>}
      />
      {!list.length ? <div className="card"><Empty title="Chưa có ca làm việc nào đến ngày này" /></div> : (
        <>
          {pendingSlips.length > 0 && (
            <div className="alert-bar" role="alert">
              <Hourglass size={18} color="#7a5508" aria-hidden="true" />
              <span className="grow"><b>{pendingSlips.length} phiếu chi chờ duyệt</b> · {title(pendingSlips[0].shift)} · {pendingSlips[0].reason} {money(pendingSlips[0].amount)} ({pendingSlips[0].by}, {timeOnly(pendingSlips[0].at)})</span>
              <Button size="sm" onClick={() => setSelId(pendingSlips[0].shift.id)}>Xem &amp; duyệt</Button>
            </div>
          )}
          <div className="kpi-grid">
            <Kpi label="Đang mở" value={`${open.length} ca`} hint={open.length ? open.map((x) => `${x.name} · ${x.cashierName}`).join(', ') : 'Không có ca nào đang mở'} />
            <Kpi label={date === isoDate() ? 'Doanh thu hôm nay' : `Doanh thu ${dateOnly(date)}`} value={money(today.reduce((a, x) => a + x.total, 0))} hint={`${today.length} ca · ${today.reduce((a, x) => a + (x.invoiceCount || 0), 0)} hóa đơn`} />
            <Kpi label="Chênh lệch tiền mặt" value={signed(withDiff.reduce((a, x) => a + x.diff, 0))} hint={withDiff.length ? `${withDiff.length} ca lệch${withDiff.some((x) => x.note) ? ' · có ghi chú' : ''}` : 'Không có ca lệch'} hintColor={withDiff.length ? 'var(--danger)' : 'var(--accent)'} />
            <Kpi label="Tiền chờ nhận" value={money(pendingCash)} hint="Thu ngân đã nộp, quản lý chưa xác nhận" />
          </div>
          <div className="split">
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Ca</th><th>Thu ngân</th><th className="right">Doanh thu</th><th>Chênh lệch</th><th>Trạng thái</th><th aria-label="Thao tác" /></tr></thead>
                <tbody>
                  {list.map((x) => (
                    <tr key={x.id} className={sel?.id === x.id ? 'selected' : ''}>
                      <td><button type="button" className="link-btn" onClick={() => setSelId(x.id)}>{title(x)}</button><br /><span className="small muted">{timeRange(x)}</span></td>
                      <td>{x.cashierName}</td>
                      <td className="right price">{money(x.total)}</td>
                      <td><Badge tone={diffTone(x.diff)}>{signed(x.diff)}</Badge></td>
                      <td>
                        <Badge tone={ST[x.status][1]}>{ST[x.status][0]}</Badge>
                        {x.slips.some((p) => p.status === 'PENDING') && <span className="badge badge-warning" style={{ marginLeft: 4 }}>Phiếu chờ duyệt</span>}
                      </td>
                      <td className="right">
                        <Button size="sm" variant="ghost" icon={Trash2} aria-label={`Xóa ${title(x)}`} title={x.status === 'OPEN' ? 'Ca đang mở, chưa xóa được' : 'Xóa ca'} disabled={x.status === 'OPEN' || busy} onClick={() => setDelOne(x)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {sel && <Detail s={sel} busy={busy} onSlip={onSlip} onReceive={() => setReceiving(sel)} />}
          </div>
        </>
      )}
      <ConfirmDialog
        open={!!receiving}
        title="Xác nhận đã nhận tiền?"
        message={receiving ? `Bạn đã nhận đủ ${money(receiving.submitCash)} tiền mặt từ ${receiving.cashierName} (${title(receiving)})?` : ''}
        confirmText="Đã nhận đủ"
        onClose={() => setReceiving(null)}
        onConfirm={() => { const r = receiving; setReceiving(null); run(() => shiftApi.receive(r.id), `Đã xác nhận nhận ${money(r.submitCash)}`); }}
      />
      <ConfirmDialog
        open={!!delOne}
        danger
        title={`Xóa ${delOne ? title(delOne) : ''}?`}
        message={delOne ? `Xóa ca của ${delOne.cashierName} (${timeRange(delOne)}) cùng ${delOne.slips.length} phiếu thu/chi. Hóa đơn của ca vẫn giữ trong lịch sử hóa đơn. Không khôi phục được.` : ''}
        confirmText="Xóa ca"
        onClose={() => setDelOne(null)}
        onConfirm={() => { const r = delOne; setDelOne(null); setSelId(null); run(() => shiftApi.remove(r.id), `Đã xóa ${title(r)}`); }}
      />
      <ConfirmDialog
        open={delDay}
        danger
        title={`Xóa các ca ngày ${dateOnly(date)}?`}
        message={`Xóa ${today.filter((x) => x.status !== 'OPEN').length} ca đã đóng của ngày ${dateOnly(date)} cùng phiếu thu/chi. Ca đang mở không bị xóa. Hóa đơn vẫn giữ trong lịch sử hóa đơn. Không khôi phục được.`}
        confirmText="Xóa tất cả"
        onClose={() => setDelDay(false)}
        onConfirm={() => { setDelDay(false); setSelId(null); run(() => shiftApi.removeByDate(date), `Đã xóa các ca ngày ${dateOnly(date)}`); }}
      />
    </>
  );
}