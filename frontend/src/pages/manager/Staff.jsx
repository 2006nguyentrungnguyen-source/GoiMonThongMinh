import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Copy, Trash2 } from 'lucide-react';
import { userApi, authApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { useForm } from '../../hooks/useForm';
import { useToast } from '../../store/ToastContext';
import { useAuth } from '../../store/AuthContext';
import { rules } from '../../utils/validators';
import { initials, stripVN } from '../../utils/format';
import { ROLE_LABEL } from '../../constants';
import { Button, ConfirmDialog, Input, PasswordInput, Modal, PageHeader, PageLoading, Badge, ChoiceGroup, Empty, ErrorState } from '../../components/ui';

const ROLE_TONE = { ADMIN: 'default', WAITER: 'info', KITCHEN: 'brand', CASHIER: 'warning' };
const FORM_ROLES = ['WAITER', 'KITCHEN', 'CASHIER'].map((value) => ({ value, label: ROLE_LABEL[value] }));
const FILTERS = [['', 'Tất cả'], ['WAITER', 'Phục vụ'], ['KITCHEN', 'Bếp'], ['CASHIER', 'Thu ngân'], ['ADMIN', 'Quản lý']];

function StaffForm({ initial, isMe, onClose, onSaved, onDelete }) {
  const isNew = !initial;
  const f = useForm(initial || { username: '', password: '', fullName: '', phone: '', email: '', role: 'WAITER' }, {
    ...(isNew ? { username: [rules.required(), rules.username()], password: [rules.required(), rules.password()] } : {}),
    fullName: [rules.required('Nhập họ tên'), rules.maxLen(100)],
    phone: [rules.phoneVN()],
    email: [rules.email()],
    role: [rules.required()],
  });
  return (
    <Modal
      open
      title={isNew ? 'Thêm nhân viên' : `Sửa nhân viên · ${initial.fullName}`}
      onClose={onClose}
      footer={
        <>
          {!isNew && !isMe && initial.role !== 'ADMIN' && <Button variant="ghost" icon={Trash2} style={{ color: 'var(--danger)', marginRight: 'auto' }} onClick={() => onDelete(initial)}>Xóa tài khoản</Button>}
          <Button variant="secondary" onClick={onClose}>Hủy</Button>
          <Button loading={f.submitting} onClick={f.submit(async (v) => { if (isNew) await userApi.create(v); else if (isMe && authApi.updateProfile) await authApi.updateProfile(v); else await userApi.update(initial.id, v); onSaved(isNew ? `Đã tạo tài khoản ${v.username}` : 'Đã lưu thay đổi'); })}>{isNew ? 'Tạo tài khoản' : 'Lưu thay đổi'}</Button>
        </>
      }
    >
      <form className="stack" onSubmit={(e) => e.preventDefault()} autoComplete="off">
        <Input label="Họ tên" required {...f.bind('fullName')} error={f.errors.fullName} />
        <div className="grid-2">
          <Input label="Số điện thoại" {...f.bind('phone')} error={f.errors.phone} />
          <Input label="Email" type="email" placeholder="ten@nhahang.vn" {...f.bind('email')} error={f.errors.email} />
        </div>
        <div className="grid-2">
          <Input
            label="Tên đăng nhập"
            required={isNew}
            readOnly={!isNew}
            style={!isNew ? { background: 'var(--surface-300)' } : undefined}
            hint={!isNew ? 'Không đổi được tên đăng nhập' : undefined}
            {...f.bind('username')}
            onChange={(e) => isNew && f.set('username', e.target.value)}
            error={f.errors.username}
          />
          {isNew ? (
            <PasswordInput label="Mật khẩu" required autoComplete="new-password" hint="Viết hoa chữ cái đầu, tối thiểu 6 ký tự, có số và ký tự đặc biệt" {...f.bind('password')} error={f.errors.password} />
          ) : (
            <div className="field">
              <label>Trạng thái</label>
              <div className="row small" style={{ minHeight: 40 }}>{initial.active ? <Badge tone="success">Hoạt động</Badge> : <Badge tone="danger">Đã khóa</Badge>}{initial.role !== 'ADMIN' && <span className="muted">Đổi mật khẩu bằng nút “Đặt lại mật khẩu”</span>}</div>
            </div>
          )}
        </div>
        {initial?.role === 'ADMIN' ? <p className="small muted">Tài khoản quản lý: không đổi vai trò tại đây.</p> : <ChoiceGroup label="Vai trò" value={f.values.role} onChange={(r) => f.set('role', r)} options={FORM_ROLES} />}
      </form>
    </Modal>
  );
}

export default function Staff() {
  const toast = useToast();
  const { user: me } = useAuth();
  const navigate = useNavigate();
  const [role, setRole] = useState('');
  const [q, setQ] = useState('');
  const { data, loading, error, reload } = useAsync(() => userApi.list({}), []);
  const [edit, setEdit] = useState(null);
  const [del, setDel] = useState(null);
  const [temp, setTemp] = useState(null);
  const [resetting, setResetting] = useState(null);

  const act = async (fn, msg) => {
    try {
      const r = await fn();
      toast.success(msg);
      reload(true);
      return r;
    } catch (e) {
      toast.error(e);
      return null;
    }
  };
  const rows = (data || []).filter((u) => (!role || u.role === role) && (!q || stripVN(`${u.fullName} ${u.username} ${u.phone || ''}`).includes(stripVN(q))));

  return (
    <>
      <PageHeader title="Nhân viên" subtitle="Tài khoản đăng nhập và phân quyền theo vai trò" actions={<Button icon={Plus} onClick={() => setEdit({})}>Thêm nhân viên</Button>} />
      <div className="filters" style={{ alignItems: 'center' }}>
        <div className="chips">
          {FILTERS.map(([k, l]) => <button key={k} type="button" className={`chip chip-sm ${role === k ? 'active' : ''}`} onClick={() => setRole(k)}>{l}{data ? ` (${k ? data.filter((u) => u.role === k).length : data.length})` : ''}</button>)}
        </div>
        <input className="input" style={{ marginLeft: 'auto', maxWidth: 260 }} placeholder="Tìm tên, SĐT, tên đăng nhập" aria-label="Tìm nhân viên" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {loading ? <PageLoading /> : error ? <ErrorState error={error} onRetry={reload} /> : !rows.length ? <div className="card"><Empty title="Không có nhân viên phù hợp" /></div> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Nhân viên</th><th>Tên đăng nhập</th><th>Vai trò</th><th>Trạng thái</th><th className="right">Thao tác</th></tr></thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id}>
                  <td>
                    <div className="row">
                      <span className="avatar" style={{ background: u.active ? 'var(--accent)' : 'var(--line-strong)' }}>{initials(u.fullName)}</span>
                      <span><b>{u.fullName}</b> {u.id === me.id && <Badge tone="info">Bạn</Badge>}<br /><span className="small muted">{u.phone || '—'}</span></span>
                    </div>
                  </td>
                  <td><code>{u.username}</code></td>
                  <td><Badge tone={ROLE_TONE[u.role]}>{ROLE_LABEL[u.role]}</Badge></td>
                  <td>{u.active ? <Badge tone="success">Hoạt động</Badge> : <Badge tone="danger">Đã khóa</Badge>}</td>
                  <td className="right nowrap">
                    <Button size="sm" variant="secondary" onClick={() => setEdit(u)}>Sửa</Button>{' '}
                    {u.role === 'ADMIN'
                      ? u.id === me.id && <><Button size="sm" variant="secondary" onClick={() => navigate('/profile')}>Đổi mật khẩu</Button>{' '}</>
                      : <><Button size="sm" variant="secondary" onClick={() => setResetting(u)}>Đặt lại mật khẩu</Button>{' '}</>}
                    {u.id !== me.id && (u.active
                      ? <Button size="sm" variant="secondary" className="btn-danger-soft" onClick={() => act(() => userApi.setActive(u.id, false), `Đã khóa tài khoản ${u.username}`)}>Khóa</Button>
                      : <Button size="sm" variant="success" onClick={() => act(() => userApi.setActive(u.id, true), `Đã mở khóa ${u.username}`)}>Mở khóa</Button>)}
                    {u.id !== me.id && u.role !== 'ADMIN' && (
                      <>{' '}<Button size="sm" variant="danger" icon={Trash2} onClick={() => setDel(u)}>Xóa</Button></>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edit && <StaffForm initial={edit.id ? edit : null} isMe={edit.id === me.id} onClose={() => setEdit(null)} onDelete={(u) => { setEdit(null); setDel(u); }} onSaved={(msg) => { toast.success(msg); setEdit(null); reload(true); }} />}
      <ConfirmDialog
        open={!!resetting}
        title="Đặt lại mật khẩu?"
        message={`Tạo mật khẩu tạm thời cho ${resetting?.fullName}. Mật khẩu cũ sẽ không dùng được nữa.`}
        confirmText="Tạo mật khẩu tạm"
        onClose={() => setResetting(null)}
        onConfirm={async () => { const u = resetting; setResetting(null); const r = await act(() => userApi.resetPassword(u.id), 'Đã đặt lại mật khẩu'); if (r) setTemp({ user: u, password: r.temporaryPassword }); }}
      />
      <Modal
        open={!!temp}
        title="Mật khẩu tạm thời"
        onClose={() => setTemp(null)}
        footer={<Button icon={Copy} onClick={async () => { try { await navigator.clipboard.writeText(temp.password); toast.success('Đã sao chép mật khẩu'); } catch { /* trình duyệt chặn: người dùng tự chép */ } setTemp(null); }}>Sao chép &amp; đóng</Button>}
      >
        <p>Gửi mật khẩu này cho <b>{temp?.user.fullName}</b>. Họ nên đổi ngay sau lần đăng nhập đầu tiên.</p>
        <div className="center" style={{ marginTop: 12, fontSize: 24, fontWeight: 800, letterSpacing: 2, background: 'var(--surface-300)', borderRadius: 10, padding: '14px 0' }}><code>{temp?.password}</code></div>
      </Modal>
      <ConfirmDialog
        open={!!del}
        danger
        title="Xóa nhân viên?"
        message={`Xóa tài khoản ${del?.username} (${del?.fullName})? Thao tác này không hoàn tác được. Nếu chỉ muốn tạm ngưng, hãy dùng “Khóa”.`}
        confirmText="Xóa"
        onClose={() => setDel(null)}
        onConfirm={async () => {
          try {
            await userApi.remove(del.id);
            toast.success(`Đã xóa tài khoản ${del.username}`);
            reload(true);
          } catch (e) {
            toast.error(e?.status === 409 ? `Không xóa được ${del.username} vì đã có đơn/hóa đơn liên quan. Hãy dùng “Khóa” thay vì xóa.` : e);
          }
          setDel(null);
        }}
      />
    </>
  );
}