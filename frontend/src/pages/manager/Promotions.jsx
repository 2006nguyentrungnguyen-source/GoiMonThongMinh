import { useState } from 'react';
import { Plus } from 'lucide-react';
import { promoAdminApi as promoApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { useForm } from '../../hooks/useForm';
import { useToast } from '../../store/ToastContext';
import { rules } from '../../utils/validators';
import { money, dateOnly, isoDate, addDays } from '../../utils/format';
import { Button, ConfirmDialog, Input, Modal, PageHeader, PageLoading, Badge, ErrorState, ChoiceGroup, Empty } from '../../components/ui';

function status(p) {
  const t = Date.now();
  if (!p.active) return ['Tạm tắt', 'danger'];
  if (new Date(p.endAt) < t) return ['Hết hạn', 'default'];
  if (new Date(p.startAt) > t) return ['Sắp diễn ra', 'info'];
  if (p.usageLimit && p.usedCount >= p.usageLimit) return ['Hết lượt', 'warning'];
  return ['Đang chạy', 'success'];
}

function PromoForm({ initial, onClose, onSaved }) {
  const init = initial ? { ...initial, startAt: isoDate(initial.startAt), endAt: isoDate(initial.endAt), maxDiscount: initial.maxDiscount ?? '', usageLimit: initial.usageLimit ?? '' } : { code: '', name: '', type: 'PERCENT', value: 10, maxDiscount: '', minOrder: 0, startAt: isoDate(), endAt: isoDate(addDays(new Date(), 30)), usageLimit: '', active: true };
  const f = useForm(init, {
    code: [rules.required(), rules.pattern(/^[A-Za-z0-9_-]{3,30}$/, '3–30 ký tự: chữ, số, - _')],
    name: [rules.required()],
    value: [rules.required(), rules.min(1), (v, a) => (a.type === 'PERCENT' && Number(v) > 100 ? 'Tối đa 100%' : a.type === 'FIXED' && Number(v) < 1000 ? 'Tối thiểu 1.000đ' : null)],
    minOrder: [rules.min(0)],
    startAt: [rules.required()],
    endAt: [rules.required(), (v, a) => (v <= a.startAt ? 'Phải sau ngày bắt đầu' : null)],
  });
  const used = initial ? ` · đã dùng ${initial.usedCount}${initial.usageLimit ? `/${initial.usageLimit}` : ''}` : '';
  return (
    <Modal
      open
      size="lg"
      title={initial ? `Sửa mã ${initial.code}${used}` : 'Tạo mã khuyến mãi'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Hủy</Button>
          <Button loading={f.submitting} onClick={f.submit(async (v) => { const b = { ...v, code: v.code.toUpperCase(), maxDiscount: v.type === 'FIXED' ? '' : v.maxDiscount, startAt: `${v.startAt}T00:00:00`, endAt: `${v.endAt}T23:59:59` }; initial ? await promoApi.update(initial.id, b) : await promoApi.create(b); onSaved(initial ? `Đã lưu mã ${b.code}` : `Đã tạo mã ${b.code}`); })}>
            {initial ? 'Lưu thay đổi' : 'Lưu mã'}
          </Button>
        </>
      }
    >
      <div className="stack">
        <div className="grid-2">
          <Input label="Mã" required placeholder="VD: NOEL2026" {...f.bind('code')} onChange={(e) => f.set('code', e.target.value.toUpperCase())} error={f.errors.code} />
          <Input label="Tên chương trình" required placeholder="VD: Giáng sinh 2026" {...f.bind('name')} error={f.errors.name} />
        </div>
        <ChoiceGroup label="Loại" value={f.values.type} onChange={(t) => f.set('type', t)} options={[{ value: 'PERCENT', label: 'Giảm theo %' }, { value: 'FIXED', label: 'Giảm số tiền cố định' }]} />
        <div className="grid-2">
          <Input label={f.values.type === 'PERCENT' ? 'Mức giảm (%)' : 'Số tiền giảm (đ)'} type="number" required {...f.bind('value')} error={f.errors.value} />
          {f.values.type === 'PERCENT' ? <Input label="Giảm tối đa (đ)" type="number" hint="Để trống nếu không giới hạn" {...f.bind('maxDiscount')} /> : <span />}
          <Input label="Hóa đơn tối thiểu (đ)" type="number" {...f.bind('minOrder')} error={f.errors.minOrder} />
          <Input label="Giới hạn lượt dùng" type="number" hint="Để trống nếu không giới hạn" {...f.bind('usageLimit')} />
          <Input label="Bắt đầu" type="date" required {...f.bind('startAt')} error={f.errors.startAt} />
          <Input label="Kết thúc" type="date" required {...f.bind('endAt')} error={f.errors.endAt} />
        </div>
        <label className="checkbox"><input type="checkbox" checked={f.values.active} onChange={(e) => f.set('active', e.target.checked)} /> Đang bật (bỏ chọn để tạm tắt mã)</label>
      </div>
    </Modal>
  );
}

export default function Promotions() {
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => promoApi.list(), []);
  const [edit, setEdit] = useState(null);
  const [del, setDel] = useState(null);
  if (loading) return <PageLoading />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  return (
    <>
      <PageHeader title="Khuyến mãi" subtitle="Mã giảm giá áp dụng khi thanh toán" actions={<Button icon={Plus} onClick={() => setEdit({})}>Tạo mã</Button>} />
      {!data.length ? <div className="card"><Empty title="Chưa có mã khuyến mãi" /></div> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Mã</th><th>Giảm</th><th>Đơn tối thiểu</th><th>Hiệu lực</th><th>Đã dùng</th><th>Trạng thái</th><th className="right">Thao tác</th></tr></thead>
            <tbody>
              {data.map((p) => {
                const [label, tone] = status(p);
                return (
                  <tr key={p.id}>
                    <td><code className="bold" style={{ background: 'var(--surface-300)', padding: '3px 8px', borderRadius: 6 }}>{p.code}</code>{p.name && <div className="xs muted" style={{ marginTop: 4 }}>{p.name}</div>}</td>
                    <td>{p.type === 'PERCENT' ? `${p.value}%${p.maxDiscount ? ` (tối đa ${money(p.maxDiscount)})` : ''}` : money(p.value)}</td>
                    <td>{money(p.minOrder)}</td>
                    <td className="nowrap">{dateOnly(p.startAt).slice(0, 5)} – {dateOnly(p.endAt)}</td>
                    <td>{p.usedCount}{p.usageLimit ? `/${p.usageLimit}` : ''}</td>
                    <td><Badge tone={tone}>{label}</Badge></td>
                    <td className="right nowrap">
                      <Button size="sm" variant="secondary" onClick={() => setEdit(p)}>Sửa</Button>{' '}
                      <Button size="sm" variant="secondary" className="btn-danger-soft" onClick={() => setDel(p)}>Xóa</Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {edit && <PromoForm initial={edit.id ? edit : null} onClose={() => setEdit(null)} onSaved={(msg) => { toast.success(msg); setEdit(null); reload(true); }} />}
      <ConfirmDialog open={!!del} danger title="Xóa mã?" message={`Xóa mã ${del?.code}? Hóa đơn đã áp dụng mã vẫn được giữ nguyên. Nếu chỉ muốn ngừng tạm thời, hãy sửa và tắt mã.`} confirmText="Xóa" onClose={() => setDel(null)} onConfirm={async () => { try { await promoApi.remove(del.id); toast.success('Đã xóa'); reload(true); } catch (e) { toast.error(e); } setDel(null); }} />
    </>
  );
}
