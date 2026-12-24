// Tổng quan (kiểu KiotViet) + Sổ quỹ
import { S, sb, ok, rpc, $, $$, esc, money, qtyF, parseMoney, can, METHODS, FUNDS, printHtml, range, nameOf, toast, fail, openModal, closeModal, modalHead, confirmBox, dt, shortD, barChart, exportXlsx, busy, badge, icon, listPage, kvGrid, TIME_FILTER, startOf, endOf, short } from './core.js';
import { noPerm } from './goods.js';
import { ensure, match, isAdmin, picker, moneyInputs } from './core.js';

const D = { chart: 'month', by: 'day', topP: 'month', topBy: 'rev', custP: 'month' };
const PERIODS = [['today', 'Hôm nay'], ['yesterday', 'Hôm qua'], ['7d', '7 ngày qua'], ['month', 'Tháng này'], ['lastmonth', 'Tháng trước']];
const RC = {};
const rep = async k0 => { const k = k0 + '|' + (S.multi ? S.rb : ''); if (!RC[k] || Date.now() - RC[k].t > 60e3) { const [f, t] = range(k0); RC[k] = { t: Date.now(), p: Promise.all([rpc('bh_report', { p_from: f, p_to: t }), rpc('bh_report_tx', { p_from: f, p_to: t })]) }; } return RC[k].p; };
export const ago = v => { const s = (Date.now() - new Date(v)) / 1000; if (s < 60) return 'vừa xong'; if (s < 3600) return Math.floor(s / 60) + ' phút trước'; if (s < 86400) return Math.floor(s / 3600) + ' giờ trước'; const d = Math.floor(s / 86400); if (d < 30) return d + ' ngày trước'; if (d < 365) return Math.floor(d / 30) === 1 ? 'một tháng trước' : Math.floor(d / 30) + ' tháng trước'; return Math.floor(d / 365) + ' năm trước'; };
const psel = (id, v) => `<select id="${id}" class="sm">${PERIODS.map(([k, l]) => `<option value="${k}"${v === k ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
const nodata = () => `<div class="emptyst sm"><div class="eic">${icon('inbox')}</div><span>Chưa có dữ liệu</span></div>`;
export async function pageDashboard(m) {
  if (!can('baocao')) {
    m.innerHTML = `<div class="page"><div class="card center-t hero"><h2>Xin chào, ${esc(S.me.name)}</h2><p>Chúc bạn một ca bán hàng thuận lợi.</p><a class="btn pri xl" href="#/banhang">${icon('cart')} Bán hàng</a></div></div>`;
    return;
  }
  m.innerHTML = `<div class="page dash"><div class="dgrid"><div class="dmain" id="dmain"><div class="center"><div class="spin"></div></div></div><aside class="dside" id="dside"></aside></div></div>`;
  let d;
  try { d = await rpc('bh_dashboard', { p_days: 1 }); } catch (e) { $('#dmain').innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
  const t = d.today, pct = d.yesterday.revenue ? Math.round((t.revenue - t.returns - d.yesterday.revenue) / Math.abs(d.yesterday.revenue) * 100) : null;
  $('#dmain').innerHTML = `
    <section class="card"><div class="chead"><h2 class="dh">Kết quả bán hàng hôm nay</h2>${S.multi ? `<select id="dbr" class="sm"><option value="">Tất cả chi nhánh</option>${S.branches.filter(b => b.active).map(b => `<option value="${b.id}"${S.rb === b.id ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}</select>` : ''}</div><div class="kres">
      <div class="kr"><span class="kri blue">${icon('receipt')}</span><div><small>${t.count} Hóa đơn</small><b>${money(t.revenue)}</b><span class="mute small">Doanh thu</span>${pct != null ? `<span class="small nowrap"><span class="${pct >= 0 ? 'green' : 'red'}">${pct >= 0 ? '↑' : '↓'} ${Math.abs(pct)}%</span> <span class="mute">so với hôm qua</span></span>` : ''}</div></div>
      <div class="kr"><span class="kri amber">${icon('undo')}</span><div><small>${t.returnCount} phiếu</small><b>${money(t.returns)}</b><span class="mute small">Trả hàng</span></div></div>
      ${d.gv ? `<div class="kr"><span class="kri teal">${icon('wallet')}</span><div><small>Lợi nhuận gộp</small><b>${money(t.profit)}</b><span class="mute small">Doanh thu − giá vốn</span></div></div>` : ''}
      <div class="kr"><span class="kri green">${icon('users')}</span><div><small>Khách quen</small><b>${t.customers}</b><span class="mute small">Khách có tên mua hôm nay</span></div></div></div></section>
    <section class="card" id="dmon"></section>
    <section class="card"><div class="chead"><h2 class="dh">Doanh thu thuần <span class="pill-num" id="dsum">0</span></h2>${psel('dchp', D.chart)}</div>
      <div class="tabs sm" id="dby"><button class="tab" data-b="day">Theo ngày</button><button class="tab" data-b="hour">Theo giờ</button><button class="tab" data-b="dow">Theo thứ</button></div><div id="dchart"></div></section>
    <div class="grid2"><section class="card"><div class="chead"><h2 class="dh">Top 10 hàng bán chạy</h2><div class="row"><select id="dtb" class="sm"><option value="rev"${D.topBy === 'rev' ? ' selected' : ''}>Theo doanh thu thuần</option><option value="qty"${D.topBy === 'qty' ? ' selected' : ''}>Theo số lượng</option></select>${psel('dtp', D.topP)}</div></div><div id="dtop"></div></section>
      <section class="card"><div class="chead"><h2 class="dh">Top 10 khách mua nhiều nhất</h2>${psel('dcp', D.custP)}</div><div id="dcus"></div></section></div>
    <div id="dstaff"></div>`;
  const on = d.lowCount, online = await sb.from('bh_orders').select('id', { count: 'exact', head: true }).eq('source', 'online').eq('status', 'tam').then(r => r.count || 0).catch(() => 0);
  $('#dside').innerHTML = `<div class="card scard"><a class="sc" href="#/caidat" data-tab="print"><span class="sci green">${icon('qr')}</span><div><b>Thanh toán</b><span>Cài đặt mã QR nhận chuyển khoản</span></div><span class="scch">${icon('chev')}</span></a>
      <a class="sc" href="#/website"><span class="sci blue">${icon('cart')}</span><div><b>Website bán hàng</b><span>Nhận đơn online từ khách</span></div><span class="scch">${icon('chev')}</span></a></div>
    <div class="card" id="dtodo" hidden></div>
    <div class="card" id="dfeed">${on || online ? `<div class="alert">${icon('bell')}<div>${online ? `<a href="#/dathang">Có <b>${online}</b> đơn đặt online mới cần xử lý.</a>` : ''}${on ? `<a href="#/canhbaoton">Có <b>${on}</b> hàng dưới định mức tồn cần nhập thêm.</a>` : ''}</div></div>` : ''}
      <h2 class="dh">Hoạt động gần đây</h2>${d.recent.length ? `<div class="tl">${d.recent.map(a => `<div class="tli"><span class="tld ${a.k}">${icon(a.k === 'ban' ? 'cart' : a.k === 'tra' ? 'undo' : 'truck')}</span><div><a href="#/${a.k === 'ban' ? 'hoadon' : a.k === 'tra' ? 'trahang' : 'nhaphang'}">${esc(nameOf(a.staff))}</a> vừa <a href="#/${a.k === 'ban' ? 'hoadon' : a.k === 'tra' ? 'trahang' : 'nhaphang'}">${a.k === 'ban' ? 'bán đơn hàng' : a.k === 'tra' ? 'nhận trả hàng' : 'nhập hàng'}</a> với giá trị <b>${money(a.total)}</b><div class="mute small">${ago(a.t)}</div></div></div>`).join('')}</div>` : nodata()}</div>`;
  $$('.sc[data-tab]').forEach(a => a.addEventListener('click', () => sessionStorage.setItem('tnbh-set-tab', a.dataset.tab)));
  import('./batch5.js').then(x => x.newDeviceAlerts()).then(l => { const c = $('#dfeed'); if (!l.length || !c) return;
    c.insertAdjacentHTML('afterbegin', `<div class="alert">${icon('bell')}<div><b>Đăng nhập từ thiết bị mới</b>${l.map(x => `<a href="#/dangnhap">${esc(nameOf(x.username))} · ${esc(x.device)} · ${ago(x.at)}</a>`).join('')}<span class="mute small">Nếu không phải nhân viên của anh, hãy đổi mật khẩu tài khoản đó.</span></div></div>`); }).catch(() => {});
  const dows = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'CN'];
  const drawChart = async () => {
    $$('#dby .tab').forEach(b => b.classList.toggle('on', b.dataset.b === D.by));
    const el = $('#dchart'); if (!el) return;
    const [R, TX] = await rep(D.chart), sales = TX.filter(x => x.k === 'ban' || x.k === 'tra');
    $('#dsum').textContent = money(R.sum.net);
    let data;
    if (D.by === 'hour') { const h = Array(24).fill(0); sales.forEach(x => { h[new Date(x.t).getHours()] += x.rev; }); const lo = Math.min(...h.map((v, i) => v ? i : 24), 7), hi = Math.max(...h.map((v, i) => v ? i : 0), 21); data = h.slice(lo, hi + 1).map((v, i) => ({ l: (lo + i) + 'h', full: `${lo + i}:00 – ${lo + i}:59`, v })); }
    else if (D.by === 'dow') { const w = Array(7).fill(0); sales.forEach(x => { w[(new Date(x.t).getDay() + 6) % 7] += x.rev; }); data = w.map((v, i) => ({ l: dows[i], full: dows[i], v })); }
    else data = R.byDay.map(x => ({ l: shortD(x.d), full: 'Ngày ' + shortD(x.d), v: x.rev - x.ret, sub: x.cnt + ' hóa đơn' }));
    if (!data.some(x => x.v)) { el.innerHTML = nodata(); el.classList.remove('chart'); return; }
    barChart(el, data, { h: 260 });
  };
  const drawTop = async () => {
    const [R] = await rep(D.topP), key = D.topBy === 'qty' ? 'qty' : 'rev';
    const rows = [...R.byProduct].sort((a, b) => b[key] - a[key]).slice(0, 10);
    $('#dtop').innerHTML = rows.length ? bars(rows.map(r => ({ l: r.name, v: +r[key] })), key === 'qty' ? qtyF : short) : nodata();
  };
  const drawCus = async () => { const [R] = await rep(D.custP); const rows = R.byCustomer.slice(0, 10); $('#dcus').innerHTML = rows.length ? bars(rows.map(r => ({ l: r.name, v: r.rev })), short) : nodata(); };
  // Tháng này so với cùng kỳ tháng trước (KiotViet: "So với cùng kỳ")
  const drawMonth = async () => {
    const el = $('#dmon'); if (!el) return;
    const [[A], [B]] = await Promise.all([rep('month'), rep('lastmonth')]), day = new Date().getDate();
    const sameB = B.byDay.filter(x => +x.d.slice(8, 10) <= day), net = l => l.reduce((a, x) => a + (x.rev - x.ret), 0), cnt = l => l.reduce((a, x) => a + (+x.cnt || 0), 0), cost = l => l.reduce((a, x) => a + (+x.cost || 0), 0);
    const a = A.sum.net, bb = net(sameB), pc = bb ? Math.round((a - bb) / Math.abs(bb) * 100) : null, ar = (v, w) => w ? `<span class="${v >= w ? 'green' : 'red'}">${v >= w ? '↑' : '↓'} ${Math.abs(Math.round((v - w) / Math.abs(w) * 100))}%</span>` : '';
    el.innerHTML = `<div class="chead"><h2 class="dh">Tháng này <span class="mute small">so với cùng kỳ tháng trước (1 – ${day})</span></h2><a class="small" href="#/baocao?t=banhang">Xem báo cáo ›</a></div><div class="kres">
      <div class="kr"><span class="kri blue">${icon('chart')}</span><div><small>Doanh thu thuần</small><b>${money(a)}</b><span class="mute small">${pc != null ? ar(a, bb) + ' · ' : ''}cùng kỳ ${money(bb)}</span></div></div>
      <div class="kr"><span class="kri amber">${icon('receipt')}</span><div><small>Số hóa đơn</small><b>${A.sum.count}</b><span class="mute small">${ar(A.sum.count, cnt(sameB))} cùng kỳ ${cnt(sameB)}</span></div></div>
      ${d.gv ? `<div class="kr"><span class="kri teal">${icon('wallet')}</span><div><small>Lợi nhuận gộp</small><b>${money(a - A.sum.cost)}</b><span class="mute small">${ar(a - A.sum.cost, bb - cost(sameB))} cùng kỳ ${money(bb - cost(sameB))}</span></div></div>` : ''}
      <div class="kr"><span class="kri green">${icon('star')}</span><div><small>Cả tháng trước</small><b>${money(B.sum.net)}</b><span class="mute small">Doanh thu thuần</span></div></div></div>`;
  };
  // Việc cần làm: đơn chờ xử lý, vận đơn, phiếu tạm, sinh nhật khách…
  const drawTodo = async () => {
    const el = $('#dtodo'); if (!el) return;
    try { await ensure('c'); } catch (e) { /* bỏ qua */ }
    const cnt = q => q.then(r => r.count || 0).catch(() => 0), head = t => sb.from(t).select('id', { count: 'exact', head: true });
    const md = new Date(Date.now() + 7 * 3600e3).toISOString().slice(5, 10), soon = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
    const [ord, ship, cod, drafts, po, tr, lots, od, wexp] = await Promise.all([
      can('dathang') ? cnt(head('bh_orders').in('status', ['tam', 'xac_nhan'])) : 0,
      can('giao') ? cnt(head('bh_invoices').eq('status', 'done').in('delivery_status', ['cho_lay', 'dang_giao'])) : 0,
      can('giao') ? cnt(head('bh_invoices').eq('status', 'done').eq('delivery_status', 'thanh_cong').gt('cod', 0).eq('cod_collected', false)) : 0,
      sb.from('bh_drafts').select('kind').limit(500).then(r => r.data || []).catch(() => []),
      can('nhap') ? cnt(head('bh_purchase_orders').in('status', ['da_dat', 'nhap_mot_phan'])) : 0,
      S.multi ? cnt(head('bh_transfers').eq('status', 'dang_chuyen').eq('to_branch', S.branch)) : 0,
      cnt(head('bh_lots').gt('stock', 0).lte('expiry', soon)),
      can('congno') || can('khach') ? rpc('bh_debt_overdue', {}).catch(() => []) : [],
      can('baohanh') ? rpc('bh_warranty_expiring', { p_days: 7 }).catch(() => []) : []]);
    const dk = k => drafts.filter(x => x.kind === k).length;
    const bd = (S.customers || []).filter(c => c.birthday && c.birthday.slice(5, 10) === md);
    const debt = (S.customers || []).filter(c => c.debt > 0);
    const L = [[ord, `${ord} phiếu đặt hàng chờ xử lý`, '#/dathang', 'receipt'], [ship, `${ship} vận đơn chờ lấy / đang giao`, '#/quanlygiaohang', 'truck'], [cod, `${cod} vận đơn chưa nhận tiền thu hộ`, '#/vandon', 'wallet'],
      [dk('nhap'), `${dk('nhap')} phiếu nhập hàng tạm`, '#/nhaphang', 'box'], [dk('kiem'), `${dk('kiem')} phiếu kiểm kho tạm`, '#/kiemkho', 'box'], [dk('huy') + dk('noibo'), `${dk('huy') + dk('noibo')} phiếu xuất hủy tạm`, '#/xuathuy', 'box'],
      [po, `${po} đặt hàng nhập đang chờ hàng về`, '#/dathangnhap', 'truck'], [tr, `${tr} phiếu chuyển hàng chờ nhận`, '#/chuyenhang', 'truck'], [lots, `${lots} lô hàng hết hạn trong 30 ngày`, '#/hansudung', 'clock'],
      [(wexp || []).length, `${(wexp || []).length} hàng hết bảo hành trong 7 ngày tới`, '#/baohanh', 'clock'],
      [(od || []).length, `${(od || []).length} khách nợ quá hạn ${money((od || []).reduce((a, x) => a + x.over, 0))}`, '#/congno?t=kh', 'bell'],
      [can('congno') || can('khach') ? debt.length : 0, `${debt.length} khách đang nợ ${money(debt.reduce((a, c) => a + c.debt, 0))}`, '#/congno', 'users'], [bd.length, `${bd.length} khách có sinh nhật hôm nay${bd.length ? ': ' + bd.slice(0, 3).map(c => esc(c.name)).join(', ') + (bd.length > 3 ? '…' : '') : ''}`, '#/khachhang', 'gift']].filter(x => x[0] > 0);
    el.hidden = !L.length;
    el.innerHTML = `<h2 class="dh">Việc cần làm</h2><div class="todo">${L.map(([, t, h, ic]) => `<a href="${h}" class="tdi">${icon(ic)}<span>${t}</span><span class="scch">${icon('chev')}</span></a>`).join('')}</div>`;
  };
  const drawStaff = async () => {
    const el = $('#dstaff'); if (!el) return;
    if (S.staff.filter(x => x.active).length <= 1) { el.innerHTML = `<div class="banner">${icon('user')}<div><b>Chưa có dữ liệu hiệu suất nhân viên</b><span>Thêm nhân viên để xem doanh thu và đánh giá hiệu quả làm việc</span></div><a class="btn ol" href="#/nhanvien">Thêm nhân viên</a></div>`; return; }
    const [R] = await rep('month');
    el.innerHTML = `<section class="card"><div class="chead"><h2 class="dh">Hiệu suất nhân viên <span class="mute small">tháng này</span></h2><a class="small" href="#/baocao?t=nhanvien">Xem báo cáo ›</a></div>${R.byStaff.length ? bars(R.byStaff.map(x => ({ l: x.name, v: x.rev, sub: x.cnt + ' hóa đơn' })), short) : nodata()}</section>`;
  };
  const bars = (rows, f) => { const max = Math.max(1, ...rows.map(r => r.v)); return `<div class="topb">${rows.map(r => `<div class="tb"><span class="tbl" title="${esc(r.l)}">${esc(r.l)}</span><div class="tbt"><i style="width:${Math.max(2, r.v / max * 100)}%"></i></div><b>${f(r.v)}</b></div>`).join('')}</div>`; };
  const dbr = $('#dbr'); if (dbr) dbr.onchange = e => { S.rb = e.target.value ? +e.target.value : null; pageDashboard(m); };
  $('#dchp').onchange = e => { D.chart = e.target.value; drawChart(); };
  $$('#dby .tab').forEach(b => b.onclick = () => { D.by = b.dataset.b; drawChart(); });
  $('#dtb').onchange = e => { D.topBy = e.target.value; drawTop(); };
  $('#dtp').onchange = e => { D.topP = e.target.value; drawTop(); };
  $('#dcp').onchange = e => { D.custP = e.target.value; drawCus(); };
  drawTodo().catch(() => {});
  // Nhóm khách hàng tự động: mỗi ngày cập nhật một lần
  try { const day = new Date().toISOString().slice(0, 10); if (can('khach') && localStorage.getItem('tnbh-grp-day') !== day) { localStorage.setItem('tnbh-grp-day', day); rpc('bh_groups_refresh_all').catch(() => {}); } } catch (e) { /* bỏ qua */ }
  await Promise.all([drawChart(), drawTop(), drawCus(), drawStaff(), drawMonth()]).catch(fail);
  const onResize = () => { if (!$('#dchart')) return window.removeEventListener('resize', onResize); clearTimeout(onResize.t); onResize.t = setTimeout(drawChart, 200); };
  window.addEventListener('resize', onResize);
}

// ======================= SỔ QUỸ =======================
const QV = {};
const CATS = { thu: ['Thu khác', 'Góp vốn', 'Thu từ nhân viên', 'Bán phế liệu', 'Thu nhập khác'], chi: ['Tiền điện', 'Tiền nước', 'Tiền mặt bằng', 'Lương nhân viên', 'Chi phí vận chuyển', 'Mua đồ dùng', 'Chi phí marketing', 'Chi khác'] };
const FUND_LABEL = { tien_mat: 'Sổ quỹ tiền mặt', ngan_hang: 'Sổ quỹ ngân hàng', vi: 'Sổ quỹ ví điện tử', '': 'Tổng quỹ' };
const phoneOf = r => String(((r.partner_type === 'kh' ? S.customers : r.partner_type === 'ncc' ? S.suppliers : []).find(x => x.id === r.partner_id) || {}).phone || '').replace(/\D/g, '');
const PT = { kh: 'Khách hàng', ncc: 'Nhà cung cấp', nv: 'Nhân viên', dtgh: 'Đối tác giao hàng', khac: 'Khác' };
export async function pageCash(m) {
  if (!can('quy')) return noPerm(m);
  if (QV.fund === undefined) QV.fund = 'tien_mat';
  let open = 0, cats = [];
  await ensure('c', 's');
  try { cats = [...new Set(ok(await sb.from('bh_cash').select('category').limit(5000)).map(x => x.category))].sort(); } catch (e) { /* bỏ qua */ }
  listPage(m, { branch: 'server',
    title: FUND_LABEL[QV.fund], key: 'soquy', state: QV, placeholder: 'Theo mã phiếu',
    filters: [{ k: 'fund', t: 'Quỹ tiền', type: 'radio', def: 'tien_mat', server: true, options: [['tien_mat', 'Tiền mặt'], ['ngan_hang', 'Ngân hàng'], ['vi', 'Ví điện tử'], ['', 'Tổng quỹ']] }, { ...TIME_FILTER, def: 'month' },
      { k: 'kind', t: 'Loại chứng từ', type: 'checks', def: [], options: [['thu', 'Phiếu thu'], ['chi', 'Phiếu chi']] },
      { k: 'cat', t: 'Loại thu chi', type: 'select', def: '', options: [['', 'Chọn loại thu chi'], ...cats.map(c => [c, c])] },
      { k: 'st', t: 'Trạng thái', type: 'checks', def: ['done'], options: [['done', 'Đã thanh toán'], ['cancelled', 'Đã hủy']] },
      { k: 'acc', t: 'Hạch toán kết quả kinh doanh', type: 'pills', def: '', options: [['', 'Tất cả'], ['1', 'Có'], ['0', 'Không']] },
      { k: 'by', t: 'Người tạo', type: 'select', def: '', options: [['', 'Chọn người tạo'], ...S.staff.map(x => [x.username, x.name])] },
      { k: 'nv', t: 'Nhân viên', type: 'select', def: '', options: [['', 'Chọn nhân viên'], ...S.staff.map(x => [x.name, x.name])] },
      { k: 'pt', t: 'Người nộp/nhận', type: 'select', def: '', options: [['', 'Tất cả'], ...Object.entries(PT)] },
      { k: 'pn', t: '', type: 'text', def: '', placeholder: 'Tên, mã người nộp/nhận' }, { k: 'pp', t: '', type: 'text', def: '', placeholder: 'Số điện thoại' },
      { k: 'debt', t: 'Công nợ đối tác', type: 'checks', def: ['co', 'khong', 'none'], options: [['co', 'Tính vào công nợ'], ['khong', 'Không tính vào công nợ'], ['none', 'Không có công nợ']] }],
    actions: `<button class="btn ol" id="qthu">+ Phiếu thu</button><button class="btn ol" id="qchi">+ Phiếu chi</button><button class="btn ol" id="qx">${icon('download')} Xuất file</button>`,
    top: `<div class="card fundsum" id="qsum"></div>`,
    load: async st => {
      const ms = st.fund ? FUNDS[st.fund] : null;
      let q = sb.from('bh_cash').select('*').gte('created_at', startOf(st.from)).lt('created_at', endOf(st.to)).order('created_at', { ascending: false }).limit(5000);
      if (ms) q = q.in('method', ms);
      const bp = S.multi ? { p_branch: st._br && st._br.length === 1 ? +st._br[0] : null } : {};
      const sums = ms ? ms.map(x => rpc('bh_cash_sum', { p_before: startOf(st.from), p_method: x, ...bp })) : [rpc('bh_cash_sum', { p_before: startOf(st.from), p_method: null, ...bp })];
      const [rows, ...os] = await Promise.all([q.then(ok), ...sums]); open = os.reduce((s, x) => s + (x || 0), 0);
      const h = $('.lsh h1', m), h2 = $('.lmt', m); if (h) h.textContent = FUND_LABEL[st.fund]; if (h2) h2.textContent = FUND_LABEL[st.fund];
      return rows;
    },
    keys: r => [r.code, r.category, r.partner_name, r.ref, r.note],
    filter: (rows, st) => rows.filter(r => (!st.kind.length || st.kind.includes(r.kind)) && st.st.includes(r.status) && (!st.pt || r.partner_type === st.pt) && (!st.cat || r.category === st.cat) && (!st.by || r.staff === st.by) && (st.acc === '' || String(+r.accounting) === st.acc)
      && (!st.nv || (r.partner_type === 'nv' && r.partner_name === st.nv)) && (!st.pn || match(st.pn, r.partner_name)) && (!st.pp || phoneOf(r).includes(st.pp.replace(/\D/g, '')))
      && st.debt.includes(['Thu nợ khách hàng', 'Trả nợ nhà cung cấp'].includes(r.category) ? 'co' : ['kh', 'ncc', 'dtgh'].includes(r.partner_type) ? 'khong' : 'none')),
    cols: () => [{ t: 'Mã phiếu', r: r => esc(r.code) }, { t: 'Thời gian', r: r => dt(r.created_at) }, { t: 'Loại thu chi', r: r => esc(r.category) }, { t: 'Người nộp/nhận', r: r => esc(r.partner_name) }, { t: 'Phương thức', hide: 1, r: r => METHODS[r.method] || '' }, { t: 'Chứng từ', hide: 1, r: r => esc(r.ref) }, { t: 'Người tạo', hide: 1, r: r => esc(nameOf(r.staff)) }, { t: 'Ghi chú', hide: 1, r: r => esc(r.note || '') },
      { t: 'Giá trị', n: 1, r: r => `<span class="${r.status !== 'done' ? 'strike mute' : r.kind === 'thu' ? 'blue' : 'red'}">${r.kind === 'thu' ? '' : '-'}${money(r.amount)}</span>` }],
    empty: 'Không tìm thấy giao dịch nào phù hợp',
    after: (el, view, a) => {
      const rows = a.rows().filter(r => r.status === 'done'), thu = rows.filter(r => r.kind === 'thu').reduce((s, r) => s + r.amount, 0), chi = rows.filter(r => r.kind === 'chi').reduce((s, r) => s + r.amount, 0);
      $('#qsum', m).innerHTML = `<div class="fs"><span>Quỹ đầu kỳ</span><b>${money(open)}</b></div><div class="fs"><span>Tổng thu</span><b class="blue">${money(thu)}</b></div><div class="fs"><span>Tổng chi</span><b class="red">${chi ? '-' : ''}${money(chi)}</b></div><div class="fs"><span>Tồn quỹ</span><b class="green">${money(open + thu - chi)}</b></div>`;
    },
    detail: (r, box, reload) => {
      const canCancel = r.status === 'done' && (!r.auto || ['Thu nợ khách hàng', 'Trả nợ nhà cung cấp', 'Trả lương nhân viên', 'Chi tiền nhập hàng'].includes(r.category));
      const ph = phoneOf(r), who = r.kind === 'thu' ? 'Người nộp' : 'Người nhận';
      box.innerHTML = `<div class="dtitle">${r.kind === 'thu' ? 'Phiếu thu' : 'Phiếu chi'} ${esc(r.code)} ${r.status === 'done' ? badge('Đã thanh toán', 'green') : badge('Đã hủy', 'red')}</div>${kvGrid([['Mã phiếu', esc(r.code)], ['Thời gian', dt(r.created_at)], ['Loại thu chi', esc(r.category)], [who, esc(r.partner_name || '—')], ['Đối tượng', PT[r.partner_type] || 'Khác'], ph && ['Điện thoại', esc(ph)], ['Giá trị', `<b class="${r.kind === 'thu' ? 'blue' : 'red'}">${money(r.amount)}</b>`], ['Bằng chữ', esc(moneyWords(r.amount))], ['Phương thức', METHODS[r.method] || ''], ['Hạch toán KQKD', r.accounting ? 'Có' : 'Không'], ['Người tạo', esc(nameOf(r.staff))], ['Chứng từ', esc(r.ref || '—')], ['Ghi chú', esc(r.note || '—')]])}
        ${r.auto && !canCancel && r.status === 'done' ? `<p class="mute small">Phiếu tạo tự động từ ${esc(r.ref)}. Muốn hủy, hãy hủy chứng từ đó.</p>` : ''}${r.auto && r.category === 'Chi tiền nhập hàng' && r.status === 'done' ? `<p class="mute small">Hủy phiếu này: số đã trả của phiếu nhập ${esc(r.ref)} giảm đi và cửa hàng nợ lại nhà cung cấp số tiền này.</p>` : ''}
        <div class="dact"><button class="btn ol" id="cpr">${icon('print')} In</button><button class="btn ol" id="cpa4">${icon('print')} In khổ A4</button>${r.status === 'done' ? '<button class="btn ol" id="ced">✎ Sửa</button>' : ''}${canCancel ? '<button class="btn danger ghost" id="cx">Hủy phiếu</button>' : ''}</div>`;
      const title = r.kind === 'thu' ? 'PHIẾU THU' : 'PHIẾU CHI';
      $('#cpr', box).onclick = () => printHtml(`<h1>${esc(S.shop.name || '')}</h1><div class="c b big">${title}</div><div class="c s">Số: ${esc(r.code)} – ${dt(r.created_at)}</div><div class="line"></div><table><tr><td>${who}</td><td class="r">${esc(r.partner_name || '')}</td></tr><tr><td>Lý do</td><td class="r">${esc(r.category)}</td></tr><tr><td>Hình thức</td><td class="r">${METHODS[r.method] || ''}</td></tr><tr class="b big"><td>Số tiền</td><td class="r">${money(r.amount)}</td></tr></table><div class="s"><i>Bằng chữ: ${esc(moneyWords(r.amount))}</i></div>${r.note ? `<div class="s">Ghi chú: ${esc(r.note)}</div>` : ''}<div class="line"></div><table><tr><td class="c">Người lập</td><td class="c">${who}</td></tr><tr><td class="c s">${esc(nameOf(r.staff))}</td><td></td></tr></table>`, { size: S.shop.paper || '80mm' });
      $('#cpa4', box).onclick = () => printHtml(`<div style="font-family:Arial;font-size:14px"><div style="display:flex;justify-content:space-between"><div><b>${esc(S.shop.name || '')}</b><br>${esc(S.shop.address || '')}${S.shop.phone ? '<br>ĐT: ' + esc(S.shop.phone) : ''}</div><div style="text-align:right">Số: <b>${esc(r.code)}</b><br>${dt(r.created_at)}</div></div>
        <h2 style="text-align:center;margin:18px 0 4px">${title}</h2><div style="margin-bottom:14px"></div>
        <table style="width:100%;border-collapse:collapse;line-height:2"><tr><td style="width:180px">Họ tên ${who.toLowerCase()}:</td><td><b>${esc(r.partner_name || '')}</b></td></tr>${ph ? `<tr><td>Điện thoại:</td><td>${esc(ph)}</td></tr>` : ''}<tr><td>Lý do:</td><td>${esc(r.category)}${r.note ? ' – ' + esc(r.note) : ''}</td></tr><tr><td>Số tiền:</td><td><b>${money(r.amount)} đ</b></td></tr><tr><td>Bằng chữ:</td><td><i>${esc(moneyWords(r.amount))}</i></td></tr><tr><td>Hình thức:</td><td>${METHODS[r.method] || ''}</td></tr>${r.ref ? `<tr><td>Kèm theo chứng từ:</td><td>${esc(r.ref)}</td></tr>` : ''}</table>
        <table style="width:100%;margin-top:30px;text-align:center"><tr><td><b>Người lập phiếu</b><br><i>(Ký, họ tên)</i></td><td><b>${who}</b><br><i>(Ký, họ tên)</i></td><td><b>Thủ quỹ</b><br><i>(Ký, họ tên)</i></td></tr><tr><td style="padding-top:60px">${esc(nameOf(r.staff))}</td><td style="padding-top:60px">${esc(r.partner_name || '')}</td><td></td></tr></table></div>`, { size: 'A4' });
      const ed = $('#ced', box); if (ed) ed.onclick = () => cashForm(r.kind, reload, r);
      const x = $('#cx', box); if (x) x.onclick = async () => { if (!await confirmBox(`Hủy phiếu <b>${esc(r.code)}</b>?`, 'Hủy phiếu')) return; try { await rpc('bh_cash_cancel', { p_id: r.id }); toast('Đã hủy ' + r.code); reload(); } catch (e) { fail(e); } };
    },
    bind: (root, a) => {
      $('#qthu', root).onclick = () => cashForm('thu', a.reload);
      $('#qchi', root).onclick = () => cashForm('chi', a.reload);
      $('#qx', root).onclick = () => exportXlsx('so-quy', a.list().map(r => ({ 'Mã phiếu': r.code, 'Thời gian': dt(r.created_at), 'Loại': r.kind === 'thu' ? 'Thu' : 'Chi', 'Loại thu chi': r.category, 'Người nộp/nhận': r.partner_name, 'Chứng từ': r.ref, 'Phương thức': METHODS[r.method], 'Giá trị': r.kind === 'thu' ? r.amount : -r.amount, 'Người tạo': nameOf(r.staff), 'Trạng thái': r.status === 'done' ? 'Đã thanh toán' : 'Đã hủy', 'Ghi chú': r.note })));
    }
  });
}
// Đọc số tiền thành chữ (in phiếu thu/chi)
const DIG = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
function read3(n, full) {
  const h = Math.floor(n / 100), t = Math.floor(n % 100 / 10), u = n % 10, o = [];
  if (full || h) o.push(DIG[h] + ' trăm');
  if (t > 1) o.push(DIG[t] + ' mươi'); else if (t === 1) o.push('mười'); else if (u && (full || h)) o.push('lẻ');
  if (u) o.push(u === 1 && t > 1 ? 'mốt' : u === 5 && t >= 1 ? 'lăm' : u === 4 && t > 1 ? 'tư' : DIG[u]);
  return o.join(' ');
}
export function moneyWords(v) {
  let n = Math.round(Math.abs(+v || 0)); if (!n) return 'Không đồng';
  const units = ['', ' nghìn', ' triệu', ' tỷ', ' nghìn tỷ', ' triệu tỷ'], parts = []; let i = 0;
  while (n > 0) { const g = n % 1000; n = Math.floor(n / 1000); if (g) parts.unshift(read3(g, n > 0) + units[i]); i++; }
  const s = parts.join(' ').replace(/\s+/g, ' ').trim() + ' đồng';
  return s.charAt(0).toUpperCase() + s.slice(1);
}
let SHIPPERS = null;
const toLocalDT = v => { const d = v ? new Date(v) : new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
// Lập / sửa phiếu thu chi: chọn đối tượng (khách, NCC, nhân viên, đối tác giao hàng) từ danh sách
async function cashForm(kind, after, row) {
  await ensure('c', 's');
  if (!SHIPPERS) { try { SHIPPERS = ok(await sb.from('bh_shippers').select('id,code,name,phone')); } catch (e) { SHIPPERS = []; } }
  const edit = !!row, autoRow = edit && row.auto;
  if (edit) kind = row.kind;
  let cats = [];
  try { cats = [...new Set(ok(await sb.from('bh_cash').select('category').eq('kind', kind).eq('auto', false).limit(3000)).map(x => x.category))]; } catch (e) { /* bỏ qua */ }
  cats = [...new Set([...CATS[kind], ...cats])].filter(Boolean);
  const P = { type: edit ? row.partner_type || 'khac' : 'khac', id: edit ? row.partner_id : null, name: edit ? row.partner_name || '' : '' };
  const listOf = t => t === 'kh' ? S.customers.map(x => ({ id: x.id, name: x.name, sub: [x.code, x.phone].filter(Boolean).join(' · '), debt: x.debt })) : t === 'ncc' ? S.suppliers.map(x => ({ id: x.id, name: x.name, sub: [x.code, x.phone].filter(Boolean).join(' · '), debt: x.debt }))
    : t === 'nv' ? S.staff.filter(x => x.active !== false).map(x => ({ id: null, name: x.name, sub: x.username })) : t === 'dtgh' ? SHIPPERS.map(x => ({ id: x.id, name: x.name, sub: [x.code, x.phone].filter(Boolean).join(' · ') })) : [];
  const who = kind === 'thu' ? 'Người nộp' : 'Người nhận', admin = isAdmin();
  const sh = openModal(`${modalHead(edit ? `Sửa ${kind === 'thu' ? 'phiếu thu' : 'phiếu chi'} ${esc(row.code)}` : kind === 'thu' ? 'Lập phiếu thu' : 'Lập phiếu chi')}
    ${autoRow ? `<p class="mute small">Phiếu tạo tự động từ ${esc(row.ref || 'chứng từ khác')} – chỉ sửa được ghi chú.</p>` : ''}
    <div class="fgrid">
    <label class="f"><span>Mã phiếu</span><input value="${edit ? esc(row.code) : ''}" placeholder="Mã phiếu tự động" disabled></label>
    <label class="f"><span>Thời gian</span><input type="datetime-local" id="ct" value="${toLocalDT(edit ? row.created_at : null)}" ${admin && !autoRow ? '' : 'disabled title="Chỉ chủ cửa hàng hoặc quản lý được đổi thời gian"'}></label>
    <label class="f"><span>Loại ${kind === 'thu' ? 'thu' : 'chi'}</span><input id="cc" list="ccl" placeholder="Chọn hoặc gõ loại mới" value="${edit ? esc(row.category) : ''}" ${autoRow ? 'disabled' : ''}><datalist id="ccl">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist></label>
    <label class="f"><span>Giá trị *</span><input class="money" id="ca" placeholder="0" value="${edit ? money(row.amount) : ''}" ${edit ? 'disabled' : ''}></label>
    <label class="f"><span>Đối tượng ${kind === 'thu' ? 'nộp' : 'nhận'}</span><select id="cpt" ${autoRow ? 'disabled' : ''}>${Object.entries(PT).map(([k, l]) => `<option value="${k}"${k === P.type ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
    <div class="f"><span class="lbl">${who}</span><div id="cpw"></div></div>
    <label class="f"><span>Phương thức</span><select id="cm" ${autoRow ? 'disabled' : ''}>${Object.entries(METHODS).map(([k, l]) => `<option value="${k}"${edit && row.method === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
    <div class="chkcol"><label class="chk"><input type="checkbox" id="cac" ${!edit || row.accounting ? 'checked' : ''} ${autoRow ? 'disabled' : ''}> Hạch toán vào kết quả kinh doanh</label><label class="chk" id="cdw" hidden><input type="checkbox" id="cdebt"> <span id="cdl"></span></label></div>
    <label class="f span2"><span>Ghi chú</span><input id="cn" value="${edit ? esc(row.note || '') : ''}"></label></div><p class="err" id="cerr"></p>
    <div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="cok">${edit ? 'Lưu' : 'Lưu'}</button></div>`, { wide: true });
  moneyInputs(sh);
  const debtOpt = () => !edit && can('congno') && P.id && ((kind === 'thu' && P.type === 'kh') || (kind === 'chi' && P.type === 'ncc'));
  const drawP = () => {
    const w = $('#cpw', sh), l = listOf(P.type);
    if (autoRow || !l.length) { w.innerHTML = `<input id="cp" value="${esc(P.name)}" ${autoRow ? 'disabled' : ''} placeholder="${l.length ? '' : 'Tên ' + who.toLowerCase()}">`; const i = $('#cp', w); if (i) i.oninput = () => { P.name = i.value; P.id = null; }; }
    else if (P.name && (P.id || P.type === 'nv')) { const x = l.find(y => (P.id && y.id === P.id) || (!P.id && y.name === P.name)) || { name: P.name, sub: '' }; w.innerHTML = `<div class="custsel"><div><b>${esc(x.name)}</b><div class="mute small">${esc(x.sub || '')}${x.debt ? ` · nợ ${money(x.debt)}` : ''}</div></div><button class="x" id="cpx" type="button">×</button></div>`; $('#cpx', w).onclick = () => { P.id = null; P.name = ''; drawP(); }; }
    else { w.innerHTML = `<div class="srch">${icon('search')}<input id="cp" placeholder="Tìm ${PT[P.type].toLowerCase()} theo tên, mã, điện thoại"></div>`;
      picker($('#cp', w), { list: () => listOf(P.type), text: x => x.name, keys: x => x.sub, sub: x => esc(x.sub || ''), onPick: x => { P.id = x.id; P.name = x.name; drawP(); } }); }
    const dw = $('#cdw', sh); dw.hidden = !debtOpt();
    $('#cdl', sh).textContent = kind === 'thu' ? 'Trừ vào công nợ của khách (thu nợ)' : 'Trừ vào công nợ cửa hàng đang nợ NCC (trả nợ)';
  };
  $('#cpt', sh).onchange = e => { P.type = e.target.value; P.id = null; P.name = ''; drawP(); };
  drawP();
  $('#cok', sh).onclick = async e => {
    busy(e.target, true);
    const t = $('#ct', sh), tv = t && !t.disabled && t.value ? new Date(t.value).toISOString() : null;
    const base = { category: $('#cc', sh).value, partner_type: P.type, partner_id: P.id, partner_name: P.name || ($('#cp', sh) || {}).value || '', accounting: $('#cac', sh).checked, method: $('#cm', sh).value, note: $('#cn', sh).value };
    try {
      if (edit) { await rpc('bh_cash_update', { p: { id: row.id, ...base, created_at: tv && toLocalDT(row.created_at) !== t.value ? tv : null } }); closeModal(); toast('Đã lưu ' + row.code); after(); return; }
      const amount = parseMoney($('#ca', sh).value);
      if (debtOpt() && $('#cdebt', sh).checked) { const r = await rpc('bh_pay_debt', { p: { type: P.type, id: P.id, amount, method: base.method, note: base.note } }); closeModal(); toast('Đã lập ' + r.code + ' và trừ công nợ'); after(); return; }
      const r = await rpc('bh_cash_add', { p: { kind, amount, ...base, created_at: tv && Math.abs(new Date(tv) - Date.now()) > 120e3 ? tv : null } }); closeModal(); toast('Đã lập ' + r.code); after();
    } catch (er) { $('#cerr', sh).textContent = er.message; busy(e.target, false); }
  };
}
