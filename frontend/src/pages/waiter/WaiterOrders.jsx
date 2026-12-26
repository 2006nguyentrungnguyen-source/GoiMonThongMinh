import { useMemo, useState } from 'react';
import { orderApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { useRealtime } from '../../hooks/useRealtime';
import { PageHeader, PageLoading, ErrorState } from '../../components/ui';
import OrderCard from './OrderCard';

const FILTERS = [
  ['ALL', 'Tất cả', () => true],
  ['PENDING', 'Chờ xác nhận', (o) => o.status === 'PENDING'],
  ['CONFIRMED', 'Đang phục vụ', (o) => o.status === 'CONFIRMED'],
  ['COMPLETED', 'Hoàn tất', (o) => o.status === 'COMPLETED'],
];

export default function WaiterOrders() {
  const [filter, setFilter] = useState('ALL');
  // đơn đang mở (kể cả từ hôm trước) + mọi đơn trong ngày
  const { data, loading, error, reload } = useAsync(async () => {
    const [open, today] = await Promise.all([orderApi.list({ status: 'PENDING,CONFIRMED' }), orderApi.list({ today: true })]);
    const map = new Map();
    [...open, ...today].forEach((o) => map.set(o.id, o));
    return [...map.values()].filter((o) => o.orderType !== 'TAKEAWAY').sort((a, b) => (b.status === 'PENDING') - (a.status === 'PENDING') || new Date(b.createdAt) - new Date(a.createdAt));
  }, []);
  const refresh = () => reload(true);
  useRealtime({ 'order.created': refresh, 'order.updated': refresh, 'order_item.updated': refresh, 'connection.open': refresh });

  const counts = useMemo(() => Object.fromEntries(FILTERS.map(([k, , fn]) => [k, (data || []).filter(fn).length])), [data]);

  if (loading) return <PageLoading />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  const list = data.filter(FILTERS.find((f) => f[0] === filter)[2]);

  return (
    <div className="w-stack" style={{ gap: 20 }}>
      <PageHeader title="Đơn hàng" subtitle="Xác nhận hoặc từ chối đơn, hủy món, đánh dấu đã phục vụ" />
      <div className="w-chips" role="tablist" style={{ marginTop: -20 }}>
        {FILTERS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={filter === k} className={`w-chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>
            {label}
            {k !== 'COMPLETED' && ` (${counts[k]})`}
          </button>
        ))}
      </div>
      <div className="w-grid">
        {list.length ? list.map((o) => <OrderCard key={o.id} order={o} onChanged={refresh} />) : <div className="w-empty">Không có đơn nào.</div>}
      </div>
    </div>
  );
}
