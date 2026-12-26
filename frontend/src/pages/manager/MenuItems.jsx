import { useState } from 'react';
import { Plus, Upload, FileSpreadsheet, Trash2 } from 'lucide-react';
import { menuAdminApi as menuApi, categoryAdminApi as categoryApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { useForm } from '../../hooks/useForm';
import { useToast } from '../../store/ToastContext';
import { rules } from '../../utils/validators';
import { money, stripVN } from '../../utils/format';
import { dishImage } from '../../utils/placeholder';
import { exportXLSX } from '../../utils/exporter';
import { Button, Input, Modal, PageHeader, PageLoading, Select, Textarea, Badge, Empty, ErrorState, SubNav } from '../../components/ui';

export const TAG_OPTS = [['signature', 'Đặc biệt'], ['spicy', 'Cay'], ['healthy', 'Chay']];
const tagLabel = (t) => TAG_OPTS.find((x) => x[0] === t)?.[1] || t;

export const MenuTabs = ({ cats }) => {
  const items = (cats || []).reduce((a, c) => a + (c.itemCount || 0), 0);
  return (
    <SubNav
      label="Thực đơn"
      items={[
        { to: '/manager/menu', label: `Món ăn${cats ? ` (${items})` : ''}` },
        { to: '/manager/categories', label: `Danh mục${cats ? ` (${cats.length})` : ''}` },
      ]}
    />
  );
};

function MenuForm({ initial, categories, onClose, onSaved, onDelete }) {
  const toast = useToast();
  const [uploading, setUploading] = useState(false);
  const f = useForm(
    initial
      ? { ...initial, ingredientsText: (initial.ingredients || []).join(', ') }
      : { name: '', categoryId: categories[0]?.id || '', price: '', description: '', imageUrl: '', tags: [], ingredientsText: '', prepMinutes: 10, available: true },
    {
      name: [rules.required('Vui lòng nhập tên món'), rules.maxLen(150)],
      categoryId: [rules.required('Chọn danh mục')],
      price: [rules.required('Nhập giá lớn hơn 0'), rules.min(1000), rules.max(100000000), (v) => (Number(v) % 500 ? 'Giá phải là bội số của 500đ' : null)],
      description: [rules.maxLen(500)],
      ingredientsText: [(v) => { const a = String(v || '').split(',').map((x) => x.trim()).filter(Boolean); return a.length > 20 ? 'Tối đa 20 thành phần' : a.some((x) => x.length > 50) ? 'Mỗi thành phần tối đa 50 ký tự' : null; }],
      prepMinutes: [rules.integer(), rules.min(1), rules.max(120)],
    },
  );
  const onFile = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      const { url } = await menuApi.uploadImage(file);
      f.set('imageUrl', url);
    } catch (e) {
      toast.error(e);
    } finally {
      setUploading(false);
    }
  };
  const toggleTag = (k) => f.set('tags', f.values.tags.includes(k) ? f.values.tags.filter((t) => t !== k) : [...f.values.tags, k]);
  return (
    <Modal
      open
      size="lg"
      title={initial ? `Sửa món · ${initial.name}` : 'Thêm món'}
      onClose={onClose}
      footer={
        <>
          {initial && <Button variant="ghost" style={{ color: 'var(--danger)', marginRight: 'auto' }} icon={Trash2} onClick={() => onDelete(initial)}>Xóa món</Button>}
          <Button variant="secondary" onClick={onClose}>Hủy</Button>
          <Button
            loading={f.submitting}
            onClick={f.submit(async (v) => {
              const { ingredientsText, ...rest } = v;
              const ingredients = String(ingredientsText || '').split(',').map((x) => x.trim()).filter(Boolean);
              const body = { ...rest, ingredients, price: Number(v.price), categoryId: Number(v.categoryId), imageUrl: v.imageUrl || dishImage(v.name, Date.now() % 8) };
              initial ? await menuApi.update(initial.id, body) : await menuApi.create(body);
              onSaved(initial ? 'Đã lưu thay đổi' : `Đã thêm món “${v.name}”`);
            })}
          >
            {initial ? 'Lưu thay đổi' : 'Lưu món'}
          </Button>
        </>
      }
    >
      <div className="stack">
        <div className="row" style={{ gap: 16 }}>
          <img src={f.values.imageUrl || dishImage(f.values.name || 'M', 0)} alt="" style={{ width: 88, height: 88, objectFit: 'cover', borderRadius: 12, flex: 'none' }} />
          <div className="stack" style={{ gap: 6 }}>
            <label className="btn btn-secondary btn-sm" style={{ alignSelf: 'flex-start' }}>
              <Upload size={15} /> {uploading ? 'Đang tải...' : 'Tải ảnh lên'}
              <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => onFile(e.target.files[0])} />
            </label>
            <span className="xs muted">JPG, PNG, WEBP tối đa 2MB. Không có ảnh sẽ dùng ảnh minh họa.</span>
          </div>
        </div>
        <div className="grid-2">
          <Input label="Tên món" required {...f.bind('name')} error={f.errors.name} />
          <Select label="Danh mục" required {...f.bind('categoryId')} error={f.errors.categoryId} options={categories.map((c) => ({ value: c.id, label: c.name }))} />
          <Input label="Giá (đ)" required type="number" step={500} placeholder="VD: 65000" {...f.bind('price')} error={f.errors.price} />
          <Input label="Thời gian chế biến (phút)" type="number" {...f.bind('prepMinutes')} error={f.errors.prepMinutes} />
        </div>
        <Textarea label="Mô tả" rows={2} {...f.bind('description')} error={f.errors.description} />
        <Input label="Thành phần chính" placeholder="Thịt bò, bánh phở, hành, gừng" hint="Ngăn cách bằng dấu phẩy, tối đa 20 thành phần" {...f.bind('ingredientsText')} error={f.errors.ingredientsText || f.errors.ingredients} />
        <div className="field">
          <label>Nhãn</label>
          <div className="chips" style={{ flexWrap: 'wrap' }}>
            {TAG_OPTS.map(([k, l]) => (
              <button key={k} type="button" aria-pressed={f.values.tags.includes(k)} className={`chip chip-sm ${f.values.tags.includes(k) ? 'active' : ''}`} onClick={() => toggleTag(k)}>{l}</button>
            ))}
          </div>
        </div>
        <label className="checkbox"><input type="checkbox" checked={f.values.available} onChange={(e) => f.set('available', e.target.checked)} /> Đang bán (bỏ chọn nếu món tạm hết)</label>
      </div>
    </Modal>
  );
}

