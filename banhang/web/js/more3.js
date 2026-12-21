// Đợt 3: hóa đơn chờ đồng bộ (mất mạng), gợi ý nhập hàng, màn hình phụ cho khách
import { S, sb, ok, rpc, $, $$, esc, money, qtyF, parseQty, can, toast, fail, openModal, closeModal, modalHead, confirmBox, dt, busy, table, loadProducts, ensure, qrUrl } from './core.js';
import { noPerm } from './goods.js';

// ======================= HÓA ĐƠN CHỜ ĐỒNG BỘ =======================
const QK = 'tnbh-offline-q';
export const offQ = () => { try { return JSON.parse(localStorage.getItem(QK)) || []; } catch (e) { return []; } };
const saveQ = q => { try { localStorage.setItem(QK, JSON.stringify(q)); } catch (e) { /* đầy bộ nhớ */ } badgeQ(); };
export const newRef = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
export const isNetErr = e => !navigator.onLine || /Failed to fetch|NetworkError|Load failed|fetch failed|network|ERR_INTERNET|timeout|Mất mạng|kiểm tra kết nối/i.test(String(e && (e.message || e)));
export function queueSale(payload, info) {
  const q = offQ(); const code = 'CHO-' + String(q.length + 1).padStart(3, '0') + '-' + new Date().toTimeString().slice(0, 5).replace(':', '');
  q.push({ ref: payload.client_ref, code, at: new Date().toISOString(), payload, total: info.total, customer: info.customer || 'Khách lẻ', staff: S.me && S.me.username, err: '' });
  saveQ(q); return code;
}
let syncing = false;
export async function syncQ(manual = false) {
  if (syncing) return; const q = offQ(); if (!q.length) { badgeQ(); return; }
  if (!navigator.onLine) { if (manual) toast('Chưa có mạng – hóa đơn vẫn được giữ trên máy', true); return; }
  syncing = true; let done = 0;
  try {
    for (const it of q) {
      if (it.err && !manual) continue;
      try { const r = await rpc('bh_checkout', { p: it.payload }); it.done = r.code; done++; }
      catch (e) { if (isNetErr(e)) break; it.err = e.message; }
    }
    saveQ(offQ().map(x => q.find(y => y.ref === x.ref) || x).filter(x => !x.done));
    if (done) { toast(`Đã đồng bộ ${done} hóa đơn bán lúc mất mạng`); loadProducts().catch(() => {}); }
    const bad = offQ().filter(x => x.err).length; if (bad && manual) toast(`${bad} hóa đơn không gửi được – xem lý do trong danh sách`, true);
  } finally { syncing = false; badgeQ(); }
}
export function badgeQ() {
  const n = offQ().length;
  $$('.offq').forEach(b => { b.hidden = !n; b.textContent = `⚠ ${n} HĐ chờ đồng bộ`; });
}
export function offlineBox() {
  const draw = () => {
    const q = offQ();
    const sh = openModal(`${modalHead('Hóa đơn chờ đồng bộ', navigator.onLine ? 'Đang có mạng' : 'Đang mất mạng')}
      <p class="mute small">Các hóa đơn bán lúc mất mạng được lưu trên máy này và tự gửi lên khi có mạng. Đừng xóa dữ liệu trình duyệt khi còn hóa đơn chờ.</p>
      ${table(q, [{ t: 'Mã tạm', r: x => `<b>${esc(x.code)}</b>` }, { t: 'Thời gian', r: x => dt(x.at) }, { t: 'Khách', r: x => esc(x.customer) }, { t: 'Tổng', n: 1, r: x => money(x.total) },
        { t: 'Tình trạng', r: x => x.err ? `<span class="red">${esc(x.err)}</span>` : '<span class="mute">Chờ gửi</span>' }, { t: '', r: (x) => `<button class="lnk red" data-del="${esc(x.ref)}">Xóa</button>` }], { empty: 'Không có hóa đơn chờ' }).html}
      <div class="mfoot"><button class="btn" data-close>Đóng</button><button class="btn pri" id="qsync"${q.length ? '' : ' disabled'}>Gửi lại ngay</button></div>`, { wide: true });
    $('#qsync', sh).onclick = async e => { busy(e.target, true); await syncQ(true); closeModal(); if (offQ().length) draw(); };
    $$('[data-del]', sh).forEach(b => b.onclick = async () => {
      if (!await confirmBox('Xóa hóa đơn chờ này? Hóa đơn sẽ <b>không</b> được ghi vào hệ thống.', 'Xóa')) return;
      saveQ(offQ().filter(x => x.ref !== b.dataset.del)); closeModal(); draw();
    });
  };
  draw();
}
export function startOfflineSync() {
  window.addEventListener('online', () => syncQ());
  setInterval(() => syncQ(), 30000);
  setTimeout(() => syncQ(), 3000);
}

