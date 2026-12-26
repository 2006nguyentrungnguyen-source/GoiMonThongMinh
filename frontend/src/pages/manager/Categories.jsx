import { useState } from 'react';
import { Plus, CheckCircle2, AlertTriangle } from 'lucide-react';
import { categoryAdminApi as categoryApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { useForm } from '../../hooks/useForm';
import { useToast } from '../../store/ToastContext';
import { rules } from '../../utils/validators';
import { Button, ConfirmDialog, Input, Modal, PageHeader, PageLoading, Textarea, Badge, ErrorState, ChoiceGroup } from '../../components/ui';
import { MenuTabs } from './MenuItems';

const VIS = [{ value: true, label: 'Hiện cho khách' }, { value: false, label: 'Ẩn (chuẩn bị trước)' }];

const catRules = (list, selfId) => ({
  name: [rules.required('Vui lòng nhập tên danh mục'), rules.maxLen(40), (v) => (list.some((c) => c.id !== selfId && c.name.trim().toLowerCase() === String(v).trim().toLowerCase()) ? 'Tên danh mục đã tồn tại' : null)],
  sortOrder: [rules.integer(), rules.min(1)],
});

/** Xem trước thứ tự danh mục trên thực đơn của khách */
function Preview({ list, name, order, visible }) {
  const nm = name.trim() || 'Danh mục mới';
  const names = list.filter((c) => c.active).map((c) => c.name);
  const pos = Math.min(Math.max((parseInt(order, 10) || names.length + 1) - 1, 0), names.length);
  if (visible) names.splice(pos, 0, nm);
  const start = visible ? Math.max(0, Math.min(pos - 2, names.length - 5)) : 0;
  return (
    <div className="field">
      <label>Xem trước trên thực đơn khách</label>
      <div className="chips" style={{ background: 'var(--surface-300)', padding: 10, borderRadius: 10 }}>
        {names.slice(start, start + 5).map((l, i) => <span key={`${l}-${i}`} className={`chip chip-sm ${visible && l === nm ? 'active' : ''}`} style={{ height: 28 }}>{l}</span>)}
      </div>
      {!visible && <span className="field-hint">Danh mục đang ẩn nên khách chưa thấy.</span>}
    </div>
  );
}

function AddDialog({ list, onClose, onSaved }) {
  const blank = { name: '', description: '', sortOrder: String(list.length + 1), active: true };
  const f = useForm(blank, catRules(list));
  const [done, setDone] = useState(null);
  if (done) {
    return (
      <Modal open title="Đã thêm danh mục" onClose={onClose} footer={<><Button variant="secondary" onClick={() => { setDone(null); f.setValues({ ...blank, sortOrder: String(list.length + 1) }); }}>Thêm danh mục khác</Button><Button onClick={onClose}>Về danh sách</Button></>}>
        <div className="stack center" style={{ alignItems: 'center' }}>
          <CheckCircle2 size={48} color="var(--accent)" />
          <h2 style={{ fontSize: 20 }}>Đã thêm danh mục “{done.name}”</h2>
          <p className="muted">Vị trí thứ {done.sortOrder} · {done.active ? 'Đang hiện cho khách' : 'Đang ẩn'}</p>
        </div>
      </Modal>
    );
  }
  return (
    <Modal
      open
      title="Thêm danh mục"
      onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button loading={f.submitting} onClick={f.submit(async (v) => { await categoryApi.create({ ...v, name: v.name.trim(), sortOrder: Number(v.sortOrder) }); onSaved(); setDone(v); })}>Lưu danh mục</Button></>}
    >
      <form className="stack" onSubmit={(e) => e.preventDefault()}>
        <Input label="Tên danh mục" required maxLength={40} placeholder="VD: Món chay" {...f.bind('name')} error={f.errors.name} />
        <Input label="Thứ tự hiển thị" inputMode="numeric" {...f.bind('sortOrder')} error={f.errors.sortOrder} />
        <Textarea label="Mô tả" rows={2} maxLength={120} placeholder="VD: Món không thịt, nấu riêng nồi (không bắt buộc)" {...f.bind('description')} />
        <ChoiceGroup label="Hiển thị" options={VIS} value={f.values.active} onChange={(v) => f.set('active', v)} />
        <Preview list={list} name={f.values.name} order={f.values.sortOrder} visible={f.values.active} />
      </form>
    </Modal>
  );
}

