// Bán online (kênh bán, website bán hàng), Thuế & Kế toán, Hóa đơn điện tử, Nhóm hàng
import { S, sb, ok, rpc, $, $$, esc, money, isAdmin, can, toast, fail, openModal, closeModal, modalHead, confirmBox, table, loadCats, loadProducts, ensure, dt, range, exportXlsx, busy, badge, icon, emptyState, startOf, endOf, catName } from './core.js';
import { noPerm } from './goods.js';
import { readXlsx, parseMoney, norm, moneyInputs, nameOf, qtyF } from './core.js';
import { orderDetail } from './trans.js';

export const SHOP_URL = location.origin + '/shop.html';
const CHANNELS = [['Shopee', '#ee4d2d'], ['TikTok Shop', '#111'], ['Lazada', '#0f146d'], ['Tiki', '#1a94ff'], ['GrabMart', '#00b14f']];

// ======================= BÁN ONLINE =======================
export async function pageOnline(m) {
  m.innerHTML = `<div class="page"><div class="phead"><div><h1>Bán hàng đa kênh</h1><p class="mute">Quản lý hàng hóa tập trung, xử lý đơn online cùng một chỗ với bán tại cửa hàng.</p></div></div>
    <div class="card"><h2>Website bán hàng của cửa hàng</h2><p class="mute">Trang bán hàng riêng: khách xem hàng, đặt hàng, đơn tự về mục Đặt hàng. Gửi link qua Zalo, Facebook cho khách.</p>
      <div class="row wrap"><a class="btn pri" href="#/website">Thiết lập website bán hàng</a><a class="btn ol" href="${SHOP_URL}" target="_blank" rel="noopener">Xem website</a></div></div>
    <div class="card"><h2>Nhập đơn từ sàn (Shopee, TikTok Shop, Lazada…)</h2><p class="mute">Tải file Excel danh sách đơn hàng từ trang quản lý của sàn rồi chọn file ở đây. Mỗi đơn sẽ thành một <b>phiếu đặt hàng</b> (có người nhận, địa chỉ) để xử lý cùng đơn tại cửa hàng. Hàng được nhận ra theo <b>SKU = mã hàng hoặc mã vạch</b> trong phần mềm.</p>
      <div class="row wrap"><select id="mkch">${['Shopee', 'TikTok Shop', 'Lazada', 'Tiki', 'Khác'].map(x => `<option>${x}</option>`).join('')}</select><button class="btn pri" id="mkbtn">${icon('upload')} Chọn file đơn hàng</button><input type="file" id="mkf" accept=".xlsx,.xls,.csv" hidden></div></div>
    <div class="card"><h2>Kết nối sàn thương mại điện tử</h2><p class="mute">Đồng bộ hàng hóa, tồn kho và đơn hàng với các sàn.</p>
      <div class="chans">${CHANNELS.map(([n, c]) => `<button class="chan" data-n="${esc(n)}"><span class="cdot" style="background:${c}">${esc(n[0])}</span>${esc(n)}</button>`).join('')}</div></div></div>`;
  $('#mkbtn', m).onclick = () => $('#mkf', m).click();
  $('#mkf', m).onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { await importMarket(f, $('#mkch', m).value); } catch (er) { fail(er); } };
  $$('.chan', m).forEach(b => b.onclick = () => openModal(`${modalHead('Kết nối ' + esc(b.dataset.n))}<p>Để đồng bộ đơn hàng và tồn kho với <b>${esc(b.dataset.n)}</b>, phần mềm cần được sàn cấp quyền làm <b>ứng dụng đối tác</b> (đăng ký tài khoản nhà phát triển, gửi hồ sơ doanh nghiệp, chờ sàn duyệt).</p>
    <p>Phần mềm của mình <b>chưa được sàn cấp quyền</b> nên chưa kết nối được. Trong lúc chờ, anh/chị có thể:</p><ul><li>Dùng <a href="#/website" data-close>Website bán hàng</a> riêng của cửa hàng.</li><li>Xuất file hàng hóa (Hàng hóa → Xuất file) để đăng lên sàn.</li><li>Nhập đơn từ sàn vào mục Đặt hàng / Bán hàng để trừ kho.</li></ul><div class="mfoot"><button class="btn pri" data-close>Đã hiểu</button></div>`));
}

