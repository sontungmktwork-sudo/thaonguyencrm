// Thảo Nguyên Bán Hàng – khung app: đăng nhập, menu ngang có menu xổ xuống (kiểu KiotViet), điều hướng
import { sb, api, ONLINE, S, $, $$, esc, emailOf, can, isAdmin, ROLES, fail, loadStaff, loadShop, loadCats, ensure, icon, openModal, modalHead, closeModal } from './core.js';
import { renderPOS } from './pos.js';
import { pageDashboard, pageCash } from './dash.js';
import { pageProducts, pagePrices, pageChecks, pageWriteoffs } from './goods.js';
import { pageInvoices, pageReturns, pageOrders, pageDeliveries, pagePurchases, pagePurchaseReturns } from './trans.js';
import { pagePartners, pageShippers } from './partners.js';
import { pageStaff, pageShifts, pageTimesheet, pagePayroll, clockBox } from './staff.js';
import { pageReport, pageSettings } from './report.js';

const app = $('#app'), boot = $('#boot');
const yes = () => true;
// [khóa, nhãn, biểu tượng, quyền, trang con]
const MENU = [
  ['tongquan', 'Tổng quan', 'home', yes],
  ['hanghoa', 'Hàng hóa', 'box', yes, [['hanghoa', 'Danh sách hàng hóa', yes], ['thietlapgia', 'Thiết lập giá', () => can('hang')], ['kiemkho', 'Kiểm kho', () => can('hang')], ['xuathuy', 'Xuất hủy', () => can('hang')]]],
  ['giaodich', 'Giao dịch', 'receipt', yes, [['dathang', 'Đặt hàng', () => can('ban')], ['hoadon', 'Hóa đơn', yes], ['trahang', 'Trả hàng', yes], ['vandon', 'Vận đơn', yes], ['nhaphang', 'Nhập hàng', () => can('nhap')], ['trahangnhap', 'Trả hàng nhập', () => can('nhap')]]],
  ['doitac', 'Đối tác', 'users', yes, [['khachhang', 'Khách hàng', yes], ['nhacungcap', 'Nhà cung cấp', () => can('nhap') || can('khach')], ['doitacgiaohang', 'Đối tác giao hàng', yes]]],
  ['nhanvienm', 'Nhân viên', 'user', yes, [['nhanvien', 'Nhân viên', isAdmin], ['calamviec', 'Ca làm việc', isAdmin], ['chamcong', 'Chấm công', yes], ['bangluong', 'Bảng lương', isAdmin]]],
  ['soquy', 'Sổ quỹ', 'wallet', () => can('quy')],
  ['baocao', 'Báo cáo', 'chart', () => can('baocao'), [['baocao?t=cuoingay', 'Cuối ngày', yes], ['baocao?t=banhang', 'Bán hàng', yes], ['baocao?t=loinhuan', 'Lợi nhuận', () => can('gia_von')], ['baocao?t=hanghoa', 'Hàng hóa', yes], ['baocao?t=khachhang', 'Khách hàng', yes], ['baocao?t=nhacungcap', 'Nhà cung cấp', yes], ['baocao?t=nhanvien', 'Nhân viên', yes], ['baocao?t=dathang', 'Đặt hàng & giao hàng', yes], ['baocao?t=taichinh', 'Tài chính', yes], ['baocao?t=tonkho', 'Tồn kho', yes]]]
];
const PAGES = {
  tongquan: m => pageDashboard(m), banhang: m => can('ban') ? renderPOS(m) : deny(m),
  hanghoa: (m, q) => pageProducts(m, q), thietlapgia: m => pagePrices(m), kiemkho: (m, q) => pageChecks(m, q), xuathuy: (m, q) => pageWriteoffs(m, q),
  dathang: m => pageOrders(m), hoadon: m => pageInvoices(m), trahang: m => pageReturns(m), vandon: m => pageDeliveries(m), nhaphang: (m, q) => pagePurchases(m, q), trahangnhap: (m, q) => pagePurchaseReturns(m, q),
  khachhang: m => pagePartners(m, 'kh'), nhacungcap: m => pagePartners(m, 'ncc'), doitacgiaohang: m => pageShippers(m),
  nhanvien: m => pageStaff(m), calamviec: m => pageShifts(m), chamcong: m => pageTimesheet(m), bangluong: m => pagePayroll(m),
  soquy: m => pageCash(m), baocao: async (m, q) => { await ensure('p'); return pageReport(m, q); }, caidat: m => pageSettings(m)
};
const parentOf = k => (MENU.find(x => x[0] === k || (x[4] || []).some(s => s[0].split('?')[0] === k)) || [])[0];
const deny = m => { m.innerHTML = '<div class="page"><div class="card center-t"><h2>Bạn chưa có quyền bán hàng</h2></div></div>'; };

