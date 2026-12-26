const AUTH_KEY = 'sm_auth';
const SESSION_KEY = 'sm_guest_session';

// Đăng nhập nhân viên lưu theo từng tab (sessionStorage): mỗi tab đăng nhập một tài khoản riêng
// (VD: tab bếp, tab phục vụ, tab thu ngân cùng mở trên một trình duyệt), tải lại trang vẫn giữ đăng nhập.
localStorage.removeItem(AUTH_KEY); // bỏ kiểu lưu cũ dùng chung mọi tab
export const authStorage = {
  get: () => {
    try {
      return JSON.parse(sessionStorage.getItem(AUTH_KEY) || 'null');
    } catch {
      return null;
    }
  },
  set: (v) => sessionStorage.setItem(AUTH_KEY, JSON.stringify(v)),
  clear: () => sessionStorage.removeItem(AUTH_KEY),
};

/** Phiên ăn của khách (mỗi tab dùng sessionStorage để mô phỏng nhiều khách trên 1 máy). */
export const guestStorage = {
  get: () => {
    try {
      return JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
    } catch {
      return null;
    }
  },
  set: (v) => sessionStorage.setItem(SESSION_KEY, JSON.stringify(v)),
  clear: () => sessionStorage.removeItem(SESSION_KEY),
};

export function decodeJwt(token) {
  try {
    const p = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(decodeURIComponent(escape(atob(p))));
  } catch {
    return null;
  }
}

export function isTokenExpired(token, skewSec = 10) {
  const p = decodeJwt(token);
  return !p || !p.exp || p.exp * 1000 < Date.now() + skewSec * 1000;
}
