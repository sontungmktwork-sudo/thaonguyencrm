// Khuyến mại, Voucher, Tích điểm, Thu khác, Đặt hàng nhập, Lịch sử thao tác
import { S, sb, ok, rpc, $, $$, esc, money, qtyF, parseMoney, parseQty, can, isAdmin, nameOf, toast, fail, openModal, closeModal, modalHead, confirmBox, table, picker, ensure, loadProducts, loadCats, loadSuppliers, catName, dt, exportXlsx, busy, badge, icon, moneyInputs, listPage, detailTabs, kvGrid, TIME_FILTER, startOf, endOf, emptyState, printHtml, METHODS } from './core.js';
import { addPrint, printPO } from './print.js';
import { noPerm, docEditor, baseQ, baseP, unitNote } from './goods.js';
import { supplierBox, bindSupplier } from './trans.js';

export const PKIND = { invoice_discount: 'Hóa đơn – Giảm giá hóa đơn', invoice_gift: 'Hóa đơn – Tặng hàng', item_discount: 'Hàng hóa – Giảm giá hàng', buy_get: 'Hàng hóa – Mua hàng tặng hàng', qty_price: 'Hàng hóa – Giá bán theo số lượng mua', buy_discount: 'Hàng hóa – Mua hàng giảm giá hàng' };
const DOWS = [[1, 'T2'], [2, 'T3'], [3, 'T4'], [4, 'T5'], [5, 'T6'], [6, 'T7'], [7, 'CN']];
const pname = id => (S.products.find(p => p.id === +id) || {}).name || '?';
const toLocal = v => v ? new Date(new Date(v).getTime() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : '';
const promoState = p => !p.active ? ['Ngừng áp dụng', ''] : p.end_at && new Date(p.end_at) < new Date() ? ['Hết hạn', 'red'] : p.start_at && new Date(p.start_at) > new Date() ? ['Chưa bắt đầu', 'amber'] : ['Đang áp dụng', 'green'];
export function promoText(p) {
  const c = p.cond || {}, r = p.reward || {};
  const val = r.pct != null ? r.pct + '%' : r.price != null ? 'giá ' + money(r.price) : money(r.amount || 0);
  if (p.kind === 'invoice_discount') return `Hóa đơn từ ${money(c.min_total || 0)}: giảm ${val}${r.max ? ` (tối đa ${money(r.max)})` : ''}`;
  if (p.kind === 'invoice_gift') return `Hóa đơn từ ${money(c.min_total || 0)}: tặng ${qtyF(r.qty || 1)} ${esc(pname(r.product_id))}`;
  if (p.kind === 'item_discount') return `${c.all ? 'Tất cả hàng' : [...(c.cat_ids || []).map(id => 'nhóm ' + catName(id)), ...(c.product_ids || []).map(pname)].join(', ') || '—'}${c.min_qty ? `, mua từ ${qtyF(c.min_qty)}` : ''}: giảm ${val}`;
  const scopeT = () => c.all ? 'Tất cả hàng' : [...(c.cat_ids || []).map(id => 'nhóm ' + catName(id)), ...(c.product_ids || []).map(pname)].join(', ') || '—';
  if (p.kind === 'qty_price') return `${esc(scopeT())}: ${(r.tiers || []).slice().sort((a, b) => a.min_qty - b.min_qty).map(t => `từ ${qtyF(t.min_qty)} → ${t.pct != null ? 'giảm ' + t.pct + '%' : money(t.price)}`).join('; ')}`;
  if (p.kind === 'buy_discount') return `Mua ${qtyF(c.qty || 1)} ${esc(pname(c.product_id))}: ${esc(pname(r.product_id))} ${val.startsWith('giá') ? 'bán ' + val : 'giảm ' + val}${r.qty ? ` (tối đa ${qtyF(r.qty)} sp mỗi lần mua)` : ''}`;
  return `Mua ${qtyF(c.qty || 1)} ${esc(pname(c.product_id))} tặng ${qtyF(r.qty || 1)} ${esc(pname(r.product_id))}`;
}

// ======================= KHUYẾN MẠI =======================
const KM = {};
export async function pagePromotions(m) {
  if (!can('khuyenmai')) return noPerm(m);
  await Promise.all([ensure('p', 'c'), loadCats()]);
  listPage(m, {
    title: 'Khuyến mại', key: 'khuyenmai', state: KM, placeholder: 'Theo mã, tên chương trình',
    filters: [{ k: 'st', t: 'Trạng thái', type: 'pills', def: '', options: [['', 'Tất cả'], ['on', 'Đang áp dụng'], ['off', 'Ngừng / hết hạn']] }, { k: 'kind', t: 'Hình thức', type: 'select', def: '', options: [['', 'Tất cả hình thức'], ...Object.entries(PKIND)] }],
    actions: `<button class="btn ol" id="kadd">+ Khuyến mại</button>`,
    load: async () => ok(await sb.from('bh_promotions').select('*').order('created_at', { ascending: false })),
    keys: p => [p.code, p.name], filter: (rows, st) => rows.filter(p => (!st.kind || p.kind === st.kind) && (!st.st || (st.st === 'on') === (promoState(p)[0] === 'Đang áp dụng'))),
    cols: () => [{ t: 'Mã', k: 'code' }, { t: 'Tên chương trình', r: p => `<b>${esc(p.name)}</b>` }, { t: 'Hình thức', r: p => PKIND[p.kind] }, { t: 'Nội dung', r: p => promoText(p) }, { t: 'Thời gian', r: p => `${p.start_at ? dt(p.start_at) : 'Từ nay'} – ${p.end_at ? dt(p.end_at) : 'Không giới hạn'}` }, { t: 'Trạng thái', r: p => badge(...promoState(p)) }],
    emptyTitle: 'Chưa có chương trình khuyến mại', empty: 'Bấm “+ Khuyến mại” để tạo: giảm giá hóa đơn, giảm giá hàng, mua X tặng Y…',
    detail: (p, box, reload) => {
      box.innerHTML = `<div class="dtitle">${esc(p.name)} ${badge(...promoState(p))}</div>${kvGrid([['Mã', esc(p.code)], ['Hình thức', PKIND[p.kind]], ['Nội dung', promoText(p)], ['Bắt đầu', p.start_at ? dt(p.start_at) : 'Từ nay'], ['Kết thúc', p.end_at ? dt(p.end_at) : 'Không giới hạn'], ['Ngày trong tuần', p.dows.length ? p.dows.map(d => DOWS[d - 1][1]).join(', ') : 'Mọi ngày'], ['Giờ áp dụng', p.hour_from != null || p.hour_to != null ? `${p.hour_from ?? 0}h – ${p.hour_to ?? 24}h` : 'Cả ngày'], ['Nhóm khách', p.groups.length ? esc(p.groups.join(', ')) : 'Tất cả khách'], ['Ghi chú', esc(p.note || '—')]])}
        <div class="dact"><button class="btn danger ghost" id="pdel">Xóa</button><button class="btn ol" id="ptog">${p.active ? 'Ngừng áp dụng' : 'Áp dụng lại'}</button><button class="btn pri" id="pedit">Cập nhật</button></div>`;
      $('#pedit', box).onclick = () => promoForm(p, reload);
      $('#ptog', box).onclick = async () => { try { ok(await sb.from('bh_promotions').update({ active: !p.active }).eq('id', p.id)); reload(); } catch (e) { fail(e); } };
      $('#pdel', box).onclick = async () => { if (!await confirmBox(`Xóa chương trình <b>${esc(p.name)}</b>?`, 'Xóa')) return; try { ok(await sb.from('bh_promotions').delete().eq('id', p.id)); reload(); } catch (e) { fail(e); } };
    },
    bind: (root, a) => { $('#kadd', root).onclick = () => promoForm(null, a.reload); }
  });
}
async function promoForm(p, after) {
  const groups = [...new Set([...ok(await sb.from('bh_customer_groups').select('name')).map(g => g.name), ...S.customers.map(c => c.grp).filter(Boolean)])];
  p = p || { name: '', kind: 'invoice_discount', cond: {}, reward: {}, active: true, dows: [], groups: [], note: '' };
  const st = { kind: p.kind, cond: { ...p.cond }, reward: { ...p.reward } };
  const prodOpts = sel => S.products.filter(x => x.active).map(x => `<option value="${x.id}"${+sel === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('');
  const sh = openModal(`${modalHead(p.id ? 'Sửa khuyến mại' : 'Thêm khuyến mại')}
    <div class="tabs sm"><button class="tab on" data-t="info">Thông tin</button><button class="tab" data-t="time">Thời gian áp dụng</button><button class="tab" data-t="who">Phạm vi áp dụng</button></div>
    <div class="fpane" data-t="info"><div class="fgrid"><label class="f"><span>Tên chương trình *</span><input id="pn" value="${esc(p.name)}" placeholder="vd: Giảm 10% cuối tuần"></label>
      <label class="f"><span>Hình thức</span><select id="pk">${Object.entries(PKIND).map(([k, l]) => `<option value="${k}"${st.kind === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>
      <div id="pcond" class="pcond"></div><label class="f"><span>Ghi chú</span><input id="pno" value="${esc(p.note)}"></label><label class="chk"><input type="checkbox" id="pac"${p.active ? ' checked' : ''}> Đang áp dụng</label></div>
    <div class="fpane" data-t="time" hidden><div class="fgrid"><label class="f"><span>Từ ngày</span><input type="datetime-local" id="ps" value="${toLocal(p.start_at)}"></label><label class="f"><span>Đến ngày</span><input type="datetime-local" id="pe" value="${toLocal(p.end_at)}"></label></div>
      <div class="f"><span>Áp dụng vào các ngày (bỏ trống = mọi ngày)</span><div class="pills" id="pdw">${DOWS.map(([k, l]) => `<button type="button" class="pill${p.dows.includes(k) ? ' on' : ''}" data-v="${k}">${l}</button>`).join('')}</div></div>
      <div class="row"><label class="f grow"><span>Từ giờ</span><input id="ph1" inputmode="numeric" value="${p.hour_from ?? ''}" placeholder="0"></label><label class="f grow"><span>Đến giờ</span><input id="ph2" inputmode="numeric" value="${p.hour_to ?? ''}" placeholder="24"></label></div><p class="mute small">Vd: giờ vàng 14 – 17.</p></div>
    <div class="fpane" data-t="who" hidden><div class="f"><span>Nhóm khách hàng được hưởng (bỏ trống = tất cả khách, kể cả khách lẻ)</span><div class="pills" id="pgr">${groups.map(g => `<button type="button" class="pill${p.groups.includes(g) ? ' on' : ''}" data-v="${esc(g)}">${esc(g)}</button>`).join('') || '<span class="mute">Chưa có nhóm khách hàng</span>'}</div></div></div>
    <p class="err" id="perr"></p><div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="pok">Lưu</button></div>`, { wide: true });
  $$('.tabs .tab', sh).forEach(b => b.onclick = () => { $$('.tabs .tab', sh).forEach(x => x.classList.toggle('on', x === b)); $$('.fpane', sh).forEach(t => { t.hidden = t.dataset.t !== b.dataset.t; }); });
  $$('#pdw .pill,#pgr .pill', sh).forEach(b => b.onclick = () => b.classList.toggle('on'));
  const valBox = (opts) => `<div class="row"><select id="rv_t">${opts.map(([k, l]) => `<option value="${k}"${st.reward[k] != null ? ' selected' : ''}>${l}</option>`).join('')}</select><input id="rv_v" class="grow" inputmode="decimal" value="${st.reward.pct ?? (st.reward.amount != null ? money(st.reward.amount) : st.reward.price != null ? money(st.reward.price) : '')}"></div>`;
  const draw = keep => {
    if (!keep && st.kind === 'qty_price' && $('.tiers', sh)) st.reward.tiers = $$('.tiers tbody tr', sh).map(tr => ({ min_qty: parseQty($('.t_q', tr).value), price: parseMoney($('.t_p', tr).value) }));
    const c = st.cond, r = st.reward, el = $('#pcond', sh);
    if (st.kind === 'invoice_discount') el.innerHTML = `<div class="fgrid"><label class="f"><span>Tổng tiền hàng từ</span><input class="money" id="c_min" value="${money(c.min_total || 0)}"></label><div class="f"><span>Giảm</span>${valBox([['amount', 'VND'], ['pct', '%']])}</div><label class="f"><span>Giảm tối đa (khi giảm %, 0 = không giới hạn)</span><input class="money" id="r_max" value="${money(r.max || 0)}"></label></div>`;
    else if (st.kind === 'invoice_gift') el.innerHTML = `<div class="fgrid"><label class="f"><span>Tổng tiền hàng từ</span><input class="money" id="c_min" value="${money(c.min_total || 0)}"></label><label class="f"><span>Hàng tặng</span><select id="r_p">${prodOpts(r.product_id)}</select></label><label class="f"><span>Số lượng tặng</span><input id="r_q" inputmode="decimal" value="${r.qty || 1}"></label></div>`;
    else if (st.kind === 'buy_get') el.innerHTML = `<div class="fgrid"><label class="f"><span>Khi mua hàng</span><select id="c_p">${prodOpts(c.product_id)}</select></label><label class="f"><span>Số lượng mua</span><input id="c_q" inputmode="decimal" value="${c.qty || 1}"></label><label class="f"><span>Được tặng hàng</span><select id="r_p">${prodOpts(r.product_id)}</select></label><label class="f"><span>Số lượng tặng</span><input id="r_q" inputmode="decimal" value="${r.qty || 1}"></label><label class="f"><span>Tặng tối đa (lần / hóa đơn, 0 = không giới hạn)</span><input id="r_mt" inputmode="numeric" value="${r.max_times || 0}"></label></div>`;
    else if (st.kind === 'buy_discount') el.innerHTML = `<div class="fgrid"><label class="f"><span>Khi mua hàng</span><select id="c_p">${prodOpts(c.product_id)}</select></label><label class="f"><span>Số lượng mua</span><input id="c_q" inputmode="decimal" value="${c.qty || 1}"></label><label class="f"><span>Được giảm giá hàng</span><select id="r_p">${prodOpts(r.product_id)}</select></label><div class="f"><span>Mức giảm trên mỗi sản phẩm</span>${valBox([['pct', '% giảm'], ['amount', 'Giảm VND'], ['price', 'Bán với giá']])}</div><label class="f"><span>Số sản phẩm được giảm mỗi lần mua (0 = tất cả)</span><input id="r_q" inputmode="decimal" value="${r.qty || 0}"></label></div><p class="mute small">Vd: mua 1 thùng bia được giảm 50% cho 1 gói đá; mua 2 lần thì 2 gói được giảm.</p>`;
    else {
      el.innerHTML = `<div class="f"><span>Áp dụng cho</span><div class="pills" id="c_scope">${[['all', 'Tất cả hàng'], ['cat', 'Theo nhóm hàng'], ['prod', 'Hàng cụ thể']].map(([k, l]) => `<button type="button" class="pill${(c.all ? 'all' : (c.product_ids || []).length ? 'prod' : (c.cat_ids || []).length ? 'cat' : st.scope || 'all') === k ? ' on' : ''}" data-v="${k}">${l}</button>`).join('')}</div></div><div id="c_list"></div>
        ${st.kind === 'qty_price' ? `<div class="f"><span>Bảng giá theo số lượng mua (mỗi dòng hàng)</span><table class="dt tiers"><thead><tr><th>Mua từ số lượng</th><th>Giá bán mỗi sản phẩm</th><th></th></tr></thead><tbody>${(r.tiers && r.tiers.length ? r.tiers : [{ min_qty: '', price: '' }]).map((t, k) => `<tr><td><input class="sm t_q" inputmode="decimal" value="${t.min_qty ?? ''}" placeholder="vd: 10"></td><td><input class="sm money t_p" inputmode="numeric" value="${t.price != null && t.price !== '' ? money(t.price) : ''}" placeholder="vd: 45,000"></td><td><button type="button" class="cx t_x" data-k="${k}">×</button></td></tr>`).join('')}</tbody></table><button type="button" class="btn sm ol" id="t_add">+ Thêm bậc giá</button><p class="mute small">Vd: mua từ 5 gói giá 48.000đ, từ 10 gói giá 45.000đ. Mua dưới bậc thấp nhất thì bán giá thường.</p></div>`
          : `<div class="fgrid"><label class="f"><span>Mua từ số lượng (mỗi dòng hàng)</span><input id="c_mq" inputmode="decimal" value="${c.min_qty || 0}"></label><div class="f"><span>Mức ưu đãi trên mỗi sản phẩm</span>${valBox([['pct', '% giảm'], ['amount', 'Giảm VND'], ['price', 'Bán với giá']])}</div></div>`}`;
      const readT = () => { r.tiers = $$('.tiers tbody tr', sh).map(tr => ({ min_qty: parseQty($('.t_q', tr).value), price: parseMoney($('.t_p', tr).value) })); };
      const ta = $('#t_add', sh); if (ta) { ta.onclick = () => { readT(); r.tiers.push({ min_qty: '', price: '' }); draw(true); }; $$('.t_x', sh).forEach(b => b.onclick = () => { readT(); r.tiers.splice(+b.dataset.k, 1); draw(true); }); }
      const scope = c.all ? 'all' : (c.product_ids || []).length ? 'prod' : (c.cat_ids || []).length ? 'cat' : st.scope || 'all';
      const cl = $('#c_list', sh);
      if (scope === 'cat') cl.innerHTML = `<div class="pills">${S.cats.map(k => `<button type="button" class="pill c_cat${(c.cat_ids || []).includes(k.id) ? ' on' : ''}" data-v="${k.id}">${esc(k.name)}</button>`).join('') || '<span class="mute">Chưa có nhóm hàng</span>'}</div>`;
      else if (scope === 'prod') { cl.innerHTML = `<div class="srch">${icon('search')}<input id="c_pq" placeholder="Tìm hàng để thêm"></div><div class="pills mt">${(c.product_ids || []).map(id => `<span class="tag">${esc(pname(id))}<button type="button" data-x="${id}">×</button></span>`).join('')}</div>`;
        picker($('#c_pq', sh), { list: () => S.products.filter(x => x.active), text: x => x.name, keys: x => x.code, sub: x => esc(x.code), openOnFocus: false, onPick: x => { c.product_ids = [...new Set([...(c.product_ids || []), x.id])]; delete c.all; delete c.cat_ids; draw(); } });
        $$('[data-x]', cl).forEach(b => b.onclick = () => { c.product_ids = c.product_ids.filter(i => i !== +b.dataset.x); st.scope = 'prod'; draw(); }); }
      $$('#c_scope .pill', sh).forEach(b => b.onclick = () => { st.scope = b.dataset.v; delete c.all; delete c.cat_ids; delete c.product_ids; if (b.dataset.v === 'all') c.all = true; draw(); });
      $$('.c_cat', sh).forEach(b => b.onclick = () => { const id = +b.dataset.v; c.cat_ids = (c.cat_ids || []).includes(id) ? c.cat_ids.filter(x => x !== id) : [...(c.cat_ids || []), id]; delete c.all; st.scope = 'cat'; draw(); });
    }
    moneyInputs(el);
  };
  $('#pk', sh).onchange = e => { st.kind = e.target.value; st.cond = {}; st.reward = {}; draw(true); };
  draw();
  $('#pok', sh).onclick = async e => {
    const g = id => $('#' + id, sh), c = st.cond, r = {};
    const rv = () => { const t = g('rv_t').value, v = g('rv_v').value; r[t] = t === 'pct' ? Math.min(100, parseQty(v)) : parseMoney(v); };
    if (st.kind === 'invoice_discount') { c.min_total = parseMoney(g('c_min').value); rv(); const mx = parseMoney(g('r_max').value); if (mx) r.max = mx; }
    else if (st.kind === 'invoice_gift') { c.min_total = parseMoney(g('c_min').value); r.product_id = +g('r_p').value; r.qty = parseQty(g('r_q').value) || 1; }
    else if (st.kind === 'buy_get') { c.product_id = +g('c_p').value; c.qty = parseQty(g('c_q').value) || 1; r.product_id = +g('r_p').value; r.qty = parseQty(g('r_q').value) || 1; r.max_times = parseInt(g('r_mt').value) || 0; }
    else if (st.kind === 'buy_discount') { c.product_id = +g('c_p').value; c.qty = parseQty(g('c_q').value) || 1; r.product_id = +g('r_p').value; r.qty = parseQty(g('r_q').value) || 0; rv(); }
    else if (st.kind === 'qty_price') {
      r.tiers = $$('.tiers tbody tr', sh).map(tr => ({ min_qty: parseQty($('.t_q', tr).value), price: parseMoney($('.t_p', tr).value) })).filter(t => t.min_qty > 0 && t.price > 0).sort((a, b) => a.min_qty - b.min_qty);
      if (!r.tiers.length) { $('#perr', sh).textContent = 'Nhập ít nhất một bậc: số lượng và giá bán'; return; }
      if (!c.all && !(c.cat_ids || []).length && !(c.product_ids || []).length) { $('#perr', sh).textContent = 'Chọn hàng hoặc nhóm hàng áp dụng'; return; }
    }
    else { c.min_qty = parseQty(g('c_mq').value); rv(); if (!c.all && !(c.cat_ids || []).length && !(c.product_ids || []).length) c.all = true; }
    const row = { name: g('pn').value.trim(), kind: st.kind, cond: c, reward: r, note: g('pno').value.trim(), active: g('pac').checked,
      start_at: g('ps').value ? new Date(g('ps').value).toISOString() : null, end_at: g('pe').value ? new Date(g('pe').value).toISOString() : null,
      dows: $$('#pdw .pill.on', sh).map(b => +b.dataset.v), groups: $$('#pgr .pill.on', sh).map(b => b.dataset.v),
      hour_from: g('ph1').value.trim() === '' ? null : Math.max(0, Math.min(23, parseInt(g('ph1').value))), hour_to: g('ph2').value.trim() === '' ? null : Math.max(1, Math.min(24, parseInt(g('ph2').value))) };
    if (!row.name) { $('#perr', sh).textContent = 'Nhập tên chương trình'; return; }
    busy(e.target, true);
    try { if (p.id) ok(await sb.from('bh_promotions').update(row).eq('id', p.id)); else ok(await sb.from('bh_promotions').insert(row)); closeModal(); toast('Đã lưu khuyến mại'); after(); } catch (er) { $('#perr', sh).textContent = er.message; busy(e.target, false); }
  };
}

// ======================= VOUCHER =======================
const VC = {};
export async function pageVouchers(m) {
  if (!can('khuyenmai')) return noPerm(m);
  listPage(m, {
    title: 'Voucher', key: 'voucher', state: VC, placeholder: 'Theo mã, tên đợt phát hành',
    filters: [{ k: 'st', t: 'Trạng thái', type: 'pills', def: '', options: [['', 'Tất cả'], ['1', 'Đang áp dụng'], ['0', 'Ngừng']] }],
    actions: `<button class="btn ol" id="vadd">+ Đợt phát hành voucher</button>`,
    load: async () => { const b = ok(await sb.from('bh_voucher_batches').select('*').order('created_at', { ascending: false })); const v = ok(await sb.from('bh_vouchers').select('batch_id,status').limit(20000)); b.forEach(x => { x.n = v.filter(y => y.batch_id === x.id).length; x.used = v.filter(y => y.batch_id === x.id && y.status === 'used').length; }); return b; },
    keys: b => [b.code, b.name], filter: (rows, st) => rows.filter(b => st.st === '' || String(+b.active) === st.st),
    cols: () => [{ t: 'Mã đợt', k: 'code' }, { t: 'Tên', r: b => `<b>${esc(b.name)}</b>` }, { t: 'Mệnh giá', n: 1, r: b => b.kind === 'pct' ? `${+b.value}%${b.max_value ? ` (tối đa ${money(b.max_value)})` : ''}` : money(b.value) }, { t: 'Đơn tối thiểu', n: 1, r: b => money(b.min_total) }, { t: 'Đã phát hành', n: 1, r: b => b.n }, { t: 'Đã dùng', n: 1, r: b => b.used }, { t: 'Hiệu lực', r: b => `${b.start_at ? dt(b.start_at) : 'Từ nay'} – ${b.end_at ? dt(b.end_at) : 'Không giới hạn'}` }, { t: 'Trạng thái', r: b => b.active ? badge('Đang áp dụng', 'green') : badge('Ngừng') }],
    emptyTitle: 'Chưa có voucher', empty: 'Tạo đợt phát hành, hệ thống sinh mã để tặng khách. Khách đưa mã khi thanh toán sẽ được giảm.',
    detail: async (b, box, reload) => {
      const codes = ok(await sb.from('bh_vouchers').select('*').eq('batch_id', b.id).order('created_at').limit(2000));
      await detailTabs(box, {
        title: esc(b.name),
        tabs: [['list', `Danh sách mã (${codes.length})`, el => { el.innerHTML = table(codes, [{ t: 'Mã voucher', r: c => `<b>${esc(c.code)}</b>` }, { t: 'Trạng thái', r: c => c.status === 'new' ? badge('Chưa dùng', 'blue') : c.status === 'used' ? badge('Đã dùng', 'green') : badge('Đã hủy', 'red') }, { t: 'Hóa đơn', k: 'invoice_code' }, { t: 'Ngày dùng', r: c => c.used_at ? dt(c.used_at) : '' }], { empty: 'Chưa phát hành mã nào' }).html; }]],
        actions: `<button class="btn ol" data-a="tog">${b.active ? 'Ngừng áp dụng' : 'Áp dụng lại'}</button><button class="btn ol" data-a="x">${icon('download')} Xuất mã</button><button class="btn ol" data-a="pr">${icon('print')} In voucher</button><button class="btn pri" data-a="gen">+ Phát hành thêm mã</button>`,
        bind: el => {
          $('.dact [data-a=tog]', el).onclick = async () => { try { ok(await sb.from('bh_voucher_batches').update({ active: !b.active }).eq('id', b.id)); reload(); } catch (e) { fail(e); } };
          $('.dact [data-a=x]', el).onclick = () => exportXlsx('voucher-' + b.code, codes.map(c => ({ 'Mã voucher': c.code, 'Trạng thái': c.status === 'new' ? 'Chưa dùng' : 'Đã dùng', 'Hóa đơn': c.invoice_code })));
          $('.dact [data-a=pr]', el).onclick = () => { const list = codes.filter(c => c.status === 'new'); if (!list.length) return toast('Không còn mã chưa dùng', true); printHtml(list.map(c => `<div style="border:1px dashed #000;padding:8px;margin:0 0 6px;text-align:center"><b>${esc(S.shop.name || '')}</b><div>${esc(b.name)}</div><div style="font-size:16px;font-weight:700;margin:4px 0">${b.kind === 'pct' ? +b.value + '%' : money(b.value) + ' đ'}</div><div>Mã: <b>${esc(c.code)}</b></div>${b.min_total ? `<div class="s">Áp dụng cho hóa đơn từ ${money(b.min_total)}</div>` : ''}${b.end_at ? `<div class="s">HSD: ${dt(b.end_at)}</div>` : ''}</div>`).join(''), { size: S.shop.paper || '80mm' }); };
          $('.dact [data-a=gen]', el).onclick = () => genCodes(b, reload);
        }
      });
    },
    bind: (root, a) => { $('#vadd', root).onclick = () => batchForm(a.reload); }
  });
}
function batchForm(after) {
  const sh = openModal(`${modalHead('Đợt phát hành voucher')}<div class="fgrid"><label class="f span2"><span>Tên đợt *</span><input id="bn" placeholder="vd: Tri ân khách hàng tháng 12"></label>
    <label class="f"><span>Mệnh giá</span><div class="row"><input id="bv" class="grow" inputmode="decimal" placeholder="20,000"><select id="bk"><option value="amount">VND</option><option value="pct">%</option></select></div></label>
    <label class="f"><span>Giảm tối đa (khi theo %)</span><input class="money" id="bm" placeholder="0"></label><label class="f"><span>Áp dụng cho hóa đơn từ</span><input class="money" id="bt" placeholder="0"></label>
    <label class="f"><span>Số lượng mã phát hành</span><input id="bc" inputmode="numeric" value="10"></label><label class="f"><span>Từ ngày</span><input type="datetime-local" id="bs"></label><label class="f"><span>Đến ngày</span><input type="datetime-local" id="be"></label>
    <label class="f"><span>Tiền tố mã</span><input id="bp" value="TN" maxlength="6"></label></div><p class="err" id="berr"></p><div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="bok">Phát hành</button></div>`, { wide: true });
  $('#bok', sh).onclick = async e => {
    const k = $('#bk', sh).value, row = { name: $('#bn', sh).value.trim(), kind: k, value: k === 'pct' ? Math.min(100, parseQty($('#bv', sh).value)) : parseMoney($('#bv', sh).value), max_value: parseMoney($('#bm', sh).value), min_total: parseMoney($('#bt', sh).value),
      start_at: $('#bs', sh).value ? new Date($('#bs', sh).value).toISOString() : null, end_at: $('#be', sh).value ? new Date($('#be', sh).value).toISOString() : null };
    if (!row.name || !row.value) { $('#berr', sh).textContent = 'Nhập tên đợt và mệnh giá'; return; }
    busy(e.target, true);
    try { const b = ok(await sb.from('bh_voucher_batches').insert(row).select().single()); const n = await rpc('bh_voucher_generate', { p_batch: b.id, p_count: Math.max(1, parseInt($('#bc', sh).value) || 1), p_prefix: $('#bp', sh).value }); closeModal(); toast(`Đã phát hành ${n} mã voucher`); after(); } catch (er) { $('#berr', sh).textContent = er.message; busy(e.target, false); }
  };
}
function genCodes(b, after) {
  const sh = openModal(`${modalHead('Phát hành thêm mã', esc(b.name))}<label class="f"><span>Số lượng</span><input id="gc" inputmode="numeric" value="10"></label><label class="f"><span>Tiền tố mã</span><input id="gp" value="TN" maxlength="6"></label><div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="gok">Phát hành</button></div>`);
  $('#gok', sh).onclick = async () => { try { const n = await rpc('bh_voucher_generate', { p_batch: b.id, p_count: Math.max(1, parseInt($('#gc', sh).value) || 1), p_prefix: $('#gp', sh).value }); closeModal(); toast(`Đã phát hành ${n} mã`); after(); } catch (e) { fail(e); } };
}

// ======================= TÍCH ĐIỂM =======================
export async function pageLoyalty(m) {
  if (!can('khuyenmai')) return noPerm(m);
  const cur = (ok(await sb.from('bh_settings').select('value').eq('key', 'loyalty').maybeSingle()) || {}).value || { enabled: false, earn_per: 10000, redeem_value: 1000 };
  const top = ok(await sb.from('bh_customers').select('id,code,name,phone,points').gt('points', 0).order('points', { ascending: false }).limit(50));
  m.innerHTML = `<div class="page narrow"><div class="phead"><h1>Tích điểm khách hàng</h1></div>
    <form class="card" id="lf"><label class="chk"><input type="checkbox" name="en" ${cur.enabled ? 'checked' : ''}> <b>Bật tích điểm</b> cho khách hàng có tên trong hóa đơn</label>
      <div class="fgrid mt"><label class="f"><span>Tích 1 điểm cho mỗi (VND)</span><input class="money" name="earn" value="${money(cur.earn_per || 10000)}"></label><label class="f"><span>1 điểm đổi được (VND)</span><input class="money" name="redeem" value="${money(cur.redeem_value || 1000)}"></label>
      <label class="f"><span>Số điểm tối thiểu để đổi</span><input name="min" inputmode="numeric" value="${cur.min_redeem || 0}"></label></div>
      <label class="chk"><input type="checkbox" name="noearn" ${cur.no_earn_when_redeem ? 'checked' : ''}> Không tích điểm cho hóa đơn có đổi điểm</label>
      <p class="mute small">Vd: tích 1 điểm cho mỗi 10,000đ, 1 điểm đổi 1,000đ → khách mua 500,000đ được 50 điểm, đổi được 50,000đ cho lần sau. Khi trả hàng hoặc hủy hóa đơn, điểm được trừ lại.</p>
      <div class="mfoot"><button class="btn pri">Lưu</button></div></form>
    <div id="tierbox"></div>
    <div class="card flush"><div class="chead pad"><h2>Khách có điểm nhiều nhất</h2></div>${table(top, [{ t: 'Mã', k: 'code' }, { t: 'Khách hàng', k: 'name' }, { t: 'Điện thoại', k: 'phone' }, { t: 'Điểm hiện tại', n: 1, r: c => `<b>${qtyF(c.points)}</b>` }], { empty: 'Chưa có khách nào có điểm' }).html}</div></div>`;
  moneyInputs(m);
  import('./extra.js').then(x => x.tierSettings($('#tierbox'))).catch(fail);
  $('#lf').onsubmit = async e => { e.preventDefault(); const f = e.target; try { ok(await sb.from('bh_settings').upsert({ key: 'loyalty', value: { enabled: f.elements.en.checked, earn_per: parseMoney(f.elements.earn.value) || 10000, redeem_value: parseMoney(f.elements.redeem.value) || 0, min_redeem: parseInt(f.elements.min.value) || 0, no_earn_when_redeem: f.elements.noearn.checked } })); toast('Đã lưu thiết lập tích điểm'); } catch (er) { fail(er); } };
}
export function adjustPoints(c, after) {
  const sh = openModal(`${modalHead('Điều chỉnh điểm', esc(c.name) + ' · hiện có ' + qtyF(c.points || 0) + ' điểm')}<label class="f"><span>Cộng / trừ điểm (vd: 50 hoặc -20)</span><input id="ap" inputmode="decimal"></label><label class="f"><span>Lý do</span><input id="an"></label><p class="err" id="aerr"></p><div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="aok">Lưu</button></div>`);
  $('#aok', sh).onclick = async () => { const v = parseFloat(String($('#ap', sh).value).replace(',', '.')); if (!v) { $('#aerr', sh).textContent = 'Nhập số điểm'; return; } try { await rpc('bh_points_adjust', { p_cust: c.id, p_change: v, p_note: $('#an', sh).value }); closeModal(); toast('Đã điều chỉnh điểm'); after(); } catch (e) { $('#aerr', sh).textContent = e.message; } };
}

// ======================= THU KHÁC =======================
export async function surchargeSettings(el) {
  const rows = ok(await sb.from('bh_surcharges').select('*').order('id'));
  const tb = table(rows, [{ t: 'Tên khoản thu', r: x => `<b>${esc(x.name)}</b>` }, { t: 'Giá trị', n: 1, r: x => x.kind === 'pct' ? +x.value + '%' : money(x.value) }, { t: 'Tự động thêm khi bán', r: x => x.auto ? 'Có' : 'Không' }, { t: 'Trạng thái', r: x => x.active ? badge('Đang áp dụng', 'green') : badge('Ngừng') }], { empty: 'Chưa có khoản thu khác', onRow: x => form(x) });
  el.innerHTML = `<div class="card"><div class="chead"><div><h2>Thu khác</h2><p class="mute small">Các khoản thu thêm khi bán: phí đóng gói, phí dịch vụ, phụ thu ngày lễ…</p></div><button class="btn ol" id="sadd">+ Thu khác</button></div></div><div class="card flush">${tb.html}</div>`;
  tb.bind(el);
  const form = x => {
    x = x || { name: '', kind: 'amount', value: 0, auto: false, active: true };
    const sh = openModal(`${modalHead(x.id ? 'Sửa thu khác' : 'Thêm thu khác')}<label class="f"><span>Tên khoản thu</span><input id="sn" value="${esc(x.name)}"></label><label class="f"><span>Giá trị</span><div class="row"><input id="sv" class="grow" inputmode="decimal" value="${x.kind === 'pct' ? +x.value : money(x.value)}"><select id="sk"><option value="amount"${x.kind === 'amount' ? ' selected' : ''}>VND</option><option value="pct"${x.kind === 'pct' ? ' selected' : ''}>% tiền hàng</option></select></div></label>
      <label class="chk"><input type="checkbox" id="sa"${x.auto ? ' checked' : ''}> Tự động thêm vào hóa đơn khi bán</label><label class="chk"><input type="checkbox" id="sac"${x.active ? ' checked' : ''}> Đang áp dụng</label>
      <div class="mfoot">${x.id ? '<button class="btn danger ghost" id="sdel">Xóa</button>' : ''}<button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="sok">Lưu</button></div>`);
    $('#sok', sh).onclick = async () => { const k = $('#sk', sh).value, row = { name: $('#sn', sh).value.trim(), kind: k, value: k === 'pct' ? parseQty($('#sv', sh).value) : parseMoney($('#sv', sh).value), auto: $('#sa', sh).checked, active: $('#sac', sh).checked }; if (!row.name) return; try { if (x.id) ok(await sb.from('bh_surcharges').update(row).eq('id', x.id)); else ok(await sb.from('bh_surcharges').insert(row)); closeModal(); surchargeSettings(el); } catch (e) { fail(e); } };
    const d = $('#sdel', sh); if (d) d.onclick = async () => { try { ok(await sb.from('bh_surcharges').delete().eq('id', x.id)); closeModal(); surchargeSettings(el); } catch (e) { fail(e); } };
  };
  $('#sadd', el).onclick = () => form(null);
}

// ======================= ĐẶT HÀNG NHẬP =======================
const DN = {}, DPRE = {};
const POST = { tam: ['Phiếu tạm', ''], da_dat: ['Đã xác nhận NCC', 'blue'], nhap_mot_phan: ['Nhập một phần', 'amber'], hoan_thanh: ['Hoàn thành', 'green'], huy: ['Đã hủy', 'red'] };
export const PO_PRE = {};
const poNet = i => Math.max(0, (+i.cost || 0) - (+i.disc || 0));
const fdate = d => d ? d.split('-').reverse().join('/') : '';
// Số lượng đã nhập theo từng mặt hàng + danh sách phiếu nhập của phiếu đặt
async function poReceived(po) {
  const pus = ok(await sb.from('bh_purchases').select('id,code,created_at,status,total,paid,staff').eq('po_id', po.id).order('created_at'));
  const done = pus.filter(x => x.status === 'done'), got = {};
  if (done.length) ok(await sb.from('bh_purchase_items').select('purchase_id,product_id,qty').in('purchase_id', done.map(x => x.id))).forEach(i => { got[i.product_id] = (got[i.product_id] || 0) + +i.qty; });
  return { pus, got };
}
export async function pagePurchaseOrders(m, qs) {
  if (!can('nhap')) return noPerm(m);
  if (qs.get('new') || qs.get('edit')) return poEditor(m, qs.get('edit'));
  await ensure('s');
  listPage(m, { branch: true,
    title: 'Đặt hàng nhập', key: 'dathangnhap', state: DN, placeholder: 'Theo mã phiếu, nhà cung cấp, ghi chú',
    filters: [{ ...TIME_FILTER, def: 'month' }, { k: 'st', t: 'Trạng thái', type: 'tags', def: ['tam', 'da_dat', 'nhap_mot_phan'], options: Object.entries(POST).map(([k, v]) => [k, v[0]]) },
      { k: 'sup', t: 'Nhà cung cấp', type: 'select', def: '', server: false, options: [['', 'Tất cả'], ...S.suppliers.map(x => [String(x.id), x.name])] }],
    actions: `<a class="btn pri" href="#/dathangnhap?new=1">+ Đặt hàng nhập</a><button class="btn ol" id="dnx">${icon('download')} Xuất file</button>`,
    load: async st => ok(await sb.from('bh_purchase_orders').select('*').gte('created_at', startOf(st.from)).lt('created_at', endOf(st.to)).order('created_at', { ascending: false }).limit(2000)),
    keys: r => [r.code, r.supplier_name, r.note, r.purchase_code], filter: (rows, st) => rows.filter(r => st.st.includes(r.status) && (!st.sup || String(r.supplier_id) === st.sup)),
    cols: () => [{ t: 'Mã đặt hàng nhập', r: r => `<b>${esc(r.code)}</b>` }, { t: 'Thời gian', r: r => dt(r.created_at) }, { t: 'Nhà cung cấp', r: r => esc(r.supplier_name) }, { t: 'Ngày nhập dự kiến', r: r => fdate(r.expected_at) }, { t: 'Cần trả NCC', n: 1, r: r => money(r.total) }, { t: 'Phiếu nhập', r: r => esc(r.purchase_code || '') }, { t: 'Người tạo', hide: 1, r: r => esc(nameOf(r.staff)) }, { t: 'Ghi chú', hide: 1, r: r => esc(r.note || '') }, { t: 'Trạng thái', r: r => badge(...(POST[r.status] || POST.tam)) }],
    foot: l => ['', '', '', '', money(l.filter(r => r.status !== 'huy').reduce((s, r) => s + r.total, 0)), '', '', '', ''],
    empty: 'Phiếu đặt hàng nhập giúp ghi lại hàng đã đặt với nhà cung cấp, khi hàng về bấm “Nhập hàng” để tạo phiếu nhập (nhập đủ hoặc nhập một phần).',
    detail: (r, box, reload) => poDetail(r, box, reload),
    bind: (root, api) => { $('#dnx', root).onclick = () => exportXlsx('dat-hang-nhap', api.list().map(r => ({ 'Mã đặt hàng nhập': r.code, 'Thời gian': dt(r.created_at), 'Nhà cung cấp': r.supplier_name, 'Ngày nhập dự kiến': fdate(r.expected_at), 'Tổng tiền hàng': r.subtotal || r.total, 'Giảm giá': r.discount || 0, 'Cần trả NCC': r.total, 'Phiếu nhập': r.purchase_code || '', 'Ghi chú': r.note || '', 'Trạng thái': (POST[r.status] || POST.tam)[0] }))); }
  });
}
async function poDetail(r, box, reload) {
  const { pus, got } = await poReceived(r);
  const items = (r.items || []).map(i => ({ ...i, got: Math.min(got[i.product_id] || 0, +i.qty) }));
  const open = ['tam', 'da_dat', 'nhap_mot_phan'].includes(r.status), fresh = ['tam', 'da_dat'].includes(r.status) && !pus.some(x => x.status === 'done');
  await detailTabs(box, {
    title: `${esc(r.code)} ${badge(...(POST[r.status] || POST.tam))}`,
    tabs: [['info', 'Thông tin', el => {
      el.innerHTML = kvGrid([['Mã đặt hàng nhập', esc(r.code)], ['Thời gian', dt(r.created_at)], ['Nhà cung cấp', esc(r.supplier_name || '—')], ['Người tạo', esc(nameOf(r.staff))], ['Ngày nhập dự kiến', fdate(r.expected_at) || '—'], ['Phiếu nhập', esc(r.purchase_code || '—')], ['Ghi chú', esc(r.note || '—')]])
        + table(items, [{ t: 'Mã hàng', k: 'code' }, { t: 'Tên hàng', r: i => esc(i.name) + (i.note ? `<div class="mute small">${esc(i.note)}</div>` : '') }, { t: 'SL đặt', n: 1, r: i => qtyF(i.qty) }, { t: 'Đã nhập', n: 1, r: i => `<span class="${i.got >= i.qty ? 'green' : i.got > 0 ? 'amber' : 'mute'}">${qtyF(i.got)}</span>` }, { t: 'Đơn giá', n: 1, r: i => money(i.cost) }, { t: 'Giảm giá', n: 1, r: i => i.disc ? money(i.disc) : '' }, { t: 'Thành tiền', n: 1, r: i => money(Math.round(poNet(i) * i.qty)) }]).html
        + `<div class="totals"><div><span>Tổng số lượng</span><b>${qtyF(items.reduce((s, i) => s + +i.qty, 0))}</b></div><div><span>Tổng tiền hàng</span><b>${money(r.subtotal || r.total)}</b></div><div><span>Giảm giá</span><b>${money(r.discount || 0)}</b></div><div class="big"><span>Cần trả NCC</span><b>${money(r.total)}</b></div></div>`;
    }], ['hist', `Lịch sử nhập hàng (${pus.length})`, el => {
      el.innerHTML = table(pus, [{ t: 'Mã nhập hàng', r: x => `<b>${esc(x.code)}</b>` }, { t: 'Thời gian', r: x => dt(x.created_at) }, { t: 'Người nhập', r: x => esc(nameOf(x.staff)) }, { t: 'Giá trị', n: 1, r: x => money(x.total) }, { t: 'Trạng thái', r: x => x.status === 'done' ? badge('Đã nhập hàng', 'green') : badge('Đã hủy', 'red') }], { empty: 'Chưa nhập hàng từ phiếu này' }).html;
    }]],
    actions: `<button class="btn" data-a="pr">${icon('print')} In</button><button class="btn" data-a="xf">${icon('download')} Xuất file</button><button class="btn" data-a="cp">Sao chép</button>`
      + (fresh ? `<a class="btn" href="#/dathangnhap?edit=${r.id}">✎ Sửa</a>` : '') + (r.status === 'tam' ? '<button class="btn ol" data-a="dat">Xác nhận NCC</button>' : '')
      + (r.status === 'nhap_mot_phan' ? '<button class="btn ol" data-a="end">Kết thúc</button>' : '') + (open && !pus.some(x => x.status === 'done') ? '<button class="btn danger ghost" data-a="huy">Hủy</button>' : '')
      + (open ? '<button class="btn pri" data-a="nhap">Nhập hàng</button>' : ''),
    bind: el => {
      const b = a => $(`.dact [data-a=${a}]`, el), set = async (status, msg) => { try { ok(await sb.from('bh_purchase_orders').update({ status }).eq('id', r.id)); toast(msg); reload(); } catch (e) { fail(e); } };
      b('pr').onclick = () => printPO(r);
      b('xf').onclick = () => exportXlsx('dat-hang-nhap-' + r.code, items.map(i => ({ 'Mã hàng': i.code, 'Tên hàng': i.name, 'ĐVT': i.unit || '', 'SL đặt': +i.qty, 'Đã nhập': i.got, 'Đơn giá': i.cost, 'Giảm giá': i.disc || 0, 'Thành tiền': Math.round(poNet(i) * i.qty), 'Ghi chú': i.note || '' })));
      b('cp').onclick = () => { DPRE.copy = { ...r, id: null }; location.hash = '#/dathangnhap?new=1'; };
      if (b('dat')) b('dat').onclick = () => set('da_dat', 'Đã xác nhận với nhà cung cấp');
      if (b('end')) b('end').onclick = async () => { if (await confirmBox(`Kết thúc phiếu <b>${esc(r.code)}</b>? Phần hàng chưa về sẽ không nhập nữa.`, 'Kết thúc', false)) set('hoan_thanh', 'Đã kết thúc phiếu'); };
      if (b('huy')) b('huy').onclick = async () => { if (await confirmBox(`Hủy phiếu <b>${esc(r.code)}</b>?`, 'Hủy')) set('huy', 'Đã hủy phiếu'); };
      if (b('nhap')) b('nhap').onclick = () => {
        const rest = items.map(i => ({ ...i, qty: Math.max(0, +i.qty - i.got) })).filter(i => i.qty > 0);
        if (!rest.length) return toast('Hàng của phiếu này đã nhập đủ', true);
        PO_PRE.po = { ...r, items: rest, discount: pus.some(x => x.status === 'done') ? 0 : r.discount || 0 }; location.hash = '#/nhaphang?new=1';
      };
    }
  });
}
async function poEditor(m, editId) {
  await ensure('s', 'p');
  let po = null;
  if (editId) po = ok(await sb.from('bh_purchase_orders').select('*').eq('id', +editId).single());
  const src = po || DPRE.copy || null; DPRE.copy = null;
  const init = { items: [], sup: src ? src.supplier_id : null, note: src ? src.note || '' : '', exp: po ? po.expected_at || '' : '', discount: src ? src.discount || 0 : 0, po };
  if (src) (src.items || []).forEach(i => { const p = S.products.find(x => x.id === i.product_id); if (p) init.items.push(+i.rate > 1 ? { p, qty: +i.uqty, cost: +i.ucost, disc: +i.udisc || 0, note: i.unote || '', rate: +i.rate, uname: i.uname } : { p, qty: +i.qty, cost: +i.cost, disc: +i.disc || 0, note: i.note || '' }); });
  const tot = D => { const sub = D.items.reduce((s, i) => s + Math.round(poNet(i) * i.qty), 0), d = Math.min(D.discount || 0, sub); return { sub, d, t: sub - d, qty: D.items.reduce((s, i) => s + (+i.qty || 0), 0) }; };
  docEditor(m, {
    title: po ? `Sửa đặt hàng nhập ${esc(po.code)} ${badge(...(POST[po.status] || POST.tam))}` : 'Đặt hàng nhập', back: '#/dathangnhap', init,
    cols: [{ k: 'qty', t: 'Số lượng', type: 'qty' }, { k: 'cost', t: 'Đơn giá', type: 'money', def: p => p.cost }, { k: 'disc', t: 'Giảm giá', type: 'money', def: () => 0 }],
    line: it => poNet(it) * it.qty, lineSet: (it, total, q) => { it.cost = Math.round(total / q) + (it.disc || 0); }, extra: { note: true },
    side: D => { const t = tot(D); return `<div class="sumrow"><span>Mã đặt hàng nhập</span><b>${D.po ? esc(D.po.code) : '<span class="mute">Mã phiếu tự động</span>'}</b></div><div class="sumrow"><span>Trạng thái</span><b>${D.po ? POST[D.po.status][0] : 'Phiếu tạm'}</b></div><div class="sumrow"><span>Người tạo</span><b>${esc(S.me.name)}</b></div>
      <div class="f"><span class="lbl">Nhà cung cấp</span>${supplierBox(D)}</div>
      <label class="f"><span>Ngày nhập dự kiến</span><input type="date" id="pexp" value="${D.exp || ''}"></label>
      <div class="sumrow"><span>Tổng tiền hàng <span class="cnt">${qtyF(t.qty)}</span></span><b>${money(t.sub)}</b></div><div class="sumrow"><span>Giảm giá</span><input class="money" id="pdisc" value="${D.discount ? money(D.discount) : ''}" placeholder="0"></div>
      <div class="sumrow big"><span>Cần trả nhà cung cấp</span><b class="pri-t">${money(t.t)}</b></div>
      <label class="f"><span>Ghi chú</span><textarea id="pnote" rows="2">${esc(D.note || '')}</textarea></label><p class="err" id="perr"></p>
      <div class="btn2"><button class="btn xl" id="ptam"${D.items.length ? '' : ' disabled'}>Lưu tạm</button><button class="btn pri xl" id="pdat"${D.items.length ? '' : ' disabled'}>Đặt hàng</button></div>`; },
    bindSide: (el, D, redraw) => {
      bindSupplier(el, D, redraw);
      $('#pexp', el).onchange = e => { D.exp = e.target.value; }; $('#pnote', el).onchange = e => { D.note = e.target.value; };
      $('#pdisc', el).onchange = e => { D.discount = parseMoney(e.target.value); redraw(); };
      const save = async (status, btn) => {
        const s = S.suppliers.find(x => x.id === D.sup), t = tot(D);
        if (status === 'da_dat' && !s) { $('#perr', el).textContent = 'Chọn nhà cung cấp trước khi đặt hàng'; return; }
        const row = { supplier_id: D.sup || null, supplier_name: s ? s.name : '', items: D.items.map(i => ({ product_id: i.p.id, code: i.p.code, name: i.p.name, unit: i.p.unit, qty: baseQ(i, 'qty'), cost: baseP(i, i.cost), disc: baseP(i, i.disc || 0), note: unitNote(i, 'qty', i.note), ...((+i.rate || 1) !== 1 ? { rate: i.rate, uname: i.uname, uqty: i.qty, ucost: i.cost, udisc: i.disc || 0, unote: i.note || '' } : {}) })), subtotal: t.sub, discount: t.d, total: t.t, expected_at: D.exp || null, note: D.note || '', status };
        busy(btn, true);
        try { if (po) ok(await sb.from('bh_purchase_orders').update(row).eq('id', po.id)); else ok(await sb.from('bh_purchase_orders').insert({ ...row, staff: S.me.username })); toast(status === 'tam' ? 'Đã lưu tạm phiếu đặt hàng nhập' : 'Đã đặt hàng nhập'); location.hash = '#/dathangnhap'; } catch (er) { $('#perr', el).textContent = er.message; busy(btn, false); }
      };
      $('#ptam', el).onclick = e => save('tam', e.target); $('#pdat', el).onclick = e => save('da_dat', e.target);
    }
  });
}

// ======================= LỊCH SỬ THAO TÁC =======================
const LS = {};
const TBL = { bh_products: 'Hàng hóa', bh_customers: 'Khách hàng', bh_suppliers: 'Nhà cung cấp', bh_invoices: 'Hóa đơn', bh_purchases: 'Nhập hàng', bh_cash: 'Sổ quỹ', bh_returns: 'Trả hàng', bh_checks: 'Kiểm kho', bh_writeoffs: 'Xuất hủy', bh_orders: 'Đặt hàng', bh_settings: 'Thiết lập', bh_staff: 'Nhân viên', bh_promotions: 'Khuyến mại', bh_voucher_batches: 'Voucher', bh_purchase_orders: 'Đặt hàng nhập', bh_purchase_returns: 'Trả hàng nhập', bh_categories: 'Nhóm hàng', bh_pricebooks: 'Bảng giá', bh_shippers: 'Đối tác giao hàng' };
const ACT = { INSERT: ['Thêm mới', 'green'], UPDATE: ['Cập nhật', 'blue'], DELETE: ['Xóa', 'red'] };
export async function pageAudit(m) {
  if (!isAdmin()) return noPerm(m);
  listPage(m, {
    title: 'Lịch sử thao tác', key: 'lichsu', state: LS, placeholder: 'Theo mã, tên đối tượng', noCols: true,
    filters: [{ ...TIME_FILTER, def: 'today' }, { k: 'by', t: 'Người thao tác', type: 'select', def: '', options: [['', 'Tất cả'], ...S.staff.map(x => [x.username, x.name])] }, { k: 'tbl', t: 'Chức năng', type: 'select', def: '', options: [['', 'Tất cả'], ...Object.entries(TBL)] }, { k: 'act', t: 'Thao tác', type: 'pills', def: '', options: [['', 'Tất cả'], ['INSERT', 'Thêm'], ['UPDATE', 'Sửa'], ['DELETE', 'Xóa']] }],
    load: async st => ok(await sb.from('bh_audit').select('*').gte('created_at', startOf(st.from)).lt('created_at', endOf(st.to)).order('created_at', { ascending: false }).limit(3000)),
    keys: r => [r.ref], filter: (rows, st) => rows.filter(r => (!st.by || r.staff === st.by) && (!st.tbl || r.tbl === st.tbl) && (!st.act || r.action === st.act)),
    cols: () => [{ t: 'Thời gian', r: r => dt(r.created_at) }, { t: 'Người thao tác', r: r => esc(nameOf(r.staff)) }, { t: 'Chức năng', r: r => TBL[r.tbl] || r.tbl }, { t: 'Thao tác', r: r => badge(...(ACT[r.action] || [r.action, ''])) }, { t: 'Đối tượng', r: r => `<b>${esc(r.ref)}</b>` }, { t: 'Nội dung', r: r => esc(describe(r)) }],
    empty: 'Chưa có thao tác nào trong thời gian này'
  });
}
const FIELD = { name: 'tên', price: 'giá bán', cost: 'giá vốn', status: 'trạng thái', active: 'trạng thái', phone: 'điện thoại', address: 'địa chỉ', category_id: 'nhóm', barcode: 'mã vạch', code: 'mã', note: 'ghi chú', role: 'vai trò', perms: 'quyền', value: 'thiết lập', unit: 'đơn vị', min_stock: 'định mức tồn' };
function describe(r) {
  const d = r.detail || {};
  if (r.action === 'INSERT') return [d.name, d.total != null ? 'Tổng ' + money(d.total) : '', d.amount != null ? 'Giá trị ' + money(d.amount) : ''].filter(Boolean).join(' · ');
  if (r.action === 'DELETE') return d.name ? 'Đã xóa ' + d.name : 'Đã xóa';
  return Object.entries(d).slice(0, 4).map(([k, v]) => { const f = FIELD[k] || k; const s = x => x == null ? '' : typeof x === 'object' ? '…' : typeof x === 'number' ? money(x) : String(x); return `${f}: ${s(v[0])} → ${s(v[1])}`; }).join('; ');
}
void loadProducts; void loadSuppliers; void METHODS;
