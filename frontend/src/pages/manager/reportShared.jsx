import { useEffect, useState } from 'react';
import { CalendarDays, Download } from 'lucide-react';
import { isoDate, addDays, dateOnly } from '../../utils/format';
import { orderApi, paymentApi, reportApi, REAL_BACKEND } from '../../api';
import { Button, Modal, Input, ChoiceGroup, SubNav } from '../../components/ui';

export const REPORT_TABS = [
  { to: '/manager', label: 'Tổng quan' },
  { to: '/manager/forecast', label: 'Dự báo' },
  { to: '/manager/cancellations', label: 'Hủy món & hoàn tiền' },
];
export const ReportTabs = () => <SubNav label="Báo cáo" items={REPORT_TABS} />;

const PRESETS = [
  ['t', 'Hôm nay'],
  ['y', 'Hôm qua'],
  ['w', '7 ngày'],
  ['m', '30 ngày'],
  ['tm', 'Tháng này'],
  ['lm', 'Tháng trước'],
];
export const QUICK = ['t', 'w', 'm'];
export const presetLabel = (k) => PRESETS.find((p) => p[0] === k)?.[1];

export function presetRange(k) {
  const t = new Date();
  const today = isoDate(t);
  switch (k) {
    case 't': return { from: today, to: today };
    case 'y': { const y = isoDate(addDays(t, -1)); return { from: y, to: y }; }
    case 'w': return { from: isoDate(addDays(t, -6)), to: today };
    case 'tm': return { from: isoDate(new Date(t.getFullYear(), t.getMonth(), 1)), to: today };
    case 'lm': return { from: isoDate(new Date(t.getFullYear(), t.getMonth() - 1, 1)), to: isoDate(new Date(t.getFullYear(), t.getMonth(), 0)) };
    default: return { from: isoDate(addDays(t, -29)), to: today };
  }
}

const KEY = 'sm_report_range';
/** Khoảng ngày dùng chung giữa các tab báo cáo, nhớ trong phiên làm việc */
export function useReportRange() {
  const [range, setRange] = useState(() => {
    try {
      const v = JSON.parse(sessionStorage.getItem(KEY));
      if (v?.preset && v.preset !== 'custom') return { ...presetRange(v.preset), preset: v.preset };
      if (v?.from && v?.to) return v;
    } catch { /* bỏ qua */ }
    return { ...presetRange('m'), preset: 'm' };
  });
  useEffect(() => {
    try { sessionStorage.setItem(KEY, JSON.stringify(range)); } catch { /* bỏ qua */ }
  }, [range]);
  return [range, setRange];
}

export const rangeText = (r) => `Từ ${dateOnly(r.from)} đến ${dateOnly(r.to)}`;

/** Nút Hôm nay / 7 ngày / 30 ngày / Tùy chọn */
export function RangeButtons({ range, setRange }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {QUICK.map((k) => (
        <Button key={k} size="sm" variant={range.preset === k ? 'primary' : 'secondary'} onClick={() => setRange({ ...presetRange(k), preset: k })}>
          {presetLabel(k)}
        </Button>
      ))}
      <Button size="sm" variant={QUICK.includes(range.preset) ? 'secondary' : 'primary'} icon={CalendarDays} onClick={() => setOpen(true)} aria-label="Chọn khoảng ngày">
        {QUICK.includes(range.preset) ? 'Tùy chọn' : range.preset === 'custom' ? `${dateOnly(range.from).slice(0, 5)} – ${dateOnly(range.to).slice(0, 5)}` : presetLabel(range.preset)}
      </Button>
      {open && <DateRangeDialog range={range} onClose={() => setOpen(false)} onApply={(r) => { setRange(r); setOpen(false); }} />}
    </>
  );
}

export function DateRangeDialog({ range, onClose, onApply }) {
  const [v, setV] = useState(range);
  const err = v.from > v.to ? 'Ngày bắt đầu phải trước ngày kết thúc' : null;
  return (
    <Modal
      open
      title="Chọn khoảng ngày"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Hủy</Button>
          <Button disabled={!!err} onClick={() => onApply(v)}>Áp dụng</Button>
        </>
      }
    >
      <div className="stack">
        <div className="chips" style={{ flexWrap: 'wrap' }}>
          {PRESETS.map(([k, l]) => (
            <button key={k} type="button" className={`chip ${v.preset === k ? 'active' : ''}`} onClick={() => setV({ ...presetRange(k), preset: k })}>
              {l}
            </button>
          ))}
        </div>
        <div className="grid-2">
          <Input label="Từ ngày" type="date" value={v.from} max={isoDate()} onChange={(e) => setV((x) => ({ ...x, from: e.target.value, preset: 'custom' }))} error={err} />
          <Input label="Đến ngày" type="date" value={v.to} max={isoDate()} onChange={(e) => setV((x) => ({ ...x, to: e.target.value, preset: 'custom' }))} />
        </div>
        <p className="small muted">Số liệu được so sánh với kỳ trước có cùng độ dài.</p>
      </div>
    </Modal>
  );
}

/**
 * Hộp thoại xuất báo cáo: chọn định dạng và nội dung.
 * parts: [{ key, label, defaultOn }]; onExport(format, keys[])
 */
