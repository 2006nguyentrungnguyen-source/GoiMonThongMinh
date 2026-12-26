import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { PageLoading } from './components/ui';
import RequireAuth from './guards/RequireAuth';
import RequireGuest, { NoSession } from './guards/RequireGuest';
import StaffLayout from './layouts/StaffLayout';
import CustomerLayout from './layouts/CustomerLayout';
import { ROLES } from './constants';

const { ADMIN, WAITER, KITCHEN, CASHIER } = ROLES;
const L = (f) => lazy(f);

const Login = L(() => import('./pages/auth/Login'));
const Forbidden = L(() => import('./pages/auth/Forbidden'));
const NotFound = L(() => import('./pages/auth/NotFound'));
const Profile = L(() => import('./pages/auth/Profile'));

const ScanEntry = L(() => import('./pages/customer/ScanEntry'));
const MenuPage = L(() => import('./pages/customer/MenuPage'));
const CartPage = L(() => import('./pages/customer/CartPage'));
const MyOrders = L(() => import('./pages/customer/MyOrders'));
const ReviewPage = L(() => import('./pages/customer/ReviewPage'));
const SupportPage = L(() => import('./pages/customer/SupportPage'));

const WaiterBoard = L(() => import('./pages/waiter/WaiterBoard'));
const WaiterOrders = L(() => import('./pages/waiter/WaiterOrders'));
const WaiterRequests = L(() => import('./pages/waiter/WaiterRequests'));
const PlaceOrder = L(() => import('./pages/waiter/PlaceOrder'));

const KitchenBoard = L(() => import('./pages/kitchen/KitchenBoard'));
const Availability = L(() => import('./pages/kitchen/Availability'));

const CashierHome = L(() => import('./pages/cashier/CashierHome'));
const Checkout = L(() => import('./pages/cashier/Checkout'));
const CashierShift = L(() => import('./pages/cashier/Shift'));
const InvoiceHistory = L(() => import('./pages/cashier/InvoiceHistory'));

const TakeawayList = L(() => import('./pages/shared/TakeawayList'));
const TakeawayNew = L(() => import('./pages/shared/TakeawayNew'));

const Settings = L(() => import('./pages/manager/Settings'));
const Dashboard = L(() => import('./pages/manager/Dashboard'));
const Forecast = L(() => import('./pages/manager/Forecast'));
const Categories = L(() => import('./pages/manager/Categories'));
const MenuItems = L(() => import('./pages/manager/MenuItems'));
const Tables = L(() => import('./pages/manager/Tables'));
const Promotions = L(() => import('./pages/manager/Promotions'));
const Staff = L(() => import('./pages/manager/Staff'));
const Customers = L(() => import('./pages/manager/Customers'));
const Reviews = L(() => import('./pages/manager/Reviews'));
const ActivityLogs = L(() => import('./pages/manager/ActivityLogs'));
const ManagerOrders = L(() => import('./pages/manager/Orders'));
const CancelReport = L(() => import('./pages/manager/CancelReport'));
const Shifts = L(() => import('./pages/manager/Shifts'));

export default function App() {
  return (
    <Suspense fallback={<PageLoading />}>
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/login" element={<Login />} />
        <Route path="/403" element={<Forbidden />} />

        {/* ===== Khách ===== */}
        <Route path="/scan" element={<NoSession />} />
        <Route path="/t/:qrToken" element={<ScanEntry />} />
        <Route element={<RequireGuest />}>
          <Route path="/review" element={<ReviewPage />} />
          <Route element={<CustomerLayout />}>
            <Route path="/menu" element={<MenuPage />} />
            <Route path="/cart" element={<CartPage />} />
            <Route path="/orders" element={<MyOrders />} />
            <Route path="/support" element={<SupportPage />} />
          </Route>
        </Route>

        {/* ===== Nhân viên ===== */}
        <Route element={<RequireAuth />}>
          <Route element={<StaffLayout />}>
            <Route path="/profile" element={<Profile />} />
            <Route element={<RequireAuth roles={[ADMIN, WAITER]} />}>
              <Route path="/waiter" element={<WaiterBoard />} />
              <Route path="/waiter/orders" element={<WaiterOrders />} />
              <Route path="/waiter/requests" element={<WaiterRequests />} />
              <Route path="/waiter/order-for/:sessionId" element={<PlaceOrder />} />
              <Route path="/waiter/takeaway" element={<TakeawayList />} />
              <Route path="/waiter/takeaway/new" element={<TakeawayNew />} />
              <Route path="/waiter/takeaway/:id" element={<TakeawayNew />} />
            </Route>
            <Route element={<RequireAuth roles={[ADMIN, KITCHEN]} />}>
              <Route path="/kitchen" element={<KitchenBoard />} />
              <Route path="/kitchen/availability" element={<Availability />} />
            </Route>
            <Route element={<RequireAuth roles={[ADMIN, CASHIER]} />}>
              <Route path="/cashier" element={<CashierHome />} />
              <Route path="/cashier/shift" element={<CashierShift />} />
              <Route path="/cashier/history" element={<InvoiceHistory />} />
              <Route path="/cashier/takeaway" element={<TakeawayList />} />
              <Route path="/cashier/takeaway/new" element={<TakeawayNew />} />
              <Route path="/cashier/takeaway/:id" element={<TakeawayNew />} />
              <Route path="/cashier/:sessionId" element={<Checkout />} />
            </Route>
            <Route element={<RequireAuth roles={[ADMIN]} />}>
              <Route path="/manager" element={<Dashboard />} />
              <Route path="/manager/forecast" element={<Forecast />} />
              <Route path="/manager/categories" element={<Categories />} />
              <Route path="/manager/menu" element={<MenuItems />} />
              <Route path="/manager/tables" element={<Tables />} />
              <Route path="/manager/promotions" element={<Promotions />} />
              <Route path="/manager/staff" element={<Staff />} />
              <Route path="/manager/customers" element={<Customers />} />
              <Route path="/manager/reviews" element={<Reviews />} />
              <Route path="/manager/logs" element={<ActivityLogs />} />
              <Route path="/manager/orders" element={<ManagerOrders />} />
              <Route path="/manager/settings" element={<Settings />} />
              <Route path="/manager/cancellations" element={<CancelReport />} />
              <Route path="/manager/shifts" element={<Shifts />} />
            </Route>
          </Route>
        </Route>

        <Route path="/home" element={<Navigate to="/login" replace />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
