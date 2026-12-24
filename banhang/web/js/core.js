// Thảo Nguyên Bán Hàng – phần dùng chung: kết nối máy chủ, dữ liệu, tiện ích giao diện
export const SUPABASE_URL = 'https://nwaptvcdiuiginzsbfxn.supabase.co';
export const FN = SUPABASE_URL + '/functions/v1/banhang';
export const DOMAIN = 'tn-banhang.app';
export const emailOf = u => u + '@' + DOMAIN;

let KEY = '';
try { KEY = (await fetch(FN + '/config').then(r => r.json())).key; try { localStorage.setItem('tnbh-key', KEY); } catch (e2) { /* bỏ qua */ } } catch (e) { try { KEY = localStorage.getItem('tnbh-key'); } catch (e2) { /* bỏ qua */ } }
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
// Hàm báo cáo có thêm p_branch khi có nhiều chi nhánh (S.rb: chi nhánh đang xem báo cáo, null = tất cả)
const BR_FNS = { bh_dashboard: 1, bh_report: 1, bh_report2: 1, bh_report_tx: 1, bh_sales_qty: 1, bh_commission_report: 1, bh_cash_sum: 1 };
export const rpc = async (fn, args) => ok(await sb.rpc(fn, S.multi && BR_FNS[fn] && !(args && 'p_branch' in args) ? { ...(args || {}), p_branch: S.rb === undefined ? S.branch : S.rb } : args));

// ---------------- trạng thái ----------------
export const S = { branches: [], branch: null, multi: false, bstock: null, me: null, staff: [], shop: {}, products: [], cats: [], customers: [], suppliers: [], loaded: {} };
export const ROLES = { owner: 'Chủ cửa hàng', admin: 'Quản lý', staff: 'Nhân viên' };
// Phân quyền chi tiết: [mã, tên, mặc định, quyền cha]. Quyền con chưa đặt riêng thì theo quyền cha (giống bh_can trên máy chủ).
export const PERM_GROUPS = [
  ['Bán hàng', [['ban', 'Bán hàng tại quầy, tạo hóa đơn', true], ['dathang', 'Tạo, sửa, hủy phiếu đặt hàng', true, 'ban'], ['giao', 'Giao hàng: vận đơn, trạng thái giao, đối tác giao hàng', true, 'ban'],
    ['baohanh', 'Bảo hành, sửa chữa', true, 'ban'], ['chotca', 'Mở ca, chốt ca, đếm tiền két', true, 'ban'], ['sua_gia', 'Sửa giá, giảm giá khi bán', false],
    ['huy', 'Hủy hóa đơn', false], ['tra', 'Nhận trả hàng, đổi hàng', false, 'huy'], ['lichsu', 'Xem lại hóa đơn, trả hàng, giá bán của các ngày trước (không tích: chỉ xem được trong hôm nay)', false]]],
  ['Khách hàng', [['khach', 'Thêm, sửa khách hàng, nhóm khách', true], ['khuyenmai', 'Khuyến mại, voucher, tích điểm, hạng thành viên', false]]],
  ['Hàng hóa & kho', [['hang', 'Thêm, sửa hàng hóa, thiết lập giá', false], ['kiemkho', 'Kiểm kho', false, 'hang'], ['xuathuy', 'Xuất hủy, xuất dùng nội bộ', false, 'hang'],
    ['chuyenhang', 'Chuyển hàng giữa chi nhánh', false, 'hang'], ['sanxuat', 'Sản xuất, định lượng nguyên liệu', false, 'hang'], ['gia_von', 'Xem giá vốn, lợi nhuận', false]]],
  ['Mua hàng', [['nhap', 'Nhập hàng, trả hàng nhập, đặt hàng nhập, nhà cung cấp', false], ['muadichvu', 'Mua dịch vụ, hóa đơn đầu vào', false, 'nhap']]],
  ['Tiền', [['quy', 'Sổ quỹ: lập phiếu thu, phiếu chi, nhận tiền thu hộ', false], ['congno', 'Thu nợ khách, trả nợ nhà cung cấp, đối soát công nợ', false, 'quy']]],
  ['Báo cáo', [['baocao', 'Xem tổng quan, báo cáo doanh thu, xuất nhập tồn', false]]]
];
// Chăm sóc khách hàng (hộp thư Facebook / Zalo): bật "cs" mới dùng được các quyền bên dưới
export const CS_PERMS = [['cs_reply', 'Trả lời tin nhắn, bình luận của khách', true], ['cs_phone', 'Xem số điện thoại khách', true], ['cs_assign', 'Giao hội thoại cho nhân viên khác', true],
  ['cs_comment', 'Ẩn, hiện, thích bình luận', true], ['cs_order', 'Lên đơn bán hàng từ hội thoại', true], ['cs_customers', 'Xem danh sách khách cần chăm sóc', true],
  ['cs_custEdit', 'Thêm, sửa khách, ghi lịch sử chăm sóc', true], ['cs_custImport', 'Tải file khách lên', false], ['cs_custExport', 'Xuất file danh sách khách', false],
  ['cs_report', 'Xem báo cáo chăm sóc khách hàng', true]];
export const CS_SCOPES = [['all', 'Thấy tất cả hội thoại'], ['free', 'Thấy hội thoại của mình + chưa giao cho ai'], ['mine', 'Chỉ thấy hội thoại được giao cho mình']];
export const PERMS = [...PERM_GROUPS.flatMap(g => g[1]), ['cs', 'Vào mục Chăm sóc khách hàng (Facebook, Zalo)', false], ...CS_PERMS];
export const isAdmin = () => S.me && ['owner', 'admin'].includes(S.me.role);
export function permOf(perms, k) {
  perms = perms || {};
  if (perms[k] !== undefined) return perms[k] === true;
  const d = PERMS.find(p => p[0] === k) || [];
  if (d[3]) return permOf(perms, d[3]);
  return !!d[2];
}
export function can(k) {
  if (!S.me) return false;
  if (isAdmin()) return true;
  if (k.startsWith('cs_') && !permOf(S.me.perms, 'cs')) return false;
  return permOf(S.me.perms, k);
}
export const METHODS = { tien_mat: 'Tiền mặt', chuyen_khoan: 'Chuyển khoản', the: 'Thẻ', vi: 'Ví điện tử' };
export const methodName = k => k === 'nhieu' ? 'Nhiều phương thức' : METHODS[k] || '';
export const FUNDS = { tien_mat: ['tien_mat'], ngan_hang: ['chuyen_khoan', 'the'], vi: ['vi'] };
export const nameOf = u => (S.staff.find(s => s.username === u) || {}).name || u || '';