// ======================= WEBSITE BÁN HÀNG =======================
export async function pageWebsite(m) {
  if (!isAdmin()) return noPerm(m);
  const cur = (ok(await sb.from('bh_settings').select('value').eq('key', 'online').maybeSingle()) || {}).value || {};
  const orders = ok(await sb.from('bh_orders').select('*').eq('source', 'online').order('created_at', { ascending: false }).limit(30));
  await ensure('p');
  m.innerHTML = `<div class="page"><div class="phead"><h1>Website bán hàng</h1><div class="pact"><a class="btn ol" href="${SHOP_URL}" target="_blank" rel="noopener">Xem website</a></div></div>
    <div class="grid2"><form class="card" id="wf"><h2>Thiết lập</h2>
      <label class="chk"><input type="checkbox" name="en" ${cur.enabled ? 'checked' : ''}> <b>Mở bán online</b> (khách xem hàng và đặt hàng qua website)</label>
      <label class="f"><span>Đường dẫn website</span><div class="row"><input readonly value="${SHOP_URL}" id="wurl"><button type="button" class="btn ol" id="wcopy">Chép</button></div></label>
      <label class="f"><span>Dòng chào / thông báo đầu trang</span><input name="banner" value="${esc(cur.banner || '')}" placeholder="vd: Miễn phí giao hàng nội thành cho đơn từ 300k"></label>
      <label class="f"><span>Thông tin giao hàng, thanh toán</span><textarea name="note" rows="3" placeholder="vd: Giao trong 2h. Thanh toán khi nhận hàng hoặc chuyển khoản.">${esc(cur.note || '')}</textarea></label>
      <label class="f"><span>Zalo / điện thoại liên hệ hiện trên website</span><input name="zalo" value="${esc(cur.zalo || S.shop.phone || '')}"></label>
      <label class="chk"><input type="checkbox" name="stock" ${cur.hideOut ? 'checked' : ''}> Ẩn hàng đã hết</label>
      <div class="row"><label class="f grow"><span>Phí giao hàng</span><input class="money" name="ship" value="${cur.ship_fee ? money(cur.ship_fee) : ''}" placeholder="0 = cửa hàng báo sau"></label><label class="f grow"><span>Miễn phí giao từ</span><input class="money" name="free" value="${cur.free_from ? money(cur.free_from) : ''}" placeholder="0 = không áp dụng"></label></div>
      <label class="f"><span>Giá trị đơn tối thiểu</span><input class="money" name="min" value="${cur.min_total ? money(cur.min_total) : ''}" placeholder="0 = không giới hạn"></label>
      <p class="mute small">Chọn hàng hiện trên website: mở hàng hóa → Cập nhật → đánh dấu “Bán trên website”. Đang hiện <b>${S.products.filter(p => p.active && p.online).length}</b>/${S.products.filter(p => p.active).length} hàng.</p>
      <div class="mfoot"><button class="btn pri">Lưu</button></div></form>
      <div class="card flush"><div class="chead pad"><h2>Đơn đặt online gần đây</h2><a href="#/dathang" class="small">Xem tất cả ›</a></div><div id="wol"></div></div></div></div>`;
  const tb = table(orders, [{ t: 'Mã đặt hàng', r: o => `<b>${esc(o.code)}</b>` }, { t: 'Thời gian', r: o => dt(o.created_at) }, { t: 'Khách hàng', r: o => esc(o.customer_name) + `<div class="mute small">${esc(o.customer_phone)}</div>` }, { t: 'Tổng', n: 1, r: o => money(o.total) }, { t: 'Trạng thái', r: o => o.status === 'tam' ? badge('Mới', 'amber') : o.status === 'hoan_thanh' ? badge('Hoàn thành', 'green') : o.status === 'huy' ? badge('Đã hủy', 'red') : badge('Đã xác nhận', 'blue') }], { empty: 'Chưa có đơn online', onRow: () => { location.hash = '#/dathang'; } });
  $('#wol').innerHTML = orders.length ? tb.html : emptyState('Chưa có đơn online', 'Gửi link website cho khách để nhận đơn.'); tb.bind($('#wol'));
  moneyInputs($('#wf'));
  $$('#wol tbody tr').forEach((tr, i) => { tr.style.cursor = 'pointer'; tr.onclick = () => orders[i] && orderDetail(orders[i], null, () => pageWebsite(m)); });
  $('#wcopy').onclick = async () => { try { await navigator.clipboard.writeText(SHOP_URL); toast('Đã chép đường dẫn'); } catch (e) { $('#wurl').select(); } };
  $('#wf').onsubmit = async e => { e.preventDefault(); const f = e.target; try { ok(await sb.from('bh_settings').upsert({ key: 'online', value: { enabled: f.elements.en.checked, banner: f.elements.banner.value.trim(), note: f.elements.note.value.trim(), zalo: f.elements.zalo.value.trim(), hideOut: f.elements.stock.checked, ship_fee: parseMoney(f.elements.ship.value), free_from: parseMoney(f.elements.free.value), min_total: parseMoney(f.elements.min.value) } })); toast('Đã lưu thiết lập website'); } catch (er) { fail(er); } };
}

