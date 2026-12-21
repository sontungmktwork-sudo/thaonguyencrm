// Bán online (kênh bán, website bán hàng), Thuế & Kế toán, Hóa đơn điện tử, Nhóm hàng
import { S, sb, ok, rpc, $, $$, esc, money, isAdmin, can, toast, fail, openModal, closeModal, modalHead, confirmBox, table, loadCats, loadProducts, ensure, dt, range, exportXlsx, busy, badge, icon, emptyState, startOf, endOf, catName } from './core.js';
import { noPerm } from './goods.js';

export const SHOP_URL = location.origin + '/shop.html';
const CHANNELS = [['Shopee', '#ee4d2d'], ['TikTok Shop', '#111'], ['Lazada', '#0f146d'], ['Tiki', '#1a94ff'], ['GrabMart', '#00b14f']];

// ======================= BÁN ONLINE =======================
export async function pageOnline(m) {
  m.innerHTML = `<div class="page"><div class="phead"><div><h1>Bán hàng đa kênh</h1><p class="mute">Quản lý hàng hóa tập trung, xử lý đơn online cùng một chỗ với bán tại cửa hàng.</p></div></div>
    <div class="card"><h2>Website bán hàng của cửa hàng</h2><p class="mute">Trang bán hàng riêng: khách xem hàng, đặt hàng, đơn tự về mục Đặt hàng. Gửi link qua Zalo, Facebook cho khách.</p>
      <div class="row wrap"><a class="btn pri" href="#/website">Thiết lập website bán hàng</a><a class="btn ol" href="${SHOP_URL}" target="_blank" rel="noopener">Xem website</a></div></div>
    <div class="card"><h2>Kết nối sàn thương mại điện tử</h2><p class="mute">Đồng bộ hàng hóa, tồn kho và đơn hàng với các sàn.</p>
      <div class="chans">${CHANNELS.map(([n, c]) => `<button class="chan" data-n="${esc(n)}"><span class="cdot" style="background:${c}">${esc(n[0])}</span>${esc(n)}</button>`).join('')}</div></div></div>`;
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
      <p class="mute small">Chọn hàng hiện trên website: mở hàng hóa → Cập nhật → đánh dấu “Bán trên website”. Đang hiện <b>${S.products.filter(p => p.active && p.online).length}</b>/${S.products.filter(p => p.active).length} hàng.</p>
      <div class="mfoot"><button class="btn pri">Lưu</button></div></form>
      <div class="card flush"><div class="chead pad"><h2>Đơn đặt online gần đây</h2><a href="#/dathang" class="small">Xem tất cả ›</a></div><div id="wol"></div></div></div></div>`;
  const tb = table(orders, [{ t: 'Mã đặt hàng', r: o => `<b>${esc(o.code)}</b>` }, { t: 'Thời gian', r: o => dt(o.created_at) }, { t: 'Khách hàng', r: o => esc(o.customer_name) + `<div class="mute small">${esc(o.customer_phone)}</div>` }, { t: 'Tổng', n: 1, r: o => money(o.total) }, { t: 'Trạng thái', r: o => o.status === 'tam' ? badge('Mới', 'amber') : o.status === 'hoan_thanh' ? badge('Hoàn thành', 'green') : o.status === 'huy' ? badge('Đã hủy', 'red') : badge('Đã xác nhận', 'blue') }], { empty: 'Chưa có đơn online', onRow: () => { location.hash = '#/dathang'; } });
  $('#wol').innerHTML = orders.length ? tb.html : emptyState('Chưa có đơn online', 'Gửi link website cho khách để nhận đơn.'); tb.bind($('#wol'));
  $('#wcopy').onclick = async () => { try { await navigator.clipboard.writeText(SHOP_URL); toast('Đã chép đường dẫn'); } catch (e) { $('#wurl').select(); } };
  $('#wf').onsubmit = async e => { e.preventDefault(); const f = e.target; try { ok(await sb.from('bh_settings').upsert({ key: 'online', value: { enabled: f.elements.en.checked, banner: f.elements.banner.value.trim(), note: f.elements.note.value.trim(), zalo: f.elements.zalo.value.trim(), hideOut: f.elements.stock.checked } })); toast('Đã lưu thiết lập website'); } catch (er) { fail(er); } };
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
    <div class="kpis"><div class="kpi"><span>Doanh thu thuần (${from.split('-').reverse().join('/')} – ${to.split('-').reverse().join('/')})</span><b>${money(net)}</b></div><div class="kpi"><span>Thuế GTGT (${cfg.vat}%)</span><b>${money(vat)}</b></div><div class="kpi"><span>Thuế TNCN (${cfg.pit}%)</span><b>${money(pit)}</b></div><div class="kpi main"><span>Tổng thuế ước tính</span><b>${money(vat + pit)}</b></div></div>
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
