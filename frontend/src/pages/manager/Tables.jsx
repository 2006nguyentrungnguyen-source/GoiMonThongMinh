import { useRef, useState } from 'react';
import { QRCodeSVG, QRCodeCanvas } from 'qrcode.react';
import { Plus, Printer, RefreshCw, Download, CheckCircle2 } from 'lucide-react';
import { tableAdminApi as tableApi } from '../../api';
import { useAsync } from '../../hooks/useAsync';
import { useForm } from '../../hooks/useForm';
import { useToast } from '../../store/ToastContext';
import { rules } from '../../utils/validators';
import { config } from '../../config';
import { Button, ConfirmDialog, Input, Modal, PageHeader, PageLoading, ErrorState, Empty } from '../../components/ui';

export const tableUrl = (t) =>
  t.qrUrl ||
  (import.meta.env.VITE_ROUTER === 'hash' ? `${window.location.origin}${window.location.pathname}#/t/${t.qrToken}` : `${window.location.origin}/t/${t.qrToken}`);

const AREA_KEY = 'sm_extra_areas';
const readAreas = () => { try { return JSON.parse(localStorage.getItem(AREA_KEY)) || []; } catch { return []; } };

function TableForm({ initial, areas, defaultArea, nextCode, existing, onClose, onSaved }) {
  const f = useForm(initial ? { ...initial, seats: String(initial.seats) } : { name: nextCode, area: defaultArea, seats: '4' }, {
    name: [rules.required('Nhập mã bàn'), rules.pattern(/^[A-Za-z0-9]{2,6}$/, 'Mã bàn 2–6 ký tự, chỉ chữ và số (VD: B13)'), (v) => (existing.some((t) => t.id !== initial?.id && t.name.toUpperCase() === String(v).toUpperCase()) ? `Mã bàn ${String(v).toUpperCase()} đã tồn tại` : null)],
    area: [rules.required('Chọn khu vực')],
    seats: [rules.required(), rules.integer(), rules.min(1), rules.max(30)],
  });
  return (
    <Modal
      open
      title={initial ? `Sửa bàn ${initial.name}` : 'Thêm bàn'}
      onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button loading={f.submitting} onClick={f.submit(async (v) => { const b = { ...v, name: v.name.toUpperCase(), seats: Number(v.seats) }; const t = initial ? await tableApi.update(initial.id, b) : await tableApi.create(b); onSaved(t, b); })}>Lưu bàn</Button></>}
    >
      <div className="stack">
        <div className="grid-2">
          <Input label="Mã bàn" required {...f.bind('name')} onChange={(e) => f.set('name', e.target.value.toUpperCase())} error={f.errors.name} />
          <Input label="Số chỗ" required inputMode="numeric" {...f.bind('seats')} onChange={(e) => f.set('seats', e.target.value.replace(/\D/g, ''))} error={f.errors.seats} />
        </div>
        <div className="field">
          <label>Khu vực</label>
          <div className="chips" style={{ flexWrap: 'wrap' }}>
            {areas.map((a) => <button key={a} type="button" className={`chip chip-sm ${f.values.area === a ? 'active' : ''}`} onClick={() => f.set('area', a)}>{a}</button>)}
          </div>
          {f.errors.area && <span className="field-error">{f.errors.area}</span>}
        </div>
        {!initial && <span className="small muted">Mã QR riêng được tạo tự động sau khi lưu. In và dán lên bàn để khách quét.</span>}
      </div>
    </Modal>
  );
}

function QrCard({ t, size = 150 }) {
  return (
    <div className="qr-card">
      <div style={{ fontWeight: 800, fontSize: 13, letterSpacing: '.08em' }}>{config.restaurantName.toUpperCase()} · BÀN {t.name}</div>
      <QRCodeSVG value={tableUrl(t)} size={size} level="M" includeMargin style={{ margin: '8px auto' }} />
      <div style={{ fontSize: 13 }}>Quét để xem thực đơn &amp; gọi món</div>
      <code style={{ fontSize: 11, color: '#555' }}>/t/{t.qrToken}</code>
    </div>
  );
}

