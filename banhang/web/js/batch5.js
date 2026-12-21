// Đợt 5: sản xuất (định lượng), chốt ca tiền két, lịch sử đăng nhập
import { S, sb, ok, rpc, $, $$, esc, money, qtyF, parseMoney, parseQty, can, isAdmin, toast, fail, openModal, closeModal, modalHead, confirmBox, dt, busy, badge, listPage, kvGrid, TIME_FILTER, startOf, endOf, table, ensure, picker, nameOf, moneyInputs, loadProducts, branchName, icon } from './core.js';
import { noPerm } from './goods.js';
import { printDoc, addPrint } from './print.js';

// ======================= ĐỊNH LƯỢNG (trong chi tiết hàng hóa) =======================
export async function bomHtml(p, el, after) {
  const rows = ok(await sb.from('bh_boms').select('*').eq('product_id', p.id));
  const name = id => (S.products.find(x => x.id === id) || {}).name || '?', mat = id => S.products.find(x => x.id === id) || {};
  const cost = rows.reduce((s, r) => s + (mat(r.material_id).cost || 0) * r.qty, 0);
  el.innerHTML = (rows.length ? table(rows, [{ t: 'Nguyên liệu', r: r => `<b>${esc(name(r.material_id))}</b>` }, { t: 'Định lượng / 1 ' + esc(p.unit || 'đơn vị'), n: 1, r: r => `${qtyF(r.qty)} ${esc(mat(r.material_id).unit || '')}` },
    can('gia_von') && { t: 'Giá vốn', n: 1, r: r => money(Math.round((mat(r.material_id).cost || 0) * r.qty)) }].filter(Boolean)).html + (can('gia_von') ? `<p class="mute small">Giá vốn nguyên liệu cho 1 ${esc(p.unit || 'đơn vị')}: <b>${money(Math.round(cost))}</b></p>` : '')
    : '<p class="mute">Chưa có định lượng. Định lượng là lượng nguyên liệu để làm ra 1 đơn vị hàng này (vd: 1 ly trà sữa = 150ml sữa + 5g trà + 30g trân châu). Có định lượng thì dùng được Phiếu sản xuất.</p>')
    + (can('sanxuat') ? `<div class="dact"><button class="btn" id="bomed">${rows.length ? 'Sửa định lượng' : '+ Thiết lập định lượng'}</button>${rows.length ? `<a class="btn" href="#/sanxuat?new=1&p=${p.id}">Sản xuất</a>` : ''}</div>` : '');
  const b = $('#bomed', el); if (b) b.onclick = () => bomForm(p, rows, () => bomHtml(p, el, after));
}
function bomForm(p, rows, after) {
  const L = rows.map(r => ({ material_id: r.material_id, qty: +r.qty }));
  const sh = openModal(`${modalHead('Định lượng nguyên liệu', esc(p.name) + ' · cho 1 ' + esc(p.unit || 'đơn vị'))}
    <div class="srch">${icon('search')}<input id="bq" placeholder="Tìm nguyên liệu để thêm"></div><div id="bl" class="mt"></div>
    <p class="err" id="berr"></p><div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="bok">Lưu</button></div>`, { wide: true });
  const draw = () => {
    $('#bl', sh).innerHTML = L.length ? `<div class="tw"><table class="dt"><thead><tr><th>Nguyên liệu</th><th class="n">Số lượng</th><th>ĐVT</th><th></th></tr></thead><tbody>${L.map((r, k) => { const m = S.products.find(x => x.id === r.material_id) || {}; return `<tr><td>${esc(m.name || '?')}<div class="mute small">${esc(m.code || '')}</div></td><td class="n"><input class="sm bqv" data-k="${k}" value="${qtyF(r.qty)}" inputmode="decimal"></td><td>${esc(m.unit || '')}</td><td><button class="cx" data-k="${k}">×</button></td></tr>`; }).join('')}</tbody></table></div>` : '<p class="mute">Chưa có nguyên liệu.</p>';
    $$('.bqv', sh).forEach(i => i.onchange = () => { L[+i.dataset.k].qty = parseQty(i.value); });
    $$('.cx', sh).forEach(b => b.onclick = () => { L.splice(+b.dataset.k, 1); draw(); });
  };
  picker($('#bq', sh), { list: () => S.products.filter(x => x.active && x.kind === 'hang' && x.id !== p.id), text: x => x.name, keys: x => x.code + ' ' + (x.barcode || ''), sub: x => `${esc(x.code)} · ${esc(x.unit || '')}${can('gia_von') ? ' · vốn ' + money(x.cost) : ''}`,
    onPick: x => { $('#bq', sh).value = ''; if (!L.some(r => r.material_id === x.id)) L.push({ material_id: x.id, qty: 1 }); draw(); } });
  $('#bok', sh).onclick = async e => { $$('.bqv', sh).forEach(i => i.onchange()); busy(e.target, true);
    try { await rpc('bh_bom_save', { p_product: p.id, p_items: L.filter(r => r.qty > 0) }); closeModal(); toast('Đã lưu định lượng'); after && after(); } catch (er) { $('#berr', sh).textContent = er.message; busy(e.target, false); } };
  draw();
}

