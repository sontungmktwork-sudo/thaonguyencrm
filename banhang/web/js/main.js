// Thảo Nguyên Bán Hàng – khung app: đăng nhập, menu ngang có menu xổ xuống (kiểu KiotViet), điều hướng
import { sb, ok, api, ONLINE, S, $, $$, esc, emailOf, can, isAdmin, ROLES, fail, toast, loadStaff, loadShop, loadCats, loadBranches, ensure, saveSnap, readSnap, isOfflineErr, icon, openModal, modalHead, closeModal } from './core.js';
import { renderPOS } from './pos.js';
import { pageDashboard, pageCash } from './dash.js';
import { pageProducts, pagePrices, pageChecks, pageWriteoffs } from './goods.js';
import { pageInvoices, pageReturns, pageOrders, pageDeliveries, pagePurchases, pagePurchaseReturns, pageDeliveryBoard } from './trans.js';
import { pagePartners, pageShippers, pageCustomerGroups, pageCare } from './partners.js';
import { pageStaff, pageShifts, pageTimesheet, pagePayroll, clockBox, pageSchedule, pageCommission, pageStaffSettings } from './staff.js';
import { pageOnline, pageWebsite, pageTax, pageEinvoice, pageProductGroups } from './online.js';
import { pageInputInvoices, pageServices } from './buy.js';
import { pageTransfers, branchSwitcher, bindBranchSwitcher } from './branch.js';
import { pageExpiry, pageSerials, daysTo } from './extra.js';
import { pageReorder, startOfflineSync, syncQ, pageStockAlert, stockAlerts } from './more3.js';
import { pageWarranty } from './warranty.js';
import { pageDebt } from './debt.js';
import { pageProduction, pageShift, pageLogins, logLogin } from './batch5.js';
import { pageInbox, pageCareCustomers, pageCareReport, pageCareSettings, startCare } from './care.js';
import { pagePromotions, pageVouchers, pageLoyalty, pagePurchaseOrders, pageAudit } from './promo.js';
import { pageReport, pageSettings } from './report.js';

