import { useEffect, useState } from 'react';
import { settingsApi } from '../api';
import { config } from '../config';
import { setQrImage } from '../utils/qrImage';

const fallback = {
  restaurantName: config.restaurantName,
  address: config.restaurantAddress,
  phone: config.restaurantPhone,
  bankId: config.vietqr.bankId,
  accountNo: config.vietqr.accountNo,
  accountName: config.vietqr.accountName,
  serviceFeePercent: 0,
  vatPercent: 0,
  noFeeTakeaway: true,
};
let cached = null;
const listeners = new Set();

export function setSettingsCache(v) {
  cached = v;
  // ảnh QR lưu ở backend: đồng bộ về bộ nhớ tạm của trình duyệt để màn thanh toán/hóa đơn dùng
  if (v && 'qrImage' in v) {
    try {
      setQrImage(v.qrImage || null);
    } catch {
      /* bỏ qua nếu trình duyệt không lưu được */
    }
  }
  listeners.forEach((fn) => fn(v));
}

/** Cài đặt nhà hàng + tài khoản nhận tiền (dùng cho hóa đơn, mã QR) */
export function useSettings() {
  const [s, setS] = useState(cached || fallback);
  useEffect(() => {
    listeners.add(setS);
    if (!cached) settingsApi.get().then(setSettingsCache).catch(() => {});
    return () => listeners.delete(setS);
  }, []);
  return s;
}
