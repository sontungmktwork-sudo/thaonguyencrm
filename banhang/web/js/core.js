// Thảo Nguyên Bán Hàng – phần dùng chung: kết nối máy chủ, dữ liệu, tiện ích giao diện
export const SUPABASE_URL = 'https://nwaptvcdiuiginzsbfxn.supabase.co';
export const FN = SUPABASE_URL + '/functions/v1/banhang';
export const DOMAIN = 'tn-banhang.app';
export const emailOf = u => u + '@' + DOMAIN;

let KEY = '';
try { KEY = (await fetch(FN + '/config').then(r => r.json())).key; } catch (e) { /* mạng lỗi */ }
export const ONLINE = !!KEY;
export const sb = KEY ? window.supabase.createClient(SUPABASE_URL, KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'tn-banhang-auth' } }) : null;

export async function api(action, data = {}) {
  const { data: r, error } = await sb.functions.invoke('banhang', { body: { action, ...data } });
  if (error) {
    let msg = error.message;
    try { const j = await error.context.json(); msg = j.error || msg; } catch (e) { /* giữ nguyên */ }
    throw new Error(msg || 'Lỗi máy chủ');
  }
  return r;
}
const vnErr = m => {
  if (!m) return 'Có lỗi, thử lại sau';
  if (/JWT|jwt/.test(m)) return 'Hết phiên đăng nhập, hãy tải lại trang';
  if (/duplicate key.*code/.test(m)) return 'Mã này đã có, hãy dùng mã khác';
  if (/duplicate key.*name/.test(m)) return 'Tên này đã có';
  if (/row-level security|permission denied/.test(m)) return 'Bạn không có quyền làm việc này';
  if (/Failed to fetch|NetworkError/.test(m)) return 'Mất mạng, kiểm tra kết nối rồi thử lại';
  return m;
};
export const ok = r => { if (r.error) throw new Error(vnErr(r.error.message)); return r.data; };
export const rpc = async (fn, args) => ok(await sb.rpc(fn, args));

// ---------------- trạng thái ----------------
export const S = { me: null, staff: [], shop: {}, products: [], cats: [], customers: [], suppliers: [], loaded: {} };
export const ROLES = { owner: 'Chủ cửa hàng', admin: 'Quản lý', staff: 'Nhân viên' };
export const PERMS = [
  ['ban', 'Bán hàng', true],
  ['sua_gia', 'Sửa giá, giảm giá khi bán', false],
  ['huy', 'Hủy hóa đơn, nhận trả hàng', false],
  ['khach', 'Thêm / sửa khách hàng', true],
  ['hang', 'Thêm / sửa hàng hóa, kiểm kho', false],
  ['nhap', 'Nhập hàng, quản lý nhà cung cấp', false],
  ['quy', 'Sổ quỹ, thu nợ – trả nợ', false],
  ['baocao', 'Xem tổng quan doanh thu & báo cáo', false],
  ['gia_von', 'Xem giá vốn & lợi nhuận', false]
];
export const isAdmin = () => S.me && ['owner', 'admin'].includes(S.me.role);
export function can(k) {
  if (!S.me) return false;
  if (isAdmin()) return true;
  const v = (S.me.perms || {})[k];
  return v === undefined ? !!(PERMS.find(p => p[0] === k) || [])[2] : v === true;
}
export const METHODS = { tien_mat: 'Tiền mặt', chuyen_khoan: 'Chuyển khoản', the: 'Thẻ' };
export const nameOf = u => (S.staff.find(s => s.username === u) || {}).name || u || '';

async function all(q) { // tải hết (vượt giới hạn 1000 dòng)
  let out = [], from = 0;
  for (;;) { const d = ok(await q().range(from, from + 999)); out = out.concat(d); if (d.length < 1000) break; from += 1000; }
  return out;
}
export async function loadProducts() { S.products = await all(() => sb.from('bh_products').select('*').order('name')); S.loaded.p = 1; return S.products; }
export async function loadCats() { S.cats = ok(await sb.from('bh_categories').select('*').order('name')); return S.cats; }
export async function loadCustomers() { S.customers = await all(() => sb.from('bh_customers').select('*').order('name')); S.loaded.c = 1; return S.customers; }
export async function loadSuppliers() { S.suppliers = await all(() => sb.from('bh_suppliers').select('*').order('name')); S.loaded.s = 1; return S.suppliers; }
export async function loadStaff() { S.staff = ok(await sb.from('bh_staff').select('*').order('created_at')); return S.staff; }
export async function loadShop() { const r = ok(await sb.from('bh_settings').select('value').eq('key', 'shop').maybeSingle()); S.shop = (r && r.value) || {}; return S.shop; }
export const ensure = async (...k) => Promise.all(k.map(x => (x === 'p' && !S.loaded.p) ? loadProducts() : (x === 'c' && !S.loaded.c) ? loadCustomers() : (x === 's' && !S.loaded.s) ? loadSuppliers() : null));
export const catName = id => (S.cats.find(c => c.id === id) || {}).name || '';

