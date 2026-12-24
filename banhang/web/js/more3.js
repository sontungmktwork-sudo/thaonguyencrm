// Đợt 3: hóa đơn chờ đồng bộ (mất mạng), gợi ý nhập hàng, màn hình phụ cho khách
import { api, isAdmin, S, sb, ok, rpc, $, $$, esc, money, qtyF, parseQty, can, toast, fail, openModal, closeModal, modalHead, confirmBox, dt, busy, table, loadProducts, ensure, qrUrl, loadCats, catName, exportXlsx } from './core.js';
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
  const [sold, psup, pos] = await Promise.all([rpc('bh_sales_qty', { p_days: 30 }), rpc('bh_product_suppliers'), sb.from('bh_purchase_orders').select('items,status').in('status', ['tam', 'da_dat', 'nhap_mot_phan']).then(ok)]);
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
  ['Kiểm kho', 'bh_checks'], ['Phiếu tạm', 'bh_drafts'], ['Điều chỉnh công nợ', 'bh_debt_adjusts'], ['Xuất hủy', 'bh_writeoffs'], ['Thẻ kho', 'bh_moves'], ['Chi nhánh', 'bh_branches'], ['Tồn theo chi nhánh', 'bh_branch_stock'], ['Chuyển hàng', 'bh_transfers'],
  ['Lô hạn dùng', 'bh_lots'], ['Serial IMEI', 'bh_serials'], ['Bảo hành', 'bh_warranty_claims'], ['Đặt hàng nhập', 'bh_purchase_orders'], ['Mua dịch vụ', 'bh_services'], ['Khuyến mại', 'bh_promotions'], ['Voucher', 'bh_vouchers']];
