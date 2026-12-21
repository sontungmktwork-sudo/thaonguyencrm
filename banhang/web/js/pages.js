// Tổng quan, Hóa đơn, Hàng hóa, Nhập hàng, Khách hàng, Nhà cung cấp, Sổ quỹ
import {
  S, sb, ok, rpc, $, $$, esc, money, qtyF, parseMoney, parseQty, can, isAdmin, METHODS, nameOf, toast, fail, openModal, closeModal, modalHead, confirmBox,
  table, picker, ensure, loadProducts, loadCats, loadCustomers, loadSuppliers, catName, dt, range, rangeBox, bindRange, startOf, endOf, shortD,
  barChart, hbars, exportXlsx, readXlsx, scanCode, printHtml, receiptHtml, busy, badge, stBadge, icon, match, moneyInputs, short
} from './core.js';

const head = (title, actions = '') => `<div class="phead"><h1>${title}</h1><div class="pact">${actions}</div></div>`;
const noPerm = m => { m.innerHTML = `<div class="page"><div class="card center-t"><h2>Bạn chưa có quyền xem mục này</h2><p class="mute">Hãy nhờ chủ cửa hàng cấp quyền trong Cài đặt → Nhân viên.</p></div></div>`; };

// ======================= TỔNG QUAN =======================
const D = { mode: 'd30' };
export async function renderDashboard(m) {
  if (!can('baocao')) {
    m.innerHTML = `<div class="page">${head('Xin chào, ' + esc(S.me.name))}<div class="card center-t hero"><p>Bắt đầu ca bán hàng của bạn.</p><a class="btn pri xl" href="#/banhang">${icon('cart')} Mở màn hình bán hàng</a></div></div>`;
    return;
  }
  m.innerHTML = `<div class="page">${head('Tổng quan', `<a class="btn pri" href="#/banhang">${icon('cart')} Bán hàng</a>`)}<div id="dash"><div class="center"><div class="spin"></div></div></div></div>`;
  let d;
  try { d = await rpc('bh_dashboard', { p_days: 30 }); } catch (e) { $('#dash').innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
  const t = d.today, y = d.yesterday, net = t.revenue - t.returns;
  const pct = y.revenue ? Math.round((net - y.revenue) / Math.abs(y.revenue) * 100) : null;
  $('#dash').innerHTML = `
    <div class="kpis">
      <div class="kpi main"><span>Doanh thu hôm nay</span><b>${money(net)}</b><small>${pct == null ? 'Hôm qua chưa có doanh thu' : `${pct >= 0 ? '▲' : '▼'} ${Math.abs(pct)}% so với hôm qua (${money(y.revenue)})`}</small></div>
      <div class="kpi"><span>Hóa đơn hôm nay</span><b>${t.count}</b><small>${t.customers} khách quen</small></div>
      <div class="kpi"><span>Trả hàng hôm nay</span><b>${money(t.returns)}</b><small>${t.returnCount} phiếu</small></div>
      ${d.gv ? `<div class="kpi"><span>Lợi nhuận gộp hôm nay</span><b>${money(t.profit)}</b><small>Doanh thu trừ giá vốn</small></div>` : ''}
      <div class="kpi"><span>Doanh thu tháng này</span><b>${money(d.month)}</b><small>Đã trừ trả hàng</small></div>
    </div>
    <div class="grid2">
      <div class="card span2"><div class="chead"><h2>Doanh thu thuần</h2><div class="chips" id="dmode">
        <button class="chip" data-m="h">Hôm nay theo giờ</button><button class="chip" data-m="d7">7 ngày</button><button class="chip" data-m="d30">30 ngày</button></div></div>
        <div id="dchart"></div><details class="tblv"><summary>Xem dạng bảng</summary><div id="dtbl"></div></details></div>
      <div class="card"><div class="chead"><h2>Top 10 hàng bán chạy</h2><span class="mute small">30 ngày, theo doanh thu</span></div>
        ${d.top.length ? hbars(d.top.map(x => ({ l: x.name, v: x.rev, sub: 'Đã bán ' + qtyF(x.qty) }))) : '<p class="mute">Chưa có dữ liệu bán hàng.</p>'}</div>
      <div class="card"><div class="chead"><h2>Hoạt động gần đây</h2><a class="small" href="#/hoadon">Xem hóa đơn ›</a></div>
        ${d.recent.length ? `<div class="acts">${d.recent.map(a => `<div class="act"><span class="dot ${a.k}"></span><div><b>${esc(nameOf(a.staff))}</b> ${a.k === 'ban' ? 'vừa bán đơn' : a.k === 'tra' ? 'nhận trả hàng' : 'nhập hàng'} <b>${money(a.total)}</b> <span class="mute">· ${esc(a.code)} · ${esc(a.who)}</span><div class="mute small">${dt(a.t)}</div></div></div>`).join('')}</div>` : '<p class="mute">Chưa có hoạt động.</p>'}</div>
      <div class="card"><div class="chead"><h2>Hàng sắp hết</h2><a class="small" href="#/hanghoa?f=low">Xem tất cả (${d.lowCount}) ›</a></div>
        ${d.low.length ? `<div class="mini">${d.low.map(p => `<div class="mrow"><span>${esc(p.name)}</span><b class="${p.stock <= 0 ? 'red' : 'amber'}">${qtyF(p.stock)} ${esc(p.unit)}</b></div>`).join('')}</div>` : '<p class="mute">Không có hàng dưới mức tồn tối thiểu.</p>'}</div>
      <div class="card"><div class="chead"><h2>Tiền & công nợ</h2></div><div class="mini">
        ${d.cash ? Object.entries(METHODS).map(([k, l]) => `<div class="mrow"><span>Quỹ ${l.toLowerCase()}</span><b>${money((d.cash || {})[k] || 0)}</b></div>`).join('') : ''}
        <div class="mrow"><span>Khách đang nợ</span><b class="amber">${money(d.receivable)}</b></div>
        <div class="mrow"><span>Nợ nhà cung cấp</span><b class="red">${money(d.payable)}</b></div></div></div>
    </div>`;
  const draw = () => {
    $$('#dmode .chip').forEach(b => b.classList.toggle('on', b.dataset.m === D.mode));
    let data;
    if (D.mode === 'h') data = d.hours.map(x => ({ l: x.h + 'h', full: `${x.h}:00 – ${x.h}:59`, v: x.rev, sub: x.cnt + ' hóa đơn' }));
    else data = d.days.slice(D.mode === 'd7' ? -7 : -30).map(x => ({ l: shortD(x.d), full: 'Ngày ' + shortD(x.d), v: x.rev, sub: x.cnt + ' hóa đơn' }));
    barChart($('#dchart'), data);
    const tb = table(data, [{ t: 'Thời gian', r: x => esc(x.full) }, { t: 'Hóa đơn', n: 1, r: x => esc(x.sub.split(' ')[0]) }, { t: 'Doanh thu thuần', n: 1, r: x => money(x.v) }]);
    $('#dtbl').innerHTML = tb.html;
  };
  $$('#dmode .chip').forEach(b => b.onclick = () => { D.mode = b.dataset.m; draw(); });
  draw();
  window.addEventListener('resize', onResize);
  function onResize() { if (!$('#dchart')) return window.removeEventListener('resize', onResize); clearTimeout(onResize.t); onResize.t = setTimeout(draw, 200); }
}

// ======================= HÓA ĐƠN =======================
const HV = { tab: 'hd', rk: 'today', from: range('today')[0], to: range('today')[1], q: '', st: 'all' };
export async function renderInvoices(m) {
  m.innerHTML = `<div class="page">${head('Giao dịch bán', `<a class="btn pri" href="#/banhang">${icon('cart')} Bán hàng</a>`)}
    <div class="tabs"><button class="tab${HV.tab === 'hd' ? ' on' : ''}" data-t="hd">Hóa đơn</button><button class="tab${HV.tab === 'th' ? ' on' : ''}" data-t="th">Trả hàng</button></div>
    <div class="filters">${rangeBox(HV)}<div class="srch">${icon('search')}<input id="hq" placeholder="Tìm mã, khách hàng" value="${esc(HV.q)}"></div>
      ${HV.tab === 'hd' ? `<select id="hst"><option value="all">Mọi trạng thái</option><option value="done"${HV.st === 'done' ? ' selected' : ''}>Hoàn thành</option><option value="cancelled"${HV.st === 'cancelled' ? ' selected' : ''}>Đã hủy</option><option value="debt"${HV.st === 'debt' ? ' selected' : ''}>Còn nợ</option></select>` : ''}
      <button class="btn" id="hx">${icon('download')} Xuất Excel</button></div>
    <div id="hlist"><div class="center"><div class="spin"></div></div></div></div>`;
  $$('.tab', m).forEach(b => b.onclick = () => { HV.tab = b.dataset.t; renderInvoices(m); });
  bindRange(m, HV, () => load());
  let rows = [];
  $('#hq').oninput = e => { HV.q = e.target.value; draw(); };
  const hs = $('#hst'); if (hs) hs.onchange = e => { HV.st = e.target.value; load(); };
  $('#hx').onclick = () => exportXlsx(HV.tab === 'hd' ? 'hoa-don' : 'tra-hang', filtered().map(r => HV.tab === 'hd'
    ? { 'Mã hóa đơn': r.code, 'Thời gian': dt(r.created_at), 'Khách hàng': r.customer_name, 'Tổng tiền hàng': r.subtotal, 'Giảm giá': r.discount, 'Khách cần trả': r.total, 'Khách đã trả': r.paid, 'Còn nợ': r.total - r.paid, 'Trả hàng': r.returned, 'Hình thức': METHODS[r.method], 'Người bán': nameOf(r.staff), 'Trạng thái': r.status === 'done' ? 'Hoàn thành' : 'Đã hủy', 'Ghi chú': r.note }
    : { 'Mã trả hàng': r.code, 'Thời gian': dt(r.created_at), 'Hóa đơn gốc': r.invoice_code, 'Khách hàng': r.customer_name, 'Giá trị trả': r.total, 'Đã hoàn tiền': r.refund, 'Người nhận': nameOf(r.staff) }));
  const filtered = () => rows.filter(r => match(HV.q, r.code, r.customer_name, r.invoice_code || ''));
  async function load() {
    $('#hlist').innerHTML = '<div class="center"><div class="spin"></div></div>';
    try {
      let q = sb.from(HV.tab === 'hd' ? 'bh_invoices' : 'bh_returns').select('*').gte('created_at', startOf(HV.from)).lt('created_at', endOf(HV.to)).order('created_at', { ascending: false }).limit(2000);
      if (HV.tab === 'hd' && HV.st === 'done') q = q.eq('status', 'done');
      if (HV.tab === 'hd' && HV.st === 'cancelled') q = q.eq('status', 'cancelled');
      rows = ok(await q);
      if (HV.tab === 'hd' && HV.st === 'debt') rows = rows.filter(r => r.status === 'done' && r.total > r.paid);
      draw();
    } catch (e) { $('#hlist').innerHTML = `<p class="err">${esc(e.message)}</p>`; }
  }
  function draw() {
    const list = filtered();
    let tb;
    if (HV.tab === 'hd') {
      const done = list.filter(r => r.status === 'done');
      tb = table(list, [
        { t: 'Mã hóa đơn', r: r => `<b>${esc(r.code)}</b>` }, { t: 'Thời gian', r: r => dt(r.created_at) }, { t: 'Khách hàng', r: r => esc(r.customer_name) },
        { t: 'Khách cần trả', n: 1, r: r => money(r.total) }, { t: 'Đã trả', n: 1, r: r => money(r.paid) + (r.total > r.paid && r.status === 'done' ? `<div class="red small">nợ ${money(r.total - r.paid)}</div>` : '') },
        { t: 'Người bán', r: r => esc(nameOf(r.staff)) }, { t: 'Trạng thái', r: r => stBadge(r.status) + (r.returned ? ' ' + badge('Có trả hàng', 'amber') : '') }
      ], { onRow: r => invoiceDetail(r.id, load), empty: 'Không có hóa đơn trong kỳ này', foot: ['Tổng', `${done.length} hóa đơn`, '', money(done.reduce((s, r) => s + r.total, 0)), money(done.reduce((s, r) => s + r.paid, 0)), '', ''] });
    } else {
      tb = table(list, [
        { t: 'Mã trả hàng', r: r => `<b>${esc(r.code)}</b>` }, { t: 'Thời gian', r: r => dt(r.created_at) }, { t: 'Hóa đơn gốc', r: r => esc(r.invoice_code) },
        { t: 'Khách hàng', r: r => esc(r.customer_name) }, { t: 'Giá trị trả', n: 1, r: r => money(r.total) }, { t: 'Hoàn tiền', n: 1, r: r => money(r.refund) }, { t: 'Người nhận', r: r => esc(nameOf(r.staff)) }
      ], { onRow: r => returnDetail(r), empty: 'Không có phiếu trả hàng', foot: ['Tổng', `${list.length} phiếu`, '', '', money(list.reduce((s, r) => s + r.total, 0)), money(list.reduce((s, r) => s + r.refund, 0)), ''] });
    }
    $('#hlist').innerHTML = `<div class="card flush">${tb.html}</div>`; tb.bind($('#hlist'));
  }
  load();
}
export async function invoiceDetail(id, after) {
  try {
    const inv = ok(await sb.from('bh_invoices').select('*').eq('id', id).single());
    const items = ok(await sb.from('bh_invoice_items').select('*').eq('invoice_id', id).order('id'));
    await ensure('c');
    const tb = table(items, [{ t: 'Hàng hóa', r: i => `${esc(i.name)}<div class="mute small">${esc(i.code || '')}</div>` }, { t: 'SL', n: 1, r: i => qtyF(i.qty) + (i.returned_qty ? `<div class="amber small">trả ${qtyF(i.returned_qty)}</div>` : '') },
      { t: 'Đơn giá', n: 1, r: i => money(i.price - i.discount) + (i.discount ? `<div class="mute small"><s>${money(i.price)}</s></div>` : '') }, { t: 'Thành tiền', n: 1, r: i => money((i.price - i.discount) * i.qty) }]);
    const sh = openModal(`${modalHead('Hóa đơn ' + esc(inv.code), dt(inv.created_at) + ' · ' + esc(nameOf(inv.staff)))}
      <div class="kv"><span>Khách hàng</span><b>${esc(inv.customer_name)}</b><span>Hình thức</span><b>${METHODS[inv.method] || ''}</b><span>Trạng thái</span><b>${stBadge(inv.status)}</b></div>
      ${tb.html}
      <div class="totals"><div><span>Tổng tiền hàng</span><b>${money(inv.subtotal)}</b></div>${inv.discount ? `<div><span>Giảm giá hóa đơn</span><b>-${money(inv.discount)}</b></div>` : ''}
        <div class="big"><span>Khách cần trả</span><b>${money(inv.total)}</b></div><div><span>Khách đã trả</span><b>${money(inv.paid)}</b></div>
        ${inv.total > inv.paid ? `<div class="red"><span>Còn nợ</span><b>${money(inv.total - inv.paid)}</b></div>` : ''}${inv.returned ? `<div class="amber"><span>Đã trả hàng</span><b>${money(inv.returned)}</b></div>` : ''}
        ${can('gia_von') ? `<div class="mute"><span>Lợi nhuận gộp</span><b>${money(inv.total - inv.cost_total)}</b></div>` : ''}</div>
      ${inv.note ? `<p class="note">${esc(inv.note)}</p>` : ''}
      <div class="mfoot"><button class="btn" id="iprint">${icon('print')} In lại</button>
        ${inv.status === 'done' && can('huy') ? `<button class="btn" id="iret">Trả hàng</button>${inv.returned ? '' : '<button class="btn danger" id="icancel">Hủy hóa đơn</button>'}` : ''}</div>`, { wide: true });
    $('#iprint', sh).onclick = () => { const cu = S.customers.find(x => x.id === inv.customer_id); printHtml(receiptHtml({ ...inv, customer_phone: cu ? cu.phone : '' }, items), { size: S.shop.paper || '80mm' }); };
    const c = $('#icancel', sh); if (c) c.onclick = async () => {
      if (!await confirmBox(`Hủy hóa đơn <b>${esc(inv.code)}</b>? Hàng sẽ được cộng lại vào kho, tiền thu và công nợ của hóa đơn này bị xóa.`, 'Hủy hóa đơn')) return;
      try { await rpc('bh_cancel_invoice', { p_id: inv.id }); closeModal(); toast('Đã hủy ' + inv.code); loadProducts(); loadCustomers(); after && after(); } catch (e) { fail(e); }
    };
    const rt = $('#iret', sh); if (rt) rt.onclick = () => { closeModal(); returnForm(inv, items, after); };
  } catch (e) { fail(e); }
}
function returnForm(inv, items, after) {
  const left = items.filter(i => i.qty - i.returned_qty > 0);
  if (!left.length) return toast('Hóa đơn đã trả hết hàng', true);
  const sh = openModal(`${modalHead('Trả hàng – ' + esc(inv.code), esc(inv.customer_name))}
    <div class="tw"><table class="dt"><thead><tr><th>Hàng hóa</th><th class="n">Đã mua</th><th class="n">SL trả</th><th class="n">Giá</th></tr></thead><tbody>
    ${left.map(i => `<tr><td>${esc(i.name)}</td><td class="n">${qtyF(i.qty - i.returned_qty)}</td><td class="n"><input class="rq sm" data-id="${i.id}" data-max="${i.qty - i.returned_qty}" data-p="${i.price - i.discount}" value="0" inputmode="decimal"></td><td class="n">${money(i.price - i.discount)}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="totals"><div class="big"><span>Giá trị hàng trả</span><b id="rtot">0</b></div></div>
    ${inv.customer_id ? `<label class="f"><span>Hoàn tiền cho khách</span><input class="money" id="rref" placeholder="Để trống = hoàn đủ"></label><p class="mute small">Phần không hoàn tiền sẽ trừ vào công nợ của khách.</p>` : ''}
    <label class="f"><span>Hoàn tiền bằng</span><select id="rm">${Object.entries(METHODS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
    <label class="f"><span>Lý do / ghi chú</span><input id="rn"></label><p class="err" id="rerr"></p>
    <div class="mfoot"><button class="btn" data-close>Thôi</button><button class="btn pri" id="rok">Xác nhận trả hàng</button></div>`, { wide: true });
  const ratio = inv.subtotal ? inv.total / inv.subtotal : 1;
  const upd = () => { const v = $$('.rq', sh).reduce((s, i) => s + Math.min(parseQty(i.value), +i.dataset.max) * +i.dataset.p, 0); $('#rtot', sh).textContent = money(v * ratio); };
  $$('.rq', sh).forEach(i => { i.oninput = upd; i.onfocus = () => i.select(); });
  $('#rok', sh).onclick = async e => {
    const its = $$('.rq', sh).map(i => ({ item_id: +i.dataset.id, qty: parseQty(i.value) })).filter(x => x.qty > 0);
    if (!its.length) { $('#rerr', sh).textContent = 'Nhập số lượng trả'; return; }
    const rf = $('#rref', sh); busy(e.target, true);
    try {
      const r = await rpc('bh_return', { p: { invoice_id: inv.id, items: its, refund: rf && rf.value.trim() !== '' ? parseMoney(rf.value) : null, method: $('#rm', sh).value, note: $('#rn', sh).value } });
      closeModal(); toast(`Đã trả hàng ${r.code}: ${money(r.total)} đ`); loadProducts(); loadCustomers(); after && after();
    } catch (er) { $('#rerr', sh).textContent = er.message; busy(e.target, false); }
  };
}
function returnDetail(r) {
  openModal(`${modalHead('Trả hàng ' + esc(r.code), dt(r.created_at) + ' · ' + esc(nameOf(r.staff)))}
    <div class="kv"><span>Hóa đơn gốc</span><b>${esc(r.invoice_code)}</b><span>Khách hàng</span><b>${esc(r.customer_name)}</b><span>Hoàn tiền</span><b>${money(r.refund)} (${METHODS[r.method] || ''})</b></div>
    ${table(r.items, [{ t: 'Hàng hóa', k: 'name' }, { t: 'SL', n: 1, r: i => qtyF(i.qty) }, { t: 'Giá', n: 1, r: i => money(i.price) }, { t: 'Thành tiền', n: 1, r: i => money(i.price * i.qty) }]).html}
    <div class="totals"><div class="big"><span>Giá trị trả</span><b>${money(r.total)}</b></div></div>${r.note ? `<p class="note">${esc(r.note)}</p>` : ''}`, { wide: true });
}

// ======================= HÀNG HÓA =======================
const HH = { tab: 'list', q: '', cat: '', f: 'all' };
export async function renderProducts(m, qs) {
  if (qs.get('f')) HH.f = qs.get('f');
  const tabs = [['list', 'Danh sách hàng'], ['cats', 'Nhóm hàng'], ['check', 'Kiểm kho']];
  m.innerHTML = `<div class="page">${head('Hàng hóa', HH.tab === 'list' && can('hang') ? `<button class="btn" id="pimp">${icon('upload')} Nhập Excel</button><button class="btn" id="pexp">${icon('download')} Xuất Excel</button><button class="btn pri" id="padd">+ Thêm hàng</button>` : HH.tab === 'list' ? `<button class="btn" id="pexp">${icon('download')} Xuất Excel</button>` : '')}
    <div class="tabs">${tabs.filter(t => t[0] === 'list' || can('hang')).map(([k, l]) => `<button class="tab${HH.tab === k ? ' on' : ''}" data-t="${k}">${l}</button>`).join('')}</div><div id="hbody"><div class="center"><div class="spin"></div></div></div></div>`;
  $$('.tab', m).forEach(b => b.onclick = () => { HH.tab = b.dataset.t; renderProducts(m, new URLSearchParams()); });
  await Promise.all([loadProducts(), loadCats()]);
  if (HH.tab === 'cats') return catsTab(m);
  if (HH.tab === 'check') return checkTab(m);
  const gv = can('gia_von'), body = $('#hbody');
  body.innerHTML = `<div class="filters"><div class="srch">${icon('search')}<input id="pq" placeholder="Tìm tên, mã hàng, mã vạch" value="${esc(HH.q)}"></div>
    <select id="pcat"><option value="">Mọi nhóm hàng</option>${S.cats.map(c => `<option value="${c.id}"${String(HH.cat) === String(c.id) ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
    <select id="pf">${[['all', 'Tất cả'], ['in', 'Còn hàng'], ['out', 'Hết hàng'], ['low', 'Dưới tồn tối thiểu'], ['off', 'Ngừng bán']].map(([k, l]) => `<option value="${k}"${HH.f === k ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="sumline" id="psum"></div><div class="card flush" id="plist"></div>`;
  const list = () => S.products.filter(p => (HH.f === 'off' ? !p.active : (HH.f === 'all' || p.active)) && (!HH.cat || String(p.category_id) === String(HH.cat)) && match(HH.q, p.name, p.code, p.barcode)
    && (HH.f !== 'in' || p.stock > 0) && (HH.f !== 'out' || (p.track_stock && p.stock <= 0)) && (HH.f !== 'low' || (p.track_stock && p.stock <= p.min_stock)));
  const draw = () => {
    const l = list();
    const tb = table(l, [
      { t: 'Mã hàng', r: p => `<b>${esc(p.code)}</b>${p.barcode ? `<div class="mute small">${esc(p.barcode)}</div>` : ''}` },
      { t: 'Tên hàng', r: p => esc(p.name) + (p.active ? '' : ' ' + badge('Ngừng bán')) }, { t: 'Nhóm', r: p => esc(catName(p.category_id)) },
      { t: 'Giá bán', n: 1, r: p => money(p.price) }, ...(gv ? [{ t: 'Giá vốn', n: 1, r: p => money(p.cost) }] : []),
      { t: 'Tồn kho', n: 1, r: p => p.track_stock ? `<span class="${p.stock <= 0 ? 'red' : p.stock <= p.min_stock ? 'amber' : ''}">${qtyF(p.stock)}</span> ${esc(p.unit)}` : '<span class="mute">—</span>' }
    ], { onRow: p => productForm(p, () => renderProducts(m, new URLSearchParams())), empty: S.products.length ? 'Không có hàng phù hợp' : 'Chưa có hàng hóa. Bấm “+ Thêm hàng” hoặc “Nhập Excel”.' });
    $('#plist').innerHTML = tb.html; tb.bind($('#plist'));
    const tq = l.filter(p => p.track_stock && p.stock > 0);
    $('#psum').innerHTML = `<span>${l.length} mặt hàng</span><span>Tồn: <b>${qtyF(tq.reduce((s, p) => s + +p.stock, 0))}</b></span>${gv ? `<span>Giá trị tồn (vốn): <b>${money(tq.reduce((s, p) => s + p.stock * p.cost, 0))}</b></span>` : ''}`;
  };
  $('#pq').oninput = e => { HH.q = e.target.value; draw(); };
  $('#pcat').onchange = e => { HH.cat = e.target.value; draw(); };
  $('#pf').onchange = e => { HH.f = e.target.value; draw(); };
  const a = $('#padd'); if (a) a.onclick = () => productForm(null, () => renderProducts(m, new URLSearchParams()));
  $('#pexp').onclick = () => exportXlsx('hang-hoa', list().map(p => ({ 'Mã hàng': p.code, 'Mã vạch': p.barcode, 'Tên hàng': p.name, 'Nhóm hàng': catName(p.category_id), 'Đơn vị': p.unit, 'Giá bán': p.price, ...(gv ? { 'Giá vốn': p.cost } : {}), 'Tồn kho': p.track_stock ? +p.stock : '', 'Tồn tối thiểu': +p.min_stock, 'Đang bán': p.active ? 'Có' : 'Không' })));
  const im = $('#pimp'); if (im) im.onclick = () => importProducts(() => renderProducts(m, new URLSearchParams()));
  draw();
}
async function catId(name) {
  name = String(name || '').trim(); if (!name) return null;
  let c = S.cats.find(x => x.name.toLowerCase() === name.toLowerCase());
  if (!c) { c = ok(await sb.from('bh_categories').insert({ name }).select().single()); S.cats.push(c); }
  return c.id;
}
function productForm(p, after) {
  const edit = can('hang'), gv = can('gia_von'), isNew = !p;
  p = p || { code: '', barcode: '', name: '', unit: '', price: 0, cost: 0, stock: 0, min_stock: 0, track_stock: true, active: true, note: '', category_id: null };
  const sh = openModal(`${modalHead(isNew ? 'Thêm hàng hóa' : esc(p.name), isNew ? '' : esc(p.code))}
    ${!isNew ? `<div class="tabs sm"><button class="tab on" data-t="info">Thông tin</button><button class="tab" data-t="moves">Thẻ kho</button></div>` : ''}
    <div id="pinfo"><form id="pform" class="fgrid">
      <label class="f"><span>Mã hàng</span><input name="code" value="${esc(p.code)}" placeholder="Tự tạo nếu để trống" ${edit ? '' : 'readonly'}></label>
      <label class="f"><span>Mã vạch</span><div class="row"><input name="barcode" class="grow" value="${esc(p.barcode)}" ${edit ? '' : 'readonly'}>${edit ? `<button type="button" class="btn icon" id="pbs" title="Quét">${icon('scan')}</button>` : ''}</div></label>
      <label class="f span2"><span>Tên hàng *</span><input name="name" value="${esc(p.name)}" required ${edit ? '' : 'readonly'}></label>
      <label class="f"><span>Nhóm hàng</span><input name="cat" list="catl" value="${esc(catName(p.category_id))}" placeholder="Chọn hoặc gõ nhóm mới" ${edit ? '' : 'readonly'}><datalist id="catl">${S.cats.map(c => `<option value="${esc(c.name)}">`).join('')}</datalist></label>
      <label class="f"><span>Đơn vị tính</span><input name="unit" value="${esc(p.unit)}" placeholder="cái, hộp, kg…" ${edit ? '' : 'readonly'}></label>
      <label class="f"><span>Giá bán</span><input name="price" class="money" value="${money(p.price)}" ${edit ? '' : 'readonly'}></label>
      ${gv ? `<label class="f"><span>Giá vốn</span><input name="cost" class="money" value="${money(p.cost)}" ${edit ? '' : 'readonly'}></label>` : ''}
      <label class="f"><span>${isNew ? 'Tồn kho ban đầu' : 'Tồn kho'}</span><input name="stock" value="${qtyF(p.stock)}" inputmode="decimal" ${isNew && edit ? '' : 'readonly'}>${isNew ? '' : '<small class="mute">Đổi tồn bằng Nhập hàng hoặc Kiểm kho</small>'}</label>
      <label class="f"><span>Tồn tối thiểu (báo sắp hết)</span><input name="min" value="${qtyF(p.min_stock)}" inputmode="decimal" ${edit ? '' : 'readonly'}></label>
      <label class="chk span2"><input type="checkbox" name="track" ${p.track_stock ? 'checked' : ''} ${edit ? '' : 'disabled'}> Theo dõi tồn kho (bỏ chọn với dịch vụ)</label>
      <label class="chk span2"><input type="checkbox" name="active" ${p.active ? 'checked' : ''} ${edit ? '' : 'disabled'}> Đang bán</label>
      <label class="f span2"><span>Ghi chú</span><input name="note" value="${esc(p.note)}" ${edit ? '' : 'readonly'}></label>
      ${gv && !isNew ? `<p class="mute small span2">Lãi mỗi ${esc(p.unit || 'món')}: <b>${money(p.price - p.cost)}</b>${p.price ? ` (${Math.round((p.price - p.cost) / p.price * 100)}%)` : ''}</p>` : ''}
      <p class="err span2" id="perr"></p></form>
      ${edit ? `<div class="mfoot">${!isNew && isAdmin() ? '<button class="btn danger ghost" id="pdel">Xóa</button>' : ''}<button class="btn" data-close>Thôi</button><button class="btn pri" id="psave">Lưu</button></div>` : ''}</div>
    <div id="pmoves" hidden></div>`, { wide: true });
  $$('.tabs .tab', sh).forEach(b => b.onclick = async () => {
    $$('.tabs .tab', sh).forEach(x => x.classList.toggle('on', x === b));
    $('#pinfo', sh).hidden = b.dataset.t !== 'info'; $('#pmoves', sh).hidden = b.dataset.t !== 'moves';
    if (b.dataset.t === 'moves') {
      $('#pmoves', sh).innerHTML = '<div class="center"><div class="spin"></div></div>';
      const mv = ok(await sb.from('bh_moves').select('*').eq('product_id', p.id).order('created_at', { ascending: false }).limit(300));
      const K = { khoi_tao: 'Tồn ban đầu', ban: 'Bán hàng', huy_ban: 'Hủy hóa đơn', tra: 'Khách trả hàng', nhap: 'Nhập hàng', huy_nhap: 'Hủy phiếu nhập', kiem: 'Kiểm kho' };
      $('#pmoves', sh).innerHTML = table(mv, [{ t: 'Thời gian', r: x => dt(x.created_at) }, { t: 'Loại', r: x => esc(K[x.kind] || x.kind) + (x.ref ? `<div class="mute small">${esc(x.ref)}</div>` : '') },
        { t: 'Thay đổi', n: 1, r: x => `<span class="${x.change < 0 ? 'red' : 'green'}">${x.change > 0 ? '+' : ''}${qtyF(x.change)}</span>` }, { t: 'Tồn sau', n: 1, r: x => qtyF(x.after) }, { t: 'Người làm', r: x => esc(nameOf(x.staff)) }], { empty: 'Chưa có biến động kho' }).html;
    }
  });
  const bs = $('#pbs', sh); if (bs) bs.onclick = async () => { const c = await scanCode(); if (c) $('[name=barcode]', sh).value = c; };
  const del = $('#pdel', sh); if (del) del.onclick = async () => {
    if (!await confirmBox(`Xóa hàng <b>${esc(p.name)}</b>? Hóa đơn cũ vẫn giữ tên hàng. Nếu chỉ muốn tạm ngừng, hãy bỏ chọn “Đang bán”.`, 'Xóa hàng')) return;
    try { ok(await sb.from('bh_products').delete().eq('id', p.id)); closeModal(); toast('Đã xóa'); after(); } catch (e) { fail(e); }
  };
  const sv = $('#psave', sh); if (sv) sv.onclick = async () => {
    const f = $('#pform', sh), g = n => f.elements[n] ? f.elements[n].value : undefined;
    if (!g('name').trim()) { $('#perr', sh).textContent = 'Nhập tên hàng'; return; }
    busy(sv, true);
    try {
      const row = { code: g('code').trim().toUpperCase(), barcode: g('barcode').trim(), name: g('name').trim(), unit: g('unit').trim(), price: parseMoney(g('price')), min_stock: parseQty(g('min')), track_stock: f.elements.track.checked, active: f.elements.active.checked, note: g('note').trim(), category_id: await catId(g('cat')) };
      if (gv) row.cost = parseMoney(g('cost'));
      if (row.barcode && S.products.some(x => x.barcode === row.barcode && x.id !== p.id)) throw new Error('Mã vạch này đã dùng cho hàng khác');
      if (isNew) { row.stock = parseQty(g('stock')); if (!row.code) delete row.code; ok(await sb.from('bh_products').insert(row)); }
      else { if (!row.code) delete row.code; ok(await sb.from('bh_products').update(row).eq('id', p.id)); }
      closeModal(); toast('Đã lưu ' + row.name); after();
    } catch (e) { $('#perr', sh).textContent = e.message; busy(sv, false); }
  };
}
function importProducts(after) {
  const sh = openModal(`${modalHead('Nhập hàng hóa từ Excel')}
    <p>File Excel có các cột: <b>Mã hàng</b>, <b>Tên hàng</b>, Mã vạch, Nhóm hàng, Đơn vị, <b>Giá bán</b>, Giá vốn, Tồn kho, Tồn tối thiểu.</p>
    <p class="mute small">Hàng trùng <b>mã hàng</b> sẽ được cập nhật tên, giá, nhóm… (tồn kho của hàng đã có không đổi – hãy dùng Kiểm kho). Hàng mới được thêm kèm tồn kho ban đầu.</p>
    <button class="btn" id="itpl">${icon('download')} Tải file mẫu</button>
    <label class="drop"><input type="file" id="ifile" accept=".xlsx,.xls,.csv"><span>Bấm để chọn file Excel</span></label><div id="ires"></div>`);
  $('#itpl', sh).onclick = () => exportXlsx('mau-hang-hoa', [{ 'Mã hàng': 'SP001', 'Tên hàng': 'Trà sữa trân châu', 'Mã vạch': '8930000000001', 'Nhóm hàng': 'Đồ uống', 'Đơn vị': 'ly', 'Giá bán': 30000, 'Giá vốn': 12000, 'Tồn kho': 50, 'Tồn tối thiểu': 10 }]);
  $('#ifile', sh).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    const res = $('#ires', sh); res.innerHTML = '<div class="center"><div class="spin"></div></div>';
    try {
      const rows = await readXlsx(f);
      const pick = (r, ...ks) => { for (const k of ks) { const key = Object.keys(r).find(x => x.trim().toLowerCase() === k); if (key !== undefined && r[key] !== '') return r[key]; } return ''; };
      let add = 0, upd = 0, bad = 0;
      const byCode = new Map(S.products.map(p => [p.code, p]));
      const ins = [];
      for (const r of rows) {
        const name = String(pick(r, 'tên hàng', 'ten hang', 'tên', 'name')).trim(); if (!name) { bad++; continue; }
        const code = String(pick(r, 'mã hàng', 'ma hang', 'mã', 'code')).trim().toUpperCase();
        const row = { name, barcode: String(pick(r, 'mã vạch', 'ma vach', 'barcode')).trim(), unit: String(pick(r, 'đơn vị', 'don vi', 'đơn vị tính')).trim(),
          price: parseMoney(pick(r, 'giá bán', 'gia ban', 'giá')), category_id: await catId(pick(r, 'nhóm hàng', 'nhom hang', 'nhóm')), min_stock: parseQty(pick(r, 'tồn tối thiểu', 'ton toi thieu')) };
        const cost = pick(r, 'giá vốn', 'gia von'); if (cost !== '') row.cost = parseMoney(cost);
        if (code && byCode.has(code)) { ok(await sb.from('bh_products').update(row).eq('id', byCode.get(code).id)); upd++; }
        else { if (code) row.code = code; row.stock = parseQty(pick(r, 'tồn kho', 'ton kho', 'tồn')); ins.push(row); }
      }
      for (let i = 0; i < ins.length; i += 200) { ok(await sb.from('bh_products').insert(ins.slice(i, i + 200))); add += Math.min(200, ins.length - i); }
      res.innerHTML = `<p class="okmsg">Xong: thêm mới <b>${add}</b>, cập nhật <b>${upd}</b>${bad ? `, bỏ qua ${bad} dòng thiếu tên` : ''}.</p>`;
      after();
    } catch (er) { res.innerHTML = `<p class="err">${esc(er.message)}</p>`; }
  };
}
function catsTab(m) {
  const b = $('#hbody');
  const cnt = id => S.products.filter(p => p.category_id === id).length;
  b.innerHTML = `<div class="card"><form class="row" id="cform"><input id="cname" class="grow" placeholder="Tên nhóm hàng mới"><button class="btn pri">+ Thêm nhóm</button></form></div>
    <div class="card flush">${table(S.cats, [{ t: 'Nhóm hàng', r: c => `<b>${esc(c.name)}</b>` }, { t: 'Số mặt hàng', n: 1, r: c => cnt(c.id) }, { t: '', n: 1, r: c => `<button class="lnk" data-ren="${c.id}">Đổi tên</button> · <button class="lnk red" data-del="${c.id}">Xóa</button>` }], { empty: 'Chưa có nhóm hàng' }).html}</div>`;
  $('#cform').onsubmit = async e => { e.preventDefault(); const n = $('#cname').value.trim(); if (!n) return; try { ok(await sb.from('bh_categories').insert({ name: n })); renderProducts(m, new URLSearchParams()); } catch (er) { fail(er); } };
  $$('[data-ren]', b).forEach(x => x.onclick = async () => { const c = S.cats.find(y => y.id === +x.dataset.ren); const n = prompt('Tên mới', c.name); if (!n || !n.trim()) return; try { ok(await sb.from('bh_categories').update({ name: n.trim() }).eq('id', c.id)); renderProducts(m, new URLSearchParams()); } catch (er) { fail(er); } });
  $$('[data-del]', b).forEach(x => x.onclick = async () => { const c = S.cats.find(y => y.id === +x.dataset.del); if (!await confirmBox(`Xóa nhóm <b>${esc(c.name)}</b>? Hàng trong nhóm vẫn còn, chỉ không thuộc nhóm nào.`, 'Xóa nhóm')) return; try { ok(await sb.from('bh_categories').delete().eq('id', c.id)); renderProducts(m, new URLSearchParams()); } catch (er) { fail(er); } });
}
async function checkTab(m) {
  const b = $('#hbody');
  const checks = ok(await sb.from('bh_checks').select('*').order('created_at', { ascending: false }).limit(100));
  b.innerHTML = `<div class="card"><div class="chead"><h2>Phiếu kiểm kho mới</h2><div class="pact"><button class="btn" id="kall">Đưa tất cả hàng vào</button></div></div>
    <p class="mute small">Đếm hàng thực tế trên kệ rồi nhập vào cột “Thực tế”. Bấm Hoàn thành, tồn kho sẽ được sửa đúng theo số thực tế.</p>
    <div class="srch">${icon('search')}<input id="kq" placeholder="Tìm hàng để thêm vào phiếu kiểm"></div><div id="klist"></div>
    <label class="f"><span>Ghi chú</span><input id="knote"></label><div class="mfoot"><button class="btn pri" id="kdone" disabled>Hoàn thành kiểm kho</button></div></div>
    <div class="card flush"><div class="chead pad"><h2>Lịch sử kiểm kho</h2></div>${table(checks, [{ t: 'Mã phiếu', r: c => `<b>${esc(c.code)}</b>` }, { t: 'Thời gian', r: c => dt(c.created_at) }, { t: 'Số mặt hàng', n: 1, r: c => c.items.length }, { t: 'Lệch SL', n: 1, r: c => qtyF(c.diff_qty) }, ...(can('gia_von') ? [{ t: 'Giá trị lệch', n: 1, r: c => money(c.diff_value) }] : []), { t: 'Người kiểm', r: c => esc(nameOf(c.staff)) }],
      { empty: 'Chưa có phiếu kiểm kho', onRow: c => openModal(`${modalHead('Phiếu kiểm ' + esc(c.code), dt(c.created_at))}${table(c.items, [{ t: 'Hàng', k: 'name' }, { t: 'Tồn hệ thống', n: 1, r: i => qtyF(i.before) }, { t: 'Thực tế', n: 1, r: i => qtyF(i.actual) }, { t: 'Lệch', n: 1, r: i => `<span class="${i.diff < 0 ? 'red' : i.diff > 0 ? 'green' : ''}">${qtyF(i.diff)}</span>` }]).html}${c.note ? `<p class="note">${esc(c.note)}</p>` : ''}`, { wide: true }) }).html}</div>`;
  const tbl = $$('.card.flush tbody tr[data-i]', b); // gắn sự kiện lịch sử
  const hist = table(checks, [{ t: '' }], { onRow: c => openModal(`${modalHead('Phiếu kiểm ' + esc(c.code), dt(c.created_at))}${table(c.items, [{ t: 'Hàng', k: 'name' }, { t: 'Tồn hệ thống', n: 1, r: i => qtyF(i.before) }, { t: 'Thực tế', n: 1, r: i => qtyF(i.actual) }, { t: 'Lệch', n: 1, r: i => `<span class="${i.diff < 0 ? 'red' : i.diff > 0 ? 'green' : ''}">${qtyF(i.diff)}</span>` }]).html}${c.note ? `<p class="note">${esc(c.note)}</p>` : ''}`, { wide: true }) });
  hist.bind($$('.card.flush', b)[0]); void tbl;
  const K = [];
  const draw = () => {
    $('#klist').innerHTML = K.length ? `<div class="tw"><table class="dt"><thead><tr><th>Hàng hóa</th><th class="n">Tồn hệ thống</th><th class="n">Thực tế</th><th class="n">Lệch</th><th></th></tr></thead><tbody>
      ${K.map((k, i) => `<tr><td>${esc(k.p.name)}<div class="mute small">${esc(k.p.code)}</div></td><td class="n">${qtyF(k.p.stock)}</td><td class="n"><input class="ka sm" data-i="${i}" value="${k.a == null ? '' : qtyF(k.a)}" inputmode="decimal" placeholder="?"></td><td class="n kd">${k.a == null ? '' : qtyF(k.a - k.p.stock)}</td><td><button class="cx" data-x="${i}">×</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="mute">Chưa có hàng trong phiếu.</p>';
    $$('.ka', b).forEach(i => { i.onfocus = () => i.select(); i.oninput = () => { const k = K[+i.dataset.i]; k.a = i.value.trim() === '' ? null : parseQty(i.value); i.closest('tr').querySelector('.kd').textContent = k.a == null ? '' : qtyF(k.a - k.p.stock); $('#kdone').disabled = !K.some(x => x.a != null); }; i.onkeydown = e => { if (e.key === 'Enter') { const n = $$('.ka', b)[+i.dataset.i + 1]; if (n) n.focus(); else $('#kq').focus(); } }; });
    $$('[data-x]', b).forEach(x => x.onclick = () => { K.splice(+x.dataset.x, 1); draw(); });
    $('#kdone').disabled = !K.some(x => x.a != null);
  };
  const addP = p => { if (!p.track_stock) return toast('Hàng này không theo dõi tồn kho', true); if (!K.find(k => k.p.id === p.id)) K.push({ p, a: null }); draw(); setTimeout(() => { const l = $$('.ka', b); const el = l[K.findIndex(k => k.p.id === p.id)]; if (el) el.focus(); }, 0); };
  picker($('#kq'), { list: () => S.products.filter(p => p.track_stock), text: p => p.name, keys: p => p.code + ' ' + p.barcode, sub: p => esc(p.code) + ' · tồn ' + qtyF(p.stock), openOnFocus: false,
    onEnter: v => { const p = S.products.find(x => x.barcode === v || x.code === v.toUpperCase()); if (p) { addP(p); $('#kq').value = ''; return true; } return false; }, onPick: p => { addP(p); $('#kq').value = ''; } });
  $('#kall').onclick = () => { S.products.filter(p => p.track_stock && p.active).forEach(p => { if (!K.find(k => k.p.id === p.id)) K.push({ p, a: null }); }); draw(); };
  $('#kdone').onclick = async e => {
    const items = K.filter(k => k.a != null).map(k => ({ product_id: k.p.id, actual: k.a }));
    if (!await confirmBox(`Cập nhật tồn kho cho <b>${items.length}</b> mặt hàng theo số thực tế?`, 'Hoàn thành', false)) return;
    busy(e.target, true);
    try { const r = await rpc('bh_stock_check', { p: { items, note: $('#knote').value } }); toast(`Đã kiểm kho ${r.code}`); renderProducts(m, new URLSearchParams()); } catch (er) { fail(er); busy(e.target, false); }
  };
  draw();
}

// ======================= NHẬP HÀNG =======================
const NH = { rk: 'month', from: range('month')[0], to: range('month')[1], q: '' };
export async function renderPurchases(m) {
  if (!can('nhap')) return noPerm(m);
  m.innerHTML = `<div class="page">${head('Nhập hàng', `<button class="btn pri" id="nnew">+ Tạo phiếu nhập</button>`)}
    <div class="filters">${rangeBox(NH)}<div class="srch">${icon('search')}<input id="nq" placeholder="Tìm mã phiếu, nhà cung cấp" value="${esc(NH.q)}"></div></div><div id="nlist"></div></div>`;
  $('#nnew').onclick = () => purchaseForm(m);
  bindRange(m, NH, load);
  let rows = [];
  $('#nq').oninput = e => { NH.q = e.target.value; draw(); };
  async function load() { rows = ok(await sb.from('bh_purchases').select('*').gte('created_at', startOf(NH.from)).lt('created_at', endOf(NH.to)).order('created_at', { ascending: false }).limit(1000)); draw(); }
  function draw() {
    const l = rows.filter(r => match(NH.q, r.code, r.supplier_name)), done = l.filter(r => r.status === 'done');
    const tb = table(l, [{ t: 'Mã phiếu', r: r => `<b>${esc(r.code)}</b>` }, { t: 'Thời gian', r: r => dt(r.created_at) }, { t: 'Nhà cung cấp', r: r => esc(r.supplier_name) },
      { t: 'Tổng tiền', n: 1, r: r => money(r.total) }, { t: 'Đã trả', n: 1, r: r => money(r.paid) + (r.total > r.paid && r.status === 'done' ? `<div class="red small">nợ ${money(r.total - r.paid)}</div>` : '') }, { t: 'Người nhập', r: r => esc(nameOf(r.staff)) }, { t: 'Trạng thái', r: r => stBadge(r.status) }],
    { onRow: r => purchaseDetail(r, load), empty: 'Chưa có phiếu nhập trong kỳ', foot: ['Tổng', `${done.length} phiếu`, '', money(done.reduce((s, r) => s + r.total, 0)), money(done.reduce((s, r) => s + r.paid, 0)), '', ''] });
    $('#nlist').innerHTML = `<div class="card flush">${tb.html}</div>`; tb.bind($('#nlist'));
  }
  load().catch(fail);
}
async function purchaseDetail(r, after) {
  const items = ok(await sb.from('bh_purchase_items').select('*').eq('purchase_id', r.id).order('id'));
  const sh = openModal(`${modalHead('Phiếu nhập ' + esc(r.code), dt(r.created_at) + ' · ' + esc(nameOf(r.staff)))}
    <div class="kv"><span>Nhà cung cấp</span><b>${esc(r.supplier_name)}</b><span>Trạng thái</span><b>${stBadge(r.status)}</b></div>
    ${table(items, [{ t: 'Hàng hóa', r: i => esc(i.name) + `<div class="mute small">${esc(i.code || '')}</div>` }, { t: 'SL', n: 1, r: i => qtyF(i.qty) }, { t: 'Giá nhập', n: 1, r: i => money(i.cost) }, { t: 'Thành tiền', n: 1, r: i => money(i.cost * i.qty) }]).html}
    <div class="totals"><div><span>Tổng tiền hàng</span><b>${money(r.subtotal)}</b></div>${r.discount ? `<div><span>Giảm giá</span><b>-${money(r.discount)}</b></div>` : ''}<div class="big"><span>Cần trả NCC</span><b>${money(r.total)}</b></div><div><span>Đã trả</span><b>${money(r.paid)}</b></div>${r.total > r.paid ? `<div class="red"><span>Còn nợ</span><b>${money(r.total - r.paid)}</b></div>` : ''}</div>
    ${r.note ? `<p class="note">${esc(r.note)}</p>` : ''}
    ${r.status === 'done' ? '<div class="mfoot"><button class="btn danger" id="ncancel">Hủy phiếu nhập</button></div>' : ''}`, { wide: true });
  const c = $('#ncancel', sh); if (c) c.onclick = async () => {
    if (!await confirmBox(`Hủy phiếu <b>${esc(r.code)}</b>? Tồn kho sẽ bị trừ lại, tiền chi và công nợ của phiếu bị xóa.`, 'Hủy phiếu')) return;
    try { await rpc('bh_cancel_purchase', { p_id: r.id }); closeModal(); toast('Đã hủy ' + r.code); loadProducts(); loadSuppliers(); after(); } catch (e) { fail(e); }
  };
}
async function purchaseForm(m) {
  await ensure('p', 's');
  const N = { items: [], sup: null, discount: 0, paid: null, method: 'tien_mat' };
  m.innerHTML = `<div class="page">${head('<a href="#/nhaphang" class="back">‹</a> Tạo phiếu nhập hàng')}
    <div class="grid2 wide-l"><div class="card"><div class="srch">${icon('search')}<input id="niq" placeholder="Tìm hàng để nhập (tên, mã, mã vạch)"></div><div id="nitems"></div></div>
    <div class="card"><label class="f"><span>Nhà cung cấp</span><div id="nsup"></div></label><div id="nsum"></div></div></div></div>`;
  const total = () => { const sub = N.items.reduce((s, i) => s + Math.round(i.cost * i.qty), 0); const d = Math.min(N.discount, sub); return { sub, d, tot: sub - d, paid: N.paid == null ? sub - d : Math.min(N.paid, sub - d) }; };
  const drawItems = () => {
    $('#nitems').innerHTML = N.items.length ? `<div class="tw"><table class="dt"><thead><tr><th>Hàng hóa</th><th class="n">Số lượng</th><th class="n">Giá nhập</th><th class="n">Thành tiền</th><th></th></tr></thead><tbody>
      ${N.items.map((i, k) => `<tr><td>${esc(i.p.name)}<div class="mute small">${esc(i.p.code)} · tồn ${qtyF(i.p.stock)}</div></td><td class="n"><input class="nq sm" data-k="${k}" value="${qtyF(i.qty)}" inputmode="decimal"></td><td class="n"><input class="nc sm money" data-k="${k}" value="${money(i.cost)}"></td><td class="n">${money(i.cost * i.qty)}</td><td><button class="cx" data-x="${k}">×</button></td></tr>`).join('')}</tbody></table></div>`
      : '<div class="cempty"><p class="mute">Tìm và chọn hàng cần nhập ở ô trên.</p><p class="mute small">Hàng chưa có? Thêm ở mục Hàng hóa trước.</p></div>';
    moneyInputs($('#nitems'));
    $$('.nq').forEach(i => { i.onfocus = () => i.select(); i.onchange = () => { N.items[+i.dataset.k].qty = Math.max(0, parseQty(i.value)) || 1; drawItems(); drawSum(); }; });
    $$('.nc').forEach(i => i.onchange = () => { N.items[+i.dataset.k].cost = parseMoney(i.value); drawItems(); drawSum(); });
    $$('#nitems [data-x]').forEach(x => x.onclick = () => { N.items.splice(+x.dataset.x, 1); drawItems(); drawSum(); });
  };
  const drawSum = () => {
    const t = total(), s = N.sup ? S.suppliers.find(x => x.id === N.sup) : null;
    $('#nsup').innerHTML = s ? `<div class="custsel"><div><b>${esc(s.name)}</b><div class="mute small">${esc(s.phone || s.code)}${s.debt ? ` · đang nợ ${money(s.debt)}` : ''}</div></div><button class="x" id="nsx">×</button></div>` : `<div class="row"><div class="srch grow">${icon('search')}<input id="nsq" placeholder="Tìm nhà cung cấp"></div><button class="btn icon" id="nsadd" title="Thêm NCC">+</button></div>`;
    if (s) $('#nsx').onclick = () => { N.sup = null; drawSum(); };
    else {
      picker($('#nsq'), { list: () => S.suppliers, text: x => x.name, keys: x => x.phone + ' ' + x.code, sub: x => esc(x.phone || x.code), extra: '+ Thêm nhà cung cấp mới', onExtra: v => partnerForm('ncc', { name: v }, r => { N.sup = r.id; drawSum(); }), onPick: x => { N.sup = x.id; drawSum(); } });
      $('#nsadd').onclick = () => partnerForm('ncc', null, r => { N.sup = r.id; drawSum(); });
    }
    $('#nsum').innerHTML = `<div class="sumrow"><span>Tổng tiền hàng</span><b>${money(t.sub)}</b></div>
      <div class="sumrow"><span>Giảm giá</span><input class="money" id="nd" value="${N.discount ? money(N.discount) : ''}" placeholder="0"></div>
      <div class="sumrow big"><span>Cần trả nhà cung cấp</span><b class="pri-t">${money(t.tot)}</b></div>
      <div class="sumrow"><span>Tiền trả NCC</span><input class="money paid" id="np" value="${money(t.paid)}"></div>
      <div class="meth">${Object.entries(METHODS).map(([k, l]) => `<button class="chip${N.method === k ? ' on' : ''}" data-m="${k}">${l}</button>`).join('')}</div>
      ${t.tot > t.paid ? `<div class="sumrow red"><span>Tính vào công nợ NCC</span><b>${money(t.tot - t.paid)}</b></div>` : ''}
      <label class="f"><span>Ghi chú</span><input id="nnote"></label><p class="err" id="nerr"></p>
      <button class="btn pri xl" id="nok"${N.items.length ? '' : ' disabled'}>Hoàn thành nhập hàng</button>`;
    moneyInputs($('#nsum'));
    $('#nd').onchange = e => { N.discount = parseMoney(e.target.value); N.paid = null; drawSum(); };
    $('#np').onchange = e => { N.paid = parseMoney(e.target.value); drawSum(); };
    $$('#nsum .meth .chip').forEach(b => b.onclick = () => { N.method = b.dataset.m; drawSum(); });
    $('#nok').onclick = async e => {
      if (t.paid < t.tot && !N.sup) { $('#nerr').textContent = 'Chọn nhà cung cấp để ghi nợ phần chưa trả'; return; }
      busy(e.target, true);
      try {
        const r = await rpc('bh_purchase', { p: { supplier_id: N.sup, items: N.items.map(i => ({ product_id: i.p.id, qty: i.qty, cost: i.cost })), discount: N.discount, paid: t.paid, method: N.method, note: $('#nnote').value } });
        toast(`Đã nhập hàng ${r.code}`); loadProducts(); loadSuppliers(); location.hash = '#/nhaphang';
      } catch (er) { $('#nerr').textContent = er.message; busy(e.target, false); }
    };
  };
  const addP = p => { const it = N.items.find(i => i.p.id === p.id); if (it) it.qty++; else N.items.push({ p, qty: 1, cost: p.cost }); drawItems(); drawSum(); };
  picker($('#niq'), { list: () => S.products, text: p => p.name, keys: p => p.code + ' ' + p.barcode, sub: p => esc(p.code) + ' · tồn ' + qtyF(p.stock) + (can('gia_von') ? ' · vốn ' + money(p.cost) : ''), openOnFocus: false,
    onEnter: v => { const p = S.products.find(x => x.barcode === v || x.code === v.toUpperCase()); if (p) { addP(p); $('#niq').value = ''; return true; } return false; }, onPick: p => { addP(p); $('#niq').value = ''; } });
  drawItems(); drawSum();
}

// ======================= KHÁCH HÀNG & NHÀ CUNG CẤP =======================
const PV = { kh: { q: '', f: 'all' }, ncc: { q: '', f: 'all' } };
export async function renderPartners(m, type) {
  if (type === 'ncc' && !can('nhap') && !can('khach')) return noPerm(m);
  const isK = type === 'kh', st = PV[type], label = isK ? 'Khách hàng' : 'Nhà cung cấp';
  const canEdit = isK ? can('khach') : (can('nhap') || can('khach'));
  m.innerHTML = `<div class="page">${head(label, `<button class="btn" id="cexp">${icon('download')} Xuất Excel</button>${canEdit ? `<button class="btn" id="cimp">${icon('upload')} Nhập Excel</button><button class="btn pri" id="cadd">+ Thêm ${label.toLowerCase()}</button>` : ''}`)}
    <div class="filters"><div class="srch">${icon('search')}<input id="cq" placeholder="Tìm tên, số điện thoại, mã" value="${esc(st.q)}"></div>
    <select id="cf"><option value="all">Tất cả</option><option value="debt"${st.f === 'debt' ? ' selected' : ''}>${isK ? 'Đang nợ cửa hàng' : 'Cửa hàng đang nợ'}</option></select></div>
    <div class="sumline" id="csum"></div><div class="card flush" id="clist"><div class="center"><div class="spin"></div></div></div></div>`;
  const rows = isK ? await loadCustomers() : await loadSuppliers();
  const list = () => rows.filter(r => match(st.q, r.name, r.phone, r.code) && (st.f !== 'debt' || r.debt > 0));
  const draw = () => {
    const l = list();
    const tb = table(l, [{ t: 'Mã', r: r => `<b>${esc(r.code)}</b>` }, { t: 'Tên', r: r => esc(r.name) }, { t: 'Điện thoại', r: r => esc(r.phone) },
      { t: isK ? 'Đang nợ' : 'Cửa hàng nợ', n: 1, r: r => `<span class="${r.debt > 0 ? 'red' : ''}">${money(r.debt)}</span>` }, { t: isK ? 'Tổng mua' : 'Tổng nhập', n: 1, r: r => money(isK ? r.total_spent : r.total_bought) }],
    { onRow: r => partnerDetail(type, r, () => renderPartners(m, type)), empty: rows.length ? 'Không tìm thấy' : `Chưa có ${label.toLowerCase()}` });
    $('#clist').innerHTML = tb.html; tb.bind($('#clist'));
    $('#csum').innerHTML = `<span>${l.length} ${label.toLowerCase()}</span><span>Tổng nợ: <b class="red">${money(l.reduce((s, r) => s + Math.max(0, r.debt), 0))}</b></span>`;
  };
  $('#cq').oninput = e => { st.q = e.target.value; draw(); };
  $('#cf').onchange = e => { st.f = e.target.value; draw(); };
  const a = $('#cadd'); if (a) a.onclick = () => partnerForm(type, null, () => renderPartners(m, type));
  $('#cexp').onclick = () => exportXlsx(isK ? 'khach-hang' : 'nha-cung-cap', list().map(r => ({ 'Mã': r.code, 'Tên': r.name, 'Điện thoại': r.phone, 'Địa chỉ': r.address, 'Công nợ': r.debt, [isK ? 'Tổng mua' : 'Tổng nhập']: isK ? r.total_spent : r.total_bought, 'Ghi chú': r.note })));
  const im = $('#cimp'); if (im) im.onclick = () => importPartners(type, () => renderPartners(m, type));
  draw();
}
function partnerForm(type, r, after) {
  const isK = type === 'kh', isNew = !r || !r.id, tbl = isK ? 'bh_customers' : 'bh_suppliers';
  r = r || {};
  const sh = openModal(`${modalHead(isNew ? (isK ? 'Thêm khách hàng' : 'Thêm nhà cung cấp') : 'Sửa ' + esc(r.name))}
    <form class="fgrid" id="cform"><label class="f"><span>Mã</span><input name="code" value="${esc(r.code || '')}" placeholder="Tự tạo nếu để trống"></label>
    <label class="f"><span>Tên *</span><input name="name" value="${esc(r.name || '')}" required></label>
    <label class="f"><span>Điện thoại</span><input name="phone" inputmode="tel" value="${esc(r.phone || '')}"></label>
    <label class="f"><span>Địa chỉ</span><input name="address" value="${esc(r.address || '')}"></label>
    ${isNew ? `<label class="f"><span>${isK ? 'Nợ cũ của khách (nếu có)' : 'Cửa hàng đang nợ (nếu có)'}</span><input name="debt" class="money" placeholder="0"></label>` : ''}
    <label class="f span2"><span>Ghi chú</span><input name="note" value="${esc(r.note || '')}"></label><p class="err span2" id="cerr"></p></form>
    <div class="mfoot"><button class="btn" data-close>Thôi</button><button class="btn pri" id="csave">Lưu</button></div>`);
  $('#csave', sh).onclick = async e => {
    const f = $('#cform', sh), g = n => f.elements[n].value.trim();
    if (!g('name')) { $('#cerr', sh).textContent = 'Nhập tên'; return; }
    busy(e.target, true);
    try {
      const row = { name: g('name'), phone: g('phone'), address: g('address'), note: g('note') };
      if (g('code')) row.code = g('code').toUpperCase();
      let res;
      if (isNew) { row.debt = parseMoney(g('debt')); res = ok(await sb.from(tbl).insert(row).select().single()); (isK ? S.customers : S.suppliers).push(res); }
      else res = ok(await sb.from(tbl).update(row).eq('id', r.id).select().single());
      closeModal(); toast('Đã lưu'); after && after(res);
    } catch (er) { $('#cerr', sh).textContent = er.message; busy(e.target, false); }
  };
}
async function partnerDetail(type, r, after) {
  const isK = type === 'kh';
  const hist = isK ? ok(await sb.from('bh_invoices').select('*').eq('customer_id', r.id).order('created_at', { ascending: false }).limit(200))
    : ok(await sb.from('bh_purchases').select('*').eq('supplier_id', r.id).order('created_at', { ascending: false }).limit(200));
  const pays = can('quy') ? ok(await sb.from('bh_cash').select('*').eq('partner_type', type).eq('partner_id', r.id).order('created_at', { ascending: false }).limit(200)) : [];
  const canEdit = isK ? can('khach') : (can('nhap') || can('khach'));
  const sh = openModal(`${modalHead(esc(r.name), esc(r.code) + (r.phone ? ' · ' + esc(r.phone) : ''))}
    <div class="kpis sm"><div class="kpi"><span>${isK ? 'Đang nợ cửa hàng' : 'Cửa hàng đang nợ'}</span><b class="${r.debt > 0 ? 'red' : ''}">${money(r.debt)}</b></div><div class="kpi"><span>${isK ? 'Tổng mua' : 'Tổng nhập'}</span><b>${money(isK ? r.total_spent : r.total_bought)}</b></div><div class="kpi"><span>Số lần</span><b>${hist.filter(h => h.status === 'done').length}</b></div></div>
    ${r.address || r.note ? `<p class="mute">${esc(r.address)}${r.address && r.note ? ' · ' : ''}${esc(r.note)}</p>` : ''}
    <div class="tabs sm"><button class="tab on" data-t="h">${isK ? 'Lịch sử mua hàng' : 'Lịch sử nhập hàng'}</button>${can('quy') ? '<button class="tab" data-t="p">Thanh toán</button>' : ''}</div>
    <div id="ph">${table(hist, [{ t: 'Mã', r: h => `<b>${esc(h.code)}</b>` }, { t: 'Thời gian', r: h => dt(h.created_at) }, { t: 'Tổng', n: 1, r: h => money(h.total) }, { t: 'Đã trả', n: 1, r: h => money(h.paid) }, { t: '', r: h => stBadge(h.status) }], { empty: 'Chưa có giao dịch', onRow: h => isK ? invoiceDetail(h.id) : purchaseDetail(h, () => {}) }).html}</div>
    <div id="pp" hidden>${table(pays, [{ t: 'Mã phiếu', r: p => `<b>${esc(p.code)}</b>` }, { t: 'Thời gian', r: p => dt(p.created_at) }, { t: 'Nội dung', r: p => esc(p.category) + (p.ref ? ` · ${esc(p.ref)}` : '') }, { t: 'Số tiền', n: 1, r: p => money(p.amount) }, { t: '', r: p => p.status === 'cancelled' ? badge('Đã hủy', 'red') : '' }], { empty: 'Chưa có phiếu thu/chi' }).html}</div>
    <div class="mfoot">${canEdit ? '<button class="btn" id="pedit">Sửa thông tin</button>' : ''}${isAdmin() ? '<button class="btn danger ghost" id="pdel">Xóa</button>' : ''}${can('quy') && r.debt > 0 ? `<button class="btn pri" id="ppay">${isK ? 'Thu nợ' : 'Trả nợ'}</button>` : ''}</div>`, { wide: true });
  const tb = table(hist, [{ t: '' }], { onRow: h => isK ? invoiceDetail(h.id) : purchaseDetail(h, () => {}) }); tb.bind($('#ph', sh));
  $$('.tabs .tab', sh).forEach(b => b.onclick = () => { $$('.tabs .tab', sh).forEach(x => x.classList.toggle('on', x === b)); $('#ph', sh).hidden = b.dataset.t !== 'h'; $('#pp', sh).hidden = b.dataset.t !== 'p'; });
  const ed = $('#pedit', sh); if (ed) ed.onclick = () => { closeModal(); partnerForm(type, r, after); };
  const dl = $('#pdel', sh); if (dl) dl.onclick = async () => {
    if (!await confirmBox(`Xóa <b>${esc(r.name)}</b>? Hóa đơn/phiếu cũ vẫn giữ tên.`, 'Xóa')) return;
    try { ok(await sb.from(isK ? 'bh_customers' : 'bh_suppliers').delete().eq('id', r.id)); closeModal(); toast('Đã xóa'); after(); } catch (e) { fail(e); }
  };
  const pp = $('#ppay', sh); if (pp) pp.onclick = () => {
    const s2 = openModal(`${modalHead(isK ? 'Thu nợ khách hàng' : 'Trả nợ nhà cung cấp', esc(r.name) + ' · nợ ' + money(r.debt))}
      <label class="f"><span>Số tiền</span><input class="money" id="dam" value="${money(r.debt)}"></label>
      <label class="f"><span>Hình thức</span><select id="dme">${Object.entries(METHODS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
      <label class="f"><span>Ghi chú</span><input id="dno"></label><p class="err" id="derr"></p>
      <div class="mfoot"><button class="btn" data-close>Thôi</button><button class="btn pri" id="dok">${isK ? 'Thu tiền' : 'Trả tiền'}</button></div>`);
    $('#dok', s2).onclick = async e => {
      busy(e.target, true);
      try { const x = await rpc('bh_pay_debt', { p: { type, id: r.id, amount: parseMoney($('#dam', s2).value), method: $('#dme', s2).value, note: $('#dno', s2).value } }); closeModal(); closeModal(); toast('Đã lập phiếu ' + x.code); after(); }
      catch (er) { $('#derr', s2).textContent = er.message; busy(e.target, false); }
    };
  };
}
function importPartners(type, after) {
  const isK = type === 'kh', tbl = isK ? 'bh_customers' : 'bh_suppliers';
  const sh = openModal(`${modalHead(isK ? 'Nhập khách hàng từ Excel' : 'Nhập nhà cung cấp từ Excel')}
    <p>Các cột: <b>Tên</b>, Điện thoại, Địa chỉ, Mã, Công nợ, Ghi chú. Trùng số điện thoại sẽ được bỏ qua.</p>
    <button class="btn" id="itpl">${icon('download')} Tải file mẫu</button>
    <label class="drop"><input type="file" id="ifile" accept=".xlsx,.xls,.csv"><span>Bấm để chọn file Excel</span></label><div id="ires"></div>`);
  $('#itpl', sh).onclick = () => exportXlsx('mau-' + (isK ? 'khach-hang' : 'nha-cung-cap'), [{ 'Mã': '', 'Tên': 'Nguyễn Văn A', 'Điện thoại': '0901234567', 'Địa chỉ': 'Hà Nội', 'Công nợ': 0, 'Ghi chú': '' }]);
  $('#ifile', sh).onchange = async e => {
    const f = e.target.files[0]; if (!f) return; const res = $('#ires', sh); res.innerHTML = '<div class="center"><div class="spin"></div></div>';
    try {
      const rows = await readXlsx(f), have = new Set((isK ? S.customers : S.suppliers).map(x => x.phone).filter(Boolean));
      const pick = (r, ...ks) => { for (const k of ks) { const key = Object.keys(r).find(x => x.trim().toLowerCase() === k); if (key !== undefined && r[key] !== '') return String(r[key]).trim(); } return ''; };
      const ins = []; let skip = 0;
      rows.forEach(r => { const name = pick(r, 'tên', 'tên khách hàng', 'tên nhà cung cấp', 'name', 'họ tên'); const phone = pick(r, 'điện thoại', 'số điện thoại', 'sđt', 'phone'); if (!name || (phone && have.has(phone))) { skip++; return; } have.add(phone); const x = { name, phone, address: pick(r, 'địa chỉ', 'address'), note: pick(r, 'ghi chú', 'note'), debt: parseMoney(pick(r, 'công nợ', 'nợ')) }; const code = pick(r, 'mã', 'mã khách hàng', 'code'); if (code) x.code = code.toUpperCase(); ins.push(x); });
      for (let i = 0; i < ins.length; i += 300) ok(await sb.from(tbl).insert(ins.slice(i, i + 300)));
      res.innerHTML = `<p class="okmsg">Đã thêm <b>${ins.length}</b>${skip ? `, bỏ qua ${skip} dòng (thiếu tên hoặc trùng số điện thoại)` : ''}.</p>`; after();
    } catch (er) { res.innerHTML = `<p class="err">${esc(er.message)}</p>`; }
  };
}

// ======================= SỔ QUỸ =======================
const QV = { rk: 'month', from: range('month')[0], to: range('month')[1], method: '', kind: '', q: '' };
export async function renderCash(m) {
  if (!can('quy')) return noPerm(m);
  m.innerHTML = `<div class="page">${head('Sổ quỹ', `<button class="btn" id="qx">${icon('download')} Xuất Excel</button><button class="btn" id="qthu">+ Lập phiếu thu</button><button class="btn pri" id="qchi">+ Lập phiếu chi</button>`)}
    <div class="filters">${rangeBox(QV)}<select id="qm"><option value="">Mọi hình thức</option>${Object.entries(METHODS).map(([k, l]) => `<option value="${k}"${QV.method === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
    <select id="qk"><option value="">Thu và chi</option><option value="thu"${QV.kind === 'thu' ? ' selected' : ''}>Chỉ phiếu thu</option><option value="chi"${QV.kind === 'chi' ? ' selected' : ''}>Chỉ phiếu chi</option></select>
    <div class="srch">${icon('search')}<input id="qq" placeholder="Tìm mã, nội dung, người nộp/nhận" value="${esc(QV.q)}"></div></div>
    <div class="kpis" id="qsum"></div><div class="card flush" id="qlist"><div class="center"><div class="spin"></div></div></div></div>`;
  let rows = [], open = 0;
  bindRange(m, QV, load);
  $('#qm').onchange = e => { QV.method = e.target.value; load(); };
  $('#qk').onchange = e => { QV.kind = e.target.value; draw(); };
  $('#qq').oninput = e => { QV.q = e.target.value; draw(); };
  $('#qthu').onclick = () => cashForm('thu', load);
  $('#qchi').onclick = () => cashForm('chi', load);
  const list = () => rows.filter(r => (!QV.kind || r.kind === QV.kind) && match(QV.q, r.code, r.category, r.partner_name, r.ref, r.note));
  $('#qx').onclick = () => exportXlsx('so-quy', list().map(r => ({ 'Mã phiếu': r.code, 'Thời gian': dt(r.created_at), 'Loại': r.kind === 'thu' ? 'Thu' : 'Chi', 'Nội dung': r.category, 'Người nộp/nhận': r.partner_name, 'Chứng từ': r.ref, 'Hình thức': METHODS[r.method], 'Số tiền': r.kind === 'thu' ? r.amount : -r.amount, 'Người lập': nameOf(r.staff), 'Trạng thái': r.status === 'done' ? '' : 'Đã hủy', 'Ghi chú': r.note })));
  async function load() {
    try {
      let q = sb.from('bh_cash').select('*').gte('created_at', startOf(QV.from)).lt('created_at', endOf(QV.to)).order('created_at', { ascending: false }).limit(3000);
      if (QV.method) q = q.eq('method', QV.method);
      [rows, open] = await Promise.all([q.then(ok), rpc('bh_cash_sum', { p_before: startOf(QV.from), p_method: QV.method || null })]);
      draw();
    } catch (e) { fail(e); }
  }
  function draw() {
    const l = list(), done = rows.filter(r => r.status === 'done');
    const thu = done.filter(r => r.kind === 'thu').reduce((s, r) => s + r.amount, 0), chi = done.filter(r => r.kind === 'chi').reduce((s, r) => s + r.amount, 0);
    $('#qsum').innerHTML = `<div class="kpi"><span>Quỹ đầu kỳ</span><b>${money(open)}</b></div><div class="kpi"><span>Tổng thu</span><b class="green">+${money(thu)}</b></div><div class="kpi"><span>Tổng chi</span><b class="red">-${money(chi)}</b></div><div class="kpi main"><span>Tồn quỹ cuối kỳ</span><b>${money(open + thu - chi)}</b></div>`;
    const tb = table(l, [{ t: 'Mã phiếu', r: r => `<b>${esc(r.code)}</b>` }, { t: 'Thời gian', r: r => dt(r.created_at) }, { t: 'Nội dung', r: r => esc(r.category) + (r.ref ? `<div class="mute small">${esc(r.ref)}</div>` : '') },
      { t: 'Người nộp / nhận', r: r => esc(r.partner_name) }, { t: 'Hình thức', r: r => METHODS[r.method] || '' },
      { t: 'Số tiền', n: 1, r: r => `<span class="${r.status !== 'done' ? 'strike mute' : r.kind === 'thu' ? 'green' : 'red'}">${r.kind === 'thu' ? '+' : '-'}${money(r.amount)}</span>` }, { t: '', r: r => r.status !== 'done' ? badge('Đã hủy', 'red') : '' }],
    { onRow: r => cashDetail(r, load), empty: 'Không có phiếu thu/chi trong kỳ' });
    $('#qlist').innerHTML = tb.html; tb.bind($('#qlist'));
  }
  load();
}
const CATS = { thu: ['Thu khác', 'Góp vốn', 'Thu từ nhân viên', 'Bán phế liệu'], chi: ['Tiền điện', 'Tiền nước', 'Tiền mặt bằng', 'Lương nhân viên', 'Chi phí vận chuyển', 'Mua đồ dùng', 'Chi khác'] };
function cashForm(kind, after) {
  const sh = openModal(`${modalHead(kind === 'thu' ? 'Lập phiếu thu' : 'Lập phiếu chi')}
    <label class="f"><span>Số tiền *</span><input class="money" id="ca" placeholder="0"></label>
    <label class="f"><span>Nội dung ${kind === 'thu' ? 'thu' : 'chi'}</span><input id="cc" list="ccl" placeholder="Chọn hoặc gõ"><datalist id="ccl">${CATS[kind].map(c => `<option value="${c}">`).join('')}</datalist></label>
    <label class="f"><span>${kind === 'thu' ? 'Người nộp' : 'Người nhận'}</span><input id="cp"></label>
    <label class="f"><span>Hình thức</span><select id="cm">${Object.entries(METHODS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
    <label class="f"><span>Ghi chú</span><input id="cn"></label><p class="err" id="cerr"></p>
    <div class="mfoot"><button class="btn" data-close>Thôi</button><button class="btn pri" id="cok">Lưu phiếu</button></div>`);
  $('#cok', sh).onclick = async e => {
    busy(e.target, true);
    try { const r = await rpc('bh_cash_add', { p: { kind, amount: parseMoney($('#ca', sh).value), category: $('#cc', sh).value, partner_name: $('#cp', sh).value, method: $('#cm', sh).value, note: $('#cn', sh).value } }); closeModal(); toast('Đã lập ' + r.code); after(); }
    catch (er) { $('#cerr', sh).textContent = er.message; busy(e.target, false); }
  };
}
function cashDetail(r, after) {
  const canCancel = r.status === 'done' && (!r.auto || ['Thu nợ khách hàng', 'Trả nợ nhà cung cấp'].includes(r.category));
  const sh = openModal(`${modalHead((r.kind === 'thu' ? 'Phiếu thu ' : 'Phiếu chi ') + esc(r.code), dt(r.created_at) + ' · ' + esc(nameOf(r.staff)))}
    <div class="kv"><span>Số tiền</span><b class="${r.kind === 'thu' ? 'green' : 'red'}">${money(r.amount)} đ</b><span>Nội dung</span><b>${esc(r.category)}</b><span>${r.kind === 'thu' ? 'Người nộp' : 'Người nhận'}</span><b>${esc(r.partner_name || '—')}</b><span>Hình thức</span><b>${METHODS[r.method] || ''}</b>${r.ref ? `<span>Chứng từ</span><b>${esc(r.ref)}</b>` : ''}<span>Trạng thái</span><b>${r.status === 'done' ? 'Hoàn thành' : 'Đã hủy'}</b></div>
    ${r.note ? `<p class="note">${esc(r.note)}</p>` : ''}${r.auto && !canCancel && r.status === 'done' ? `<p class="mute small">Phiếu tạo tự động từ ${esc(r.ref)}. Muốn hủy, hãy hủy chứng từ đó.</p>` : ''}
    <div class="mfoot">${canCancel ? '<button class="btn danger" id="cx">Hủy phiếu</button>' : ''}<button class="btn" data-close>Đóng</button></div>`);
  const x = $('#cx', sh); if (x) x.onclick = async () => {
    if (!await confirmBox(`Hủy phiếu <b>${esc(r.code)}</b>?${r.auto ? ' Công nợ sẽ được cộng lại.' : ''}`, 'Hủy phiếu')) return;
    try { await rpc('bh_cash_cancel', { p_id: r.id }); closeModal(); toast('Đã hủy ' + r.code); if (r.auto) { loadCustomers(); loadSuppliers(); } after(); } catch (e) { fail(e); }
  };
}
export { short };