// ======================= PHIẾU SẢN XUẤT =======================
const SX = {};
export async function pageProduction(m, qs) {
  if (!can('sanxuat')) return noPerm(m);
  await loadProducts();
  if (qs && qs.get('new')) return productionForm(m, qs.get('p') ? +qs.get('p') : null);
  const gv = can('gia_von');
  listPage(m, {
    title: 'Sản xuất', key: 'sanxuat', state: SX, branch: true, placeholder: 'Theo mã phiếu, thành phẩm',
    filters: [{ ...TIME_FILTER, def: 'month' }, { k: 'st', t: 'Trạng thái', type: 'checks', def: ['done'], options: [['done', 'Hoàn thành'], ['cancelled', 'Đã hủy']] }],
    actions: '<a class="btn ol" href="#/sanxuat?new=1">+ Sản xuất</a>',
    load: async st => ok(await sb.from('bh_productions').select('*').gte('created_at', startOf(st.from)).lt('created_at', endOf(st.to)).order('created_at', { ascending: false }).limit(2000)),
    keys: r => [r.code, r.product_name, r.note], filter: (rows, st) => rows.filter(r => st.st.includes(r.status)),
    cols: () => [{ t: 'Mã phiếu', r: r => `<b>${esc(r.code)}</b>` }, { t: 'Thời gian', r: r => dt(r.created_at) }, { t: 'Thành phẩm', r: r => esc(r.product_name) }, { t: 'Số lượng', n: 1, r: r => `${qtyF(r.qty)} ${esc(r.unit)}` },
      gv && { t: 'Giá vốn', n: 1, r: r => money(r.total_cost) }, { t: 'Người tạo', r: r => esc(nameOf(r.staff)) }, { t: 'Trạng thái', r: r => r.status === 'done' ? badge('Hoàn thành', 'green') : badge('Đã hủy', 'red') }].filter(Boolean),
    empty: 'Chưa có phiếu sản xuất. Thiết lập định lượng trong chi tiết hàng hóa (tab "Định lượng"), rồi tạo phiếu sản xuất để trừ nguyên liệu và cộng thành phẩm vào kho.',
    detail: (r, box, reload) => {
      box.innerHTML = `<div class="dtitle">${esc(r.code)} ${r.status === 'done' ? badge('Hoàn thành', 'green') : badge('Đã hủy', 'red')}</div>
        ${kvGrid([['Thành phẩm', esc(r.product_name)], ['Số lượng', qtyF(r.qty) + ' ' + esc(r.unit)], gv && ['Tổng giá vốn', money(r.total_cost)], gv && ['Giá vốn / đơn vị', money(Math.round(r.total_cost / r.qty))], ['Người tạo', esc(nameOf(r.staff))], S.multi && ['Chi nhánh', esc(branchName(r.branch_id))], r.note && ['Ghi chú', esc(r.note)]])}
        <h3>Nguyên liệu đã dùng</h3>${table(r.materials, [{ t: 'Mã', k: 'code' }, { t: 'Nguyên liệu', k: 'name' }, { t: 'Số lượng', n: 1, r: i => qtyF(i.qty) + ' ' + esc(i.unit || '') }, gv && { t: 'Giá vốn', n: 1, r: i => money(Math.round(i.qty * i.cost)) }].filter(Boolean)).html}
        <div class="dact">${r.status === 'done' ? '<button class="btn danger ghost" id="sxx">Hủy phiếu</button>' : ''}</div>`;
      addPrint(box, () => printDoc({ title: 'PHIẾU SẢN XUẤT', code: r.code, date: r.created_at, meta: [['Thành phẩm', esc(r.product_name)], ['Số lượng', qtyF(r.qty) + ' ' + esc(r.unit)], ['Người tạo', esc(nameOf(r.staff))]],
        cols: [{ t: 'Mã', r: i => esc(i.code || '') }, { t: 'Nguyên liệu', r: i => esc(i.name) }, { t: 'Số lượng', n: 1, r: i => qtyF(i.qty) + ' ' + esc(i.unit || '') }], items: r.materials, totals: gv ? [['Tổng giá vốn', money(r.total_cost), 1]] : [], note: r.note, signs: ['Người sản xuất', 'Thủ kho'] }));
      const x = $('#sxx', box); if (x) x.onclick = async () => { if (!await confirmBox(`Hủy phiếu <b>${esc(r.code)}</b>? Nguyên liệu được cộng lại, thành phẩm bị trừ khỏi kho.`, 'Hủy phiếu')) return; try { await rpc('bh_produce_cancel', { p_id: r.id }); toast('Đã hủy phiếu'); loadProducts(); reload(); } catch (e) { fail(e); } };
    }
  });
}
async function productionForm(m, pid) {
  const boms = ok(await sb.from('bh_boms').select('*'));
  const withBom = new Set(boms.map(b => b.product_id)), gv = can('gia_von');
  let prod = pid ? S.products.find(x => x.id === pid) : null, qty = 1, mats = [];
  const load = () => { mats = prod ? boms.filter(b => b.product_id === prod.id).map(b => ({ id: b.material_id, per: +b.qty, qty: +(b.qty * qty).toFixed(4) })) : []; };
  const draw = () => {
    const cost = mats.reduce((s, r) => s + ((S.products.find(x => x.id === r.id) || {}).cost || 0) * r.qty, 0);
    m.innerHTML = `<div class="page narrow"><div class="phead"><h1><a href="#/sanxuat" class="back">‹</a> Phiếu sản xuất</h1></div>
      <div class="card fgrid"><label class="f span2"><span>Thành phẩm</span><input id="sp" placeholder="Tìm hàng có định lượng" value="${esc(prod ? prod.name : '')}"></label>
        <label class="f"><span>Số lượng sản xuất${prod ? ' (' + esc(prod.unit || '') + ')' : ''}</span><input id="sq" inputmode="decimal" value="${qtyF(qty)}"></label>
        <label class="f"><span>Ghi chú</span><input id="sn"></label></div>
      ${prod ? `<div class="card"><h2>Nguyên liệu cần dùng</h2>${mats.length ? `<div class="tw"><table class="dt"><thead><tr><th>Nguyên liệu</th><th class="n">Định lượng / 1</th><th class="n">Cần dùng</th><th class="n">Tồn kho</th>${gv ? '<th class="n">Giá vốn</th>' : ''}</tr></thead><tbody>
        ${mats.map((r, k) => { const x = S.products.find(y => y.id === r.id) || {}; return `<tr><td><b>${esc(x.name || '?')}</b><div class="mute small">${esc(x.code || '')}</div></td><td class="n">${qtyF(r.per)}</td><td class="n"><input class="sm smq" data-k="${k}" value="${qtyF(r.qty)}" inputmode="decimal"> ${esc(x.unit || '')}</td><td class="n ${x.stock < r.qty ? 'red' : ''}">${qtyF(x.stock)}</td>${gv ? `<td class="n">${money(Math.round((x.cost || 0) * r.qty))}</td>` : ''}</tr>`; }).join('')}
        </tbody></table></div>${gv ? `<div class="totals"><div><span>Tổng giá vốn</span><b>${money(Math.round(cost))}</b></div><div class="big"><span>Giá vốn / ${esc(prod.unit || 'đơn vị')}</span><b>${money(Math.round(cost / (qty || 1)))}</b></div></div>` : ''}
        ${mats.some(r => (S.products.find(y => y.id === r.id) || {}).stock < r.qty) ? '<p class="warnline">Có nguyên liệu không đủ tồn kho.</p>' : ''}<p class="err" id="serr"></p>
        <div class="mfoot"><button class="btn pri" id="sok">Hoàn thành</button></div>` : `<p class="mute">Hàng này chưa có định lượng. Vào Hàng hóa → chi tiết hàng → tab "Định lượng" để thiết lập.</p>`}</div>` : '<p class="mute center-t">Chọn thành phẩm cần sản xuất.</p>'}</div>`;
    picker($('#sp'), { list: () => S.products.filter(x => x.active && x.kind === 'hang' && x.track_stock).sort((a, b) => withBom.has(b.id) - withBom.has(a.id)), text: x => x.name, keys: x => x.code, sub: x => esc(x.code) + (withBom.has(x.id) ? ' · có định lượng' : ' · chưa có định lượng'),
      onPick: x => { prod = x; load(); draw(); } });
    $('#sq').onchange = e => { qty = Math.max(0, parseQty(e.target.value)) || 1; load(); setTimeout(draw, 0); };
    $$('.smq').forEach(i => i.onchange = () => { mats[+i.dataset.k].qty = parseQty(i.value); setTimeout(draw, 0); });
    const b = $('#sok'); if (b) b.onclick = async e => {
      busy(e.target, true);
      try { const r = await rpc('bh_produce', { p: { product_id: prod.id, qty, note: $('#sn').value, materials: mats.filter(x => x.qty > 0).map(x => ({ material_id: x.id, qty: x.qty })) } });
        toast(`Đã sản xuất ${r.code}${gv ? ' – giá vốn ' + money(r.unit_cost) + '/' + (prod.unit || 'đơn vị') : ''}`); loadProducts(); location.hash = '#/sanxuat'; }
      catch (er) { $('#serr').textContent = er.message; busy(e.target, false); }
    };
  };
  load(); draw();
}

