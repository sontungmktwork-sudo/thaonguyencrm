import { pickSerials } from './goods.js';
import { newRef, isNetErr, queueSale, badgeQ, offlineBox, syncQ, showCart, showThanks, openCustomerScreen } from './more3.js';
// Màn hình bán hàng (kiểu KiotViet): Bán nhanh / Bán thường / Bán giao hàng, hóa đơn & đặt hàng nhiều tab
import { tierOf, parseScale, saveSnap, readSnap, qtyArrows, withOldDebt } from './core.js';
import { confirmBox, S, sb, ok, rpc, $, $$, esc, money, qtyF, parseMoney, parseQty, can, METHODS, toast, fail, openModal, closeModal, modalHead, picker, ensure, loadProducts, loadCustomers, scanCode, printHtml, receiptHtml, qrUrl, moneyInputs, busy, icon, ROLES, imgUrl, table, dt, nameOf } from './core.js';

const KEY = 'tnbh-pos-v2';
let P = load(), PB = [], PBI = [], SHIP = [], PU = [];
let MORE = false; // đã mở phần Voucher, đổi điểm, thu khác
function load() {
  try { const v = JSON.parse(localStorage.getItem(KEY)); if (v && v.tabs && v.tabs.length) return v; } catch (e) { /* trống */ }
  return { tabs: [newTab('hd')], cur: 0, n: { hd: 1, dh: 0 }, print: true, cat: '' };
}
function newTab(type, n = 1) { return { type, name: (type === 'dh' ? 'Đặt hàng ' : 'Hóa đơn ') + n, items: [], customer: null, discount: 0, dPct: false, paid: null, method: 'tien_mat', note: '', mode: S.shop.posMode || 'nhanh', pricebook: null, delivery: { receiver: '', phone: '', address: '', shipper_id: null, ship_fee: 0, note: '' }, order_id: null, order_code: '', deposit: 0 }; }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) { /* bỏ qua */ } };
const T = () => P.tabs[P.cur];
const nextName = type => { P.n = P.n || { hd: 0, dh: 0 }; P.n[type] = (P.n[type] || 0) + 1; return P.n[type]; };
const isPhone = () => matchMedia('(max-width:760px)').matches;
const PV = new WeakMap();   // kết quả xem trước khuyến mại theo từng tab
const pv = t => PV.get(t) || {};
const promoLine = (t, k) => { const l = (pv(t).lines || []).find(x => x.i === k); return l && pv(t).sig === sigOf(t) ? +l.discount : 0; };
const lineDisc = (t, i, k) => Math.max(i.discount || 0, t.use_promo === false ? 0 : promoLine(t, k));
const calc = t => {
  const v = pv(t).sig === sigOf(t) ? pv(t) : {};
  const sub = t.items.reduce((s, i, k) => s + Math.round((i.price - lineDisc(t, i, k)) * i.qty), 0);
  const disc = Math.min(sub, t.dPct ? Math.round(sub * (t.discount || 0) / 100) : (t.discount || 0));
  const promoInv = t.use_promo === false ? 0 : Math.min(Math.round(v.invoice_discount || 0), sub - disc);
  const vdisc = t.voucher && v.voucher && v.voucher.ok ? Math.min(Math.round(v.voucher.discount), sub - disc - promoInv) : 0;
  const lc = v.loyalty || {}, pts = t.customer && lc.enabled ? Math.min(t.points_used || 0, v.points || 0) : 0;
  const pdisc = Math.min(Math.round(pts * (lc.redeem_value || 0)), Math.max(0, sub - disc - promoInv - vdisc));
  const after = Math.max(0, sub - disc - promoInv - vdisc - pdisc);
  const surList = (v.surcharges || []).filter(x => (t.surcharges || []).includes(x.id)).map(x => ({ ...x, amount: x.kind === 'pct' ? Math.round(after * x.value / 100) : Math.round(x.value) }));
  const sur = surList.reduce((s, x) => s + x.amount, 0);
  const ship = t.mode === 'giao' ? (t.delivery.ship_fee || 0) : 0;
  const total = after + sur + ship, need = Math.max(0, total - (t.deposit || 0));
  const payTotal = t.payments ? t.payments.reduce((s, x) => s + (x.amount || 0), 0) : null;
  const paid = payTotal != null ? payTotal : t.paid == null ? (t.type === 'dh' || t.mode === 'giao' ? 0 : need) : t.paid;
  return { sub, disc, promoInv, vdisc, pts, pdisc, sur, surList, ship, total, need, paid, cnt: t.items.reduce((s, i) => s + i.qty, 0), v };
};
const sigOf = t => JSON.stringify([t.items.map(i => [i.product_id, i.qty, i.price, i.unit_id || 0]), t.customer || 0, t.voucher || '']);
let pvTimer;
function refreshPromo() {
  if (T().type === 'th') return;
  const t = T(), sig = sigOf(t);
  if (pv(t).sig === sig || pv(t).loading === sig) return;
  PV.set(t, { ...pv(t), loading: sig });
  clearTimeout(pvTimer);
  pvTimer = setTimeout(async () => {
    try {
      const r = await rpc('bh_promo_preview', { p: { items: t.items.map(i => ({ product_id: i.product_id, qty: i.qty, price: i.price })), customer_id: t.customer, voucher: t.voucher || '' } });
      if (!t.surInit) { t.surcharges = (r.surcharges || []).filter(x => x.auto).map(x => x.id); t.surInit = 1; }
      PV.set(t, { ...r, sig });
      if (T() === t) {
        drawCart();
        const ae = document.activeElement, box = $('#posr .paybox');
        if (box && ae && ae.closest && ae.closest('#posr') && /INPUT|TEXTAREA|SELECT/.test(ae.tagName)) {
          const id = ae.id, pos = ae.selectionStart; const c = calc(t); box.innerHTML = payHtml(t, c); bindRight(box, t, c);
          const again = id && $('#' + id); if (again && again !== ae && box.contains(again)) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (e) { /* bỏ qua */ } }
          const pb = $('#pbar'); if (pb) pb.querySelector('b').textContent = money(c.total) + ' đ';
        } else drawRight();
      }
    } catch (e) { console.error(e); PV.set(t, { sig }); }
  }, 250);
}
const OD = {}; // nợ quá hạn của khách đã chọn
// Bảng giá theo nhóm khách hàng (còn hiệu lực)
const groupBook = c => { if (!c || !c.grp) return null; const now = Date.now(); const b = PB.find(x => (x.groups || []).includes(c.grp) && (!x.start_at || new Date(x.start_at) <= now) && (!x.end_at || new Date(x.end_at) >= now)); return b ? b.id : null; };
const priceFor = (p, t) => { const x = t.pricebook ? PBI.find(i => i.pricebook_id === t.pricebook && i.product_id === p.id) : null; return x ? x.price : p.price; };

// Đưa phiếu đặt hàng vào màn hình bán hàng (gọi từ trang Đặt hàng)
export function loadToPOS({ order, items, asOrder, copy }) {
  P = load();
  const type = asOrder ? 'dh' : 'hd';
  const t = newTab(type, nextName(type));
  if (order) {
    t.customer = order.customer_id; t.discount = order.discount; t.note = order.note; t.pricebook = order.pricebook_id;
    if (!copy) {
      t.order_id = order.id; t.order_code = order.code;
      t.deposit = asOrder ? 0 : order.deposit; t.name = (asOrder ? 'Sửa ' : 'Hóa đơn từ ') + order.code;
      if (asOrder) t.depositOld = order.deposit;
    }
    if (order.delivery) { t.mode = 'giao'; t.delivery = { ...t.delivery, ...order.delivery }; }
    t.items = (items || []).map(i => ({ product_id: i.product_id, name: i.name, code: i.code, unit: i.unit, unit_id: i.unit_id || null, rate: +(i.rate || 1), price: i.price, discount: i.discount, qty: +i.qty }));
  }
  P.tabs.push(t); P.cur = P.tabs.length - 1; save();
}