// ======================= THUẾ & KẾ TOÁN =======================
const TX = { rk: 'quarter' };
const TAX_RATES = [['phanphoi', 'Phân phối, cung cấp hàng hóa', 1, 0.5], ['dichvu', 'Dịch vụ, xây dựng không bao thầu nguyên vật liệu', 5, 2], ['sanxuat', 'Sản xuất, vận tải, dịch vụ gắn với hàng hóa, ăn uống', 3, 1.5], ['khac', 'Hoạt động kinh doanh khác', 2, 1]];
export async function pageTax(m) {
  if (!can('baocao')) return noPerm(m);
  const cfg = (ok(await sb.from('bh_settings').select('value').eq('key', 'tax').maybeSingle()) || {}).value || { group: 'phanphoi', vat: 1, pit: 0.5 };
  const [from, to] = TX.rk === 'custom' ? [TX.from, TX.to] : range(TX.rk);
  let R; try { R = await rpc('bh_report', { p_from: from, p_to: to }); } catch (e) { m.innerHTML = `<div class="page"><p class="err">${esc(e.message)}</p></div>`; return; }
  const net = R.sum.net, vat = Math.round(net * cfg.vat / 100), pit = Math.round(net * cfg.pit / 100);
  const months = {}; R.byDay.forEach(d => { const k = d.d.slice(0, 7); months[k] = (months[k] || 0) + d.rev - d.ret; });
  m.innerHTML = `<div class="page"><div class="phead"><div><h1>Thuế & Kế toán</h1><p class="mute">Ước tính thuế cho hộ kinh doanh nộp thuế theo tỷ lệ % trên doanh thu.</p></div>
    <div class="pact"><select id="tk">${[['month', 'Tháng này'], ['lastmonth', 'Tháng trước'], ['quarter', 'Quý này'], ['lastquarter', 'Quý trước'], ['year', 'Năm nay'], ['lastyear', 'Năm trước']].map(([k, l]) => `<option value="${k}"${TX.rk === k ? ' selected' : ''}>${l}</option>`).join('')}</select><button class="btn ol" id="tx">${icon('download')} Xuất file</button></div></div>
    <div class="kpis"><div class="kpi"><span>Doanh thu thuần</span><b>${money(net)}</b><small>${from.split('-').reverse().join('/')} – ${to.split('-').reverse().join('/')}</small></div><div class="kpi"><span>Thuế GTGT (${cfg.vat}%)</span><b>${money(vat)}</b></div><div class="kpi"><span>Thuế TNCN (${cfg.pit}%)</span><b>${money(pit)}</b></div><div class="kpi main"><span>Tổng thuế ước tính</span><b>${money(vat + pit)}</b></div></div>
    <div class="grid2"><div class="card flush"><div class="chead pad"><h2>Theo tháng</h2></div>${table(Object.entries(months), [{ t: 'Tháng', r: ([k]) => k.split('-').reverse().join('/') }, { t: 'Doanh thu thuần', n: 1, r: ([, v]) => money(v) }, { t: 'Thuế GTGT', n: 1, r: ([, v]) => money(v * cfg.vat / 100) }, { t: 'Thuế TNCN', n: 1, r: ([, v]) => money(v * cfg.pit / 100) }], { empty: 'Chưa có doanh thu' }).html}</div>
    <form class="card" id="tf"><h2>Thiết lập thuế</h2><label class="f"><span>Ngành nghề</span><select name="g">${TAX_RATES.map(([k, l, v, p]) => `<option value="${k}" data-v="${v}" data-p="${p}"${cfg.group === k ? ' selected' : ''}>${l} (GTGT ${v}%, TNCN ${p}%)</option>`).join('')}</select></label>
      <div class="row"><label class="f grow"><span>Thuế GTGT (%)</span><input name="vat" value="${cfg.vat}" inputmode="decimal"></label><label class="f grow"><span>Thuế TNCN (%)</span><input name="pit" value="${cfg.pit}" inputmode="decimal"></label></div>
      <p class="mute small">Số liệu chỉ để tham khảo. Mức thuế, ngưỡng doanh thu chịu thuế và cách kê khai thực tế theo quy định của cơ quan thuế nơi cửa hàng đăng ký.</p><div class="mfoot"><button class="btn pri">Lưu</button></div></form></div></div>`;
  $('#tk').onchange = e => { TX.rk = e.target.value; pageTax(m); };
  $('[name=g]', m).onchange = e => { const o = e.target.selectedOptions[0]; $('[name=vat]', m).value = o.dataset.v; $('[name=pit]', m).value = o.dataset.p; };
  $('#tf').onsubmit = async e => { e.preventDefault(); const f = e.target; try { ok(await sb.from('bh_settings').upsert({ key: 'tax', value: { group: f.elements.g.value, vat: parseFloat(f.elements.vat.value) || 0, pit: parseFloat(f.elements.pit.value) || 0 } })); toast('Đã lưu'); pageTax(m); } catch (er) { fail(er); } };
  $('#tx').onclick = () => exportXlsx('thue-' + from + '_' + to, Object.entries(months).map(([k, v]) => ({ 'Tháng': k, 'Doanh thu thuần': v, 'Thuế GTGT': Math.round(v * cfg.vat / 100), 'Thuế TNCN': Math.round(v * cfg.pit / 100) })));
}