// ======================= GỢI Ý NHẬP HÀNG =======================
const GY = { days: 14, sup: '' };
export async function pageReorder(m) {
  if (!can('nhap')) return noPerm(m);
  m.innerHTML = '<div class="page"><div class="center"><div class="spin"></div></div></div>';
  await Promise.all([loadProducts(), ensure('s')]);
  const [sold, psup, pos] = await Promise.all([rpc('bh_sales_qty', { p_days: 30 }), rpc('bh_product_suppliers'), sb.from('bh_purchase_orders').select('items,status').in('status', ['tam', 'da_dat']).then(ok)]);
  const onOrder = {}; pos.forEach(po => (po.items || []).forEach(i => { onOrder[i.product_id] = (onOrder[i.product_id] || 0) + +i.qty; }));
  const SEL = new Map();
  const calcRows = () => S.products.filter(p => p.active && p.track_stock && p.kind === 'hang').map(p => {
    const avg = (+sold[p.id] || 0) / 30, target = Math.max(+p.min_stock || 0, Math.ceil(avg * GY.days)), oo = onOrder[p.id] || 0;
    const sug = Math.ceil(target - p.stock - oo); const sups = psup[p.id] || [];
    return { p, avg, target, oo, sug, sup: sups[0] || null, days: avg > 0 ? Math.floor(Math.max(p.stock, 0) / avg) : null };
  }).filter(r => r.sug > 0 && (!GY.sup || String(r.sup) === GY.sup)).sort((a, b) => (a.days ?? 9999) - (b.days ?? 9999));
  const supName = id => (S.suppliers.find(s => s.id === id) || {}).name || '';
  const draw = () => {
    const rows = calcRows();
    rows.forEach(r => { if (!SEL.has(r.p.id)) SEL.set(r.p.id, { on: true, qty: r.sug, sup: r.sup }); });
    const gv = can('gia_von');
    m.innerHTML = `<div class="page"><div class="phead"><h1>Gợi ý nhập hàng</h1><div class="pact"><button class="btn pri" id="gmk">Tạo phiếu đặt hàng nhập</button></div></div>
      <div class="card"><div class="fgrid"><label class="f"><span>Đủ bán trong (ngày)</span><input id="gdays" inputmode="numeric" value="${GY.days}"></label>
        <label class="f"><span>Nhà cung cấp</span><select id="gsup"><option value="">Tất cả</option>${S.suppliers.map(s => `<option value="${s.id}"${GY.sup === String(s.id) ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label></div>
        <p class="mute small">Cách tính: số cần có = max(định mức tồn ít nhất, bán trung bình/ngày (30 ngày qua) × số ngày), trừ đi tồn hiện tại và hàng đã đặt nhà cung cấp chưa về. Anh sửa được số lượng và nhà cung cấp ở từng dòng.</p></div>
      <div class="card flush">${rows.length ? `<div class="tw"><table class="dt"><thead><tr><th class="ck"><input type="checkbox" id="gall" checked></th><th>Hàng hóa</th><th class="n">Tồn</th><th class="n">Bán TB/ngày</th><th class="n">Còn đủ bán</th><th class="n">Đang đặt</th><th class="n">Gợi ý nhập</th><th>Nhà cung cấp</th>${gv ? '<th class="n">Thành tiền</th>' : ''}</tr></thead><tbody>
        ${rows.map(r => { const s = SEL.get(r.p.id); return `<tr><td class="ck"><input type="checkbox" class="gck" data-id="${r.p.id}"${s.on ? ' checked' : ''}></td><td><b>${esc(r.p.name)}</b><div class="mute small">${esc(r.p.code)} · định mức ${qtyF(r.p.min_stock)}</div></td>
          <td class="n ${r.p.stock <= 0 ? 'red' : ''}">${qtyF(r.p.stock)}</td><td class="n">${r.avg ? qtyF(Math.round(r.avg * 10) / 10) : '—'}</td><td class="n">${r.days == null ? '—' : r.days + ' ngày'}</td><td class="n">${r.oo ? qtyF(r.oo) : ''}</td>
          <td class="n"><input class="sm gq" data-id="${r.p.id}" value="${qtyF(s.qty)}" inputmode="decimal"></td>
          <td><select class="sm gs" data-id="${r.p.id}"><option value="">Chưa chọn</option>${S.suppliers.map(x => `<option value="${x.id}"${s.sup === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></td>${gv ? `<td class="n">${money(Math.round(s.qty * r.p.cost))}</td>` : ''}</tr>`; }).join('')}
        </tbody></table></div>` : `<div class="emptyst"><b>Chưa có hàng cần nhập thêm</b><p>Hàng nào tồn thấp hơn định mức hoặc sắp bán hết trong ${GY.days} ngày sẽ hiện ở đây.</p></div>`}</div></div>`;
    $('#gdays').onchange = e => { GY.days = Math.max(1, Math.min(365, parseInt(e.target.value) || 14)); SEL.clear(); draw(); };
    $('#gsup').onchange = e => { GY.sup = e.target.value; draw(); };
    const ga = $('#gall'); if (ga) ga.onchange = () => { rows.forEach(r => { SEL.get(r.p.id).on = ga.checked; }); draw(); };
    $$('.gck').forEach(c => c.onchange = () => { SEL.get(+c.dataset.id).on = c.checked; });
    $$('.gq').forEach(i => i.onchange = () => { SEL.get(+i.dataset.id).qty = Math.max(0, parseQty(i.value)); draw(); });
    $$('.gs').forEach(i => i.onchange = () => { SEL.get(+i.dataset.id).sup = i.value ? +i.value : null; });
    $('#gmk').onclick = async e => {
      const pick = rows.filter(r => { const s = SEL.get(r.p.id); return s.on && s.qty > 0; });
      if (!pick.length) return toast('Chọn ít nhất một mặt hàng', true);
      const groups = new Map(); pick.forEach(r => { const s = SEL.get(r.p.id), k = s.sup || 0; if (!groups.has(k)) groups.set(k, []); groups.get(k).push({ product_id: r.p.id, code: r.p.code, name: r.p.name, unit: r.p.unit, qty: s.qty, cost: r.p.cost }); });
      busy(e.target, true);
      try {
        const rowsIns = [...groups.entries()].map(([sup, items]) => ({ supplier_id: sup || null, supplier_name: sup ? supName(sup) : '', items, total: items.reduce((t, i) => t + Math.round(i.qty * i.cost), 0), status: 'tam', note: 'Tạo từ Gợi ý nhập hàng', staff: S.me.username }));
        ok(await sb.from('bh_purchase_orders').insert(rowsIns));
        toast(`Đã tạo ${rowsIns.length} phiếu đặt hàng nhập (phiếu tạm)`); location.hash = '#/dathangnhap';
      } catch (er) { fail(er); busy(e.target, false); }
    };
  };
  draw();
}

// ======================= MÀN HÌNH PHỤ CHO KHÁCH =======================
let ch = null;
const chan = () => { if (!ch && 'BroadcastChannel' in window) ch = new BroadcastChannel('tnbh-khach'); return ch; };
export function openCustomerScreen() { const w = window.open('khach.html', 'tnbh-khach', 'width=1100,height=750'); if (!w) toast('Trình duyệt chặn cửa sổ mới – hãy cho phép cửa sổ bật lên', true); setTimeout(() => lastMsg && post(lastMsg), 800); }
let lastMsg = null;
const post = msg => { lastMsg = msg; try { const c = chan(); if (c) c.postMessage(msg); } catch (e) { /* bỏ qua */ } };
let thanksAt = 0;
export function showCart(t, c) {
  if (!t || (!t.items.length && Date.now() - thanksAt < 8000)) return;
  const sh = S.shop, qr = (t.method === 'chuyen_khoan' && c && c.need > 0) ? qrUrl(c.need, 'TT ' + (t.name || '')) : '';
  post({ type: 'cart', shop: sh.name || 'Cửa hàng', items: t.items.map(i => ({ name: i.name, qty: i.qty, price: i.price, total: Math.round(i.price * i.qty) })),
    sub: c ? c.sub : 0, disc: c ? c.disc : 0, need: c ? c.need : 0, paid: c ? c.paid : 0, change: c ? Math.max(0, c.paid - c.need) : 0, qr, bank: (sh.bank || {}).name || '' });
}
export function showThanks(total) { thanksAt = Date.now(); post({ type: 'thanks', shop: S.shop.name || 'Cửa hàng', total, footer: S.shop.footer || 'Cảm ơn quý khách, hẹn gặp lại!' }); }

// ======================= SAO LƯU DỮ LIỆU =======================
const BK = [['Hàng hóa', 'bh_products'], ['Nhóm hàng', 'bh_categories'], ['Khách hàng', 'bh_customers'], ['Nhà cung cấp', 'bh_suppliers'], ['Hóa đơn', 'bh_invoices'], ['Chi tiết hóa đơn', 'bh_invoice_items'],
  ['Trả hàng', 'bh_returns'], ['Đặt hàng', 'bh_orders'], ['Nhập hàng', 'bh_purchases'], ['Chi tiết nhập hàng', 'bh_purchase_items'], ['Trả hàng nhập', 'bh_purchase_returns'], ['Sổ quỹ', 'bh_cash'],
  ['Kiểm kho', 'bh_checks'], ['Xuất hủy', 'bh_writeoffs'], ['Thẻ kho', 'bh_moves'], ['Chi nhánh', 'bh_branches'], ['Tồn theo chi nhánh', 'bh_branch_stock'], ['Chuyển hàng', 'bh_transfers'],
  ['Lô hạn dùng', 'bh_lots'], ['Serial IMEI', 'bh_serials'], ['Bảo hành', 'bh_warranty_claims'], ['Đặt hàng nhập', 'bh_purchase_orders'], ['Mua dịch vụ', 'bh_services'], ['Khuyến mại', 'bh_promotions'], ['Voucher', 'bh_vouchers']];
export async function backupBox(el) {
  let last = null; try { last = localStorage.getItem('tnbh-backup-at'); } catch (e) { /* bỏ qua */ }
  el.innerHTML = `<div class="card"><h2>Sao lưu dữ liệu</h2>
    <p>Tải toàn bộ dữ liệu cửa hàng về máy thành một file Excel (mỗi loại dữ liệu một trang tính): hàng hóa, khách hàng, hóa đơn, nhập hàng, sổ quỹ, thẻ kho…</p>
    <p class="mute small">Nên sao lưu mỗi tuần và cất file ở nơi an toàn (Google Drive, USB). ${last ? 'Lần sao lưu gần nhất trên máy này: <b>' + new Date(last).toLocaleString('vi-VN') + '</b>.' : 'Máy này chưa sao lưu lần nào.'}</p>
    <div class="mfoot"><button class="btn pri" id="bkgo">Tải bản sao lưu</button></div><p class="mute small" id="bkst"></p></div>`;
  $('#bkgo', el).onclick = async e => {
    busy(e.target, true); const stEl = $('#bkst', el); const sheets = [];
    try {
      const { fetchAll, exportBook } = await import('./core.js');
      for (const [name, tb] of BK) {
        stEl.textContent = 'Đang tải: ' + name + '…';
        let rows = [];
        try { rows = await fetchAll(() => sb.from(tb).select('*').order(tb === 'bh_branch_stock' ? 'product_id' : 'id')); } catch (er) { rows = [{ 'Lỗi': er.message }]; }
        sheets.push([name, rows.map(r => { const o = {}; for (const [k, v] of Object.entries(r)) if (k !== 'user_id') o[k] = v !== null && typeof v === 'object' ? JSON.stringify(v) : v; return o; })]);
      }
      stEl.textContent = 'Đang tạo file…';
      await exportBook('sao-luu-' + (S.shop.name || 'cua-hang').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').replace(/\W+/g, '-').toLowerCase() + '-' + new Date().toISOString().slice(0, 10), sheets);
      try { localStorage.setItem('tnbh-backup-at', new Date().toISOString()); } catch (er) { /* bỏ qua */ }
      stEl.textContent = `Đã tải xong ${sheets.length} loại dữ liệu, ${sheets.reduce((s, x) => s + x[1].length, 0)} dòng.`; toast('Đã tải bản sao lưu');
    } catch (er) { fail(er); stEl.textContent = ''; }
    busy(e.target, false);
  };
}