// ---------------- tiện ích ----------------
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NF = new Intl.NumberFormat('vi-VN');
export const money = n => NF.format(Math.round(Number(n) || 0));
export const qtyF = n => { const v = Number(n) || 0; return Number.isInteger(v) ? NF.format(v) : v.toLocaleString('vi-VN', { maximumFractionDigits: 3 }); };
export const parseMoney = s => { const v = String(s ?? '').replace(/[^\d-]/g, ''); return v ? parseInt(v, 10) : 0; };
export const parseQty = s => { const v = parseFloat(String(s ?? '').replace(/\s/g, '').replace(',', '.')); return isFinite(v) ? v : 0; };
export const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
export const match = (q, ...fields) => { const n = norm(q); if (!n) return true; const h = norm(fields.join(' ')); return n.split(/\s+/).every(w => h.includes(w)); };
const pad = n => String(n).padStart(2, '0');
export const dt = s => { const d = new Date(s); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const dOnly = s => { const d = new Date(s); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const shortD = s => { const [y, m, d] = String(s).split('-'); return `${d}/${m}`; };
export function range(k) { // kỳ thời gian → [từ, đến] dạng yyyy-mm-dd
  const t = new Date(), y = new Date(t); y.setDate(t.getDate() - 1);
  const add = n => { const d = new Date(t); d.setDate(t.getDate() + n); return d; };
  switch (k) {
    case 'today': return [ymd(t), ymd(t)];
    case 'yesterday': return [ymd(y), ymd(y)];
    case '7d': return [ymd(add(-6)), ymd(t)];
    case '30d': return [ymd(add(-29)), ymd(t)];
    case 'month': return [ymd(new Date(t.getFullYear(), t.getMonth(), 1)), ymd(t)];
    case 'lastmonth': return [ymd(new Date(t.getFullYear(), t.getMonth() - 1, 1)), ymd(new Date(t.getFullYear(), t.getMonth(), 0))];
    case 'year': return [ymd(new Date(t.getFullYear(), 0, 1)), ymd(t)];
    default: return ['2000-01-01', ymd(t)];
  }
}
export const RANGES = [['today', 'Hôm nay'], ['yesterday', 'Hôm qua'], ['7d', '7 ngày'], ['month', 'Tháng này'], ['lastmonth', 'Tháng trước'], ['year', 'Năm nay'], ['all', 'Tất cả'], ['custom', 'Tùy chọn…']];
export const startOf = s => new Date(s + 'T00:00:00').toISOString();
export const endOf = s => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + 1); return d.toISOString(); };

