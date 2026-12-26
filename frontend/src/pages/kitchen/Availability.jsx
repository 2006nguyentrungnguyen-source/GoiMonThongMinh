import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { menuApi, categoryApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { useRealtime } from '../../hooks/useRealtime';
import { useToast } from '../../store/ToastContext';
import { stripVN } from '../../utils/format';
import { PageLoading, ErrorState } from '../../components/ui';

/** Công tắc bật/tắt (trang khác vẫn dùng) */
export function Toggle({ checked, onChange, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      style={{ width: 44, height: 24, borderRadius: 999, border: 'none', cursor: 'pointer', background: checked ? 'var(--accent)' : 'var(--line-strong)', position: 'relative', transition: 'background .15s' }}
    >
      <span style={{ position: 'absolute', top: 3, left: checked ? 23 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left .15s' }} />
    </button>
  );
}

const FILTERS = [
  ['ALL', 'Tất cả', () => true],
  ['OUT', 'Đang hết', (m) => !m.available],
  ['IN', 'Còn món', (m) => m.available],
];

export default function Availability() {
  const toast = useToast();
  const items = useAsync(() => menuApi.list(), []);
  const cats = useAsync(() => categoryApi.list(), []);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [busy, setBusy] = useState(null);
  useRealtime({ 'menu_item.updated': (m) => items.setData((d) => d && d.map((x) => (x.id === m.id ? { ...x, available: m.available } : x))) });

  const catName = useMemo(() => Object.fromEntries((cats.data || []).map((c) => [c.id, c.name])), [cats.data]);
  const catOrder = useMemo(() => Object.fromEntries((cats.data || []).map((c, i) => [c.id, i])), [cats.data]);
  const rows = useMemo(() => {
    const fn = FILTERS.find((f) => f[0] === filter)[2];
    return (items.data || [])
      .filter((m) => fn(m) && (!q || stripVN(`${m.name} ${catName[m.categoryId] || ''}`).includes(stripVN(q))))
      .sort((a, b) => a.available - b.available || (catOrder[a.categoryId] ?? 99) - (catOrder[b.categoryId] ?? 99));
  }, [items.data, q, filter, catName, catOrder]);

  if (items.loading || cats.loading) return <PageLoading />;
  if (items.error) return <ErrorState error={items.error} onRetry={items.reload} />;
  const outCount = items.data.filter((m) => !m.available).length;

  const toggle = async (m) => {
    const available = !m.available;
    setBusy(m.id);
    try {
      await menuApi.setAvailability(m.id, available);
      items.setData((d) => d.map((x) => (x.id === m.id ? { ...x, available } : x)));
      toast.success(available ? `${m.name}: đã mở bán lại` : `${m.name}: đã báo hết, khách không gọi được nữa`);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="kb-page">
      <div className="kb-head">
        <div>
          <h1>Báo hết món</h1>
          <p>Món hết sẽ ẩn nút gọi trên thực đơn của khách ngay lập tức</p>
        </div>
      </div>
      <div className="av-tools">
        <label className="av-search">
          <Search size={18} />
          <input aria-label="Tìm món" placeholder="Tìm món..." value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <div className="av-chips">
          {FILTERS.map(([k, l]) => (
            <button key={k} type="button" className={`w-chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>
              {l}
            </button>
          ))}
        </div>
        <span className="av-count">
          Đang hết: <b>{outCount} món</b>
        </span>
      </div>
      <div className="av-list">
        {!rows.length && <div className="kb-empty">Không có món phù hợp.</div>}
        {rows.map((m) => (
          <div key={m.id} className="av-row">
            <img src={m.imageUrl} alt="" loading="lazy" />
            <span className="n">
              <b>{m.name}</b>
              <br />
              <span>{catName[m.categoryId] || ''}</span>
            </span>
            <span className={`av-pill ${m.available ? 'in' : 'out'}`}>{m.available ? 'Còn món' : 'Hết món'}</span>
            <button type="button" className={`av-btn ${m.available ? '' : 'on'}`} disabled={busy === m.id} onClick={() => toggle(m)}>
              {m.available ? 'Báo hết món' : 'Báo còn món'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
