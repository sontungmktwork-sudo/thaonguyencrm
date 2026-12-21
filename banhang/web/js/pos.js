// Màn hình bán hàng tại quầy
import { S, sb, ok, rpc, $, $$, esc, money, qtyF, parseMoney, parseQty, can, METHODS, toast, fail, openModal, closeModal, modalHead, picker, ensure, loadProducts, loadCustomers, scanCode, printHtml, receiptHtml, qrUrl, moneyInputs, busy, catName, icon, match } from './core.js';

const KEY = 'tnbh-pos-v1';
let P = load();
function load() {
  try { const v = JSON.parse(localStorage.getItem(KEY)); if (v && v.tabs && v.tabs.length) return v; } catch (e) { /* trống */ }
  return { tabs: [newTab(1)], cur: 0, n: 1, print: true, cat: '' };
}
function newTab(n) { return { name: 'Hóa đơn ' + n, items: [], customer: null, discount: 0, dPct: false, paid: null, method: 'tien_mat', note: '' }; }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) { /* bỏ qua */ } };
const T = () => P.tabs[P.cur];
const calc = t => {
  const sub = t.items.reduce((s, i) => s + Math.round((i.price - (i.discount || 0)) * i.qty), 0);
  const disc = Math.min(sub, t.dPct ? Math.round(sub * (t.discount || 0) / 100) : (t.discount || 0));
  const total = sub - disc; const paid = t.paid == null ? total : t.paid;
  return { sub, disc, total, paid, cnt: t.items.reduce((s, i) => s + i.qty, 0) };
};

let root, keyHandler;
export async function renderPOS(main) {
  root = main;
  main.innerHTML = `<div class="pos">
    <section class="posl">
      <div class="postop">
        <div class="srch">${icon('search')}<input id="psq" placeholder="Tìm hàng: tên, mã, mã vạch (F3)" autocomplete="off" enterkeyhint="search"></div>
        <button class="btn icon" id="pscan" title="Quét mã vạch bằng camera">${icon('scan')}</button>
      </div>
      <div class="ptabs" id="ptabs"></div>
      <div class="cart" id="cart"></div>
      <div class="pgw"><div class="chips" id="pcats"></div><div class="pgrid" id="pgrid"></div></div>
    </section>
    <section class="posr" id="posr"></section>
    <div class="posbar" id="posbar"></div>
  </div>`;
  await Promise.all([ensure('p', 'c')]);
  const q = $('#psq');
  picker(q, {
    list: () => S.products.filter(p => p.active),
    text: p => p.name, keys: p => p.code + ' ' + p.barcode,
    html: p => `<div class="pirow"><span>${esc(p.name)}</span><b>${money(p.price)}</b></div>`,
    sub: p => `${esc(p.code)}${p.barcode ? ' · ' + esc(p.barcode) : ''} · Tồn: ${p.track_stock ? qtyF(p.stock) + ' ' + esc(p.unit) : 'không theo dõi'}`,
    openOnFocus: false, max: 40,
    onEnter: v => { const p = byCode(v); if (p) { add(p); q.value = ''; return true; } return false; },
    onPick: p => { add(p); q.value = ''; q.focus(); }
  });
  $('#pscan').onclick = async () => { const c = await scanCode(); if (!c) return; const p = byCode(c); if (p) add(p); else toast('Không có hàng mã ' + c, true); };
  if (keyHandler) document.removeEventListener('keydown', keyHandler);
  keyHandler = e => {
    if (!document.body.contains(root) || !$('.pos', root)) return document.removeEventListener('keydown', keyHandler);
    if (e.key === 'F3') { e.preventDefault(); q.focus(); }
    else if (e.key === 'F4') { e.preventDefault(); const c = $('#pcust'); if (c) c.focus(); }
    else if (e.key === 'F9') { e.preventDefault(); pay(); }
  };
  document.addEventListener('keydown', keyHandler);
  drawAll();
  if (matchMedia('(pointer:fine)').matches) q.focus();
}
const byCode = v => { const n = String(v || '').trim().toUpperCase(); if (!n) return null; return S.products.find(p => p.active && (p.barcode && p.barcode.toUpperCase() === n || p.code === n)); };

