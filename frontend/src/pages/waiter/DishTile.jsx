import { money } from '../../utils/format';

/** Thẻ món nhỏ: ảnh, tên, giá, nút + (dùng cho gọi món hộ và đơn mang về) */
export default function DishTile({ item, onAdd }) {
  return (
    <div className={`w-dish ${item.available ? '' : 'out'}`}>
      <div className="img">
        <img src={item.imageUrl} alt="" loading="lazy" />
      </div>
      <b>{item.name}</b>
      <span className="f">
        {money(item.price)}
        {item.available ? (
          <button type="button" className="w-plus" aria-label={`Thêm ${item.name}`} onClick={() => onAdd(item)}>
            +
          </button>
        ) : (
          <span className="w-pill red" style={{ fontSize: 11 }}>
            Hết món
          </span>
        )}
      </span>
    </div>
  );
}