const app = $('#app'), boot = $('#boot');
const yes = () => true;
// Menu ngang: [khóa, nhãn, quyền, các cột [tiêu đề cột, [[trang, nhãn, quyền]]]]
const MENU = [
  ['tongquan', 'Tổng quan', yes],
  ['hanghoa', 'Hàng hóa', yes, [['Hàng hóa', [['hanghoa', 'Danh sách hàng hóa', yes], ['thietlapgia', 'Thiết lập giá', () => can('hang')], ['serial', 'Serial/IMEI', () => can('hang') || can('ban')]]], ['Kho hàng', [['canhbaoton', 'Cảnh báo hết hàng', yes], ['kiemkho', 'Kiểm kho', () => can('kiemkho')], ['hansudung', 'Hạn sử dụng', () => can('hang') || can('kiemkho')], ['sanxuat', 'Sản xuất', () => can('sanxuat')], ['chuyenhang', 'Chuyển hàng', () => can('chuyenhang') && S.multi], ['xuatnoibo', 'Xuất dùng nội bộ', () => can('xuathuy')], ['xuathuy', 'Xuất hủy', () => can('xuathuy')]]]]],
  ['muahang', 'Mua hàng', () => can('nhap') || can('khach') || can('muadichvu') || can('congno'), [['Nhà cung cấp', [['nhacungcap', 'Nhà cung cấp', () => can('nhap') || can('khach')], ['hoadondauvao', 'Hóa đơn đầu vào', () => can('muadichvu')], ['congno?t=ncc', 'Công nợ nhà cung cấp', () => can('congno') || can('nhap')]]], ['Mua hàng', [['goiynhap', 'Gợi ý nhập hàng', () => can('nhap')], ['dathangnhap', 'Đặt hàng nhập', () => can('nhap')], ['nhaphang', 'Nhập hàng', () => can('nhap')], ['trahangnhap', 'Trả hàng nhập', () => can('nhap')]]], ['Mua dịch vụ', [['muadichvu', 'Mua dịch vụ', () => can('muadichvu')]]]]],
  ['donhang', 'Đơn hàng', yes, [['Đơn hàng', [['dathang', 'Đặt hàng', () => can('dathang')], ['hoadon', 'Hóa đơn', yes], ['trahang', 'Trả hàng', yes]]], ['Bảo hành', [['baohanh', 'Bảo hành, sửa chữa', () => can('baohanh')]]], ['Giao hàng', [['vandon', 'Vận đơn', () => can('giao')], ['quanlygiaohang', 'Quản lý giao hàng', () => can('giao')], ['doitacgiaohang', 'Đối tác giao hàng', () => can('giao')]]]]],
  ['khachhangm', 'Khách hàng', yes, [['Khách hàng', [['khachhang', 'Khách hàng', yes], ['nhomkhachhang', 'Nhóm khách hàng', yes], ['congno?t=kh', 'Công nợ khách hàng', () => can('congno') || can('khach')]]], ['Ưu đãi', [['khuyenmai', 'Khuyến mại', () => can('khuyenmai')], ['voucher', 'Voucher', () => can('khuyenmai')], ['tichdiem', 'Tích điểm, hạng thành viên', () => can('khuyenmai')]]], ['Kênh tiếp cận', [['chamsoc', 'Gửi tin chăm sóc khách hàng', () => can('khach')], ['website', 'Cửa hàng online (website)', isAdmin]]]]],
  ['cskh', 'Chăm sóc KH <b class="csbadge" hidden></b>', () => can('cs'), [['Chăm sóc khách hàng', [['hopthu', 'Hội thoại Facebook, Zalo', () => can('cs')], ['khachcs', 'Khách cần chăm sóc', () => can('cs_customers')], ['baocaocs', 'Báo cáo chăm sóc', () => can('cs_report')], ['caidatcs', 'Cài đặt chăm sóc', isAdmin]]]]],
  ['nhanvienm', 'Nhân viên', yes, [['', [['nhanvien', 'Danh sách nhân viên', isAdmin], ['lichlamviec', 'Lịch làm việc', yes], ['chamcong', 'Bảng chấm công', yes], ['bangluong', 'Bảng lương', isAdmin], ['hoahong', 'Bảng hoa hồng', isAdmin], ['thietlapnv', 'Thiết lập nhân viên', isAdmin]]]]],
  ['soquy', 'Sổ quỹ', () => can('quy') || can('chotca'), [['Sổ quỹ', [['soquy', 'Sổ quỹ', () => can('quy')], ['chotca', 'Chốt ca, đếm tiền két', () => can('chotca')]]]]],
  ['phantich', 'Phân tích', () => ptItems().length > 0],
  ['baocao', 'Báo cáo', () => can('baocao'), [['Báo cáo', [['baocao?t=cuoingay', 'Cuối ngày', yes], ['baocao?t=banhang', 'Bán hàng', yes], ['baocao?t=dathang', 'Đặt hàng', yes], ['baocao?t=hanghoa', 'Hàng hóa', yes], ['baocao?t=khachhang', 'Khách hàng', yes]]], ['', [['baocao?t=nhacungcap', 'Nhà cung cấp', yes], ['baocao?t=nhanvien', 'Nhân viên', yes], ['baocao?t=kenhban', 'Kênh bán hàng', yes], ['baocao?t=taichinh', 'Tài chính', yes], ['baocao?t=loinhuan', 'Lợi nhuận', () => can('gia_von')], ['baocao?t=xnt', 'Xuất nhập tồn', yes]]]]],
  ['banonlinem', 'Bán online', yes, [['', [['banonline', 'Bán online', yes], ['website', 'Website bán hàng', isAdmin]]]]],
  ['thuem', 'Thuế & Kế toán', () => can('baocao'), [['', [['thue', 'Thuế & Kế toán', yes], ['hoadondientu', 'Hóa đơn điện tử', yes]]]]]
];
const PAGES = {
  tongquan: m => pageDashboard(m), banhang: m => can('ban') ? renderPOS(m) : deny(m),
  phantich: (m, q) => pagePhanTich(m, q),   canhbaoton: m => pageStockAlert(m), hanghoa: (m, q) => pageProducts(m, q), nhomhang: m => pageProductGroups(m), thietlapgia: m => pagePrices(m), kiemkho: (m, q) => pageChecks(m, q), xuathuy: (m, q) => pageWriteoffs(m, q), xuatnoibo: (m, q) => pageWriteoffs(m, q, 'noibo'), chuyenhang: (m, q) => pageTransfers(m, q), hansudung: m => pageExpiry(m), goiynhap: m => pageReorder(m), baohanh: m => pageWarranty(m), congno: (m, q) => pageDebt(m, q), sanxuat: (m, q) => pageProduction(m, q), chotca: m => pageShift(m), dangnhap: m => pageLogins(m), hopthu: (m, q) => pageInbox(m, q), khachcs: m => pageCareCustomers(m), baocaocs: m => pageCareReport(m), caidatcs: (m, q) => pageCareSettings(m, q), serial: m => pageSerials(m), hoadondauvao: m => pageInputInvoices(m), muadichvu: m => pageServices(m),
  dathang: m => pageOrders(m), hoadon: m => pageInvoices(m), trahang: m => pageReturns(m), vandon: m => pageDeliveries(m), quanlygiaohang: m => pageDeliveryBoard(m), nhaphang: (m, q) => pagePurchases(m, q), trahangnhap: (m, q) => pagePurchaseReturns(m, q),
  khachhang: m => pagePartners(m, 'kh'), nhomkhachhang: m => pageCustomerGroups(m), chamsoc: m => pageCare(m), nhacungcap: m => pagePartners(m, 'ncc'), doitacgiaohang: m => pageShippers(m),
  nhanvien: m => pageStaff(m), calamviec: m => pageShifts(m), lichlamviec: m => pageSchedule(m), chamcong: m => pageTimesheet(m), bangluong: m => pagePayroll(m), hoahong: m => pageCommission(m), thietlapnv: m => pageStaffSettings(m),
  soquy: m => pageCash(m), baocao: async (m, q) => { await ensure('p'); return pageReport(m, q); }, caidat: m => pageSettings(m),
  khuyenmai: m => pagePromotions(m), voucher: m => pageVouchers(m), tichdiem: m => pageLoyalty(m), dathangnhap: (m, q) => pagePurchaseOrders(m, q), lichsu: m => pageAudit(m),
  banonline: m => pageOnline(m), website: m => pageWebsite(m), thue: m => pageTax(m), hoadondientu: m => pageEinvoice(m)
};
const subs = x => (x[3] || []).flatMap(c => c[1]);
// ---------- Phân tích: bấm tab là vào ngay, mục con chọn ở thanh bên trái (như KiotViet) ----------
const PT = [
  ['kd', 'Kinh doanh', 'chart', [['tongquan', 'Tổng quan', 'tongquan', '', yes], ['loinhuan', 'Chi phí - Lợi nhuận', 'baocao', 't=loinhuan', () => can('baocao') && can('gia_von')], ['doanhthu', 'Doanh thu bán hàng', 'baocao', 't=banhang', () => can('baocao')], ['kenhban', 'Kênh bán hàng', 'baocao', 't=kenhban', () => can('baocao')]]],
  ['hh', 'Hàng hóa', 'box', [['tonkho', 'Tồn kho', 'canhbaoton', '', yes], ['dubao', 'Dự báo tiêu thụ', 'goiynhap', '', () => can('nhap')], ['xnt', 'Xuất nhập tồn', 'baocao', 't=xnt', () => can('baocao')], ['phanloai', 'Phân loại hàng hóa', 'baocao', 't=hanghoa', () => can('baocao')]]],
  ['kh', 'Khách hàng', 'users', [['khach', 'Phân loại khách hàng', 'baocao', 't=khachhang', () => can('baocao')], ['congno', 'Công nợ khách hàng', 'congno', 't=kh', () => can('congno') || can('khach')]]],
  ['hq', 'Hiệu quả', 'star', [['nhanvien', 'Hiệu quả nhân viên', 'baocao', 't=nhanvien', () => can('baocao')], ['ncc', 'Nhà cung cấp', 'baocao', 't=nhacungcap', () => can('baocao')]]]
];
const ptItems = () => PT.flatMap(g => g[3].filter(x => x[4]()));
const PTS = { closed: {}, mini: false };
function pagePhanTich(m, qs) {
  const L = ptItems(); if (!L.length) return deny(m);
  let v = qs && qs.get('v');
  if (!L.some(x => x[0] === v)) { try { v = localStorage.getItem('tnbh-pt'); } catch (e) { v = ''; } if (!L.some(x => x[0] === v)) v = L.some(x => x[0] === 'tonkho') ? 'tonkho' : L[0][0]; }
  try { localStorage.setItem('tnbh-pt', v); } catch (e) { /* bỏ qua */ }
  const it = L.find(x => x[0] === v);
  const groups = PT.map(g => [g, g[3].filter(x => x[4]())]).filter(([, s]) => s.length);
  m.innerHTML = `<div class="ptw${PTS.mini ? ' mini' : ''}"><aside class="ptside"><div class="pth"><b>Phân tích</b><button class="ptcol" title="Thu gọn / mở rộng">${icon('chev')}</button></div>
    <select class="ptsel">${groups.map(([g, s]) => `<optgroup label="${g[1]}">${s.map(x => `<option value="${x[0]}"${x[0] === v ? ' selected' : ''}>${x[1]}</option>`).join('')}</optgroup>`).join('')}</select>
    <nav>${groups.map(([g, s]) => { const op = !PTS.closed[g[0]] || s.some(x => x[0] === v); return `<div class="ptg${op ? ' open' : ''}${s.some(x => x[0] === v) ? ' cur' : ''}" data-g="${g[0]}"><button class="ptgh">${icon(g[2])}<span>${g[1]}</span>${icon('chev')}</button><div class="ptgl">${s.map(x => `<a href="#/phantich?v=${x[0]}" class="${x[0] === v ? 'on' : ''}">${x[1]}</a>`).join('')}</div></div>`; }).join('')}</nav></aside>
    <section class="ptmain" id="ptmain"></section></div>`;
  $$('.ptgh', m).forEach(b => b.onclick = () => { const g = b.parentNode; g.classList.toggle('open'); PTS.closed[g.dataset.g] = !g.classList.contains('open'); });
  $('.ptcol', m).onclick = () => { PTS.mini = !PTS.mini; $('.ptw', m).classList.toggle('mini', PTS.mini); };
  $('.ptsel', m).onchange = e => { location.hash = '#/phantich?v=' + e.target.value; };
  return PAGES[it[2]]($('#ptmain', m), new URLSearchParams(it[3]));
}
const parentOf = (k, h) => (MENU.find(x => x[0] === k || subs(x).some(s => s[0] === h)) || MENU.find(x => subs(x).some(s => s[0].split('?')[0] === k)) || [])[0];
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

