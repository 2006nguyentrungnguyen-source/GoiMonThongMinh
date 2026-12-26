import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, LayoutGrid, ChefHat, Wallet, UtensilsCrossed, QrCode, TicketPercent, Clock, Settings as SettingsIcon,
  Users, ScrollText, UserCog, ClipboardList, BellRing, Ban, Receipt, Menu as MenuIcon, LogOut, Moon, Sun, Volume2, VolumeX, ShoppingBag, ReceiptText,
} from 'lucide-react';
import { useAuth } from '../store/AuthContext';
import { useTheme } from '../store/ThemeContext';
import { useSettings } from '../hooks/useSettings';
import { StaffNotifyProvider, useStaffNotify } from '../store/StaffNotifyContext';
import { ROLE_LABEL } from '../constants';
import { initials } from '../utils/format';
import { Button } from '../components/ui';
import ConnectionBanner from '../components/ConnectionBanner';
import ConnectionDot from '../components/ConnectionDot';

const NAV_ADMIN = [
  { section: 'Tổng quan', items: [
    { to: '/manager', label: 'Dashboard & báo cáo', icon: LayoutDashboard, match: ['/manager', '/manager/forecast', '/manager/cancellations'] },
  ] },
  { section: 'Thực đơn', items: [
    { to: '/manager/menu', label: 'Món ăn & danh mục', icon: UtensilsCrossed, match: ['/manager/menu', '/manager/categories'] },
    { to: '/manager/promotions', label: 'Khuyến mãi', icon: TicketPercent },
  ] },
  { section: 'Vận hành', items: [
    { to: '/manager/orders', label: 'Đơn hàng', icon: ReceiptText },
    { to: '/manager/tables', label: 'Bàn, khu vực & QR', icon: QrCode },
    { to: '/manager/shifts', label: 'Ca làm việc', icon: Clock },
  ] },
  { section: 'Khách hàng', items: [
    { to: '/manager/customers', label: 'Khách hàng & đánh giá', icon: Users, match: ['/manager/customers', '/manager/reviews'] },
  ] },
  { section: 'Hệ thống', items: [
    { to: '/manager/staff', label: 'Nhân viên', icon: UserCog },
    { to: '/manager/settings', label: 'Cài đặt', icon: SettingsIcon },
    { to: '/manager/logs', label: 'Nhật ký hoạt động', icon: ScrollText },
  ] },
];

const NAV = [
  { section: 'Phục vụ', roles: ['ADMIN', 'WAITER'], items: [
    { to: '/waiter', label: 'Sơ đồ bàn', icon: LayoutGrid, end: true },
    { to: '/waiter/orders', label: 'Đơn hàng', icon: ClipboardList, badge: 'pendingOrders' },
    { to: '/waiter/requests', label: 'Yêu cầu của khách', icon: BellRing, badge: 'pendingRequests' },
    { to: '/waiter/takeaway', label: 'Đơn mang về', icon: ShoppingBag, roles: ['WAITER'] },
  ] },
  { section: 'Bếp', roles: ['ADMIN', 'KITCHEN'], items: [
    { to: '/kitchen', label: 'Màn hình bếp', icon: ChefHat, end: true },
    { to: '/kitchen/availability', label: 'Báo hết món', icon: Ban },
  ] },
  { section: 'Thu ngân', roles: ['ADMIN', 'CASHIER'], items: [
    { to: '/cashier', label: 'Thanh toán tại bàn', icon: Wallet, end: true },
    { to: '/cashier/takeaway', label: 'Đơn mang về', icon: ShoppingBag },
    { to: '/cashier/history', label: 'Lịch sử hóa đơn', icon: Receipt },
    { to: '/cashier/shift', label: 'Ca làm việc', icon: Clock, roles: ['CASHIER'] },
  ] },
];

function Shell() {
  const { user, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const notify = useStaffNotify();
  const settings = useSettings();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  const { pathname } = useLocation();
  // quản lý thấy thêm các mục Phục vụ, Bếp, Thu ngân để làm thay nhân viên
  const sections = user.role === 'ADMIN' ? [...NAV_ADMIN, ...NAV.filter((s) => s.roles.includes('ADMIN'))] : NAV.filter((s) => s.roles.includes(user.role));
  const isActive = (it) =>
    it.match ? it.match.some((p) => pathname === p || (p !== '/manager' && pathname.startsWith(`${p}/`))) : null;

  return (
    <div className="shell">
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <img src="/logo.svg" alt="" width={34} height={34} style={{ flexShrink: 0 }} />
          <span style={{ overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', lineHeight: 1.15 }}>{settings.restaurantName}</span>
        </div>
        <nav className="nav" onClick={() => setOpen(false)}>
          {sections.map((s) => (
            <div key={s.section}>
              <div className="nav-section">{s.section}</div>
              {s.items.filter((it) => !it.roles || it.roles.includes(user.role)).map((it) => (
                <NavLink
                  key={it.to}
                  to={it.to}
                  end={it.end ?? it.to === '/manager'}
                  className={({ isActive: a }) => ((isActive(it) ?? a) ? 'active' : '')}
                >
                  <it.icon size={18} />
                  <span className="grow">{it.label}</span>
                  {it.badge && notify[it.badge] > 0 && <span className={`nav-badge ${it.tone || ''}`}>{notify[it.badge]}</span>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot row">
          <span className="avatar">{initials(user.fullName)}</span>
          <NavLink to="/profile" className="grow" style={{ color: 'inherit', textDecoration: 'none', minWidth: 0 }} title="Tài khoản của tôi">
            <div className="small bold" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.fullName}</div>
            <div className="xs muted">{ROLE_LABEL[user.role]}</div>
          </NavLink>
          <Button
            variant="ghost"
            icon={LogOut}
            title="Đăng xuất"
            onClick={async () => {
              await logout();
              navigate('/login');
            }}
          />
        </div>
      </aside>
      {open && <div className="modal-backdrop" style={{ zIndex: 40 }} onClick={() => setOpen(false)} />}
      <div className="main">
        <header className="topbar">
          <Button variant="ghost" icon={MenuIcon} className="menu-toggle" onClick={() => setOpen(true)} aria-label="Mở menu" />
          <div className="grow" />
          <ConnectionDot />
          <Button variant="ghost" icon={notify.muted ? VolumeX : Volume2} onClick={notify.toggleMute} title={notify.muted ? 'Bật âm thanh' : 'Tắt âm thanh'} />
          <Button variant="ghost" icon={theme === 'light' ? Moon : Sun} onClick={toggle} title="Đổi giao diện sáng/tối" />
        </header>
        <ConnectionBanner />
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export default function StaffLayout() {
  return (
    <StaffNotifyProvider>
      <Shell />
    </StaffNotifyProvider>
  );
}