// ======================= CHỐT CA =======================
const DEN = [500000, 200000, 100000, 50000, 20000, 10000, 5000, 2000, 1000, 500];
export async function pageShift(m) {
  if (!can('chotca')) return noPerm(m);
  m.innerHTML = '<div class="page"><div class="center"><div class="spin"></div></div></div>';
  let cur, hist;
  try { [cur, hist] = await Promise.all([rpc('bh_shift_current'), sb.from('bh_cash_shifts').select('*').eq('status', 'closed').order('closed_at', { ascending: false }).limit(60).then(ok)]); }
  catch (e) { m.innerHTML = `<div class="page"><p class="err">${esc(e.message)}</p></div>`; return; }
  if (S.multi) hist = hist.filter(h => h.branch_id === S.branch);
  const histHtml = table(hist, [{ t: 'Mã ca', r: h => `<b>${esc(h.code)}</b>` }, { t: 'Mở ca', r: h => dt(h.opened_at) + '<div class="mute small">' + esc(nameOf(h.staff)) + '</div>' }, { t: 'Chốt ca', r: h => dt(h.closed_at) + '<div class="mute small">' + esc(nameOf(h.close_staff)) + '</div>' },
    { t: 'Tiền phải có', n: 1, r: h => money(h.expected) }, { t: 'Đếm được', n: 1, r: h => money(h.counted) }, { t: 'Chênh lệch', n: 1, r: h => `<b class="${h.diff < 0 ? 'red' : h.diff > 0 ? 'green' : ''}">${h.diff > 0 ? '+' : ''}${money(h.diff)}</b>` }, { t: 'Bàn giao', n: 1, r: h => money(h.handover) }, { t: '', r: h => `<button class="btn sm" data-pr="${h.id}">In</button>` }],
    { empty: 'Chưa có ca nào được chốt' });
  if (!cur) {
    m.innerHTML = `<div class="page narrow"><div class="phead"><h1>Chốt ca</h1></div>
      <div class="card"><h2>Mở ca mới</h2><p class="mute">Đếm tiền mặt đang có trong két lúc bắt đầu ca. Khi chốt ca phần mềm so số tiền đếm được với số tiền phải có.</p>
        <div class="fgrid"><label class="f"><span>Tiền đầu ca</span><input class="money" id="so" placeholder="0"></label><label class="f"><span>Ghi chú</span><input id="sn" placeholder="Ca sáng…"></label></div>
        <div class="mfoot"><button class="btn pri" id="sopen">Mở ca</button></div></div>
      <div class="card flush"><div class="chead pad"><h2>Các ca đã chốt</h2></div>${histHtml.html}</div></div>`;
    moneyInputs(m);
    $('#sopen').onclick = async e => { busy(e.target, true); try { await rpc('bh_shift_open', { p_opening: parseMoney($('#so').value), p_note: $('#sn').value }); toast('Đã mở ca'); pageShift(m); } catch (er) { fail(er); busy(e.target, false); } };
  } else {
    m.innerHTML = `<div class="page"><div class="phead"><h1>Chốt ca ${esc(cur.code)}</h1><div class="pact"><button class="btn ol" id="srf">Cập nhật số liệu</button></div></div>
      <div class="kpis"><div class="kpi"><span>Tiền đầu ca</span><b>${money(cur.opening)}</b><small>Mở lúc ${dt(cur.opened_at)} · ${esc(nameOf(cur.staff))}</small></div>
        <div class="kpi"><span>Thu tiền mặt</span><b class="green">${money(cur.cash_in)}</b><small>${cur.sales.count} hóa đơn · doanh thu ${money(cur.sales.total)}</small></div>
        <div class="kpi"><span>Chi tiền mặt</span><b class="red">${money(cur.cash_out)}</b></div><div class="kpi main"><span>Tiền mặt phải có trong két</span><b>${money(cur.expected)}</b></div></div>
      <div class="grid2"><div class="card"><h2>Đếm tiền trong két</h2><div class="tw"><table class="dt"><thead><tr><th>Mệnh giá</th><th class="n">Số tờ</th><th class="n">Thành tiền</th></tr></thead><tbody>
        ${DEN.map(d => `<tr><td><b>${money(d)}</b></td><td class="n"><input class="sm dn" data-d="${d}" inputmode="numeric" placeholder="0"></td><td class="n" data-t="${d}">0</td></tr>`).join('')}</tbody></table></div></div>
        <div class="card"><h2>Kết quả</h2><label class="f"><span>Tổng tiền đếm được</span><input class="money" id="scnt" placeholder="Tự tính từ bảng mệnh giá, hoặc gõ trực tiếp"></label>
          <div class="totals"><div class="big"><span>Chênh lệch</span><b id="sdiff">–</b></div></div>
          <label class="f"><span>Tiền bàn giao / rút khỏi két</span><input class="money" id="shand" placeholder="0"></label><label class="f"><span>Ghi chú</span><input id="snote"></label>
          <p class="err" id="serr"></p><div class="mfoot"><button class="btn pri" id="sclose">Chốt ca</button></div></div></div>
      <div class="card flush"><div class="chead pad"><h2>Các ca đã chốt</h2></div>${histHtml.html}</div></div>`;
    moneyInputs(m);
    let manual = false;
    const upd = () => {
      let tot = 0; $$('.dn').forEach(i => { const n = Math.max(0, parseInt(i.value) || 0), d = +i.dataset.d; tot += n * d; $(`[data-t="${d}"]`).textContent = money(n * d); });
      if (!manual) $('#scnt').value = tot ? money(tot) : '';
      const c = $('#scnt').value.trim() === '' ? null : parseMoney($('#scnt').value), df = c == null ? null : c - cur.expected;
      $('#sdiff').textContent = df == null ? '–' : (df > 0 ? 'Thừa ' : df < 0 ? 'Thiếu ' : 'Khớp ') + (df ? money(Math.abs(df)) : '');
      $('#sdiff').className = df < 0 ? 'red' : df > 0 ? 'green' : '';
    };
    $$('.dn').forEach(i => { i.oninput = () => { manual = false; upd(); }; });
    $('#scnt').oninput = () => { manual = true; upd(); };
    $('#srf').onclick = () => pageShift(m);
    $('#sclose').onclick = async e => {
      const c = $('#scnt').value.trim() === '' ? null : parseMoney($('#scnt').value);
      if (c == null) { $('#serr').textContent = 'Nhập số tiền đếm được'; return; }
      const den = {}; $$('.dn').forEach(i => { const n = parseInt(i.value) || 0; if (n) den[i.dataset.d] = n; });
      if (!await confirmBox(`Chốt ca với số tiền đếm được <b>${money(c)}</b> (${c - cur.expected === 0 ? 'khớp' : (c > cur.expected ? 'thừa ' : 'thiếu ') + money(Math.abs(c - cur.expected))})?`, 'Chốt ca')) return;
      busy(e.target, true);
      try { const r = await rpc('bh_shift_close', { p_counted: c, p_denoms: den, p_handover: parseMoney($('#shand').value), p_note: $('#snote').value }); toast('Đã chốt ca ' + r.code); printShift(r); pageShift(m); }
      catch (er) { $('#serr').textContent = er.message; busy(e.target, false); }
    };
  }
  $$('[data-pr]').forEach(b => b.onclick = () => printShift(hist.find(h => h.id === +b.dataset.pr)));
}
const printShift = h => printDoc({ title: 'BIÊN BẢN CHỐT CA', code: h.code, date: h.closed_at,
  meta: [['Mở ca', dt(h.opened_at) + ' – ' + esc(nameOf(h.staff))], ['Chốt ca', dt(h.closed_at) + ' – ' + esc(nameOf(h.close_staff))], S.multi && ['Chi nhánh', esc(branchName(h.branch_id))]],
  cols: [{ t: 'Mệnh giá', r: x => money(+x[0]) }, { t: 'Số tờ', n: 1, r: x => x[1] }, { t: 'Thành tiền', n: 1, r: x => money(+x[0] * x[1]) }], items: Object.entries(h.denoms || {}).sort((a, b) => b[0] - a[0]),
  totals: [['Tiền đầu ca', money(h.opening)], ['Thu tiền mặt', money(h.cash_in)], ['Chi tiền mặt', money(h.cash_out)], ['Tiền phải có', money(h.expected), 1], ['Tiền đếm được', money(h.counted), 1], ['Chênh lệch', (h.diff > 0 ? '+' : '') + money(h.diff), 1], ['Bàn giao / rút khỏi két', money(h.handover)]],
  note: h.note, signs: ['Người giao ca', 'Người nhận ca'] });