// Mở ứng dụng khi mất mạng: dùng dữ liệu đã lưu, chỉ cho bán hàng
function startOffline(sn) {
  Object.assign(S, { me: sn.me, staff: sn.staff || [], shop: sn.shop || {}, tiers: sn.tiers || null, cats: sn.cats || [], branches: sn.branches || [], branch: sn.branch, multi: !!sn.multi, products: sn.products || [], customers: sn.customers || [], suppliers: [], offline: true });
  S.rb = S.branch; S.loaded.p = 1; S.loaded.c = 1;
  document.title = S.shop.name || 'Thảo Nguyên Bán Hàng';
  shell(); boot.hidden = true; app.hidden = false;
  document.body.classList.add('is-offline');
  const bar = document.createElement('div'); bar.className = 'offbar'; bar.innerHTML = `Đang mất mạng – dùng dữ liệu lưu lúc ${new Date(sn.at).toLocaleString('vi-VN')}. Chỉ bán hàng được; hóa đơn sẽ tự gửi khi có mạng.`; document.body.appendChild(bar);
  window.addEventListener('online', () => { syncQ().finally(() => setTimeout(() => location.reload(), 800)); });
  if (!/^#\/banhang/.test(location.hash)) location.hash = '#/banhang';
  route();
}
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) { const reg = () => navigator.serviceWorker.register('sw.js').catch(() => {}); if (document.readyState === 'complete') reg(); else window.addEventListener('load', reg); }
async function start() {
  const { data } = await sb.auth.getSession();
  if (!data.session) return showLogin();
  const rs = await sb.from('bh_staff').select('*').eq('user_id', data.session.user.id).maybeSingle();
  if (rs.error && isOfflineErr(rs.error)) { const sn = readSnap(); if (sn && sn.me && sn.me.user_id === data.session.user.id) return startOffline(sn); boot.hidden = true; app.hidden = false; app.innerHTML = '<div class="page"><div class="card center-t"><h2>Mất mạng</h2><p class="mute">Máy này chưa có dữ liệu lưu sẵn. Hãy kết nối mạng và mở lại ứng dụng.</p></div></div>'; return; }
  const me = rs.data;
  if (!me || !me.active) { await sb.auth.signOut(); return showLogin(me ? 'Tài khoản đã bị khóa. Liên hệ chủ cửa hàng.' : 'Tài khoản này không thuộc phần mềm bán hàng.'); }
  S.me = me;
  await Promise.all([loadStaff(), loadShop(), loadCats()]);
  await loadBranches().catch(() => {});
  if (S.branch && S.me.branch_id !== S.branch) { sb.rpc('bh_set_branch', { p_id: S.branch }).then(() => { S.me.branch_id = S.branch; }); }
  document.title = S.shop.name || 'Thảo Nguyên Bán Hàng';
  shell(); boot.hidden = true; app.hidden = false;
  startOfflineSync();
  ensure('p', 'c').then(() => saveSnap()).catch(() => {});
  logLogin();
  if (can('cs')) startCare().catch(() => {});
  import('./backupdir.js').then(x => x.startBackupDir()).catch(() => {});
  route();
}