// Bộ chọn kỳ: trả về HTML; gọi bindRange để gắn sự kiện
export function rangeBox(st) {
  return `<div class="rangebox"><select class="rsel">${RANGES.map(([k, l]) => `<option value="${k}"${st.rk === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
    <span class="rcus"${st.rk === 'custom' ? '' : ' hidden'}><input type="date" class="rfrom" value="${st.from}"> – <input type="date" class="rto" value="${st.to}"></span></div>`;
}
export function bindRange(root, st, cb) {
  const sel = $('.rsel', root), cus = $('.rcus', root);
  sel.onchange = () => { st.rk = sel.value; if (st.rk !== 'custom') { [st.from, st.to] = range(st.rk); cb(); } else cus.hidden = false; };
  $$('.rfrom,.rto', root).forEach(i => i.onchange = () => { st.from = $('.rfrom', root).value || st.from; st.to = $('.rto', root).value || st.to; if (st.from > st.to) [st.from, st.to] = [st.to, st.from]; cb(); });
}

// Ô nhập tiền: tự thêm dấu chấm
export function moneyInputs(root) {
  $$('input.money', root).forEach(i => {
    if (i._m) return; i._m = 1;
    i.inputMode = 'numeric';
    i.addEventListener('input', () => { const v = parseMoney(i.value); const pos = i.value.length - i.selectionStart; i.value = i.value.trim() === '' ? '' : money(v); try { i.setSelectionRange(i.value.length - pos, i.value.length - pos); } catch (e) { /* bỏ qua */ } });
    i.addEventListener('focus', () => setTimeout(() => i.select(), 0));
  });
}

export function toast(msg, bad) {
  const t = $('#toast'); t.textContent = msg; t.className = 'toast' + (bad ? ' bad' : ''); t.hidden = false;
  clearTimeout(t._t); t._t = setTimeout(() => { t.hidden = true; }, bad ? 4500 : 2400);
}
export const fail = e => { console.error(e); toast(e.message || String(e), true); };

// ---------------- hộp thoại ----------------
let modalStack = [];
export function openModal(html, { wide = false, full = false, onClose } = {}) {
  const m = document.createElement('div');
  m.className = 'modal'; m.innerHTML = `<div class="sheet${wide ? ' wide' : ''}${full ? ' full' : ''}" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(m); modalStack.push({ m, onClose });
  m.addEventListener('mousedown', e => { if (e.target === m) closeModal(); });
  $$('[data-close]', m).forEach(b => b.onclick = () => closeModal());
  moneyInputs(m);
  const f = $('input:not([type=hidden]):not([readonly]),select,textarea', m); if (f && matchMedia('(pointer:fine)').matches) setTimeout(() => f.focus(), 30);
  return $('.sheet', m);
}
export function closeModal() {
  const x = modalStack.pop(); if (!x) return;
  x.m.remove(); if (x.onClose) x.onClose();
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && modalStack.length) closeModal(); });
export const modalHead = (t, sub = '') => `<div class="mhead"><div><h2>${t}</h2>${sub ? `<div class="mute small">${sub}</div>` : ''}</div><button class="x" data-close aria-label="Đóng">×</button></div>`;
export function confirmBox(msg, okText = 'Đồng ý', danger = true) {
  return new Promise(res => {
    const sh = openModal(`${modalHead('Xác nhận')}<p>${msg}</p><div class="mfoot"><button class="btn" data-close>Thôi</button><button class="btn ${danger ? 'danger' : 'pri'}" id="cfok">${okText}</button></div>`, { onClose: () => res(false) });
    $('#cfok', sh).onclick = () => { res(true); const x = modalStack.pop(); x.m.remove(); };
  });
}
export function busy(btn, on) { if (!btn) return; btn.disabled = on; btn.classList.toggle('loading', on); }

// ---------------- bảng dữ liệu ----------------
// cols: [{k, t, r(row)→html, n (số, căn phải), w}], onRow(row)
export function table(rows, cols, { onRow, empty = 'Chưa có dữ liệu', foot, limit = 300 } = {}) {
  const shown = rows.slice(0, limit);
  const html = `<div class="tw"><table class="dt"><thead><tr>${cols.map(c => `<th class="${c.n ? 'n' : ''}"${c.w ? ` style="width:${c.w}"` : ''}>${c.t}</th>`).join('')}</tr></thead>
  <tbody>${shown.length ? shown.map((r, i) => `<tr data-i="${i}"${onRow ? ' class="click"' : ''}>${cols.map(c => `<td class="${c.n ? 'n' : ''}${c.c ? ' ' + c.c : ''}" data-l="${esc(c.t)}">${c.r ? c.r(r) : esc(r[c.k])}</td>`).join('')}</tr>`).join('')
    : `<tr><td colspan="${cols.length}" class="empty">${empty}</td></tr>`}</tbody>
  ${foot ? `<tfoot><tr>${foot.map((f, i) => `<td class="${cols[i] && cols[i].n ? 'n' : ''}">${f ?? ''}</td>`).join('')}</tr></tfoot>` : ''}</table></div>
  ${rows.length > limit ? `<p class="mute small center-t">Đang hiện ${limit}/${rows.length} dòng – hãy lọc hoặc tìm để thu hẹp.</p>` : ''}`;
  return { html, bind: root => { if (onRow) $$('tbody tr[data-i]', root).forEach(tr => tr.onclick = () => onRow(shown[+tr.dataset.i])); } };
}

// ---------------- thư viện tải khi cần ----------------
const loaded = {};
export function loadScript(src) {
  if (!loaded[src]) loaded[src] = new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Không tải được thư viện, kiểm tra mạng')); document.head.appendChild(s); });
  return loaded[src];
}
export const XLSX_URL = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
export async function exportXlsx(name, rows) {
  await loadScript(XLSX_URL);
  const ws = window.XLSX.utils.json_to_sheet(rows); const wb = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(wb, ws, 'Dữ liệu'); window.XLSX.writeFile(wb, name + '.xlsx');
}
export async function readXlsx(file) {
  await loadScript(XLSX_URL);
  const wb = window.XLSX.read(await file.arrayBuffer());
  return window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
}