function add(p, n = 1) {
  const t = T(); const it = t.items.find(i => i.product_id === p.id && !i.discount && i.price === p.price);
  if (it) it.qty = +(it.qty + n).toFixed(3); else t.items.push({ product_id: p.id, name: p.name, code: p.code, unit: p.unit, price: p.price, discount: 0, qty: n });
  if (p.track_stock && p.stock - (it ? it.qty : n) < 0 && S.shop.allowNegative === false) toast(`"${p.name}" chỉ còn ${qtyF(p.stock)}`, true);
  save(); drawCart(); drawRight(); drawTabs();
  const last = $$('#cart .cl'); const el = it ? last[t.items.indexOf(it)] : last[last.length - 1]; if (el) { el.classList.add('flash'); el.scrollIntoView({ block: 'nearest' }); }
}

function drawAll() { drawTabs(); drawCart(); drawGrid(); drawRight(); }
function drawTabs() {
  const el = $('#ptabs');
  el.innerHTML = P.tabs.map((t, i) => `<button class="ptab${i === P.cur ? ' on' : ''}" data-i="${i}">${esc(t.name)}${t.items.length ? ` <small>${t.items.length}</small>` : ''}<span class="tx" data-x="${i}" title="Đóng">×</span></button>`).join('') + `<button class="ptab add" id="tadd" title="Thêm hóa đơn">+</button>`;
  $$('.ptab[data-i]', el).forEach(b => b.onclick = e => {
    if (e.target.dataset.x !== undefined) { closeTab(+e.target.dataset.x); return; }
    P.cur = +b.dataset.i; save(); drawAll();
  });
  $('#tadd').onclick = () => { P.n = (P.n || P.tabs.length) + 1; P.tabs.push(newTab(P.n)); P.cur = P.tabs.length - 1; save(); drawAll(); };
}
function closeTab(i) {
  const t = P.tabs[i];
  const go = () => { P.tabs.splice(i, 1); if (!P.tabs.length) { P.n = 1; P.tabs.push(newTab(1)); } P.cur = Math.min(P.cur, P.tabs.length - 1); save(); drawAll(); };
  if (t.items.length && !confirm(`Bỏ ${t.name} (${t.items.length} món)?`)) return;
  go();
}

function drawCart() {
  const t = T(), el = $('#cart'), edit = can('sua_gia');
  if (!t.items.length) { el.innerHTML = `<div class="cempty">${icon('cart')}<p>Chưa có hàng.<br><span class="mute">Tìm hàng ở ô trên, quét mã vạch hoặc bấm vào hàng bên dưới.</span></p></div>`; return; }
  el.innerHTML = t.items.map((i, k) => {
    const p = S.products.find(x => x.id === i.product_id) || {};
    const low = p.track_stock && p.stock < i.qty;
    return `<div class="cl" data-k="${k}">
      <div class="cn"><b>${k + 1}. ${esc(i.name)}</b><div class="mute small">${esc(i.code)}${i.unit ? ' · ' + esc(i.unit) : ''}${low ? ` · <span class="red">tồn ${qtyF(p.stock)}</span>` : ''}</div></div>
      <div class="cq"><button class="qb" data-d="-1" aria-label="Bớt">−</button><input class="qi" value="${qtyF(i.qty)}" inputmode="decimal" aria-label="Số lượng"><button class="qb" data-d="1" aria-label="Thêm">+</button></div>
      <div class="cp">${edit ? `<button class="lnk cpe">${money(i.price - (i.discount || 0))}</button>` : money(i.price)}${i.discount ? `<div class="mute small"><s>${money(i.price)}</s></div>` : ''}</div>
      <div class="ct">${money((i.price - (i.discount || 0)) * i.qty)}</div>
      <button class="cx" aria-label="Xóa">×</button></div>`;
  }).join('');
  $$('.cl', el).forEach(row => {
    const k = +row.dataset.k, it = t.items[k];
    $$('.qb', row).forEach(b => b.onclick = () => { it.qty = Math.max(0, +(it.qty + +b.dataset.d).toFixed(3)); if (!it.qty) t.items.splice(k, 1); save(); drawCart(); drawRight(); drawTabs(); });
    const qi = $('.qi', row);
    qi.onfocus = () => setTimeout(() => qi.select(), 0);
    qi.onchange = () => { const v = parseQty(qi.value); if (v > 0) it.qty = v; else t.items.splice(k, 1); save(); drawCart(); drawRight(); drawTabs(); };
    qi.onkeydown = e => { if (e.key === 'Enter') { qi.blur(); $('#psq').focus(); } };
    $('.cx', row).onclick = () => { t.items.splice(k, 1); save(); drawCart(); drawRight(); drawTabs(); };
    const pe = $('.cpe', row); if (pe) pe.onclick = () => editLine(it);
  });
}
function editLine(it) {
  const sh = openModal(`${modalHead('Sửa giá', esc(it.name))}
    <label class="f"><span>Đơn giá</span><input class="money" id="lp" value="${money(it.price)}"></label>
    <label class="f"><span>Giảm giá mỗi ${esc(it.unit || 'món')}</span><div class="row"><input class="money grow" id="ld" value="${money(it.discount || 0)}"><select id="lt"><option value="d">đ</option><option value="p">%</option></select></div></label>
    <div class="mfoot"><button class="btn" data-close>Thôi</button><button class="btn pri" id="lok">Lưu</button></div>`);
  $('#lok', sh).onclick = () => {
    const price = parseMoney($('#lp', sh).value); let d = parseMoney($('#ld', sh).value);
    if ($('#lt', sh).value === 'p') d = Math.round(price * Math.min(d, 100) / 100);
    it.price = price; it.discount = Math.min(d, price); save(); closeModal(); drawCart(); drawRight();
  };
}