function QrDialog({ t, fresh, onClose, onRegen }) {
  const box = useRef(null);
  const download = () => {
    const canvas = box.current?.querySelector('canvas');
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `qr-ban-${t.name}.png`;
    a.click();
  };
  return (
    <Modal
      open
      title={`Mã QR · Bàn ${t.name}`}
      onClose={onClose}
      footer={<><Button variant="secondary" icon={Printer} onClick={() => window.print()}>In QR</Button><Button variant="secondary" icon={Download} onClick={download}>Tải PNG</Button><Button variant="secondary" className="btn-danger-soft" icon={RefreshCw} onClick={onRegen}>Tạo lại mã</Button></>}
    >
      <div className="stack" style={{ alignItems: 'center' }}>
        {fresh && <span className="badge badge-success"><CheckCircle2 size={14} /> Đã tạo mã mới – mã cũ không còn dùng được</span>}
        <div className="print-area" style={{ width: 300 }}><QrCard t={t} size={220} /></div>
        <div ref={box} hidden><QRCodeCanvas value={tableUrl(t)} size={600} level="M" includeMargin /></div>
      </div>
    </Modal>
  );
}

export default function Tables() {
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => tableApi.list(), []);
  const [area, setArea] = useState('all');
  const [extra, setExtra] = useState(readAreas);
  const [newArea, setNewArea] = useState(null);
  const [edit, setEdit] = useState(null);
  const [del, setDel] = useState(null);
  const [regen, setRegen] = useState(null);
  const [qr, setQr] = useState(null);
  const [printing, setPrinting] = useState(false);
  const [msg, setMsg] = useState('');

  const head = (
    <PageHeader
      title="Bàn, khu vực & mã QR"
      subtitle="Mỗi bàn có một mã QR riêng. Tạo lại mã khi nghi bị sao chép."
      actions={<><Button variant="secondary" icon={Printer} disabled={!data?.length} onClick={() => setPrinting(true)}>In tất cả QR</Button><Button icon={Plus} disabled={!data} onClick={() => setEdit({})}>Thêm bàn</Button></>}
    />
  );
  if (loading) return <>{head}<PageLoading /></>;
  if (error) return <>{head}<ErrorState error={error} onRetry={reload} /></>;

  const areas = [...new Set([...data.map((t) => t.area).filter(Boolean), ...extra])];
  const list = area === 'all' ? data : data.filter((t) => t.area === area);
  const maxNum = Math.max(0, ...data.map((t) => parseInt(String(t.name).replace(/\D/g, ''), 10) || 0));
  const nextCode = `B${String(maxNum + 1).padStart(2, '0')}`;

  const saveArea = () => {
    const n = (newArea || '').trim();
    if (n && !areas.includes(n)) {
      const next = [...extra, n];
      setExtra(next);
      try { localStorage.setItem(AREA_KEY, JSON.stringify(next)); } catch { /* bỏ qua */ }
      setArea(n);
      setMsg(`Đã thêm khu vực “${n}” – thêm bàn vào khu vực này để lưu lại`);
    }
    setNewArea(null);
  };

  return (
    <>
      {head}
      {msg && <div className="alert-bar" role="status" style={{ borderColor: 'var(--accent)', background: 'var(--accent-tint)' }}><CheckCircle2 size={18} color="var(--accent)" /><span className="grow">{msg}</span><Button size="sm" variant="ghost" onClick={() => setMsg('')}>Đóng</Button></div>}

      <section aria-label="Khu vực" className="card card-tight row wrap" style={{ marginBottom: 16, gap: 8 }}>
        <b style={{ marginRight: 4 }}>Khu vực</b>
        <button type="button" className={`chip chip-sm ${area === 'all' ? 'active' : ''}`} onClick={() => setArea('all')}>Tất cả <span style={{ opacity: 0.7, fontWeight: 500 }}>· {data.length} bàn</span></button>
        {areas.map((a) => (
          <button key={a} type="button" className={`chip chip-sm ${area === a ? 'active' : ''}`} onClick={() => setArea(a)}>{a} <span style={{ opacity: 0.7, fontWeight: 500 }}>· {data.filter((t) => t.area === a).length} bàn</span></button>
        ))}
        {newArea !== null ? (
          <span className="row" style={{ gap: 6 }}>
            <input className="input" style={{ height: 32, width: 160 }} autoFocus value={newArea} placeholder="Tên khu vực" aria-label="Tên khu vực mới" onChange={(e) => setNewArea(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') saveArea(); if (e.key === 'Escape') setNewArea(null); }} />
            <Button size="sm" onClick={saveArea}>Lưu</Button>
          </span>
        ) : (
          <button type="button" className="chip chip-sm" style={{ borderStyle: 'dashed' }} onClick={() => setNewArea('')}>+ Thêm khu vực</button>
        )}
        <span className="small muted" style={{ marginLeft: 'auto' }}>Nhấn vào khu vực để lọc bàn</span>
      </section>

      {!list.length ? <div className="card"><Empty title="Khu vực này chưa có bàn">{area !== 'all' && <Button size="sm" icon={Plus} onClick={() => setEdit({})}>Thêm bàn vào {area}</Button>}</Empty></div> : (
        <div className="table-grid">
          {list.map((t) => (
            <div key={t.id} className="table-card">
              <div className="row-between" style={{ alignItems: 'flex-start' }}>
                <div>
                  <button type="button" className="link-btn" style={{ background: 'none', border: 0, padding: 0, fontSize: 22, fontWeight: 800, cursor: 'pointer', color: 'var(--ink)' }} title="Sửa bàn" onClick={() => setEdit(t)}>{t.name}</button>
                  <div className="small muted">{t.area || 'Chưa phân khu'} · {t.seats} chỗ</div>
                </div>
                <button type="button" onClick={() => setQr(t)} aria-label={`Xem QR bàn ${t.name}`} style={{ background: '#fff', border: '1px solid var(--line)', borderRadius: 8, padding: 4, cursor: 'pointer' }}>
                  <QRCodeSVG value={tableUrl(t)} size={56} level="L" />
                </button>
              </div>
              <code className="xs muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>/t/{t.qrToken}</code>
              <div className="row" style={{ gap: 6 }}>
                <Button size="sm" variant="secondary" className="grow" onClick={() => setQr(t)}>Xem QR</Button>
                <Button size="sm" variant="secondary" className="grow" onClick={() => setRegen(t)}>Tạo lại mã</Button>
                <Button size="sm" variant="secondary" className="btn-danger-soft" aria-label={`Xóa bàn ${t.name}`} onClick={() => setDel(t)}>✕</Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {edit && (
        <TableForm
          initial={edit.id ? edit : null}
          areas={areas.length ? areas : ['Tầng 1']}
          defaultArea={area !== 'all' ? area : areas[0] || 'Tầng 1'}
          nextCode={nextCode}
          existing={data}
          onClose={() => setEdit(null)}
          onSaved={(_, b) => { setMsg(edit.id ? `Đã lưu bàn ${b.name}` : `Đã thêm bàn ${b.name} · ${b.area} – mã QR đã sẵn sàng để in`); setEdit(null); reload(true); }}
        />
      )}
      {qr && <QrDialog t={qr} fresh={qr.fresh} onClose={() => setQr(null)} onRegen={() => setRegen(qr)} />}

      <Modal open={printing} size="lg" title={`In ${list.length} mã QR${area !== 'all' ? ` · ${area}` : ''}`} onClose={() => setPrinting(false)} footer={<Button icon={Printer} onClick={() => window.print()}>In</Button>}>
        <div className="print-area qr-sheet">{list.map((t) => <QrCard key={t.id} t={t} />)}</div>
      </Modal>

      <ConfirmDialog open={!!regen} title="Tạo lại mã QR?" message={`Mã QR đang dán trên bàn ${regen?.name} sẽ không dùng được nữa. Bạn cần in và dán mã mới.`} confirmText="Tạo mã mới" onClose={() => setRegen(null)} onConfirm={async () => { try { const t = await tableApi.regenerateQr(regen.id); reload(true); setQr({ ...regen, ...t, fresh: true }); } catch (e) { toast.error(e); } setRegen(null); }} />
      <ConfirmDialog open={!!del} danger title="Xóa bàn?" message={`Xóa bàn ${del?.name}? Mã QR của bàn sẽ không dùng được nữa.`} confirmText="Xóa" onClose={() => setDel(null)} onConfirm={async () => { try { await tableApi.remove(del.id); toast.success(`Đã xóa bàn ${del.name}`); reload(true); } catch (e) { toast.error(e); } setDel(null); }} />
    </>
  );
}
