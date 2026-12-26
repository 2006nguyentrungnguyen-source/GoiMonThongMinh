import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { UtensilsCrossed } from 'lucide-react';
import { publicApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { useGuest } from '../../store/GuestContext';
import { useToast } from '../../store/ToastContext';
import { PageLoading, ErrorState } from '../../components/ui';

const PHONE_RE = /^0\d{9}$/;

export default function ScanEntry() {
  const { qrToken } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { guest, start, leave, refreshSession } = useGuest();
  const [checking, setChecking] = useState(false);
  const { data, loading, error, reload } = useAsync(() => publicApi.table(qrToken), [qrToken]);

  const saved = JSON.parse(localStorage.getItem('sm_guest_profile') || '{}');
  const [name, setName] = useState(saved.customerName || '');
  const [phone, setPhone] = useState(saved.phone || '');
  const [guests, setGuests] = useState(2);
  const [touched, setTouched] = useState(false);
  const [sending, setSending] = useState(false);

  // Máy này đã có phiên của đúng bàn: kiểm tra với máy chủ, còn mở thì vào thẳng thực đơn,
  // phiên đã kết thúc (thanh toán xong / bị xóa) thì bỏ phiên cũ để khách nhập tên mở phiên mới
  useEffect(() => {
    if (!data || !guest?.sessionToken) return;
    if (guest.session?.tableId !== data.table.id) return;
    if (!data.hasActiveSession || guest.session.status === 'CLOSED') {
      leave();
      return;
    }
    let alive = true;
    setChecking(true);
    refreshSession()
      .then((s) => alive && (s.status === 'CLOSED' ? leave() : navigate('/menu', { replace: true })))
      .catch(() => alive && leave())
      .finally(() => alive && setChecking(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, guest?.sessionToken]);

  if (loading || checking) return <PageLoading />;
  if (error)
    return (
      <div className="k-app">
        <ErrorState error={error} onRetry={reload} />
      </div>
    );

  const cleanPhone = phone.replace(/\s/g, '');
  const nameErr = touched && name.trim().length < 2 ? 'Vui lòng nhập họ tên' : '';
  const phoneErr = (touched || cleanPhone.length >= 10) && !PHONE_RE.test(cleanPhone) ? 'Số điện thoại không hợp lệ (VD: 0912345678)' : '';

  const submit = async (e) => {
    e.preventDefault();
    setTouched(true);
    if (name.trim().length < 2 || !PHONE_RE.test(cleanPhone)) return;
    setSending(true);
    try {
      const res = await publicApi.openSession({ qrToken, customerName: name.trim(), phone: cleanPhone, guestCount: guests });
      localStorage.setItem('sm_guest_profile', JSON.stringify({ customerName: name.trim(), phone: cleanPhone }));
      start(res);
      navigate('/menu', { replace: true });
    } catch (ex) {
      toast.error(ex);
    } finally {
      setSending(false);
    }
  };

  const t = data.table;
  return (
    <div className="k-app">
      <form className="k-body k-entry" onSubmit={submit} noValidate>
        <div className="k-hero">
          <div className="k-logo">
            <UtensilsCrossed size={30} />
          </div>
          <div className="k-hero-sub">
            Bàn {t.name}
            {t.area ? ` · ${t.area}` : ''}
          </div>
          <h1>Chào mừng đến {data.restaurantName || 'Bến Quê Restaurant'}</h1>
          <p>Nhập thông tin để bắt đầu gọi món ngay tại bàn.</p>
        </div>
        {data.hasActiveSession && <div className="k-note blue">Bàn đang có phiên ăn – bạn sẽ tham gia cùng bàn.</div>}
        <div className="k-form">
          <label className="k-field">
            Họ và tên
            <input className={`k-input ${nameErr ? 'err' : ''}`} autoComplete="name" maxLength={100} placeholder="Nguyễn Văn A" value={name} onChange={(e) => setName(e.target.value)} />
            {nameErr && <span className="k-err">{nameErr}</span>}
          </label>
          <label className="k-field">
            Số điện thoại
            <input className={`k-input ${phoneErr ? 'err' : ''}`} type="tel" inputMode="tel" autoComplete="tel" placeholder="0912345678" value={phone} onChange={(e) => setPhone(e.target.value)} />
            {phoneErr && <span className="k-err">{phoneErr}</span>}
          </label>
          <div className="k-field">
            Số khách
            <div className="k-guests">
              <button type="button" aria-label="Bớt khách" onClick={() => setGuests((g) => Math.max(1, g - 1))}>
                −
              </button>
              <span>{guests}</span>
              <button type="button" aria-label="Thêm khách" onClick={() => setGuests((g) => Math.min(20, g + 1))}>
                +
              </button>
            </div>
          </div>
        </div>
        <div style={{ flex: 1 }} />
        <button type="submit" className="k-btn" disabled={sending}>
          {sending ? 'Đang vào bàn...' : 'Bắt đầu gọi món'}
        </button>
        <p className="k-foot-note">Số điện thoại dùng để ghi nhận đơn và tích điểm.</p>
      </form>
    </div>
  );
}