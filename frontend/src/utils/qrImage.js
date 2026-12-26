import { useEffect, useState } from 'react';

/**
 * Ảnh mã QR nhận tiền do quản lý tải lên (VD: QR từ ứng dụng ngân hàng).
 * Có ảnh này thì màn thanh toán và hóa đơn dùng ảnh thay cho mã VietQR tự tạo.
 * Ảnh gốc lưu ở backend (PUT /settings, trường qrImage); trình duyệt giữ một bản tạm (localStorage).
 */
const KEY = 'sm_custom_qr';
const listeners = new Set();

export function getQrImage() {
  try {
    return localStorage.getItem(KEY) || '';
  } catch {
    return '';
  }
}

export function setQrImage(dataUrl) {
  try {
    if (dataUrl) localStorage.setItem(KEY, dataUrl);
    else localStorage.removeItem(KEY);
  } catch {
    throw new Error('Trình duyệt không lưu được ảnh. Hãy thử ảnh nhỏ hơn.');
  }
  listeners.forEach((fn) => fn(dataUrl || ''));
}

/** Đọc file ảnh, thu nhỏ còn tối đa 800px và nén JPEG để lưu gọn (MySQL mặc định chỉ nhận gói dữ liệu ~1MB) */
export function readQrFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\/(png|jpeg|webp)$/.test(file.type)) return reject(new Error('Ảnh phải là PNG, JPG hoặc WEBP'));
    if (file.size > 5 * 1024 * 1024) return reject(new Error('Ảnh tối đa 5MB'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không đọc được ảnh'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Không đọc được ảnh'));
      img.onload = () => {
        const scale = Math.min(1, 800 / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        let out = canvas.toDataURL('image/jpeg', 0.92);
        if (out.length > 850 * 1024) out = canvas.toDataURL('image/jpeg', 0.8);
        resolve(out);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/** Hook: ảnh QR hiện tại, tự cập nhật khi quản lý đổi ảnh (kể cả ở tab khác) */
export function useQrImage() {
  const [src, setSrc] = useState(getQrImage);
  useEffect(() => {
    listeners.add(setSrc);
    const onStorage = (e) => e.key === KEY && setSrc(e.newValue || '');
    window.addEventListener('storage', onStorage);
    return () => {
      listeners.delete(setSrc);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  return src;
}