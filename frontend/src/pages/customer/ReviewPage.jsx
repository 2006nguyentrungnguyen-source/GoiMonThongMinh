import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, ArrowLeft } from 'lucide-react';
import { publicApi } from '../../api';
import { useGuest } from '../../store/GuestContext';
import { useToast } from '../../store/ToastContext';
import { StarPicker } from './parts';

const ROWS = [
  ['foodRating', 'Chất lượng món ăn'],
  ['serviceRating', 'Thái độ phục vụ'],
  ['rating', 'Hài lòng chung'],
];

export default function ReviewPage() {
  const { ended, leave } = useGuest();
  const toast = useToast();
  const navigate = useNavigate();
  const [v, setV] = useState({ foodRating: 0, serviceRating: 0, rating: 0, comment: '' });
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);
  const [sending, setSending] = useState(false);

  const submit = async () => {
    if (!v.rating || !v.foodRating || !v.serviceRating) {
      setErr('Vui lòng chọn số sao cho cả 3 mục');
      return;
    }
    setErr('');
    setSending(true);
    try {
      await publicApi.review({ ...v, comment: v.comment.trim() });
      setDone(true);
    } catch (ex) {
      if (ex.code === 'ALREADY_REVIEWED') setDone(true);
      else toast.error(ex);
    } finally {
      setSending(false);
    }
  };

  if (done)
    return (
      <div className="k-app">
        <div className="k-body k-page-pad">
          <div className="k-done">
            <span className="k-done-icon">
              <CheckCircle2 size={38} />
            </span>
            <h1>Cảm ơn bạn đã đánh giá!</h1>
            <p>Ý kiến của bạn giúp nhà hàng phục vụ tốt hơn.</p>
            {v.rating > 0 && (
              <div style={{ display: 'flex', gap: 4, color: 'var(--saffron)', fontSize: 28 }} aria-label={`${v.rating} sao`}>
                {'★'.repeat(v.rating) + '☆'.repeat(5 - v.rating)}
              </div>
            )}
          </div>
          {!ended && (
            <button type="button" className="k-btn outline" onClick={() => navigate('/menu')}>
              Quay lại thực đơn
            </button>
          )}
          <button type="button" className="k-btn" onClick={() => { if (ended) { leave(); navigate('/scan'); } else navigate('/menu'); }}>
            Hoàn tất
          </button>
        </div>
      </div>
    );

  return (
    <div className="k-app">
      <div className="k-body k-page-pad">
        <button type="button" className="k-back" onClick={() => (ended ? navigate('/menu') : navigate(-1))}>
          <ArrowLeft size={18} /> Quay lại
        </button>
        <div>
          <h1 className="k-h1" style={{ fontSize: 24, marginBottom: 4 }}>
            Đánh giá trải nghiệm
          </h1>
          <p className="k-muted" style={{ margin: 0, fontSize: 15 }}>
            Ý kiến của bạn giúp nhà hàng phục vụ tốt hơn.
          </p>
        </div>
        <div className="k-card" style={{ gap: 12 }}>
          {ROWS.map(([k, label]) => (
            <div key={k} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>{label}</span>
              <StarPicker label={label} value={v[k]} onChange={(n) => setV((s) => ({ ...s, [k]: n }))} />
            </div>
          ))}
          <label className="k-field" style={{ fontSize: 14 }}>
            Góp ý thêm
            <textarea className="k-textarea" rows={3} maxLength={500} placeholder="Món bạn thích nhất, điều cần cải thiện..." value={v.comment} onChange={(e) => setV((s) => ({ ...s, comment: e.target.value }))} />
          </label>
          {err && <span className="k-err">{err}</span>}
        </div>
        <div style={{ flex: 1 }} />
        <button type="button" className="k-btn" disabled={sending} onClick={submit}>
          {sending ? 'Đang gửi...' : 'Gửi đánh giá'}
        </button>
      </div>
    </div>
  );
}
