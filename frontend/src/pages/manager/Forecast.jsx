import { useState } from 'react';
import { ResponsiveContainer, ComposedChart, Line, Area, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine } from 'recharts';
import { reportApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { money, num, dateOnly } from '../../utils/format';
import { Button, PageHeader, PageLoading, Kpi, ErrorState } from '../../components/ui';
import { ReportTabs, short, tooltipStyle } from './reportShared';

const DOW = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const dayLabel = (d) => `${DOW[new Date(`${d}T00:00:00`).getDay()]} ${dateOnly(d).slice(0, 5)}`;
const DAYS = 7;

function merge(history, forecast, key) {
  const h = history.slice(-21).map((x) => ({ date: x.date, actual: x[key] }));
  const last = h[h.length - 1];
  const f = forecast.map((x) => ({ date: x.date, forecast: x[key], band: [x.low, x.high] }));
  if (last) f.unshift({ date: last.date, forecast: last.actual, band: [last.actual, last.actual] });
  const map = {};
  [...h, ...f].forEach((r) => (map[r.date] = { ...map[r.date], ...r }));
  return Object.values(map);
}

export default function Forecast() {
  const [metric, setMetric] = useState('revenue');
  const { data, loading, error, reload } = useAsync(() => reportApi.forecast({ days: DAYS }), []);

  const head = (
    <PageHeader
      title="Dự báo doanh thu & lượng khách"
      subtitle={data ? `Dựa trên 6 tuần gần nhất, có tính theo thứ trong tuần` : ' '}
      actions={
        <>
          <Button size="sm" variant={metric === 'revenue' ? 'primary' : 'secondary'} onClick={() => setMetric('revenue')}>Doanh thu</Button>
          <Button size="sm" variant={metric === 'guests' ? 'primary' : 'secondary'} onClick={() => setMetric('guests')}>Lượt khách</Button>
        </>
      }
    />
  );
  if (loading) return <>{head}<ReportTabs /><PageLoading /></>;
  if (error) return <>{head}<ReportTabs /><ErrorState error={error} onRetry={reload} /></>;

  const rev = data.revenue;
  const gst = data.guests;
  const revTotal = rev.reduce((a, x) => a + x.revenue, 0);
  const revLow = rev.reduce((a, x) => a + x.low, 0);
  const revHigh = rev.reduce((a, x) => a + x.high, 0);
  const guestTotal = gst.reduce((a, x) => a + x.guests, 0);
  const busiest = [...gst].sort((a, b) => b.guests - a.guests).find((x) => x.guests > 0);
  const fmt = metric === 'revenue' ? money : (v) => `${Math.round(v)} khách`;
  const series = merge(data.history, metric === 'revenue' ? rev : gst, metric);
  const todayKey = data.history[data.history.length - 1]?.date;

  return (
    <>
      {head}
      <ReportTabs />
      <div className="kpi-grid">
        <Kpi label={`Doanh thu ${DAYS} ngày tới`} value={`${short(revTotal)}`} hint={`Khoảng ${short(revLow)} – ${short(revHigh)}`} />
        <Kpi label={`Lượt khách ${DAYS} ngày tới`} value={num(Math.round(guestTotal))} hint={`TB ${Math.round(guestTotal / DAYS)} khách/ngày`} />
        <Kpi label="Ngày đông nhất" value={busiest ? dayLabel(busiest.date) : '—'} hint={busiest ? `Dự kiến ${Math.round(busiest.guests)} khách · nên tăng ca` : ''} hintColor="var(--brand)" />
      </div>

      <div className="card stack">
        <div className="row-between wrap">
          <h3>Thực tế và dự báo</h3>
          <span className="row small" style={{ gap: 14 }}>
            <span className="row" style={{ gap: 6 }}><span style={{ width: 12, height: 3, background: 'var(--ink)' }} />Thực tế</span>
            <span className="row" style={{ gap: 6 }}><span style={{ width: 12, height: 0, borderTop: '3px dashed var(--brand)' }} />Dự báo</span>
            <span className="row" style={{ gap: 6 }}><span style={{ width: 12, height: 10, background: 'var(--brand-tint)' }} />Khoảng tin cậy</span>
          </span>
        </div>
        <div style={{ height: 300 }}>
          <ResponsiveContainer>
            <ComposedChart data={series} margin={{ left: 0, right: 8, top: 8 }}>
              <CartesianGrid stroke="var(--line)" vertical={false} />
              <XAxis dataKey="date" tickFormatter={(d) => d.slice(5).split('-').reverse().join('/')} tick={{ fontSize: 11, fill: 'var(--ink-muted)' }} minTickGap={20} />
              <YAxis tickFormatter={short} width={48} tick={{ fontSize: 11, fill: 'var(--ink-muted)' }} />
              <Tooltip {...tooltipStyle} labelFormatter={dateOnly} formatter={(v, n) => [Array.isArray(v) ? `${fmt(v[0])} – ${fmt(v[1])}` : fmt(v), n]} />
              <Area dataKey="band" name="Khoảng tin cậy" stroke="none" fill="var(--brand-tint)" fillOpacity={0.9} />
              {todayKey && <ReferenceLine x={todayKey} stroke="var(--line-strong)" strokeDasharray="4 4" label={{ value: 'Hôm qua', fontSize: 11, fill: 'var(--ink-muted)', position: 'top' }} />}
              <Line dataKey="actual" name="Thực tế" stroke="var(--ink)" strokeWidth={2} dot={false} />
              <Line dataKey="forecast" name="Dự báo" stroke="var(--brand)" strokeWidth={2.5} strokeDasharray="6 4" dot={{ r: 3 }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="table-wrap" style={{ marginTop: 16 }}>
        <table className="table">
          <thead><tr><th>Ngày</th><th>Doanh thu dự báo</th><th>Khoảng</th><th>Lượt khách</th></tr></thead>
          <tbody>
            {rev.map((r, i) => (
              <tr key={r.date} style={busiest?.date === r.date ? { background: 'var(--brand-tint)' } : undefined}>
                <td className="bold">{dayLabel(r.date)}</td>
                <td className="price">{money(r.revenue)}</td>
                <td className="muted">{short(r.low)} – {short(r.high)}</td>
                <td>{Math.round(gst[i]?.guests || 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}