// ======================= HÓA ĐƠN ĐIỆN TỬ =======================
export async function pageEinvoice(m) {
  if (!can('baocao')) return noPerm(m);
  const [from, to] = range('month');
  m.innerHTML = `<div class="page narrow"><div class="phead"><h1>Hóa đơn điện tử</h1></div>
    <div class="card"><h2>Kết nối nhà cung cấp hóa đơn điện tử</h2><p>Hóa đơn điện tử phải được phát hành qua một <b>nhà cung cấp dịch vụ hóa đơn điện tử</b> được Tổng cục Thuế cho phép (Viettel S-Invoice, MISA meInvoice, VNPT, BKAV…). Cửa hàng ký hợp đồng và được cấp tài khoản với nhà cung cấp đó.</p>
      <p>Phần mềm chưa kết nối trực tiếp với nhà cung cấp nào. Anh/chị có thể <b>xuất file dữ liệu hóa đơn</b> bên dưới rồi nhập vào phần mềm hóa đơn điện tử (hầu hết đều có chức năng nhập từ Excel).</p></div>
    <div class="card"><h2>Xuất dữ liệu hóa đơn bán hàng</h2><div class="row wrap"><input type="date" id="ef" value="${from}"><input type="date" id="et" value="${to}"><label class="chk"><input type="checkbox" id="ec"> Chỉ hóa đơn của khách có mã số thuế</label><button class="btn pri" id="eok">${icon('download')} Xuất file Excel</button></div><p class="err" id="eerr"></p></div></div>`;
  $('#eok').onclick = async e => {
    busy(e.target, true);
    try {
      await ensure('c');
      const inv = ok(await sb.from('bh_invoices').select('*').eq('status', 'done').gte('created_at', startOf($('#ef').value)).lt('created_at', endOf($('#et').value)).order('created_at').limit(5000));
      const ids = inv.map(i => i.id), items = [];
      for (let i = 0; i < ids.length; i += 200) items.push(...ok(await sb.from('bh_invoice_items').select('*').in('invoice_id', ids.slice(i, i + 200))));
      const rows = [];
      inv.forEach(i => { const c = S.customers.find(x => x.id === i.customer_id) || {}; if ($('#ec').checked && !c.tax_code) return; items.filter(x => x.invoice_id === i.id).forEach(x => rows.push({ 'Số chứng từ': i.code, 'Ngày': new Date(i.created_at).toLocaleDateString('vi-VN'), 'Tên người mua': i.customer_name, 'Tên đơn vị': c.company || '', 'Mã số thuế': c.tax_code || '', 'Địa chỉ': c.address || '', 'Email': c.email || '', 'Hình thức thanh toán': i.method === 'tien_mat' ? 'TM' : 'CK', 'Mã hàng': x.code, 'Tên hàng hóa, dịch vụ': x.name, 'Đơn vị tính': x.unit, 'Số lượng': +x.qty, 'Đơn giá': x.price - x.discount, 'Thành tiền': (x.price - x.discount) * x.qty })); });
      if (!rows.length) throw new Error('Không có hóa đơn trong khoảng thời gian này');
      exportXlsx('du-lieu-hoa-don-dien-tu', rows); toast('Đã xuất ' + rows.length + ' dòng');
    } catch (er) { $('#eerr').textContent = er.message; }
    busy(e.target, false);
  };
}