function showLogin(msg = '', setup = false) {
  boot.hidden = true; app.hidden = false; document.body.classList.remove('in-pos');
  app.innerHTML = `<div class="login"><form class="lcard" id="lf">
    <div class="lbrand"><img src="logo-mark.png" alt=""><div><b>Thảo Nguyên Bán Hàng</b><span>Phần mềm quản lý bán hàng</span></div></div>
    <h1>${setup ? 'Cài đặt lần đầu' : 'Đăng nhập'}</h1>
    ${setup ? '<p class="mute">Tạo tài khoản chủ cửa hàng (toàn quyền).</p><label class="f"><span>Tên cửa hàng</span><input name="shop" required placeholder="vd: Tạp hóa Thảo Nguyên"></label><label class="f"><span>Họ tên chủ</span><input name="name" required></label>' : ''}
    <label class="f"><span>Tên đăng nhập</span><input name="u" autocapitalize="none" autocomplete="username" required></label>
    <label class="f"><span>Mật khẩu</span><input name="p" type="password" autocomplete="${setup ? 'new-password' : 'current-password'}" required minlength="6"></label>
    <p class="err">${esc(msg)}</p>
    <div class="lbtns">${setup ? '<button class="btn pri xl wide" data-go="tongquan">Tạo tài khoản chủ</button>' : '<button class="btn xl" data-go="tongquan">Quản lý</button><button class="btn pri xl" data-go="banhang">Bán hàng</button>'}</div>
    <p class="small center-t" id="lsww"></p></form></div>`;
  if (setup) $('#lsww').innerHTML = '<a href="#" id="lsw">← Quay lại đăng nhập</a>';
  else api('status').then(r => { if (!r.hasOwner) $('#lsww').innerHTML = '<a href="#" id="lsw">Lần đầu sử dụng? Tạo tài khoản chủ cửa hàng</a>'; const a = $('#lsw'); if (a) a.onclick = e => { e.preventDefault(); showLogin('', true); }; }).catch(() => {});
  const a = $('#lsw'); if (a) a.onclick = e => { e.preventDefault(); showLogin('', !setup); };
  let go = 'tongquan';
  $$('[data-go]').forEach(b => b.onclick = () => { go = b.dataset.go; });
  $('#lf').onsubmit = async e => {
    e.preventDefault(); const f = e.target; $$('button', f).forEach(b => { b.disabled = true; });
    const u = f.elements.u.value.trim().toLowerCase(), p = f.elements.p.value;
    try {
      if (setup) await api('setup', { username: u, password: p, name: f.elements.name.value.trim(), shop: f.elements.shop.value.trim() });
      const { error } = await sb.auth.signInWithPassword({ email: emailOf(u), password: p });
      if (error) throw new Error(/Invalid/.test(error.message) ? 'Sai tên đăng nhập hoặc mật khẩu' : error.message);
      location.hash = '#/' + go; await start();
    } catch (er) { $('.err', f).textContent = er.message; $$('button', f).forEach(b => { b.disabled = false; }); }
  };
}

async function start() {
  const { data } = await sb.auth.getSession();
  if (!data.session) return showLogin();
  const me = (await sb.from('bh_staff').select('*').eq('user_id', data.session.user.id).maybeSingle()).data;
  if (!me || !me.active) { await sb.auth.signOut(); return showLogin(me ? 'Tài khoản đã bị khóa. Liên hệ chủ cửa hàng.' : 'Tài khoản này không thuộc phần mềm bán hàng.'); }
  S.me = me;
  await Promise.all([loadStaff(), loadShop(), loadCats()]);
  document.title = S.shop.name || 'Thảo Nguyên Bán Hàng';
  shell(); boot.hidden = true; app.hidden = false;
  route();
}