function drawGrid() {
  const cats = S.cats.filter(c => S.products.some(p => p.active && p.category_id === c.id));
  $('#pcats').innerHTML = [['', 'Tất cả'], ...cats.map(c => [String(c.id), c.name])].map(([k, l]) => `<button class="chip${String(P.cat || '') === k ? ' on' : ''}" data-c="${k}">${esc(l)}</button>`).join('');
  $$('#pcats .chip').forEach(b => b.onclick = () => { P.cat = b.dataset.c; save(); drawGrid(); });
  const list = S.products.filter(p => p.active && (!P.cat || String(p.category_id) === P.cat)).slice(0, 150);
  $('#pgrid').innerHTML = list.length ? list.map(p => `<button class="pc" data-id="${p.id}"><span class="pcn">${esc(p.name)}</span><span class="pcp">${money(p.price)}</span>${p.track_stock ? `<span class="pcs${p.stock <= 0 ? ' red' : ''}">Tồn ${qtyF(p.stock)}</span>` : ''}</button>`).join('')
    : `<p class="mute">Chưa có hàng hóa. ${can('hang') ? '<a href="#/hanghoa">Thêm hàng hóa</a>' : ''}</p>`;
  $$('#pgrid .pc').forEach(b => b.onclick = () => { add(S.products.find(p => p.id === +b.dataset.id)); if (matchMedia('(pointer:fine)').matches) $('#psq').focus(); });
}