// Quét mã vạch bằng camera
export async function scanCode() {
  await loadScript('https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js');
  return new Promise(res => {
    let done = false, qr;
    const sh = openModal(`${modalHead('Quét mã vạch', 'Đưa mã vạch vào giữa khung')}<div id="qrv" class="qrv"></div><p class="mute small" id="qrmsg"></p>`, { onClose: () => { if (qr) qr.stop().catch(() => {}); if (!done) res(null); } });
    qr = new window.Html5Qrcode('qrv');
    qr.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 260, height: 140 } }, txt => {
      if (done) return; done = true; if (navigator.vibrate) navigator.vibrate(60);
      qr.stop().catch(() => {}).finally(() => { qr = null; closeModal(); res(txt.trim()); });
    }).catch(() => { $('#qrmsg', sh).textContent = 'Không mở được camera. Hãy cho phép dùng camera trong trình duyệt.'; });
  });
}

// ---------------- in ----------------
export function printHtml(body, { size = '80mm' } = {}) {
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  const w = size === '80mm' ? '72mm' : size === '58mm' ? '50mm' : 'auto';
  f.contentDocument.write(`<!doctype html><html><head><meta charset="utf-8"><title>In</title><style>
    @page{size:${size === 'A4' ? 'A4' : size === 'A5' ? 'A5' : size + ' auto'};margin:${size === 'A4' || size === 'A5' ? '12mm' : '3mm'}}
    body{font-family:Arial,Helvetica,sans-serif;font-size:${size === '58mm' ? 11 : 12.5}px;color:#000;margin:0;${w !== 'auto' ? 'width:' + w : ''}}
    h1{font-size:16px;margin:0 0 2px;text-align:center}.c{text-align:center}.r{text-align:right}.b{font-weight:700}.s{font-size:11px}
    table{width:100%;border-collapse:collapse}td,th{padding:3px 0;vertical-align:top}th{text-align:left;border-bottom:1px dashed #000}
    .line{border-top:1px dashed #000;margin:6px 0}.big{font-size:15px}img{display:block;margin:6px auto;max-width:180px}
    ${size === 'A4' || size === 'A5' ? 'td,th{padding:5px 6px;border-bottom:1px solid #ccc}' : ''}
  </style></head><body>${body}</body></html>`);
  f.contentDocument.close();
  const go = () => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 2000); };
  const imgs = [...f.contentDocument.images];
  if (!imgs.length) setTimeout(go, 50);
  else Promise.all(imgs.map(i => i.complete ? 1 : new Promise(r => { i.onload = i.onerror = r; }))).then(go);
}
export function qrUrl(amount, info) {
  const b = S.shop.bank || {};
  if (!b.bin || !b.acc) return '';
  return `https://img.vietqr.io/image/${encodeURIComponent(b.bin)}-${encodeURIComponent(b.acc)}-compact2.png?amount=${Math.round(amount)}&addInfo=${encodeURIComponent(info || '')}&accountName=${encodeURIComponent(b.name || '')}`;
}
export function receiptHtml(inv, items) {
  const sh = S.shop;
  const remain = inv.total - inv.paid;
  const qr = !inv.delivery && (inv.method === 'chuyen_khoan' || remain > 0) ? qrUrl(remain > 0 ? remain : inv.total, inv.code) : '';
  return `<h1>${esc(sh.name || 'Cửa hàng')}</h1>
  ${sh.address ? `<div class="c s">${esc(sh.address)}</div>` : ''}${sh.phone ? `<div class="c s">ĐT: ${esc(sh.phone)}</div>` : ''}
  <div class="line"></div><div class="c b big">HÓA ĐƠN BÁN HÀNG</div>
  <div class="c s">Số: ${esc(inv.code)} – ${dt(inv.created_at)}</div>
  <div class="s">Khách: ${esc(inv.customer_name)}${inv.customer_phone ? ' – ' + esc(inv.customer_phone) : ''}</div>
  <div class="s">Thu ngân: ${esc(nameOf(inv.staff))}</div>
  <table><thead><tr><th>Hàng</th><th class="r">SL</th><th class="r">Đ.giá</th><th class="r">T.tiền</th></tr></thead><tbody>
  ${items.map(i => `<tr><td colspan="4">${esc(i.name)}</td></tr><tr><td></td><td class="r">${qtyF(i.qty)}</td><td class="r">${money(i.price - (i.discount || 0))}</td><td class="r">${money((i.price - (i.discount || 0)) * i.qty)}</td></tr>`).join('')}
  </tbody></table><div class="line"></div>
  <table><tr><td>Tổng tiền hàng</td><td class="r">${money(inv.subtotal)}</td></tr>
  ${inv.discount ? `<tr><td>Giảm giá</td><td class="r">-${money(inv.discount)}</td></tr>` : ''}
  <tr class="b big"><td>Khách cần trả</td><td class="r">${money(inv.total)}</td></tr>
  <tr><td>Khách thanh toán (${METHODS[inv.method] || ''})</td><td class="r">${money(inv.given ?? inv.paid)}</td></tr>
  ${inv.given > inv.total ? `<tr><td>Tiền thừa</td><td class="r">${money(inv.given - inv.total)}</td></tr>` : ''}
  ${inv.ship_fee ? `<tr><td>Phí giao hàng</td><td class="r">${money(inv.ship_fee)}</td></tr>` : ''}
  ${inv.cod && !inv.cod_collected ? `<tr class="b"><td>Thu hộ (COD)</td><td class="r">${money(inv.cod)}</td></tr>` : remain > 0 ? `<tr class="b"><td>Còn nợ</td><td class="r">${money(remain)}</td></tr>` : ''}</table>
  ${inv.delivery ? `<div class="line"></div><div class="s"><b>Giao đến:</b> ${esc([inv.delivery.receiver, inv.delivery.phone].filter(Boolean).join(' – '))}<br>${esc(inv.delivery.address || '')}${inv.delivery.note ? '<br>Ghi chú: ' + esc(inv.delivery.note) : ''}</div>` : ''}
  ${qr ? `<img src="${qr}" alt=""><div class="c s">Quét mã để chuyển khoản</div>` : ''}
  <div class="line"></div><div class="c s">${esc(sh.footer || 'Cảm ơn quý khách, hẹn gặp lại!')}</div>`;
}

