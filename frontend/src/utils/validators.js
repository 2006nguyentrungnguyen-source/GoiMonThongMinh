export const isStrongPassword = (v) => typeof v === 'string' && v.length >= 6 && /^[A-Z]/.test(v) && /\d/.test(v) && /[^A-Za-z0-9]/.test(v);

export const rules = {
  required: (msg = 'Không được để trống') => (v) =>
    v === undefined || v === null || String(v).trim() === '' ? msg : null,
  minLen: (n, msg) => (v) => (v && String(v).trim().length < n ? msg || `Tối thiểu ${n} ký tự` : null),
  maxLen: (n, msg) => (v) => (v && String(v).length > n ? msg || `Tối đa ${n} ký tự` : null),
  phoneVN: (msg = 'Số điện thoại không hợp lệ (VD: 0912345678)') => (v) =>
    v && !/^(0|\+84)(3|5|7|8|9)\d{8}$/.test(String(v).replace(/\s/g, '')) ? msg : null,
  email: (msg = 'Email không hợp lệ') => (v) => (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? msg : null),
  min: (n, msg) => (v) => (v !== '' && v !== null && Number(v) < n ? msg || `Giá trị tối thiểu ${n}` : null),
  max: (n, msg) => (v) => (v !== '' && v !== null && Number(v) > n ? msg || `Giá trị tối đa ${n}` : null),
  integer: (msg = 'Phải là số nguyên') => (v) => (v !== '' && v != null && !Number.isInteger(Number(v)) ? msg : null),
  pattern: (re, msg) => (v) => (v && !re.test(v) ? msg : null),
  // tên đăng nhập: nhập tùy ý, tối đa 50 ký tự
  username: () => (v) => (v && String(v).trim().length > 50 ? 'Tối đa 50 ký tự' : null),
  // mật khẩu: chữ cái đầu viết hoa, >= 6 ký tự, có số, có ký tự đặc biệt
  password: () => (v) => (v && !isStrongPassword(v) ? 'Mật khẩu viết hoa chữ cái đầu, tối thiểu 6 ký tự, có số và ký tự đặc biệt (VD: Smart@1)' : null),
};

export function validate(values, schema) {
  const errors = {};
  for (const [field, fns] of Object.entries(schema)) {
    for (const fn of fns) {
      const msg = fn(values[field], values);
      if (msg) {
        errors[field] = msg;
        break;
      }
    }
  }
  return errors;
}
