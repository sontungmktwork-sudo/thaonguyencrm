// Hàng hóa: Danh sách hàng hóa, Thiết lập giá, Kiểm kho, Xuất hủy (+ khung soạn phiếu dùng chung)
import {
  S, sb, ok, rpc, $, $$, esc, money, qtyF, parseMoney, parseQty, can, isAdmin, nameOf, toast, fail, openModal, closeModal, modalHead, confirmBox,
  qtyArrows, table, picker, ensure, loadProducts, loadCats, catName, dt, exportXlsx, readXlsx, scanCode, busy, badge, stBadge, icon, moneyInputs,
  norm, listPage, detailTabs, kvGrid, TIME_FILTER, startOf, endOf, inTime, dropBtn, imgUrl, uploadImage, loadScript, printHtml
} from './core.js';
import { addPrint, printCheck, printWriteoff } from './print.js';

export const noPerm = m => { m.innerHTML = `<div class="page"><div class="card center-t"><h2>Bạn chưa có quyền xem mục này</h2><p class="mute">Hãy nhờ chủ cửa hàng cấp quyền ở mục Nhân viên.</p></div></div>`; };
export const MOVE_KIND = { khoi_tao: 'Tồn ban đầu', ban: 'Bán hàng', huy_ban: 'Hủy hóa đơn', sua_ban: 'Sửa hóa đơn (hoàn kho hàng cũ)', tra: 'Khách trả hàng', nhap: 'Nhập hàng', huy_nhap: 'Hủy phiếu nhập', kiem: 'Kiểm kho', huy_kiem: 'Hủy phiếu kiểm kho', tra_ncc: 'Trả hàng nhập', huy_tra_ncc: 'Hủy trả hàng nhập', xuat_huy: 'Xuất hủy', huy_xuat_huy: 'Hủy xuất hủy', xuat_noibo: 'Xuất dùng nội bộ', chuyen_di: 'Chuyển hàng đi', chuyen_den: 'Nhận hàng chuyển đến', huy_chuyen: 'Hủy chuyển hàng' };

// ---------- khung soạn phiếu có danh sách hàng (nhập hàng, trả hàng nhập, kiểm kho, xuất hủy) ----------
// cfg: {title, back, cols:[{k,t,type:'qty'|'money'|'show', def:p=>v, show:it=>html}], line:it=>number, side:(D,redraw)=>html, bindSide:(el,D,redraw), allowAll, filterP}
export const serialsOf = v => [...new Set(String(v || '').split(/[\n,;]+/).map(x => x.trim()).filter(Boolean))];
// Ô nhập thêm dưới tên hàng: số lô + hạn dùng (nhập hàng), Serial/IMEI (nhập: gõ; chuyển: chọn)
function lineExtra(it, k, ex) {
  const p = it.p, out = [];
  if (ex.lot && p.track_lot) out.push(`<div class="xrow"><input class="xin sm" data-k="${k}" data-f="lot_no" placeholder="Số lô" value="${esc((it.lot || {}).lot_no || '')}"><input type="date" class="xin sm" data-k="${k}" data-f="expiry" title="Hạn sử dụng" value="${esc((it.lot || {}).expiry || '')}"></div>`);
  if (ex.serial && p.track_serial) out.push(ex.serial === 'pick'
    ? `<div class="xrow"><button type="button" class="lnk xpick" data-k="${k}">${(it.serials || []).length ? 'Serial: ' + esc(it.serials.join(', ')) : '+ Chọn Serial/IMEI'}</button></div>`
    : `<div class="xrow"><textarea class="xin sm" data-k="${k}" data-f="serials" rows="2" placeholder="Nhập Serial/IMEI, mỗi dòng một mã (số lượng = số mã)">${esc((it.serials || []).join('\n'))}</textarea></div>`);
  if (ex.note) out.push(`<div class="xrow"><input class="xin sm lnote" data-k="${k}" data-f="note" placeholder="Ghi chú dòng hàng" value="${esc(it.note || '')}"></div>`);
  return out.join('');
}
// Chọn Serial/IMEI còn trong kho chi nhánh hiện tại
export async function pickSerials(p, chosen = []) {
  let q = sb.from('bh_serials').select('id,serial').eq('product_id', p.id).eq('status', 'ton');
  if (S.branch) q = q.eq('branch_id', S.branch);
  const list = ok(await q.order('serial').limit(2000));
  return new Promise(res => {
    let done = false; const sel = new Set(chosen);
    const sh = openModal(`${modalHead('Chọn Serial/IMEI', esc(p.name))}<div class="srch">${icon('search')}<input id="sq" placeholder="Tìm hoặc quét Serial/IMEI"></div>
      <div class="serl" id="sl"></div><p class="mute small" id="sc"></p><div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="sok">Xong</button></div>`, { onClose: () => { if (!done) res(null); } });
    const draw = () => { const f = $('#sq', sh).value.trim().toLowerCase(); const l = list.filter(x => !f || x.serial.toLowerCase().includes(f)).slice(0, 300);
      $('#sl', sh).innerHTML = l.length ? l.map(x => `<label class="chk"><input type="checkbox" value="${esc(x.serial)}" ${sel.has(x.serial) ? 'checked' : ''}> ${esc(x.serial)}</label>`).join('') : '<p class="mute">Không còn Serial/IMEI nào trong kho chi nhánh này.</p>';
      $$('#sl input', sh).forEach(i => i.onchange = () => { if (i.checked) sel.add(i.value); else sel.delete(i.value); $('#sc', sh).textContent = 'Đã chọn ' + sel.size; });
      $('#sc', sh).textContent = 'Đã chọn ' + sel.size + ' / còn ' + list.length + ' trong kho'; };
    $('#sq', sh).oninput = draw;
    $('#sq', sh).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); const v = e.target.value.trim(); const x = list.find(y => y.serial.toLowerCase() === v.toLowerCase()); if (x) { sel.add(x.serial); e.target.value = ''; draw(); } } };
    $('#sok', sh).onclick = () => { done = true; closeModal(); res([...sel]); };
    draw(); setTimeout(() => $('#sq', sh).focus(), 50);
  });
}
// Đơn vị tính quy đổi (thùng, lốc…) trong phiếu: số lượng và đơn giá nhập theo đơn vị đang chọn, khi lưu đổi về đơn vị cơ bản
export const baseQ = (it, k) => (+it[k] || 0) * (+it.rate || 1);
export const baseP = (it, v) => Math.round((+v || 0) / (+it.rate || 1));
export const unitNote = (it, k, note) => (+it.rate || 1) !== 1 ? `${qtyF(it[k])} ${it.uname}${note ? ' – ' + note : ''}` : (note || '');
export async function docEditor(m, cfg) {
  await ensure('p');
  const D = cfg.init || { items: [] };
  let UN = []; try { UN = ok(await sb.from('bh_product_units').select('*').order('rate')); } catch (e) { UN = []; }
  const unitsOf = p => p.track_serial ? [] : UN.filter(u => u.product_id === p.id);
  D.items.forEach(it => { if (!it.rate) { it.rate = 1; it.uname = it.p.unit || ''; } });
  m.innerHTML = `<div class="page doc"><div class="phead"><h1><a href="${cfg.back}" class="back">‹</a> ${cfg.title}</h1><div class="pact"><button class="btn" id="dimp" title="Thêm nhiều dòng hàng từ file Excel">Nhập từ file</button><button class="btn ghost" id="dtpl">File mẫu</button><input type="file" id="dimpf" accept=".xlsx,.xls,.csv" hidden>${cfg.allowGroup ? '<button class="btn" id="dgrp">Thêm nhóm hàng</button>' : ''}${cfg.allowAll ? '<button class="btn" id="dall">Thêm tất cả hàng</button>' : ''}</div></div>
    <div class="grid2 wide-l"><div class="card"><div class="row"><div class="srch grow">${icon('search')}<input id="dq" placeholder="Tìm hàng hóa theo mã, tên hoặc mã vạch (F3)"></div><button class="btn icon" id="dscan" title="Quét mã">${icon('scan')}</button></div>${cfg.tabs ? '<div class="dtabs" id="dtabs"></div>' : ''}<div id="ditems"></div></div>
    <div class="card dside" id="dside"></div></div></div>`;
  const plist = () => S.products.filter(p => p.active && (!cfg.filterP || cfg.filterP(p)));
  const addP = (p, u) => { if (cfg.filterP && !cfg.filterP(p)) return toast('Hàng này không theo dõi tồn kho', true); const rate = u ? +u.rate : 1; const it = D.items.find(i => i.p.id === p.id && (+i.rate || 1) === rate); if (it) { if (cfg.cols[0].type === 'qty') it[cfg.cols[0].k] = (+it[cfg.cols[0].k] || 0) + 1; } else { const n = { p, rate, uname: u ? u.unit : (p.unit || '') }; cfg.cols.forEach(c => { n[c.k] = c.def ? c.def(p) : (c.type === 'qty' ? 1 : 0); if (rate !== 1 && c.type === 'money' && n[c.k]) n[c.k] = Math.round(n[c.k] * rate); }); D.items.push(n); } drawItems(); drawSide(); setTimeout(() => { const ins = $$('#ditems input'); const idx = D.items.findIndex(i => i.p.id === p.id); const el = $$('#ditems tbody tr')[idx]; if (el) { const f = $('input', el); if (f && cfg.focusFirst) f.focus(); } }, 0); };
  const qc = cfg.cols[0], mc = cfg.cols.find(c => c.type === 'money'), lineEdit = !!(cfg.line && mc && qc.type === 'qty' && !cfg.noLineEdit);
  let tab = cfg.tabs ? cfg.tabs[0][0] : null;
  let drawing = false;
  const drawItems = () => { if (drawing) return; drawing = true; try { drawItems0(); } finally { drawing = false; } };
  const drawItems0 = () => {
    if (cfg.tabs) {
      $('#dtabs').innerHTML = cfg.tabs.map(([k, t, f]) => `<button class="dtab${tab === k ? ' on' : ''}" data-t="${k}">${t} (${D.items.filter(f).length})</button>`).join('');
      $$('#dtabs .dtab').forEach(b => b.onclick = () => { tab = b.dataset.t; drawItems(); });
    }
    const tf = cfg.tabs ? cfg.tabs.find(x => x[0] === tab)[2] : () => true;
    const rows = D.items.map((it, k) => [it, k]).filter(([it]) => tf(it));
    if (D.items.length && !rows.length) { $('#ditems').innerHTML = `<div class="cempty"><p class="mute">Không có hàng nào ở mục này.</p></div>`; return; }
    $('#ditems').innerHTML = D.items.length ? `<div class="tw"><table class="dt"><thead><tr><th>#</th><th>Hàng hóa</th>${cfg.cols.map(c => `<th class="n">${c.t}</th>`).join('')}${cfg.line ? `<th class="n">${cfg.lineT || 'Thành tiền'}</th>` : ''}<th></th></tr></thead><tbody>
      ${rows.map(([it, k]) => `<tr><td class="mute">${k + 1}</td><td>${esc(it.p.name)}<div class="mute small">${esc(it.p.code)}${unitsOf(it.p).length ? '' : it.p.unit ? ' · ' + esc(it.p.unit) : ''} · tồn ${qtyF(it.p.stock)}${(+it.rate || 1) !== 1 ? ` (≈ ${qtyF(Math.floor(it.p.stock / it.rate))} ${esc(it.uname)})` : ''}</div>${unitsOf(it.p).length ? `<div class="xrow"><select class="sm xu" data-k="${k}" title="Đơn vị tính"><option value="base">${esc(it.p.unit || 'Đơn vị cơ bản')}</option>${unitsOf(it.p).map(u => `<option value="${u.id}"${(+it.rate || 1) === +u.rate && it.uname === u.unit ? ' selected' : ''}>${esc(u.unit)} (= ${qtyF(u.rate)} ${esc(it.p.unit || '')})</option>`).join('')}</select></div>` : ''}${cfg.extra ? lineExtra(it, k, cfg.extra) : ''}</td>
        ${cfg.cols.map(c => `<td class="n">${c.type === 'show' ? c.show(it) : `<input class="sm ${c.type === 'money' ? 'money' : 'qs'}" data-k="${k}" data-c="${c.k}" value="${it[c.k] == null ? '' : c.type === 'money' ? money(it[c.k]) : qtyF(it[c.k])}" inputmode="${c.type === 'money' ? 'numeric' : 'decimal'}">`}</td>`).join('')}
        ${cfg.line ? `<td class="n">${lineEdit ? `<input class="sm money lt" data-k="${k}" value="${money(cfg.line(it))}" inputmode="numeric" title="Sửa thành tiền: đơn giá tự tính lại">` : `<b>${money(cfg.line(it))}</b>`}</td>` : ''}<td><button class="cx" data-x="${k}">×</button></td></tr>`).join('')}</tbody></table></div>`
      : `<div class="cempty"><p class="mute">Tìm hàng ở ô phía trên để thêm vào phiếu.</p></div>`;
    moneyInputs($('#ditems')); qtyArrows($('#ditems'));
    // Sửa thành tiền → đơn giá = thành tiền ÷ số lượng
    $$('#ditems input.lt').forEach(i => {
      i.onfocus = () => setTimeout(() => i.select(), 0);
      i.onchange = () => { const it = D.items[+i.dataset.k], q = +it[qc.k] || 0; if (q > 0) { if (cfg.lineSet) cfg.lineSet(it, parseMoney(i.value), q); else it[mc.k] = Math.round(parseMoney(i.value) / q); } drawItems(); drawSide(); };
      i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); i.blur(); setTimeout(() => $('#dq') && $('#dq').focus(), 0); } };
    });
    $$('#ditems input[data-c]').forEach(i => {
      i.onfocus = () => setTimeout(() => i.select(), 0);
      i.onchange = () => { const it = D.items[+i.dataset.k], c = cfg.cols.find(x => x.k === i.dataset.c); it[c.k] = i.value.trim() === '' && c.allowEmpty ? null : c.type === 'money' ? parseMoney(i.value) : parseQty(i.value); drawItems(); drawSide(); };
      i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); const all = $$('#ditems input[data-c]'); const n = all[all.indexOf(i) + 1]; i.onchange(); setTimeout(() => { const all2 = $$('#ditems input[data-c]'); const n2 = all2[all.indexOf(i) + 1]; if (n2) n2.focus(); else $('#dq').focus(); }, 0); void n; } };
    });
    $$('#ditems [data-x]').forEach(x => x.onclick = () => { D.items.splice(+x.dataset.x, 1); drawItems(); drawSide(); });
    $$('#ditems .xin').forEach(i => i.onchange = () => {
      const it = D.items[+i.dataset.k], f = i.dataset.f;
      if (f === 'serials') { it.serials = serialsOf(i.value); it[cfg.cols[0].k] = it.serials.length; setTimeout(() => { drawItems(); drawSide(); }, 0); }
      else if (f === 'note') it.note = i.value.trim();
      else { it.lot = { ...(it.lot || {}), [f]: i.value.trim() }; }
    });
    $$('#ditems .xu').forEach(s => s.onchange = () => {
      const it = D.items[+s.dataset.k], u = s.value === 'base' ? null : UN.find(x => x.id === +s.value), nr = u ? +u.rate : 1, or = +it.rate || 1;
      cfg.cols.forEach(c => { if (c.type === 'money' && it[c.k]) it[c.k] = Math.round(it[c.k] * nr / or); });
      it.rate = nr; it.uname = u ? u.unit : (it.p.unit || ''); drawItems(); drawSide();
    });
    $$('#ditems .xpick').forEach(b => b.onclick = async () => { const it = D.items[+b.dataset.k]; const r = await pickSerials(it.p, it.serials || []); if (r) { it.serials = r; it[cfg.cols[0].k] = r.length; drawItems(); drawSide(); } });
  };
  const drawSide = () => { const el = $('#dside'); el.innerHTML = cfg.side(D); moneyInputs(el); cfg.bindSide(el, D, () => { drawItems(); drawSide(); }); };
  picker($('#dq'), { list: plist, text: p => p.name, keys: p => p.code + ' ' + p.barcode, sub: p => `${esc(p.code)} · tồn ${qtyF(p.stock)}${can('gia_von') ? ' · vốn ' + money(p.cost) : ''}`, openOnFocus: false,
    onEnter: v => { const p = S.products.find(x => x.barcode === v || x.code === v.toUpperCase()); if (p) { addP(p); $('#dq').value = ''; return true; } const u = UN.find(x => x.barcode && x.barcode === v), up = u && S.products.find(x => x.id === u.product_id); if (up) { addP(up, u); $('#dq').value = ''; return true; } return false; }, onPick: p => { addP(p); $('#dq').value = ''; } });
  $('#dscan').onclick = async () => { const c = await scanCode(); if (!c) return; const p = S.products.find(x => x.barcode === c || x.code === c.toUpperCase()); if (p) return addP(p); const u = UN.find(x => x.barcode && x.barcode === c), up = u && S.products.find(x => x.id === u.product_id); if (up) addP(up, u); else toast('Không có hàng mã ' + c, true); };
  const dg = $('#dgrp'); if (dg) dg.onclick = async () => {
    await loadCats();
    const sh = openModal(`${modalHead('Thêm hàng theo nhóm')}<div class="serl">${S.cats.map(c => `<label class="chk"><input type="checkbox" value="${c.id}"> ${esc(c.name)} <span class="mute small">(${plist().filter(p => p.category_id === c.id).length})</span></label>`).join('') || '<p class="mute">Chưa có nhóm hàng.</p>'}</div><div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="gok">Thêm</button></div>`);
    $('#gok', sh).onclick = () => { const ids = $$('.serl input:checked', sh).map(i => +i.value); let n = 0;
      plist().filter(p => ids.includes(p.category_id)).forEach(p => { if (!D.items.find(i => i.p.id === p.id)) { const it = { p }; cfg.cols.forEach(c => { it[c.k] = c.def ? c.def(p) : null; }); D.items.push(it); n++; } });
      closeModal(); toast('Đã thêm ' + n + ' mặt hàng'); drawItems(); drawSide(); };
  };
  const da = $('#dall'); if (da) da.onclick = () => { plist().forEach(p => { if (!D.items.find(i => i.p.id === p.id)) { const n = { p }; cfg.cols.forEach(c => { n[c.k] = c.def ? c.def(p) : null; }); D.items.push(n); } }); drawItems(); drawSide(); };
  // Nhập dòng hàng từ Excel: cột "Mã hàng" (hoặc "Mã vạch"), "Số lượng", "Đơn giá" (nếu phiếu có giá)
  $('#dtpl').onclick = () => exportXlsx('mau-nhap-dong-hang', plist().slice(0, 3).map(p => ({ 'Mã hàng': p.code, 'Tên hàng (không bắt buộc)': p.name, [qc.t]: 1, ...(mc ? { [mc.t]: mc.def ? mc.def(p) : 0 } : {}) })));
  $('#dimp').onclick = () => $('#dimpf').click();
  $('#dimpf').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const rows = await readXlsx(f), miss = []; let n = 0;
      const pick = (r, ...ks) => { for (const k of ks) for (const kk of Object.keys(r)) if (kk.trim().toLowerCase() === k.toLowerCase() && String(r[kk]).trim() !== '') return r[kk]; return undefined; };
      for (const r of rows) {
        const code = String(pick(r, 'Mã hàng', 'Mã', 'Mã vạch', 'code', 'barcode') ?? '').trim(); if (!code) continue;
        const p = plist().find(x => x.code.toUpperCase() === code.toUpperCase() || (x.barcode && x.barcode === code)); if (!p) { miss.push(code); continue; }
        const qv = parseQty(String(pick(r, qc.t, 'Số lượng', 'SL', 'Thực tế', 'qty') ?? '1')); if (!(qv > 0) && qc.k !== 'actual') continue;
        let it = D.items.find(i => i.p.id === p.id);
        if (!it) { it = { p }; cfg.cols.forEach(c => { it[c.k] = c.def ? c.def(p) : (c.type === 'qty' ? 1 : 0); }); D.items.push(it); }
        it[qc.k] = qv;
        if (mc) { const mv = pick(r, mc.t, 'Đơn giá', 'Giá', 'Giá nhập', 'cost', 'price'); if (mv !== undefined) it[mc.k] = parseMoney(String(mv)); }
        n++;
      }
      drawItems(); drawSide();
      toast(`Đã thêm ${n} dòng hàng${miss.length ? ` – không tìm thấy ${miss.length} mã: ${miss.slice(0, 5).join(', ')}${miss.length > 5 ? '…' : ''}` : ''}`, !!miss.length);
    } catch (er) { fail(er); }
  };
  const kh = e => { if (!$('#dq')) return document.removeEventListener('keydown', kh); if (e.key === 'F3') { e.preventDefault(); $('#dq').focus(); } };
  document.addEventListener('keydown', kh);
  drawItems(); drawSide();
  if (matchMedia('(pointer:fine)').matches) $('#dq').focus();
}