// Biểu đồ cột (SVG) có chú thích khi rê chuột / chạm
export function barChart(el, data, { fmt = money, label = d => d.l, h = 220 } = {}) {
  const W = Math.max(el.clientWidth || 600, 280), H = h, L = 54, B = 26, T = 10;
  const max = Math.max(1, ...data.map(d => d.v)); const nice = niceMax(max);
  const bw = (W - L - 8) / Math.max(data.length, 1), gap = Math.min(6, bw * 0.3);
  const y = v => T + (H - T - B) * (1 - Math.max(v, 0) / nice);
  const every = Math.ceil(data.length / Math.floor((W - L) / 46));
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="Biểu đồ">`;
  for (let i = 0; i <= 4; i++) { const v = nice * i / 4, yy = y(v); s += `<line x1="${L}" x2="${W}" y1="${yy}" y2="${yy}" class="grid"/><text x="${L - 6}" y="${yy + 4}" class="ax" text-anchor="end">${short(v)}</text>`; }
  data.forEach((d, i) => {
    const x = L + i * bw + gap / 2, w = Math.max(bw - gap, 1), yy = y(d.v), hh = Math.max(H - B - yy, d.v > 0 ? 2 : 0);
    s += `<g class="bar" data-i="${i}"><rect x="${L + i * bw}" y="${T}" width="${bw}" height="${H - B - T}" class="hit"/>
      <path d="${roundTop(x, yy, w, hh)}" class="fill"/></g>`;
    if (i % every === 0) s += `<text x="${x + w / 2}" y="${H - 8}" class="ax" text-anchor="middle">${esc(label(d))}</text>`;
  });
  s += `<line x1="${L}" x2="${W}" y1="${H - B}" y2="${H - B}" class="base"/></svg><div class="tip" hidden></div>`;
  el.innerHTML = s; el.classList.add('chart');
  const tip = $('.tip', el);
  $$('.bar', el).forEach(g => {
    const show = () => { const d = data[+g.dataset.i]; $$('.bar.on', el).forEach(x => x.classList.remove('on')); g.classList.add('on'); tip.innerHTML = `<b>${esc(d.full || label(d))}</b><br>${fmt(d.v)}${d.sub ? `<br><span>${esc(d.sub)}</span>` : ''}`; tip.hidden = false;
      const r = g.getBoundingClientRect(), pr = el.getBoundingClientRect(); let lx = r.left - pr.left + r.width / 2 - tip.offsetWidth / 2; lx = Math.max(0, Math.min(lx, pr.width - tip.offsetWidth)); tip.style.left = lx + 'px'; tip.style.top = '0px'; };
    g.addEventListener('mouseenter', show); g.addEventListener('click', show);
  });
  el.onmouseleave = () => { tip.hidden = true; $$('.bar.on', el).forEach(x => x.classList.remove('on')); };
}
function roundTop(x, y, w, h) { if (h <= 0) return ''; const r = Math.min(4, w / 2, h); return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`; }
function niceMax(v) { const p = Math.pow(10, Math.floor(Math.log10(v))); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; }
export function short(v) { v = Math.round(v); if (Math.abs(v) >= 1e9) return +(v / 1e9).toFixed(1) + ' tỷ'; if (Math.abs(v) >= 1e6) return +(v / 1e6).toFixed(1) + ' tr'; if (Math.abs(v) >= 1e3) return +(v / 1e3).toFixed(0) + 'k'; return String(v); }

