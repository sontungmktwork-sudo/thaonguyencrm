// Thảo Nguyên Bán Hàng – khung app: đăng nhập, menu, điều hướng
import { sb, api, ONLINE, S, $, $$, esc, emailOf, can, isAdmin, ROLES, toast, fail, loadStaff, loadShop, loadCats, icon, openModal, modalHead, closeModal } from './core.js';
import { renderPOS } from './pos.js';
import { renderDashboard, renderInvoices, renderProducts, renderPurchases, renderPartners, renderCash } from './pages.js';
import { renderReport, renderSettings } from './report.js';

const app = $('#app'), boot = $('#boot');
const NAV = [
  ['tongquan', 'Tổng quan', 'home', () => true],
  ['banhang', 'Bán hàng', 'cart', () => can('ban')],
  ['hoadon', 'Hóa đơn', 'receipt', () => true],
  ['hanghoa', 'Hàng hóa', 'box', () => true],
  ['nhaphang', 'Nhập hàng', 'truck', () => can('nhap')],
  ['khachhang', 'Khách hàng', 'user', () => true],
  ['nhacungcap', 'Nhà cung cấp', 'factory', () => can('nhap') || can('khach')],
  ['soquy', 'Sổ quỹ', 'wallet', () => can('quy')],
  ['baocao', 'Báo cáo', 'chart', () => can('baocao')],
  ['caidat', 'Cài đặt', 'gear', () => true]
];
const PHONE_NAV = ['tongquan', 'banhang', 'hoadon', 'hanghoa'];

function showLogin(msg = '', setup = false) {
  boot.hidden = true; app.hidden = false;
  app.innerHTML = `<div class="login"><form class="lcard" id="lf">
    <div class="lbrand"><img src="logo-mark.png" alt=""><div><b>Thảo Nguyên Bán Hàng</b><span>Phần mềm quản lý bán hàng</span></div></div>
    <h1>${setup ? 'Cài đặt lần đầu' : 'Đăng nhập'}</h1>
    ${setup ? '<p class="mute">Tạo tài khoản chủ cửa hàng (toàn quyền).</p><label class="f"><span>Tên cửa hàng</span><input name="shop" required placeholder="vd: Tạp hóa Thảo Nguyên"></label><label class="f"><span>Họ tên chủ</span><input name="name" required></label>' : ''}
    <label class="f"><span>Tên đăng nhập</span><input name="u" autocapitalize="none" autocomplete="username" required></label>
    <label class="f"><span>Mật khẩu</span><input name="p" type="password" autocomplete="${setup ? 'new-password' : 'current-password'}" required minlength="6"></label>
    <p class="err">${esc(msg)}</p>
    <button class="btn pri xl wide">${setup ? 'Tạo tài khoản chủ' : 'Đăng nhập'}</button>
    <p class="small center-t" id="lsww"></p></form></div>`;
  if (setup) $('#lsww').innerHTML = '<a href="#" id="lsw">← Quay lại đăng nhập</a>';
  else api('status').then(r => { if (!r.hasOwner) $('#lsww').innerHTML = '<a href="#" id="lsw">Lần đầu sử dụng? Tạo tài khoản chủ cửa hàng</a>'; const a = $('#lsw'); if (a) a.onclick = e => { e.preventDefault(); showLogin('', true); }; }).catch(() => {});
  const a = $('#lsw'); if (a) a.onclick = e => { e.preventDefault(); showLogin('', !setup); };
  $('#lf').onsubmit = async e => {
    e.preventDefault(); const f = e.target, btn = $('button', f); btn.disabled = true;
    const u = f.elements.u.value.trim().toLowerCase(), p = f.elements.p.value;
    try {
      if (setup) await api('setup', { username: u, password: p, name: f.elements.name.value.trim(), shop: f.elements.shop.value.trim() });
      const { error } = await sb.auth.signInWithPassword({ email: emailOf(u), password: p });
      if (error) throw new Error(/Invalid/.test(error.message) ? 'Sai tên đăng nhập hoặc mật khẩu' : error.message);
      await start();
    } catch (er) { $('.err', f).textContent = er.message; btn.disabled = false; }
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
  const items = NAV.filter(n => n[3]());
  app.innerHTML = `<header class="top"><a class="brand" href="#/tongquan"><img src="logo-mark.png" alt=""><b>${esc(S.shop.name || 'Thảo Nguyên Bán Hàng')}</b></a>
    <nav class="nav">${items.filter(n => n[0] !== 'banhang' && n[0] !== 'caidat').map(([k, l, i]) => `<a href="#/${k}" data-k="${k}">${icon(i)}<span>${l}</span></a>`).join('')}</nav>
    <div class="tright">${can('ban') ? `<a class="btn pri sell" href="#/banhang">${icon('cart')} Bán hàng</a>` : ''}<a class="uchip" href="#/caidat" data-k="caidat" title="Cài đặt">${icon('gear')}<span>${esc(S.me.name)}<small>${ROLES[S.me.role]}</small></span></a></div></header>
    <main id="main"></main>
    <nav class="bnav">${PHONE_NAV.map(k => NAV.find(n => n[0] === k)).filter(n => n && n[3]()).map(([k, l, i]) => `<a href="#/${k}" data-k="${k}">${icon(i)}<span>${l}</span></a>`).join('')}<button id="more">${icon('menu')}<span>Thêm</span></button></nav>`;
  $('#more').onclick = () => {
    const sh = openModal(`${modalHead('Mục khác', esc(S.me.name) + ' · ' + ROLES[S.me.role])}<div class="moregrid">${items.filter(n => !PHONE_NAV.includes(n[0])).map(([k, l, i]) => `<a href="#/${k}">${icon(i)}<span>${l}</span></a>`).join('')}</div>`);
    $$('a', sh).forEach(a => a.addEventListener('click', () => closeModal()));
  };
}

async function route() {
  if (!S.me) return;
  const h = location.hash.replace(/^#\/?/, '') || 'tongquan';
  const [k, qs] = h.split('?');
  const page = NAV.find(n => n[0] === k) ? k : 'tongquan';
  $$('.nav a, .bnav a, .uchip').forEach(a => a.classList.toggle('on', a.dataset.k === page));
  document.body.classList.toggle('in-pos', page === 'banhang');
  const m = $('#main'); m.scrollTop = 0; window.scrollTo(0, 0);
  const q = new URLSearchParams(qs || '');
  try {
    if (page === 'banhang') { if (!can('ban')) { m.innerHTML = '<div class="page"><div class="card center-t"><h2>Bạn chưa có quyền bán hàng</h2></div></div>'; return; } await renderPOS(m); }
    else if (page === 'tongquan') await renderDashboard(m);
    else if (page === 'hoadon') await renderInvoices(m);
    else if (page === 'hanghoa') await renderProducts(m, q);
    else if (page === 'nhaphang') await renderPurchases(m);
    else if (page === 'khachhang') await renderPartners(m, 'kh');
    else if (page === 'nhacungcap') await renderPartners(m, 'ncc');
    else if (page === 'soquy') await renderCash(m);
    else if (page === 'baocao') await renderReport(m);
    else if (page === 'caidat') await renderSettings(m);
  } catch (e) { fail(e); }
}
window.addEventListener('hashchange', route);

if (!ONLINE) boot.innerHTML = '<p style="padding:24px;text-align:center">Không kết nối được máy chủ. Kiểm tra mạng rồi tải lại trang.</p>';
else {
  sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') { S.me = null; showLogin(); } });
  start().catch(e => { console.error(e); showLogin('Không tải được dữ liệu: ' + e.message); });
}
void toast; void isAdmin;