// ======================= DANH SÁCH HÀNG HÓA =======================
const HH = {};
export const KIND = { hang: 'Hàng hóa', dichvu: 'Dịch vụ', combo: 'Combo - đóng gói' };
export async function pageProducts(m, qs) {
  await Promise.all([loadProducts(), loadCats(), ensure('s')]);
  if (qs.get('f')) HH.stock = qs.get('f');
  const gv = can('gia_von'), edit = can('hang');
  let reserved = {}, sold = {}, psup = {};
  try {
    const os = ok(await sb.from('bh_orders').select('id').in('status', ['tam', 'xac_nhan']));
    if (os.length) ok(await sb.from('bh_order_items').select('product_id,qty,rate').in('order_id', os.map(o => o.id))).forEach(i => { reserved[i.product_id] = (reserved[i.product_id] || 0) + i.qty * (i.rate || 1); });
    [sold, psup] = await Promise.all([rpc('bh_sales_qty', { p_days: 30 }), rpc('bh_product_suppliers')]);
  } catch (e) { /* bỏ qua */ }
  const daysLeft = p => { if (!p.track_stock || p.kind !== 'hang') return null; const q = sold[p.id]; if (!q) return null; return Math.max(0, Math.floor(p.stock / (q / 30))); };
  const locs = [...new Set(S.products.map(p => p.location).filter(Boolean))].sort();
  const after = async () => { await loadProducts(); api.reload(); };
  const api = listPage(m, {
    title: 'Hàng hóa', key: 'hanghoa', state: HH, placeholder: 'Theo mã, tên hàng',
    filters: [
      { k: 'cat', t: 'Nhóm hàng', type: 'select', def: '', options: [['', 'Chọn nhóm hàng'], ...S.cats.map(c => [String(c.id), c.name])], link: edit ? { t: 'Tạo mới', fn: () => { location.hash = '#/nhomhang'; } } : null },
      { k: 'stock', t: 'Tồn kho', type: 'select', hint: 'Tiêu chí tồn', def: 'all', options: [['all', 'Tất cả'], ['low', 'Dưới định mức tồn'], ['in', 'Còn hàng trong kho'], ['out', 'Hết hàng trong kho']] },
      { k: 'soon', t: 'Dự kiến hết hàng', type: 'select', def: '', options: [['', 'Toàn thời gian'], ['0', 'Đã hết'], ['7', 'Trong 7 ngày tới'], ['30', 'Trong 30 ngày tới']] },
      { k: 'created', t: 'Thời gian tạo', type: 'time', def: 'all' },
      { k: 'sup', t: 'Nhà cung cấp', type: 'select', def: '', options: [['', 'Chọn nhà cung cấp'], ...S.suppliers.map(x => [String(x.id), x.name])] },
      { k: 'loc', t: 'Vị trí', type: 'select', def: '', options: [['', 'Chọn vị trí'], ...locs.map(l => [l, l])] },
      { k: 'attr', t: 'Thuộc tính', type: 'text', def: '', placeholder: 'vd: Đỏ, size M, vị dâu' },
      { k: 'kind', t: 'Loại hàng', type: 'select', def: '', options: [['', 'Chọn loại hàng'], ...Object.entries(KIND)] },
      { k: 'direct', t: 'Bán trực tiếp', type: 'pills', def: '', options: [['', 'Tất cả'], ['1', 'Được bán'], ['0', 'Không']] },
      { k: 'act', t: 'Trạng thái hàng hóa', type: 'pills', def: '1', options: [['', 'Tất cả'], ['1', 'Đang kinh doanh'], ['0', 'Ngừng kinh doanh']] }
    ],
    actions: `${edit ? `<button class="btn ol" id="padd">+ Tạo mới ${icon('chev')}</button><button class="btn ol" id="pimp">${icon('upload')} Import file</button>` : ''}<button class="btn ol" id="pexp">${icon('download')} Xuất file</button>`,
    load: async () => S.products,
    keys: p => [p.name, p.code, p.barcode],
    filter: (rows, st) => rows.filter(p => (st.act === '' || String(+p.active) === st.act) && (!st.cat || String(p.category_id) === st.cat) && (!st.attr || norm(Object.entries(p.attrs || {}).map(([k, v]) => k + ' ' + v).join(' ')).includes(norm(st.attr)))
      && (st.stock !== 'in' || p.stock > 0) && (st.stock !== 'out' || (p.track_stock && p.stock <= 0)) && (st.stock !== 'low' || (p.track_stock && p.stock <= p.min_stock))
      && (!st.kind || p.kind === st.kind) && (!st.loc || p.location === st.loc) && (st.direct === '' || String(+p.sell_direct) === st.direct)
      && (!st.sup || (psup[p.id] || []).map(String).includes(st.sup)) && inTime(p.created_at, st.created)
      && (st.soon === '' || (() => { const d = daysLeft(p); return st.soon === '0' ? p.track_stock && p.stock <= 0 : d != null && d <= +st.soon; })())),
    star: { get: p => p.star, toggle: async p => { ok(await sb.from('bh_products').update({ star: !p.star }).eq('id', p.id)); p.star = !p.star; } },
    bulk: edit ? [
      { t: 'In tem mã', fn: rows => printLabels(rows) },
      { t: 'Chuyển nhóm hàng', fn: rows => bulkSet(rows, 'cat', after) },
      { t: 'Cập nhật vị trí', fn: rows => bulkSet(rows, 'loc', after) },
      { t: 'Hiện trên website', fn: async rows => { try { const n = await rpc('bh_products_bulk', { p: { ids: rows.map(r => r.id), online: true } }); toast(`Đã cho ${n} hàng hiện trên website`); after(); } catch (e) { fail(e); } } },
      { t: 'Ẩn khỏi website', fn: async rows => { try { const n = await rpc('bh_products_bulk', { p: { ids: rows.map(r => r.id), online: false } }); toast(`Đã ẩn ${n} hàng khỏi website`); after(); } catch (e) { fail(e); } } },
      { t: 'Ngừng kinh doanh', fn: async rows => { ok(await sb.from('bh_products').update({ active: false }).in('id', rows.map(r => r.id))); toast('Đã ngừng kinh doanh ' + rows.length + ' hàng'); after(); } },
      { t: 'Cho phép kinh doanh', fn: async rows => { ok(await sb.from('bh_products').update({ active: true }).in('id', rows.map(r => r.id))); toast('Đã cập nhật'); after(); } },
      ...(isAdmin() ? [{ t: 'Xóa', danger: 1, fn: async rows => { if (!await confirmBox(`Xóa <b>${rows.length}</b> hàng hóa đã chọn?`, 'Xóa')) return; ok(await sb.from('bh_products').delete().in('id', rows.map(r => r.id))); toast('Đã xóa'); after(); } }] : [])
    ] : [{ t: 'In tem mã', fn: rows => printLabels(rows) }],
    cols: () => [{ t: '', c: 'imgc', r: p => p.image ? `<img class="thumb" src="${imgUrl(p.image)}" alt="" loading="lazy">` : `<span class="thumb ph">${icon('image')}</span>` },
      { t: 'Mã hàng', r: p => esc(p.code) }, { t: 'Tên hàng', r: p => esc(p.name) + (p.kind !== 'hang' ? ` <span class="bdg">${KIND[p.kind]}</span>` : '') },
      { t: 'Nhóm hàng', hide: 1, r: p => esc(catName(p.category_id)) }, { t: 'Mã vạch', hide: 1, r: p => esc(p.barcode) }, { t: 'Đơn vị tính', hide: 1, r: p => esc(p.unit) }, { t: 'Vị trí', hide: 1, r: p => esc(p.location) }, { t: 'Thuộc tính', hide: 1, r: p => esc(Object.entries(p.attrs || {}).map(([k, v]) => k + ': ' + v).join(', ')) },
      { t: 'Giá bán', n: 1, r: p => money(p.price) }, ...(gv ? [{ t: 'Giá vốn', n: 1, r: p => money(p.cost) }] : []),
      { t: 'Tồn kho', n: 1, r: p => p.track_stock && p.kind === 'hang' ? `<span class="${p.stock <= 0 ? 'red' : p.stock <= p.min_stock ? 'amber' : ''}">${qtyF(p.stock)}</span>` : '—' },
      { t: 'Khách đặt', n: 1, r: p => qtyF(reserved[p.id] || 0) }, { t: 'Thời gian tạo', r: p => dt(p.created_at) },
      { t: 'Dự kiến hết hàng', r: p => { const d = daysLeft(p); return p.track_stock && p.kind === 'hang' && p.stock <= 0 && sold[p.id] ? '0 ngày' : d == null ? '---' : d + ' ngày'; } }],
    foot: l => ['', '', '', '', '', '', '', '', '', ...(gv ? [''] : []), qtyF(l.filter(p => p.track_stock && p.kind === 'hang').reduce((s, p) => s + +p.stock, 0)), qtyF(l.reduce((s, p) => s + (reserved[p.id] || 0), 0)), '---', '---'],
    emptyTitle: 'Chưa có hàng hóa', empty: S.products.length ? 'Không tìm thấy hàng hóa phù hợp.' : 'Bấm “+ Tạo mới” hoặc “Import file” để thêm hàng hóa.',
    detail: (p, box) => productDetail(p, box, after),
    bind: root => {
      const a = $('#padd', root); if (a) dropBtn(a, [['Hàng hóa', () => productForm(null, after, 'hang')], ['Dịch vụ', () => productForm(null, after, 'dichvu')], ['Combo - đóng gói', () => productForm(null, after, 'combo')]]);
      const im = $('#pimp', root); if (im) im.onclick = () => importProducts(after);
      $('#pexp', root).onclick = () => exportXlsx('danh-sach-hang-hoa', S.products.map(p => ({ 'Loại hàng': KIND[p.kind], 'Mã hàng': p.code, 'Mã vạch': p.barcode, 'Tên hàng': p.name, 'Nhóm hàng': catName(p.category_id), 'Đơn vị': p.unit, 'Giá bán': p.price, ...(gv ? { 'Giá vốn': p.cost } : {}), 'Tồn kho': p.track_stock ? +p.stock : '', 'Tồn tối thiểu': +p.min_stock, 'Vị trí': p.location, 'Đang kinh doanh': p.active ? 'Có' : 'Không', 'Thời gian tạo': dt(p.created_at) })));
    }
  });
}
// Cập nhật hàng loạt: nhóm hàng hoặc vị trí
function bulkSet(rows, what, after) {
  const cat = what === 'cat', locs = [...new Set(S.products.map(p => p.location).filter(Boolean))].sort();
  const sh = openModal(`${modalHead(cat ? 'Chuyển nhóm hàng' : 'Cập nhật vị trí', rows.length + ' hàng hóa đã chọn')}
    ${cat ? `<label class="f"><span>Nhóm hàng mới</span><select id="bsv"><option value="">— Không thuộc nhóm nào —</option>${S.cats.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label>`
      : `<label class="f"><span>Vị trí mới</span><input id="bsv" list="bsl" placeholder="Vd: Kệ A1, Tủ lạnh 2"><datalist id="bsl">${locs.map(l => `<option value="${esc(l)}">`).join('')}</datalist></label>`}
    <p class="err" id="bserr"></p><div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="bsok">Cập nhật</button></div>`);
  $('#bsok', sh).onclick = async e => {
    busy(e.target, true); const v = $('#bsv', sh).value;
    try { const n = await rpc('bh_products_bulk', { p: { ids: rows.map(r => r.id), ...(cat ? { category_id: v ? +v : null } : { location: v.trim() }) } }); closeModal(); toast(`Đã cập nhật ${n} hàng hóa`); after(); }
    catch (er) { $('#bserr', sh).textContent = er.message; busy(e.target, false); }
  };
}
async function productDetail(p, box, after) {
  const gv = can('gia_von'), edit = can('hang');
  const [units, combo] = await Promise.all([sb.from('bh_product_units').select('*').eq('product_id', p.id).then(ok), p.kind === 'combo' ? sb.from('bh_combo_items').select('*').eq('combo_id', p.id).then(ok) : []]);
  await detailTabs(box, {
    title: `${esc(p.name)} <span class="mute">${esc(p.code)}</span>`,
    tabs: [
      ['info', 'Thông tin', el => { setTimeout(() => { const a = $('#fmadd', el); if (a) a.onclick = () => familyAdd(p, after); const b2 = $('#fmprice', el); if (b2) b2.onclick = () => familyPrice(p, after); }, 0); el.innerHTML = `<div class="pinfo">${p.image ? `<img class="pimg" src="${imgUrl(p.image)}" alt="">` : `<div class="pimg ph">${icon('image')}</div>`}<div class="grow">${kvGrid([['Mã hàng', esc(p.code)], ['Mã vạch', esc(p.barcode || '—')], ['Loại hàng', KIND[p.kind]], ['Nhóm hàng', esc(catName(p.category_id) || '—')], ['Đơn vị tính', esc(p.unit || '—')], ['Vị trí', esc(p.location || '—')], ['Giá bán', money(p.price)], gv && ['Giá vốn', money(p.kind === 'combo' ? combo.reduce((s, c) => s + ((S.products.find(x => x.id === c.product_id) || {}).cost || 0) * c.qty, 0) : p.cost)], ['Tồn kho', p.track_stock && p.kind === 'hang' ? qtyF(p.stock) : 'Không theo dõi'], ['Định mức tồn ít nhất', qtyF(p.min_stock)], p.warranty_months > 0 && ['Bảo hành', p.warranty_months + ' tháng'], ['Bán trực tiếp', p.sell_direct ? 'Có' : 'Không'], ['Bán online', p.online ? 'Có' : 'Không'], ['Trạng thái', p.active ? 'Đang kinh doanh' : 'Ngừng kinh doanh'], ['Người tạo', esc(nameOf(p.created_by) || '—')], p.note && ['Mô tả', esc(p.note)]])}
        ${units.length ? `<h3>Đơn vị quy đổi</h3>${table(units, [{ t: 'Đơn vị', k: 'unit' }, { t: 'Quy đổi', n: 1, r: u => `= ${qtyF(u.rate)} ${esc(p.unit)}` }, { t: 'Giá bán', n: 1, r: u => money(u.price) }, { t: 'Mã vạch', k: 'barcode' }]).html}` : ''}
        ${p.family && edit ? `<div class="row" style="gap:6px;margin-top:10px"><button class="btn sm ol" id="fmadd">+ Thêm loại hàng cùng loại</button><button class="btn sm ol" id="fmprice">Đổi giá cả nhóm cùng loại</button></div>` : ''}
        ${p.family ? `<h3>Hàng cùng loại</h3>${table(S.products.filter(x => x.family === p.family), [{ t: 'Mã hàng', k: 'code' }, { t: 'Tên', k: 'name' }, { t: 'Giá bán', n: 1, r: x => money(x.price) }, { t: 'Tồn kho', n: 1, r: x => qtyF(x.stock) }]).html}` : ''}
        ${combo.length ? `<h3>Thành phần combo</h3>${table(combo, [{ t: 'Hàng thành phần', r: c => esc((S.products.find(x => x.id === c.product_id) || {}).name || '?') }, { t: 'Số lượng', n: 1, r: c => qtyF(c.qty) }]).html}` : ''}</div></div>`; }],
      ...(p.kind === 'hang' ? [['bom', 'Định lượng', async el => { const { bomHtml } = await import('./batch5.js'); await bomHtml(p, el); }]] : []),
      ...(p.kind === 'hang' && p.track_lot ? [['lots', 'Lô - Hạn sử dụng', async el => { const { lotsHtml } = await import('./extra.js'); el.innerHTML = await lotsHtml(p); }]] : []),
      ...(p.kind === 'hang' && p.track_serial ? [['serials', 'Serial/IMEI', async el => { const { serialsHtml } = await import('./extra.js'); el.innerHTML = await serialsHtml(p); }]] : []),
      ...(p.kind === 'hang' && S.multi ? [['bstock', 'Tồn kho chi nhánh', async el => { const { branchStockHtml } = await import('./branch.js'); el.innerHTML = await branchStockHtml(p); }]] : []),
      ...(p.kind === 'hang' ? [['moves', 'Thẻ kho', async el => {
        let qm = sb.from('bh_moves').select('*').eq('product_id', p.id); if (S.multi) qm = qm.eq('branch_id', S.branch);
        const mv = ok(await qm.order('created_at', { ascending: false }).limit(1000));
        const kinds = [...new Set(mv.map(x => x.kind))];
        let fk = '', fq = '';
        const draw = () => {
          const l = mv.filter(x => (!fk || x.kind === fk) && (!fq || (x.ref || '').toLowerCase().includes(fq.toLowerCase())));
          $('#tkb', el).innerHTML = table(l, [{ t: 'Chứng từ', r: x => `<b>${esc(x.ref)}</b>` }, { t: 'Thời gian', r: x => dt(x.created_at) }, { t: 'Loại giao dịch', r: x => esc(MOVE_KIND[x.kind] || x.kind) }, { t: 'Số lượng', n: 1, r: x => `<span class="${x.change < 0 ? 'red' : 'green'}">${x.change > 0 ? '+' : ''}${qtyF(x.change)}</span>` }, { t: 'Tồn cuối', n: 1, r: x => qtyF(x.after) }, { t: 'Người tạo', r: x => esc(nameOf(x.staff)) }, { t: 'Ghi chú', r: x => esc(x.note || '') }], { empty: 'Chưa có giao dịch kho', limit: 1000 }).html;
          return l;
        };
        el.innerHTML = `<div class="row" style="gap:6px;margin-bottom:6px"><div class="srch grow">${icon('search')}<input id="tkq" placeholder="Tìm theo mã chứng từ"></div><select id="tkk" class="sm"><option value="">Tất cả loại giao dịch</option>${kinds.map(k => `<option value="${k}">${esc(MOVE_KIND[k] || k)}</option>`).join('')}</select><button class="btn ol" id="tkx">${icon('download')} Xuất file</button></div><div id="tkb"></div>`;
        $('#tkq', el).oninput = e => { fq = e.target.value.trim(); draw(); }; $('#tkk', el).onchange = e => { fk = e.target.value; draw(); };
        $('#tkx', el).onclick = () => exportXlsx('the-kho-' + p.code, draw().map(x => ({ 'Chứng từ': x.ref, 'Thời gian': dt(x.created_at), 'Loại giao dịch': MOVE_KIND[x.kind] || x.kind, 'Số lượng': +x.change, 'Tồn cuối': +x.after, 'Người tạo': nameOf(x.staff), 'Ghi chú': x.note || '' })));
        draw();
      }]] : []),
      ['phist', 'Lịch sử giá', async el => {
        const [h, pb] = await Promise.all([sb.from('bh_price_history').select('*').eq('product_id', p.id).order('created_at', { ascending: false }).limit(300).then(ok), sb.from('bh_pricebooks').select('id,name').then(ok)]);
        const F = { price: 'Giá bán chung', cost: 'Giá vốn', pb: 'Bảng giá' }, pbn = id => (pb.find(b => b.id === id) || {}).name || '(bảng giá đã xóa)';
        el.innerHTML = table(h, [{ t: 'Thời gian', r: x => dt(x.created_at) }, { t: 'Loại giá', r: x => x.field === 'pb' ? 'Bảng giá: ' + esc(pbn(x.pricebook_id)) : F[x.field] }, { t: 'Giá cũ', n: 1, r: x => x.old_value == null ? '<span class="mute">—</span>' : money(x.old_value) }, { t: 'Giá mới', n: 1, r: x => x.new_value == null ? '<span class="mute">Bỏ khỏi bảng giá</span>' : `<b>${money(x.new_value)}</b>` }, { t: 'Chênh lệch', n: 1, r: x => x.old_value != null && x.new_value != null ? `<span class="${x.new_value > x.old_value ? 'green' : 'red'}">${x.new_value > x.old_value ? '+' : ''}${money(x.new_value - x.old_value)}</span>` : '' }, { t: 'Người đổi', r: x => esc(x.staff ? nameOf(x.staff) : 'Hệ thống') }], { empty: 'Chưa có thay đổi giá nào (lịch sử được ghi từ bây giờ)' }).html
          + '<p class="mute small">Giá vốn tự thay đổi khi nhập hàng (tính bình quân). Chỉ người được xem giá vốn mới thấy dòng giá vốn.</p>';
      }],
      ['price', 'Bảng giá', async el => {
        const pb = ok(await sb.from('bh_pricebooks').select('*').order('name')), items = ok(await sb.from('bh_pricebook_items').select('*').eq('product_id', p.id));
        el.innerHTML = table(pb, [{ t: 'Bảng giá', r: b => esc(b.name) }, { t: 'Giá', n: 1, r: b => { const x = items.find(i => i.pricebook_id === b.id); return x ? money(x.price) : `<span class="mute">${money(p.price)} (giá chung)</span>`; } }], { empty: 'Chưa có bảng giá riêng. Tạo ở Hàng hóa → Thiết lập giá.' }).html;
      }]
    ],
    actions: `<button class="btn ol" data-a="label">${icon('print')} In tem mã</button>${edit ? `${isAdmin() ? '<button class="btn danger ghost" data-a="del">Xóa</button>' : ''}<button class="btn ol" data-a="copy">Sao chép</button><button class="btn ol" data-a="toggle">${p.active ? 'Ngừng kinh doanh' : 'Cho phép kinh doanh'}</button><button class="btn pri" data-a="edit">Cập nhật</button>` : ''}`,
    bind: el => {
      const b = a => $(`.dact [data-a=${a}]`, el);
      b('label').onclick = () => printLabels([p]);
      if (!edit) return;
      b('edit').onclick = () => productForm(p, after);
      b('copy').onclick = () => productForm({ ...p, id: null, code: '', barcode: '', name: p.name + ' (sao chép)', stock: 0, image: p.image }, after, p.kind, { units, combo });
      b('toggle').onclick = async () => { try { ok(await sb.from('bh_products').update({ active: !p.active }).eq('id', p.id)); toast(p.active ? 'Đã ngừng kinh doanh' : 'Đã cho kinh doanh lại'); after(); } catch (e) { fail(e); } };
      const d = b('del'); if (d) d.onclick = async () => { if (!await confirmBox(`Xóa hàng <b>${esc(p.name)}</b>? Hóa đơn cũ vẫn giữ tên hàng. Muốn tạm dừng bán hãy chọn “Ngừng kinh doanh”.`, 'Xóa')) return; try { ok(await sb.from('bh_products').delete().eq('id', p.id)); toast('Đã xóa'); after(); } catch (e) { fail(e); } };
    }
  });
}
async function catId(name) {
  name = String(name || '').trim(); if (!name) return null;
  let c = S.cats.find(x => x.name.toLowerCase() === name.toLowerCase());
  if (!c) { c = ok(await sb.from('bh_categories').insert({ name }).select().single()); S.cats.push(c); }
  return c.id;
}
export async function productForm(p, after, kind = 'hang', copyFrom = null) {
  const gv = can('gia_von'), isNew = !p || !p.id;
  p = p || { code: '', barcode: '', name: '', unit: '', price: 0, cost: 0, stock: 0, min_stock: 0, track_stock: kind === 'hang', active: true, note: '', category_id: null, kind, location: '', sell_direct: true, online: true, image: '' };
  kind = p.kind || kind;
  let units = copyFrom ? copyFrom.units.map(u => ({ ...u, id: null })) : isNew ? [] : ok(await sb.from('bh_product_units').select('*').eq('product_id', p.id).order('rate'));
  let combo = copyFrom ? copyFrom.combo.map(c => ({ ...c })) : (!isNew && kind === 'combo') ? ok(await sb.from('bh_combo_items').select('*').eq('combo_id', p.id)) : [];
  let image = p.image || '';
  const title = (isNew ? 'Thêm ' : 'Sửa ') + KIND[kind].toLowerCase();
  const sh = openModal(`${modalHead(title, isNew ? '' : esc(p.code))}
    <div class="tabs sm"><button class="tab on" data-t="info">Thông tin</button>${kind === 'combo' ? '<button class="tab" data-t="combo">Thành phần</button>' : ''}${kind === 'hang' ? '<button class="tab" data-t="units">Đơn vị tính</button>' : ''}${kind === 'hang' && isNew ? '<button class="tab" data-t="attrs">Thuộc tính</button>' : ''}<button class="tab" data-t="desc">Mô tả</button></div>
    <form id="pform"><div class="fpane" data-t="info"><div class="pform">
      <label class="imgup">${image ? `<img src="${imgUrl(image)}" alt="">` : `<span>${icon('image')}<small>Thêm ảnh</small></span>`}<input type="file" accept="image/*" id="pimgf" hidden></label>
      <div class="fgrid grow">
      <label class="f"><span>Mã hàng</span><input name="code" value="${esc(p.code)}" placeholder="Mã hàng tự động"></label>
      <label class="f"><span>Mã vạch</span><div class="row"><input name="barcode" class="grow" value="${esc(p.barcode)}"><button type="button" class="btn icon" id="pbs" title="Quét">${icon('scan')}</button></div></label>
      <label class="f span2"><span>Tên hàng *</span><input name="name" value="${esc(p.name)}" required></label>
      <label class="f"><span>Nhóm hàng</span><input name="cat" list="catl" value="${esc(catName(p.category_id))}" placeholder="Chọn hoặc gõ nhóm mới"><datalist id="catl">${S.cats.map(c => `<option value="${esc(c.name)}">`).join('')}</datalist></label>
      <label class="f"><span>${kind === 'hang' ? 'Đơn vị cơ bản' : 'Đơn vị tính'}</span><input name="unit" value="${esc(p.unit)}" placeholder="cái, lon, kg…"></label>
      ${gv && kind !== 'combo' ? `<label class="f"><span>Giá vốn</span><input name="cost" class="money" value="${money(p.cost)}"></label>` : ''}
      <label class="f"><span>Giá bán</span><input name="price" class="money" value="${money(p.price)}"></label>
      ${kind === 'hang' ? `<label class="f"><span>${isNew ? 'Tồn kho ban đầu' : 'Tồn kho'}</span><input name="stock" value="${qtyF(p.stock)}" inputmode="decimal" ${isNew ? '' : 'readonly'}>${isNew ? '' : '<small class="mute">Đổi tồn bằng Nhập hàng, Kiểm kho, Xuất hủy</small>'}</label>
      <label class="f"><span>Định mức tồn ít nhất</span><input name="min" value="${qtyF(p.min_stock)}" inputmode="decimal"></label><label class="f"><span>Thời hạn bảo hành (tháng)</span><input name="warranty" value="${p.warranty_months || ''}" inputmode="numeric" placeholder="0 = không bảo hành"></label>
      <label class="f"><span>Vị trí</span><input name="loc" list="locl" value="${esc(p.location)}" placeholder="vd: Kệ A1"><datalist id="locl">${[...new Set(S.products.map(x => x.location).filter(Boolean))].map(l => `<option value="${esc(l)}">`).join('')}</datalist></label>` : ''}
      <div class="span2 chks"><label class="chk"><input type="checkbox" name="direct" ${p.sell_direct ? 'checked' : ''}> Bán trực tiếp</label><label class="chk"><input type="checkbox" name="online" ${p.online ? 'checked' : ''}> Bán trên website</label>${kind === 'hang' ? `<label class="chk"><input type="checkbox" name="track" ${p.track_stock ? 'checked' : ''}> Theo dõi tồn kho</label><label class="chk"><input type="checkbox" name="lot" ${p.track_lot ? 'checked' : ''}> Quản lý theo lô, hạn sử dụng</label><label class="chk"><input type="checkbox" name="serial" ${p.track_serial ? 'checked' : ''}> Quản lý Serial/IMEI</label>` : ''}</div>
    </div></div></div>
    ${kind === 'combo' ? `<div class="fpane" data-t="combo" hidden><p class="mute small">Khi bán combo, kho sẽ trừ các hàng thành phần.</p><div class="srch">${icon('search')}<input id="cbq" placeholder="Tìm hàng thành phần"></div><div id="cbl"></div></div>` : ''}
    ${kind === 'hang' ? `<div class="fpane" data-t="units" hidden><p class="mute small">Vd: đơn vị cơ bản là “lon”, thêm “thùng” = 24 lon. Khi bán theo thùng, kho tự trừ 24 lon.</p><div id="unl"></div><button type="button" class="btn ol" id="unadd">+ Thêm đơn vị</button></div>` : ''}
    ${kind === 'hang' && isNew ? `<div class="fpane" data-t="attrs" hidden><p class="mute small">Hàng có nhiều loại (màu, size, vị…)? Thêm thuộc tính, phần mềm tạo sẵn từng loại hàng với mã và tồn kho riêng.</p><div id="atl"></div><button type="button" class="btn ol" id="atadd">+ Thêm thuộc tính</button><div id="atv" class="mt"></div></div>` : ''}
    <div class="fpane" data-t="desc" hidden><label class="f"><span>Mô tả (hiện trên website bán hàng)</span><textarea name="note" rows="5">${esc(p.note)}</textarea></label></div>
    <p class="err" id="perr"></p></form>
    <div class="mfoot"><button class="btn" data-close>Bỏ qua</button>${isNew ? '<button class="btn ol" id="psave2">Lưu & Thêm mới</button>' : ''}<button class="btn pri" id="psave">Lưu</button></div>`, { wide: true });
  moneyInputs(sh);
  $$('.tabs .tab', sh).forEach(b => b.onclick = () => { $$('.tabs .tab', sh).forEach(x => x.classList.toggle('on', x === b)); $$(".fpane", sh).forEach(t => { t.hidden = t.dataset.t !== b.dataset.t; }); });
  $('#pbs', sh).onclick = async () => { const c = await scanCode(); if (c) $('[name=barcode]', sh).value = c; };
  $('#pimgf', sh).onchange = async e => { const f = e.target.files[0]; if (!f) return; const lb = $('.imgup', sh); lb.classList.add('loading'); try { image = await uploadImage(f); lb.innerHTML = `<img src="${imgUrl(image)}" alt=""><input type="file" accept="image/*" id="pimgf" hidden>`; $('#pimgf', sh).onchange = e.target.onchange; } catch (er) { fail(er); } lb.classList.remove('loading'); };
  const drawUnits = () => { const el = $('#unl', sh); if (!el) return; el.innerHTML = units.length ? `<table class="dt"><thead><tr><th>Tên đơn vị</th><th class="n">Giá trị quy đổi</th><th class="n">Giá bán</th><th>Mã vạch</th><th></th></tr></thead><tbody>${units.map((u, i) => `<tr><td><input class="u_n" data-i="${i}" value="${esc(u.unit)}" placeholder="thùng"></td><td class="n"><input class="sm u_r" data-i="${i}" value="${qtyF(u.rate)}" inputmode="decimal"></td><td class="n"><input class="sm money u_p" data-i="${i}" value="${money(u.price)}"></td><td><input class="u_b" data-i="${i}" value="${esc(u.barcode || '')}"></td><td><button type="button" class="cx" data-x="${i}">×</button></td></tr>`).join('')}</tbody></table>` : '<p class="mute">Chưa có đơn vị quy đổi.</p>'; moneyInputs(el);
    $$('.u_n', el).forEach(i => i.onchange = () => { units[+i.dataset.i].unit = i.value.trim(); }); $$('.u_r', el).forEach(i => i.onchange = () => { units[+i.dataset.i].rate = parseQty(i.value) || 1; }); $$('.u_p', el).forEach(i => i.onchange = () => { units[+i.dataset.i].price = parseMoney(i.value); }); $$('.u_b', el).forEach(i => i.onchange = () => { units[+i.dataset.i].barcode = i.value.trim(); });
    $$('[data-x]', el).forEach(x => x.onclick = () => { units.splice(+x.dataset.x, 1); drawUnits(); }); };
  const ua = $('#unadd', sh); if (ua) ua.onclick = () => { units.push({ unit: '', rate: 1, price: 0, barcode: '' }); drawUnits(); };
  drawUnits();
  const drawCombo = () => { const el = $('#cbl', sh); if (!el) return; el.innerHTML = combo.length ? `<table class="dt"><thead><tr><th>Hàng thành phần</th><th class="n">Số lượng</th>${gv ? '<th class="n">Giá vốn</th>' : ''}<th></th></tr></thead><tbody>${combo.map((c, i) => { const pp = S.products.find(x => x.id === c.product_id) || {}; return `<tr><td>${esc(pp.name || '?')}</td><td class="n"><input class="sm c_q" data-i="${i}" value="${qtyF(c.qty)}"></td>${gv ? `<td class="n">${money((pp.cost || 0) * c.qty)}</td>` : ''}<td><button type="button" class="cx" data-x="${i}">×</button></td></tr>`; }).join('')}</tbody></table>${gv ? `<p class="mute small">Giá vốn combo: <b>${money(combo.reduce((s, c) => s + ((S.products.find(x => x.id === c.product_id) || {}).cost || 0) * c.qty, 0))}</b></p>` : ''}` : '<p class="mute">Chưa có hàng thành phần.</p>';
    $$('.c_q', el).forEach(i => i.onchange = () => { combo[+i.dataset.i].qty = parseQty(i.value) || 1; drawCombo(); }); $$('[data-x]', el).forEach(x => x.onclick = () => { combo.splice(+x.dataset.x, 1); drawCombo(); }); };
  if (kind === 'combo') { picker($('#cbq', sh), { list: () => S.products.filter(x => x.kind === 'hang' && x.active), text: x => x.name, keys: x => x.code, sub: x => esc(x.code), openOnFocus: false, onPick: x => { const c = combo.find(y => y.product_id === x.id); if (c) c.qty++; else combo.push({ product_id: x.id, qty: 1 }); $('#cbq', sh).value = ''; drawCombo(); } }); drawCombo(); }
  let attrs = [], variants = [];
  const combos = () => attrs.filter(a => a.name && a.values.length).reduce((acc, a) => acc.flatMap(c => a.values.map(v => ({ ...c, [a.name]: v }))), [{}]).filter(c => Object.keys(c).length);
  const drawAttrs = () => {
    const el = $('#atl', sh); if (!el) return;
    el.innerHTML = attrs.map((a, i) => `<div class="row mt"><input class="at_n" data-i="${i}" value="${esc(a.name)}" placeholder="Tên thuộc tính (vd: Màu)"><input class="at_v grow" data-i="${i}" value="${esc(a.values.join(', '))}" placeholder="Giá trị, cách nhau dấu phẩy (vd: Đỏ, Xanh)"><button type="button" class="cx" data-x="${i}">×</button></div>`).join('');
    $$('.at_n', el).forEach(x => x.onchange = () => { attrs[+x.dataset.i].name = x.value.trim(); drawVar(); });
    $$('.at_v', el).forEach(x => x.onchange = () => { attrs[+x.dataset.i].values = x.value.split(',').map(v => v.trim()).filter(Boolean); drawVar(); });
    $$('[data-x]', el).forEach(x => x.onclick = () => { attrs.splice(+x.dataset.x, 1); drawAttrs(); drawVar(); });
  };
  const drawVar = () => {
    const el = $('#atv', sh); if (!el) return;
    const cs = combos(), f = $('#pform', sh), price = parseMoney(f.elements.price.value), cost = f.elements.cost ? parseMoney(f.elements.cost.value) : 0;
    variants = cs.map((c, i) => ({ attrs: c, price: (variants[i] && variants[i].key === JSON.stringify(c)) ? variants[i].price : price, cost, barcode: (variants[i] && variants[i].key === JSON.stringify(c)) ? variants[i].barcode : '', stock: (variants[i] && variants[i].key === JSON.stringify(c)) ? variants[i].stock : 0, key: JSON.stringify(c) }));
    el.innerHTML = variants.length ? `<h3>${variants.length} loại hàng sẽ được tạo</h3><table class="dt"><thead><tr><th>Loại</th><th class="n">Giá bán</th><th class="n">Tồn ban đầu</th><th>Mã vạch</th></tr></thead><tbody>${variants.map((v, i) => `<tr><td>${esc(Object.values(v.attrs).join(' - '))}</td><td class="n"><input class="sm money v_p" data-i="${i}" value="${money(v.price)}"></td><td class="n"><input class="sm v_s" data-i="${i}" value="${qtyF(v.stock)}" inputmode="decimal"></td><td><input class="v_b" data-i="${i}" value="${esc(v.barcode)}"></td></tr>`).join('')}</tbody></table>` : '';
    moneyInputs(el);
    $$('.v_p', el).forEach(x => x.onchange = () => { variants[+x.dataset.i].price = parseMoney(x.value); });
    $$('.v_s', el).forEach(x => x.onchange = () => { variants[+x.dataset.i].stock = parseQty(x.value); });
    $$('.v_b', el).forEach(x => x.onchange = () => { variants[+x.dataset.i].barcode = x.value.trim(); });
  };
  const atb = $('#atadd', sh); if (atb) atb.onclick = () => { attrs.push({ name: '', values: [] }); drawAttrs(); };
  const save = async (btn, again) => {
    const f = $('#pform', sh), g = n => f.elements[n] ? f.elements[n].value : undefined;
    if (!g('name').trim()) { $('#perr', sh).textContent = 'Nhập tên hàng'; return; }
    if (isNew && kind === 'hang' && variants.length) {
      busy(btn, true);
      try {
        const cat = await catId(g('cat')), base = g('name').trim();
        const rows = variants.map(v => ({ kind: 'hang', family: base, attrs: v.attrs, name: base + ' - ' + Object.values(v.attrs).join(' - '), unit: g('unit').trim(), price: v.price, cost: gv ? parseMoney(g('cost')) : 0, barcode: v.barcode, stock: v.stock, category_id: cat, image, note: (g('note') || '').trim(), min_stock: parseQty(g('min')), location: g('loc').trim(), sell_direct: f.elements.direct.checked, online: f.elements.online.checked, track_stock: f.elements.track.checked }));
        ok(await sb.from('bh_products').insert(rows)); toast(`Đã tạo ${rows.length} loại hàng`); closeModal(); await after();
      } catch (e) { $('#perr', sh).textContent = e.message; busy(btn, false); }
      return;
    }
    if (kind === 'combo' && !combo.length) { $('#perr', sh).textContent = 'Combo cần ít nhất 1 hàng thành phần'; return; }
    if (units.some(u => !u.unit || !(u.rate > 0))) { $('#perr', sh).textContent = 'Đơn vị quy đổi cần có tên và giá trị quy đổi'; return; }
    busy(btn, true);
    try {
      const row = { kind, barcode: g('barcode').trim(), name: g('name').trim(), unit: g('unit').trim(), price: parseMoney(g('price')), note: (g('note') || '').trim(), category_id: await catId(g('cat')), image, sell_direct: f.elements.direct.checked, online: f.elements.online.checked };
      if (kind === 'hang') { row.warranty_months = Math.max(0, Math.min(240, parseInt(g('warranty')) || 0)); row.min_stock = parseQty(g('min')); row.location = g('loc').trim(); row.track_stock = f.elements.track.checked; row.track_lot = row.track_stock && f.elements.lot.checked; row.track_serial = row.track_stock && f.elements.serial.checked;
        if (row.track_serial && isNew && parseQty(g('stock')) > 0) throw new Error('Hàng quản lý Serial/IMEI: để tồn ban đầu = 0, rồi nhập hàng qua phiếu Nhập hàng để ghi từng Serial.'); } else { row.track_stock = false; row.track_lot = false; row.track_serial = false; }
      if (g('code').trim()) row.code = g('code').trim().toUpperCase();
      if (gv && kind !== 'combo') row.cost = parseMoney(g('cost'));
      if (row.barcode && S.products.some(x => x.barcode === row.barcode && x.id !== p.id)) throw new Error('Mã vạch này đã dùng cho hàng khác');
      let id = p.id;
      if (isNew) { if (kind === 'hang') row.stock = parseQty(g('stock')); id = ok(await sb.from('bh_products').insert(row).select('id').single()).id; } else ok(await sb.from('bh_products').update(row).eq('id', p.id));
      if (kind === 'hang') { ok(await sb.from('bh_product_units').delete().eq('product_id', id)); if (units.length) ok(await sb.from('bh_product_units').insert(units.map(u => ({ product_id: id, unit: u.unit, rate: u.rate, price: u.price, barcode: u.barcode || '' })))); }
      if (kind === 'combo') { ok(await sb.from('bh_combo_items').delete().eq('combo_id', id)); ok(await sb.from('bh_combo_items').insert(combo.map(c => ({ combo_id: id, product_id: c.product_id, qty: c.qty })))); }
      toast('Đã lưu ' + row.name); closeModal(); await after();
      if (again) productForm(null, after, kind);
    } catch (e) { $('#perr', sh).textContent = e.message; busy(btn, false); }
  };
  $('#psave', sh).onclick = e => save(e.target, false);
  const s2 = $('#psave2', sh); if (s2) s2.onclick = e => save(e.target, true);
}
// In tem mã vạch (khổ 2 tem / hàng, giấy decal)
// In tem mã (như KiotViet): chọn khổ giấy (giấy cuộn hoặc decal A4), số tem từng hàng, nội dung in
const PAPERS = {
  r2: { t: 'Giấy cuộn 2 tem / hàng (khổ 72mm, tem 35x22mm)', page: '72mm auto', w: 35, h: 22, cols: 2, m: '1mm' },
  r3: { t: 'Giấy cuộn 3 tem / hàng (khổ 105mm, tem 33x22mm)', page: '105mm auto', w: 33, h: 22, cols: 3, m: '1mm' },
  t5030: { t: 'Tem lẻ 50x30mm', page: '50mm 30mm', w: 50, h: 28, cols: 1, m: '1mm' },
  t4030: { t: 'Tem lẻ 40x30mm', page: '40mm 30mm', w: 40, h: 28, cols: 1, m: '1mm' },
  a65: { t: 'Giấy decal A4 – 65 tem (5 x 13, tem 38x21mm)', page: 'A4', w: 38.1, h: 21.2, cols: 5, rows: 13, gap: 2.5, m: '10.7mm 4.6mm' },
  a24: { t: 'Giấy decal A4 – 24 tem (3 x 8, tem 64x34mm)', page: 'A4', w: 64, h: 33.9, cols: 3, rows: 8, gap: 2.5, m: '13mm 7mm' }
};
export async function printLabels(rows, qtyOf) {
  rows = rows.filter(Boolean);
  if (!rows.length) return toast('Chưa có hàng để in tem', true);
  const last = (() => { try { return JSON.parse(localStorage.getItem('tnbh-label') || '{}'); } catch (e) { return {}; } })();
  const Q = new Map(rows.map(p => [p.id, Math.max(1, Math.round(qtyOf ? +qtyOf(p) || 1 : 1))]));
  const sh = openModal(`${modalHead('In tem mã', rows.length + ' mặt hàng')}
    <div class="fgrid"><label class="f span2"><span>Khổ giấy</span><select id="lbs">${Object.entries(PAPERS).map(([k, v]) => `<option value="${k}"${(last.paper || 'r2') === k ? ' selected' : ''}>${v.t}</option>`).join('')}</select></label>
    <div class="f span2"><span>Nội dung in trên tem</span><div class="row wrap"><label class="chk"><input type="checkbox" id="lbshop"${last.shop !== false ? ' checked' : ''}> Tên cửa hàng</label><label class="chk"><input type="checkbox" id="lbp"${last.price !== false ? ' checked' : ''}> Giá bán</label><label class="chk"><input type="checkbox" id="lbu"${last.unit ? ' checked' : ''}> Đơn vị tính</label></div></div></div>
    <div class="row" style="gap:6px;margin:6px 0"><span class="mute">Số tem mỗi hàng:</span><input id="lball" class="sm" style="width:70px" inputmode="numeric" placeholder="vd: 5"><button type="button" class="btn sm ol" id="lbset">Áp dụng cho tất cả</button>${qtyOf ? '<span class="mute small">(mặc định = số lượng trên phiếu)</span>' : ''}</div>
    <div class="tw" style="max-height:40vh;overflow:auto"><table class="dt"><thead><tr><th>Hàng hóa</th><th class="n">Giá bán</th><th class="n">Số tem</th></tr></thead><tbody>${rows.map(p => `<tr><td>${esc(p.name)}<div class="mute small">${esc(p.barcode || p.code)}</div></td><td class="n">${money(p.price)}</td><td class="n"><input class="sm lbq" data-id="${p.id}" style="width:70px" inputmode="numeric" value="${Q.get(p.id)}"></td></tr>`).join('')}</tbody></table></div>
    <p class="mute small" id="lbtot"></p><div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="lbok">${icon('print')} In tem</button></div>`, { wide: true });
  const tot = () => { const n = $$('.lbq', sh).reduce((a, i) => a + Math.max(0, parseInt(i.value) || 0), 0), pp = PAPERS[$('#lbs', sh).value]; $('#lbtot', sh).textContent = `Tổng ${n} tem` + (pp.rows ? ` · khoảng ${Math.ceil(n / (pp.cols * pp.rows))} tờ A4` : ''); };
  $$('.lbq', sh).forEach(i => i.oninput = tot); $('#lbs', sh).onchange = tot; tot();
  $('#lbset', sh).onclick = () => { const v = Math.max(0, parseInt($('#lball', sh).value) || 0); $$('.lbq', sh).forEach(i => { i.value = v; }); tot(); };
  $('#lbok', sh).onclick = async () => {
    await loadScript('https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js');
    const k = $('#lbs', sh).value, pp = PAPERS[k], price = $('#lbp', sh).checked, shop = $('#lbshop', sh).checked, unit = $('#lbu', sh).checked;
    try { localStorage.setItem('tnbh-label', JSON.stringify({ paper: k, price, shop, unit })); } catch (e) { /* bỏ qua */ }
    const labels = rows.flatMap(p => Array(Math.min(500, Math.max(0, parseInt($(`.lbq[data-id="${p.id}"]`, sh).value) || 0))).fill(p));
    if (!labels.length) return toast('Số tem đang là 0', true);
    const big = pp.h >= 30, bh = big ? 40 : pp.h >= 25 ? 30 : 26;
    const svg = code => { const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); try { window.JsBarcode(el, code, { format: 'CODE128', height: bh, width: pp.w >= 50 ? 1.6 : 1.3, fontSize: 10, margin: 0, displayValue: true }); } catch (e) { return ''; } return el.outerHTML; };
    const one = p => `<div class="lb">${shop ? `<div class="sh">${esc(S.shop.name || '')}</div>` : ''}<b>${esc(p.name)}</b>${svg(p.barcode || p.code)}${price ? `<div class="pr">${money(p.price)} đ${unit && p.unit ? ' / ' + esc(p.unit) : ''}</div>` : unit && p.unit ? `<div>${esc(p.unit)}</div>` : ''}</div>`;
    const css = `<style>@page{size:${pp.page};margin:${pp.m}}body{width:auto!important;margin:0}
      .lb{display:inline-flex;flex-direction:column;align-items:center;justify-content:center;box-sizing:border-box;width:${pp.w}mm;height:${pp.h}mm;overflow:hidden;text-align:center;font-size:${big ? 10 : 8.5}px;vertical-align:top;padding:.6mm;page-break-inside:avoid}
      .lb b{font-size:${big ? 11 : 9}px;line-height:1.15;max-height:2.3em;overflow:hidden}.lb .sh{font-size:${big ? 9 : 7.5}px}.lb svg{max-width:100%;height:auto}.pr{font-weight:700;font-size:${big ? 13 : 10.5}px}
      ${pp.rows ? `.pg{display:grid;grid-template-columns:repeat(${pp.cols},${pp.w}mm);grid-auto-rows:${pp.h}mm;column-gap:${pp.gap}mm;page-break-after:always;break-after:page}.pg:last-child{page-break-after:auto}` : `.row1{display:flex;gap:${pp.cols > 1 ? 1 : 0}mm;margin-bottom:${pp.cols > 1 ? 1 : 0}mm;page-break-inside:avoid}${pp.cols === 1 ? '.lb{page-break-after:always}' : ''}`}</style>`;
    let body = '';
    if (pp.rows) { const per = pp.cols * pp.rows; for (let i = 0; i < labels.length; i += per) body += `<div class="pg">${labels.slice(i, i + per).map(one).join('')}</div>`; }
    else for (let i = 0; i < labels.length; i += pp.cols) body += `<div class="row1">${labels.slice(i, i + pp.cols).map(one).join('')}</div>`;
    closeModal(); printHtml(css + body, { size: 'label' });
  };
}