let root, keyHandler, clockT;
export async function renderPOS(main) {
  root = main; P = load();
  await ensure('p', 'c');
  try {
    const pre = JSON.parse(sessionStorage.getItem('tnbh-pos-pre') || 'null'); sessionStorage.removeItem('tnbh-pos-pre');
    if (pre) {
      const t = newTab('hd', nextName('hd')); t.customer = pre.customer || null; t.note = pre.note || '';
      if (pre.replace) { t.replace = pre.replace; t.name = 'Sửa ' + pre.replace.code; t.paid = pre.replace.paid != null ? +pre.replace.paid : null; }
      if (pre.address) { t.mode = 'giao'; Object.assign(t.delivery, { receiver: pre.receiver || '', phone: pre.phone || '', address: pre.address }); }
      // Sao chép hóa đơn: đưa lại hàng, số lượng, giá cũ (hàng có Serial phải chọn lại mã)
      (pre.items || []).forEach(x => { const p = S.products.find(y => y.id === x.product_id); if (!p || !p.active) return; t.items.push({ product_id: p.id, name: p.name, code: p.code, unit: x.unit || p.unit, unit_id: x.unit_id || null, rate: x.rate || 1, price: x.price, discount: x.discount || 0, qty: p.track_serial ? 0 : x.qty, note: x.note || '', ...(p.track_serial ? { serials: [] } : {}) }); });
      P.tabs.push(t); P.cur = P.tabs.length - 1; save();
    }
  } catch (e) { /* bỏ qua */ }
  let RETQ = null; try { RETQ = sessionStorage.getItem('tnbh-pos-ret'); sessionStorage.removeItem('tnbh-pos-ret'); } catch (e) { /* bỏ qua */ }
  if (RETQ) setTimeout(() => { if (RETQ === 'pick') returnPicker(); else if (RETQ === 'quick') openQuickReturn(); else openReturnTab(+RETQ); }, 300);
  const SN = S.offline ? (readSnap() || {}) : null;
  if (SN) { [PB, PBI, SHIP, PU] = [SN.pb || [], SN.pbi || [], SN.ship || [], SN.pu || []]; } else
  [PB, PBI, SHIP, PU] = await Promise.all([sb.from('bh_pricebooks').select('*').eq('active', true).order('name').then(ok), sb.from('bh_pricebook_items').select('*').then(ok), sb.from('bh_shippers').select('*').order('name').then(ok), sb.from('bh_product_units').select('*').order('rate').then(ok)]).then(r => { saveSnap({ pb: r[0], pbi: r[1], ship: r[2], pu: r[3] }); return r; }).catch(() => { const s = readSnap() || {}; return [s.pb || [], s.pbi || [], s.ship || [], s.pu || []]; });
  main.innerHTML = `<div class="pos" id="pos">
    <header class="ptop">
      <div class="srch psrch">${icon('search')}<input id="psq" placeholder="Tìm hàng hóa (F3)" autocomplete="off" enterkeyhint="search"><button class="sbtn" id="pscan" title="Quét mã vạch">${icon('scan')}</button></div>
      <div class="ptabs" id="ptabs"></div>
      <div class="pright"><button class="pbtn offq" hidden title="Hóa đơn bán lúc mất mạng"></button>${can('tra') ? `<button class="pbtn" id="pret" title="Trả hàng">${icon('undo')}</button>` : ''}<button class="pbtn" id="preprint" title="In lại hóa đơn vừa bán">${icon('print')}</button><span class="puser">${esc(S.me.name)}</span><button class="pbtn" id="pmenu" title="Menu">${icon('menu')}</button></div>
    </header>
    <section class="posl"><div class="pmodes-m chips" id="pmodesM"></div><div class="cart" id="cart"></div><div id="pgridL"></div>
      <div class="pbottom"><input id="pnote" placeholder="Ghi chú đơn hàng"><div class="pmodes" id="pmodes"></div></div></section>
    <section class="posr" id="posr"></section>
    <div class="posbar" id="posbar"></div>
  </div>`;
  const q = $('#psq');
  picker(q, {
    list: () => S.products.filter(p => p.active && p.sell_direct !== false), text: p => p.name, keys: p => p.code + ' ' + p.barcode + ' ' + PU.filter(u => u.product_id === p.id).map(u => u.barcode).join(' '),
    html: p => `<div class="pirow">${p.image ? `<img class="pith" src="${imgUrl(p.image)}" alt="">` : ''}<span class="grow">${esc(p.name)}</span><b>${money(priceFor(p, T()))}</b></div>`,
    sub: p => `${esc(p.code)}${p.barcode ? ' · ' + esc(p.barcode) : ''} · Tồn: ${p.track_stock ? qtyF(p.stock) : '—'}`,
    openOnFocus: false, max: 40,
    onEnter: v => { const sc = parseScale(v); if (sc) { add(sc.p, sc.qty); q.value = ''; return true; } const u = PU.find(x => x.barcode && x.barcode === v.trim()); if (u) { const p = S.products.find(x => x.id === u.product_id); if (p) { add(p, 1, u); q.value = ''; return true; } } const p = byCode(v); if (p) { add(p); q.value = ''; return true; } if (v.trim().length >= 4) { bySerial(v.trim()).then(ok2 => { if (ok2) q.value = ''; }).catch(() => {}); } return false; },
    onPick: p => { add(p); q.value = ''; q.focus(); }
  });
  $('#pscan').onclick = async () => { const c = await scanCode(); if (!c) return; const sc = parseScale(c); if (sc) return add(sc.p, sc.qty); const p = byCode(c); if (p) add(p); else if (!await bySerial(c).catch(() => false)) toast('Không có hàng mã ' + c, true); };
  const prt = $('#pret'); if (prt) prt.onclick = () => returnPicker();
  $('#preprint').onclick = () => reprintLast();
  $('#pmenu').onclick = () => {
    const sh = openModal(`${modalHead('Menu', esc(S.me.name) + ' · ' + ROLES[S.me.role])}<div class="moregrid">
      <a href="#/tongquan">${icon('home')}<span>Quản lý</span></a><a href="#/hoadon">${icon('receipt')}<span>Hóa đơn</span></a><a href="#/dathang">${icon('clip')}<span>Đặt hàng</span></a>
      <a href="#/vandon">${icon('truck')}<span>Vận đơn</span></a><a href="#/trahang">${icon('undo')}<span>Trả hàng</span></a>${can('baocao') ? `<a href="#/baocao?t=cuoingay">${icon('chart')}<span>Báo cáo cuối ngày</span></a>` : ''}
      <a href="#" id="mclock">${icon('clock')}<span>Chấm công</span></a><a href="#/chotca">${icon('wallet')}<span>Chốt ca</span></a><a href="#" id="mkhach">${icon('users')}<span>Màn hình khách</span></a><a href="#" id="moff">${icon('upload')}<span>Hóa đơn chờ đồng bộ</span></a><a href="#" id="mkeys">${icon('grid')}<span>Phím tắt (F1)</span></a></div>`);
    $('#mkhach', sh).onclick = e => { e.preventDefault(); openCustomerScreen(); };
    $('#moff', sh).onclick = e => { e.preventDefault(); setTimeout(offlineBox, 50); };
    $('#mkeys', sh).onclick = e => { e.preventDefault(); setTimeout(keyHelp, 50); };
    $$('a', sh).forEach(a => a.addEventListener('click', () => closeModal()));
    // Trang bán hàng riêng: các mục quản lý mở ở tab khác, màn hình bán hàng vẫn giữ nguyên
    if (S.solo) $$('.moregrid a[href^="#/"]', sh).forEach(a => a.onclick = e => { e.preventDefault(); closeModal(); window.open(location.pathname + a.getAttribute('href'), 'tnbh-main'); });
    $('#mclock', sh).onclick = e => { e.preventDefault(); import('./staff.js').then(x => x.clockBox()); };
  };
  $('#pnote').onchange = e => { T().note = e.target.value; save(); };
  if (keyHandler) document.removeEventListener('keydown', keyHandler);
  keyHandler = e => {
    if (!$('#pos')) return document.removeEventListener('keydown', keyHandler);
    if (document.querySelector('.modal') && e.key !== 'F1') { if (e.key === 'F9') { const b = document.querySelector('.modal #ppay'); if (b && !b.disabled) { e.preventDefault(); b.click(); } } return; }
    const fx = sel => { const el = $(sel); if (el) { el.focus(); if (el.select) el.select(); } else toast('Mục này không có ở chế độ bán hiện tại', true); };
    if (e.key === 'F1') { e.preventDefault(); if (!document.querySelector('.modal')) keyHelp(); }
    else if (e.key === 'F2') { e.preventDefault(); const a = $('#tadd'); if (a) a.click(); }
    else if (e.key === 'F3') { e.preventDefault(); q.focus(); }
    else if (e.key === 'F4') { e.preventDefault(); fx('#pcust'); }
    else if (e.key === 'F6') { e.preventDefault(); fx('#pdis'); }
    else if (e.key === 'F7') { e.preventDefault(); fx('#pnote'); }
    else if (e.key === 'F8') { e.preventDefault(); fx('#ppaid'); }
    else if (e.key === 'F9') { e.preventDefault(); pay(); }
    else if (e.key === 'F10') { e.preventDefault(); const r = $('#preprint'); if (r) r.click(); }
    else if (e.altKey && /^[1-9]$/.test(e.key)) { e.preventDefault(); const i = +e.key - 1; if (P.tabs[i]) { P.cur = i; save(); drawAll(); } }
  };
  document.addEventListener('keydown', keyHandler);
  clearInterval(clockT); clockT = setInterval(() => { const c = $('#pclock'); if (!c) return clearInterval(clockT); c.textContent = new Date().toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }); }, 30000);
  drawAll();
  $$('.offq').forEach(b => { b.onclick = offlineBox; }); badgeQ(); syncQ();
  if (matchMedia('(pointer:fine)').matches) q.focus();
}
const byCode = v => { const n = String(v || '').trim().toUpperCase(); if (!n) return null; return S.products.find(p => p.active && (p.barcode && p.barcode.toUpperCase() === n || p.code === n)); };