export function DeleteDishDialog({ dish, onClose, onDeleted }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!dish) return null;
  return (
    <Modal
      open
      title="Xác nhận xóa"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Hủy</Button>
          <Button variant="danger" loading={busy} onClick={async () => { setBusy(true); try { await menuApi.remove(dish.id); onDeleted(dish); } catch (e) { toast.error(e); } finally { setBusy(false); } }}>Xóa món</Button>
        </>
      }
    >
      <div className="stack center" style={{ alignItems: 'center' }}>
        <span style={{ width: 52, height: 52, borderRadius: 999, background: 'var(--danger-tint)', color: 'var(--danger)', display: 'grid', placeItems: 'center' }}><Trash2 size={24} /></span>
        <h2 style={{ fontSize: 20 }}>Xóa món “{dish.name}”?</h2>
        <p className="muted">Món sẽ biến mất khỏi thực đơn của khách. Các hóa đơn cũ có món này vẫn được giữ nguyên trong báo cáo.</p>
        <div className="note" style={{ width: '100%' }}>Nếu chỉ tạm hết, hãy dùng <b>Báo hết món</b> thay vì xóa.</div>
      </div>
    </Modal>
  );
}

export default function MenuItems() {
  const toast = useToast();
  const [filter, setFilter] = useState({ q: '', categoryId: '', status: '' });
  const cats = useAsync(() => categoryApi.list(), []);
  const items = useAsync(() => menuApi.list({ categoryId: filter.categoryId }), [filter.categoryId]);
  const [edit, setEdit] = useState(null);
  const [del, setDel] = useState(null);
  const catName = (id) => cats.data?.find((c) => c.id === id)?.name || '—';

  const rows = (items.data || []).filter(
    (m) => (!filter.q || stripVN(m.name).includes(stripVN(filter.q))) && (!filter.status || (filter.status === 'on' ? m.available : !m.available)),
  );
  const exportExcel = () =>
    exportXLSX(
      [{ name: 'Món ăn', data: rows, columns: [{ key: 'name', label: 'Món' }, { key: 'categoryId', label: 'Danh mục', format: catName }, { key: 'price', label: 'Giá (đ)' }, { key: 'tags', label: 'Nhãn', format: (t) => (t || []).map(tagLabel).join(', ') }, { key: 'available', label: 'Trạng thái', format: (a) => (a ? 'Còn món' : 'Hết món') }, { key: 'description', label: 'Mô tả' }] }],
      'mon-an.xlsx',
    );
  const reloadAll = () => { items.reload(true); cats.reload(true); };

  return (
    <>
      <PageHeader
        title="Món ăn"
        subtitle={items.data ? `${items.data.length} món · giá, mô tả, nhãn và ảnh hiển thị cho khách` : ' '}
        actions={
          <>
            <Button variant="secondary" icon={FileSpreadsheet} disabled={!rows.length} onClick={exportExcel}>Excel</Button>
            <Button icon={Plus} disabled={!cats.data} onClick={() => setEdit({})}>Thêm món</Button>
          </>
        }
      />
      <MenuTabs cats={cats.data} />
      <div className="filters">
        <input className="input grow-input" placeholder="Tìm theo tên món..." aria-label="Tìm món" value={filter.q} onChange={(e) => setFilter((f) => ({ ...f, q: e.target.value }))} />
        <select className="select" aria-label="Danh mục" value={filter.categoryId} onChange={(e) => setFilter((f) => ({ ...f, categoryId: e.target.value }))}>
          <option value="">Tất cả danh mục</option>
          {(cats.data || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select className="select" aria-label="Trạng thái" value={filter.status} onChange={(e) => setFilter((f) => ({ ...f, status: e.target.value }))}>
          <option value="">Mọi trạng thái</option>
          <option value="on">Còn món</option>
          <option value="off">Hết món</option>
        </select>
      </div>
      {items.loading || cats.loading ? <PageLoading /> : items.error || cats.error ? <ErrorState error={items.error || cats.error} onRetry={reloadAll} /> : !rows.length ? <div className="card"><Empty title="Không có món phù hợp" /></div> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Món</th><th>Danh mục</th><th>Giá</th><th>Nhãn</th><th>Trạng thái</th><th className="right">Thao tác</th></tr></thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id}>
                  <td><div className="row"><img className="thumb" src={m.imageUrl} alt="" style={{ width: 36, height: 36 }} /><b>{m.name}</b></div></td>
                  <td>{catName(m.categoryId)}</td>
                  <td className="price">{money(m.price)}</td>
                  <td><div className="row wrap" style={{ gap: 4 }}>{(m.tags || []).map((t) => <Badge key={t} tone="brand">{tagLabel(t)}</Badge>)}</div></td>
                  <td>{m.available ? <Badge tone="success">Còn món</Badge> : <Badge tone="danger">Hết món</Badge>}</td>
                  <td className="right nowrap">
                    <Button size="sm" variant="secondary" onClick={() => setEdit(m)}>Sửa</Button>{' '}
                    <Button size="sm" variant="secondary" className="btn-danger-soft" onClick={() => setDel(m)}>Xóa</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edit && (
        <MenuForm
          initial={edit.id ? edit : null}
          categories={cats.data}
          onClose={() => setEdit(null)}
          onDelete={(m) => { setEdit(null); setDel(m); }}
          onSaved={(msg) => { toast.success(msg); setEdit(null); reloadAll(); }}
        />
      )}
      <DeleteDishDialog dish={del} onClose={() => setDel(null)} onDeleted={(d) => { toast.success(`Đã xóa món “${d.name}”`); setDel(null); reloadAll(); }} />
    </>
  );
}