// Thêm loại hàng mới vào nhóm hàng cùng loại (vd thêm vị "Nho" cho sữa chua đã có vị Dâu, Cam)
function familyAdd(p, after) {
  const fam = S.products.filter(x => x.family === p.family), keys = [...new Set(fam.flatMap(x => Object.keys(x.attrs || {})))];
  if (!keys.length) keys.push('Loại');
  const vals = k => [...new Set(fam.map(x => (x.attrs || {})[k]).filter(Boolean))];
  const sh = openModal(`${modalHead('Thêm loại hàng cùng loại', esc(p.family))}<p class="mute small">Nhập giá trị cho từng thuộc tính, cách nhau bởi dấu phẩy. Phần mềm tạo các loại hàng còn thiếu (loại đã có sẽ bỏ qua). Giá bán, giá vốn, nhóm hàng, đơn vị lấy theo "${esc(p.name)}".</p>
    ${keys.map((k, i) => `<label class="f"><span>${esc(k)} <span class="mute small">(đang có: ${esc(vals(k).join(', ') || '—')})</span></span><input class="fa" data-k="${esc(k)}" value="${esc(vals(k).join(', '))}"></label>`).join('')}
    <div id="fap" class="mute small"></div><p class="err" id="faerr"></p><div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="faok">Tạo loại hàng</button></div>`);
  const plan = () => { const at = $$('.fa', sh).map(i => [i.dataset.k, i.value.split(',').map(v => v.trim()).filter(Boolean)]).filter(([, v]) => v.length);
    const cs = at.reduce((acc, [k, vs]) => acc.flatMap(c => vs.map(v => ({ ...c, [k]: v }))), [{}]).filter(c => Object.keys(c).length);
    const has = new Set(fam.map(x => JSON.stringify(keys.map(k => (x.attrs || {})[k] || ''))));
    return cs.filter(c => !has.has(JSON.stringify(keys.map(k => c[k] || '')))); };
  const prev = () => { const l = plan(); $('#fap', sh).innerHTML = l.length ? `Sẽ tạo <b>${l.length}</b> loại: ${l.slice(0, 8).map(c => esc(Object.values(c).join(' - '))).join('; ')}${l.length > 8 ? '…' : ''}` : 'Không có loại mới'; };
  $$('.fa', sh).forEach(i => { i.oninput = prev; }); prev();
  $('#faok', sh).onclick = async e => {
    const l = plan(); if (!l.length) return;
    busy(e.target, true);
    try {
      const rows = l.map(c => ({ kind: 'hang', family: p.family, attrs: c, name: p.family + ' - ' + Object.values(c).join(' - '), unit: p.unit, price: p.price, cost: p.cost, category_id: p.category_id, image: p.image, note: p.note || '', min_stock: p.min_stock, location: p.location || '', sell_direct: p.sell_direct, online: p.online, track_stock: p.track_stock, stock: 0 }));
      ok(await sb.from('bh_products').insert(rows)); closeModal(); toast(`Đã tạo ${rows.length} loại hàng`); await after();
    } catch (er) { $('#faerr', sh).textContent = er.message; busy(e.target, false); }
  };
}
// Đổi giá bán (và giá vốn nếu được xem) cho cả nhóm hàng cùng loại
function familyPrice(p, after) {
  const fam = S.products.filter(x => x.family === p.family), gv = can('gia_von');
  const sh = openModal(`${modalHead('Đổi giá cả nhóm cùng loại', esc(p.family) + ' · ' + fam.length + ' loại')}<label class="f"><span>Giá bán mới (để trống = giữ nguyên)</span><input class="money" id="fpp" value="${money(p.price)}"></label>${gv ? `<label class="f"><span>Giá vốn mới (để trống = giữ nguyên)</span><input class="money" id="fpc" value=""></label>` : ''}<p class="err" id="fperr"></p><div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="fpok">Cập nhật ${fam.length} loại</button></div>`);
  moneyInputs(sh);
  $('#fpok', sh).onclick = async e => {
    const pr = $('#fpp', sh).value.trim(), co = gv ? $('#fpc', sh).value.trim() : '';
    if (!pr && !co) return;
    busy(e.target, true);
    try { const upd = { ...(pr ? { price: parseMoney(pr) } : {}), ...(co ? { cost: parseMoney(co) } : {}) }; ok(await sb.from('bh_products').update(upd).in('id', fam.map(x => x.id))); closeModal(); toast(`Đã đổi giá ${fam.length} loại hàng`); await after(); }
    catch (er) { $('#fperr', sh).textContent = er.message; busy(e.target, false); }
  };
}
// Áp dụng công thức giá cho nhiều hàng (như KiotViet): giá mới = giá gốc ± X (VND hoặc %), làm tròn
async function priceFormula(list, books, items, after) {
  const gv = can('gia_von');
  const sh = openModal(`${modalHead('Áp dụng công thức giá', list.length + ' hàng hóa đang hiện trong danh sách')}
    <div class="fgrid"><label class="f"><span>Cập nhật giá cho</span><select id="fxt"><option value="">Giá chung (giá bán)</option>${books.map(b => `<option value="${b.id}">Bảng giá: ${esc(b.name)}</option>`).join('')}</select></label>
    <label class="f"><span>Tính từ</span><select id="fxb"><option value="price">Giá chung</option>${gv ? '<option value="cost">Giá vốn</option><option value="last">Giá nhập lần cuối</option>' : ''}${books.map(b => `<option value="b${b.id}">${esc(b.name)}</option>`).join('')}</select></label>
    <div class="f span2"><span>Công thức</span><div class="row"><select id="fxo" style="width:70px"><option value="+">+</option><option value="-">−</option></select><input id="fxv" class="grow" inputmode="decimal" placeholder="vd: 20"><select id="fxu" style="width:90px"><option value="pct">%</option><option value="vnd">VND</option></select></div></div>
    <label class="f"><span>Làm tròn</span><select id="fxr"><option value="1">Không làm tròn</option><option value="100">Đến 100đ</option><option value="500">Đến 500đ</option><option value="1000" selected>Đến 1.000đ</option><option value="5000">Đến 5.000đ</option></select></label>
    <label class="chk"><input type="checkbox" id="fxz" checked> Bỏ qua hàng có giá gốc bằng 0</label></div>
    <div id="fxp" class="mute small"></div><p class="err" id="fxerr"></p>
    <div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="fxok">Áp dụng</button></div>`, { wide: true });
  let last = null;
  const baseOf = async (p, k) => { if (k === 'price') return p.price; if (k === 'cost') return p.cost; if (k === 'last') { if (!last) { last = {}; try { const r = ok(await sb.from('bh_purchase_items').select('product_id,cost,purchase_id').in('product_id', list.map(x => x.id)).order('purchase_id', { ascending: false }).limit(20000)); r.forEach(x => { if (last[x.product_id] == null) last[x.product_id] = x.cost; }); } catch (e) { /* bỏ qua */ } } return last[p.id] ?? 0; }
    const b = +k.slice(1), x = items.find(i => i.pricebook_id === b && i.product_id === p.id); return x ? x.price : p.price; };
  const calc = async () => {
    const k = $('#fxb', sh).value, v = parseFloat(String($('#fxv', sh).value).replace(/[^0-9.,]/g, '').replace(',', '.')) || 0, pct = $('#fxu', sh).value === 'pct', sg = $('#fxo', sh).value === '-' ? -1 : 1, r = +$('#fxr', sh).value, skip = $('#fxz', sh).checked;
    const out = [];
    for (const p of list) { const b0 = await baseOf(p, k); if (skip && !b0) continue; let n = pct ? b0 * (1 + sg * v / 100) : b0 + sg * v; n = Math.max(0, Math.round(n / r) * r); out.push({ p, old: b0, price: n }); }
    return out;
  };
  const prev = async () => { const o = await calc(); $('#fxp', sh).innerHTML = o.length ? `Sẽ cập nhật <b>${o.length}</b> hàng. Ví dụ: ${o.slice(0, 3).map(x => `${esc(x.p.name)}: ${money(x.old)} → <b>${money(x.price)}</b>`).join('; ')}` : 'Không có hàng nào để cập nhật'; };
  $$('select,input', sh).forEach(i => { i.oninput = prev; i.onchange = prev; }); prev();
  $('#fxok', sh).onclick = async e => {
    const o = await calc(); if (!o.length) return;
    const tb = $('#fxt', sh).value;
    if (!await confirmBox(`Cập nhật <b>${o.length}</b> giá ${tb ? 'trong bảng giá' : 'bán chung'}?`, 'Cập nhật', false)) return;
    busy(e.target, true);
    try { let n = 0; for (let i = 0; i < o.length; i += 2000) n += await rpc('bh_price_bulk', { p: { pricebook_id: tb ? +tb : null, rows: o.slice(i, i + 2000).map(x => ({ id: x.p.id, price: x.price })) } }); closeModal(); toast(`Đã cập nhật ${n} giá`); await loadProducts(); after(); }
    catch (er) { $('#fxerr', sh).textContent = er.message; busy(e.target, false); }
  };
}
// Nhập hàng hóa từ Excel: file mẫu của phần mềm, hoặc file "Xuất file" danh sách hàng hóa của KiotViet
function importProducts(after) {
  const sh = openModal(`${modalHead('Nhập hàng hóa từ file dữ liệu')}
    <p>Dùng được <b>file xuất từ KiotViet</b> (Hàng hóa → Xuất file) hoặc file mẫu bên dưới. Cột cần có: <b>Tên hàng</b>; nên có <b>Mã hàng</b>, Nhóm hàng, ĐVT, <b>Giá bán</b>, Giá vốn, Tồn kho, Mã vạch, Hình ảnh.</p>
    <p class="mute small">Trùng <b>mã hàng</b>: cập nhật tên, giá, nhóm, ảnh… (tồn kho của hàng đã có không đổi, hãy dùng Kiểm kho). Hàng mới được thêm kèm tồn kho ban đầu.</p>
    <button class="btn" id="itpl">${icon('download')} Tải về file mẫu</button>
    <label class="drop"><input type="file" id="ifile" accept=".xlsx,.xls,.csv"><span>Chọn file dữ liệu</span></label><div id="ires"></div>`, { wide: true });
  $('#itpl', sh).onclick = () => exportXlsx('mau-hang-hoa', [{ 'Loại hàng': 'Hàng hóa', 'Mã hàng': 'SP001', 'Tên hàng': 'Trà sữa trân châu', 'Mã vạch': '8930000000001', 'Nhóm hàng': 'Đồ uống', 'ĐVT': 'ly', 'Giá bán': 30000, 'Giá vốn': 12000, 'Tồn kho': 50, 'Tồn nhỏ nhất': 10, 'Hình ảnh': '', 'Đang kinh doanh': 1 }]);
  $('#ifile', sh).onchange = async e => {
    const f = e.target.files[0]; if (!f) return; const res = $('#ires', sh); res.innerHTML = '<div class="center"><div class="spin"></div></div>';
    let L;
    try { L = parseProductRows(await readXlsx(f)); } catch (er) { res.innerHTML = `<p class="err">Không đọc được file: ${esc(er.message)}</p>`; return; }
    if (!L.rows.length) { res.innerHTML = '<p class="err">File không có dòng hàng nào (cần cột "Tên hàng").</p>'; return; }
    const byCode = new Map(S.products.map(p => [String(p.code).toUpperCase(), p]));
    const upd = L.rows.filter(r => r.code && byCode.has(r.code)), add = L.rows.length - upd.length;
    const cats = [...new Set(L.rows.map(r => r.cat).filter(Boolean))], newCats = cats.filter(n => !S.cats.some(c => c.name.toLowerCase() === n.toLowerCase()));
    const stockSum = L.rows.filter(r => !(r.code && byCode.has(r.code))).reduce((s, r) => s + (r.stock || 0), 0);
    res.innerHTML = `<div class="card soft mt"><b>File "${esc(f.name)}"</b>
      <ul class="small"><li><b>${L.rows.length}</b> hàng hóa: thêm mới <b>${add}</b>, cập nhật <b>${upd.length}</b> (trùng mã)</li>
      <li>${cats.length} nhóm hàng${newCats.length ? ` (tạo mới ${newCats.length}: ${esc(newCats.slice(0, 6).join(', '))}${newCats.length > 6 ? '…' : ''})` : ''}</li>
      <li>Tồn kho ban đầu của hàng mới: <b>${qtyF(stockSum)}</b>; ${L.rows.filter(r => r.image).length} hàng có ảnh</li>
      ${L.bad ? `<li class="red">Bỏ qua ${L.bad} dòng thiếu tên hàng</li>` : ''}</ul>
      ${table(L.rows.slice(0, 5), [{ t: 'Mã hàng', r: r => esc(r.code || '(tự động)') }, { t: 'Tên hàng', r: r => esc(r.name) }, { t: 'Nhóm', r: r => esc(r.cat) }, { t: 'ĐVT', r: r => esc(r.unit) }, { t: 'Giá bán', n: 1, r: r => money(r.price) }, { t: 'Giá vốn', n: 1, r: r => r.cost == null ? '' : money(r.cost) }, { t: 'Tồn', n: 1, r: r => qtyF(r.stock) }]).html}
      <div class="mfoot"><button class="btn pri" id="igo">Nhập ${L.rows.length} hàng hóa</button></div></div>`;
    $('#igo', sh).onclick = async ev => {
      const b = ev.target; busy(b, true);
      const step = t => { b.textContent = t; };
      try {
        const catMap = new Map(); for (const n of cats) catMap.set(n, await catId(n));
        let nAdd = 0, nUpd = 0; const ins = [];
        const base = r => { const o = { name: r.name, barcode: r.barcode, unit: r.unit, price: r.price, category_id: r.cat ? catMap.get(r.cat) : null, min_stock: r.min, kind: r.kind, track_stock: r.kind === 'hang', active: r.active, sell_direct: r.direct }; if (r.cost != null) o.cost = r.cost; if (r.image) o.image = r.image; if (r.note) o.note = r.note; if (r.location) o.location = r.location; return o; };
        for (const r of L.rows) {
          const old = r.code && byCode.get(r.code);
          if (old) { ok(await sb.from('bh_products').update(base(r)).eq('id', old.id)); nUpd++; if (nUpd % 20 === 0) step(`Đang cập nhật… ${nUpd}/${upd.length}`); }
          else ins.push({ ...base(r), ...(r.code ? { code: r.code } : {}), stock: r.kind === 'hang' ? r.stock : 0 });
        }
        for (let i = 0; i < ins.length; i += 100) { ok(await sb.from('bh_products').insert(ins.slice(i, i + 100))); nAdd += Math.min(100, ins.length - i); step(`Đang thêm… ${nAdd}/${ins.length}`); }
        res.innerHTML = `<p class="okmsg">Xong: thêm mới <b>${nAdd}</b>, cập nhật <b>${nUpd}</b> hàng hóa${L.bad ? `, bỏ qua ${L.bad} dòng thiếu tên` : ''}.</p>`; after();
      } catch (er) { res.insertAdjacentHTML('beforeend', `<p class="err">Lỗi: ${esc(er.message)}. Những hàng đã nhập vẫn được giữ; chọn lại file để nhập tiếp (hàng đã có sẽ chỉ cập nhật).</p>`); busy(b, false); b.textContent = 'Thử lại'; }
    };
  };
}
// Đọc các dòng Excel → hàng hóa. Tên cột không phân biệt hoa thường, bỏ phần trong ngoặc: "Nhóm hàng(3 Cấp)" = "Nhóm hàng"
export function parseProductRows(rows) {
  const hk = k => norm(String(k).replace(/\(.*?\)/g, '')).replace(/\s+/g, ' ');
  const get = (r, ...names) => { const want = names.map(n => norm(n)); for (const k of Object.keys(r)) if (want.includes(hk(k)) && r[k] !== '' && r[k] != null) return r[k]; return ''; };
  const num = v => typeof v === 'number' ? v : parseQty(String(v).replace(/[^\d.,-]/g, '').replace(/,(?=\d{3}(\D|$))/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  const yes = v => v === '' ? true : !/^(0|không|khong|no|false|ngừng)$/i.test(String(v).trim());
  const KINDS = { 'hang hoa': 'hang', 'dich vu': 'dichvu', combo: 'combo', 'combo - dong goi': 'combo', 'hang san xuat': 'hang' };
  const out = []; let bad = 0;
  for (const r of rows) {
    const name = String(get(r, 'tên hàng', 'ten hang', 'tên', 'name')).trim(); if (!name) { bad++; continue; }
    const costV = get(r, 'giá vốn', 'gia von');
    const cat = String(get(r, 'nhóm hàng', 'nhom hang', 'nhóm')).split('>>').map(s => s.trim()).filter(Boolean).join(' › ');
    out.push({
      name: name.slice(0, 250), code: String(get(r, 'mã hàng', 'ma hang', 'mã', 'code')).trim().toUpperCase().slice(0, 100),
      barcode: String(get(r, 'mã vạch', 'ma vach', 'barcode')).trim(), unit: String(get(r, 'đvt', 'đơn vị', 'đơn vị tính', 'don vi')).trim(),
      cat, price: Math.round(num(get(r, 'giá bán', 'gia ban', 'giá'))), cost: costV === '' ? null : Math.round(num(costV)),
      stock: num(get(r, 'tồn kho', 'ton kho', 'tồn')), min: num(get(r, 'tồn nhỏ nhất', 'tồn tối thiểu', 'ton toi thieu')),
      kind: KINDS[norm(get(r, 'loại hàng', 'loai hang'))] || 'hang', active: yes(get(r, 'đang kinh doanh')), direct: yes(get(r, 'được bán trực tiếp')),
      image: String(get(r, 'hình ảnh', 'hinh anh', 'ảnh', 'image')).split(/[,\s]+/).find(u => /^https?:\/\//.test(u)) || '',
      note: String(get(r, 'mô tả', 'mo ta')).trim(), location: String(get(r, 'vị trí', 'vi tri')).trim()
    });
  }
  return { rows: out, bad };
}

// ======================= THIẾT LẬP GIÁ =======================
const TG = {};
export async function pagePrices(m) {
  if (!can('hang')) return noPerm(m);
  await Promise.all([loadProducts(), loadCats()]);
  let books = ok(await sb.from('bh_pricebooks').select('*').order('name')), items = ok(await sb.from('bh_pricebook_items').select('*'));
  if (!TG.sel) TG.sel = books.map(b => String(b.id));
  const priceOf = (b, p) => { const x = items.find(i => i.pricebook_id === b && i.product_id === p); return x ? x.price : null; };
  const gv = can('gia_von');
  listPage(m, {
    title: 'Thiết lập giá', state: TG, placeholder: 'Theo mã, tên hàng',
    filters: [{ k: 'cat', t: 'Nhóm hàng', type: 'radio', def: '', server: false, options: [['', 'Tất cả'], ...S.cats.map(c => [String(c.id), c.name])] }],
    sideExtra: `<div class="fbox"><h3>Bảng giá</h3><div class="opts">${books.map(b => `<label class="opt"><input type="checkbox" class="pbsel" value="${b.id}"${TG.sel.includes(String(b.id)) ? ' checked' : ''}> ${esc(b.name)} <button class="lnk small" data-ren="${b.id}">sửa</button></label>`).join('') || '<p class="mute small">Chưa có bảng giá</p>'}</div><button class="btn wide" id="pbadd">+ Tạo bảng giá</button></div>`,
    load: async () => S.products.filter(p => p.active),
    keys: p => [p.name, p.code, p.barcode],
    filter: (rows, st) => rows.filter(p => !st.cat || String(p.category_id) === st.cat),
    cols: () => [{ t: 'Mã hàng', k: 'code' }, { t: 'Tên hàng', r: p => esc(p.name) }, ...(gv ? [{ t: 'Giá vốn', n: 1, r: p => money(p.cost) }] : []), { t: 'Giá chung', n: 1, r: p => `<input class="sm money pgen" data-p="${p.id}" value="${money(p.price)}">` },
      ...books.filter(b => TG.sel.includes(String(b.id))).map(b => ({ t: esc(b.name), n: 1, r: p => { const v = priceOf(b.id, p.id); return `<input class="sm money pbi" data-b="${b.id}" data-p="${p.id}" value="${v == null ? '' : money(v)}" placeholder="${money(p.price)}">`; } }))],
    actions: `<button class="btn pri" id="pfx">Áp dụng công thức giá</button>`,
    top: `<p class="mute small">Gõ giá rồi bấm Enter hoặc bấm ra ngoài để lưu. Để trống ô bảng giá = dùng giá chung. Khi bán, chọn bảng giá ở màn hình bán hàng (khách thuộc nhóm được gán bảng giá sẽ tự chuyển sang bảng giá đó).</p>`,
    after: el => {
      moneyInputs(el);
      $$('.pgen', el).forEach(i => i.onchange = async () => { const p = S.products.find(x => x.id === +i.dataset.p); try { ok(await sb.from('bh_products').update({ price: parseMoney(i.value) }).eq('id', p.id)); p.price = parseMoney(i.value); i.classList.add('saved'); } catch (e) { fail(e); } });
      $$('.pbi', el).forEach(i => i.onchange = async () => {
        const b = +i.dataset.b, p = +i.dataset.p;
        try {
          if (i.value.trim() === '') { ok(await sb.from('bh_pricebook_items').delete().eq('pricebook_id', b).eq('product_id', p)); items = items.filter(x => !(x.pricebook_id === b && x.product_id === p)); }
          else { const price = parseMoney(i.value); ok(await sb.from('bh_pricebook_items').upsert({ pricebook_id: b, product_id: p, price })); items = items.filter(x => !(x.pricebook_id === b && x.product_id === p)).concat([{ pricebook_id: b, product_id: p, price }]); }
          i.classList.add('saved');
        } catch (e) { fail(e); }
      });
      $$('input', el).forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') i.blur(); }));
    },
    bind: (root, api) => {
      $$('.pbsel', root).forEach(c => c.onchange = () => { TG.sel = $$('.pbsel:checked', root).map(x => x.value); pagePrices(m); });
      $('#pbadd', root).onclick = () => bookForm(null, () => { TG.sel = null; pagePrices(m); });
      $('#pfx', root).onclick = () => priceFormula(api.list(), books, items, () => pagePrices(m));
      $$('[data-ren]', root).forEach(b => b.onclick = e => { e.preventDefault(); bookForm(books.find(x => x.id === +b.dataset.ren), () => pagePrices(m)); });
      void api;
    }
  });
}
async function bookForm(b, after) {
  let groups = []; try { groups = [...new Set([...ok(await sb.from('bh_customer_groups').select('name')).map(x => x.name), ...(S.customers || []).map(c => c.grp).filter(Boolean)])].sort(); } catch (e) { /* bỏ qua */ }
  const loc = v => v ? new Date(new Date(v).getTime() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : '', bg = (b && b.groups) || [];
  const sh = openModal(`${modalHead(b ? 'Sửa bảng giá' : 'Tạo bảng giá')}<label class="f"><span>Tên bảng giá</span><input id="bn" value="${esc(b ? b.name : '')}" placeholder="vd: Giá sỉ, Giá khách VIP"></label>
    <div class="row"><label class="f grow"><span>Hiệu lực từ</span><input type="datetime-local" id="bfs" value="${loc(b && b.start_at)}"></label><label class="f grow"><span>Đến</span><input type="datetime-local" id="bfe" value="${loc(b && b.end_at)}"></label></div>
    <label class="chk"><input type="checkbox" id="bac" ${!b || b.active !== false ? 'checked' : ''}> Đang áp dụng</label>
    <div class="f"><span>Nhóm khách hàng dùng bảng giá này (tự chọn khi bán cho khách trong nhóm)</span><div class="pills wrap" id="bgr">${groups.map(x => `<button type="button" class="pill${bg.includes(x) ? ' on' : ''}" data-v="${esc(x)}">${esc(x)}</button>`).join('') || '<span class="mute small">Chưa có nhóm khách hàng</span>'}</div></div>
    ${b ? '' : `<label class="f"><span>Giá khởi tạo</span><select id="bi"><option value="">Để trống (dùng giá chung)</option><option value="price">Bằng giá chung</option>${can('gia_von') ? '<option value="cost">Bằng giá vốn</option>' : ''}</select></label>`}
    <p class="err" id="berr"></p><div class="mfoot">${b ? '<button class="btn danger ghost" id="bdel">Xóa bảng giá</button>' : ''}<button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="bok">Lưu</button></div>`);
  $$('#bgr .pill', sh).forEach(x => x.onclick = () => x.classList.toggle('on'));
  $('#bok', sh).onclick = async e => {
    const n = $('#bn', sh).value.trim(); if (!n) { $('#berr', sh).textContent = 'Nhập tên bảng giá'; return; }
    const meta = { name: n, active: $('#bac', sh).checked, start_at: $('#bfs', sh).value ? new Date($('#bfs', sh).value).toISOString() : null, end_at: $('#bfe', sh).value ? new Date($('#bfe', sh).value).toISOString() : null, groups: $$('#bgr .pill.on', sh).map(x => x.dataset.v) };
    busy(e.target, true);
    try {
      if (b) ok(await sb.from('bh_pricebooks').update(meta).eq('id', b.id));
      else {
        const nb = ok(await sb.from('bh_pricebooks').insert(meta).select().single()); const how = $('#bi', sh).value;
        if (how) { const rows = S.products.map(p => ({ pricebook_id: nb.id, product_id: p.id, price: how === 'cost' ? p.cost : p.price })); for (let i = 0; i < rows.length; i += 500) ok(await sb.from('bh_pricebook_items').insert(rows.slice(i, i + 500))); }
      }
      closeModal(); toast('Đã lưu bảng giá'); after();
    } catch (er) { $('#berr', sh).textContent = er.message; busy(e.target, false); }
  };
  const d = $('#bdel', sh); if (d) d.onclick = async () => { if (!await confirmBox(`Xóa bảng giá <b>${esc(b.name)}</b>?`, 'Xóa')) return; try { ok(await sb.from('bh_pricebooks').delete().eq('id', b.id)); closeModal(); toast('Đã xóa'); after(); } catch (e) { fail(e); } };
}

// ======================= KIỂM KHO =======================
const KK = {}, KPRE = {};
const CST = { draft: ['Phiếu tạm', 'amber'], done: ['Đã cân bằng kho', 'green'], cancelled: ['Đã hủy', 'red'] };
const cBadge = s => badge(...(CST[s] || CST.done));
const ckSum = items => { let up = 0, down = 0, act = 0, n = 0; items.forEach(i => { if (i.actual == null) return; n++; act += +i.actual; const d = +i.diff; if (d > 0) up += d; else down += d; }); return { up, down, act, n }; };
const iCost = i => i.cost != null ? +i.cost : ((S.products.find(p => p.id === i.product_id) || {}).cost || 0);
export async function pageChecks(m, qs) {
  if (!can('kiemkho')) return noPerm(m);
  if (qs.get('new') || qs.get('draft')) return checkEditor(m, qs.get('draft'));
  await ensure('p');
  const gv = can('gia_von');
  listPage(m, { branch: true,
    title: 'Phiếu kiểm kho', state: KK, placeholder: 'Theo mã phiếu kiểm, ghi chú',
    filters: [{ ...TIME_FILTER, def: 'month' }, { k: 'st', t: 'Trạng thái', type: 'checks', def: ['draft', 'done'], server: false, options: [['draft', 'Phiếu tạm'], ['done', 'Đã cân bằng kho'], ['cancelled', 'Đã hủy']] }],
    actions: `<a class="btn pri" href="#/kiemkho?new=1">+ Kiểm kho</a><button class="btn ol" id="kx">${icon('download')} Xuất file</button>`,
    load: async st => {
      const [a, d] = await Promise.all([sb.from('bh_checks').select('*').gte('created_at', startOf(st.from)).lt('created_at', endOf(st.to)).order('created_at', { ascending: false }).limit(1000).then(ok), sb.from('bh_drafts').select('*').eq('kind', 'kiem').order('updated_at', { ascending: false }).limit(300).then(ok)]);
      return [...d.map(x => ({ id: 'd' + x.id, draft: x, code: x.code, created_at: x.updated_at, staff: x.staff, branch_id: x.branch_id, note: (x.data || {}).note || '', items: [], status: 'draft', sm: x.summary || {} })),
        ...a.map(c => ({ ...c, status: c.status || 'done', sm: ckSum(c.items) }))];
    },
    keys: c => [c.code, c.note], filter: (rows, st) => rows.filter(r => st.st.includes(r.status)),
    cols: () => [{ t: 'Mã kiểm kho', r: c => `<b>${esc(c.code)}</b>` }, { t: 'Thời gian', r: c => dt(c.created_at) }, { t: 'SL thực tế', n: 1, r: c => qtyF(c.sm.act || 0) }, { t: 'Tổng chênh lệch', n: 1, r: c => c.status === 'draft' ? '' : qtyF(c.diff_qty) }, { t: 'SL lệch tăng', n: 1, r: c => c.status === 'draft' ? '' : `<span class="green">${qtyF(c.sm.up)}</span>` }, { t: 'SL lệch giảm', n: 1, r: c => c.status === 'draft' ? '' : `<span class="red">${qtyF(c.sm.down)}</span>` }, ...(gv ? [{ t: 'Giá trị lệch', n: 1, r: c => c.status === 'draft' ? '' : money(c.diff_value) }] : []), { t: 'Ghi chú', hide: 1, r: c => esc(c.note || '') }, { t: 'Người tạo', r: c => esc(nameOf(c.staff)) }, { t: 'Trạng thái', r: c => cBadge(c.status) }],
    empty: 'Chưa có phiếu kiểm kho trong thời gian này',
    detail: (c, box, reload) => c.status === 'draft' ? checkDraftDetail(c, box, reload) : checkDetail(c, box, reload),
    bind: (root, api) => { $('#kx', root).onclick = () => exportXlsx('kiem-kho', api.list().map(c => ({ 'Mã kiểm kho': c.code, 'Thời gian': dt(c.created_at), 'SL thực tế': c.sm.act || 0, 'Tổng chênh lệch': c.diff_qty || 0, 'SL lệch tăng': c.sm.up || 0, 'SL lệch giảm': c.sm.down || 0, ...(gv ? { 'Giá trị lệch': c.diff_value || 0 } : {}), 'Ghi chú': c.note || '', 'Người tạo': nameOf(c.staff), 'Trạng thái': CST[c.status][0] }))); }
  });
}
function checkDraftDetail(c, box, after) {
  const d = c.draft, items = (d.data.items || []).map(i => ({ ...i, p: S.products.find(x => x.id === i.product_id) || { name: '(hàng đã xóa)', code: '', stock: 0 } }));
  box.innerHTML = `<div class="dtitle">${esc(c.code)} ${cBadge('draft')}</div>${kvGrid([['Mã kiểm kho', esc(c.code)], ['Cập nhật', dt(d.updated_at)], ['Người tạo', esc(nameOf(d.staff))], ['Đã kiểm', `${items.filter(i => i.actual != null).length}/${items.length} mặt hàng`], ['Ghi chú', esc(c.note || '—')]])}
    ${table(items, [{ t: 'Mã hàng', r: i => esc(i.p.code) }, { t: 'Tên hàng', r: i => esc(i.p.name) }, { t: 'Tồn kho', n: 1, r: i => qtyF(i.p.stock) }, { t: 'Thực tế', n: 1, r: i => i.actual == null ? '<span class="mute">Chưa kiểm</span>' : qtyF(i.actual) }, { t: 'SL lệch', n: 1, r: i => i.actual == null ? '' : qtyF(i.actual - i.p.stock) }]).html}
    <div class="dact"><button class="btn pri" id="dop">✎ Mở phiếu</button><button class="btn danger ghost" id="ddel">Xóa phiếu tạm</button></div>`;
  $('#dop', box).onclick = () => { location.hash = '#/kiemkho?draft=' + d.id; };
  $('#ddel', box).onclick = async () => { if (!await confirmBox(`Xóa phiếu tạm <b>${esc(c.code)}</b>?`, 'Xóa')) return; try { await rpc('bh_draft_delete', { p_id: d.id }); toast('Đã xóa phiếu tạm'); after && after(); } catch (e) { fail(e); } };
}
function checkDetail(c, box, after) {
  const gv = can('gia_von'); let f = 'all';
  const F = [['all', 'Tất cả', () => true], ['up', 'Lệch tăng', i => i.diff > 0], ['down', 'Lệch giảm', i => i.diff < 0], ['eq', 'Khớp', i => +i.diff === 0]];
  const draw = () => {
    const l = c.items.filter(F.find(x => x[0] === f)[2]);
    box.innerHTML = `<div class="dtitle">${esc(c.code)} ${cBadge(c.status)}</div>${kvGrid([['Mã kiểm kho', esc(c.code)], ['Thời gian', dt(c.created_at)], ['Ngày cân bằng', c.status === 'done' || c.status === 'cancelled' ? dt(c.created_at) : '—'], ['Người tạo', esc(nameOf(c.staff))], ['Ghi chú', esc(c.note || '—')]])}
      <div class="dtabs">${F.map(([k, t, fn]) => `<button class="dtab${f === k ? ' on' : ''}" data-f="${k}">${t} (${c.items.filter(fn).length})</button>`).join('')}</div>
      ${table(l, [{ t: 'Mã hàng', k: 'code' }, { t: 'Tên hàng', k: 'name' }, { t: 'ĐVT', r: i => esc(i.unit || '') }, { t: 'Tồn kho', n: 1, r: i => qtyF(i.before) }, { t: 'Thực tế', n: 1, r: i => qtyF(i.actual) }, { t: 'SL lệch', n: 1, r: i => `<span class="${i.diff < 0 ? 'red' : i.diff > 0 ? 'green' : ''}">${qtyF(i.diff)}</span>` }, ...(gv ? [{ t: 'Giá trị lệch', n: 1, r: i => money(Math.round(i.diff * iCost(i))) }] : [])]).html}
      <div class="totals"><div><span>Tổng thực tế</span><b>${qtyF(c.sm.act)}</b></div><div><span>Tổng lệch tăng</span><b class="green">${qtyF(c.sm.up)}</b></div><div><span>Tổng lệch giảm</span><b class="red">${qtyF(c.sm.down)}</b></div><div class="big"><span>Tổng chênh lệch</span><b>${qtyF(c.diff_qty)}</b></div>${gv ? `<div><span>Giá trị lệch</span><b>${money(c.diff_value)}</b></div>` : ''}</div>
      <div class="dact"><button class="btn" id="kpr">${icon('print')} In</button><button class="btn" id="kxf">${icon('download')} Xuất file</button><button class="btn" id="kcp">Sao chép</button>${c.status === 'done' ? '<button class="btn danger ghost" id="kcx">Hủy phiếu</button>' : ''}</div>`;
    $$('.dtab', box).forEach(b => b.onclick = () => { f = b.dataset.f; draw(); });
    $('#kpr', box).onclick = () => printCheck(c);
    $('#kxf', box).onclick = () => exportXlsx('kiem-kho-' + c.code, c.items.map(i => ({ 'Mã hàng': i.code, 'Tên hàng': i.name, 'ĐVT': i.unit || '', 'Tồn kho': +i.before, 'Thực tế': +i.actual, 'SL lệch': +i.diff, ...(gv ? { 'Giá trị lệch': Math.round(i.diff * iCost(i)) } : {}) })));
    $('#kcp', box).onclick = () => { KPRE.copy = { note: '', items: c.items.map(i => ({ product_id: i.product_id, actual: +i.actual })) }; location.hash = '#/kiemkho?new=1'; };
    const x = $('#kcx', box); if (x) x.onclick = async () => {
      if (!await confirmBox(`Hủy phiếu <b>${esc(c.code)}</b>? Tồn kho của các mặt hàng bị lệch sẽ được trả lại như trước khi cân bằng.`, 'Hủy phiếu')) return;
      try { await rpc('bh_cancel_check', { p_id: c.id }); toast('Đã hủy ' + c.code); await loadProducts(); after && after(); } catch (e) { fail(e); }
    };
  };
  draw();
}
async function checkEditor(m, draftId) {
  await ensure('p');
  const init = { items: [] };
  const fromData = dd => { init.note = dd.note || ''; (dd.items || []).forEach(i => { const p = S.products.find(x => x.id === i.product_id && x.track_stock); if (p) init.items.push({ p, actual: i.actual == null ? null : +i.actual, rate: +i.rate || 1, uname: i.uname || p.unit || '' }); }); };
  if (draftId) {
    const d = ok(await sb.from('bh_drafts').select('*').eq('id', +draftId).eq('kind', 'kiem').maybeSingle());
    if (!d) { toast('Phiếu tạm không còn (có thể đã hoàn thành)', true); location.hash = '#/kiemkho'; return; }
    init.draft = { id: d.id, code: d.code }; fromData(d.data || {});
  } else if (KPRE.copy) { fromData(KPRE.copy); KPRE.copy = null; }
  const gv = can('gia_von');
  const dif = it => it.actual == null ? null : it.actual * (+it.rate || 1) - it.p.stock;
  const dataOf = D => ({ note: D.note || '', items: D.items.map(i => ({ product_id: i.p.id, actual: i.actual, rate: i.rate, uname: i.uname })) });
  docEditor(m, {
    title: init.draft ? `Kiểm kho · ${esc(init.draft.code)} ${cBadge('draft')}` : 'Kiểm kho', back: '#/kiemkho', init, allowAll: true, allowGroup: true, focusFirst: true, filterP: p => p.track_stock,
    tabs: [['all', 'Tất cả', () => true], ['khop', 'Khớp', it => it.actual != null && dif(it) === 0], ['lech', 'Lệch', it => it.actual != null && dif(it) !== 0], ['chua', 'Chưa kiểm', it => it.actual == null]],
    cols: [{ k: 'actual', t: 'Thực tế', type: 'qty', def: () => null, allowEmpty: true }, { k: 'diff', t: 'SL lệch', type: 'show', show: it => it.actual == null ? '' : `<span class="${dif(it) < 0 ? 'red' : dif(it) > 0 ? 'green' : ''}">${qtyF(dif(it))}</span>` },
      ...(gv ? [{ k: 'dv', t: 'Giá trị lệch', type: 'show', show: it => it.actual == null ? '' : money(Math.round(dif(it) * it.p.cost)) }] : [])],
    side: D => { const done = D.items.filter(i => i.actual != null); const up = done.filter(i => dif(i) > 0), down = done.filter(i => dif(i) < 0); const sq = l => l.reduce((s, i) => s + dif(i), 0), sv = l => l.reduce((s, i) => s + Math.round(dif(i) * i.p.cost), 0);
      return `<h2>Phiếu kiểm kho</h2><div class="sumrow"><span>Mã kiểm kho</span><b>${D.draft ? esc(D.draft.code) : '<span class="mute">Mã phiếu tự động</span>'}</b></div><div class="sumrow"><span>Trạng thái</span><b>Phiếu tạm</b></div>
      ${kvGrid([['Người kiểm', esc(S.me.name)], ['Đã kiểm', `${done.length}/${D.items.length} mặt hàng`], ['Tổng SL thực tế', qtyF(done.reduce((s, i) => s + i.actual * (+i.rate || 1), 0))], ['Lệch tăng', `<span class="green">+${qtyF(sq(up))}</span>${gv ? ` <span class="mute small">(${money(sv(up))})</span>` : ''}`], ['Lệch giảm', `<span class="red">${qtyF(sq(down))}</span>${gv ? ` <span class="mute small">(${money(sv(down))})</span>` : ''}`], ['Tổng chênh lệch', qtyF(sq(done)) + (gv ? ` <span class="mute small">(${money(sv(done))})</span>` : '')]])}
      <label class="f"><span>Ghi chú</span><textarea id="knote" rows="2">${esc(D.note || '')}</textarea></label><p class="mute small">Hàng chưa nhập số thực tế (mục "Chưa kiểm") sẽ không bị thay đổi tồn kho.</p><p class="err" id="kerr"></p>
      <div class="btn2"><button class="btn xl" id="ksave"${D.items.length ? '' : ' disabled'}>Lưu tạm</button><button class="btn pri xl" id="kok"${done.length ? '' : ' disabled'}>Hoàn thành</button></div>`; },
    bindSide: (el, D) => {
      $('#knote', el).onchange = e => { D.note = e.target.value; };
      $('#ksave', el).onclick = async e => {
        busy(e.target, true);
        try { const done = D.items.filter(i => i.actual != null); const r = await rpc('bh_draft_save', { p: { id: D.draft ? D.draft.id : null, kind: 'kiem', data: dataOf(D), summary: { act: done.reduce((s, i) => s + i.actual * (+i.rate || 1), 0), n: D.items.length, checked: done.length } } }); toast('Đã lưu tạm ' + r.code); location.hash = '#/kiemkho'; }
        catch (er) { $('#kerr', el).textContent = er.message; busy(e.target, false); }
      };
      $('#kok', el).onclick = async e => {
        // cùng một hàng có thể đếm ở nhiều đơn vị (vd 3 thùng + 5 chai): cộng dồn về đơn vị cơ bản
        const agg = new Map(); D.items.filter(i => i.actual != null).forEach(i => agg.set(i.p.id, (agg.get(i.p.id) || 0) + i.actual * (+i.rate || 1)));
        const items = [...agg].map(([product_id, actual]) => ({ product_id, actual })), miss = new Set(D.items.filter(i => i.actual == null && !agg.has(i.p.id)).map(i => i.p.id)).size;
        if (!await confirmBox(`Cân bằng tồn kho cho <b>${items.length}</b> mặt hàng theo số thực tế?${miss ? `<br><span class="mute">${miss} mặt hàng chưa kiểm sẽ giữ nguyên tồn kho.</span>` : ''}`, 'Hoàn thành', false)) return;
        busy(e.target, true);
        try { const r = await rpc('bh_stock_check', { p: { items, note: D.note || '', draft_id: D.draft ? D.draft.id : null } }); toast('Đã cân bằng kho ' + r.code); await loadProducts(); location.hash = '#/kiemkho'; } catch (er) { $('#kerr', el).textContent = er.message; busy(e.target, false); }
      };
    }
  });
}

// ======================= XUẤT HỦY =======================
const XH = {}, XNB = {}, XPRE = {};
const WST = { draft: ['Phiếu tạm', 'amber'], done: ['Hoàn thành', 'green'], cancelled: ['Đã hủy', 'red'] };
const wBadge = s => badge(...(WST[s] || WST.done));
export async function pageWriteoffs(m, qs, kind = 'huy') {
  if (!can('xuathuy')) return noPerm(m);
  const nb = kind === 'noibo', route = nb ? '#/xuatnoibo' : '#/xuathuy';
  if (qs.get('new') || qs.get('draft')) return writeoffEditor(m, kind, qs.get('draft'));
  await ensure('p');
  const gv = can('gia_von'), stt = nb ? 'Số lượng xuất' : 'Số lượng hủy', vt = nb ? 'Giá trị xuất' : 'Giá trị hủy';
  listPage(m, { branch: true,
    title: nb ? 'Xuất dùng nội bộ' : 'Xuất hủy', key: 'xh' + kind, state: nb ? XNB : XH, placeholder: 'Theo mã phiếu, lý do, ghi chú',
    filters: [{ ...TIME_FILTER, def: 'month' }, { k: 'st', t: 'Trạng thái', type: 'checks', def: ['draft', 'done'], server: false, options: [['draft', 'Phiếu tạm'], ['done', 'Hoàn thành'], ['cancelled', 'Đã hủy']] },
      { k: 'by', t: 'Người tạo', type: 'select', def: '', server: false, options: [['', 'Tất cả'], ...S.staff.map(x => [x.username, x.name])] }],
    actions: `<a class="btn pri" href="${route}?new=1">+ ${nb ? 'Xuất dùng nội bộ' : 'Xuất hủy'}</a><button class="btn ol" id="wxf">${icon('download')} Xuất file</button>`,
    load: async st => {
      const [a, d] = await Promise.all([sb.from('bh_writeoffs').select('*').eq('kind', kind).gte('created_at', startOf(st.from)).lt('created_at', endOf(st.to)).order('created_at', { ascending: false }).limit(1000).then(ok), sb.from('bh_drafts').select('*').eq('kind', kind).order('updated_at', { ascending: false }).limit(300).then(ok)]);
      return [...d.map(x => ({ id: 'd' + x.id, draft: x, code: x.code, created_at: x.updated_at, staff: x.staff, branch_id: x.branch_id, reason: (x.data || {}).reason || '', note: (x.data || {}).note || '', items: ((x.data || {}).items || []).map(i => ({ ...i, cost: (S.products.find(p => p.id === i.product_id) || {}).cost || 0 })), status: 'draft' })), ...a].map(w => ({ ...w, total_cost: w.total_cost != null ? w.total_cost : w.items.reduce((s, i) => s + Math.round(i.cost * i.qty), 0) }));
    },
    keys: w => [w.code, w.reason, w.note, ...(w.items || []).map(i => (i.name || '') + ' ' + (i.code || ''))], filter: (rows, st) => rows.filter(r => st.st.includes(r.status) && (!st.by || r.staff === st.by)),
    cols: () => [{ t: nb ? 'Mã phiếu' : 'Mã xuất hủy', r: w => `<b>${esc(w.code)}</b>` }, { t: 'Thời gian', r: w => dt(w.created_at) }, { t: 'Lý do', r: w => esc(w.reason) }, { t: stt, n: 1, r: w => qtyF(w.items.reduce((s, i) => s + +i.qty, 0)) }, ...(gv ? [{ t: vt, n: 1, r: w => money(w.total_cost) }] : []), { t: 'Ghi chú', hide: 1, r: w => esc(w.note || '') }, { t: 'Người tạo', r: w => esc(nameOf(w.staff)) }, { t: 'Trạng thái', r: w => wBadge(w.status) }],
    foot: l => { const d = l.filter(r => r.status === 'done'); return ['', '', '', qtyF(d.reduce((s, w) => s + w.items.reduce((a, i) => a + +i.qty, 0), 0)), ...(gv ? [money(d.reduce((s, w) => s + w.total_cost, 0))] : []), '', '', '']; },
    empty: nb ? 'Ghi lại hàng lấy ra dùng trong cửa hàng (pha chế thử, dùng cho nhân viên…). Tồn kho sẽ bị trừ.' : 'Chưa có phiếu xuất hủy',
    detail: (w, box, reload) => {
      const draft = w.status === 'draft';
      const items = draft ? w.items.map(i => { const p = S.products.find(x => x.id === i.product_id) || {}; return { ...i, code: p.code || '', name: p.name || '(hàng đã xóa)', unit: p.unit || '' }; }) : w.items;
      box.innerHTML = `<div class="dtitle">${esc(w.code)} ${wBadge(w.status)}</div>${kvGrid([[nb ? 'Mã phiếu' : 'Mã xuất hủy', esc(w.code)], [draft ? 'Cập nhật' : 'Thời gian', dt(w.created_at)], ['Người tạo', esc(nameOf(w.staff))], ['Lý do', esc(w.reason || '—')], ['Ghi chú', esc(w.note || '—')]])}
        ${table(items, [{ t: 'Mã hàng', k: 'code' }, { t: 'Tên hàng', r: i => esc(i.name) + (i.note ? `<div class="mute small">${esc(i.note)}</div>` : '') }, { t: 'ĐVT', r: i => esc(i.unit || '') }, { t: nb ? 'SL xuất' : 'SL hủy', n: 1, r: i => qtyF(i.qty) }, ...(gv ? [{ t: 'Giá vốn', n: 1, r: i => money(i.cost) }, { t: vt, n: 1, r: i => money(Math.round(i.cost * i.qty)) }] : [])]).html}
        <div class="totals"><div><span>Tổng ${nb ? 'SL xuất' : 'SL hủy'}</span><b>${qtyF(items.reduce((s, i) => s + +i.qty, 0))}</b></div>${gv ? `<div class="big"><span>Tổng ${vt.toLowerCase()}</span><b>${money(w.total_cost)}</b></div>` : ''}</div>
        <div class="dact">${draft ? '<button class="btn pri" id="wop">✎ Mở phiếu</button><button class="btn danger ghost" id="wdel">Xóa phiếu tạm</button>'
          : `<button class="btn" id="wpr">${icon('print')} In</button><button class="btn" id="wxf1">${icon('download')} Xuất file</button><button class="btn" id="wcp">Sao chép</button>${w.status === 'done' ? '<button class="btn danger ghost" id="wx">Hủy phiếu</button>' : ''}`}</div>`;
      const on = (id, fn) => { const b = $(id, box); if (b) b.onclick = fn; };
      on('#wop', () => { location.hash = route + '?draft=' + w.draft.id; });
      on('#wdel', async () => { if (!await confirmBox(`Xóa phiếu tạm <b>${esc(w.code)}</b>?`, 'Xóa')) return; try { await rpc('bh_draft_delete', { p_id: w.draft.id }); toast('Đã xóa phiếu tạm'); reload(); } catch (e) { fail(e); } });
      on('#wpr', () => printWriteoff(w, nb));
      on('#wxf1', () => exportXlsx((nb ? 'xuat-noi-bo-' : 'xuat-huy-') + w.code, items.map(i => ({ 'Mã hàng': i.code, 'Tên hàng': i.name, 'ĐVT': i.unit || '', [stt]: +i.qty, ...(gv ? { 'Giá vốn': i.cost, [vt]: Math.round(i.cost * i.qty) } : {}), 'Ghi chú': i.note || '' }))));
      on('#wcp', () => { XPRE.copy = { reason: w.reason, note: '', items: w.items.map(i => ({ product_id: i.product_id, qty: +i.qty, note: i.note || '' })) }; location.hash = route + '?new=1'; });
      on('#wx', async () => { if (!await confirmBox(`Hủy phiếu <b>${esc(w.code)}</b>? Hàng sẽ được cộng lại vào kho.`, 'Hủy phiếu')) return; try { await rpc('bh_cancel_writeoff', { p_id: w.id }); toast('Đã hủy ' + w.code); loadProducts(); reload(); } catch (e) { fail(e); } });
    },
    bind: (root, api) => { $('#wxf', root).onclick = () => exportXlsx(nb ? 'xuat-noi-bo' : 'xuat-huy', api.list().map(w => ({ 'Mã phiếu': w.code, 'Thời gian': dt(w.created_at), 'Lý do': w.reason || '', [stt]: w.items.reduce((s, i) => s + +i.qty, 0), ...(gv ? { [vt]: w.total_cost } : {}), 'Người tạo': nameOf(w.staff), 'Ghi chú': w.note || '', 'Trạng thái': WST[w.status][0] }))); }
  });
}
async function writeoffEditor(m, kind = 'huy', draftId) {
  await ensure('p');
  const nb = kind === 'noibo', route = nb ? '#/xuatnoibo' : '#/xuathuy', gv = can('gia_von');
  const init = { items: [] };
  const fromData = dd => { init.reason = dd.reason || ''; init.note = dd.note || ''; (dd.items || []).forEach(i => { const p = S.products.find(x => x.id === i.product_id && x.track_stock); if (p) init.items.push({ p, qty: +i.qty || 1, note: i.note || '', rate: +i.rate || 1, uname: i.uname || p.unit || '' }); }); };
  if (draftId) {
    const d = ok(await sb.from('bh_drafts').select('*').eq('id', +draftId).eq('kind', kind).maybeSingle());
    if (!d) { toast('Phiếu tạm không còn (có thể đã hoàn thành)', true); location.hash = route; return; }
    init.draft = { id: d.id, code: d.code }; fromData(d.data || {});
  } else if (XPRE.copy) { fromData(XPRE.copy); XPRE.copy = null; }
  const dataOf = D => ({ reason: D.reason || '', note: D.note || '', items: D.items.map(i => ({ product_id: i.p.id, qty: i.qty, note: i.note || '', rate: i.rate, uname: i.uname })) });
  docEditor(m, {
    title: init.draft ? `${nb ? 'Xuất dùng nội bộ' : 'Xuất hủy'} · ${esc(init.draft.code)} ${wBadge('draft')}` : nb ? 'Xuất dùng nội bộ' : 'Xuất hủy hàng', back: route, init, filterP: p => p.track_stock, allowGroup: true,
    cols: [{ k: 'qty', t: nb ? 'SL xuất' : 'SL hủy', type: 'qty' }, ...(gv ? [{ k: 'gv', t: 'Giá vốn', type: 'show', show: it => money(it.p.cost * (+it.rate || 1)) }] : [])], line: gv ? it => it.p.cost * baseQ(it, 'qty') : null, lineT: nb ? 'Giá trị xuất' : 'Giá trị hủy', noLineEdit: true, extra: { note: true },
    side: D => `<h2>${nb ? 'Phiếu xuất dùng nội bộ' : 'Phiếu xuất hủy'}</h2><div class="sumrow"><span>Mã phiếu</span><b>${D.draft ? esc(D.draft.code) : '<span class="mute">Mã phiếu tự động</span>'}</b></div><div class="sumrow"><span>Trạng thái</span><b>Phiếu tạm</b></div>
      ${kvGrid([['Người tạo', esc(S.me.name)], ['Số mặt hàng', D.items.length], [nb ? 'Tổng SL xuất' : 'Tổng SL hủy', qtyF(D.items.reduce((s, i) => s + baseQ(i, 'qty'), 0))], gv && [nb ? 'Tổng giá trị xuất' : 'Tổng giá trị hủy', money(D.items.reduce((s, i) => s + Math.round(i.p.cost * baseQ(i, 'qty')), 0))]])}
      ${D.items.some(i => baseQ(i, 'qty') > i.p.stock) ? `<p class="warnline">Có hàng ${nb ? 'xuất' : 'hủy'} nhiều hơn tồn kho.</p>` : ''}
      <label class="f"><span>Lý do</span><input id="wr" list="wrl" value="${esc(D.reason || '')}" placeholder="${nb ? 'Pha chế thử, dùng cho nhân viên…' : 'Hàng hỏng, hết hạn…'}"><datalist id="wrl">${(nb ? ['Pha chế thử', 'Dùng cho nhân viên', 'Dùng trưng bày', 'Tặng khách'] : ['Hàng hỏng', 'Hết hạn sử dụng', 'Mất hàng', 'Hàng lỗi từ nhà cung cấp']).map(x => `<option value="${x}">`).join('')}</datalist></label>
      <label class="f"><span>Ghi chú</span><textarea id="wn" rows="2">${esc(D.note || '')}</textarea></label><p class="err" id="werr"></p>
      <div class="btn2"><button class="btn xl" id="wsave"${D.items.length ? '' : ' disabled'}>Lưu tạm</button><button class="btn pri xl" id="wok"${D.items.length ? '' : ' disabled'}>Hoàn thành</button></div>`,
    bindSide: (el, D) => {
      $('#wr', el).onchange = e => { D.reason = e.target.value; }; $('#wn', el).onchange = e => { D.note = e.target.value; };
      $('#wsave', el).onclick = async e => { D.reason = $('#wr', el).value; D.note = $('#wn', el).value; busy(e.target, true); try { const r = await rpc('bh_draft_save', { p: { id: D.draft ? D.draft.id : null, kind, data: dataOf(D), summary: { qty: D.items.reduce((s, i) => s + i.qty, 0) } } }); toast('Đã lưu tạm ' + r.code); location.hash = route; } catch (er) { $('#werr', el).textContent = er.message; busy(e.target, false); } };
      $('#wok', el).onclick = async e => {
        if (!await confirmBox(`${nb ? 'Xuất dùng nội bộ' : 'Xuất hủy'} <b>${D.items.length}</b> mặt hàng? Tồn kho sẽ bị trừ.`, 'Hoàn thành', false)) return;
        busy(e.target, true);
        try { const r = await rpc('bh_writeoff', { p: { kind, draft_id: D.draft ? D.draft.id : null, items: D.items.map(i => ({ product_id: i.p.id, qty: baseQ(i, 'qty'), note: unitNote(i, 'qty', i.note) })), reason: $('#wr', el).value, note: $('#wn', el).value } }); toast('Đã tạo phiếu ' + r.code); await loadProducts(); location.hash = route; } catch (er) { $('#werr', el).textContent = er.message; busy(e.target, false); }
      };
    }
  });
}
export { moneyInputs };
