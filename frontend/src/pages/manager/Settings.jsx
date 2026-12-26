import { useEffect, useRef, useState } from 'react';
import { Save, Upload, Trash2, QrCode } from 'lucide-react';
import { settingsApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { useForm } from '../../hooks/useForm';
import { useToast } from '../../store/ToastContext';
import { setSettingsCache } from '../../hooks/useSettings';
import { rules, validate } from '../../utils/validators';
import { stripVN, dateTime } from '../../utils/format';
import { useQrImage, setQrImage, readQrFile } from '../../utils/qrImage';
import { BANKS } from '../../constants';
import { Button, Input, PageHeader, PageLoading, Select } from '../../components/ui';

const SCHEMA = {
  bankId: [rules.required('Chọn ngân hàng')],
  accountNo: [rules.required(), rules.pattern(/^\d{6,19}$/, 'Số tài khoản gồm 6–19 chữ số')],
  accountName: [rules.required(), rules.pattern(/^[A-Z ]{3,50}$/, '3–50 ký tự, chữ in hoa không dấu')],
  restaurantName: [rules.required()],
  phone: [rules.pattern(/^[0-9 .+]{8,15}$/, 'Số điện thoại không hợp lệ')],
  serviceFeePercent: [rules.pattern(/^(100|\d{1,2})(\.\d{1,2})?$/, 'Từ 0 đến 100')],
  vatPercent: [rules.pattern(/^(100|\d{1,2})(\.\d{1,2})?$/, 'Từ 0 đến 100')],
  expenseApprovalThreshold: [rules.pattern(/^\d{1,10}$/, 'Nhập số tiền (đ)')],
};
const feeValues = (v) => ({
  ...v,
  serviceFeePercent: Number(v.serviceFeePercent || 0),
  vatPercent: Number(v.vatPercent || 0),
  expenseApprovalThreshold: Number(v.expenseApprovalThreshold || 0),
});
const toAccountName = (v) => stripVN(v).toUpperCase().replace(/[^A-Z ]/g, '').replace(/\s+/g, ' ');

export default function Settings() {
  const toast = useToast();
  const { data, loading } = useAsync(() => settingsApi.get(), []);
  const qrImage = useQrImage();
  const fileRef = useRef(null);
  const [qrBusy, setQrBusy] = useState(false);
  /** lưu ảnh QR lên backend kèm các cài đặt hiện có trên form */
  const saveQr = async (img, msg) => {
    const errs = validate(f.values, SCHEMA);
    f.setErrors(errs);
    if (Object.keys(errs).length) {
      toast.error('Điền đủ tài khoản nhận tiền và tên nhà hàng trước khi lưu ảnh QR');
      return;
    }
    setQrBusy(true);
    try {
      const saved = await settingsApi.update({ ...feeValues(f.values), qrImage: img });
      setSettingsCache(saved);
      setQrImage(img);
      toast.success(msg);
    } catch (e) {
      toast.error(e);
    } finally {
      setQrBusy(false);
    }
  };
  const onQrFile = async (file) => {
    try {
      await saveQr(await readQrFile(file), 'Đã đổi mã QR. Màn thanh toán và hóa đơn sẽ dùng ảnh này.');
    } catch (e) {
      toast.error(e);
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };
  const f = useForm(
    { bankId: '', accountNo: '', accountName: '', restaurantName: '', address: '', phone: '', serviceFeePercent: '0', vatPercent: '0', noFeeTakeaway: true, expenseApprovalThreshold: '200000' },
    SCHEMA,
  );
  useEffect(() => {
    if (data) {
      setSettingsCache(data);
      f.setValues({
        bankId: data.bankId, accountNo: data.accountNo, accountName: data.accountName, restaurantName: data.restaurantName, address: data.address || '', phone: data.phone || '',
        serviceFeePercent: String(data.serviceFeePercent ?? 0), vatPercent: String(data.vatPercent ?? 0), noFeeTakeaway: data.noFeeTakeaway ?? true, expenseApprovalThreshold: String(data.expenseApprovalThreshold ?? 200000),
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  if (loading) return <PageLoading />;
  const v = f.values;
  const bankName = BANKS.find(([b]) => b === v.bankId)?.[1];

  const save = f.submit(async (val) => {
    const saved = await settingsApi.update(feeValues(val));
    setSettingsCache(saved);
    toast.success('Đã lưu cài đặt. Mã QR mới áp dụng cho các giao dịch từ bây giờ.');
  });

  return (
    <>
      <PageHeader title="Cài đặt" subtitle="Tài khoản nhận tiền, mã QR và thông tin in trên hóa đơn" />
      <form noValidate onSubmit={save} style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(min(420px, 100%), 1fr))', alignItems: 'start' }}>
        <div className="card stack">
          <h3>Tài khoản nhận tiền</h3>
          <Select label="Ngân hàng" required placeholder="-- Chọn ngân hàng --" {...f.bind('bankId')} error={f.errors.bankId} options={BANKS.map(([value, label]) => ({ value, label: `${label} (${value})` }))} />
          <Input label="Số tài khoản" required inputMode="numeric" {...f.bind('accountNo')} onChange={(e) => f.set('accountNo', e.target.value.replace(/\D/g, ''))} error={f.errors.accountNo} />
          <Input label="Tên chủ tài khoản" required hint="Chữ in hoa không dấu, đúng như trên ứng dụng ngân hàng" {...f.bind('accountName')} onChange={(e) => f.set('accountName', toAccountName(e.target.value))} error={f.errors.accountName} />
        </div>

        <div className="card stack" style={{ alignItems: 'center', textAlign: 'center', gridRow: 'span 2' }}>
          <div className="row-between wrap" style={{ alignSelf: 'stretch' }}>
            <h3>Mã QR trên phiếu</h3>
            <span className={`badge ${qrImage ? 'badge-success' : 'badge-warning'}`}>{qrImage ? 'Đã có mã QR' : 'Chưa có mã QR'}</span>
          </div>
          {qrImage ? (
            <div style={{ background: '#fff', padding: 16, borderRadius: 16, border: '1px solid var(--line)', color: '#1f1b16' }} className="stack">
              <img src={qrImage} alt="Mã QR nhận tiền đã tải lên" style={{ width: 220, height: 220, objectFit: 'contain', margin: '0 auto' }} />
              <span className="small"><b>{v.accountName || '—'}</b><br />{bankName ? `${bankName} · ` : ''}STK {v.accountNo}</span>
            </div>
          ) : (
            <button type="button" onClick={() => fileRef.current?.click()} style={{ width: 252, height: 252, border: '2px dashed var(--line-strong)', borderRadius: 16, background: 'var(--surface-100)', color: 'var(--ink-muted)', display: 'grid', placeItems: 'center', cursor: 'pointer' }}>
              <span className="stack" style={{ alignItems: 'center', gap: 8 }}><QrCode size={40} /><span className="small">Chưa có mã QR<br />Bấm để tải ảnh lên</span></span>
            </button>
          )}
          <div className="row wrap" style={{ justifyContent: 'center' }}>
            <Button type="button" variant="secondary" icon={Upload} loading={qrBusy} onClick={() => fileRef.current?.click()}>{qrImage ? 'Đổi ảnh QR khác' : 'Tải ảnh QR lên'}</Button>
            {qrImage && <Button type="button" variant="ghost" icon={Trash2} disabled={qrBusy} style={{ color: 'var(--danger)' }} onClick={() => saveQr(null, 'Đã xóa ảnh mã QR')}>Xóa ảnh QR</Button>}
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => onQrFile(e.target.files[0])} />
          </div>
          <p className="xs muted">Tải ảnh mã QR nhận tiền (VD: lấy từ ứng dụng ngân hàng). Mã này hiện trên màn thanh toán và phiếu in; khách quét rồi tự nhập số tiền. Ảnh được lưu ngay khi tải lên.</p>
        </div>

        <div className="card stack">
          <h3>Thuế &amp; phí</h3>
          <div className="row wrap" style={{ gap: 12, alignItems: 'flex-start' }}>
            <div className="grow"><Input label="Phí phục vụ (%)" inputMode="decimal" {...f.bind('serviceFeePercent')} error={f.errors.serviceFeePercent} /></div>
            <div className="grow"><Input label="VAT (%)" inputMode="decimal" hint="Tính trên tiền món + phí phục vụ" {...f.bind('vatPercent')} error={f.errors.vatPercent} /></div>
          </div>
          <label className="checkbox"><input type="checkbox" checked={!!v.noFeeTakeaway} onChange={(e) => f.set('noFeeTakeaway', e.target.checked)} /> Không tính phí phục vụ cho đơn mang về</label>
          <Input label="Ngưỡng duyệt phiếu chi (đ)" inputMode="numeric" hint="Phiếu chi của thu ngân từ mức này trở lên phải chờ quản lý duyệt" {...f.bind('expenseApprovalThreshold')} onChange={(e) => f.set('expenseApprovalThreshold', e.target.value.replace(/\D/g, ''))} error={f.errors.expenseApprovalThreshold} />
        </div>

        <div className="card stack">
          <h3>Thông tin in trên hóa đơn</h3>
          <Input label="Tên nhà hàng" required {...f.bind('restaurantName')} error={f.errors.restaurantName} />
          <Input label="Số điện thoại" placeholder="VD: 028 3822 0000" {...f.bind('phone')} error={f.errors.phone} />
          <Input label="Địa chỉ" placeholder="Số nhà, đường, quận, thành phố" {...f.bind('address')} />
          <div className="row-between wrap">
            <span className="xs muted">{data?.updatedAt ? `Cập nhật lần cuối ${dateTime(data.updatedAt)} bởi ${data.updatedBy}` : ''}</span>
            <Button type="submit" icon={Save} loading={f.submitting}>Lưu cài đặt</Button>
          </div>
        </div>
      </form>
    </>
  );
}