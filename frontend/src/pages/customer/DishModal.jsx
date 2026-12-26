import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { publicApi } from '../../api';
import { money } from '../../utils/format';
import { Sheet, TAGS as K_TAGS } from './parts';

/** Nhãn món dùng ở các trang khác: mã -> [chữ, tone của Badge] */
export const TAGS = { signature: ['Đặc biệt', 'brand'], spicy: ['Cay', 'danger'], healthy: ['Chay', 'success'] };

export default function DishModal({ item, onClose, onAdd, onPick, onQuickAdd, categoryName, isBest }) {
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const [together, setTogether] = useState([]);

  useEffect(() => {
    setQty(1);
    setNote('');
    setTogether([]);
    if (item) publicApi.together([item.id], 3).then((r) => setTogether(r.slice(0, 3))).catch(() => {});
  }, [item]);

  if (!item) return null;
  return (
    <Sheet open={!!item} onClose={onClose} bare label={item.name}>
      <div className="k-dm-hero">
        <img src={item.imageUrl} alt="" />
        <button type="button" className="k-dm-close" aria-label="Đóng" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      <div className="k-dm-body">
        <div className="k-dm-title">
          <h2>{item.name}</h2>
          <span>{money(item.price)}</span>
        </div>
        {item.description && <p className="k-dm-desc">{item.description}</p>}
        {item.ingredients?.length > 0 && <p className="k-dm-desc">Thành phần: {item.ingredients.join(', ')}</p>}
        <div className="k-tags">
          {isBest && <span className="k-pill brand">Bán chạy</span>}
          {item.tags?.map((t) => K_TAGS[t] && <span key={t} className={`k-pill ${K_TAGS[t][1]}`}>{K_TAGS[t][0]}</span>)}
          {categoryName && <span className="k-pill yellow">{categoryName}</span>}
          {!item.available && <span className="k-pill red">Hết món</span>}
        </div>
        <label className="k-field">
          Ghi chú cho bếp
          <textarea className="k-textarea" rows={2} maxLength={200} placeholder="VD: ít hành, không rau mùi..." value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        {together.length > 0 && (
          <>
            <div className="k-dm-sub">Hay gọi cùng</div>
            <div className="k-combo">
              {together.map((c) => (
                <div key={c.id} className="k-combo-card">
                  <button type="button" className="img" aria-label={`Xem ${c.name}`} onClick={() => onPick(c)}>
                    <img src={c.imageUrl} alt="" />
                  </button>
                  <span className="n">{c.name}</span>
                  <span className="f">
                    {money(c.price)}
                    <button type="button" aria-label={`Thêm ${c.name}`} onClick={() => onQuickAdd?.(c)}>
                      +
                    </button>
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
        <div className="k-dm-foot">
          <div className="k-stepper lg">
            <button type="button" aria-label="Giảm" onClick={() => setQty((q) => Math.max(1, q - 1))}>
              −
            </button>
            <span>{qty}</span>
            <button type="button" aria-label="Tăng" onClick={() => setQty((q) => Math.min(50, q + 1))}>
              +
            </button>
          </div>
          <button type="button" className="k-btn" disabled={!item.available} onClick={() => onAdd(item, qty, note)}>
            {item.available ? `Thêm vào giỏ · ${money(item.price * qty)}` : 'Đã hết món'}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