function drawRight() {
  const t = T(), c = calc(t), el = $('#posr'), edit = can('sua_gia');
  const cust = t.customer ? S.customers.find(x => x.id === t.customer) : null;
  const diff = c.paid - c.total;
  const sugg = [...new Set([c.total, ...[10000, 20000, 50000, 100000, 200000, 500000].map(m => Math.ceil(c.total / m) * m)])].filter(v => v >= c.total && v > 0).sort((a, b) => a - b).slice(0, 5);
  el.innerHTML = `<div class="prhead"><b>${esc(t.name)}</b><button class="x" id="prclose" aria-label="Đóng">×</button></div>
    <div class="pcust">${cust ? `<div class="custsel"><div><b>${esc(cust.name)}</b><div class="mute small">${esc(cust.phone || cust.code)}${cust.debt ? ` · Đang nợ <span class="red">${money(cust.debt)}</span>` : ''}</div></div><button class="x" id="cclr" aria-label="Bỏ khách">×</button></div>`
      : `<div class="srch">${icon('user')}<input id="pcust" placeholder="Tìm khách hàng (F4)" autocomplete="off"></div><button class="btn icon" id="cadd" title="Thêm khách mới">+</button>`}</div>
    <div class="sumrow"><span>Tổng tiền hàng <span class="mute">(${qtyF(c.cnt)})</span></span><b>${money(c.sub)}</b></div>
    ${edit ? `<div class="sumrow"><span>Giảm giá</span><span class="dbox"><input class="money" id="pdis" value="${t.discount ? (t.dPct ? t.discount : money(t.discount)) : ''}" placeholder="0"><button class="tg" id="pdt">${t.dPct ? '%' : 'đ'}</button></span></div>` : ''}
    ${c.disc && t.dPct ? `<div class="sumrow mute small"><span></span><span>-${money(c.disc)}</span></div>` : ''}
    <div class="sumrow big"><span>Khách cần trả</span><b class="pri-t">${money(c.total)}</b></div>
    <div class="sumrow"><span>Khách thanh toán</span><input class="money paid" id="ppaid" value="${money(c.paid)}"></div>
    <div class="meth">${Object.entries(METHODS).map(([k, l]) => `<button class="chip${t.method === k ? ' on' : ''}" data-m="${k}">${l}</button>`).join('')}</div>
    ${t.method === 'tien_mat' && sugg.length > 1 ? `<div class="sugg">${sugg.map(v => `<button class="chip" data-v="${v}">${money(v)}</button>`).join('')}</div>` : ''}
    ${t.method !== 'tien_mat' && qrUrl(1, '') && c.total > 0 ? `<button class="btn wide" id="pqr">${icon('qr')} Hiện mã QR chuyển khoản</button>` : ''}
    <div class="sumrow ${diff < 0 ? 'red' : ''}"><span>${diff < 0 ? (cust ? 'Tính vào công nợ' : 'Khách còn thiếu') : 'Tiền thừa trả khách'}</span><b>${money(Math.abs(diff))}</b></div>
    <textarea id="pnote" rows="2" placeholder="Ghi chú hóa đơn">${esc(t.note || '')}</textarea>
    <label class="chk"><input type="checkbox" id="pprint"${P.print ? ' checked' : ''}> In hóa đơn sau khi thanh toán</label>
    <button class="btn pri xl" id="ppay"${t.items.length ? '' : ' disabled'}>THANH TOÁN <small>F9</small></button>`;
  moneyInputs(el);
  $('#prclose').onclick = () => $('.pos').classList.remove('showpay');
  if (cust) $('#cclr').onclick = () => { t.customer = null; save(); drawRight(); };
  else {
    picker($('#pcust'), {
      list: () => S.customers, text: x => x.name, keys: x => x.phone + ' ' + x.code,
      sub: x => esc(x.phone || x.code) + (x.debt ? ` · nợ ${money(x.debt)}` : ''),
      extra: '+ Thêm khách hàng mới', onExtra: v => quickCustomer(v),
      onPick: x => { t.customer = x.id; save(); drawRight(); }
    });
    $('#cadd').onclick = () => quickCustomer('');
  }
  const pd = $('#pdis');
  if (pd) {
    pd.onchange = () => { t.discount = t.dPct ? Math.min(100, parseQty(pd.value)) : parseMoney(pd.value); t.paid = null; save(); drawRight(); };
    if (t.dPct) { pd.classList.remove('money'); pd.inputMode = 'decimal'; }
    $('#pdt').onclick = () => { t.dPct = !t.dPct; t.discount = 0; save(); drawRight(); };
  }
  const pp = $('#ppaid');
  pp.onchange = () => { t.paid = pp.value.trim() === '' ? null : parseMoney(pp.value); save(); drawRight(); };
  pp.onkeydown = e => { if (e.key === 'Enter') { pp.onchange(); pay(); } };
  $$('.meth .chip', el).forEach(b => b.onclick = () => { t.method = b.dataset.m; if (t.method !== 'tien_mat') t.paid = null; save(); drawRight(); });
  $$('.sugg .chip', el).forEach(b => b.onclick = () => { t.paid = +b.dataset.v; save(); drawRight(); });
  const qb = $('#pqr'); if (qb) qb.onclick = () => openModal(`${modalHead('Chuyển khoản', money(c.paid) + ' đ')}<img class="qrbig" src="${qrUrl(c.paid, t.name)}" alt="Mã QR"><p class="center-t mute small">${esc((S.shop.bank || {}).name || '')} – ${esc((S.shop.bank || {}).acc || '')}</p>`);
  $('#pnote').onchange = e => { t.note = e.target.value; save(); };
  $('#pprint').onchange = e => { P.print = e.target.checked; save(); };
  $('#ppay').onclick = pay;
  // thanh dưới cùng trên điện thoại
  $('#posbar').innerHTML = `<button class="btn pri xl" id="pbar"${t.items.length ? '' : ' disabled'}><span>${qtyF(c.cnt)} món</span><b>${money(c.total)} đ</b><span>Thanh toán ›</span></button>`;
  $('#pbar').onclick = () => $('.pos').classList.add('showpay');
}