// Thanh ngang (hàng bán chạy…)
export function hbars(rows, fmt = money) {
  const max = Math.max(1, ...rows.map(r => r.v));
  return `<div class="hbars">${rows.map(r => `<div class="hb"><div class="hbl"><span>${esc(r.l)}</span><b>${fmt(r.v)}</b></div><div class="hbt"><i style="width:${Math.max(2, r.v / max * 100)}%"></i></div>${r.sub ? `<div class="mute small">${esc(r.sub)}</div>` : ''}</div>`).join('')}</div>`;
}

// Hộp chọn có tìm kiếm (khách hàng, nhà cung cấp, hàng hóa)
// opts: {input, list:()=>[], text:r=>str, sub:r=>str, onPick:r, onEnter:q→bool, max}
export function picker(input, opts) {
  const box = document.createElement('div'); box.className = 'pick'; box.hidden = true;
  input.parentNode.style.position = 'relative'; input.parentNode.appendChild(box);
  let items = [], idx = 0;
  const render = () => {
    const q = input.value; items = opts.list().filter(r => match(q, opts.text(r), opts.keys ? opts.keys(r) : '')).slice(0, opts.max || 30);
    idx = 0;
    box.innerHTML = items.length ? items.map((r, i) => `<div class="pi${i === 0 ? ' on' : ''}" data-i="${i}"><div>${opts.html ? opts.html(r) : esc(opts.text(r))}</div>${opts.sub ? `<div class="mute small">${opts.sub(r)}</div>` : ''}</div>`).join('')
      : `<div class="pi mute">${opts.emptyText || 'Không tìm thấy'}</div>`;
    if (opts.extra) box.insertAdjacentHTML('beforeend', `<div class="pi pextra">${opts.extra}</div>`);
    box.hidden = false;
    $$('.pi[data-i]', box).forEach(el => el.onmousedown = e => { e.preventDefault(); pick(items[+el.dataset.i]); });
    const ex = $('.pextra', box); if (ex) ex.onmousedown = e => { e.preventDefault(); box.hidden = true; opts.onExtra(input.value); };
  };
  const pick = r => { box.hidden = true; opts.onPick(r); };
  input.addEventListener('input', render);
  input.addEventListener('focus', () => { if (opts.openOnFocus !== false) render(); });
  input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) box.hidden = true; }, 150));
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (box.hidden) render(); idx = Math.max(0, Math.min(items.length - 1, idx + (e.key === 'ArrowDown' ? 1 : -1))); $$('.pi[data-i]', box).forEach((el, i) => el.classList.toggle('on', i === idx)); const on = $('.pi.on', box); if (on) on.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { e.preventDefault(); if (opts.onEnter && opts.onEnter(input.value.trim())) { box.hidden = true; return; } if (!box.hidden && items[idx]) pick(items[idx]); }
    else if (e.key === 'Escape') box.hidden = true;
  });
  return { close: () => { box.hidden = true; }, refresh: render };
}

export const badge = (t, c = '') => `<span class="bdg ${c}">${t}</span>`;
export const stBadge = s => s === 'cancelled' ? badge('Đã hủy', 'red') : badge('Hoàn thành', 'green');
export const icon = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;

