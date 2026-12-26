import { money, dateTime } from '../utils/format';
import { PAYMENT_METHOD } from '../constants';
import { useSettings } from '../hooks/useSettings';
import { useQrImage } from '../utils/qrImage';

const n = (v) => Number(v || 0).toLocaleString('vi-VN');

/**
 * Hóa đơn / phiếu thanh toán khổ 80mm (theo thiết kế "Hóa đơn in").
 * Giao dịch chưa thu (PENDING) in thành "PHIẾU THANH TOÁN" kèm ảnh mã QR để khách chuyển khoản.
 */
export default function Invoice({ invoice, reprint = false, cashierName }) {
  const st = useSettings();
  const qrImage = useQrImage();
  if (!invoice) return null;
  const r = invoice.restaurant || { name: st.restaurantName, address: st.address, phone: st.phone };
  const unpaid = invoice.status === 'PENDING';
  const refunded = invoice.status === 'REFUNDED';
  const qr = invoice.vietqr || { accountNo: st.accountNo, accountName: st.accountName, addInfo: `BENQUE ${invoice.code}` };
  const takeaway = invoice.orderType === 'TAKEAWAY';
  const place = takeaway ? `Mang về: ${invoice.pickupCode || invoice.tableName}` : `Bàn: ${invoice.tableName}`;

  return (
    <div className="receipt">
      <div className="ctr">
        <b className="name">{(r.name || 'Nhà hàng').toUpperCase()}</b>
        {r.address && <span>{r.address}</span>}
        {r.phone && <span>ĐT: {r.phone}</span>}
      </div>
      <div className="dash" />
      <div className="ctr">
        <b className="title">{unpaid ? 'HÓA ĐƠN TẠM TÍNH' : 'HÓA ĐƠN THANH TOÁN'}</b>
        <span>
          {invoice.code} · {dateTime(invoice.paidAt || invoice.createdAt)}
        </span>
      </div>
      {reprint && <div className="stamp">BẢN IN LẠI</div>}
      {refunded && <div className="stamp red">ĐÃ HỦY / HOÀN TIỀN</div>}
      <div className="lr">
        <span>{place}</span>
        {cashierName && <span>Thu ngân: {cashierName}</span>}
      </div>
      <div>
        Khách: {invoice.customerName}
        {invoice.phone ? ` · ${invoice.phone}` : ''}
      </div>
      {invoice.splitLabel && <div>Phần thanh toán: {invoice.splitLabel}</div>}
      <div className="dash" />
      <div className="items">
        <b>Món</b>
        <b className="c">SL</b>
        <b className="r">T.Tiền</b>
        {invoice.items.map((it, i) => (
          <span key={i} style={{ display: 'contents' }}>
            <span>{it.name}</span>
            <span className="c">{it.quantity}</span>
            <span className="r">{n(it.quantity * it.price)}</span>
          </span>
        ))}
      </div>
      <div className="dash" />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <div className="lr">
          <span>Tạm tính</span>
          <span>{n(invoice.subtotal)}</span>
        </div>
        {invoice.discount > 0 && (
          <div className="lr">
            <span>Khuyến mãi{invoice.promoCode ? ` (${invoice.promoCode})` : ''}</span>
            <span>−{n(invoice.discount)}</span>
          </div>
        )}
        {invoice.serviceFee > 0 && (
          <div className="lr">
            <span>Phí phục vụ</span>
            <span>{n(invoice.serviceFee)}</span>
          </div>
        )}
        {invoice.vat > 0 && (
          <div className="lr">
            <span>VAT</span>
            <span>{n(invoice.vat)}</span>
          </div>
        )}
        <div className="lr grand">
          <span>TỔNG CỘNG</span>
          <span>{money(invoice.total)}</span>
        </div>
        <div className="lr">
          <span>{unpaid ? 'Cần thanh toán' : `${PAYMENT_METHOD[invoice.method] || invoice.method}${invoice.amount !== invoice.total ? ' – lần này' : ''}`}</span>
          <span>{n(invoice.amount)}</span>
        </div>
        {refunded && invoice.refundReason && (
          <div className="lr">
            <span>Lý do hủy</span>
            <span style={{ textAlign: 'right' }}>{invoice.refundReason}</span>
          </div>
        )}
      </div>
      {!refunded && (
        <>
          <div className="dash" />
          <div className="ctr">
            <b>{unpaid ? 'Trả tiền mặt tại quầy hoặc quét mã chuyển khoản' : 'Mã QR chuyển khoản của nhà hàng'}</b>
            {qrImage && <img className="qr" src={qrImage} alt="Mã QR nhận tiền" />}
            {(qr.accountNo || qr.accountName) && (
              <span>
                STK {qr.accountNo} · {qr.accountName}
              </span>
            )}
            {unpaid && (
              <>
                <span>
                  Số tiền: <b>{money(invoice.amount)}</b>
                </span>
                <span>Nội dung: {qr.addInfo}</span>
              </>
            )}
          </div>
        </>
      )}
      <div className="dash" />
      <div className="ctr">
        <b>Cảm ơn quý khách – hẹn gặp lại!</b>
      </div>
    </div>
  );
}