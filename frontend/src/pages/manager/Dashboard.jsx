import { Fragment, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import { ResponsiveContainer, ComposedChart, Area, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { reportApi, paymentApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { money, num, dateOnly, dateTime } from '../../utils/format';
import { exportCSV, exportXLSX } from '../../utils/exporter';
import { Button, PageHeader, PageLoading, Kpi, Empty } from '../../components/ui';
import { ReportTabs, RangeButtons, ExportDialog, HBar, useReportRange, rangeText, short, tooltipStyle, loadCancellations } from './reportShared';
import { PAYMENT_METHOD } from '../../constants';

const DOW = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const ORDER_DOW = [1, 2, 3, 4, 5, 6, 0];

const delta = (v) => (v === null || v === undefined ? { hint: 'Chưa có kỳ trước để so sánh' } : { hint: `${v >= 0 ? '▲' : '▼'} ${Math.abs(v)}% so với kỳ trước`, hintColor: v >= 0 ? 'var(--accent)' : 'var(--danger)' });

export default function Dashboard() {
  const [range, setRange] = useReportRange();
  const [exporting, setExporting] = useState(false);
  const params = { from: range.from, to: range.to };
  const summary = useAsync(() => reportApi.summary(params), [range.from, range.to]);
  const revenue = useAsync(() => reportApi.revenue(params), [range.from, range.to]);
  const top = useAsync(() => reportApi.topItems({ ...params, limit: 10 }), [range.from, range.to]);
  const peak = useAsync(() => reportApi.peakHours(params), [range.from, range.to]);

  const cols = {
    revenue: [
      { key: 'date', label: 'Ngày' },
      { key: 'dineIn', label: 'Tại bàn (đ)' },
      { key: 'takeaway', label: 'Mang về (đ)' },
      { key: 'revenue', label: 'Tổng doanh thu (đ)' },
      { key: 'orders', label: 'Số hóa đơn' },
      { key: 'guests', label: 'Lượt khách' },
    ],
    top: [
      { key: 'name', label: 'Món' },
      { key: 'quantity', label: 'Số lượng' },
      { key: 'revenue', label: 'Doanh thu (đ)' },
    ],
    peak: [
      { key: 'hour', label: 'Giờ', format: (h) => `${h}:00` },
      { key: 'sessions', label: 'Lượt bàn' },
      { key: 'guests', label: 'Lượt khách' },
    ],
    invoices: [
      { key: 'code', label: 'Mã hóa đơn' },
      { key: 'paidAt', label: 'Thời gian', format: dateTime },
      { key: 'tableName', label: 'Bàn / mã nhận' },
      { key: 'customerName', label: 'Khách' },
      { key: 'method', label: 'Hình thức', format: (m) => PAYMENT_METHOD[m] || m },
      { key: 'amount', label: 'Số tiền (đ)' },
      { key: 'status', label: 'Trạng thái' },
    ],
    cancels: [
      { key: 'at', label: 'Thời gian', format: dateTime },
      { key: 'name', label: 'Món / hóa đơn' },
      { key: 'place', label: 'Bàn' },
      { key: 'reason', label: 'Lý do' },
      { key: 'value', label: 'Giá trị (đ)' },
    ],
  };
  const PARTS = [
    { key: 'revenue', label: 'Doanh thu theo ngày (tại bàn / mang về)', name: 'Doanh thu theo ngày' },
    { key: 'top', label: 'Món bán chạy', name: 'Món bán chạy' },
    { key: 'peak', label: 'Giờ cao điểm', name: 'Giờ cao điểm' },
    { key: 'invoices', label: 'Danh sách hóa đơn chi tiết', name: 'Hóa đơn', defaultOn: false },
    { key: 'cancels', label: 'Hủy món & hoàn tiền', name: 'Hủy món & hoàn tiền', defaultOn: false },
  ];
  const doExport = async (fmt, keys) => {
    const data = {
      revenue: revenue.data || [],
      top: top.data || [],
      peak: peak.data?.hours || [],
      invoices: keys.includes('invoices') ? await paymentApi.list(params) : [],
      cancels: keys.includes('cancels') ? (await loadCancellations(params)).rows : [],
    };
    const suffix = `${range.from}_${range.to}`;
    if (fmt === 'xlsx') {
      exportXLSX(keys.map((k) => ({ name: PARTS.find((p) => p.key === k).name, data: data[k], columns: cols[k] })), `bao-cao_${suffix}.xlsx`);
    } else {
      keys.forEach((k) => exportCSV(data[k], cols[k], `${k}_${suffix}.csv`));
    }
  };

  const s = summary.data;
  const hours = peak.data?.hours || [];
  const maxHour = Math.max(1, ...hours.map((h) => h.sessions));
  const heat = peak.data?.heatmap || [];
  const maxHeat = Math.max(1, ...heat.flatMap((d) => d.hours));
  const maxTop = Math.max(1, ...(top.data || []).map((t) => t.quantity));

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle={rangeText(range)}
        actions={
          <>
            <RangeButtons range={range} setRange={setRange} />
            <span style={{ width: 1, height: 24, background: 'var(--line)', margin: '0 4px' }} aria-hidden="true" />
            <Button size="sm" variant="secondary" icon={Download} onClick={() => setExporting(true)}>Xuất báo cáo</Button>
          </>
        }
      />
      <ReportTabs />

      {summary.loading || !s ? (
        <PageLoading />
      ) : (
        <div className="kpi-grid">
          <Kpi label="Doanh thu" value={money(s.revenue)} {...delta(s.change.revenue)} />
          <Kpi label="Số hóa đơn" value={num(s.bills)} {...delta(s.change.bills)} />
          <Kpi label="Lượt khách" value={num(s.guests)} {...delta(s.change.guests)} />
          <Kpi label="Giá trị TB / hóa đơn" value={money(s.avgBill)} hint={`${s.activeTables} bàn đang phục vụ${s.avgRating ? ` · đánh giá TB ${s.avgRating}/5` : ''}`} />
        </div>
      )}

      <div className="card stack">
        <div className="row-between wrap">
          <h3>Doanh thu theo ngày</h3>
          <span className="row small" style={{ gap: 14 }}>
            <span className="row" style={{ gap: 6 }}><span style={{ width: 12, height: 3, background: 'var(--brand)' }} />Tại bàn</span>
            <span className="row" style={{ gap: 6 }}><span style={{ width: 12, height: 3, background: 'var(--saffron)' }} />Mang về</span>
            <Link to="/manager/forecast" className="bold">Xem dự báo →</Link>
          </span>
        </div>
        <div style={{ height: 280 }}>
          <ResponsiveContainer>
            <ComposedChart data={revenue.data || []} margin={{ left: 0, right: 8, top: 8 }}>
              <CartesianGrid stroke="var(--line)" vertical={false} />
              <XAxis dataKey="date" tickFormatter={(d) => d.slice(5).split('-').reverse().join('/')} tick={{ fontSize: 11, fill: 'var(--ink-muted)' }} minTickGap={24} />
              <YAxis tickFormatter={short} tick={{ fontSize: 11, fill: 'var(--ink-muted)' }} width={48} />
              <Tooltip {...tooltipStyle} formatter={(v, n) => [money(v), n]} labelFormatter={dateOnly} />
              <Area type="monotone" dataKey="dineIn" name="Tại bàn" stroke="var(--brand)" strokeWidth={2.5} fill="var(--brand-tint)" fillOpacity={0.6} />
              <Line type="monotone" dataKey="takeaway" name="Mang về" stroke="var(--saffron)" strokeWidth={2} dot={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(380px, 100%), 1fr))', gap: 16, marginTop: 16 }}>
        <div className="card stack">
          <h3>Món bán chạy</h3>
          {top.loading ? <PageLoading /> : !top.data?.length ? <Empty title="Chưa có món nào được bán" /> : top.data.map((t) => <HBar key={t.menuItemId} label={t.name} value={t.quantity} max={maxTop} />)}
        </div>

        <div className="card stack">
          <h3>Giờ cao điểm</h3>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${hours.length || 15}, minmax(0, 1fr))`, gap: 4, alignItems: 'end', height: 150, borderBottom: '1px solid var(--line-strong)' }}>
            {hours.map((h) => (
              <span key={h.hour} title={`${h.hour}:00 – ${h.sessions} lượt bàn, ${h.guests} khách`} style={{ background: 'var(--saffron)', borderRadius: '3px 3px 0 0', height: `${(h.sessions / maxHour) * 100}%`, minHeight: h.sessions ? 2 : 0 }} />
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${hours.length || 15}, minmax(0, 1fr))`, gap: 4, fontSize: 11, textAlign: 'center', marginTop: -8 }} className="muted">
            {hours.map((h) => <span key={h.hour}>{h.hour}h</span>)}
          </div>
          <b className="small" style={{ marginTop: 6 }}>Mật độ theo thứ × giờ</b>
          <div style={{ display: 'grid', gridTemplateColumns: '28px repeat(15, minmax(0, 1fr))', gap: 3, fontSize: 11 }} className="muted">
            <span />
            {Array.from({ length: 15 }, (_, i) => <span key={i} className="center">{i + 9}</span>)}
            {ORDER_DOW.map((dow) => {
              const d = heat.find((x) => x.dow === dow);
              return (
                <Fragment key={dow}>
                  <span>{DOW[dow]}</span>
                  {(d?.hours || Array(24).fill(0)).slice(9, 24).map((v, h) => (
                    <span key={h} title={`${DOW[dow]} ${h + 9}h: ${v} lượt`} style={{ height: 16, borderRadius: 3, background: v ? `color-mix(in srgb, var(--brand) ${Math.round(15 + (v / maxHeat) * 85)}%, var(--surface-300))` : 'var(--surface-300)' }} />
                  ))}
                </Fragment>
              );
            })}
          </div>
          {/* chú thích mật độ */}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 12 }} className="muted">
            <span>Mỗi ô là số lượt khách mở bàn theo thứ và khung giờ, cộng dồn trong khoảng ngày đang xem. Rê chuột lên ô để xem số lượt.</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              Vắng
              {[0, 25, 50, 75, 100].map((p) => (
                <span key={p} style={{ width: 16, height: 12, borderRadius: 3, background: p ? `color-mix(in srgb, var(--brand) ${Math.round(15 + (p / 100) * 85)}%, var(--surface-300))` : 'var(--surface-300)' }} />
              ))}
              Đông{maxHeat > 1 ? ` (${maxHeat} lượt)` : ''}
            </span>
          </div>
        </div>
      </div>

      {exporting && <ExportDialog range={range} parts={PARTS} onClose={() => setExporting(false)} onExport={doExport} />}
    </>
  );
}
