import { Download, FileSpreadsheet } from 'lucide-react';
import { useAsync } from '../../hooks/useAsync';
import { money, num, pad } from '../../utils/format';
import { exportCSV, exportXLSX } from '../../utils/exporter';
import { Button, PageHeader, PageLoading, Kpi, Empty, ErrorState } from '../../components/ui';
import { ReportTabs, RangeButtons, HBar, useReportRange, rangeText, loadCancellations } from './reportShared';

const at = (v) => {
  const d = new Date(v);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const COLS = [
  { key: 'at', label: 'Thời gian', format: at },
  { key: 'name', label: 'Món / hóa đơn' },
  { key: 'quantity', label: 'Số lượng' },
  { key: 'place', label: 'Bàn' },
  { key: 'reason', label: 'Lý do' },
  { key: 'by', label: 'Người hủy', format: (v) => v || '' },
  { key: 'value', label: 'Giá trị (đ)' },
];

export default function CancelReport() {
  const [range, setRange] = useReportRange();
  const { data, loading, error, reload } = useAsync(() => loadCancellations(range), [range.from, range.to]);
  const file = `huy-mon_${range.from}_${range.to}`;

  const body = () => {
    if (loading) return <PageLoading />;
    if (error) return <ErrorState error={error} onRetry={reload} />;
    const s = data.summary;
    const maxReason = Math.max(1, ...data.reasons.map((r) => r.count));
    return (
      <>
        <div className="kpi-grid">
          <Kpi label="Món bị hủy" value={num(s.items)} hint={`${s.pctOfOrdered.toLocaleString('vi-VN')}% tổng món đã gọi`} />
          <Kpi label="Giá trị món hủy" value={money(s.value)} hint={s.afterCooking ? `${num(s.afterCooking)} món hủy khi bếp đã nấu` : 'Tính theo giá bán của món'} hintColor={s.afterCooking ? 'var(--danger)' : undefined} />
          <Kpi label="Hóa đơn hoàn tiền" value={num(s.refunds)} hint={`${money(s.refundAmount)} đã hoàn`} />
          <Kpi label="Đơn bị từ chối" value={num(s.rejectedOrders)} hint="Nhà hàng từ chối khi bếp chưa làm món" hintColor={s.rejectedOrders ? 'var(--danger)' : undefined} />
        </div>
        {!data.rows.length ? (
          <div className="card"><Empty title="Không có món bị hủy hay hóa đơn hoàn tiền trong khoảng này" /></div>
        ) : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(380px, 100%), 1fr))', gap: 16 }}>
              <div className="card stack">
                <h3>Lý do hủy</h3>
                {data.reasons.length ? data.reasons.map((r) => <HBar key={r.reason} label={r.reason} value={r.count} max={maxReason} color="var(--danger)" />) : <span className="small muted">Chỉ có hóa đơn hoàn tiền.</span>}
              </div>
              <div className="card stack">
                <h3>Món bị hủy nhiều nhất</h3>
                {data.dishes.map((d) => (
                  <div key={d.name} className="row-between" style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}>
                    <span><b>{d.name}</b><br /><span className="small muted">{d.topReason}</span></span>
                    <b style={{ fontSize: 18 }}>{d.count}</b>
                  </div>
                ))}
              </div>
            </div>
            <div className="table-wrap" style={{ marginTop: 16 }}>
              <table className="table">
                <thead><tr><th>Thời gian</th><th>Món / hóa đơn</th><th>Lý do</th><th>Người hủy</th><th className="right">Giá trị</th></tr></thead>
                <tbody>
                  {data.rows.slice(0, 50).map((r) => (
                    <tr key={r.id}>
                      <td className="nowrap">{at(r.at)}</td>
                      <td>{r.kind === 'REFUND' ? r.name : `${r.quantity} × ${r.name}${r.place ? ` · ${r.place}` : ''}`}{r.rejected && <span className="badge badge-danger" style={{ marginLeft: 6 }}>Đơn bị từ chối</span>}</td>
                      <td>{r.reason}{r.afterCooking && <span className="badge badge-warning" style={{ marginLeft: 6 }}>Đã nấu</span>}</td>
                      <td className="small">{r.by || '—'}</td>
                      <td className="right price">{money(r.value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data.rows.length > 50 && <p className="small muted" style={{ marginTop: 8 }}>Đang hiện 50 dòng mới nhất · xuất file để xem đủ {data.rows.length} dòng.</p>}
          </>
        )}
      </>
    );
  };

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle={rangeText(range)}
        actions={
          <>
            <RangeButtons range={range} setRange={setRange} />
            <span style={{ width: 1, height: 24, background: 'var(--line)', margin: '0 4px' }} aria-hidden="true" />
            <Button size="sm" variant="secondary" icon={Download} disabled={!data?.rows?.length} onClick={() => exportCSV(data.rows, COLS, `${file}.csv`)}>CSV</Button>
            <Button size="sm" variant="secondary" icon={FileSpreadsheet} disabled={!data?.rows?.length} onClick={() => exportXLSX([{ name: 'Hủy món & hoàn tiền', data: data.rows, columns: COLS }], `${file}.xlsx`)}>Excel</Button>
          </>
        }
      />
      <ReportTabs />
      {body()}
    </>
  );
}