function shell() {
  const menu = MENU.filter(x => x[2]()).map(x => [x[0], x[1], x[2], (x[3] || []).map(([h, it]) => [h, it.filter(i => i[2]())]).filter(c => c[1].length)]).filter(x => !(MENU.find(y => y[0] === x[0])[3]) || x[3].length);
  app.innerHTML = `<header class="top"><a class="brand" href="#/tongquan"><img src="logo-mark.png" alt=""><b>${esc(S.shop.name || 'Thảo Nguyên Bán Hàng')}</b></a>
      <div class="tright">${branchSwitcher()}<button class="tbtn" id="thelp">${icon('chat')}<span>Hỗ trợ</span></button><button class="tbtn" id="tclock">${icon('clock')}<span>Chấm công</span></button>
      <div class="nmenu"><button class="ibtn" id="tbell" title="Thông báo">${icon('bell')}<i class="dotn" hidden></i></button><div class="ndrop" hidden></div></div><a class="ibtn" href="#/caidat" title="Thiết lập">${icon('gear')}</a>
      <div class="umenu"><button class="avatar" id="ubtn" title="${esc(S.me.name)}">${esc((S.me.name || '?').trim().split(/\s+/).pop()[0] || '?')}</button>
        <div class="udrop" hidden><div class="uinfo"><b>${esc(S.me.name)}</b><span>${ROLES[S.me.role]} · ${esc(S.me.username)}</span></div><a href="#/caidat">${icon('gear')} Thiết lập cửa hàng</a>${isAdmin() ? `<a href="#/lichsu">${icon('clock')} Lịch sử thao tác</a>` : ''}<a href="#/dangnhap">${icon('user')} Lịch sử đăng nhập</a><a href="#/caidat" id="umine">${icon('user')} Tài khoản của tôi</a><button id="ulogout">${icon('undo')} Đăng xuất</button></div></div></div></header>
    <nav class="menu"><div class="mwrap">${menu.map(([k, l, , cols]) => cols.length ? `<div class="mi has" data-k="${k}"><button class="ml">${l}</button><div class="mdrop${cols.length > 1 ? ' mega' : ''}">${cols.map(([h, it]) => `<div class="mcol">${h ? `<div class="mch">${h}</div>` : ''}${it.map(([sk, sl]) => `<a href="#/${sk}" data-sk="${sk}">${sl}</a>`).join('')}</div>`).join('')}</div></div>` : `<div class="mi" data-k="${k}"><a class="ml" href="#/${k}">${l}</a></div>`).join('')}</div>
      ${can('ban') ? `<a class="sell" href="${location.pathname}?pos=1#/banhang" target="tnbh-pos" id="sellbtn">${icon('cart')} Bán hàng</a>` : ''}</nav>
    <main id="main"></main>
    <nav class="bnav">${[['tongquan', 'Tổng quan', 'home'], ['hoadon', 'Hóa đơn', 'receipt'], can('ban') && ['banhang', 'Bán hàng', 'cart'], ['hanghoa', 'Hàng hóa', 'box']].filter(Boolean).map(([k, l, i]) => `<a href="#/${k}" data-k="${k}"${k === 'banhang' ? ' class="bsell"' : ''}>${icon(i)}<span>${l}</span></a>`).join('')}<button id="more">${icon('menu')}<span>Thêm</span></button></nav>`;
  $$('.mi.has').forEach(mi => {
    // Khung thả xuống không tràn mép phải màn hình
    const fit = () => { const d = $('.mdrop', mi); if (!d) return; d.style.left = '0px'; requestAnimationFrame(() => { const r = d.getBoundingClientRect(); if (r.width && r.right > innerWidth - 8) d.style.left = Math.min(0, innerWidth - 8 - r.right) + 'px'; }); };
    mi.addEventListener('mouseenter', fit); $('.ml', mi).addEventListener('click', fit);
    // Bấm tên tab = vào ngay trang đầu tiên của tab (rê chuột vẫn hiện danh sách mục nhỏ).
    // Máy cảm ứng không rê chuột được: chạm lần 1 mở danh sách, chạm lần 2 vào trang.
    $('.ml', mi).onclick = e => {
      e.stopPropagation(); const open = mi.classList.contains('open'), pref = { muahang: 'nhaphang', donhang: 'hoadon' }[mi.dataset.k], first = (pref && $('.mdrop a[data-sk="' + pref + '"]', mi)) || $('.mdrop a', mi);
      const go = () => { $$('.mi.open').forEach(x => x.classList.remove('open')); mi.classList.add('closing'); setTimeout(() => mi.classList.remove('closing'), 400); if (first) location.hash = first.getAttribute('href'); };
      if (matchMedia('(hover:hover)').matches || open) return go();
      $$('.mi.open').forEach(x => x.classList.remove('open')); mi.classList.add('open');
    };
    $$('.mdrop a', mi).forEach(a => a.addEventListener('click', () => { mi.classList.remove('open'); mi.classList.add('closing'); setTimeout(() => mi.classList.remove('closing'), 400); }));
  });
  document.addEventListener('click', () => { $$('.mi.open').forEach(x => x.classList.remove('open')); const u = $('.udrop'); if (u) u.hidden = true; const nd = $('.ndrop'); if (nd) nd.hidden = true; });
  $('#ubtn').onclick = e => { e.stopPropagation(); const u = $('.udrop'); u.hidden = !u.hidden; const nd = $('.ndrop'); if (nd) nd.hidden = true; };
  $('#umine').onclick = () => { sessionStorage.setItem('tnbh-set-tab', 'me'); };
  $('#ulogout').onclick = async () => { await sb.auth.signOut(); location.hash = ''; location.reload(); };
  $('#tclock').onclick = () => clockBox().catch(fail);
  $('#thelp').onclick = () => openModal(`${modalHead('Hỗ trợ sử dụng')}<ul class="help"><li><b>Bán hàng:</b> bấm nút <b>Bán hàng</b> góc phải. Tìm hàng (F3), chọn khách (F4), thanh toán (F9).</li><li><b>Thêm hàng hóa:</b> Hàng hóa → Danh sách hàng hóa → <b>+ Tạo mới</b> hoặc <b>Import file</b> (có file mẫu).</li><li><b>Nhập hàng:</b> Mua hàng → Nhập hàng → <b>+ Nhập hàng</b>. Tồn kho và giá vốn tự cập nhật.</li><li><b>Bán giao hàng:</b> trong màn hình bán hàng chọn <b>Bán giao hàng</b>, theo dõi ở Đơn hàng → Vận đơn.</li><li><b>Nhân viên:</b> Nhân viên → Danh sách nhân viên → <b>+ Nhân viên</b>, chọn quyền cho từng người.</li><li><b>Website bán hàng:</b> Bán online → Website bán hàng → bật “Mở bán online”, gửi link cho khách.</li></ul>`);
  $('#tbell').onclick = e => { e.stopPropagation(); const nd = $('.ndrop'), u = $('.udrop'); if (u) u.hidden = true; if (!nd.hidden) { nd.hidden = true; return; } nd.innerHTML = '<div class="ndh"><b>Thông báo</b></div><div class="center"><div class="spin"></div></div>'; nd.hidden = false; notifications(true); };
  $('.ndrop').onclick = e => { e.stopPropagation(); const l = e.target.closest('a'); if (l && l.dataset.bkperm) { e.preventDefault(); $('.ndrop').hidden = true; import('./backupdir.js').then(async x => { if (await x.allowDir()) { const r = await x.syncBackupDir(); toast(r.saved ? `Đã lưu ${r.saved} bản sao lưu vào thư mục ${r.dir}` : 'Thư mục sao lưu đã đủ bản mới nhất'); notifications(false); } }).catch(fail); return; } if (l) { if (l.dataset.bk) { sessionStorage.setItem('tnbh-set-tab', 'bk'); if (location.hash === '#/caidat') route(); } $('.ndrop').hidden = true; } };
  bindBranchSwitcher(() => { notifications(false); route(); });
  notifications(false);
  $('#more').onclick = () => {
    const sh = openModal(`${modalHead('Tất cả chức năng', esc(S.me.name) + ' · ' + ROLES[S.me.role])}${menu.map(([k, l, , cols]) => `<h3>${l}</h3><div class="moregrid">${cols.length ? cols.flatMap(c => c[1]).map(([sk, sl]) => `<a href="#/${sk}"><span>${sl}</span></a>`).join('') : `<a href="#/${k}"><span>${l}</span></a>`}</div>`).join('')}
      <h3>Khác</h3><div class="moregrid"><a href="#/caidat">${icon('gear')}<span>Thiết lập</span></a><a href="#" id="mclock">${icon('clock')}<span>Chấm công</span></a></div>`);
    $$('a', sh).forEach(a => a.addEventListener('click', () => closeModal()));
    $('#mclock', sh).onclick = e => { e.preventDefault(); clockBox().catch(fail); };
  };
}
async function notifications(show) {
  try {
    const bk = isAdmin() ? await sb.from('bh_backups').select('kind,at,downloaded_at').order('at', { ascending: false }).limit(60).then(ok).catch(() => null) : null;
    const bkAuto = bk && bk.find(x => x.kind === 'auto'), bkDl = bk && bk.find(x => x.downloaded_at);
    const bkDir = bk ? await import('./backupdir.js').then(x => x.dirState()).catch(() => 'none') : 'none';
    const bkWarn = !bk ? '' : !bkAuto || Date.now() - new Date(bkAuto.at).getTime() > 2 * 864e5 ? 'Sao lưu tự động chưa chạy hơn 2 ngày – cần kiểm tra' : !bkDl || Date.now() - new Date(bkDl.downloaded_at).getTime() > 7 * 864e5 ? 'Đã hơn 7 ngày chưa tải bản sao lưu về máy' : '';
    const [on, low, cod, exp] = await Promise.all([sb.from('bh_orders').select('id,code,customer_name,total,created_at').eq('source', 'online').eq('status', 'tam').order('created_at', { ascending: false }).limit(20).then(ok),
      stockAlerts().then(L => L.filter(r => !r.dead)).catch(() => []),
      sb.from('bh_invoices').select('id').eq('status', 'done').eq('cod_collected', false).gt('cod', 0).eq('delivery_status', 'thanh_cong').limit(100).then(ok).catch(() => []),
      (S.branch ? sb.from('bh_lots').select('id,expiry').gt('stock', 0).eq('branch_id', S.branch) : sb.from('bh_lots').select('id,expiry').gt('stock', 0)).not('expiry', 'is', null).limit(2000).then(ok).then(l => l.filter(x => daysTo(x.expiry) <= 30)).catch(() => [])]);
    const n = on.length + (low.length ? 1 : 0) + (cod.length ? 1 : 0) + (exp.length ? 1 : 0) + (bkWarn ? 1 : 0) + (bkDir === 'prompt' ? 1 : 0), d = $('.dotn'); if (d) { d.hidden = !n; d.textContent = n > 9 ? '9+' : n; }
    if (!show) return;
    const nd = $('.ndrop'); if (!nd || nd.hidden) return;
    nd.innerHTML = `<div class="ndh"><b>Thông báo</b>${n ? `<span class="mute small">${n} mục</span>` : ''}</div><div class="notis">${on.map(o => `<a href="#/dathang" class="noti">${icon('cart')}<div><b>Đơn online mới ${esc(o.code)}</b><span>${esc(o.customer_name)} · ${new Intl.NumberFormat('en-US').format(o.total)} · ${new Date(o.created_at).toLocaleString('vi-VN')}</span></div></a>`).join('')}
      ${low.length ? `<a href="#/canhbaoton" class="noti">${icon('box')}<div><b>${low.length} hàng hết hoặc sắp hết</b><span>${esc(low.slice(0, 4).map(r => r.p.name).join(', '))}${low.length > 4 ? '…' : ''}</span></div></a>` : ''}
      ${cod.length ? `<a href="#/vandon" class="noti">${icon('truck')}<div><b>${cod.length} vận đơn đã giao chưa nhận tiền thu hộ</b><span>Đơn hàng → Vận đơn</span></div></a>` : ''}${exp.length ? `<a href="#/hansudung" class="noti">${icon('clock')}<div><b>${exp.length} lô hàng hết hạn hoặc sắp hết hạn (30 ngày)</b><span>Hàng hóa → Hạn sử dụng</span></div></a>` : ''}${bkDir === 'prompt' ? `<a href="#" class="noti" data-bkperm="1">${icon('download')}<div><b>Bấm để cho phép tự lưu sao lưu vào thư mục trên máy</b><span>Trình duyệt cần anh/chị cho phép lại sau khi mở máy</span></div></a>` : ''}${bkWarn ? `<a href="#/caidat" class="noti" data-bk="1">${icon('download')}<div><b>${bkWarn}</b><span>Thiết lập → Sao lưu dữ liệu</span></div></a>` : ''}${n ? '' : '<p class="mute center-t" style="padding:16px 0">Không có thông báo mới.</p>'}</div>`;
  } catch (e) { if (show) { const nd = $('.ndrop'); if (nd) nd.innerHTML = `<div class="ndh"><b>Thông báo</b></div><p class="red small" style="padding:10px">${esc(e.message || 'Không tải được thông báo')}</p>`; } }
}