export function ExportDialog({ range, parts, onClose, onExport }) {
  const [fmt, setFmt] = useState('xlsx');
  const [on, setOn] = useState(() => Object.fromEntries(parts.map((p) => [p.key, p.defaultOn !== false])));
  const keys = parts.filter((p) => on[p.key]).map((p) => p.key);
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      open
      title="Xuất báo cáo"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Hủy</Button>
          <Button icon={Download} loading={busy} disabled={!keys.length} onClick={async () => { setBusy(true); try { await onExport(fmt, keys); onClose(); } finally { setBusy(false); } }}>
            Tải {fmt === 'xlsx' ? 'Excel' : 'CSV'}
          </Button>
        </>
      }
    >
      <div className="stack">
        <span className="small muted">Khoảng thời gian: {dateOnly(range.from)} – {dateOnly(range.to)}</span>
        <ChoiceGroup label="Định dạng" value={fmt} onChange={setFmt} options={[{ value: 'xlsx', label: 'Excel (.xlsx)' }, { value: 'csv', label: 'CSV (.csv)' }]} />
        <div className="field">
          <label>Nội dung</label>
          <div className="stack" style={{ gap: 8 }}>
            {parts.map((p) => (
              <label key={p.key} className="checkbox">
                <input type="checkbox" checked={!!on[p.key]} onChange={() => setOn((o) => ({ ...o, [p.key]: !o[p.key] }))} /> {p.label}
              </label>
            ))}
          </div>
          {fmt === 'csv' && keys.length > 1 && <span className="field-hint">CSV chỉ chứa một bảng: mỗi nội dung được tải thành một file riêng.</span>}
        </div>
      </div>
    </Modal>
  );
}

/** Thanh ngang (món bán chạy, lý do hủy) */
export function HBar({ label, value, max, color = 'var(--accent)', suffix }) {
  return (
    <div className="hbar">
      <span title={label}>{label}</span>
      <span className="hbar-track"><span className="hbar-fill" style={{ width: `${max ? Math.max(2, (value / max) * 100) : 0}%`, background: color }} /></span>
      <b>{value}{suffix}</b>
    </div>
  );
}

export const short = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}tr` : v >= 1e3 ? `${Math.round(v / 1e3)}k` : v);
export const tooltipStyle = { contentStyle: { background: 'var(--surface-200)', border: '1px solid var(--line)', borderRadius: 8, fontSize: 13 } };

/**
 * Báo cáo hủy món & hoàn tiền, tính ngay trên trình duyệt từ API có sẵn:
 * món có trạng thái CANCELLED trong đơn hàng + hóa đơn REFUNDED.
 */
export async function loadCancellations({ from, to }) {
  if (REAL_BACKEND) return reportApi.cancellations({ from, to });
  const inRange = (v) => v && isoDate(v) >= from && isoDate(v) <= to;
  const [orders, refunds] = await Promise.all([orderApi.list({}), paymentApi.list({ status: 'REFUNDED' })]);
  const items = [];
  let ordered = 0;
  (orders || []).forEach((o) => {
    if (inRange(o.createdAt)) o.items.forEach((i) => (ordered += i.quantity));
    o.items.forEach((i) => {
      if (i.status !== 'CANCELLED' || !inRange(i.updatedAt || o.createdAt)) return;
      items.push({ id: `i${i.id}`, kind: 'ITEM', at: i.updatedAt || o.createdAt, name: i.name, quantity: i.quantity, place: o.tableName || '', reason: i.cancelReason || o.rejectReason || 'Không ghi lý do', value: i.price * i.quantity, rejected: o.status === 'REJECTED' });
    });
  });
  const refundRows = (refunds || [])
    .filter((p) => inRange(p.refundedAt || p.paidAt))
    .map((p) => ({ id: `p${p.id}`, kind: 'REFUND', at: p.refundedAt || p.paidAt, name: `${p.code} · hoàn tiền`, quantity: 1, place: p.tableName || '', reason: p.refundReason || 'Không ghi lý do', value: p.amount }));
  const group = (key) => {
    const m = {};
    items.forEach((c) => {
      m[c[key]] = m[c[key]] || { key: c[key], count: 0, reasons: {} };
      m[c[key]].count += c.quantity;
      m[c[key]].reasons[c.reason] = (m[c[key]].reasons[c.reason] || 0) + c.quantity;
    });
    return Object.values(m).sort((a, b) => b.count - a.count);
  };
  const qty = items.reduce((a, c) => a + c.quantity, 0);
  return {
    summary: {
      items: qty,
      pctOfOrdered: ordered ? Math.round((qty / ordered) * 1000) / 10 : 0,
      value: items.reduce((a, c) => a + c.value, 0),
      refunds: refundRows.length,
      refundAmount: refundRows.reduce((a, c) => a + c.value, 0),
      rejectedOrders: (orders || []).filter((o) => o.status === 'REJECTED' && inRange(o.createdAt)).length,
    },
    reasons: group('reason').slice(0, 6).map((r) => ({ reason: r.key, count: r.count })),
    dishes: group('name').slice(0, 5).map((r) => ({ name: r.key, count: r.count, topReason: Object.entries(r.reasons).sort((a, b) => b[1] - a[1])[0][0] })),
    rows: [...items, ...refundRows].sort((a, b) => String(b.at).localeCompare(String(a.at))),
  };
}