// Quét Serial/IMEI → thêm đúng hàng và serial đó
async function bySerial(v) {
  if (T().type !== 'hd') return false;
  let q = sb.from('bh_serials').select('product_id,serial').eq('serial', v).eq('status', 'ton'); if (S.branch) q = q.eq('branch_id', S.branch);
  const r = ok(await q.limit(1))[0]; if (!r) return false;
  const p = S.products.find(x => x.id === r.product_id); if (!p) return false;
  const ex = T().items.find(i => i.product_id === p.id && i.serials && i.serials.includes(r.serial)); if (ex) { toast('Serial này đã có trong đơn', true); return true; }
  add(p, 1, null, [r.serial]); return true;
}
function add(p, n = 1, u = null, ser = null) {
  if (T().type === 'th') return addRet(p, n, u);
  if (p.track_serial && T().type === 'hd' && !ser) {
    const t0 = T(), ex = t0.items.find(i => i.product_id === p.id && i.serials);
    pickSerials(p, ex ? ex.serials : []).then(r => { if (r === null) return; if (ex) { ex.serials = r; ex.qty = r.length; if (!r.length) t0.items.splice(t0.items.indexOf(ex), 1); save(); drawCart(); drawRight(); drawTabs(); } else if (r.length) add(p, r.length, u, r); }).catch(fail);
    return;
  }
  const t = T(), price = u ? u.price : priceFor(p, t);
  const it = t.items.find(i => i.product_id === p.id && !i.discount && i.price === price && (i.unit_id || null) === (u ? u.id : null));
  if (ser) { const ex = t.items.find(i => i.product_id === p.id && i.serials); if (ex) { ex.serials = [...new Set([...ex.serials, ...ser])]; ex.qty = ex.serials.length; } else t.items.push({ product_id: p.id, name: p.name, code: p.code, unit: p.unit, unit_id: null, rate: 1, price, discount: 0, qty: ser.length, serials: ser }); }
  else if (it) it.qty = +(it.qty + n).toFixed(3); else t.items.push({ product_id: p.id, name: p.name, code: p.code, unit: u ? u.unit : p.unit, unit_id: u ? u.id : null, rate: u ? +u.rate : 1, price, discount: 0, qty: n });
  if (p.track_stock && p.stock - (it ? it.qty : n) < 0 && S.shop.allowNegative === false && t.type === 'hd') toast(`"${p.name}" chỉ còn ${qtyF(p.stock)}`, true);
  save(); drawCart(); drawRight(); drawTabs();
  const rows = $$('#cart .cl'), el = rows[it ? t.items.indexOf(it) : rows.length - 1]; if (el) { el.classList.add('flash'); el.scrollIntoView({ block: 'nearest' }); }
}
function drawAll() { drawTabs(); drawModes(); drawCart(); drawRight(); $('#pnote').value = T().note || ''; }
function drawTabs() {
  const el = $('#ptabs');
  el.innerHTML = P.tabs.map((t, i) => `<button class="ptab${i === P.cur ? ' on' : ''}${t.type === 'dh' ? ' dh' : ''}${t.type === 'th' ? ' th' : ''}" data-i="${i}">${t.type === 'dh' ? icon('clip') : t.type === 'th' ? icon('undo') : ''}${esc(t.name)}${t.items.length ? ` <small>${t.items.length}</small>` : ''}<span class="tx" data-x="${i}" title="Đóng">×</span></button>`).join('')
    + `<button class="ptab add" id="tadd" title="Thêm hóa đơn">+</button><button class="ptab add" id="tadd2" title="Thêm đặt hàng">${icon('clip')}+</button>`;
  $$('.ptab[data-i]', el).forEach(b => b.onclick = e => { if (e.target.dataset.x !== undefined) return closeTab(+e.target.dataset.x); P.cur = +b.dataset.i; save(); drawAll(); });
  $('#tadd').onclick = () => { P.tabs.push(newTab('hd', nextName('hd'))); P.cur = P.tabs.length - 1; save(); drawAll(); };
  $('#tadd2').onclick = () => { if (!can('dathang')) return toast('Bạn chưa được cấp quyền tạo phiếu đặt hàng', true); P.tabs.push(newTab('dh', nextName('dh'))); P.cur = P.tabs.length - 1; save(); drawAll(); };
}
function closeTab(i) {
  const t = P.tabs[i];
  if (t.items.length && !confirm(`Đóng ${t.name}? Các hàng đã chọn sẽ bị bỏ.`)) return;
  P.tabs.splice(i, 1); if (!P.tabs.length) { P.n = { hd: 1, dh: 0 }; P.tabs.push(newTab('hd', 1)); }
  P.cur = Math.min(P.cur, P.tabs.length - 1); save(); drawAll();
}
function drawModes() {
  const t = T(), modes = [['nhanh', 'Bán nhanh', 'bolt'], ['thuong', 'Bán thường', 'grid'], ['giao', 'Bán giao hàng', 'truck']];
  const html = modes.map(([k, l, i]) => `<button class="pm${t.mode === k ? ' on' : ''}" data-m="${k}">${icon(i)}<span>${l}</span></button>`).join('');
  $('#pmodes').innerHTML = html; $('#pmodesM').innerHTML = modes.map(([k, l]) => `<button class="chip${t.mode === k ? ' on' : ''}" data-m="${k}">${l}</button>`).join('');
  $$('[data-m]', $('#pos')).forEach(b => { if (b.closest('#pmodes,#pmodesM')) b.onclick = () => { t.mode = b.dataset.m; if (t.mode === 'giao') t.paid = null; save(); drawModes(); drawCart(); drawRight(); }; });
  $('#pos').dataset.mode = t.mode;
}
function drawCart() {
  if (T().type === 'th') return drawReturnCart(T());
  const t = T(), el = $('#cart'), edit = can('sua_gia');
  const rb = t.replace ? `<div class="repbar">✎ Đang sửa hóa đơn <b>${esc(t.replace.code)}</b> – sửa hàng, số lượng, giá rồi bấm Thanh toán để lưu (giữ nguyên mã hóa đơn, ngày bán, người bán). <button class="lnk" id="repx">Bỏ sửa</button></div>` : '';
  if (!t.items.length) el.innerHTML = rb + `<div class="cempty">${icon('cart')}<p><b>Chưa có hàng trong ${t.type === 'dh' ? 'phiếu đặt' : 'đơn'}</b><br><span class="mute">Tìm hàng ở ô phía trên (F3), quét mã vạch${t.mode === 'thuong' ? ' hoặc chọn hàng bên cạnh' : ''}.</span></p></div>`;
  else {
    el.innerHTML = rb + `<div class="clh"><span>#</span><span>Mã hàng · Tên hàng</span><span>Số lượng</span><span>Đơn giá</span><span>Thành tiền</span><span></span></div>` + t.items.map((i, k) => {
      const p = S.products.find(x => x.id === i.product_id) || {};
      const low = p.track_stock && p.kind === 'hang' && p.stock < i.qty * (i.rate || 1) && t.type === 'hd';
      return `<div class="cl" data-k="${k}"><span class="ci mute">${k + 1}</span>
        <div class="cn"><span class="mute small">${esc(i.code)}</span> <b>${esc(i.name)}</b>${p.track_stock && p.kind === 'hang' ? ` <span class="cstk${low ? ' red' : ''}" title="Tồn kho chi nhánh này">Tồn: ${qtyF(p.stock)}</span>` : ''}${i.note ? `<div class="cnote">✎ ${esc(i.note)}</div>` : ''}${i.serials ? `<div class="sers"><button class="lnk csr">${i.serials.length ? 'Serial: ' + esc(i.serials.join(', ')) : '+ Chọn Serial/IMEI'}</button></div>` : ''}${PU.some(u => u.product_id === i.product_id) ? ` <select class="cu">${[[null, p.unit || 'Đơn vị cơ bản', 1], ...PU.filter(u => u.product_id === i.product_id).map(u => [u.id, u.unit, u.rate])].map(([id, n]) => `<option value="${id ?? ''}"${(i.unit_id || null) === id ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>` : i.unit ? ` <span class="mute small">(${esc(i.unit)})</span>` : ''}${low ? ` <span class="red small">· tồn ${qtyF(p.stock)}</span>` : ''}</div>
        <div class="cq">${i.serials ? `<input class="qi" value="${qtyF(i.qty)}" readonly aria-label="Số lượng" title="Số lượng = số Serial đã chọn">` : `<button class="qb" data-d="-1" aria-label="Bớt">−</button><input class="qi qs" value="${qtyF(i.qty)}" inputmode="decimal" aria-label="Số lượng"><button class="qb" data-d="1" aria-label="Thêm">+</button>`}</div>
        <div class="cp">${edit ? `<button class="lnk cpe">${money(i.price - lineDisc(t, i, k))}</button>` : money(i.price - lineDisc(t, i, k))}${lineDisc(t, i, k) ? `<div class="mute small"><s>${money(i.price)}</s>${promoLine(t, k) > (i.discount || 0) ? ' <span class="bdg green">KM</span>' : ''}</div>` : ''}</div>
        <div class="ct">${edit && !i.serials ? `<button class="lnk cte" title="Sửa thành tiền">${money((i.price - lineDisc(t, i, k)) * i.qty)}</button>` : money((i.price - lineDisc(t, i, k)) * i.qty)}</div><button class="cx" aria-label="Xóa">×</button><button class="cmore" aria-label="Thêm">⋮</button></div>`;
    }).join('') + (t.use_promo === false || pv(t).sig !== sigOf(t) ? '' : (pv(t).gifts || []).map(g => { const p = S.products.find(x => x.id === g.product_id) || {}; return `<div class="cl gift"><span class="ci">🎁</span><div class="cn"><b>${esc(p.name || '?')}</b> <span class="bdg green">Tặng</span></div><div class="cq center-t">${qtyF(g.qty)}</div><div class="cp mute"><s>${money(p.price || 0)}</s></div><div class="ct">0</div><span></span></div>`; }).join(''));
    $$('.cl:not(.gift)', el).forEach(row => {
      const k = +row.dataset.k, it = t.items[k], redraw = () => { save(); drawCart(); drawRight(); drawTabs(); };
      // Bớt về 0 vẫn giữ dòng (muốn bỏ thì bấm ×); dòng số lượng 0 không tính khi thanh toán
      $$('.qb', row).forEach(b => b.onclick = () => { it.qty = Math.max(0, +(it.qty + +b.dataset.d).toFixed(3)); redraw(); });
      const qi = $('.qi', row); qi.onfocus = () => setTimeout(() => qi.select(), 0);
      qi.onchange = () => { it.qty = Math.max(0, parseQty(qi.value) || 0); redraw(); };
      qi.onkeydown = e => { if (e.key === 'Enter') { qi.blur(); $('#psq').focus(); } };
      $('.cx', row).onclick = () => { t.items.splice(k, 1); redraw(); };
      $('.cmore', row).onclick = e => { e.stopPropagation(); lineMenu(e.currentTarget, it, t, k, redraw); };
      const pe = $('.cpe', row); if (pe) pe.onclick = () => editLine(it);
      const te = $('.cte', row); if (te) te.onclick = () => editTotal(it, t, k);
      const sr = $('.csr', row); if (sr) sr.onclick = async () => { const p = S.products.find(x => x.id === it.product_id); if (!p) return; const r = await pickSerials(p, it.serials).catch(fail); if (!r) return; if (!r.length) t.items.splice(k, 1); else { it.serials = r; it.qty = r.length; } redraw(); };
      const cu = $('.cu', row); if (cu) cu.onchange = () => { const u = PU.find(x => String(x.id) === cu.value); const p = S.products.find(x => x.id === it.product_id) || {}; it.unit_id = u ? u.id : null; it.unit = u ? u.unit : p.unit; it.rate = u ? +u.rate : 1; it.price = u ? u.price : priceFor(p, t); it.discount = 0; redraw(); };
    });
  }
  qtyArrows(el, { min: 0 });
  const rx = $('#repx', el); if (rx) rx.onclick = () => { delete t.replace; t.name = t.name.replace(/^Sửa /, 'Hóa đơn '); save(); drawCart(); drawTabs(); };
  const gl = $('#pgridL'); gl.innerHTML = ''; if (t.mode === 'thuong' && isPhone()) drawGrid(gl);
}
// Menu ⋮ của 1 dòng hàng
function lineMenu(btn, it, t, k, redraw) {
  document.querySelectorAll('.lmenu').forEach(x => x.remove());
  const m = document.createElement('div'); m.className = 'lmenu';
  m.innerHTML = `<button data-m="last"><span class="lmi">$</span> Xem giá bán gần nhất</button><button data-m="note"><span class="lmi">✎</span> Ghi chú</button><button data-m="info"><span class="lmi">ⓘ</span> Xem chi tiết</button>`;
  document.body.appendChild(m);
  const r = btn.getBoundingClientRect(); m.style.top = (r.bottom + 4) + 'px'; m.style.left = Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, r.right - m.offsetWidth)) + 'px';
  const close = () => { m.remove(); document.removeEventListener('mousedown', out); };
  const out = e => { if (!m.contains(e.target)) close(); }; setTimeout(() => document.addEventListener('mousedown', out), 0);
  m.onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; close(); ({ note: () => lineNote(it, redraw), info: () => productInfo(it, t, redraw), last: () => lastPrices(it, t, redraw) })[b.dataset.m](); };
}
function lineNote(it, redraw) {
  const sh = openModal(`${modalHead('Ghi chú', esc(it.name))}<label class="f"><span>Ghi chú cho mặt hàng (in trên hóa đơn)</span><textarea id="lnn" rows="3" maxlength="300" placeholder="VD: ít đường, giao sau, đổi màu…">${esc(it.note || '')}</textarea></label>
    <div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="lnok">Lưu</button></div>`);
  setTimeout(() => $('#lnn', sh).focus(), 50);
  $('#lnok', sh).onclick = () => { it.note = $('#lnn', sh).value.trim(); closeModal(); redraw(); };
}
async function productInfo(it, t, redraw) {
  const p = S.products.find(x => x.id === it.product_id); if (!p) return;
  const gv = can('gia_von'), cat = (S.cats || []).find(c => c.id === p.category_id);
  const sh = openModal(`${modalHead(esc(p.name), esc(p.code))}<div class="pinfo">${p.image ? `<img class="pimg" src="${imgUrl(p.image)}" alt="">` : ''}<div class="grow"><div class="kvg">
    ${[['Mã hàng', esc(p.code)], ['Mã vạch', esc(p.barcode || '—')], ['Nhóm hàng', esc(cat ? cat.name : '—')], ['Đơn vị tính', esc(p.unit || '—')], ['Giá bán', money(p.price)], gv && ['Giá vốn', money(p.cost)],
      ['Tồn kho', p.track_stock && p.kind === 'hang' ? `<span class="${p.stock <= 0 ? 'red' : p.stock <= p.min_stock ? 'amber' : ''}">${qtyF(p.stock)}</span>` : 'Không theo dõi'], ['Định mức tồn', qtyF(p.min_stock || 0)], p.location && ['Vị trí', esc(p.location)], p.note && ['Mô tả', esc(p.note)]].filter(Boolean).map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('')}
    </div><div id="pibr" class="mt"></div></div></div><h3 class="mt">Giá bán gần nhất</h3><div id="pilast"><div class="center"><div class="spin"></div></div></div>
    <div class="mfoot"><button class="btn" data-close>Đóng</button></div>`, { wide: true });
  import('./branch.js').then(async x => { const h = await x.branchStockHtml(p); const b = $('#pibr', sh); if (b && h) b.innerHTML = '<h3>Tồn theo chi nhánh</h3>' + h; }).catch(() => {});
  fillLast($('#pilast', sh), it, t, redraw);
}
// Giá bán gần nhất (5 lần): chọn 1 dòng rồi bấm "Áp dụng giá bán"
async function lastPrices(it, t, redraw) {
  const cu = t.customer ? S.customers.find(c => c.id === t.customer) : null;
  const sh = openModal(`${modalHead('Giá bán gần nhất (5 lần)', esc(it.name))}${cu ? `<div class="pills" id="lpk"><button class="pill on" data-k="cust">Của khách ${esc(cu.name)}</button><button class="pill" data-k="all">Mọi khách</button></div>` : ''}
    <div id="lpt" class="mt"><div class="center"><div class="spin"></div></div></div>
    <div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="lpok" disabled>Áp dụng giá bán</button></div>`, { wide: true });
  let r; try { r = await rpc('bh_last_prices', { p_product: it.product_id, p_customer: t.customer || null }); } catch (e) { $('#lpt', sh).innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
  let kind = cu ? 'cust' : 'all', sel = null;
  const draw = () => {
    const box = $('#lpt', sh); if (!box) return;
    if (r.denied) { box.innerHTML = '<div class="lpempty">🔒<p>Bạn chưa được cấp quyền xem giá bán các ngày trước.</p></div>'; return; }
    const L = (kind === 'cust' ? r.recent_cust : r.recent) || [];
    if (sel == null && L.length) sel = 0;
    box.innerHTML = `<div class="tw"><table class="dt lpt"><thead><tr><th></th><th>Mã phiếu</th><th>Thời gian</th>${kind === 'all' ? '<th>Khách hàng</th>' : ''}<th class="n">Số lượng</th><th class="n">Giá bán</th><th class="n">Thành tiền</th></tr></thead><tbody>
      ${L.length ? L.map((x, k) => `<tr data-k="${k}" class="${k === sel ? 'on' : ''}"><td><input type="radio" name="lps"${k === sel ? ' checked' : ''}></td><td><b>${esc(x.code)}</b></td><td>${dt(x.at)}</td>${kind === 'all' ? `<td>${esc(x.who || 'Khách lẻ')}</td>` : ''}<td class="n">${qtyF(x.qty)}${x.unit ? ' ' + esc(x.unit) : ''}</td><td class="n"><b>${money(x.price)}</b></td><td class="n">${money(Math.round(x.price * x.qty))}</td></tr>`).join('')
        : `<tr><td colspan="7"><div class="lpempty">📭<p>Chưa có dữ liệu</p></div></td></tr>`}</tbody></table></div>`;
    $$('tr[data-k]', box).forEach(tr => tr.onclick = () => { sel = +tr.dataset.k; draw(); });
    const ok2 = $('#lpok', sh); ok2.disabled = !L.length || !can('sua_gia'); ok2.title = can('sua_gia') ? '' : 'Bạn chưa có quyền sửa giá';
    ok2.onclick = () => { const x = L[sel]; if (!x) return; it.price = +x.price; it.discount = 0; closeModal(); redraw(); toast('Đã áp dụng giá ' + money(it.price)); };
  };
  $$('#lpk [data-k]', sh).forEach(b => b.onclick = () => { kind = b.dataset.k; sel = null; $$('#lpk .pill', sh).forEach(x => x.classList.toggle('on', x === b)); draw(); });
  draw();
}
async function fillLast(box, it, t, redraw) {
  let r; try { r = await rpc('bh_last_prices', { p_product: it.product_id, p_customer: t.customer || null }); } catch (e) { box.innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
  if (!box.isConnected) return;
  if (r.denied) { box.innerHTML = '<p class="mute">Bạn chưa được cấp quyền xem giá bán các ngày trước.</p>'; return; }
  const cu = t.customer ? S.customers.find(c => c.id === t.customer) : null;
  r.any = r.any || (r.recent || [])[0]; r.cust = r.cust || (r.recent_cust || [])[0];
  const card = (lbl, x) => x ? `<div class="lpc"><span>${lbl}</span><b>${money(x.price)}</b><small>${esc(x.code)} · ${dt(x.at)} · SL ${qtyF(x.qty)}${x.unit ? ' ' + esc(x.unit) : ''}</small>${can('sua_gia') ? `<button class="btn sm" data-ap="${x.price}">Áp dụng giá này</button>` : ''}</div>` : `<div class="lpc mute"><span>${lbl}</span><b>—</b><small>Chưa bán lần nào</small></div>`;
  box.innerHTML = `<div class="lpw">${cu ? card('Lần gần nhất bán cho ' + esc(cu.name), r.cust) : ''}${card('Lần gần nhất (mọi khách)', r.any)}</div>
    ${(r.recent || []).length ? table(r.recent, [{ t: 'Hóa đơn', r: x => esc(x.code) }, { t: 'Thời gian', r: x => dt(x.at) }, { t: 'Khách hàng', r: x => esc(x.who || 'Khách lẻ') }, { t: 'SL', n: 1, r: x => qtyF(x.qty) }, { t: 'Giá bán', n: 1, r: x => `<b>${money(x.price)}</b>` }]).html : ''}`;
  $$('[data-ap]', box).forEach(b => b.onclick = () => { it.price = +b.dataset.ap; it.discount = 0; closeModal(); redraw(); toast('Đã áp dụng giá ' + money(it.price)); });
}
// Sửa thành tiền 1 dòng: đơn giá = thành tiền ÷ số lượng (bỏ giảm giá dòng)
function editTotal(it, t, k) {
  const cur = (it.price - lineDisc(t, it, k)) * it.qty;
  const sh = openModal(`${modalHead('Sửa thành tiền', esc(it.name) + ' · SL ' + qtyF(it.qty))}
    <label class="f"><span>Thành tiền</span><input class="money" id="ltt" value="${money(cur)}"></label>
    <p class="mute small">Đơn giá sẽ tự tính lại = thành tiền ÷ số lượng.</p>
    <div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="ltok">Xong</button></div>`);
  const inp = $('#ltt', sh); setTimeout(() => inp.select(), 50);
  const done = () => {
    const v = parseMoney(inp.value);
    if (it.qty > 0) {
      // Nếu dòng đang được khuyến mại theo %, nâng đơn giá tương ứng để thành tiền sau khuyến mại đúng số đã nhập
      const d0 = t.use_promo === false ? 0 : promoLine(t, k), r = d0 > 0 && it.price > 0 ? Math.min(0.95, d0 / it.price) : 0;
      it.price = Math.round(v / it.qty / (1 - r)); it.discount = 0;
    }
    save(); closeModal(); drawCart(); drawRight();
  };
  $('#ltok', sh).onclick = done; inp.onkeydown = e => { if (e.key === 'Enter') done(); };
}
function editLine(it) {
  const sh = openModal(`${modalHead(esc(it.name), esc(it.code))}
    <label class="f"><span>Đơn giá</span><input class="money" id="lp" value="${money(it.price)}"></label>
    <label class="f"><span>Giảm giá</span><div class="row"><input class="money grow" id="ld" value="${money(it.discount || 0)}"><select id="lt"><option value="d">VND</option><option value="p">%</option></select></div></label>
    <div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="lok">Xong</button></div>`);
  $('#lok', sh).onclick = () => { const price = parseMoney($('#lp', sh).value); let d = parseMoney($('#ld', sh).value); if ($('#lt', sh).value === 'p') d = Math.round(price * Math.min(d, 100) / 100); it.price = price; it.discount = Math.min(d, price); save(); closeModal(); drawCart(); drawRight(); };
}
function drawGrid(box) {
  const t = T();
  const cats = S.cats.filter(c => S.products.some(p => p.active && p.category_id === c.id));
  box.innerHTML = `<div class="pgw"><div class="chips pcats">${[['', 'Tất cả'], ...cats.map(c => [String(c.id), c.name])].map(([k, l]) => `<button class="chip${String(P.cat || '') === k ? ' on' : ''}" data-c="${k}">${esc(l)}</button>`).join('')}</div>
    <div class="pgrid">${S.products.filter(p => p.active && p.sell_direct !== false && (!P.cat || String(p.category_id) === P.cat)).slice(0, 200).map(p => `<button class="pc" data-id="${p.id}">${p.image ? `<img class="pcimg" src="${imgUrl(p.image)}" alt="" loading="lazy">` : ''}<span class="pcn">${esc(p.name)}</span><span class="pcp">${money(priceFor(p, t))}</span>${p.track_stock && p.kind === 'hang' ? `<span class="pcs${p.stock <= 0 ? ' red' : ''}">Tồn: ${qtyF(p.stock)}</span>` : ''}</button>`).join('') || '<p class="mute">Chưa có hàng hóa.</p>'}</div></div>`;
  $$('.pcats .chip', box).forEach(b => b.onclick = () => { P.cat = b.dataset.c; save(); drawGrid(box); });
  $$('.pc', box).forEach(b => b.onclick = () => { add(S.products.find(p => p.id === +b.dataset.id)); if (matchMedia('(pointer:fine)').matches) $('#psq').focus(); });
}

// ---------- bảng bên phải ----------
function custHtml(t) {
  const cust = t.customer ? S.customers.find(x => x.id === t.customer) : null;
  return `<div class="pcust">${cust ? `<div class="custsel"><div><b>${esc(cust.name)}</b>${(() => { const tr = tierOf(cust); return tr ? ` <span class="bdg tier">${esc(tr.name)}${tr.pct ? ' −' + tr.pct + '%' : ''}</span>` : ''; })()}<div class="mute small">${esc(cust.phone || cust.code)}${cust.debt ? ` · Nợ: <span class="red">${money(cust.debt)}</span>` : ''}${cust.debt_limit != null ? ` · Hạn mức: ${money(cust.debt_limit)}` : ''}${OD[cust.id] ? `<div class="red b small">Nợ quá hạn ${money(OD[cust.id].over)}${OD[cust.id].age ? ` · khoản cũ nhất ${OD[cust.id].age} ngày` : ''} (được nợ ${OD[cust.id].days} ngày)</div>` : ''}</div></div><button class="btn sm ol" id="chist" type="button">Lịch sử</button><button class="x" id="cclr" aria-label="Bỏ khách">×</button></div>`
    : `<div class="srch grow">${icon('user')}<input id="pcust" placeholder="Tìm khách hàng (F4)" autocomplete="off"></div><button class="btn icon" id="cadd" title="Thêm khách hàng">+</button>`}</div>
    ${PB.length ? `<select id="ppb" class="wide"><option value="">Bảng giá chung</option>${PB.map(b => `<option value="${b.id}"${t.pricebook === b.id ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}</select>` : ''}`;
}
function payHtml(t, c) {
  const edit = can('sua_gia'), dh = t.type === 'dh', giao = t.mode === 'giao';
  const diff = c.paid - c.need;
  const sugg = [...new Set([c.need, ...[10000, 20000, 50000, 100000, 200000, 500000].map(m => Math.ceil(c.need / m) * m)])].filter(v => v >= c.need && v > 0).sort((a, b) => a - b).slice(0, 5);
  return `<div class="sumrow"><span>Tổng tiền hàng <span class="cnt">${qtyF(c.cnt)}</span></span><b>${money(c.sub)}</b></div>
    ${edit ? `<div class="sumrow"><span>Giảm giá</span><span class="dbox"><input class="money" id="pdis" value="${t.discount ? (t.dPct ? t.discount : money(t.discount)) : ''}" placeholder="0"><button class="tg" id="pdt">${t.dPct ? '%' : 'VND'}</button></span></div>` : ''}
    ${c.disc && t.dPct ? `<div class="sumrow mute small"><span></span><span>−${money(c.disc)}</span></div>` : ''}
    ${(c.v.applied || []).length && t.use_promo !== false ? `<div class="sumrow promo1"><span>${icon('gift')} Khuyến mại <span class="small green" title="${esc(c.v.applied.map(a => a.name).join(', '))}">${esc(c.v.applied.map(a => a.name).join(', '))}</span></span><span class="nowrap">${c.promoInv ? `<b class="green">−${money(c.promoInv)}</b> ` : ''}<button class="lnk small" id="pnopromo" title="Không áp dụng khuyến mại">Bỏ</button></span></div>` : t.use_promo === false ? '<div class="sumrow small"><span class="mute">Không áp dụng khuyến mại</span><button class="lnk small" id="pyespromo">Áp dụng lại</button></div>' : ''}
    ${(() => { const used = MORE || t.voucher || (t.surcharges || []).length || t.points_used; const has = true; return has ? `<div class="pextra"${used ? '' : ' hidden'}>
    <div class="sumrow"><span>Voucher</span><span class="dbox"><input id="pvc" placeholder="Nhập mã" value="${esc(t.voucher || '')}" autocapitalize="characters">${c.vdisc ? `<b class="green">−${money(c.vdisc)}</b>` : ''}</span></div>
    ${t.voucher && c.v.voucher && !c.v.voucher.ok && c.v.sig === sigOf(t) ? `<div class="small red">${esc(c.v.voucher.msg)}</div>` : ''}
    ${t.customer && (c.v.loyalty || {}).enabled ? `<div class="sumrow"><span>Đổi điểm <span class="mute small">(có ${qtyF(c.v.points || 0)} điểm)</span></span><span class="dbox"><input id="ppts" inputmode="numeric" value="${t.points_used || ''}" placeholder="0">${c.pdisc ? `<b class="green">−${money(c.pdisc)}</b>` : ''}</span></div>` : ''}
    ${(c.v.surcharges || []).length ? `<div class="sumrow"><span>Thu khác</span><span class="chips">${c.v.surcharges.map(x => `<button class="chip${(t.surcharges || []).includes(x.id) ? ' on' : ''}" data-sur="${x.id}">${esc(x.name)}</button>`).join('')}</span></div>${c.sur ? `<div class="sumrow mute small"><span></span><span>+${money(c.sur)}</span></div>` : ''}` : ''}
    </div>${used ? '' : `<div class="sumrow small"><button class="lnk small" id="pmore">+ Voucher${t.customer && (c.v.loyalty || {}).enabled ? ', đổi điểm' : ''}${(c.v.surcharges || []).length ? ', thu khác' : ''}</button><span></span></div>`}` : ''; })()}
    ${giao ? `<div class="sumrow"><span>Phí giao hàng</span><input class="money" id="pship" value="${money(c.ship)}"></div>` : ''}
    <div class="sumrow big"><span>Khách cần trả</span><b class="pri-t">${money(c.total)}</b></div>
    ${t.deposit ? `<div class="sumrow"><span>Đã cọc (${esc(t.order_code)})</span><b>${money(t.deposit)}</b></div>` : ''}
    ${dh && t.depositOld ? `<div class="sumrow"><span>Đã cọc trước đó</span><b>${money(t.depositOld)}</b></div>` : ''}
    <div class="sumrow"><span>${dh ? 'Khách cọc thêm' : giao ? 'Khách trả trước' : 'Khách thanh toán'}</span><input class="money paid" id="ppaid" value="${money(c.paid)}"${t.payments ? ' readonly' : ''}></div>
    ${t.payments ? `<div class="paylist">${t.payments.filter(x => x.amount).map(x => `<div class="sumrow small"><span>${METHODS[x.method]}</span><span>${money(x.amount)}</span></div>`).join('')}<button class="lnk small" id="pmulti">Sửa</button> · <button class="lnk small" id="pmclr">Bỏ</button></div>` : `<div class="meth rads">${Object.entries(METHODS).map(([k, l]) => `<button class="rd${t.method === k ? ' on' : ''}" data-pm="${k}" role="radio" aria-checked="${t.method === k}">${k === 'vi' ? 'Ví' : l}</button>`).join('')}${dh ? '' : '<button class="rdm" id="pmulti" title="Thanh toán nhiều phương thức">⋮</button>'}</div>`}
    ${!dh && !giao && t.method === 'tien_mat' && sugg.length > 1 ? `<div class="sugg">${sugg.map(v => `<button class="chip" data-v="${v}">${money(v)}</button>`).join('')}</div>` : ''}
    ${t.method !== 'tien_mat' && qrUrl(1, '') && (c.paid || c.need) > 0 ? `<button class="btn wide" id="pqr">${icon('qr')} Hiện mã QR chuyển khoản</button>` : ''}
    ${dh ? `<div class="sumrow mute"><span>Còn lại khi giao</span><b>${money(Math.max(0, c.total - (t.depositOld || 0) - c.paid))}</b></div>`
      : giao ? `<div class="sumrow amber"><span>Thu hộ (COD)</span><b>${money(Math.max(0, c.need - c.paid))}</b></div>`
      : `<div class="sumrow ${diff < 0 ? 'red' : ''}"><span>${diff < 0 ? (t.customer ? 'Tính vào công nợ' : 'Khách còn thiếu') : 'Tiền thừa trả khách'}</span><b>${money(Math.abs(diff))}</b></div>`}`;
}
function deliveryHtml(t) {
  const d = t.delivery;
  return `<div class="dlv"><h3>${icon('truck')} Thông tin giao hàng</h3>
    <div class="row"><input id="dr" placeholder="Tên người nhận" value="${esc(d.receiver || '')}"><input id="dp" placeholder="Số điện thoại" inputmode="tel" value="${esc(d.phone || '')}"></div>
    <input id="da" class="wide" placeholder="Địa chỉ giao hàng" value="${esc(d.address || '')}">
    <div class="row"><select id="ds" class="grow"><option value="">Tự giao / chưa chọn đối tác</option>${SHIP.map(s => `<option value="${s.id}"${d.shipper_id === s.id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select><button class="btn icon" id="dsadd" title="Thêm đối tác giao hàng">+</button></div>
    <input id="dn" class="wide" placeholder="Ghi chú cho người giao" value="${esc(d.note || '')}"></div>`;
}
function drawRight() {
  if (T().type === 'th') return drawReturnRight(T());
  refreshPromo();
  const t = T(), c = calc(t), el = $('#posr'), dh = t.type === 'dh';
  try { showCart(t, c); } catch (e) { /* bỏ qua */ }
  const head = `<div class="prhead"><div class="prwho"><b>${esc(S.me.name)}</b><span class="mute small" id="pclock">${new Date().toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })}</span></div><button class="x pclose" id="prclose" aria-label="Đóng">×</button></div>`;
  const btn = `<button class="btn pri xl" id="ppay"${t.items.length ? '' : ' disabled'}>${dh ? (t.order_id ? 'CẬP NHẬT ĐẶT HÀNG' : 'ĐẶT HÀNG') : 'THANH TOÁN'} <small>F9</small></button>`;
  const printChk = `<label class="chk small"><input type="checkbox" id="pprint"${P.print ? ' checked' : ''}> In ${dh ? 'phiếu' : 'hóa đơn'} sau khi ${dh ? 'lưu' : 'thanh toán'}</label>`;
  if ((t.mode === 'thuong' || t.mode === 'giao') && !isPhone()) {
    el.innerHTML = `${head}${custHtml(t)}<div id="pgridR" class="grow-y"></div><div class="pfoot"><div class="sumrow big"><span>Khách cần trả</span><b class="pri-t">${money(c.total)}</b></div><button class="btn pri xl" id="popen"${t.items.length ? '' : ' disabled'}>${dh ? 'ĐẶT HÀNG' : 'THANH TOÁN'} <small>F9</small></button></div>`;
    drawGrid($('#pgridR', el));
    bindCust(el, t, () => drawRight());
    $('#popen', el).onclick = () => payModal();
  } else {
    el.innerHTML = `${head}${custHtml(t)}${t.mode === 'giao' ? deliveryHtml(t) : ''}<div class="paybox">${payHtml(t, c)}</div><div class="payfoot">${printChk}${btn}</div>`;
    bindRight(el, t, c);
  }
  $('#posbar').innerHTML = `<button class="btn pri xl" id="pbar"${t.items.length ? '' : ' disabled'}><span>${qtyF(c.cnt)} món</span><b>${money(c.total)} đ</b><span>${dh ? 'Đặt hàng' : 'Thanh toán'} ›</span></button>`;
  $('#pbar').onclick = () => $('#pos').classList.add('showpay');
  const pc = $('#prclose', el); if (pc) pc.onclick = () => $('#pos').classList.remove('showpay');
}
function payModal() {
  const t = T(), c = calc(t);
  const sh = openModal(`${modalHead(t.type === 'dh' ? 'Đặt hàng' : 'Thanh toán', esc(t.name))}${custHtml(t)}${t.mode === 'giao' ? deliveryHtml(t) : ''}<div class="paybox">${payHtml(t, c)}</div><label class="chk small"><input type="checkbox" id="pprint"${P.print ? ' checked' : ''}> In sau khi lưu</label><button class="btn pri xl wide" id="ppay">${t.type === 'dh' ? 'ĐẶT HÀNG' : 'THANH TOÁN'} <small>F9</small></button>`, { onClose: () => drawRight() });
  bindRight(sh, t, c, () => { closeModal(); payModal(); });
}
// Ô tìm khách: hiện nợ ngay dưới tên + nút Lịch sử; bấm tên khách đã chọn để xem thông tin, lịch sử mua
function bindCust(el, t, redraw) {
  const cc = $('#cclr', el); if (cc) cc.onclick = () => { t.customer = null; save(); redraw(); };
  const cn = $('.custsel b', el); if (cn && t.customer) { cn.classList.add('lnk'); cn.title = 'Xem thông tin, lịch sử mua'; cn.onclick = () => import('./partners.js').then(x => x.customerCard(t.customer, 'info')); }
  const ch = $('#chist', el); if (ch) ch.onclick = () => import('./partners.js').then(x => x.customerCard(t.customer, 'hist'));
  const ci = $('#pcust', el);
  if (!ci) return;
  picker(ci, { list: () => S.customers, text: x => x.name, keys: x => (x.phone || '') + ' ' + x.code,
    html: x => `<b>${esc(x.name)}</b> <span class="mute small">${esc(x.code || '')}</span>`,
    sub: x => `${esc(x.phone || '')}${x.phone ? ' · ' : ''}Nợ: <b class="${x.debt > 0 ? 'red' : 'mute'}">${money(x.debt || 0)}</b>`,
    action: { label: 'Lịch sử', fn: x => import('./partners.js').then(m => m.customerCard(x.id, 'hist')) },
    extra: '+ Thêm khách hàng mới', onExtra: v => quickCustomer(v, redraw),
    onPick: x => { t.customer = x.id; if (x.debt > 0) rpc('bh_debt_overdue', { p_id: x.id }).then(l => { if (l && l[0]) { OD[x.id] = l[0]; toast(`${x.name} đang nợ quá hạn ${money(l[0].over)}`, true); drawAll(); } }).catch(() => {}); const gpb = x.pricebook_id || groupBook(x); if (gpb && gpb !== t.pricebook) { setPricebook(t, gpb); if (!x.pricebook_id) toast('Đã chuyển sang bảng giá ' + ((PB.find(b => b.id === gpb) || {}).name || '') + ' của nhóm ' + x.grp); } if (t.mode === 'giao') { t.delivery.receiver = t.delivery.receiver || x.name; t.delivery.phone = t.delivery.phone || x.phone; t.delivery.address = t.delivery.address || x.address; } save(); drawCart(); redraw(); } });
  const ca = $('#cadd', el); if (ca) ca.onclick = () => quickCustomer('', redraw);
}
function bindRight(el, t, c, rerender) {
  const redraw = rerender || (() => drawRight());
  moneyInputs(el);
  bindCust(el, t, redraw);
  const pb = $('#ppb', el); if (pb) pb.onchange = () => { setPricebook(t, pb.value ? +pb.value : null); save(); drawCart(); redraw(); };
  const pd = $('#pdis', el);
  if (pd) { if (t.dPct) { pd.classList.remove('money'); pd.inputMode = 'decimal'; } pd.onchange = () => { t.discount = t.dPct ? Math.min(100, parseQty(pd.value)) : parseMoney(pd.value); t.paid = null; save(); redraw(); }; $('#pdt', el).onclick = () => { t.dPct = !t.dPct; t.discount = 0; save(); redraw(); }; }
  const ps = $('#pship', el); if (ps) ps.onchange = () => { t.delivery.ship_fee = parseMoney(ps.value); save(); redraw(); };
  const pp = $('#ppaid', el); pp.onchange = () => { if (t.payments) return; t.paid = pp.value.trim() === '' ? null : parseMoney(pp.value); save(); redraw(); };
  const vc = $('#pvc', el); if (vc) vc.onchange = () => { t.voucher = vc.value.trim().toUpperCase(); save(); refreshPromo(); redraw(); };
  const pt = $('#ppts', el); if (pt) pt.onchange = () => { t.points_used = Math.max(0, parseInt(pt.value) || 0); t.paid = null; save(); redraw(); };
  $$('[data-sur]', el).forEach(b => b.onclick = () => { const id = +b.dataset.sur; t.surcharges = (t.surcharges || []).includes(id) ? t.surcharges.filter(x => x !== id) : [...(t.surcharges || []), id]; t.surInit = 1; t.paid = null; save(); redraw(); });
  const pmo = $('#pmore', el); if (pmo) pmo.onclick = () => { MORE = true; redraw(); };
  const np = $('#pnopromo', el); if (np) np.onclick = () => { t.use_promo = false; save(); drawCart(); redraw(); };
  const yp = $('#pyespromo', el); if (yp) yp.onclick = () => { t.use_promo = true; save(); drawCart(); redraw(); };
  const pm = $('#pmulti', el); if (pm) pm.onclick = () => multiPay(t, c, redraw);
  const pmc = $('#pmclr', el); if (pmc) pmc.onclick = () => { t.payments = null; save(); redraw(); };
  pp.onkeydown = e => { if (e.key === 'Enter') { pp.onchange(); pay(); } };
  $$('[data-pm]', el).forEach(b => b.onclick = () => { t.method = b.dataset.pm; save(); redraw(); });
  $$('.sugg .chip', el).forEach(b => b.onclick = () => { t.paid = +b.dataset.v; save(); redraw(); });
  const qb = $('#pqr', el); if (qb) qb.onclick = () => { const amt = c.paid || c.need; openModal(`${modalHead('Chuyển khoản', money(amt) + ' đ')}<img class="qrbig" src="${qrUrl(amt, t.name)}" alt="Mã QR"><p class="center-t mute small">${esc((S.shop.bank || {}).name || '')} – ${esc((S.shop.bank || {}).acc || '')}</p>`); };
  [['dr', 'receiver'], ['dp', 'phone'], ['da', 'address'], ['dn', 'note']].forEach(([id, k]) => { const i = $('#' + id, el); if (i) i.onchange = () => { t.delivery[k] = i.value.trim(); save(); }; });
  const ds = $('#ds', el); if (ds) ds.onchange = () => { t.delivery.shipper_id = ds.value ? +ds.value : null; save(); };
  const dsa = $('#dsadd', el); if (dsa) dsa.onclick = () => import('./partners.js').then(x => x.shipperForm(null, r => { if (r) { SHIP.push(r); t.delivery.shipper_id = r.id; save(); redraw(); } }));
  const pr = $('#pprint', el); if (pr) pr.onchange = e => { P.print = e.target.checked; save(); };
  const pb2 = $('#ppay', el); if (pb2) pb2.onclick = pay;
}
function setPricebook(t, id) {
  t.pricebook = id;
  t.items.forEach(i => { if (i.discount || i.unit_id) return; const p = S.products.find(x => x.id === i.product_id); if (p) i.price = priceFor(p, t); });
}
function quickCustomer(name, redraw) {
  const isPh = /^[\d\s+.]{8,}$/.test(name);
  const sh = openModal(`${modalHead('Thêm khách hàng')}<label class="f"><span>Tên khách hàng</span><input id="qn" value="${isPh ? '' : esc(name)}"></label><label class="f"><span>Điện thoại</span><input id="qp" inputmode="tel" value="${isPh ? esc(name) : ''}"></label><label class="f"><span>Địa chỉ</span><input id="qa"></label><p class="err" id="qerr"></p><div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="qok">Lưu</button></div>`);
  $('#qok', sh).onclick = async e => {
    const n = $('#qn', sh).value.trim(); if (!n) { $('#qerr', sh).textContent = 'Nhập tên khách'; return; }
    busy(e.target, true);
    try { const r = ok(await sb.from('bh_customers').insert({ name: n, phone: $('#qp', sh).value.trim(), address: $('#qa', sh).value.trim() }).select().single()); S.customers.push(r); const t = T(); t.customer = r.id; if (t.mode === 'giao') { t.delivery.receiver = t.delivery.receiver || r.name; t.delivery.phone = t.delivery.phone || r.phone; t.delivery.address = t.delivery.address || r.address; } save(); closeModal(); redraw(); toast('Đã thêm khách ' + r.name); }
    catch (er) { $('#qerr', sh).textContent = er.message; busy(e.target, false); }
  };
}

let paying = false;
async function pay() {
  if (T().type === 'th') return submitReturn();
  const t = T(); if (!t.items.length || paying) return;
  if ((t.mode === 'thuong' || t.mode === 'giao') && !isPhone() && !document.querySelector('.modal #ppay')) return payModal();
  const c = calc(t), dh = t.type === 'dh', giao = t.mode === 'giao';
  if (!dh && !giao && c.paid < c.need && !t.customer) { toast('Khách lẻ phải trả đủ. Chọn khách hàng để ghi nợ.', true); return; }
  if (giao && !t.delivery.address && !t.customer) { toast('Nhập địa chỉ giao hàng', true); return; }
  // Cảnh báo bán thấp hơn giá vốn (Thiết lập → Giao dịch)
  if (!dh && S.shop.warnBelowCost !== false) {
    const low = t.items.filter((i, k) => { const p = S.products.find(x => x.id === i.product_id); if (!p || !p.cost || !(i.qty > 0)) return false; return (i.price - lineDisc(t, i, k)) / (+(i.rate || 1)) < p.cost; });
    if (low.length && !await confirmBox(`Có <b>${low.length}</b> mặt hàng đang bán <b>thấp hơn giá vốn</b>:<br>${low.slice(0, 5).map(i => esc(i.name)).join('<br>')}${low.length > 5 ? '<br>…' : ''}<br><br>Vẫn tiếp tục thanh toán?`, 'Vẫn thanh toán', false)) return;
  }
  const btn = document.querySelector('.modal #ppay') || $('#ppay'); paying = true; busy(btn, true);
  const items = t.items.map((i, k) => ({ product_id: i.product_id, qty: i.qty, price: i.price, discount: dh ? (i.discount || 0) : lineDisc(t, i, k), unit_id: i.unit_id || null, serials: i.serials || undefined, note: i.note || undefined })).filter(i => i.qty > 0);
  if (!items.length) { toast('Các mặt hàng đang có số lượng 0', true); paying = false; busy(btn, false); return; }
  const delivery = giao ? { ...t.delivery } : null;
  try {
    let r;
    if (dh) r = await rpc('bh_order_save', { p: { id: t.order_id, items, customer_id: t.customer, discount: c.disc, deposit: c.paid, method: t.method, note: t.note || '', delivery, pricebook_id: t.pricebook } });
    else {
      if (!t.client_ref) { t.client_ref = newRef(); save(); }
      const payload = { client_ref: t.client_ref, items, customer_id: t.customer, discount: c.disc, paid: Math.min(c.paid, c.need), method: t.method, note: t.note || '', order_id: t.order_id, pricebook_id: t.pricebook, delivery,
        use_promo: t.use_promo !== false, voucher: t.voucher || '', points_used: c.pts || 0, surcharges: t.surcharges || [], payments: t.payments ? t.payments.filter(x => x.amount > 0) : null };
      try { r = t.replace ? await rpc('bh_invoice_edit', { p_old: t.replace.id, p: payload }) : await rpc('bh_checkout', { p: payload }); if (t.replace) toast(`Đã lưu thay đổi hóa đơn ${r.code}`, 6000); }
      catch (e) {
        if (!isNetErr(e)) throw e;
        const cu = S.customers.find(x => x.id === t.customer);
        r = { code: queueSale(payload, { total: c.need, customer: cu ? cu.name : 'Khách lẻ' }), total: c.need, offline: true };
      }
    }
    if (!dh) t.items.forEach(i => { const p = S.products.find(x => x.id === i.product_id); if (p && p.track_stock) p.stock = +(p.stock - i.qty * (i.rate || 1)).toFixed(3); });
    if (P.print) {
      if (dh) printHtml(orderHtml(t, c, r.code), { size: S.shop.paper || '80mm', copies: S.shop.copies || 1 });
      else if (r.offline) printHtml(orderHtml(t, c, r.code, 'HÓA ĐƠN BÁN HÀNG', 'Hóa đơn tạm – sẽ được ghi vào hệ thống khi có mạng'), { size: S.shop.paper || '80mm', copies: S.shop.copies || 1 });
      else {
        const inv = ok(await sb.from('bh_invoices').select('*').eq('id', r.id).single()), its = ok(await sb.from('bh_invoice_items').select('*').eq('invoice_id', r.id).order('id'));
        const cu = S.customers.find(x => x.id === inv.customer_id); inv.given = c.paid + (t.deposit || 0); inv.customer_phone = cu ? cu.phone : '';
        await withOldDebt(inv, 'kh');
        printHtml(receiptHtml(inv, its), { size: S.shop.paper || '80mm', copies: S.shop.copies || 1 });
      }
    }
    if (!dh) showThanks(r.total);
    if (r.offline) toast(`Mất mạng – đã lưu hóa đơn tạm ${r.code} trên máy, sẽ tự gửi khi có mạng`, true); else
    toast(dh ? `Đã lưu phiếu đặt ${r.code}` : `Đã thanh toán ${r.code} – ${money(r.total)} đ${r.cod ? ` (thu hộ ${money(r.cod)})` : ''}${r.points ? ` · khách được +${r.points} điểm` : ''}`);
    if (document.querySelector('.modal #ppay')) closeModal();
    const type = t.type; P.tabs.splice(P.cur, 1);
    if (!P.tabs.length) P.n = { hd: 0, dh: 0 };
    if (!P.tabs.length || type === 'hd') { const fresh = newTab('hd', nextName('hd')); fresh.mode = t.mode === 'giao' ? (S.shop.posMode || 'nhanh') : t.mode; P.tabs.splice(Math.min(P.cur, P.tabs.length), 0, fresh); }
    P.cur = Math.min(P.cur, P.tabs.length - 1); save();
    $('#pos').classList.remove('showpay'); drawAll();
    loadProducts().catch(() => {}); if (t.customer) loadCustomers().catch(() => {});
    if (matchMedia('(pointer:fine)').matches) $('#psq').focus();
  } catch (e) { fail(e); busy(btn, false); } finally { paying = false; }
}
function orderHtml(t, c, code, title = 'PHIẾU ĐẶT HÀNG', note = '') {
  const cu = S.customers.find(x => x.id === t.customer), sh = S.shop;
  return `<h1>${esc(sh.name || 'Cửa hàng')}</h1>${sh.address ? `<div class="c s">${esc(sh.address)}</div>` : ''}${sh.phone ? `<div class="c s">ĐT: ${esc(sh.phone)}</div>` : ''}<div class="line"></div><div class="c b big">${title}</div>${note ? `<div class="c s">${esc(note)}</div>` : ''}<div class="c s">Số: ${esc(code)} – ${new Date().toLocaleString('vi-VN')}</div>
    <div class="s">Khách: ${esc(cu ? cu.name : 'Khách lẻ')}${cu && cu.phone ? ' – ' + esc(cu.phone) : ''}</div>
    <table><thead><tr><th>Hàng</th><th class="r">SL</th><th class="r">Đ.giá</th><th class="r">T.tiền</th></tr></thead><tbody>${t.items.map(i => `<tr><td colspan="4">${esc(i.name)}</td></tr><tr><td></td><td class="r">${qtyF(i.qty)}</td><td class="r">${money(i.price - (i.discount || 0))}</td><td class="r">${money((i.price - (i.discount || 0)) * i.qty)}</td></tr>`).join('')}</tbody></table>
    <div class="line"></div><table><tr><td>Tổng tiền hàng</td><td class="r">${money(c.sub)}</td></tr>${c.disc ? `<tr><td>Giảm giá</td><td class="r">-${money(c.disc)}</td></tr>` : ''}${c.ship ? `<tr><td>Phí giao hàng</td><td class="r">${money(c.ship)}</td></tr>` : ''}<tr class="b big"><td>Tổng cộng</td><td class="r">${money(c.total)}</td></tr><tr><td>Đã cọc</td><td class="r">${money((t.depositOld || 0) + c.paid)}</td></tr></table>
    <div class="line"></div><div class="c s">${esc(sh.footer || 'Cảm ơn quý khách!')}</div>`;
}

function multiPay(t, c, redraw) {
  const cur = t.payments || [{ method: t.method || 'tien_mat', amount: c.need }];
  const sh = openModal(`${modalHead('Thanh toán nhiều phương thức', 'Khách cần trả ' + money(c.need))}${Object.entries(METHODS).map(([k, l]) => `<label class="sumrow"><span>${l}</span><input class="money mp" data-m="${k}" value="${money((cur.find(x => x.method === k) || {}).amount || 0)}"></label>`).join('')}
    <div class="sumrow big"><span>Tổng khách trả</span><b id="mpt"></b></div><div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="mpok">Xong</button></div>`);
  const upd = () => { const v = $$('.mp', sh).reduce((s, i) => s + parseMoney(i.value), 0); $('#mpt', sh).textContent = money(v) + (v < c.need ? ` (thiếu ${money(c.need - v)})` : v > c.need ? ` (thừa ${money(v - c.need)})` : ''); };
  $$('.mp', sh).forEach(i => i.addEventListener('input', upd)); upd();
  $('#mpok', sh).onclick = () => { const arr = $$('.mp', sh).map(i => ({ method: i.dataset.m, amount: parseMoney(i.value) })).filter(x => x.amount > 0); t.payments = arr.length ? arr : null; save(); closeModal(); redraw(); };
}

// ======================= TRẢ HÀNG (giống KiotViet: tab trả hàng ngay trong màn hình bán hàng) =======================
// Tab loại 'th': t.inv (hóa đơn gốc, null = trả nhanh), t.ret (hàng trả), t.items (hàng đổi), t.fee (phí trả hàng), t.refund (tiền trả khách)
function retTab(inv, lines) {
  const t = newTab('hd', 0);
  Object.assign(t, { type: 'th', name: inv ? 'Trả hàng ' + inv.code : 'Trả nhanh', inv: inv ? { id: inv.id, code: inv.code, customer_id: inv.customer_id, customer_name: inv.customer_name, subtotal: +inv.subtotal, total: +inv.total, ship_fee: +(inv.ship_fee || 0), surcharge: +(inv.surcharge || 0), returned: +(inv.returned || 0), created_at: inv.created_at } : null,
    ret: lines || [], customer: inv ? inv.customer_id : null, fee: 0, refund: null, addTo: inv ? 'doi' : 'ret', mode: 'nhanh' });
  return t;
}
async function openReturnTab(invId) {
  try {
    const inv = ok(await sb.from('bh_invoices').select('*').eq('id', invId).single());
    if (inv.status !== 'done') return toast('Hóa đơn đã hủy, không trả hàng được', true);
    const its = ok(await sb.from('bh_invoice_items').select('*').eq('invoice_id', invId).order('id'));
    const lines = its.filter(i => +i.qty - +(i.returned_qty || 0) > 0).map(i => ({ item_id: i.id, product_id: i.product_id, code: i.code, name: i.name, unit: i.unit, max: +i.qty - +(i.returned_qty || 0), sold: +i.qty, qty: 0, price: +i.price - +(i.discount || 0), gift: i.gift, serials: i.serials && i.serials.length ? [] : undefined, allSerials: i.serials || [] }));
    if (!lines.length) return toast('Hóa đơn ' + inv.code + ' đã trả hết hàng', true);
    const ex = P.tabs.findIndex(x => x.type === 'th' && x.inv && x.inv.id === inv.id);
    if (ex >= 0) P.cur = ex; else { P.tabs.push(retTab(inv, lines)); P.cur = P.tabs.length - 1; }
    save(); drawAll();
  } catch (e) { fail(e); }
}
function openQuickReturn() { P.tabs.push(retTab(null, [])); P.cur = P.tabs.length - 1; save(); drawAll(); setTimeout(() => $('#psq') && $('#psq').focus(), 50); }
// Chọn hóa đơn trả hàng
function returnPicker() {
  if (!can('tra')) return toast('Bạn chưa được cấp quyền nhận trả hàng', true);
  const sh = openModal(`${modalHead('Chọn hóa đơn trả hàng')}<div class="row rpk"><div class="srch grow">${icon('search')}<input id="rq" placeholder="Theo mã hóa đơn, tên hoặc SĐT khách"></div>
    <div class="pills" id="rpt">${[['0', 'Hôm nay'], ['7', '7 ngày'], ['30', '30 ngày'], ['all', 'Toàn thời gian']].map(([k, l], i) => `<button class="pill${i === 1 ? ' on' : ''}" data-d="${k}">${l}</button>`).join('')}</div></div>
    <div id="rlist" class="mt"><div class="center"><div class="spin"></div></div></div>
    <div class="mfoot"><span class="mute small grow">Khách không mang hóa đơn? Dùng Trả nhanh.</span><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="rquick">⚡ Trả nhanh</button></div>`, { wide: true });
  let days = '7', tm;
  const load = async () => {
    const v = $('#rq', sh).value.trim().replace(/[,()%]/g, '');
    let q = sb.from('bh_invoices').select('id,code,created_at,staff,customer_id,customer_name,total,returned').eq('status', 'done').order('created_at', { ascending: false }).limit(50);
    if (days !== 'all') { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - +days); q = q.gte('created_at', d.toISOString()); }
    if (v) { const cs = S.customers.filter(c => (c.phone || '').includes(v)).map(c => c.id).slice(0, 30); q = q.or(`code.ilike.%${v}%,customer_name.ilike.%${v}%${cs.length ? `,customer_id.in.(${cs.join(',')})` : ''}`); }
    try {
      const L = ok(await q); const box = $('#rlist', sh); if (!box) return;
      box.innerHTML = L.length ? `<div class="tw"><table class="dt rpl"><thead><tr><th>Mã hóa đơn</th><th>Thời gian</th><th>Nhân viên</th><th>Khách hàng</th><th class="n">Tổng cộng</th><th></th></tr></thead><tbody>${L.map(r => `<tr data-id="${r.id}"><td><b>${esc(r.code)}</b>${r.returned ? ' <span class="bdg amber">Đã trả 1 phần</span>' : ''}</td><td>${dt(r.created_at)}</td><td>${esc(nameOf(r.staff))}</td><td>${esc(r.customer_name || 'Khách lẻ')}</td><td class="n">${money(r.total)}</td><td><button class="btn sm ol">Chọn</button></td></tr>`).join('')}</tbody></table></div>`
        : `<div class="lpempty">📭<p>${can('lichsu') ? 'Không tìm thấy hóa đơn' : 'Không tìm thấy hóa đơn (tài khoản của bạn chỉ xem được hóa đơn trong hôm nay)'}</p></div>`;
      $$('tr[data-id]', box).forEach(tr => tr.onclick = () => { closeModal(); openReturnTab(+tr.dataset.id); });
    } catch (e) { fail(e); }
  };
  $('#rq', sh).oninput = () => { clearTimeout(tm); tm = setTimeout(load, 300); };
  $$('#rpt [data-d]', sh).forEach(b => b.onclick = () => { days = b.dataset.d; $$('#rpt .pill', sh).forEach(x => x.classList.toggle('on', x === b)); load(); });
  $('#rquick', sh).onclick = () => { closeModal(); openQuickReturn(); };
  load(); setTimeout(() => $('#rq', sh).focus(), 50);
}
// Thêm hàng khi đang ở tab trả hàng: vào "hàng trả" (trả nhanh) hoặc "hàng đổi"
function addRet(p, n = 1, u = null) {
  const t = T();
  if (t.addTo === 'ret') {
    if (t.inv) return toast('Trả theo hóa đơn: chọn số lượng trả ở danh sách hàng của hóa đơn', true);
    if (p.track_serial) return toast(`"${p.name}" có Serial/IMEI: hãy trả theo hóa đơn để chọn đúng mã`, true);
    const e = t.ret.find(x => x.product_id === p.id); if (e) e.qty = +(e.qty + n).toFixed(3); else t.ret.push({ product_id: p.id, code: p.code, name: p.name, unit: p.unit, qty: n, price: +p.price, max: null });
  } else {
    if (!can('ban')) return toast('Bạn chưa được cấp quyền bán hàng để đổi hàng', true);
    if (p.track_serial) return toast(`"${p.name}" có Serial/IMEI: hãy bán ở hóa đơn thường`, true);
    const price = u ? u.price : priceFor(p, t), e = t.items.find(x => x.product_id === p.id && (x.unit_id || null) === (u ? u.id : null));
    if (e) e.qty = +(e.qty + n).toFixed(3); else t.items.push({ product_id: p.id, name: p.name, code: p.code, unit: u ? u.unit : p.unit, unit_id: u ? u.id : null, rate: u ? +u.rate : 1, price, discount: 0, qty: n });
  }
  save(); drawCart(); drawRight(); drawTabs();
}
const retCalc = t => {
  const goods = t.ret.reduce((s, x) => s + Math.round(x.price * x.qty), 0);
  const ratio = t.inv && t.inv.subtotal ? Math.min(1, (t.inv.total - t.inv.ship_fee - t.inv.surcharge) / t.inv.subtotal) : 1;
  let val = Math.round(goods * ratio); if (t.inv) val = Math.min(val, t.inv.total - t.inv.returned);
  const fee = Math.min(Math.max(0, +t.fee || 0), val), need = val - fee;
  const x = t.items.reduce((s, i) => s + Math.round(i.price * i.qty), 0), xchg = t.items.some(i => i.qty > 0), net = x - need;
  return { goods, disc: goods - val, val, fee, need, x, xchg, net, cnt: t.ret.reduce((s, r) => s + (+r.qty || 0), 0) };
};
function drawReturnCart(t) {
  const el = $('#cart'), lines = (L, kind) => L.map((x, k) => {
    const p = S.products.find(y => y.id === x.product_id) || {};
    return `<div class="cl rl" data-kind="${kind}" data-k="${k}"><span class="ci mute">${k + 1}</span>
      <div class="cn"><span class="mute small">${esc(x.code || '')}</span> <b>${esc(x.name)}</b>${x.unit ? ` <span class="mute">(${esc(x.unit)})</span>` : ''}${kind === 'ret' && x.max != null ? ` <span class="cstk">Đã mua ${qtyF(x.sold)}${x.sold !== x.max ? ' · còn trả ' + qtyF(x.max) : ''}</span>` : ''}${x.gift ? ' <span class="bdg green">Tặng</span>' : ''}${kind === 'doi' && p.track_stock ? ` <span class="cstk">Tồn: ${qtyF(p.stock)}</span>` : ''}
        ${x.serials ? `<div class="sers"><button class="lnk rsr">${x.serials.length ? 'Serial: ' + esc(x.serials.join(', ')) : '+ Chọn Serial/IMEI trả'}</button></div>` : ''}</div>
      <div class="cq">${x.serials ? `<input class="qi" value="${qtyF(x.qty)}" readonly>` : `<button class="qb" data-d="-1">−</button><input class="qi qs" value="${qtyF(x.qty)}" inputmode="decimal"${x.max != null ? ` data-max="${x.max}"` : ''}><button class="qb" data-d="1">+</button>`}</div>
      <div class="cp">${kind === 'ret' && !t.inv ? `<input class="sm money rp" value="${money(x.price)}">` : money(x.price)}</div>
      <div class="ct"><b>${money(Math.round(x.price * x.qty))}</b></div>${kind === 'ret' && t.inv ? '<span></span>' : '<button class="cx" aria-label="Xóa">×</button>'}<span></span></div>`;
  }).join('');
  const c = retCalc(t);
  el.innerHTML = `<div class="rhead"><div><b>${t.inv ? 'Trả hàng / ' + esc(t.inv.code) : '⚡ Trả nhanh'}</b>${t.inv ? ` <span class="mute small">${esc(t.inv.customer_name || 'Khách lẻ')} · ${dt(t.inv.created_at)}</span>` : ''}</div>
      ${t.inv ? '<button class="lnk" id="rall">Trả tất cả</button>' : ''}</div>
    <div class="rsec"><h3>Hàng trả <span class="mute small">(${qtyF(c.cnt)})</span></h3>${t.ret.length ? `<div class="clh"><span>#</span><span>Hàng hóa</span><span>SL trả</span><span>Giá trả</span><span>Thành tiền</span><span></span></div>` + lines(t.ret, 'ret') : `<p class="mute small pad">Tìm hàng ở ô phía trên (F3) để thêm hàng khách trả.</p>`}</div>
    <div class="rsec"><div class="row"><h3 class="grow">Hàng đổi <span class="mute small">(khách lấy hàng mới – không bắt buộc)</span></h3>
      ${t.inv ? '' : `<div class="pills"><button class="pill${t.addTo === 'ret' ? ' on' : ''}" data-to="ret">Ô tìm thêm vào: Hàng trả</button><button class="pill${t.addTo === 'doi' ? ' on' : ''}" data-to="doi">Hàng đổi</button></div>`}</div>
      ${t.items.length ? lines(t.items, 'doi') : `<p class="mute small pad">${t.inv ? 'Tìm hàng ở ô phía trên để thêm hàng đổi.' : 'Chọn "Hàng đổi" rồi tìm hàng ở ô phía trên.'}</p>`}</div>`;
  moneyInputs(el); qtyArrows(el, { min: 0 });
  const redraw = () => { save(); drawCart(); drawRight(); drawTabs(); };
  $$('.rl', el).forEach(row => {
    const L = row.dataset.kind === 'ret' ? t.ret : t.items, x = L[+row.dataset.k], mx = x.max != null ? x.max : Infinity;
    $$('.qb', row).forEach(b => b.onclick = () => { x.qty = Math.min(mx, Math.max(0, +(x.qty + +b.dataset.d).toFixed(3))); redraw(); });
    const qi = $('.qi', row); if (!qi.readOnly) { qi.onfocus = () => setTimeout(() => qi.select(), 0); qi.onchange = () => { x.qty = Math.min(mx, Math.max(0, parseQty(qi.value) || 0)); redraw(); }; }
    const rp = $('.rp', row); if (rp) rp.onchange = () => { x.price = parseMoney(rp.value); redraw(); };
    const cx = $('.cx', row); if (cx) cx.onclick = () => { L.splice(+row.dataset.k, 1); redraw(); };
    const sr = $('.rsr', row); if (sr) sr.onclick = () => pickRetSerials(t, x, redraw);
  });
  const ra = $('#rall', el); if (ra) ra.onclick = () => { t.ret.forEach(x => { if (!x.serials) x.qty = x.max; }); redraw(); if (t.ret.some(x => x.serials)) toast('Hàng có Serial/IMEI: bấm "Chọn Serial" để chọn mã trả', true); };
  $$('[data-to]', el).forEach(b => b.onclick = () => { t.addTo = b.dataset.to; save(); drawCart(); $('#psq').focus(); });
}
async function pickRetSerials(t, x, redraw) {
  let sold = []; try { sold = ok(await sb.from('bh_serials').select('serial').eq('invoice_code', t.inv.code).eq('product_id', x.product_id).eq('status', 'da_ban')).map(s => s.serial); } catch (e) { return fail(e); }
  const L = (x.allSerials || []).filter(s => sold.includes(s)), sel = new Set(x.serials || []);
  const sh = openModal(`${modalHead('Chọn Serial/IMEI trả', esc(x.name))}<div class="serl">${L.length ? L.map(s => `<label class="chk"><input type="checkbox" value="${esc(s)}"${sel.has(s) ? ' checked' : ''}> ${esc(s)}</label>`).join('') : '<p class="mute">Không còn Serial nào để trả.</p>'}</div><div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="rsok">Xong</button></div>`);
  $('#rsok', sh).onclick = () => { x.serials = $$('.serl input:checked', sh).map(i => i.value); x.qty = x.serials.length; closeModal(); redraw(); };
}
function drawReturnRight(t) {
  const el = $('#posr'), c = retCalc(t), cu = t.customer ? S.customers.find(x => x.id === t.customer) : null;
  const pay = c.xchg && c.net > 0, showRef = !c.xchg && cu;
  el.innerHTML = `<div class="prhead"><div><b>${esc(S.me.name)}</b><div class="mute small">${new Date().toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })}</span></div><button class="x pclose" id="prclose" aria-label="Đóng">×</button></div>
    ${t.inv ? `<div class="pcust"><div class="custsel"><div><b>${esc(t.inv.customer_name || 'Khách lẻ')}</b><div class="mute small">${cu ? esc(cu.phone || cu.code) + (cu.debt ? ` · Nợ: <span class="red">${money(cu.debt)}</span>` : '') : ''}</div></div></div></div>` : custHtml(t)}
    <div class="paybox rbox">
      ${t.inv ? `<div class="sumrow"><span>Tổng giá gốc hàng mua</span><b>${money(t.inv.total)}</b></div>` : ''}
      <div class="sumrow"><span>Tổng tiền hàng trả <span class="bdg">${qtyF(c.cnt)}</span></span><b>${money(c.goods)}</b></div>
      ${c.disc > 0 ? `<div class="sumrow"><span>Giảm giá (theo hóa đơn)</span><b>−${money(c.disc)}</b></div>` : ''}
      <div class="sumrow"><span>Phí trả hàng</span><input class="money sm" id="rfee" value="${money(t.fee || 0)}"></div>
      <div class="sumrow big"><span>Cần trả khách</span><b>${money(c.need)}</b></div>
      ${c.xchg ? `<div class="sumrow"><span>Tổng tiền hàng đổi <span class="mute small">(chưa gồm khuyến mại)</span></span><b>${money(c.x)}</b></div>` : ''}
      <div class="netbox ${pay ? 'pay' : 'refund'}"><span>${c.xchg ? (pay ? 'Khách cần trả thêm' : c.net === 0 ? 'Không chênh lệch' : 'Cần trả lại khách') : 'Tiền trả khách'}</span><b>${money(Math.abs(c.xchg ? c.net : (t.refund == null ? c.need : t.refund)))}</b></div>
      ${showRef ? `<div class="sumrow"><span>Tiền trả khách</span><input class="money sm" id="rref" value="${money(t.refund == null ? c.need : t.refund)}"></div>${t.refund != null && t.refund < c.need ? `<p class="mute small">Còn ${money(c.need - t.refund)} trừ vào công nợ của khách.</p>` : ''}` : ''}
      <div class="chips" id="rmth">${Object.entries(METHODS).filter(([k]) => ['tien_mat', 'chuyen_khoan', 'the', 'vi'].includes(k)).map(([k, l]) => `<button class="chip${t.method === k ? ' on' : ''}" data-m="${k}">${l}</button>`).join('')}</div>
      <input id="rnote" class="wide" placeholder="Ghi chú trả hàng" value="${esc(t.rnote || '')}">
    </div>
    <div class="payfoot"><label class="chk small"><input type="checkbox" id="pprint"${P.print ? ' checked' : ''}> In phiếu trả hàng</label>
    <button class="btn pri xl" id="ppay"${c.cnt > 0 ? '' : ' disabled'}>${c.xchg ? (pay ? 'ĐỔI HÀNG – THU THÊM ' + money(c.net) : 'ĐỔI HÀNG') : 'TRẢ HÀNG'} <small>F9</small></button></div>`;
  moneyInputs(el);
  if (!t.inv) bindCust(el, t, () => drawRight());
  $('#rfee', el).onchange = e => { t.fee = parseMoney(e.target.value); t.refund = null; save(); drawRight(); };
  const rr = $('#rref', el); if (rr) rr.onchange = e => { t.refund = e.target.value.trim() === '' ? null : Math.min(parseMoney(e.target.value), retCalc(t).need); save(); drawRight(); };
  $$('#rmth [data-m]', el).forEach(b => b.onclick = () => { t.method = b.dataset.m; save(); drawRight(); });
  $('#rnote', el).onchange = e => { t.rnote = e.target.value; save(); };
  $('#pprint', el).onchange = e => { P.print = e.target.checked; save(); };
  $('#ppay', el).onclick = () => submitReturn();
  const pc = $('#prclose', el); if (pc) pc.onclick = () => $('#pos').classList.remove('showpay');
  $('#posbar').innerHTML = `<button class="btn pri xl" id="pbar"${c.cnt > 0 ? '' : ' disabled'}><span>Trả ${qtyF(c.cnt)} món</span><b>${money(c.xchg ? c.net : c.need)} đ</b><span>Trả hàng ›</span></button>`;
  $('#pbar').onclick = () => $('#pos').classList.add('showpay');
}
let returning = false;
async function submitReturn() {
  const t = T(); if (returning || t.type !== 'th') return;
  const c = retCalc(t);
  const ret = t.ret.filter(x => x.qty > 0);
  if (!ret.length) return toast('Chọn số lượng hàng trả', true);
  if (ret.some(x => x.serials && x.serials.length !== x.qty)) return toast('Chọn đủ Serial/IMEI cho hàng trả', true);
  const sale = t.items.filter(i => i.qty > 0).map(i => ({ product_id: i.product_id, qty: i.qty, price: i.price, unit_id: i.unit_id || null }));
  const btn = $('#ppay'); returning = true; busy(btn, true);
  try {
    let r, code;
    const base = { method: t.method || 'tien_mat', note: t.rnote || '', fee: c.fee };
    if (t.inv) {
      const items = ret.map(x => ({ item_id: x.item_id, qty: x.qty, serials: x.serials }));
      if (sale.length) { r = await rpc('bh_exchange', { p: { ret: { invoice_id: t.inv.id, items, ...base }, sale: { items: sale } } }); code = r.return.code; }
      else { r = await rpc('bh_return', { p: { invoice_id: t.inv.id, items, refund: t.refund, ...base } }); code = r.code; }
    } else {
      r = await rpc('bh_quick_return', { p: { customer_id: t.customer || null, items: ret.map(x => ({ product_id: x.product_id, qty: x.qty, price: x.price })), refund: sale.length ? null : t.refund, ...base, ...(sale.length ? { sale: { items: sale } } : {}) } });
      code = sale.length ? r.return.code : r.code;
    }
    toast(sale.length ? `Đã đổi hàng: phiếu trả ${code}, hóa đơn mới ${r.sale.code} – ${r.net >= 0 ? 'khách trả thêm ' + money(r.net) : 'trả lại khách ' + money(-r.net)}` : `Đã trả hàng ${code} – trả khách ${money(r.refund)}`, 7000);
    if (P.print) { try { const rr = ok(await sb.from('bh_returns').select('*').eq('code', code).single()); const pm = await import('./print.js'); pm.printReturn(rr); } catch (e) { /* bỏ qua in */ } }
    const i = P.tabs.indexOf(t); P.tabs.splice(i, 1);
    if (!P.tabs.some(x => x.type !== 'th')) P.tabs.push(newTab('hd', nextName('hd')));
    P.cur = Math.min(i, P.tabs.length - 1); save();
    loadProducts().then(() => drawAll()); loadCustomers();
    drawAll();
  } catch (e) { fail(e); }
  returning = false; const b2 = $('#ppay'); if (b2) busy(b2, false);
}
// In lại hóa đơn vừa bán gần nhất
async function reprintLast() {
  try {
    const inv = ok(await sb.from('bh_invoices').select('*').eq('staff', S.me.username).eq('status', 'done').order('created_at', { ascending: false }).limit(1).maybeSingle());
    if (!inv) return toast('Chưa có hóa đơn nào để in lại', true);
    const its = ok(await sb.from('bh_invoice_items').select('*').eq('invoice_id', inv.id).order('id'));
    const cu = S.customers.find(x => x.id === inv.customer_id); inv.customer_phone = cu ? cu.phone : '';
    await withOldDebt(inv, 'kh');
    printHtml(receiptHtml(inv, its), { size: S.shop.paper || '80mm', copies: S.shop.copies || 1 }); toast('Đang in lại ' + inv.code);
  } catch (e) { fail(e); }
}

// Bảng phím tắt màn hình bán hàng (như KiotViet)
function keyHelp() {
  const K = [['F1', 'Xem bảng phím tắt'], ['F2', 'Thêm hóa đơn mới'], ['F3', 'Tìm hàng hóa (gõ mã, tên hoặc quét mã vạch)'], ['F4', 'Tìm khách hàng'], ['F6', 'Giảm giá hóa đơn'], ['F7', 'Ghi chú hóa đơn'], ['F8', 'Nhập tiền khách đưa'], ['F9', 'Thanh toán'], ['F10', 'In lại hóa đơn vừa bán'], ['Alt + 1…9', 'Chuyển sang hóa đơn thứ 1…9'], ['↑ ↓', 'Tăng / giảm số lượng ở ô số lượng'], ['Enter', 'Thêm hàng đang chọn vào giỏ'], ['Esc', 'Đóng hộp thoại']];
  openModal(`${modalHead('Phím tắt bán hàng')}<table class="dt keys">${K.map(([k, t]) => `<tr><td><kbd>${k}</kbd></td><td>${t}</td></tr>`).join('')}</table>`);
}