// Trang bán hàng riêng: mở bằng nút "Bán hàng" (?pos=1): không có logo/menu quản lý, mục khác mở ở tab quản lý.
// Nhân viên chỉ có quyền bán hàng: vào thẳng màn hình bán hàng (toàn màn hình), các mục khác vẫn mở được từ menu ≡.
const posTab = () => new URLSearchParams(location.search).get('pos') === '1';
const salesOnly = () => S.me && !isAdmin() && !['hang', 'nhap', 'quy', 'baocao', 'cs', 'congno', 'kiemkho', 'chuyenhang', 'xuathuy', 'sanxuat', 'muadichvu', 'khuyenmai'].some(k => can(k));
async function route() {
  if (!S.me) return;
  if (can('ban') && (posTab() || salesOnly()) && !location.hash.replace(/^#\/?/, '')) history.replaceState(null, '', location.pathname + location.search + '#/banhang');
  if (posTab() && can('ban')) {
    const h0 = location.hash.replace(/^#\/?/, ''), k0 = h0.split('?')[0];
    if (k0 && k0 !== 'banhang') { window.open(location.pathname + '#/' + h0, 'tnbh-main'); history.replaceState(null, '', location.pathname + location.search + '#/banhang'); }
  }
  S.solo = can('ban') && (posTab() || salesOnly()) && (location.hash.replace(/^#\/?/, '').split('?')[0] === 'banhang');
  document.body.classList.toggle('solo', !!S.solo);
  for (let i = 0; i < 10 && document.querySelector('.modal'); i++) closeModal();   // đổi trang thì đóng cửa sổ đang mở
  const h = location.hash.replace(/^#\/?/, '') || 'tongquan';
  const [k, qs] = h.split('?');
  const page = PAGES[k] ? k : 'tongquan', par = parentOf(page, h);
  if (S.offline && page !== 'banhang') { const mm = $('#main'); document.body.classList.remove('in-pos'); mm.innerHTML = '<div class="page"><div class="card center-t hero"><h2>Đang mất mạng</h2><p class="mute">Khi mất mạng chỉ dùng được màn hình Bán hàng. Các mục khác sẽ mở lại khi có mạng.</p><a class="btn pri" href="#/banhang">Về màn hình bán hàng</a></div></div>'; return; }
  $$('.mi').forEach(mi => mi.classList.toggle('on', mi.dataset.k === par));
  $$('.mdrop a').forEach(a => a.classList.toggle('on', a.dataset.sk === h || a.dataset.sk === page));
  $$('.bnav a').forEach(a => a.classList.toggle('on', a.dataset.k === page));
  document.body.classList.toggle('in-pos', page === 'banhang');
  const m = $('#main'); window.scrollTo(0, 0);
  try { await PAGES[page](m, new URLSearchParams(qs || '')); } catch (e) { fail(e); }
  setHdr();
}
// Chiều cao phần logo + menu: màn hình bán hàng chiếm đúng phần còn lại
function setHdr() { const tp = $('.top'); if (tp) document.documentElement.style.setProperty('--toph', tp.offsetHeight + 'px'); const mm = $('#main'); if (mm) document.documentElement.style.setProperty('--hdr', Math.round(mm.getBoundingClientRect().top + window.scrollY) + 'px'); }
window.addEventListener('resize', () => { clearTimeout(setHdr.t); setHdr.t = setTimeout(setHdr, 100); });
window.addEventListener('hashchange', route);

if (!ONLINE) boot.innerHTML = '<p style="padding:24px;text-align:center">Không kết nối được máy chủ. Kiểm tra mạng rồi tải lại trang.</p>';
else {
  sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') { S.me = null; showLogin(); } });
  start().catch(e => { console.error(e); showLogin('Không tải được dữ liệu: ' + e.message); });
}