// ======================= LỊCH SỬ ĐĂNG NHẬP =======================
const devId = () => { try { let d = localStorage.getItem('tnbh-dev'); if (!d) { d = (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)); localStorage.setItem('tnbh-dev', d); } return d; } catch (e) { return 'khong-ro'; } };
export const deviceName = (ua = navigator.userAgent) => {
  const os = /iPhone|iPad/.test(ua) ? (/iPad/.test(ua) ? 'iPad' : 'iPhone') : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Thiết bị khác';
  const br = /Edg\//.test(ua) ? 'Edge' : /CocCoc|coc_coc/i.test(ua) ? 'Cốc Cốc' : /Zalo/i.test(ua) ? 'Zalo' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Trình duyệt';
  return `${br} trên ${os}`;
};
export const logLogin = () => rpc('bh_login_log', { p_device: devId(), p_info: deviceName() }).catch(() => null);
const LG = {};
export async function pageLogins(m) {
  listPage(m, {
    title: 'Lịch sử đăng nhập', key: 'dangnhap', state: LG, placeholder: 'Theo nhân viên, thiết bị',
    filters: [{ ...TIME_FILTER, def: 'month' }, { k: 'nd', t: 'Loại', type: 'pills', def: '', options: [['', 'Tất cả'], ['1', 'Thiết bị mới']] },
      isAdmin() && { k: 'u', t: 'Nhân viên', type: 'select', def: '', options: [['', 'Tất cả nhân viên'], ...S.staff.map(s => [s.username, s.name])] }].filter(Boolean),
    load: async st => ok(await sb.from('bh_logins').select('*').gte('at', startOf(st.from)).lt('at', endOf(st.to)).order('at', { ascending: false }).limit(3000)),
    keys: r => [nameOf(r.username), r.username, r.device], filter: (rows, st) => rows.filter(r => (st.nd === '' || r.new_device) && (!st.u || r.username === st.u)),
    cols: () => [{ t: 'Thời gian', r: r => dt(r.at) }, { t: 'Nhân viên', r: r => `<b>${esc(nameOf(r.username))}</b> <span class="mute small">${esc(r.username)}</span>` }, { t: 'Thiết bị', r: r => esc(r.device) + (r.device_id === devId() ? ' <span class="mute small">(máy này)</span>' : '') },
      { t: '', r: r => r.new_device ? badge('Thiết bị mới', 'amber') : '' }],
    empty: 'Chưa có lần đăng nhập nào trong khoảng thời gian này'
  });
}
// Cảnh báo ở Tổng quan: đăng nhập từ thiết bị mới trong 7 ngày
export async function newDeviceAlerts() {
  if (!isAdmin()) return [];
  try { return ok(await sb.from('bh_logins').select('*').eq('new_device', true).gte('at', new Date(Date.now() - 7 * 864e5).toISOString()).order('at', { ascending: false }).limit(5)); } catch (e) { return []; }
}
