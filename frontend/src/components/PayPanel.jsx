import { useState } from 'react';
import { QrCode, Banknote, Printer } from 'lucide-react';
import { paymentApi } from '../api';
import { useToast } from '../store/ToastContext';
import { money } from '../utils/format';

export const METHODS = [
  { value: 'VIETQR', label: 'Chuyển khoản', icon: QrCode },
  { value: 'CASH', label: 'Tiền mặt', icon: Banknote },
];

/** Gợi ý tiền khách đưa: đúng số tiền và các mệnh giá tròn lớn hơn */
function quickCash(amount) {
  const out = [amount];
  [50000, 100000, 200000, 500000].forEach((step) => out.push(Math.ceil(amount / step) * step));
  return [...new Set(out)].filter((v) => v >= amount).sort((a, b) => a - b).slice(0, 4);
}

/**
 * Thu tiền: thu ngân in hóa đơn (có mã QR chuyển khoản) đưa khách.
 * Khách quét mã chuyển khoản hoặc đưa tiền mặt -> thu ngân bấm đúng nút để ghi nhận, tiền mặt thì tính tiền thối.
 */
export default function PayPanel({ sessionId, amount, splitLabel, promoCode, disabled, onPaid, onPrint }) {
  const toast = useToast();
  const [paidBy, setPaidBy] = useState('');
  const [given, setGiven] = useState('');
  const [typing, setTyping] = useState(false);
  const [busy, setBusy] = useState('');
  const [bill, setBill] = useState(null); // hóa đơn đã in, chờ khách trả

  const create = (method) => paymentApi.create({ sessionId: Number(sessionId), method, amount, splitLabel, ...(promoCode !== undefined ? { promoCode } : {}) });
  const sameBill = bill && bill.amount === amount && (bill.splitLabel || '') === (splitLabel || '');

  const printBill = async () => {
    setBusy('print');
    try {
      const p = sameBill ? bill : await create('VIETQR');
      setBill(p);
      onPrint?.(p);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy('');
    }
  };

  const confirm = async () => {
    setBusy('confirm');
    try {
      // dùng lại hóa đơn đã in (cùng mã HĐ với nội dung chuyển khoản trên bill), nếu chưa in thì tạo mới
      const id = sameBill ? bill.id : (await create(paidBy)).id;
      const res = await paymentApi.confirm(id, { method: paidBy });
      toast.success(`Đã thu ${money(res.payment.amount)} · ${res.payment.code}`);
      setGiven('');
      setPaidBy('');
      setBill(null);
      onPaid?.(res);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy('');
    }
  };

  const g = Number(String(given).replace(/\D/g, '')) || 0;
  const short = paidBy === 'CASH' && g > 0 && g < amount;
  const change = Math.max(0, g - (amount || 0));
  const off = disabled || !(amount > 0);

  return (
    <>
      <div className="c-change" style={{ background: 'var(--surface-100)' }}>
        <span>Cần thu</span>
        <b style={{ color: 'var(--brand)', fontSize: 22 }}>{money(amount || 0)}</b>
      </div>

      <button type="button" className="c-btn primary tall" disabled={off || busy === 'print'} onClick={printBill}>
        <Printer size={16} /> {sameBill ? `In lại hóa đơn ${bill.code}` : 'In hóa đơn cho khách'}
      </button>
      <span style={{ fontSize: 13, color: 'var(--ink-muted)', textAlign: 'center' }}>Hóa đơn có mã QR: khách quét để chuyển khoản, hoặc trả tiền mặt.</span>

      <h3 style={{ marginTop: 4 }}>Khách đã trả bằng</h3>
      <div className="c-methods">
        {METHODS.map((m) => (
          <button key={m.value} type="button" className={`c-method ${paidBy === m.value ? 'on' : ''}`} disabled={off} onClick={() => setPaidBy(m.value)}>
            <m.icon size={18} /> {m.label}
          </button>
        ))}
      </div>

      {paidBy === 'VIETQR' && (
        <span className="c-qr-note">
          Kiểm tra tài khoản đã nhận <b>{money(amount || 0)}</b>
          {sameBill ? (
            <>
              {' '}
              · nội dung <code>BENQUE {bill.code}</code>
            </>
          ) : null}
        </span>
      )}

      {paidBy === 'CASH' && (
        <>
          <label className="c-field">
            Khách đưa
            <input
              className="c-input big"
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              autoFocus
              value={typing ? given : given ? g.toLocaleString('vi-VN') : ''}
              onFocus={() => setTyping(true)}
              onBlur={() => setTyping(false)}
              onChange={(e) => setGiven(e.target.value.replace(/\D/g, '').slice(0, 12))}
            />
          </label>
          <div className="c-chips">
            {quickCash(amount || 0).map((v) => (
              <button key={v} type="button" className="c-chip sm" onClick={() => setGiven(String(v))}>
                {money(v)}
              </button>
            ))}
          </div>
          <div className={`c-change ${short ? 'short' : ''}`}>
            <span>{short ? 'Còn thiếu' : 'Tiền thối'}</span>
            <b>{money(short ? amount - g : change)}</b>
          </div>
        </>
      )}

      {paidBy && (
        <div className="c-row">
          <button type="button" className="c-btn tall" onClick={() => { setPaidBy(''); setGiven(''); }}>
            Hủy
          </button>
          <button type="button" className="c-btn green tall" style={{ flex: 1 }} disabled={off || short || busy === 'confirm'} onClick={confirm}>
            {busy === 'confirm'
              ? 'Đang ghi nhận...'
              : paidBy === 'VIETQR'
                ? `✓ Đã nhận chuyển khoản ${money(amount || 0)}`
                : `✓ Đã nhận tiền mặt${change > 0 && !short ? ` · thối ${money(change)}` : ''}`}
          </button>
        </div>
      )}
    </>
  );
}