function shell() {
  const menu = MENU.filter(x => x[3]()).map(x => [x[0], x[1], x[2], x[3], (x[4] || []).filter(s => s[2]())]).filter(x => !x[4].length || x[4].length);
  app.innerHTML = `<header class="top"><a class="brand" href="#/tongquan"><img src="logo-mark.png" alt=""><b>${esc(S.shop.name || 'Thảo Nguyên Bán Hàng')}</b></a>
      <div class="tright"><button class="tbtn" id="tclock" title="Chấm công">${icon('clock')}<span>Chấm công</span></button>
      <div class="umenu"><button class="uchip" id="ubtn">${icon('user')}<span>${esc(S.me.name)}<small>${ROLES[S.me.role]}</small></span>${icon('chev')}</button>
        <div class="udrop" hidden><a href="#/caidat">${icon('gear')} Thiết lập</a><a href="#/caidat" data-me="1">${icon('user')} Tài khoản của tôi</a><button id="ulogout">${icon('undo')} Đăng xuất</button></div></div></div></header>
    <nav class="menu"><div class="mwrap">${menu.map(([k, l, i, , sub]) => sub.length ? `<div class="mi has" data-k="${k}"><button class="ml">${icon(i)}<span>${l}</span>${icon('chev')}</button><div class="mdrop">${sub.map(([sk, sl]) => `<a href="#/${sk}" data-sk="${sk}">${sl}</a>`).join('')}</div></div>` : `<div class="mi" data-k="${k}"><a class="ml" href="#/${k}">${icon(i)}<span>${l}</span></a></div>`).join('')}</div>
      ${can('ban') ? `<a class="sell" href="#/banhang">${icon('cart')} Bán hàng</a>` : ''}</nav>
    <main id="main"></main>
    <nav class="bnav">${[['tongquan', 'Tổng quan', 'home'], ['hoadon', 'Hóa đơn', 'receipt'], can('ban') && ['banhang', 'Bán hàng', 'cart'], ['hanghoa', 'Hàng hóa', 'box']].filter(Boolean).map(([k, l, i]) => `<a href="#/${k}" data-k="${k}"${k === 'banhang' ? ' class="bsell"' : ''}>${icon(i)}<span>${l}</span></a>`).join('')}<button id="more">${icon('menu')}<span>Thêm</span></button></nav>`;
  // menu xổ xuống: rê chuột trên máy tính, bấm trên điện thoại / màn chạm
  $$('.mi.has').forEach(mi => {
    $('.ml', mi).onclick = e => { e.stopPropagation(); const open = mi.classList.contains('open'); $$('.mi.open').forEach(x => x.classList.remove('open')); if (!open) mi.classList.add('open'); };
    $$('.mdrop a', mi).forEach(a => a.addEventListener('click', () => mi.classList.remove('open')));
  });
  document.addEventListener('click', () => { $$('.mi.open').forEach(x => x.classList.remove('open')); const u = $('.udrop'); if (u) u.hidden = true; });
  $('#ubtn').onclick = e => { e.stopPropagation(); const u = $('.udrop'); u.hidden = !u.hidden; };
  $('#ulogout').onclick = async () => { await sb.auth.signOut(); location.hash = ''; location.reload(); };
  $('#tclock').onclick = () => clockBox().catch(fail);
  $('#more').onclick = () => {
    const sh = openModal(`${modalHead('Tất cả chức năng', esc(S.me.name) + ' · ' + ROLES[S.me.role])}${menu.filter(x => x[4].length).map(([, l, , , sub]) => `<h3>${l}</h3><div class="moregrid">${sub.map(([sk, sl]) => `<a href="#/${sk}"><span>${sl}</span></a>`).join('')}</div>`).join('')}
      <h3>Khác</h3><div class="moregrid">${menu.filter(x => !x[4].length).map(([k, l, i]) => `<a href="#/${k}">${icon(i)}<span>${l}</span></a>`).join('')}<a href="#/caidat">${icon('gear')}<span>Thiết lập</span></a><a href="#" id="mclock">${icon('clock')}<span>Chấm công</span></a></div>`);
    $$('a', sh).forEach(a => a.addEventListener('click', () => closeModal()));
    $('#mclock', sh).onclick = e => { e.preventDefault(); clockBox().catch(fail); };
  };
}

async function route() {
  if (!S.me) return;
  const h = location.hash.replace(/^#\/?/, '') || 'tongquan';
  const [k, qs] = h.split('?');
  const page = PAGES[k] ? k : 'tongquan', par = parentOf(page);
  $$('.mi').forEach(mi => mi.classList.toggle('on', mi.dataset.k === par || mi.dataset.k === page));
  $$('.mdrop a').forEach(a => a.classList.toggle('on', a.dataset.sk === h || a.dataset.sk === page));
  $$('.bnav a').forEach(a => a.classList.toggle('on', a.dataset.k === page));
  document.body.classList.toggle('in-pos', page === 'banhang');
  const m = $('#main'); window.scrollTo(0, 0);
  try { await PAGES[page](m, new URLSearchParams(qs || '')); } catch (e) { fail(e); }
}
window.addEventListener('hashchange', route);

if (!ONLINE) boot.innerHTML = '<p style="padding:24px;text-align:center">Không kết nối được máy chủ. Kiểm tra mạng rồi tải lại trang.</p>';
else {
  sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') { S.me = null; showLogin(); } });
  start().catch(e => { console.error(e); showLogin('Không tải được dữ liệu: ' + e.message); });
}
