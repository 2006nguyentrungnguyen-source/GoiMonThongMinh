import { useCallback, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import { useGuest } from '../store/GuestContext';
import ConnectionBanner from '../components/ConnectionBanner';
import { CustHeader, TabBar, placeOf } from '../pages/customer/parts';
import { money } from '../utils/format';

/** Màn hình khi phiên ăn đã kết thúc */
function SessionEnded() {
  const { session, leave } = useGuest();
  const navigate = useNavigate();
  return (
    <div className="k-app">
      <div className="k-body k-page-pad" style={{ padding: '24px 20px', gap: 16 }}>
        <div className="k-done">
          <span className="k-done-icon" style={{ width: 88, height: 88 }}>
            <CheckCircle2 size={44} />
          </span>
          <h1 style={{ fontSize: 28 }}>Cảm ơn quý khách!</h1>
          <p>Phiên ăn tại bàn đã kết thúc. Hẹn gặp lại bạn lần sau.</p>
          {session && (
            <div className="k-kv">
              <div>
                <span>Bàn</span>
                <b>{placeOf(session).replace(/^Bàn /, '') || '—'}</b>
              </div>
              {session.orderCount > 0 && (
                <div>
                  <span>Số đơn</span>
                  <b>{session.orderCount}</b>
                </div>
              )}
              {session.total > 0 && (
                <div>
                  <span>Tiền món</span>
                  <b>{money(session.total)}</b>
                </div>
              )}
            </div>
          )}
        </div>
        <button type="button" className="k-btn" onClick={() => navigate('/review')}>
          Đánh giá trải nghiệm
        </button>
        <button type="button" className="k-btn outline" onClick={() => { leave(); navigate('/scan'); }}>
          Thoát
        </button>
      </div>
    </div>
  );
}

export default function CustomerLayout() {
  const { ended } = useGuest();
  const { pathname } = useLocation();
  const [toast, setToast] = useState(null);
  const timer = useRef();

  const notify = useCallback((text, tone = 'ok') => {
    clearTimeout(timer.current);
    setToast({ text, tone });
    timer.current = setTimeout(() => setToast(null), 2800);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  if (ended) return <SessionEnded />;

  return (
    <div className="k-app with-tabs">
      <CustHeader action={pathname !== '/support'} />
      <ConnectionBanner />
      <Outlet context={{ notify }} />
      {toast && (
        <div role="status" className={`k-toast ${toast.tone}`}>
          {toast.tone === 'ok' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
          {toast.text}
        </div>
      )}
      <TabBar />
    </div>
  );
}