// ======================= NHÓM HÀNG =======================
export async function pageProductGroups(m) {
  await Promise.all([loadCats(), loadProducts()]);
  const edit = can('hang');
  const cnt = id => S.products.filter(p => p.category_id === id).length;
  m.innerHTML = `<div class="page narrow"><div class="phead"><h1>Nhóm hàng</h1><div class="pact">${edit ? '<button class="btn ol" id="gadd">+ Nhóm hàng</button>' : ''}<a class="btn ol" href="#/hanghoa">Danh sách hàng hóa</a></div></div><div class="card flush" id="gl"></div></div>`;
  const tb = table(S.cats, [{ t: 'Tên nhóm hàng', r: c => `<b>${esc(c.name)}</b>` }, { t: 'Số mặt hàng', n: 1, r: c => cnt(c.id) }], { empty: 'Chưa có nhóm hàng', onRow: edit ? c => form(c) : null });
  $('#gl').innerHTML = S.cats.length ? tb.html : emptyState('Chưa có nhóm hàng', 'Tạo nhóm để phân loại hàng: đồ uống, bánh kẹo…'); tb.bind($('#gl'));
  const form = c => {
    const sh = openModal(`${modalHead(c ? 'Sửa nhóm hàng' : 'Thêm nhóm hàng')}<label class="f"><span>Tên nhóm hàng</span><input id="gn" value="${esc(c ? c.name : '')}"></label><p class="err" id="gerr"></p><div class="mfoot">${c ? '<button class="btn danger ghost" id="gdel">Xóa</button>' : ''}<button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="gok">Lưu</button></div>`);
    $('#gok', sh).onclick = async () => { const n = $('#gn', sh).value.trim(); if (!n) return; try { if (c) ok(await sb.from('bh_categories').update({ name: n }).eq('id', c.id)); else ok(await sb.from('bh_categories').insert({ name: n })); closeModal(); pageProductGroups(m); } catch (e) { $('#gerr', sh).textContent = e.message; } };
    const d = $('#gdel', sh); if (d) d.onclick = async () => { if (!await confirmBox(`Xóa nhóm <b>${esc(c.name)}</b>? Hàng trong nhóm vẫn còn.`, 'Xóa')) return; try { ok(await sb.from('bh_categories').delete().eq('id', c.id)); closeModal(); pageProductGroups(m); } catch (e) { fail(e); } };
  };
  const a = $('#gadd'); if (a) a.onclick = () => form(null);
  void catName;
}

