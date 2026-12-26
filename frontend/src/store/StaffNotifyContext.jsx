import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { orderApi, requestApi } from '../api';
import { useRealtime } from '../hooks/useRealtime';
import { useAuth } from './AuthContext';
import { useSettings } from '../hooks/useSettings';
import { useToast } from './ToastContext';
import { playDing, vibrate } from '../utils/sound';
import { REQUEST_TYPE } from '../constants';

const Ctx = createContext({ pendingOrders: 0, pendingRequests: 0, refresh: () => {} });

/** Huy hiệu + âm thanh thông báo cho nhân viên, cập nhật theo WebSocket */
export function StaffNotifyProvider({ children }) {
  const { user } = useAuth();
  const toast = useToast();
  const settings = useSettings();
  const [counts, setCounts] = useState({ pendingOrders: 0, pendingRequests: 0, kitchenQueue: 0 });
  const [muted, setMuted] = useState(() => localStorage.getItem('sm_muted') === '1');
  const role = user?.role;

  const refresh = useCallback(async () => {
    try {
      const [orders, reqs] = await Promise.all([orderApi.list({ status: 'PENDING' }), requestApi.list({ status: 'PENDING' })]);
      setCounts((c) => ({ ...c, pendingOrders: orders.length, pendingRequests: reqs.length }));
    } catch {
      /* bỏ qua */
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    const n = counts.pendingOrders + counts.pendingRequests;
    document.title = `${n && role !== 'KITCHEN' ? `(${n}) ` : ''}${settings.restaurantName || 'Bến Quê'}`;
  }, [counts, role, settings.restaurantName]);

  const ding = (times) => {
    if (!muted) playDing(times);
    vibrate();
  };

  useRealtime({
    'order.created': (o) => {
      refresh();
      if (o.status === 'PENDING' && ['WAITER', 'ADMIN'].includes(role)) {
        ding(2);
        toast.info(`Đơn mới ${o.code} – bàn ${o.tableName}`);
      }
      // đơn khách gửi thẳng xuống bếp
      if (o.status === 'CONFIRMED' && role === 'KITCHEN') {
        ding(1);
        toast.info(`Có món mới cần làm – ${o.orderType === 'TAKEAWAY' ? 'mang về' : `bàn ${o.tableName}`}`);
      }
      if (o.status === 'CONFIRMED' && !o.createdBy && ['WAITER', 'ADMIN'].includes(role)) toast.info(`Bàn ${o.tableName} gửi đơn ${o.code} xuống bếp`);
    },
    'order.updated': (o) => {
      refresh();
      if (o.status === 'CONFIRMED' && role === 'KITCHEN') {
        ding(1);
        toast.info(`Có món mới cần làm – bàn ${o.tableName}`);
      }
    },
    'request.created': (r) => {
      refresh();
      if (['WAITER', 'ADMIN', 'CASHIER'].includes(role)) {
        if (role === 'CASHIER' && r.type !== 'PAYMENT') return;
        ding(3);
        toast.info(`Bàn ${r.tableName}: ${REQUEST_TYPE[r.type]}`);
      }
    },
    'request.resolved': refresh,
    'order_item.updated': (it) => {
      if (it.status === 'CANCELLED' && it.byRole === 'KITCHEN' && ['WAITER', 'ADMIN'].includes(role)) {
        ding(2);
        toast.info(`Bếp hủy ${it.quantity} × ${it.name} (${it.orderType === 'TAKEAWAY' ? 'mang về' : `bàn ${it.tableName}`}): ${it.reason}. Báo cho khách.`);
      }
      if (it.status === 'READY' && ['WAITER', 'ADMIN'].includes(role)) {
        ding(1);
        toast.success(`${it.name} (bàn ${it.tableName}) đã xong, mang ra cho khách`);
      }
    },
    'connection.open': refresh,
  });

  const toggleMute = () =>
    setMuted((m) => {
      localStorage.setItem('sm_muted', m ? '0' : '1');
      return !m;
    });

  return <Ctx.Provider value={{ ...counts, refresh, muted, toggleMute }}>{children}</Ctx.Provider>;
}

export const useStaffNotify = () => useContext(Ctx);