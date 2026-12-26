import { Outlet } from 'react-router-dom';
import { useGuest } from '../store/GuestContext';

/** Thông báo ngắn khi chưa có phiên ăn (chưa quét mã hoặc đã thoát) */
export function NoSession() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center', background: 'var(--surface-100)', color: 'var(--ink-muted)', fontSize: 15 }}>
      Vui lòng quét mã QR trên bàn để gọi món.
    </div>
  );
}

/** Khách chỉ vào được menu khi đã mở phiên ăn qua mã QR */
export default function RequireGuest() {
  const { guest } = useGuest();
  if (!guest?.sessionToken) return <NoSession />;
  return <Outlet />;
}