// ---------- Nhập đơn từ file Excel của sàn ----------
const COLS = {
  id: ['Mã đơn hàng', 'Order ID', 'Mã đơn', 'orderNumber', 'Order Number', 'Order No.', 'Mã đơn hàng sàn'],
  sku: ['SKU phân loại hàng', 'SKU sản phẩm', 'Seller SKU', 'sellerSku', 'SKU', 'Mã SKU', 'Mã hàng', 'SKU Reference No.'],
  qty: ['Số lượng', 'Quantity', 'qty', 'Số lượng sản phẩm'],
  price: ['Giá ưu đãi', 'SKU Unit Original Price', 'unitPrice', 'paidPrice', 'Đơn giá', 'Giá gốc', 'Giá bán'],
  name: ['Tên Người nhận', 'Recipient', 'Người nhận', 'shippingName', 'customerName', 'Tên người mua'],
  phone: ['Số điện thoại', 'Phone #', 'Phone', 'shippingPhone', 'Số điện thoại người nhận'],
  addr: ['Địa chỉ nhận hàng', 'Detail Address', 'Địa chỉ', 'shippingAddress', 'Địa chỉ giao hàng'],
  pname: ['Tên sản phẩm', 'Product Name', 'itemName', 'Tên hàng']
};
const pickCol = (r, ks) => { const keys = Object.keys(r); for (const k of ks) { const kk = keys.find(x => norm(x) === norm(k)); if (kk != null && String(r[kk]).trim() !== '') return String(r[kk]).trim(); } return ''; };
const fixPhone = v => { v = String(v || '').trim(); return /^[1-9]\d{8}$/.test(v) ? '0' + v : /^84\d{9}$/.test(v) ? '0' + v.slice(2) : v; };
async function importMarket(file, channel) {
  await ensure('p', 'c');
  const rows = await readXlsx(file);
  if (!rows.length) return toast('File không có dữ liệu', true);
  const byId = new Map();
  for (const r of rows) {
    const id = pickCol(r, COLS.id); if (!id) continue;
    const o = byId.get(id) || { id, name: pickCol(r, COLS.name), phone: fixPhone(pickCol(r, COLS.phone)), addr: pickCol(r, COLS.addr), lines: [] };
    const sku = pickCol(r, COLS.sku), q = parseFloat(String(pickCol(r, COLS.qty) || '1').replace(',', '.')) || 1, pz = parseMoney(pickCol(r, COLS.price));
    const p = sku ? S.products.find(x => x.code.toUpperCase() === sku.toUpperCase() || (x.barcode && x.barcode === sku)) : null;
    const ex = p && o.lines.find(l => l.p === p && l.price === pz);
    if (ex) ex.qty += q; else o.lines.push({ sku, pname: pickCol(r, COLS.pname), p, qty: q, price: pz });
    byId.set(id, o);
  }
  if (!byId.size) return toast('Không thấy cột "Mã đơn hàng" / "Order ID" trong file', true);
  // bỏ đơn đã nhập trước đây (ghi chú có mã đơn sàn)
  const tag = id => `[${channel}] ${id}`;
  const old = new Set(); try { ok(await sb.from('bh_orders').select('note').ilike('note', `[${channel}]%`).gte('created_at', new Date(Date.now() - 120 * 864e5).toISOString()).limit(5000)).forEach(x => old.add((x.note || '').split('\n')[0])); } catch (e) { /* bỏ qua */ }
  const L = [...byId.values()].map(o => ({ ...o, dup: old.has(tag(o.id)), miss: o.lines.filter(l => !l.p) }));
  const ready = L.filter(o => !o.dup && o.lines.some(l => l.p)), sp = can('sua_gia');
  const sh = openModal(`${modalHead('Nhập đơn từ ' + esc(channel), L.length + ' đơn trong file')}
    <p>Sẽ tạo <b>${ready.length}</b> phiếu đặt hàng.${L.filter(o => o.dup).length ? ` Bỏ qua <b>${L.filter(o => o.dup).length}</b> đơn đã nhập trước đây.` : ''}${L.some(o => o.miss.length) ? ` <span class="red">Có ${L.reduce((s, o) => s + o.miss.length, 0)} dòng không tìm thấy hàng (SKU không khớp mã hàng) – sẽ bỏ qua dòng đó.</span>` : ''}</p>
    ${sp ? '<label class="chk"><input type="checkbox" id="mkp" checked> Dùng giá bán trên sàn (bỏ chọn để dùng giá bán trong phần mềm)</label>' : '<p class="mute small">Dùng giá bán trong phần mềm (tài khoản không có quyền sửa giá).</p>'}
    <div class="tw" style="max-height:50vh;overflow:auto"><table class="dt"><thead><tr><th>Mã đơn sàn</th><th>Người nhận</th><th>Hàng</th><th class="n">Tổng</th><th></th></tr></thead><tbody>
    ${L.map(o => `<tr><td><b>${esc(o.id)}</b></td><td>${esc(o.name)}<div class="mute small">${esc(o.phone)}</div></td><td>${o.lines.map(l => l.p ? `${esc(l.p.name)} × ${qtyF(l.qty)}` : `<span class="red">${esc(l.sku || '(không SKU)')} ${esc(l.pname || '')} – không có trong phần mềm</span>`).join('<br>')}</td><td class="n">${money(o.lines.filter(l => l.p).reduce((s, l) => s + (l.price || l.p.price) * l.qty, 0))}</td><td>${o.dup ? badge('Đã nhập', '') : !o.lines.some(l => l.p) ? badge('Bỏ qua', 'red') : badge('Sẽ tạo', 'green')}</td></tr>`).join('')}</tbody></table></div>
    <p class="err" id="mkerr"></p><div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="mkok"${ready.length ? '' : ' disabled'}>Tạo ${ready.length} phiếu đặt hàng</button></div>`, { wide: true });
  $('#mkok', sh).onclick = async e => {
    const usePrice = sp && $('#mkp', sh) && $('#mkp', sh).checked; busy(e.target, true);
    let n = 0; const errs = [];
    for (const o of ready) {
      const ph = o.phone.replace(/[^0-9+]/g, ''), cust = ph ? S.customers.find(c => (c.phone || '').replace(/[^0-9+]/g, '') === ph) : null;
      try {
        await rpc('bh_order_save', { p: { customer_id: cust ? cust.id : null, note: tag(o.id) + (o.name ? '\nKhách: ' + o.name : ''), delivery: { receiver: o.name, phone: o.phone, address: o.addr, ship_fee: 0, note: channel },
          items: o.lines.filter(l => l.p).map(l => ({ product_id: l.p.id, qty: l.qty, ...(usePrice && l.price ? { price: l.price } : {}) })) } });
        n++; e.target.textContent = `Đang tạo ${n}/${ready.length}…`;
      } catch (er) { errs.push(o.id + ': ' + er.message); }
    }
    closeModal(); toast(`Đã tạo ${n} phiếu đặt hàng từ ${channel}${errs.length ? ` – ${errs.length} đơn lỗi: ${errs.slice(0, 2).join('; ')}` : ''}`, !!errs.length);
    if (n) location.hash = '#/dathang';
  };
}