export async function backupBox(el) {
  let last = null; try { last = localStorage.getItem('tnbh-backup-at'); } catch (e) { /* bỏ qua */ }
  el.innerHTML = `<div class="card"><div class="chead"><h2>Sao lưu tự động mỗi đêm</h2>${isAdmin() ? '<button class="btn pri" id="bknow">Sao lưu ngay</button>' : ''}</div>
      <p>Hằng đêm lúc <b>2 giờ sáng</b>, máy chủ tự sao lưu <b>toàn bộ dữ liệu</b> (hàng hóa, khách hàng, hóa đơn, kho, sổ quỹ, chăm sóc khách hàng…), tự kiểm tra lại file rồi cất ở kho riêng, chỉ chủ / quản lý tải được. Giữ <b>30 ngày</b> gần nhất.</p>
      <p class="mute small">Để chắc chắn hơn, mỗi tuần nên bấm <b>Tải về</b> 1 bản mới nhất và cất vào Google Drive hoặc USB – phòng khi chính máy chủ gặp sự cố.</p>
      <div id="bklist"><div class="center"><div class="spin"></div></div></div></div>
    <div class="card" id="bkdir"></div>
    <div class="card"><h2>Tải dữ liệu ra Excel</h2>
      <p>Tải toàn bộ dữ liệu cửa hàng về máy thành một file Excel để xem, đối chiếu (mỗi loại dữ liệu một trang tính).</p>
      <p class="mute small">${last ? 'Lần tải gần nhất trên máy này: <b>' + new Date(last).toLocaleString('vi-VN') + '</b>.' : 'Máy này chưa tải lần nào.'}</p>
      <div class="mfoot"><button class="btn" id="bkgo">Tải file Excel</button></div><p class="mute small" id="bkst"></p></div>`;
  const kb = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  const drawList = async () => {
    const box = $('#bklist', el); if (!box) return;
    let L = [];
    try { L = ok(await sb.from('bh_backups').select('id,at,kind,size,rows,by_user,downloaded_at').order('at', { ascending: false }).limit(60)); } catch (er) { box.innerHTML = `<p class="err">${esc(er.message)}</p>`; return; }
    const lastAuto = L.find(x => x.kind === 'auto');
    const stale = !lastAuto || Date.now() - new Date(lastAuto.at).getTime() > 2 * 864e5;
    const dl = L.find(x => x.downloaded_at);
    box.innerHTML = `${stale ? `<div class="warnline">⚠ ${lastAuto ? 'Đã hơn 2 ngày chưa có bản sao lưu tự động mới – báo kỹ thuật kiểm tra.' : 'Chưa có bản sao lưu tự động nào.'}</div>` : `<p class="okmsg">✓ Bản sao lưu tự động gần nhất: <b>${new Date(lastAuto.at).toLocaleString('vi-VN')}</b></p>`}
      <p class="small ${!dl || Date.now() - new Date(dl.downloaded_at).getTime() > 7 * 864e5 ? 'amber' : 'mute'}">${dl ? 'Lần tải bản sao lưu về máy gần nhất: <b>' + new Date(dl.downloaded_at).toLocaleString('vi-VN') + '</b>' : 'Chưa tải bản sao lưu nào về máy.'}</p>
      ${L.length ? table(L, [
        { t: 'Thời gian', r: x => `<b>${new Date(x.at).toLocaleString('vi-VN')}</b>` },
        { t: 'Loại', r: x => x.kind === 'auto' ? 'Tự động' : 'Bấm tay' + (x.by_user ? ' · ' + esc(x.by_user) : '') },
        { t: 'Dữ liệu', n: 1, r: x => Object.values(x.rows || {}).reduce((s, n) => s + n, 0).toLocaleString('vi-VN') + ' dòng' },
        { t: 'Dung lượng', n: 1, r: x => kb(x.size) },
        isAdmin() && { t: '', r: x => `<button class="btn sm" data-dl="${x.id}">Tải về</button>` }].filter(Boolean)).html : ''}`;
    $$('[data-dl]', box).forEach(b => b.onclick = async () => {
      busy(b, true);
      try { const r = await api('backupUrl', { id: +b.dataset.dl }); const a = document.createElement('a'); a.href = r.url; a.rel = 'noopener'; a.download = ''; document.body.appendChild(a); a.click(); a.remove(); toast('Đang tải bản sao lưu về máy'); setTimeout(drawList, 1500); } catch (er) { fail(er); }
      busy(b, false);
    });
  };
  drawList();
  // ---- Tự lưu về thư mục trên máy này ----
  const bd = await import('./backupdir.js');
  const drawDir = async () => {
    const box = $('#bkdir', el); if (!box) return;
    if (!isAdmin()) { box.remove(); return; }
    if (!bd.dirSupported()) { box.innerHTML = `<h2>Tự lưu về thư mục trên máy tính</h2><p class="mute">Trình duyệt này chưa hỗ trợ. Hãy mở phần mềm bằng <b>Google Chrome</b> hoặc <b>Microsoft Edge</b> trên máy tính để dùng tính năng này.</p>`; return; }
    const h = await bd.getDir(), st = await bd.dirState();
    let at = null; try { at = localStorage.getItem('tnbh-bkdir-at'); } catch (e) { /* bỏ qua */ }
    box.innerHTML = `<div class="chead"><h2>Tự lưu về thư mục trên máy tính này</h2></div>
      <p>Chọn 1 thư mục (vd: thư mục Google Drive trên máy, hoặc ổ USB). Mỗi ngày khi mở phần mềm, máy <b>tự tải bản sao lưu mới nhất</b> vào thư mục đó – không cần bấm gì.</p>
      ${h ? `<p>Thư mục đang dùng: <b>📁 ${esc(h.name)}</b> ${st === 'granted' ? '<span class="bdg green">Đang tự lưu</span>' : '<span class="bdg amber">Cần cho phép lại</span>'}</p>
        <p class="mute small">${at ? 'Lần kiểm tra/lưu gần nhất: <b>' + new Date(at).toLocaleString('vi-VN') + '</b>.' : 'Chưa lưu lần nào.'} Mỗi file một ngày, tên dạng <code>sao-luu-YYYYMMDD-HHMM.json.gz</code>.</p>` : '<p class="mute">Chưa chọn thư mục.</p>'}
      <p class="mute small">Chỉ chạy khi phần mềm đang mở trên máy này (máy bán hàng mở mỗi ngày là đủ). Sau khi tắt / mở lại trình duyệt, có thể trình duyệt hỏi lại quyền: bấm <b>Cho phép</b> (chọn "Cho phép mỗi lần truy cập" nếu có) hoặc bấm thông báo ở chuông.</p>
      <div class="mfoot">${h ? `<button class="btn" id="bdoff">Ngừng tự lưu</button><button class="btn" id="bdpick">Đổi thư mục</button>${st === 'granted' ? '' : '<button class="btn pri" id="bdallow">Cho phép lưu vào thư mục</button>'}<button class="btn pri" id="bdnow">Lưu ngay vào thư mục</button>` : '<button class="btn pri" id="bdpick">Chọn thư mục tự lưu</button>'}</div><p class="small" id="bdst"></p>`;
    const msg = t => { const x = $('#bdst', box); if (x) x.textContent = t; };
    const doSync = async btn => { busy(btn, true); msg('Đang lưu…'); try { const r = await bd.syncBackupDir(); msg(r.skip === 'perm' ? 'Chưa được cho phép lưu vào thư mục.' : r.saved ? `Đã lưu ${r.saved} bản sao lưu vào thư mục "${r.dir}".` : `Thư mục "${r.dir}" đã có đủ bản mới nhất.`); drawList(); } catch (er) { fail(er); msg(''); } busy(btn, false); };
    const pk = $('#bdpick', box); if (pk) pk.onclick = async () => { try { await bd.pickDir(); await drawDir(); doSync($('#bdnow', box)); } catch (er) { if (er.name !== 'AbortError') fail(er); } };
    const al = $('#bdallow', box); if (al) al.onclick = async () => { if (await bd.allowDir()) { await drawDir(); doSync($('#bdnow', box)); } };
    const nw = $('#bdnow', box); if (nw) nw.onclick = async () => { if ((await bd.dirState()) !== 'granted' && !(await bd.allowDir())) return; doSync(nw); };
    const off = $('#bdoff', box); if (off) off.onclick = async () => { await bd.forgetDir(); toast('Đã ngừng tự lưu vào thư mục'); drawDir(); };
  };
  drawDir();
  const now = $('#bknow', el); if (now) now.onclick = async e => {
    busy(e.target, true);
    try { const r = await api('backupNow'); toast(`Đã sao lưu ${r.rows.toLocaleString('vi-VN')} dòng dữ liệu`); await drawList(); } catch (er) { fail(er); }
    busy(e.target, false);
  };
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

// ======================= CẢNH BÁO HẾT HÀNG =======================
// Mức cảnh báo: Đã hết (tồn ≤ 0) · Dưới định mức (tồn ≤ "Tồn nhỏ nhất") · Sắp hết (theo tốc độ bán 30 ngày qua, còn đủ bán ≤ N ngày)
const CB = { lv: '', days: 7, cat: '', q: '', hideDead: true };
export async function stockAlerts(days = CB.days) {
  await ensure('p');
  let sold = {}; try { sold = await rpc('bh_sales_qty', { p_days: 30 }) || {}; } catch (e) { /* chưa có số bán */ }
  return S.products.filter(p => p.active && p.track_stock && p.kind === 'hang').map(p => {
    const q = +sold[p.id] || 0, avg = q / 30, st = +p.stock, min = +p.min_stock || 0;
    const left = avg > 0 ? Math.max(0, Math.floor(Math.max(st, 0) / avg)) : null;
    const lv = st <= 0 ? 'het' : min > 0 && st <= min ? 'duoi' : left != null && left <= days ? 'sap' : '';
    return { p, q, avg, left, lv, dead: st <= 0 && !q && !min };
  }).filter(r => r.lv);
}
const LV = { het: ['Đã hết hàng', 'red'], duoi: ['Dưới định mức', 'amber'], sap: ['Sắp hết', 'blue'] };
const LVO = { het: 0, duoi: 1, sap: 2 };
export async function pageStockAlert(m) {
  m.innerHTML = '<div class="page"><div class="center"><div class="spin"></div></div></div>';
  await loadCats();
  let all = await stockAlerts();
  const edit = can('hang');
  const draw = () => {
    const ql = CB.q.toLowerCase();
    const base = all.filter(r => !(CB.hideDead && r.dead) && (!CB.cat || String(r.p.category_id) === CB.cat) && (!ql || (r.p.name + ' ' + r.p.code + ' ' + (r.p.barcode || '')).toLowerCase().includes(ql)));
    const cnt = k => base.filter(r => r.lv === k).length;
    const rows = base.filter(r => !CB.lv || r.lv === CB.lv).sort((a, b) => LVO[a.lv] - LVO[b.lv] || (a.left ?? 1e9) - (b.left ?? 1e9) || b.q - a.q);
    const shown = rows.slice(0, 500);
    const kp = [['', 'Tất cả cảnh báo', base.length, ''], ['het', 'Đã hết hàng', cnt('het'), 'red'], ['duoi', 'Dưới định mức', cnt('duoi'), 'amber'], ['sap', `Sắp hết (≤ ${CB.days} ngày)`, cnt('sap'), 'blue']];
    m.innerHTML = `<div class="page"><div class="phead"><h1>Cảnh báo hết hàng</h1><div class="pact">${can('nhap') ? '<a class="btn pri" href="#/goiynhap">Gợi ý nhập hàng</a>' : ''}<button class="btn ol" id="cbx">Xuất file</button></div></div>
      <div class="cbkpis">${kp.map(([k, t, n, c]) => `<button class="cbk${CB.lv === k ? ' on' : ''}" data-lv="${k}"><span>${t}</span><b class="${c}">${n}</b></button>`).join('')}</div>
      <div class="card"><div class="fgrid">
        <label class="f"><span>Tìm hàng</span><input id="cbq" value="${esc(CB.q)}" placeholder="Mã, tên, mã vạch"></label>
        <label class="f"><span>Nhóm hàng</span><select id="cbc"><option value="">Tất cả</option>${S.cats.map(c => `<option value="${c.id}"${CB.cat === String(c.id) ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
        <label class="f"><span>Báo "sắp hết" khi còn đủ bán ≤ (ngày)</span><input id="cbd" inputmode="numeric" value="${CB.days}"></label></div>
        <label class="chk"><input type="checkbox" id="cbh"${CB.hideDead ? ' checked' : ''}> Ẩn hàng đã hết mà 30 ngày qua không bán và chưa đặt định mức (${all.filter(r => r.dead).length} món)</label>
        <p class="mute small">Dự kiến hết hàng = tồn kho ÷ số bán trung bình mỗi ngày của 30 ngày qua. Đặt <b>Định mức tồn</b> (tồn nhỏ nhất) cho từng món để phần mềm báo khi xuống dưới mức đó${edit ? ' – sửa ngay ở cột Định mức' : ''}.</p></div>
      <div class="card flush">${shown.length ? table(shown, [
        { t: 'Mã hàng', r: r => esc(r.p.code) },
        { t: 'Tên hàng', r: r => `<b>${esc(r.p.name)}</b>${r.p.unit ? ` <span class="mute">(${esc(r.p.unit)})</span>` : ''}<div class="mute small">${esc(catName(r.p.category_id))}</div>` },
        { t: 'Tồn kho', n: 1, r: r => `<b class="${LV[r.lv][1]}">${qtyF(r.p.stock)}</b>` },
        { t: 'Định mức', n: 1, r: r => edit ? `<input class="sm cbmin" data-id="${r.p.id}" value="${qtyF(r.p.min_stock)}" inputmode="decimal">` : qtyF(r.p.min_stock) },
        { t: 'Bán 30 ngày', n: 1, r: r => r.q ? qtyF(r.q) : '—' },
        { t: 'Dự kiến hết', n: 1, r: r => r.p.stock <= 0 ? '<span class="red">Đã hết</span>' : r.left == null ? '---' : r.left + ' ngày' },
        { t: 'Cảnh báo', r: r => `<span class="bdg ${LV[r.lv][1]}">${LV[r.lv][0]}</span>` }]).html + (rows.length > shown.length ? `<p class="mute small pad">Đang hiện 500/${rows.length} món – lọc theo nhóm, tìm hàng hoặc bấm Xuất file để xem hết.</p>` : '')
        : '<div class="emptyst"><b>Không có hàng nào cần cảnh báo</b><p>Hàng đã hết, dưới định mức tồn hoặc sắp bán hết sẽ hiện ở đây.</p></div>'}</div></div>`;
    $$('.cbk', m).forEach(b => b.onclick = () => { CB.lv = b.dataset.lv; draw(); });
    let t; $('#cbq').oninput = e => { clearTimeout(t); t = setTimeout(() => { CB.q = e.target.value; draw(); const i = $('#cbq'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 350); };
    $('#cbc').onchange = e => { CB.cat = e.target.value; draw(); };
    $('#cbh').onchange = e => { CB.hideDead = e.target.checked; draw(); };
    $('#cbd').onchange = async e => { CB.days = Math.max(1, Math.min(365, parseInt(e.target.value) || 7)); all = await stockAlerts(); draw(); };
    $$('.cbmin', m).forEach(i => i.onchange = async () => {
      const r = all.find(x => x.p.id === +i.dataset.id), v = Math.max(0, parseQty(i.value));
      try { ok(await sb.from('bh_products').update({ min_stock: v }).eq('id', r.p.id)); r.p.min_stock = v; toast('Đã lưu định mức'); all = await stockAlerts(); draw(); } catch (er) { fail(er); }
    });
    $('#cbx').onclick = () => exportXlsx('canh-bao-het-hang', rows.map(r => ({ 'Mã hàng': r.p.code, 'Tên hàng': r.p.name, 'ĐVT': r.p.unit, 'Nhóm hàng': catName(r.p.category_id), 'Tồn kho': +r.p.stock, 'Định mức tồn': +r.p.min_stock, 'Bán 30 ngày': r.q, 'Dự kiến hết (ngày)': r.p.stock <= 0 ? 0 : (r.left ?? ''), 'Cảnh báo': LV[r.lv][0] })));
  };
  draw();
}