// ======================= TRANG DANH SÁCH KIỂU KIOTVIET =======================
// Bộ lọc bên trái, ô tìm + nút bên phải, bảng có dòng mở chi tiết ngay bên dưới.
const TIME_OPTS = [['today', 'Hôm nay'], ['yesterday', 'Hôm qua'], ['7d', '7 ngày qua'], ['30d', '30 ngày qua'], ['month', 'Tháng này'], ['lastmonth', 'Tháng trước'], ['year', 'Năm nay'], ['all', 'Toàn thời gian'], ['custom', 'Tùy chỉnh']];
function fboxHtml(f, st) {
  let inner = '';
  if (f.type === 'time') inner = `<div class="opts">${TIME_OPTS.map(([k, l]) => `<label class="opt"><input type="radio" name="f_rk" value="${k}"${st.rk === k ? ' checked' : ''}> ${l}</label>`).join('')}</div>
    <div class="fcus"${st.rk === 'custom' ? '' : ' hidden'}><input type="date" class="ffrom" value="${st.from}"><input type="date" class="fto" value="${st.to}"></div>`;
  else if (f.type === 'radio') inner = `<div class="opts">${f.options.map(([v, l]) => `<label class="opt"><input type="radio" name="f_${f.k}" value="${esc(v)}"${String(st[f.k]) === String(v) ? ' checked' : ''}> ${esc(l)}</label>`).join('')}</div>`;
  else if (f.type === 'checks') inner = `<div class="opts">${f.options.map(([v, l]) => `<label class="opt"><input type="checkbox" name="f_${f.k}" value="${esc(v)}"${(st[f.k] || []).includes(v) ? ' checked' : ''}> ${esc(l)}</label>`).join('')}</div>`;
  else if (f.type === 'select') inner = `<select name="f_${f.k}">${f.options.map(([v, l]) => `<option value="${esc(v)}"${String(st[f.k]) === String(v) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  return `<div class="fbox" data-k="${f.k}"><h3>${f.t}</h3>${inner}</div>`;
}
export function listPage(m, cfg) {
  const st = cfg.state;
  (cfg.filters || []).forEach(f => {
    if (f.type === 'time') { if (!st.rk) { st.rk = f.def || 'month'; [st.from, st.to] = range(st.rk); } }
    else if (st[f.k] === undefined) st[f.k] = f.def;
  });
  if (st.q === undefined) st.q = '';
  m.innerHTML = `<div class="lp${cfg.filters && cfg.filters.length ? '' : ' nofil'}">
    <aside class="lside"><div class="lsh"><h1>${cfg.title}</h1><button class="x lfclose" aria-label="Đóng">×</button></div>${(cfg.filters || []).map(f => fboxHtml(f, st)).join('')}${cfg.sideExtra || ''}</aside>
    <div class="lov"></div>
    <section class="lmain"><h1 class="lmt">${cfg.title}</h1>
      <div class="ltool">${cfg.noSearch ? '' : `<div class="srch">${icon('search')}<input class="lq" placeholder="${cfg.placeholder || 'Tìm kiếm'}" value="${esc(st.q)}"></div>`}
        ${cfg.filters && cfg.filters.length ? `<button class="btn lfbtn">${icon('filter')} Lọc</button>` : ''}<div class="pact">${cfg.actions || ''}</div></div>
      ${cfg.top || ''}<div class="lsum"></div><div class="card flush ltable"><div class="lbody"><div class="center"><div class="spin"></div></div></div></div></section></div>`;
  const side = $('.lside', m), lp = $('.lp', m);
  const openF = on => lp.classList.toggle('fopen', on);
  const fb = $('.lfbtn', m); if (fb) fb.onclick = () => openF(true);
  $('.lfclose', m).onclick = () => openF(false); $('.lov', m).onclick = () => openF(false);
  let rows = [], shown = 600, openId = null;
  const api = { st, reload, redraw, rows: () => rows };
  async function reload() {
    try { rows = await cfg.load(st); redraw(); } catch (e) { $('.lbody', m).innerHTML = `<p class="err pad">${esc(e.message)}</p>`; }
  }
  function list() {
    let l = cfg.filter ? cfg.filter(rows, st) : rows;
    if (st.q && cfg.keys) l = l.filter(r => match(st.q, ...cfg.keys(r)));
    return l;
  }
  function redraw() {
    const l = list(), cols = cfg.cols(st);
    const s = $('.lsum', m); s.innerHTML = cfg.sum ? cfg.sum(l, st) : ''; s.hidden = !s.innerHTML;
    const view = l.slice(0, shown);
    $('.lbody', m).innerHTML = `<div class="tw"><table class="dt kv-t"><thead><tr>${cols.map(c => `<th class="${c.n ? 'n' : ''}">${c.t}</th>`).join('')}</tr></thead>
      ${cfg.foot && l.length ? `<tbody class="ftop"><tr>${cfg.foot(l, st).map((f, i) => `<td class="${cols[i] && cols[i].n ? 'n' : ''}">${f ?? ''}</td>`).join('')}</tr></tbody>` : ''}
      <tbody class="rows">${view.length ? view.map((r, i) => `<tr data-i="${i}" class="click${cfg.rowClass ? ' ' + cfg.rowClass(r) : ''}">${cols.map(c => `<td class="${c.n ? 'n' : ''}" data-l="${esc(c.t)}">${c.r ? c.r(r) : esc(r[c.k])}</td>`).join('')}</tr>`).join('')
        : `<tr><td colspan="${cols.length}" class="empty">${cfg.empty || 'Không có dữ liệu'}</td></tr>`}</tbody></table></div>
      ${l.length > shown ? `<div class="center-t pad"><button class="btn lmore">Xem thêm (${l.length - shown})</button></div>` : ''}`;
    const more = $('.lmore', m); if (more) more.onclick = () => { shown += 600; redraw(); };
    if (cfg.after) cfg.after($('.lbody', m), view, api);
    $$('tbody.rows tr[data-i]', m).forEach(tr => tr.onclick = e => {
      if (e.target.closest('a,button,input,select,label')) return;
      const r = view[+tr.dataset.i], nx = tr.nextElementSibling;
      $$('tr.dx', m).forEach(x => x.remove()); $$('tr.open', m).forEach(x => x.classList.remove('open'));
      if (nx && nx.classList.contains('dx') && openId === r) { openId = null; return; }
      if (!cfg.detail) return;
      openId = r; tr.classList.add('open');
      const dx = document.createElement('tr'); dx.className = 'dx'; dx.innerHTML = `<td colspan="${cols.length}"><div class="dpanel"><div class="center"><div class="spin"></div></div></div></td>`;
      tr.after(dx);
      Promise.resolve(cfg.detail(r, $('.dpanel', dx), reload)).catch(er => { $('.dpanel', dx).innerHTML = `<p class="err">${esc(er.message)}</p>`; });
    });
  }
  const q = $('.lq', m); if (q) q.oninput = () => { st.q = q.value; shown = 600; redraw(); };
  // sự kiện bộ lọc
  (cfg.filters || []).forEach(f => {
    const box = $(`.fbox[data-k="${f.k}"]`, side); if (!box) return;
    const after = () => { if (f.server === false) redraw(); else reload(); };
    if (f.type === 'time') {
      $$('input[name=f_rk]', box).forEach(i => i.onchange = () => { st.rk = i.value; $('.fcus', box).hidden = st.rk !== 'custom'; if (st.rk !== 'custom') { [st.from, st.to] = range(st.rk); reload(); } });
      $$('.ffrom,.fto', box).forEach(i => i.onchange = () => { st.from = $('.ffrom', box).value || st.from; st.to = $('.fto', box).value || st.to; if (st.from > st.to) [st.from, st.to] = [st.to, st.from]; reload(); });
    } else if (f.type === 'radio') $$('input', box).forEach(i => i.onchange = () => { st[f.k] = i.value; after(); });
    else if (f.type === 'checks') $$('input', box).forEach(i => i.onchange = () => { st[f.k] = $$('input:checked', box).map(x => x.value); after(); });
    else if (f.type === 'select') $('select', box).onchange = e => { st[f.k] = e.target.value; after(); };
  });
  if (cfg.bind) cfg.bind(m, api);
  reload();
  return api;
}

// Khung chi tiết trong dòng mở rộng: tab + nút thao tác
// tabs: [[key, label, async (el) => void]], actions: html, bind(panel)
export async function detailTabs(box, { title = '', tabs, actions = '', bind }) {
  box.innerHTML = `${title ? `<div class="dtitle">${title}</div>` : ''}<div class="tabs sm">${tabs.map(([k, l], i) => `<button class="tab${i ? '' : ' on'}" data-t="${k}">${l}</button>`).join('')}</div><div class="dbody"></div>${actions ? `<div class="dact">${actions}</div>` : ''}`;
  const body = $('.dbody', box);
  const show = async k => { $$('.tabs .tab', box).forEach(t => t.classList.toggle('on', t.dataset.t === k)); body.innerHTML = '<div class="center"><div class="spin"></div></div>'; const t = tabs.find(x => x[0] === k); try { await t[2](body); } catch (e) { body.innerHTML = `<p class="err">${esc(e.message)}</p>`; } };
  $$('.tabs .tab', box).forEach(t => t.onclick = () => show(t.dataset.t));
  await show(tabs[0][0]);
  if (bind) bind(box);
}
// Mở chi tiết trong hộp thoại (khi xem từ trang khác)
export function modalBox(title, sub = '') { const sh = openModal(`${modalHead(title, sub)}<div class="mbody"></div>`, { wide: true }); return $('.mbody', sh); }
export const kvGrid = pairs => `<div class="kvg">${pairs.filter(Boolean).map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>`;
export const DST = { cho_lay: ['Chờ lấy hàng', 'amber'], dang_giao: ['Đang giao', 'blue'], thanh_cong: ['Giao thành công', 'green'], chuyen_hoan: ['Chuyển hoàn', 'red'], da_huy: ['Đã hủy', 'red'] };
export const OST = { tam: ['Phiếu tạm', ''], xac_nhan: ['Đã xác nhận', 'blue'], hoan_thanh: ['Hoàn thành', 'green'], huy: ['Đã hủy', 'red'] };
export const TIME_FILTER = { k: 'rk', t: 'Thời gian', type: 'time' };