async function all(q) { // tải hết (vượt giới hạn 1000 dòng)
  let out = [], from = 0;
  for (;;) { const d = ok(await q().range(from, from + 999)); out = out.concat(d); if (d.length < 1000) break; from += 1000; }
  return out;
}
export async function loadProducts() {
  const [ps, bs] = await Promise.all([all(() => sb.from('bh_products').select('*').order('name')), S.multi ? all(() => sb.from('bh_branch_stock').select('product_id,stock').eq('branch_id', S.branch)) : null]);
  const bm = bs ? new Map(bs.map(x => [x.product_id, +x.stock])) : null;
  S.products = ps.map(p => ({ ...p, kind: p.kind || 'hang', sell_direct: p.sell_direct !== false, online: p.online !== false, stockAll: p.stock, stock: bm ? (bm.get(p.id) || 0) : p.stock }));
  S.loaded.p = 1; return S.products;
}
// Chi nhánh
export async function loadBranches() {
  S.branches = ok(await sb.from('bh_branches').select('*').order('id')) || [];
  const act = S.branches.filter(b => b.active);
  S.multi = act.length > 1;
  const mine = S.me && S.me.branch_id && act.find(b => b.id === S.me.branch_id);
  const allowed = act.filter(b => canBranch(b.id));
  S.branch = mine && canBranch(mine.id) ? mine.id : (allowed[0] || act[0] || {}).id || null;
  if (S.rb === undefined || (S.rb !== null && !act.some(b => b.id === S.rb))) S.rb = S.branch;
  return S.branches;
}
export const canBranch = id => !S.me || S.me.role === 'owner' || !S.me.branches || S.me.branches.includes(id);
export const branchName = id => (S.branches.find(b => b.id === id) || {}).name || '';
export const myBranches = () => S.branches.filter(b => b.active && canBranch(b.id));
export async function loadCats() { S.cats = ok(await sb.from('bh_categories').select('*').order('name')); return S.cats; }
export async function loadCustomers() { S.customers = await all(() => sb.from('bh_customers').select('*').order('name')); S.loaded.c = 1; return S.customers; }
export async function loadSuppliers() { S.suppliers = await all(() => sb.from('bh_suppliers').select('*').order('name')); S.loaded.s = 1; return S.suppliers; }
export async function loadStaff() { S.staff = ok(await sb.from('bh_staff').select('*').order('created_at')); return S.staff; }
export async function loadShop() {
  const rows = ok(await sb.from('bh_settings').select('key,value').in('key', ['shop', 'tiers'])) || [];
  const g = k => (rows.find(r => r.key === k) || {}).value;
  S.shop = g('shop') || {}; S.tiers = g('tiers') || null; return S.shop;
}
// Hạng thành viên theo tổng tiền đã mua
// Mã vạch cân điện tử → { p, qty } hoặc null
export function parseScale(code) {
  const sc = S.shop.scale; if (!sc || !sc.enabled) return null;
  const v = String(code || '').trim(), pre = sc.prefix || '20', cl = sc.codeLen || 5, vl = sc.valLen || 5;
  if (!/^\d+$/.test(v) || !v.startsWith(pre) || v.length < pre.length + cl + vl) return null;
  const pc = v.substr(pre.length, cl), val = parseInt(v.substr(pre.length + cl, vl), 10);
  const n = parseInt(pc, 10);
  const p = S.products.find(x => x.active && (x.barcode === pc || x.code === pc)) || S.products.find(x => x.active && /\d/.test(x.code) && parseInt(x.code.replace(/\D/g, ''), 10) === n);
  if (!p || !(val > 0)) return null;
  const qty = sc.mode === 'price' ? (p.price > 0 ? Math.round(val / p.price * 1000) / 1000 : 0) : val / Math.pow(10, sc.decimals ?? 3);
  return qty > 0 ? { p, qty, amount: sc.mode === 'price' ? val : null } : null;
}
export const tierOf = c => { const T = S.tiers; if (!c || !T || !T.enabled || !T.list) return null; let best = null; for (const t of T.list) if ((+c.total_spent || 0) >= (t.min || 0) && (!best || (t.min || 0) >= (best.min || 0))) best = t; return best; };
export const ensure = async (...k) => Promise.all(k.map(x => (x === 'p' && !S.loaded.p) ? loadProducts() : (x === 'c' && !S.loaded.c) ? loadCustomers() : (x === 's' && !S.loaded.s) ? loadSuppliers() : null));
export const catName = id => (S.cats.find(c => c.id === id) || {}).name || '';

