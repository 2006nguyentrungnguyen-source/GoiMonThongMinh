import { useState } from 'react';
import { Download } from 'lucide-react';
import { reviewApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { dateTime, dateOnly, place } from '../../utils/format';
import { exportCSV } from '../../utils/exporter';
import { Button, PageHeader, PageLoading, Pagination, SearchInput, Kpi, Empty, ErrorState } from '../../components/ui';
import { CustomerTabs } from './Customers';

const stars = (n) => (
  <span style={{ color: 'var(--saffron)', letterSpacing: 1 }} aria-label={`${n} sao`}>
    {'★'.repeat(n)}<span style={{ color: 'var(--line-strong)' }}>{'★'.repeat(5 - n)}</span>
  </span>
);

export default function Reviews() {
  const stats = useAsync(() => reviewApi.stats(), []);
  const [params, setParams] = useState({ rating: '', q: '', page: 1, pageSize: 12 });
  const list = useAsync(() => reviewApi.list(params), [params.rating, params.q, params.page]);
  const s = stats.data;

  const exportAll = async () => {
    const all = await reviewApi.list({ ...params, page: 1, pageSize: 100 });
    exportCSV(all.data, [{ key: 'createdAt', label: 'Thời gian', format: dateTime }, { key: 'customerName', label: 'Khách' }, { key: 'tableName', label: 'Bàn' }, { key: 'rating', label: 'Chung' }, { key: 'foodRating', label: 'Món ăn' }, { key: 'serviceRating', label: 'Phục vụ' }, { key: 'comment', label: 'Nhận xét' }], 'danh-gia.csv');
  };

  return (
    <>
      <PageHeader title="Khách hàng" subtitle="Đánh giá của khách và điểm trung bình" actions={<Button variant="secondary" icon={Download} onClick={exportAll}>Xuất CSV</Button>} />
      <CustomerTabs />
      {stats.loading ? <PageLoading /> : stats.error ? <ErrorState error={stats.error} onRetry={stats.reload} /> : (
        <div className="kpi-grid">
          <Kpi label="Hài lòng chung" value={<span className="row" style={{ gap: 8 }}>{s.avgRating} <span style={{ fontSize: 18 }}>{stars(Math.round(s.avgRating))}</span></span>} />
          <Kpi label="Chất lượng món ăn" value={s.avgFood} />
          <Kpi label="Thái độ phục vụ" value={s.avgService} />
          <Kpi label="Số đánh giá" value={s.total} />
        </div>
      )}
      <div className="filters" style={{ alignItems: 'center' }}>
        <div className="chips">
          <button type="button" className={`chip chip-sm ${!params.rating ? 'active' : ''}`} onClick={() => setParams((p) => ({ ...p, rating: '', page: 1 }))}>Tất cả</button>
          {(s?.distribution || []).map((d) => (
            <button key={d.star} type="button" className={`chip chip-sm ${String(params.rating) === String(d.star) ? 'active' : ''}`} onClick={() => setParams((p) => ({ ...p, rating: d.star, page: 1 }))}>{d.star}★ ({d.count})</button>
          ))}
        </div>
        <div style={{ marginLeft: 'auto' }}><SearchInput value={params.q} onChange={(q) => setParams((p) => ({ ...p, q, page: 1 }))} placeholder="Tìm trong nhận xét" /></div>
      </div>
      {list.loading ? <PageLoading /> : list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : !list.data.data.length ? <div className="card"><Empty title="Không có đánh giá phù hợp" /></div> : (
        <>
          <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fill, minmax(min(360px, 100%), 1fr))' }}>
            {list.data.data.map((r) => (
              <div key={r.id} className="card card-tight stack" style={{ gap: 8 }}>
                <div className="row-between"><b>{r.customerName}</b><span className="small muted">{place(r.tableName)} · {dateOnly(r.createdAt).slice(0, 5)}</span></div>
                <div className="row wrap small" style={{ gap: 14 }}>
                  <span>Món {stars(r.foodRating)}</span>
                  <span>Phục vụ {stars(r.serviceRating)}</span>
                  <span>Chung {stars(r.rating)}</span>
                </div>
                <p className="small">{r.comment || <span className="muted">(Không có nhận xét)</span>}</p>
              </div>
            ))}
          </div>
          <Pagination meta={list.data.meta} onPage={(page) => setParams((p) => ({ ...p, page }))} />
        </>
      )}
    </>
  );
}
