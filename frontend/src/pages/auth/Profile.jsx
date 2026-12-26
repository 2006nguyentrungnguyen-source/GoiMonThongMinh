import { authApi } from '../../api';
import { useAuth } from '../../store/AuthContext';
import { useToast } from '../../store/ToastContext';
import { useForm } from '../../hooks/useForm';
import { rules } from '../../utils/validators';
import { ROLE_LABEL } from '../../constants';
import { Button, Input, PasswordInput, PageHeader } from '../../components/ui';

export default function Profile() {
  const { user, updateUser } = useAuth();
  const toast = useToast();
  const info = useForm(
    { fullName: user.fullName || '', phone: user.phone || '', email: user.email || '' },
    {
      fullName: [rules.required('Vui lòng nhập họ tên'), rules.maxLen(100)],
      phone: [rules.pattern(/^0\d{9}$/, 'Số điện thoại gồm 10 số, bắt đầu bằng 0')],
      email: [rules.email()],
    },
  );
  const f = useForm(
    { currentPassword: '', newPassword: '', confirm: '' },
    {
      currentPassword: [rules.required()],
      newPassword: [rules.required(), rules.password()],
      confirm: [rules.required(), (v, all) => (v !== all.newPassword ? 'Mật khẩu nhập lại không khớp' : null)],
    },
  );
  return (
    <>
      <PageHeader title="Tài khoản của tôi" subtitle={`${user.fullName} · ${ROLE_LABEL[user.role]}`} />
      <form
        className="card stack"
        style={{ maxWidth: 440, marginBottom: 16 }}
        onSubmit={info.submit(async (v) => {
          const next = await authApi.updateProfile({ fullName: v.fullName.trim(), phone: v.phone.trim(), email: v.email.trim() });
          updateUser(next);
          toast.success('Đã cập nhật thông tin tài khoản');
        })}
      >
        <h3>Thông tin tài khoản</h3>
        <Input label="Tên đăng nhập" value={user.username} readOnly disabled />
        <Input label="Họ tên" required {...info.bind('fullName')} error={info.errors.fullName} />
        <Input label="Số điện thoại" inputMode="tel" {...info.bind('phone')} error={info.errors.phone} />
        <Input label="Email" type="email" {...info.bind('email')} error={info.errors.email} />
        <Button type="submit" loading={info.submitting}>
          Lưu thông tin
        </Button>
      </form>
      <form
        className="card stack"
        style={{ maxWidth: 440 }}
        onSubmit={f.submit(async (v) => {
          await authApi.changePassword({ currentPassword: v.currentPassword, newPassword: v.newPassword });
          toast.success('Đã đổi mật khẩu');
          f.reset();
        })}
      >
        <h3>Đổi mật khẩu</h3>
        <PasswordInput label="Mật khẩu hiện tại" {...f.bind('currentPassword')} error={f.errors.currentPassword} />
        <PasswordInput label="Mật khẩu mới" hint="Viết hoa chữ cái đầu, tối thiểu 6 ký tự, có số và ký tự đặc biệt" {...f.bind('newPassword')} error={f.errors.newPassword} />
        <PasswordInput label="Nhập lại mật khẩu mới" {...f.bind('confirm')} error={f.errors.confirm} />
        <Button type="submit" loading={f.submitting}>
          Lưu
        </Button>
      </form>
    </>
  );
}
