import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Flame, Search, SlidersHorizontal, SearchX } from 'lucide-react';
import { publicApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { useRealtime } from '../../hooks/useRealtime';
import { useGuest } from '../../store/GuestContext';
import { money, stripVN } from '../../utils/format';
import { ErrorState, PageLoading } from '../../components/ui';
import DishModal from './DishModal';
import { Sheet, TAGS, useNotify } from './parts';

const PRICES = [
  ['all', 'Tất cả', () => true],
  ['u50', 'Dưới 50k', (p) => p < 50000],
  ['u100', '50k – 100k', (p) => p >= 50000 && p <= 100000],
  ['o100', 'Trên 100k', (p) => p > 100000],
];
const FILTER_TAGS = [
  ['signature', 'Đặc biệt'],
  ['spicy', 'Cay'],
  ['healthy', 'Chay'],
  ['best', 'Bán chạy'],
];
const SORTS = [
  ['pop', 'Phổ biến'],
  ['asc', 'Giá thấp → cao'],
  ['desc', 'Giá cao → thấp'],
];
const NO_FILTER = { price: 'all', tags: [], onlyAvailable: false, sort: 'pop' };

function DishRow({ it, onOpen, onAdd }) {
  return (
    <div className={`k-dish ${it.available ? '' : 'out'}`}>
      <button type="button" className="k-dish-img" aria-label={it.name} onClick={() => onOpen(it)}>
        <img src={it.imageUrl} alt="" loading="lazy" />
      </button>
      <div className="k-dish-body">
        <button type="button" className="k-dish-name" onClick={() => onOpen(it)}>
          {it.name}
        </button>
        {it.description && <div className="k-dish-desc">{it.description}</div>}
        {it.tags?.some((t) => TAGS[t]) && (
          <div className="k-tags">
            {it.tags.map((t) => TAGS[t] && <span key={t} className={`k-pill ${TAGS[t][1]}`}>{TAGS[t][0]}</span>)}
          </div>
        )}
        <div className="k-dish-foot">
          <span className="k-price">{money(it.price)}</span>
          {it.available ? (
            <button type="button" className="k-add" aria-label={`Thêm ${it.name}`} onClick={() => onAdd(it)}>
              +
            </button>
          ) : (
            <span className="k-soldout">Hết món</span>
          )}
        </div>
      </div>
    </div>
  );
}

export default function MenuPage() {
  const { add, totals } = useGuest();
  const notify = useNotify();
  const menu = useAsync(() => publicApi.menu(), []);
  const best = useAsync(() => publicApi.bestSellers(8), []);
  const [q, setQ] = useState('');
  const [active, setActive] = useState('best');
  const [picked, setPicked] = useState(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filter, setFilter] = useState(NO_FILTER);
  const [draft, setDraft] = useState(NO_FILTER);

  useRealtime({
    'menu_item.updated': (m) => {
      menu.setData((d) => d && { ...d, items: d.items.map((x) => (x.id === m.id ? { ...x, ...m } : x)) });
      best.setData((d) => d && d.map((x) => (x.id === m.id ? { ...x, ...m } : x)));
    },
  });

  const items = menu.data?.items;
  const categories = useMemo(() => (menu.data ? menu.data.categories.filter((c) => items.some((i) => i.categoryId === c.id)) : []), [menu.data, items]);
  const bestIds = useMemo(() => new Set((best.data || []).map((b) => b.id)), [best.data]);

  const applyFilter = (list, f) => {
    const priceOk = PRICES.find((p) => p[0] === f.price)[2];
    let out = list.filter(
      (i) =>
        priceOk(i.price) &&
        (!f.onlyAvailable || i.available) &&
        f.tags.every((t) => (t === 'best' ? bestIds.has(i.id) : i.tags?.includes(t))),
    );
    if (f.sort === 'asc') out = [...out].sort((a, b) => a.price - b.price);
    if (f.sort === 'desc') out = [...out].sort((a, b) => b.price - a.price);
    if (f.sort === 'pop') out = [...out].sort((a, b) => (b.soldLast30Days || 0) - (a.soldLast30Days || 0));
    return out;
  };

  // Các nhóm món đang hiển thị
  const groups = useMemo(() => {
    if (!items) return [];
    if (q.trim()) {
      const k = stripVN(q);
      return [{ id: 'q', title: null, items: applyFilter(items.filter((i) => stripVN(`${i.name} ${(i.ingredients || []).join(' ')}`).includes(k)), filter) }];
    }
    const cats = active === 'best' ? categories : categories.filter((c) => c.id === active);
    return cats.map((c) => ({ id: c.id, title: c.name, items: applyFilter(items.filter((i) => i.categoryId === c.id), filter) })).filter((g) => g.items.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, categories, active, q, filter, bestIds]);

  if (menu.loading) return <PageLoading />;
  if (menu.error) return <ErrorState error={menu.error} onRetry={menu.reload} />;

  const choose = (id) => {
    setActive(id);
    setQ('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const quickAdd = (item) => {
    add(item, 1, '');
    notify(`Đã thêm ${item.name} vào giỏ`);
  };
  const filtered = JSON.stringify(filter) !== JSON.stringify(NO_FILTER);
  const shown = groups.reduce((a, g) => a + g.items.length, 0);
  const draftCount = applyFilter(items, draft).length;
  const showBest = !q.trim() && active === 'best' && !filtered && best.data?.length > 0;

  return (
    <div className="k-body">
      <div className="k-menu-top">
        <div className="k-search-row">
          <label className="k-search">
            <Search size={18} />
            <input aria-label="Tìm món" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm món: phở, lẩu, trà..." />
          </label>
          <button type="button" className="k-square" aria-label="Lọc món" onClick={() => { setDraft(filter); setFilterOpen(true); }}>
            <SlidersHorizontal size={18} />
            {filtered && <span className="dot" />}
          </button>
        </div>
        <div className="k-chips" role="tablist" aria-label="Danh mục">
          <button type="button" role="tab" aria-selected={!q && active === 'best'} className={`k-chip ${!q && active === 'best' ? 'on' : ''}`} onClick={() => choose('best')}>
            <Flame size={14} /> Bán chạy
          </button>
          {categories.map((c) => (
            <button key={c.id} type="button" role="tab" aria-selected={!q && active === c.id} className={`k-chip ${!q && active === c.id ? 'on' : ''}`} onClick={() => choose(c.id)}>
              {c.name}
            </button>
          ))}
        </div>
      </div>

      {showBest && (
        <>
          <h2 className="k-h2">
            <Flame size={20} color="var(--brand)" /> Bán chạy
          </h2>
          <div className="k-best">
            {best.data.map((b, i) => (
              <button key={b.id} type="button" className="k-best-card" onClick={() => setPicked(items.find((x) => x.id === b.id) || b)}>
                <div className="img">
                  <img src={b.imageUrl} alt="" loading="lazy" />
                  <span className="rank">#{i + 1}</span>
                </div>
                <div className="p">
                  <div className="n">{b.name}</div>
                  {b.soldLast30Days > 0 && <div className="s">{b.soldLast30Days} phần/30 ngày</div>}
                  <div className="pr">{money(b.price)}</div>
                </div>
              </button>
            ))}
          </div>
        </>
      )}

      {shown === 0 ? (
        <div className="k-empty">
          <span className="k-empty-icon">
            <SearchX size={28} />
          </span>
          <b>{q.trim() ? `Không tìm thấy món “${q.trim()}”` : 'Không có món phù hợp'}</b>
          <span>{q.trim() ? 'Thử từ khóa khác như “phở”, “lẩu”, “trà” hoặc xem theo danh mục.' : 'Thử bỏ bớt điều kiện lọc.'}</span>
          <button type="button" className="k-btn outline md" style={{ height: 40, fontSize: 14 }} onClick={() => { setQ(''); setFilter(NO_FILTER); }}>
            {q.trim() ? 'Xóa tìm kiếm' : 'Xóa lọc'}
          </button>
        </div>
      ) : (
        groups.map((g) => (
          <section key={g.id} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {g.title && <h2 className="k-h2" style={{ marginTop: 8 }}>{g.title}</h2>}
            {g.items.map((it) => (
              <DishRow key={it.id} it={it} onOpen={setPicked} onAdd={quickAdd} />
            ))}
          </section>
        ))
      )}

      {totals.count > 0 && (
        <>
          <div className="k-spacer-cartbar" />
          <Link to="/cart" className="k-cartbar">
            <span>
              {totals.count} món · {money(totals.amount)}
            </span>
            <span>Xem giỏ →</span>
          </Link>
        </>
      )}

      <Sheet open={filterOpen} title="Lọc món" onClose={() => setFilterOpen(false)}>
        <div className="k-filter-group">
          <span>Khoảng giá</span>
          <div className="k-wrap">
            {PRICES.map(([k, l]) => (
              <button key={k} type="button" className={`k-chip lg ${draft.price === k ? 'on' : ''}`} onClick={() => setDraft((d) => ({ ...d, price: k }))}>
                {l}
              </button>
            ))}
          </div>
        </div>
        <div className="k-filter-group">
          <span>Nhãn</span>
          <div className="k-wrap">
            {FILTER_TAGS.map(([k, l]) => (
              <button key={k} type="button" className={`k-chip lg ${draft.tags.includes(k) ? 'on' : ''}`} onClick={() => setDraft((d) => ({ ...d, tags: d.tags.includes(k) ? d.tags.filter((x) => x !== k) : [...d.tags, k] }))}>
                {l}
              </button>
            ))}
          </div>
        </div>
        <label className="k-switch-row">
          Chỉ hiện món còn hàng
          <input type="checkbox" checked={draft.onlyAvailable} onChange={(e) => setDraft((d) => ({ ...d, onlyAvailable: e.target.checked }))} />
        </label>
        <div className="k-filter-group">
          <span>Sắp xếp</span>
          <div className="k-wrap">
            {SORTS.map(([k, l]) => (
              <button key={k} type="button" className={`k-chip lg ${draft.sort === k ? 'on' : ''}`} onClick={() => setDraft((d) => ({ ...d, sort: k }))}>
                {l}
              </button>
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="k-btn outline" style={{ flex: 1, height: 48, fontSize: 14 }} onClick={() => setDraft(NO_FILTER)}>
            Xóa lọc
          </button>
          <button type="button" className="k-btn" style={{ flex: 2, height: 48, fontSize: 14 }} onClick={() => { setFilter(draft); setFilterOpen(false); }}>
            Xem {draftCount} món
          </button>
        </div>
      </Sheet>

      <DishModal
        item={picked}
        onClose={() => setPicked(null)}
        onPick={(it) => setPicked(items.find((x) => x.id === it.id) || it)}
        categoryName={picked && categories.find((c) => c.id === picked.categoryId)?.name}
        isBest={picked && bestIds.has(picked.id)}
        onAdd={(item, qty, note) => {
          add(item, qty, note);
          notify(`Đã thêm ${qty} × ${item.name} vào giỏ`);
          setPicked(null);
        }}
        onQuickAdd={quickAdd}
      />
    </div>
  );
}