function EditPanel({ cat, list, onClose, onSaved }) {
  const f = useForm({ name: cat.name, description: cat.description || '', sortOrder: String(cat.sortOrder ?? ''), active: cat.active !== false }, catRules(list, cat.id));
  return (
    <form className="panel" onSubmit={(e) => e.preventDefault()}>
      <h3>Sửa danh mục “{cat.name}”</h3>
      <Input label="Tên danh mục" required placeholder="VD: Món chay" {...f.bind('name')} error={f.errors.name} />
      <Input label="Thứ tự hiển thị" inputMode="numeric" {...f.bind('sortOrder')} error={f.errors.sortOrder} />
      <Textarea label="Mô tả" rows={2} {...f.bind('description')} />
      <label className="checkbox"><input type="checkbox" checked={f.values.active} onChange={(e) => f.set('active', e.target.checked)} /> Hiển thị trên thực đơn</label>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <Button variant="secondary" onClick={onClose}>Hủy</Button>
        <Button loading={f.submitting} onClick={f.submit(async (v) => { await categoryApi.update(cat.id, { ...v, name: v.name.trim(), sortOrder: Number(v.sortOrder) }); onSaved(v.name.trim()); })}>Lưu thay đổi</Button>
      </div>
    </form>
  );
}

export default function Categories() {
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => categoryApi.list(), []);
  const [adding, setAdding] = useState(false);
  const [editId, setEditId] = useState(null);
  const [del, setDel] = useState(null);
  const [delErr, setDelErr] = useState('');
  const editing = data?.find((c) => c.id === editId);

  const askDelete = (c) => {
    if (c.itemCount > 0) {
      setDelErr(`Không thể xóa “${c.name}” vì còn ${c.itemCount} món. Hãy chuyển món sang danh mục khác trước.`);
      return;
    }
    setDelErr('');
    setDel(c);
  };

  return (
    <>
      <PageHeader title="Danh mục món" subtitle="Sắp xếp thứ tự hiển thị trên thực đơn của khách" actions={<Button icon={Plus} disabled={!data} onClick={() => setAdding(true)}>Thêm danh mục</Button>} />
      <MenuTabs cats={data} />
      {delErr && (
        <div className="alert-bar" role="alert" style={{ borderColor: 'var(--danger)', background: 'var(--danger-tint)' }}>
          <AlertTriangle size={18} color="var(--danger)" /><span className="grow">{delErr}</span>
          <Button size="sm" variant="ghost" onClick={() => setDelErr('')}>Đóng</Button>
        </div>
      )}
      {loading ? <PageLoading /> : error ? <ErrorState error={error} onRetry={reload} /> : (
        <div className={editing ? 'split' : ''}>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Thứ tự</th><th>Tên danh mục</th><th>Số món</th><th>Hiển thị</th><th className="right">Thao tác</th></tr></thead>
              <tbody>
                {data.map((c, i) => (
                  <tr key={c.id} className={c.id === editId ? 'selected' : ''}>
                    <td className="muted">{c.sortOrder ?? i + 1}</td>
                    <td className="bold">{c.name}</td>
                    <td>{c.itemCount}</td>
                    <td>{c.active !== false ? <Badge tone="success">Đang hiện</Badge> : <Badge>Đang ẩn</Badge>}</td>
                    <td className="right nowrap">
                      <Button size="sm" variant="secondary" onClick={() => { setDelErr(''); setEditId(c.id); }}>Sửa</Button>{' '}
                      <Button size="sm" variant="secondary" className="btn-danger-soft" onClick={() => askDelete(c)}>Xóa</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {editing && <EditPanel key={editing.id} cat={editing} list={data} onClose={() => setEditId(null)} onSaved={(n) => { toast.success(`Đã lưu danh mục “${n}”`); setEditId(null); reload(true); }} />}
        </div>
      )}
      {adding && <AddDialog list={data} onClose={() => setAdding(false)} onSaved={() => reload(true)} />}
      <ConfirmDialog open={!!del} danger title="Xóa danh mục?" message={`Xóa danh mục “${del?.name}”? Danh mục không còn món nào.`} confirmText="Xóa" onClose={() => setDel(null)} onConfirm={async () => { try { await categoryApi.remove(del.id); toast.success(`Đã xóa danh mục “${del.name}”`); reload(true); } catch (e) { toast.error(e); } setDel(null); }} />
    </>
  );
}