function quickCustomer(name) {
  const isPhone = /^[\d\s+.]{8,}$/.test(name);
  const sh = openModal(`${modalHead('Thêm khách hàng')}
    <label class="f"><span>Tên khách</span><input id="qn" value="${isPhone ? '' : esc(name)}" required></label>
    <label class="f"><span>Số điện thoại</span><input id="qp" inputmode="tel" value="${isPhone ? esc(name) : ''}"></label>
    <label class="f"><span>Địa chỉ</span><input id="qa"></label>
    <p class="err" id="qerr"></p>
    <div class="mfoot"><button class="btn" data-close>Thôi</button><button class="btn pri" id="qok">Thêm</button></div>`);
  $('#qok', sh).onclick = async e => {
    const n = $('#qn', sh).value.trim(); if (!n) { $('#qerr', sh).textContent = 'Nhập tên khách'; return; }
    busy(e.target, true);
    try {
      const r = ok(await sb.from('bh_customers').insert({ name: n, phone: $('#qp', sh).value.trim(), address: $('#qa', sh).value.trim() }).select().single());
      S.customers.push(r); T().customer = r.id; save(); closeModal(); drawRight(); toast('Đã thêm khách ' + r.name);
    } catch (er) { $('#qerr', sh).textContent = er.message; busy(e.target, false); }
  };
}

let paying = false;
async function pay() {
  const t = T(); if (!t.items.length || paying) return;
  const c = calc(t), btn = $('#ppay');
  if (c.paid < c.total && !t.customer) { toast('Khách lẻ phải trả đủ. Chọn khách hàng để ghi nợ.', true); return; }
  paying = true; busy(btn, true);
  try {
    const r = await rpc('bh_checkout', { p: {
      items: t.items.map(i => ({ product_id: i.product_id, qty: i.qty, price: i.price, discount: i.discount || 0 })),
      customer_id: t.customer, discount: c.disc, paid: Math.min(c.paid, c.total), method: t.method, note: t.note || ''
    } });
    // cập nhật tồn kho tại chỗ
    t.items.forEach(i => { const p = S.products.find(x => x.id === i.product_id); if (p && p.track_stock) p.stock = +(p.stock - i.qty).toFixed(3); });
    if (P.print) {
      const inv = ok(await sb.from('bh_invoices').select('*').eq('id', r.id).single());
      const items = ok(await sb.from('bh_invoice_items').select('*').eq('invoice_id', r.id).order('id'));
      const cu = S.customers.find(x => x.id === inv.customer_id);
      inv.given = c.paid; inv.customer_phone = cu ? cu.phone : '';
      printHtml(receiptHtml(inv, items), { size: S.shop.paper || '80mm' });
    }
    toast(`Đã thanh toán ${r.code} – ${money(r.total)} đ`);
    P.tabs[P.cur] = newTab(+(t.name.match(/\d+$/) || [P.cur + 1])[0]);
    save(); $('.pos').classList.remove('showpay'); drawAll();
    loadProducts().then(drawGrid).catch(() => {}); if (t.customer) loadCustomers().catch(() => {});
    if (matchMedia('(pointer:fine)').matches) $('#psq').focus();
  } catch (e) { fail(e); busy(btn, false); } finally { paying = false; }
}