// ---------------- tiện ích ----------------
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NF = new Intl.NumberFormat('en-US');
export const money = n => NF.format(Math.round(Number(n) || 0));
export const qtyF = n => { const v = Number(n) || 0; return Number.isInteger(v) ? NF.format(v) : v.toLocaleString('en-US', { maximumFractionDigits: 3 }); };
export const parseMoney = s => { const v = String(s ?? '').replace(/[^\d-]/g, ''); return v ? parseInt(v, 10) : 0; };
export const parseQty = s => { const v = parseFloat(String(s ?? '').replace(/\s|,/g, '')); return isFinite(v) ? v : 0; };
export const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
export const match = (q, ...fields) => { const n = norm(q); if (!n) return true; const h = norm(fields.join(' ')); return n.split(/\s+/).every(w => h.includes(w)); };
const pad = n => String(n).padStart(2, '0');
export const dt = s => { const d = new Date(s); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}\u00a0${pad(d.getHours())}:${pad(d.getMinutes())}`; };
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
    case 'lastyear': return [ymd(new Date(t.getFullYear() - 1, 0, 1)), ymd(new Date(t.getFullYear() - 1, 11, 31))];
    case 'week': { const m = new Date(t); m.setDate(t.getDate() - (t.getDay() + 6) % 7); return [ymd(m), ymd(t)]; }
    case 'lastweek': { const m = new Date(t); m.setDate(t.getDate() - (t.getDay() + 6) % 7 - 7); const e = new Date(m); e.setDate(m.getDate() + 6); return [ymd(m), ymd(e)]; }
    case 'quarter': return [ymd(new Date(t.getFullYear(), Math.floor(t.getMonth() / 3) * 3, 1)), ymd(t)];
    case 'lastquarter': { const q = Math.floor(t.getMonth() / 3) * 3; return [ymd(new Date(t.getFullYear(), q - 3, 1)), ymd(new Date(t.getFullYear(), q, 0))]; }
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
// Nhiều trang tính: sheets = [[tên, rows], ...]
export async function exportBook(name, sheets) {
  await loadScript(XLSX_URL);
  const wb = window.XLSX.utils.book_new();
  sheets.forEach(([n, rows]) => window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(rows.length ? rows : [{ '': 'Không có dữ liệu' }]), String(n).slice(0, 31)));
  window.XLSX.writeFile(wb, name + '.xlsx');
}
export const fetchAll = q => all(q);
// Ảnh chụp dữ liệu để mở được màn hình bán hàng khi mất mạng
const SNAP = 'tnbh-snap';
export function saveSnap(extra = {}) {
  try {
    const old = readSnap() || {};
    const cus = S.customers.map(c => ({ id: c.id, code: c.code, name: c.name, phone: c.phone, debt: c.debt, debt_limit: c.debt_limit, total_spent: c.total_spent, points: c.points, grp: c.grp, pricebook_id: c.pricebook_id, address: c.address }));
    localStorage.setItem(SNAP, JSON.stringify({ ...old, ...extra, at: new Date().toISOString(), me: S.me, staff: S.staff, shop: S.shop, tiers: S.tiers, cats: S.cats, branches: S.branches, branch: S.branch, multi: S.multi, products: S.products, customers: cus }));
  } catch (e) { /* bộ nhớ đầy: bỏ qua */ }
}
export function readSnap() { try { return JSON.parse(localStorage.getItem(SNAP)); } catch (e) { return null; } }
export const isOfflineErr = e => !navigator.onLine || /Failed to fetch|NetworkError|Load failed|fetch failed|Mất mạng/i.test(String(e && (e.message || e)));
export async function exportXlsx(name, rows) {
  await loadScript(XLSX_URL);
  const ws = window.XLSX.utils.json_to_sheet(rows); const wb = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(wb, ws, 'Dữ liệu'); window.XLSX.writeFile(wb, name + '.xlsx');
}
export async function readXlsx(file) {
  await loadScript(XLSX_URL);
  const wb = /\.csv$/i.test(file.name || '') ? window.XLSX.read((await file.text()).replace(/^\uFEFF/, ''), { type: 'string', raw: true }) : window.XLSX.read(await file.arrayBuffer());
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
export function printHtml(body, { size = '80mm', copies = 1 } = {}) {
  const n = Math.max(1, Math.min(3, parseInt(copies) || 1)); if (n > 1) body = Array.from({ length: n }, (_, i) => `<div${i < n - 1 ? ' style="page-break-after:always;break-after:page"' : ''}>${body}</div>`).join('');
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  const w = size === '80mm' ? '72mm' : size === '58mm' ? '50mm' : 'auto';
  f.contentDocument.write(`<!doctype html><html><head><meta charset="utf-8"><title>In</title><style>
    @page{size:${size === 'A4' ? 'A4' : size === 'A5' ? 'A5' : size + ' auto'};margin:${size === 'A4' || size === 'A5' ? '12mm' : '3mm'}}
    body{font-family:Arial,Helvetica,'Liberation Sans',sans-serif;font-size:${size === '58mm' ? 11 : 12.5}px;color:#000;margin:0;${w !== 'auto' ? 'width:' + w : ''}}
    h1{font-size:16px;margin:0 0 2px;text-align:center}.c{text-align:center}.r{text-align:right}.b{font-weight:700}.s{font-size:11px}
    table{width:100%;border-collapse:collapse}td,th{padding:3px 0;vertical-align:top}th{text-align:left;border-bottom:1px dashed #000}
    .line{border-top:1px dashed #000;margin:6px 0}.debtbox td{padding:2px 0}.big{font-size:15px}img{display:block;margin:6px auto;max-width:180px}
    ${size === 'A4' || size === 'A5' ? 'td,th{padding:5px 6px;border-bottom:1px solid #ccc}' : ''}
  </style></head><body>${body}</body></html>`);
  f.contentDocument.close();
  const go = () => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 2000); };
  const imgs = [...f.contentDocument.images], fonts = f.contentDocument.fonts ? f.contentDocument.fonts.ready : Promise.resolve();
  Promise.race([Promise.all([fonts, ...imgs.map(i => i.complete ? 1 : new Promise(r => { i.onload = i.onerror = r; }))]), new Promise(r => setTimeout(r, 1500))]).then(() => setTimeout(go, 50));
}
export function qrUrl(amount, info) {
  const b = S.shop.bank || {};
  if (!b.bin || !b.acc) return '';
  return `https://img.vietqr.io/image/${encodeURIComponent(b.bin)}-${encodeURIComponent(b.acc)}-compact2.png?amount=${Math.round(amount)}&addInfo=${encodeURIComponent(info || '')}&accountName=${encodeURIComponent(b.name || '')}`;
}
export function receiptHtml(inv, items) {
  const sh = S.shop;
  const remain = inv.total - inv.paid;
  const qr = sh.printQr !== false && !inv.delivery && (inv.method === 'chuyen_khoan' || remain > 0) ? qrUrl(remain > 0 ? remain : inv.total, inv.code) : '';
  return `${sh.logo && sh.printLogo !== false ? `<img src="${imgUrl(sh.logo)}" alt="" style="max-width:90px;max-height:60px">` : ''}<h1>${esc(sh.name || 'Cửa hàng')}</h1>
  ${(() => { const b = S.multi && S.branches.find(x => x.id === (inv.branch_id || S.branch)); return b ? `<div class="c s b">${esc(b.name)}</div>${b.address ? `<div class="c s">${esc(b.address)}</div>` : ''}${b.phone ? `<div class="c s">ĐT: ${esc(b.phone)}</div>` : ''}` : `${sh.address ? `<div class="c s">${esc(sh.address)}</div>` : ''}${sh.phone ? `<div class="c s">ĐT: ${esc(sh.phone)}</div>` : ''}`; })()}${sh.header ? `<div class="c s">${esc(sh.header)}</div>` : ''}
  <div class="line"></div><div class="c b big">HÓA ĐƠN BÁN HÀNG</div>
  <div class="c s">Số: ${esc(inv.code)} – ${dt(inv.created_at)}</div>
  <div class="s">Khách: ${esc(inv.customer_name)}${inv.customer_phone ? ' – ' + esc(inv.customer_phone) : ''}</div>
  ${sh.printStaff !== false ? `<div class="s">Thu ngân: ${esc(nameOf(inv.staff))}</div>` : ''}
  <table><thead><tr><th>Hàng</th><th class="r">SL</th><th class="r">Đ.giá</th><th class="r">T.tiền</th></tr></thead><tbody>
  ${items.map(i => `<tr><td colspan="4">${esc(i.name)}${i.gift ? ' (tặng)' : ''}${i.unit && i.rate > 1 ? ' – ' + esc(i.unit) : ''}${i.serials && i.serials.length ? '<br><span class="s">SN: ' + esc(i.serials.join(', ')) + '</span>' : ''}${i.note ? '<br><span class="s"><i>Ghi chú: ' + esc(i.note) + '</i></span>' : ''}${(() => { const pw = S.products.find(x => x.id === i.product_id); return pw && pw.warranty_months > 0 ? '<br><span class="s">Bảo hành: ' + pw.warranty_months + ' tháng</span>' : ''; })()}</td></tr><tr><td></td><td class="r">${qtyF(i.qty)}</td><td class="r">${money(i.price - (i.discount || 0))}</td><td class="r">${money((i.price - (i.discount || 0)) * i.qty)}</td></tr>`).join('')}
  </tbody></table><div class="line"></div>
  <table><tr><td>Tổng tiền hàng</td><td class="r">${money(inv.subtotal)}</td></tr>
  ${inv.discount - (inv.promo_discount || 0) - (inv.voucher_discount || 0) - (inv.points_discount || 0) > 0 ? `<tr><td>Giảm giá</td><td class="r">-${money(inv.discount - (inv.promo_discount || 0) - (inv.voucher_discount || 0) - (inv.points_discount || 0))}</td></tr>` : ''}
  ${inv.promo_discount ? `<tr><td>Khuyến mại</td><td class="r">-${money(inv.promo_discount)}</td></tr>` : ''}${inv.voucher_discount ? `<tr><td>Voucher ${esc(inv.voucher_code)}</td><td class="r">-${money(inv.voucher_discount)}</td></tr>` : ''}
  ${inv.points_discount ? `<tr><td>Đổi ${qtyF(inv.points_used)} điểm</td><td class="r">-${money(inv.points_discount)}</td></tr>` : ''}${(inv.surcharges || []).map(x => `<tr><td>${esc(x.name)}</td><td class="r">${money(x.amount)}</td></tr>`).join('')}
  <tr class="b big"><td>Khách cần trả</td><td class="r">${money(inv.total)}</td></tr>
  ${(inv.payments || []).length > 1 ? inv.payments.map(x => `<tr><td>${METHODS[x.method] || x.method}</td><td class="r">${money(x.amount)}</td></tr>`).join('') : `<tr><td>Khách thanh toán (${METHODS[inv.method] || ''})</td><td class="r">${money(inv.given ?? inv.paid)}</td></tr>`}
  ${inv.given > inv.total ? `<tr><td>Tiền thừa</td><td class="r">${money(inv.given - inv.total)}</td></tr>` : ''}
  ${inv.ship_fee ? `<tr><td>Phí giao hàng</td><td class="r">${money(inv.ship_fee)}</td></tr>` : ''}
  ${inv.cod && !inv.cod_collected ? `<tr class="b"><td>Thu hộ (COD)</td><td class="r">${money(inv.cod)}</td></tr>` : inv.old_debt == null && remain > 0 ? `<tr class="b"><td>Còn nợ</td><td class="r">${money(remain)}</td></tr>` : ''}</table>
  ${inv.old_debt != null ? (() => { const od = inv.old_debt, all = od + inv.total, left = od + inv.total - inv.paid - (inv.cod || 0); return `<div class="line"></div><table class="debtbox"><tr><td>Nợ cũ</td><td class="r">${money(od)}</td></tr><tr><td>Hóa đơn này</td><td class="r">${money(inv.total)}</td></tr><tr class="b"><td>Tổng cộng</td><td class="r">${money(all)}</td></tr><tr><td>Đã thanh toán</td><td class="r">${money(inv.paid)}</td></tr><tr class="b big"><td>Còn lại</td><td class="r">${money(left)}</td></tr></table>`; })() : ''}
  ${inv.delivery ? `<div class="line"></div><div class="s"><b>Giao đến:</b> ${esc([inv.delivery.receiver, inv.delivery.phone].filter(Boolean).join(' – '))}<br>${esc(inv.delivery.address || '')}${inv.delivery.note ? '<br>Ghi chú: ' + esc(inv.delivery.note) : ''}</div>` : ''}
  ${qr ? `<img src="${qr}" alt=""><div class="c s">Quét mã để chuyển khoản</div>` : ''}
  ${inv.points_earned ? `<div class="s">Điểm tích lũy lần này: +${qtyF(inv.points_earned)}</div>` : ''}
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
    box.innerHTML = items.length ? items.map((r, i) => `<div class="pi${i === 0 ? ' on' : ''}${opts.action ? ' pia' : ''}" data-i="${i}"><div class="pim"><div>${opts.html ? opts.html(r) : esc(opts.text(r))}</div>${opts.sub ? `<div class="mute small">${opts.sub(r)}</div>` : ''}</div>${opts.action ? `<button type="button" class="btn sm ol pact" tabindex="-1">${opts.action.label}</button>` : ''}</div>`).join('')
      : `<div class="pi mute">${opts.emptyText || 'Không tìm thấy'}</div>`;
    if (opts.extra) box.insertAdjacentHTML('beforeend', `<div class="pi pextra">${opts.extra}</div>`);
    box.hidden = false;
    $$('.pi[data-i]', box).forEach(el => el.onmousedown = e => { e.preventDefault(); if (opts.action && e.target.closest('.pact')) { box.hidden = true; opts.action.fn(items[+el.dataset.i]); return; } pick(items[+el.dataset.i]); });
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

// ======================= TRANG DANH SÁCH (bố cục kiểu KiotViet) =======================
// Cột trái: tiêu đề + 1 khung bộ lọc. Phải: ô tìm, nút, bảng (ô chọn, dòng tổng, bấm dòng mở chi tiết).
export const TIME_GROUPS = [['Theo ngày', [['today', 'Hôm nay'], ['yesterday', 'Hôm qua']]], ['Theo tuần', [['week', 'Tuần này'], ['lastweek', 'Tuần trước'], ['7d', '7 ngày qua']]],
  ['Theo tháng', [['month', 'Tháng này'], ['lastmonth', 'Tháng trước'], ['30d', '30 ngày qua']]], ['Theo quý', [['quarter', 'Quý này'], ['lastquarter', 'Quý trước']]],
  ['Theo năm', [['year', 'Năm nay'], ['lastyear', 'Năm trước'], ['all', 'Toàn thời gian']]]];
export const TIME_LABEL = Object.fromEntries(TIME_GROUPS.flatMap(g => g[1]));
const tsOf = (st, k) => k === 'rk' ? st : (st[k] = st[k] || { rk: 'all', from: range('all')[0], to: range('all')[1] });
export const inTime = (v, t) => { if (!t || t.rk === 'all' && !t.custom) return true; if (!v) return false; const d = ymd(new Date(v)); return d >= t.from && d <= t.to; };
function fboxHtml(f, st) {
  let inner = '';
  const v = st[f.k];
  if (f.type === 'time') {
    const t = tsOf(st, f.k), cus = t.rk === 'custom';
    inner = `<label class="trow"><input type="radio" name="tr_${f.k}" value="p"${cus ? '' : ' checked'}><button type="button" class="tpick">${esc(TIME_LABEL[cus ? 'all' : t.rk] || 'Toàn thời gian')}<span>›</span></button></label>
      <label class="trow"><input type="radio" name="tr_${f.k}" value="c"${cus ? ' checked' : ''}><button type="button" class="tcus">${cus ? `${t.from.split('-').reverse().join('/')} – ${t.to.split('-').reverse().join('/')}` : 'Tùy chỉnh'}<span>${icon('cal')}</span></button></label>
      <div class="fcus"${cus ? '' : ' hidden'}><input type="date" class="ffrom" value="${t.from}"><input type="date" class="fto" value="${t.to}"></div>`;
  } else if (f.type === 'radio') inner = `<div class="opts">${f.options.map(([o, l]) => `<label class="opt"><input type="radio" name="f_${f.k}" value="${esc(o)}"${String(v) === String(o) ? ' checked' : ''}> ${esc(l)}</label>`).join('')}</div>`;
  else if (f.type === 'checks') inner = `<div class="opts">${f.options.map(([o, l]) => `<label class="opt"><input type="checkbox" name="f_${f.k}" value="${esc(o)}"${(v || []).includes(o) ? ' checked' : ''}> ${esc(l)}</label>`).join('')}</div>`;
  else if (f.type === 'pills') inner = `<div class="pills">${f.options.map(([o, l]) => `<button type="button" class="pill${String(v) === String(o) ? ' on' : ''}" data-v="${esc(o)}">${esc(l)}</button>`).join('')}</div>`;
  else if (f.type === 'select') inner = `<select name="f_${f.k}">${f.options.map(([o, l]) => `<option value="${esc(o)}"${String(v) === String(o) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  else if (f.type === 'tags') inner = `<div class="tagbox">${(v || []).map(o => { const op = f.options.find(x => String(x[0]) === String(o)); return op ? `<span class="tag">${esc(op[1])}<button type="button" data-x="${esc(o)}">×</button></span>` : ''; }).join('')}
      <select class="tagadd"><option value="">${(v || []).length ? '+ thêm' : (f.placeholder || 'Chọn')}</option>${f.options.filter(o => !(v || []).includes(o[0])).map(([o, l]) => `<option value="${esc(o)}">${esc(l)}</option>`).join('')}</select></div>`;
  else if (f.type === 'range') inner = `${f.sub ? `<div class="fsub">${f.sub}</div>` : ''}<label class="rg"><span>Từ</span><input class="money rmin" placeholder="Nhập giá trị" value="${v && v.min != null ? money(v.min) : ''}"></label><label class="rg"><span>Tới</span><input class="money rmax" placeholder="Nhập giá trị" value="${v && v.max != null ? money(v.max) : ''}"></label>`;
  else if (f.type === 'text') inner = `<input class="ftext" placeholder="${esc(f.placeholder || '')}" value="${esc(v || '')}">`;
  return `<div class="fsec" data-k="${f.k}"><div class="fh"><h3>${f.t}</h3>${f.link ? `<button type="button" class="lnk flink">${f.link.t}</button>` : ''}</div>${f.hint ? `<div class="fsub">${f.hint}</div>` : ''}${inner}</div>`;
}
export const inRange = (x, r) => !r || ((r.min == null || x >= r.min) && (r.max == null || x <= r.max));
function timePopover(btn, cur, cb) {
  $$('.tpop').forEach(x => x.remove());
  const pop = document.createElement('div'); pop.className = 'tpop';
  pop.innerHTML = TIME_GROUPS.map(([g, os]) => `<div class="tgp"><div class="tgh">${g}</div>${os.map(([k, l]) => `<button type="button" class="${cur === k ? 'on' : ''}" data-k="${k}">${l}</button>`).join('')}</div>`).join('');
  document.body.appendChild(pop);
  const r = btn.getBoundingClientRect(); pop.style.top = (r.bottom + window.scrollY + 4) + 'px'; pop.style.left = Math.min(r.left, window.innerWidth - pop.offsetWidth - 10) + 'px';
  $$('button', pop).forEach(b => b.onclick = e => { e.stopPropagation(); pop.remove(); cb(b.dataset.k); });
  setTimeout(() => document.addEventListener('click', function h(e) { if (!pop.contains(e.target)) { pop.remove(); document.removeEventListener('click', h); } }), 0);
}
export const emptyState = (t = 'Không tìm thấy kết quả', sub = '') => `<div class="emptyst"><div class="eic">${icon('inbox')}</div><b>${t}</b>${sub ? `<p>${sub}</p>` : ''}</div>`;
export function listPage(m, cfg) {
  const st = cfg.state;
  if (cfg.branch && S.multi) {
    const bf = { k: '_br', t: 'Chi nhánh', type: 'checks', server: cfg.branch === 'server', def: [String(S.branch)], options: S.branches.filter(b => b.active || b.id === S.branch).map(b => [String(b.id), b.name]) };
    if (st._brFor !== S.branch) { st._br = bf.def; st._brFor = S.branch; }
    cfg = { ...cfg, filters: [bf, ...(cfg.filters || [])] };
    const f0 = cfg.filter;
    cfg.filter = (rows, s2) => { const l = f0 ? f0(rows, s2) : rows; return !s2._br || !s2._br.length ? l : l.filter(r => r.branch_id == null || s2._br.includes(String(r.branch_id))); };
  }
  (cfg.filters || []).forEach(f => {
    if (f.type === 'time') { const t = tsOf(st, f.k); if (f.k === 'rk' ? !st.rk : !t._init) { t.rk = f.def || 'all'; [t.from, t.to] = range(t.rk); t._init = 1; } }
    else if (st[f.k] === undefined) st[f.k] = f.def;
  });
  if (st.q === undefined) st.q = '';
  const hideKey = 'tnbh-cols-' + (cfg.key || cfg.title);
  let hidden; try { hidden = JSON.parse(localStorage.getItem(hideKey)); } catch (e) { hidden = null; }
  const allCols = () => cfg.cols(st);
  if (!hidden) hidden = allCols().filter(c => c.hide).map(c => c.t);
  const cols = () => allCols().filter(c => !hidden.includes(c.t));
  m.innerHTML = `<div class="lp${cfg.filters && cfg.filters.length ? '' : ' nofil'}">
    <aside class="lside"><div class="lsh"><h1>${cfg.title}</h1><button class="x lfclose" aria-label="Đóng">×</button></div>${cfg.filters && cfg.filters.length ? `<div class="fcard">${cfg.filters.map(f => fboxHtml(f, st)).join('')}</div>` : ''}${cfg.sideExtra || ''}</aside>
    <div class="lov"></div>
    <section class="lmain"><h1 class="lmt">${cfg.title}</h1>
      <div class="ltool">${cfg.noSearch ? '<span class="grow"></span>' : `<div class="srch lsrch">${icon('search')}<input class="lq" placeholder="${cfg.placeholder || 'Tìm kiếm'}" value="${esc(st.q)}"><button class="sfil" title="Bộ lọc">${icon('sliders')}</button></div>`}
        <div class="pact">${cfg.actions || ''}${cfg.noCols ? '' : `<button class="btn ol icon lcols" title="Ẩn / hiện cột">${icon('cols')}</button>`}</div></div>
      ${cfg.top || ''}<div class="lsum"></div><div class="lbulk" hidden></div><div class="card flush ltable"><div class="lbody"><div class="center"><div class="spin"></div></div></div></div></section></div>`;
  const side = $('.lside', m), lp = $('.lp', m);
  const openF = on => lp.classList.toggle('fopen', on);
  const sf = $('.sfil', m); if (sf) sf.onclick = () => { if (matchMedia('(max-width:900px)').matches) openF(true); else { const f = $('.fcard input,.fcard select', m); if (f) f.focus(); } };
  $('.lfclose', m).onclick = () => openF(false); $('.lov', m).onclick = () => openF(false);
  let rows = [], shown = 500, openId = null, sel = new Set();
  const api = { st, reload, redraw, rows: () => rows, list: () => list(), selected: () => list().filter(r => sel.has(r)) };
  async function reload() {
    try { rows = await cfg.load(st); sel = new Set(); redraw(); } catch (e) { $('.lbody', m).innerHTML = `<p class="err pad">${esc(e.message)}</p>`; }
  }
  function list() {
    let l = cfg.filter ? cfg.filter(rows, st) : rows;
    if (st.q && cfg.keys) l = l.filter(r => match(st.q, ...cfg.keys(r)));
    return l;
  }
  function drawBulk() {
    const b = $('.lbulk', m); if (!cfg.bulk) return;
    const n = api.selected().length; b.hidden = !n;
    b.innerHTML = n ? `<span>Đã chọn <b>${n}</b></span>${cfg.bulk.map((x, i) => `<button class="btn sm ${x.danger ? 'danger ghost' : 'ol'}" data-b="${i}">${x.t}</button>`).join('')}<button class="lnk" data-clear>Bỏ chọn</button>` : '';
    $$('[data-b]', b).forEach(x => x.onclick = async () => { await cfg.bulk[+x.dataset.b].fn(api.selected(), api); });
    const c = $('[data-clear]', b); if (c) c.onclick = () => { sel.clear(); redraw(); };
  }
  function redraw() {
    const l = list(), all = allCols(), cs = all.filter(c => !hidden.includes(c.t)), bulk = !!cfg.bulk, star = cfg.star;
    const s = $('.lsum', m); s.innerHTML = cfg.sum ? cfg.sum(l, st) : ''; s.hidden = !s.innerHTML;
    const view = l.slice(0, shown), extra = (bulk ? 1 : 0) + (star ? 1 : 0);
    const footVals = cfg.foot && l.length ? (() => { const fv = cfg.foot(l, st); return cs.map(c => fv[all.indexOf(c)]); })() : null;
    $('.lbody', m).innerHTML = l.length ? `<div class="tw"><table class="dt kv-t"><thead><tr>${bulk ? `<th class="ck"><input type="checkbox" class="ckall"${view.length && view.every(r => sel.has(r)) ? ' checked' : ''}></th>` : ''}${star ? `<th class="ck">${icon('star')}</th>` : ''}${cs.map(c => `<th class="${c.n ? 'n' : ''}">${c.t}</th>`).join('')}</tr></thead>
      ${footVals ? `<tbody class="ftop"><tr>${extra ? `<td colspan="${extra}" class="ftl">Tổng</td>` : ''}${footVals.map((f, i) => `<td class="${cs[i].n ? 'n' : ''}">${!extra && i === 0 && (f == null || f === '') ? '<span class="ftl">Tổng</span>' : f ?? ''}</td>`).join('')}</tr></tbody>` : ''}
      <tbody class="rows">${view.map((r, i) => `<tr data-i="${i}" class="click${sel.has(r) ? ' sel' : ''}${cfg.rowClass ? ' ' + cfg.rowClass(r) : ''}">${bulk ? `<td class="ck"><input type="checkbox" class="ck1"${sel.has(r) ? ' checked' : ''}></td>` : ''}${star ? `<td class="ck"><button class="starb${star.get(r) ? ' on' : ''}" aria-label="Đánh dấu">${icon('star')}</button></td>` : ''}${cs.map(c => `<td class="${c.n ? 'n' : ''}${c.c ? ' ' + c.c : ''}" data-l="${esc(c.t)}">${c.r ? c.r(r) : esc(r[c.k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      ${l.length > shown ? `<div class="center-t pad"><button class="btn lmore">Xem thêm (${l.length - shown})</button></div>` : ''}`
      : emptyState(rows.length || st.q ? 'Không tìm thấy kết quả' : (cfg.emptyTitle || 'Chưa có dữ liệu'), cfg.empty || '');
    const more = $('.lmore', m); if (more) more.onclick = () => { shown += 500; redraw(); };
    if (cfg.after) cfg.after($('.lbody', m), view, api);
    const ca = $('.ckall', m); if (ca) ca.onchange = () => { view.forEach(r => ca.checked ? sel.add(r) : sel.delete(r)); redraw(); };
    $$('tbody.rows tr[data-i]', m).forEach(tr => {
      const r = view[+tr.dataset.i];
      const c1 = $('.ck1', tr); if (c1) c1.onchange = () => { c1.checked ? sel.add(r) : sel.delete(r); tr.classList.toggle('sel', c1.checked); drawBulk(); const a = $('.ckall', m); if (a) a.checked = view.every(x => sel.has(x)); };
      const sb2 = $('.starb', tr); if (sb2) sb2.onclick = async e => { e.stopPropagation(); try { await star.toggle(r); sb2.classList.toggle('on', !!star.get(r)); } catch (er) { fail(er); } };
      tr.onclick = e => {
        if (e.target.closest('a,button,input,select,label,.ck')) return;
        const nx = tr.nextElementSibling;
        $$('tr.dx', m).forEach(x => x.remove()); $$('tr.open', m).forEach(x => x.classList.remove('open'));
        if (nx && nx.classList.contains('dx') && openId === r) { openId = null; return; }
        if (!cfg.detail) return;
        openId = r; tr.classList.add('open');
        const dx = document.createElement('tr'); dx.className = 'dx'; dx.innerHTML = `<td colspan="${cs.length + extra}"><div class="dpanel"><div class="center"><div class="spin"></div></div></div></td>`;
        tr.after(dx);
        Promise.resolve(cfg.detail(r, $('.dpanel', dx), reload)).catch(er => { $('.dpanel', dx).innerHTML = `<p class="err">${esc(er.message)}</p>`; });
      };
    });
    drawBulk();
  }
  const q = $('.lq', m); if (q) q.oninput = () => { st.q = q.value; shown = 500; redraw(); };
  const lc = $('.lcols', m); if (lc) lc.onclick = e => {
    e.stopPropagation(); $$('.tpop').forEach(x => x.remove());
    const pop = document.createElement('div'); pop.className = 'tpop colpop';
    pop.innerHTML = `<div class="tgh">Hiển thị cột</div>${allCols().map(c => `<label class="opt"><input type="checkbox" value="${esc(c.t)}"${hidden.includes(c.t) ? '' : ' checked'}> ${c.t}</label>`).join('')}`;
    document.body.appendChild(pop); const r = lc.getBoundingClientRect(); pop.style.top = (r.bottom + window.scrollY + 4) + 'px'; pop.style.left = Math.max(10, r.right - pop.offsetWidth) + 'px';
    $$('input', pop).forEach(i => i.onchange = () => { hidden = allCols().map(c => c.t).filter(t => !$$('input:checked', pop).some(x => x.value === t)); try { localStorage.setItem(hideKey, JSON.stringify(hidden)); } catch (er) { /* bỏ qua */ } redraw(); });
    setTimeout(() => document.addEventListener('click', function h(ev) { if (!pop.contains(ev.target)) { pop.remove(); document.removeEventListener('click', h); } }), 0);
  };
  // sự kiện bộ lọc
  (cfg.filters || []).forEach(f => {
    const box = $(`.fsec[data-k="${f.k}"]`, side); if (!box) return;
    const after = () => { if (f.server || (f.type === 'time' && f.k === 'rk')) reload(); else { shown = 500; redraw(); } };
    const fl = $('.flink', box); if (fl) fl.onclick = () => f.link.fn();
    if (f.type === 'time') {
      const t = tsOf(st, f.k), cus = $('.fcus', box);
      const setLabel = () => { $('.tpick', box).firstChild.textContent = TIME_LABEL[t.rk === 'custom' ? 'all' : t.rk] || 'Toàn thời gian'; $('.tcus', box).firstChild.textContent = t.rk === 'custom' ? `${t.from.split('-').reverse().join('/')} – ${t.to.split('-').reverse().join('/')}` : 'Tùy chỉnh'; };
      $('.tpick', box).onclick = e => { e.stopPropagation(); timePopover(e.currentTarget, t.rk, k => { t.rk = k; [t.from, t.to] = range(k); $$('input[type=radio]', box)[0].checked = true; cus.hidden = true; setLabel(); after(); }); };
      $('.tcus', box).onclick = () => { $$('input[type=radio]', box)[1].checked = true; cus.hidden = false; };
      $$('input[type=radio]', box).forEach(i => i.onchange = () => { if (i.value === 'c') cus.hidden = false; else { cus.hidden = true; if (t.rk === 'custom') { t.rk = 'all'; [t.from, t.to] = range('all'); setLabel(); after(); } } });
      $$('.ffrom,.fto', box).forEach(i => i.onchange = () => { t.rk = 'custom'; t.custom = 1; t.from = $('.ffrom', box).value || t.from; t.to = $('.fto', box).value || t.to; if (t.from > t.to) [t.from, t.to] = [t.to, t.from]; setLabel(); after(); });
    } else if (f.type === 'radio') $$('input', box).forEach(i => i.onchange = () => { st[f.k] = i.value; after(); });
    else if (f.type === 'checks') $$('input', box).forEach(i => i.onchange = () => { st[f.k] = $$('input:checked', box).map(x => x.value); after(); });
    else if (f.type === 'pills') $$('.pill', box).forEach(b => b.onclick = () => { st[f.k] = b.dataset.v; $$('.pill', box).forEach(x => x.classList.toggle('on', x === b)); after(); });
    else if (f.type === 'select') $('select', box).onchange = e => { st[f.k] = e.target.value; after(); };
    else if (f.type === 'tags') {
      const redo = () => { box.outerHTML = fboxHtml(f, st); listPageRebind(); };
      const listPageRebind = () => { const nb = $(`.fsec[data-k="${f.k}"]`, side); $$('[data-x]', nb).forEach(x => x.onclick = () => { st[f.k] = st[f.k].filter(o => String(o) !== x.dataset.x); redo2(nb); }); $('.tagadd', nb).onchange = e => { if (!e.target.value) return; st[f.k] = [...(st[f.k] || []), f.options.find(o => String(o[0]) === e.target.value)[0]]; redo2(nb); }; };
      const redo2 = nb => { nb.outerHTML = fboxHtml(f, st); listPageRebind(); after(); };
      void redo; listPageRebind();
    } else if (f.type === 'range') {
      moneyInputs(box);
      const upd = () => { const a = $('.rmin', box).value.trim(), b = $('.rmax', box).value.trim(); st[f.k] = { min: a === '' ? null : parseMoney(a), max: b === '' ? null : parseMoney(b) }; after(); };
      $$('input', box).forEach(i => i.onchange = upd);
    } else if (f.type === 'text') { const i = $('.ftext', box); i.oninput = () => { st[f.k] = i.value; after(); }; }
  });
  if (cfg.bind) cfg.bind(m, api);
  reload();
  return api;
}
// Nút có menu xổ xuống (vd "+ Tạo mới ▾")
export function dropBtn(btn, items) {
  btn.onclick = e => {
    e.stopPropagation(); $$('.tpop').forEach(x => x.remove());
    const pop = document.createElement('div'); pop.className = 'tpop menupop';
    pop.innerHTML = items.map(([l], i) => `<button type="button" data-i="${i}">${l}</button>`).join('');
    document.body.appendChild(pop); const r = btn.getBoundingClientRect(); pop.style.top = (r.bottom + window.scrollY + 4) + 'px'; pop.style.left = Math.max(10, Math.min(r.left, window.innerWidth - pop.offsetWidth - 10)) + 'px';
    $$('button', pop).forEach(b => b.onclick = () => { pop.remove(); items[+b.dataset.i][1](); });
    setTimeout(() => document.addEventListener('click', function h(ev) { if (!pop.contains(ev.target)) { pop.remove(); document.removeEventListener('click', h); } }), 0);
  };
}

// Khung chi tiết trong dòng mở rộng: tab + nút thao tác
// tabs: [[key, label, async (el) => void]], actions: html, bind(panel)
export async function detailTabs(box, { title = '', tabs, actions = '', bind, start }) {
  box.innerHTML = `${title ? `<div class="dtitle">${title}</div>` : ''}<div class="tabs sm">${tabs.map(([k, l], i) => `<button class="tab${i ? '' : ' on'}" data-t="${k}">${l}</button>`).join('')}</div><div class="dbody"></div>${actions ? `<div class="dact">${actions}</div>` : ''}`;
  const body = $('.dbody', box);
  const show = async k => { $$('.tabs .tab', box).forEach(t => t.classList.toggle('on', t.dataset.t === k)); body.innerHTML = '<div class="center"><div class="spin"></div></div>'; const t = tabs.find(x => x[0] === k); try { await t[2](body); } catch (e) { body.innerHTML = `<p class="err">${esc(e.message)}</p>`; } };
  $$('.tabs .tab', box).forEach(t => t.onclick = () => show(t.dataset.t));
  await show(start && tabs.some(t => t[0] === start) ? start : tabs[0][0]);
  if (bind) bind(box);
}
// Mở chi tiết trong hộp thoại (khi xem từ trang khác)
export function modalBox(title, sub = '') { const sh = openModal(`${modalHead(title, sub)}<div class="mbody"></div>`, { wide: true }); return $('.mbody', sh); }
export const kvGrid = pairs => `<div class="kvg">${pairs.filter(Boolean).map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>`;
export const DST = { cho_lay: ['Chờ lấy hàng', 'amber'], dang_giao: ['Đang giao', 'blue'], thanh_cong: ['Giao thành công', 'green'], chuyen_hoan: ['Chuyển hoàn', 'red'], da_huy: ['Đã hủy', 'red'] };
export const OST = { tam: ['Phiếu tạm', ''], xac_nhan: ['Đã xác nhận', 'blue'], hoan_thanh: ['Hoàn thành', 'green'], huy: ['Đã hủy', 'red'] };
export const TIME_FILTER = { k: 'rk', t: 'Thời gian', type: 'time' };
export const imgUrl = path => path ? (path.startsWith('http') ? path : SUPABASE_URL + '/storage/v1/object/public/bh-images/' + path) : '';
export async function uploadImage(file) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Ảnh không đọc được')); i.src = URL.createObjectURL(file); });
  const k = Math.min(1, 700 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/webp', .85));
  const path = 'p/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.webp';
  const { error } = await sb.storage.from('bh-images').upload(path, blob, { contentType: 'image/webp', upsert: false });
  if (error) throw new Error('Không tải được ảnh: ' + error.message);
  return path;
}

// Ô số lượng có mũi tên ▲▼ (và phím mũi tên lên/xuống). Gắn cho mọi input.qs trong root.
export function qtyArrows(root, { min = 0 } = {}) {
  $$('input.qs', root).forEach(i => {
    if (i.dataset.qsDone) return; i.dataset.qsDone = 1;
    const w = document.createElement('span'); w.className = 'qsw'; i.parentNode.insertBefore(w, i); w.appendChild(i);
    const a = document.createElement('span'); a.className = 'qsa'; a.innerHTML = '<button type="button" tabindex="-1" data-s="1" aria-label="Tăng">▲</button><button type="button" tabindex="-1" data-s="-1" aria-label="Giảm">▼</button>'; w.appendChild(a);
    const step = d => { if (i.readOnly || i.disabled) return; const mx = i.dataset.max !== undefined ? +i.dataset.max : Infinity; const v = Math.min(mx, Math.max(min, +((parseQty(i.value) || 0) + d).toFixed(3))); i.value = qtyF(v); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); };
    $$('button', a).forEach(b => { b.onmousedown = e => e.preventDefault(); b.onclick = e => { e.preventDefault(); e.stopPropagation(); step(+b.dataset.s); }; });
    i.addEventListener('keydown', e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); step(e.key === 'ArrowUp' ? 1 : -1); } });
  });
}

// Nợ cũ của khách / NCC ngay trước chứng từ (để in "Nợ cũ – Đã thanh toán – Còn lại")
export async function withOldDebt(doc, type = 'kh') {
  const id = type === 'kh' ? doc.customer_id : doc.supplier_id;
  if (!id || S.shop.printDebt === false) return doc;
  try { const { data, error } = await sb.rpc('bh_debt_before', { p_type: type, p_id: id, p_at: doc.created_at }); if (!error) doc.old_debt = +data || 0; } catch (e) { /* không in nợ cũ */ }
  return doc;
}
