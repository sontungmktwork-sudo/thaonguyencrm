// Bảo hành & sửa chữa: tra cứu bảo hành, phiếu tiếp nhận
import { S, sb, ok, rpc, $, $$, esc, money, parseMoney, can, toast, fail, openModal, closeModal, modalHead, confirmBox, dt, busy, badge, listPage, kvGrid, TIME_FILTER, startOf, endOf, table, ensure, picker, METHODS, nameOf, moneyInputs, branchName } from './core.js';
import { noPerm } from './goods.js';
import { printDoc } from './print.js';

export const WST = { tiep_nhan: ['Tiếp nhận', 'blue'], dang_sua: ['Đang sửa', 'amber'], cho_linh_kien: ['Chờ linh kiện', 'amber'], da_xong: ['Đã sửa xong', 'green'], da_tra: ['Đã trả khách', ''], huy: ['Đã hủy', 'red'] };
const addMonths = (d, n) => { const x = new Date(d); x.setMonth(x.getMonth() + n); return x; };
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dmy = s => s ? String(s).slice(0, 10).split('-').reverse().join('/') : '';
export const warrantyEnd = (soldAt, months) => months > 0 && soldAt ? ymd(addMonths(new Date(soldAt), months)) : null;

const BH = {};
// Phiếu bảo hành cho khách (in từ hóa đơn): hàng có bảo hành, Serial/IMEI, hạn bảo hành, điều kiện bảo hành
export async function printWarrantyCard(inv, items) {
  await ensure('p');
  const L = items.map(i => ({ ...i, p: S.products.find(x => x.id === i.product_id) || {} })).filter(i => +i.p.warranty_months > 0);
  if (!L.length) return toast('Hóa đơn này không có hàng nào có bảo hành', true);
  const note = S.shop.warrantyNote || 'Bảo hành theo tiêu chuẩn của nhà sản xuất. Không bảo hành khi hàng bị rơi vỡ, vào nước, cháy nổ, tự ý tháo sửa hoặc mất tem bảo hành. Vui lòng mang theo phiếu này khi bảo hành.';
  printDoc({ title: 'PHIẾU BẢO HÀNH', code: inv.code, date: inv.created_at, meta: [['Khách hàng', esc(inv.customer_name || 'Khách lẻ')], ['Hóa đơn', esc(inv.code) + ' · ' + dt(inv.created_at)]],
    cols: [{ t: 'Hàng hóa', r: i => esc(i.name) + ((i.serials || []).length ? `<div class="s">Serial/IMEI: ${esc(i.serials.join(', '))}</div>` : '') }, { t: 'SL', n: 1, r: i => +i.qty }, { t: 'Thời hạn', r: i => i.p.warranty_months + ' tháng' }, { t: 'Bảo hành đến', r: i => dmy(warrantyEnd(inv.created_at, +i.p.warranty_months)) }],
    items: L, totals: [], note, signs: ['Khách hàng', 'Cửa hàng'] });
}
// Hàng sắp hết bảo hành: để chủ động nhắc khách (gia hạn, kiểm tra máy…)
export async function expiringBox() {
  const sh = openModal(`${modalHead('Hàng sắp hết bảo hành')}<div class="row" style="gap:6px;margin-bottom:8px"><span>Hết bảo hành trong</span><select id="exd" class="sm"><option value="7">7 ngày tới</option><option value="30" selected>30 ngày tới</option><option value="60">60 ngày tới</option><option value="90">90 ngày tới</option></select><span class="grow"></span><button class="btn sm ol" id="exx">Xuất file</button></div><div id="exl"><div class="center"><div class="spin"></div></div></div>`, { wide: true });
  let rows = [];
  const draw = async () => {
    $('#exl', sh).innerHTML = '<div class="center"><div class="spin"></div></div>';
    try { rows = await rpc('bh_warranty_expiring', { p_days: +$('#exd', sh).value }); } catch (e) { $('#exl', sh).innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
    const ph = x => String(x.phone || '').replace(/\D/g, '');
    $('#exl', sh).innerHTML = table(rows, [{ t: 'Hàng hóa', r: x => `<b>${esc(x.product_name)}</b>${(x.serials || []).length ? `<div class="mute small">SN: ${esc(x.serials.join(', '))}</div>` : ''}` }, { t: 'Khách hàng', r: x => esc(x.customer_name || 'Khách lẻ') + (x.phone ? `<div class="mute small">${esc(x.phone)}</div>` : '') }, { t: 'Hóa đơn', r: x => esc(x.invoice_code) + `<div class="mute small">${dt(x.sold_at)}</div>` }, { t: 'Hết bảo hành', r: x => `<b>${dmy(x.end)}</b>` }, { t: '', r: x => ph(x) ? `<a class="btn sm ol" href="https://zalo.me/${ph(x)}" target="_blank" rel="noopener">Nhắn Zalo</a>` : '' }], { empty: 'Không có hàng nào sắp hết bảo hành' }).html;
  };
  $('#exd', sh).onchange = draw;
  $('#exx', sh).onclick = () => import('./core.js').then(c => c.exportXlsx('sap-het-bao-hanh', rows.map(x => ({ 'Hàng hóa': x.product_name, 'Serial/IMEI': (x.serials || []).join(', '), 'Khách hàng': x.customer_name, 'Điện thoại': x.phone, 'Hóa đơn': x.invoice_code, 'Ngày bán': dt(x.sold_at), 'Hết bảo hành': dmy(x.end) }))));
  draw();
}
export async function pageWarranty(m) {
  if (!can('baohanh')) return noPerm(m);
  await ensure('p', 'c');
  listPage(m, {
    title: 'Bảo hành, sửa chữa', key: 'baohanh', state: BH, branch: true, placeholder: 'Theo mã phiếu, khách, SĐT, Serial, hàng hóa',
    filters: [{ ...TIME_FILTER, def: 'month' }, { k: 'st', t: 'Trạng thái', type: 'checks', def: ['tiep_nhan', 'dang_sua', 'cho_linh_kien', 'da_xong'], options: Object.entries(WST).map(([k, v]) => [k, v[0]]) },
      { k: 'bh', t: 'Loại', type: 'pills', def: '', options: [['', 'Tất cả'], ['1', 'Trong bảo hành'], ['0', 'Sửa dịch vụ']] }],
    actions: `<button class="btn ol" id="wexp">Sắp hết bảo hành</button><button class="btn ol" id="wlook">Tra cứu bảo hành</button><button class="btn ol" id="wnew">+ Tiếp nhận</button>`,
    load: async st => ok(await sb.from('bh_warranty_claims').select('*').gte('created_at', startOf(st.from)).lt('created_at', endOf(st.to)).order('created_at', { ascending: false }).limit(2000)),
    keys: r => [r.code, r.customer_name, r.phone, r.serial, r.product_name, r.invoice_code],
    filter: (rows, st) => rows.filter(r => st.st.includes(r.status) && (st.bh === '' || String(+r.in_warranty) === st.bh)),
    cols: () => [{ t: 'Mã phiếu', r: r => `<b>${esc(r.code)}</b>` }, { t: 'Ngày nhận', r: r => dt(r.created_at) }, { t: 'Khách hàng', r: r => `${esc(r.customer_name)}<div class="mute small">${esc(r.phone)}</div>` },
      { t: 'Hàng hóa', r: r => `${esc(r.product_name)}${r.serial ? `<div class="mute small">SN: ${esc(r.serial)}</div>` : ''}` }, { t: 'Bảo hành', r: r => r.in_warranty ? badge('Trong BH', 'green') : badge('Sửa dịch vụ', '') },
      { t: 'Hẹn trả', r: r => dmy(r.expected_at) }, { t: 'Phí', n: 1, r: r => r.fee ? money(r.fee) : '' }, { t: 'Trạng thái', r: r => badge(...WST[r.status]) }],
    empty: 'Chưa có phiếu bảo hành, sửa chữa. Bấm "Tra cứu bảo hành" để kiểm tra hàng khách mang tới, hoặc "+ Tiếp nhận" để lập phiếu.',
    bind: (root, api) => { $('#wexp', root).onclick = () => expiringBox(); $('#wlook', root).onclick = () => lookupBox(api.reload); $('#wnew', root).onclick = () => claimForm({}, api.reload); },
    detail: (r, box, reload) => {
      const open = !['da_tra', 'huy'].includes(r.status);
      box.innerHTML = `<div class="dtitle">${esc(r.code)} ${badge(...WST[r.status])} ${r.in_warranty ? badge('Trong bảo hành', 'green') : ''}</div>
        ${kvGrid([['Khách hàng', esc(r.customer_name) + (r.phone ? ' · ' + esc(r.phone) : '')], ['Hàng hóa', esc(r.product_name)], r.serial && ['Serial/IMEI', esc(r.serial)], r.invoice_code && ['Hóa đơn mua', esc(r.invoice_code) + (r.sold_at ? ' · ' + dt(r.sold_at) : '')],
          r.warranty_end && ['Hạn bảo hành', dmy(r.warranty_end)], ['Tình trạng lỗi', esc(r.issue)], r.accessories && ['Phụ kiện kèm theo', esc(r.accessories)], r.technician && ['Kỹ thuật viên', esc(r.technician)],
          r.expected_at && ['Hẹn trả', dmy(r.expected_at)], r.result && ['Kết quả xử lý', esc(r.result)], ['Phí sửa chữa', money(r.fee)], r.status === 'da_tra' && ['Đã thu', money(r.paid) + ' · ' + (METHODS[r.method] || '')],
          ['Người tiếp nhận', esc(nameOf(r.staff))], S.multi && ['Chi nhánh', esc(branchName(r.branch_id))], r.returned_at && ['Ngày trả khách', dt(r.returned_at)], r.note && ['Ghi chú', esc(r.note)]])}
        <div class="dact"><button class="btn" data-a="pr">In phiếu</button>${open ? `<button class="btn" data-a="ed">Sửa</button>
          ${[['dang_sua', 'Đang sửa'], ['cho_linh_kien', 'Chờ linh kiện'], ['da_xong', 'Đã sửa xong']].filter(([k]) => k !== r.status).map(([k, l]) => `<button class="btn" data-s="${k}">${l}</button>`).join('')}
          <button class="btn pri" data-a="tra">Trả máy cho khách</button><button class="btn danger ghost" data-a="huy">Hủy phiếu</button>` : ''}</div>`;
      const on = (a, fn) => { const b = $(`[data-a=${a}]`, box); if (b) b.onclick = fn; };
      on('pr', () => printClaim(r));
      on('ed', () => claimForm(r, reload));
      on('tra', () => returnBox(r, reload));
      on('huy', async () => { if (!await confirmBox(`Hủy phiếu <b>${esc(r.code)}</b>?`, 'Hủy phiếu')) return; try { await rpc('bh_warranty_save', { p: { id: r.id, status: 'huy' } }); toast('Đã hủy phiếu'); reload(); } catch (e) { fail(e); } });
      $$('[data-s]', box).forEach(b => b.onclick = async () => {
        let extra = {};
        if (b.dataset.s === 'da_xong') { const v = prompt('Kết quả xử lý (vd: thay tụ, vệ sinh máy…):', r.result || ''); if (v === null) return; extra.result = v; }
        try { await rpc('bh_warranty_save', { p: { id: r.id, status: b.dataset.s, ...extra } }); toast('Đã cập nhật: ' + WST[b.dataset.s][0]); reload(); } catch (e) { fail(e); }
      });
    }
  });
}

function returnBox(r, reload) {
  const sh = openModal(`${modalHead('Trả máy cho khách', esc(r.code) + ' · ' + esc(r.customer_name))}
    ${r.status !== 'da_xong' ? '<p class="warnline">Phiếu chưa ở trạng thái "Đã sửa xong".</p>' : ''}
    <div class="totals"><div class="big"><span>Phí sửa chữa</span><b>${money(r.fee)}</b></div></div>
    ${r.fee > 0 ? `<label class="f"><span>Khách trả</span><input class="money" id="wpaid" value="${money(r.fee)}"></label><label class="f"><span>Phương thức</span><select id="wm">${Object.entries(METHODS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
      ${r.customer_id ? '<p class="mute small">Phần khách chưa trả sẽ ghi vào công nợ của khách.</p>' : ''}` : '<p class="mute">Không thu phí (trong bảo hành hoặc miễn phí).</p>'}
    <p class="err" id="werr"></p><div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="wok">Trả máy</button></div>`);
  moneyInputs(sh);
  $('#wok', sh).onclick = async e => {
    busy(e.target, true);
    try { await rpc('bh_warranty_return', { p_id: r.id, p_paid: r.fee > 0 ? parseMoney($('#wpaid', sh).value) : 0, p_method: r.fee > 0 ? $('#wm', sh).value : 'tien_mat' }); closeModal(); toast('Đã trả máy cho khách'); reload(); }
    catch (er) { $('#werr', sh).textContent = er.message; busy(e.target, false); }
  };
}

// Tra cứu bảo hành theo Serial/IMEI, mã hóa đơn hoặc SĐT khách
export function lookupBox(after) {
  const sh = openModal(`${modalHead('Tra cứu bảo hành', 'Nhập Serial/IMEI, mã hóa đơn hoặc số điện thoại khách')}
    <div class="row"><div class="srch grow"><svg class="ic"><use href="#i-search"/></svg><input id="lq" placeholder="Vd: 356789…, HD000123, 0912…"></div><button class="btn pri" id="lgo">Tra cứu</button></div>
    <div id="lres" class="mt"></div>`, { wide: true });
  const go = async () => {
    const v = $('#lq', sh).value.trim(); if (!v) return;
    const res = $('#lres', sh); res.innerHTML = '<div class="center"><div class="spin"></div></div>';
    try {
      const out = [];
      const sers = ok(await sb.from('bh_serials').select('*').eq('serial', v).limit(20));
      let invs = [];
      for (const s of sers) if (s.invoice_code) invs.push(s.invoice_code);
      if (/^HD/i.test(v)) invs.push(v.toUpperCase());
      let invRows = invs.length ? ok(await sb.from('bh_invoices').select('*').in('code', [...new Set(invs)])) : [];
      const digits = v.replace(/\D/g, '');
      if (!invRows.length && digits.length >= 8) {
        const cs = S.customers.filter(c => String(c.phone || '').replace(/\D/g, '').includes(digits)).map(c => c.id);
        if (cs.length) invRows = ok(await sb.from('bh_invoices').select('*').in('customer_id', cs).eq('status', 'done').order('created_at', { ascending: false }).limit(50));
      }
      const items = invRows.length ? ok(await sb.from('bh_invoice_items').select('*').in('invoice_id', invRows.map(i => i.id))) : [];
      for (const it of items) {
        const inv = invRows.find(i => i.id === it.invoice_id), p = S.products.find(x => x.id === it.product_id) || {};
        const sn = (it.serials || []).filter(s => !sers.length || sers.some(x => x.serial === s));
        if (sers.length && !sn.length) continue;
        const end = warrantyEnd(inv.created_at, +p.warranty_months || 0);
        out.push({ inv, it, p, sn: sn.join(', '), end, inW: end ? end >= ymd(new Date()) : false });
      }
      if (!out.length && sers.length) sers.forEach(s => { const p = S.products.find(x => x.id === s.product_id) || {}; out.push({ inv: null, it: null, p, sn: s.serial, end: null, inW: false, st: s.status }); });
      res.innerHTML = out.length ? table(out, [{ t: 'Hàng hóa', r: x => `<b>${esc(x.p.name || (x.it && x.it.name) || '?')}</b>${x.sn ? `<div class="mute small">SN: ${esc(x.sn)}</div>` : ''}` },
        { t: 'Hóa đơn', r: x => x.inv ? `${esc(x.inv.code)}<div class="mute small">${dt(x.inv.created_at)} · ${esc(x.inv.customer_name)}</div>` : '<span class="mute">Chưa bán</span>' },
        { t: 'Bảo hành', r: x => x.p.warranty_months ? `${x.p.warranty_months} tháng` : '<span class="mute">Không có</span>' },
        { t: 'Hạn bảo hành', r: x => x.end ? `${dmy(x.end)} ${x.inW ? badge('Còn bảo hành', 'green') : badge('Hết bảo hành', 'red')}` : '' },
        { t: '', r: (x) => `<button class="btn sm" data-mk="${out.indexOf(x)}">Lập phiếu</button>` }]).html
        : '<p class="mute center-t">Không tìm thấy hàng nào khớp. Kiểm tra lại mã, hoặc lập phiếu sửa chữa dịch vụ.</p>';
      $$('[data-mk]', res).forEach(b => b.onclick = () => { const x = out[+b.dataset.mk]; closeModal();
        claimForm({ customer_id: x.inv && x.inv.customer_id, customer_name: x.inv ? x.inv.customer_name : '', product_id: x.p.id, product_name: x.p.name || '', serial: x.sn.split(',')[0] || '', invoice_code: x.inv ? x.inv.code : '', sold_at: x.inv ? x.inv.created_at : null, warranty_end: x.end, in_warranty: x.inW }, after); });
    } catch (e) { res.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
  };
  $('#lgo', sh).onclick = go; $('#lq', sh).onkeydown = e => { if (e.key === 'Enter') go(); };
  setTimeout(() => $('#lq', sh).focus(), 50);
}

// Lập / sửa phiếu
export function claimForm(r, after) {
  const isNew = !r.id, cu0 = r.customer_id ? S.customers.find(c => c.id === r.customer_id) : null;
  let cust = cu0 || null, prod = r.product_id ? S.products.find(p => p.id === r.product_id) : null;
  const sh = openModal(`${modalHead(isNew ? 'Tiếp nhận bảo hành, sửa chữa' : 'Sửa phiếu ' + esc(r.code))}
    ${r.in_warranty ? `<p class="okline">Hàng còn bảo hành đến ${dmy(r.warranty_end)} – mặc định không thu phí.</p>` : r.warranty_end ? `<p class="warnline">Hàng đã hết bảo hành từ ${dmy(r.warranty_end)} – sửa có tính phí.</p>` : ''}
    <form class="fgrid" id="wf">
      ${isNew ? `<label class="f"><span>Khách hàng</span><input id="wc" placeholder="Tìm khách có sẵn hoặc gõ tên mới" value="${esc(cu0 ? cu0.name : r.customer_name || '')}"></label>
      <label class="f"><span>Điện thoại</span><input id="wp" inputmode="tel" value="${esc(cu0 ? cu0.phone || '' : r.phone || '')}"></label>
      <label class="f"><span>Hàng hóa</span><input id="wpr" placeholder="Tìm hàng hoặc gõ tên" value="${esc(r.product_name || '')}"></label>
      <label class="f"><span>Serial/IMEI</span><input id="ws" value="${esc(r.serial || '')}"></label>` : ''}
      <label class="f span2"><span>Tình trạng lỗi / yêu cầu của khách *</span><textarea id="wi" rows="2">${esc(r.issue || '')}</textarea></label>
      <label class="f"><span>Phụ kiện kèm theo</span><input id="wa" value="${esc(r.accessories || '')}" placeholder="Sạc, hộp, dây…"></label>
      <label class="f"><span>Kỹ thuật viên</span><input id="wt" list="wtl" value="${esc(r.technician || '')}"><datalist id="wtl">${S.staff.map(s => `<option value="${esc(s.name)}">`).join('')}</datalist></label>
      <label class="f"><span>Hẹn trả</span><input id="we" type="date" value="${esc(r.expected_at || '')}"></label>
      <label class="f"><span>Phí sửa chữa (dự kiến)</span><input id="wfee" class="money" value="${r.fee ? money(r.fee) : ''}" placeholder="0"></label>
      <label class="f span2"><span>Ghi chú</span><input id="wn" value="${esc(r.note || '')}"></label>
      <p class="err span2" id="werr"></p></form>
    <div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="wok">${isNew ? 'Tiếp nhận' : 'Lưu'}</button></div>`, { wide: true });
  moneyInputs(sh);
  if (isNew) {
    picker($('#wc', sh), { list: () => S.customers, text: c => c.name, keys: c => (c.phone || '') + ' ' + (c.code || ''), sub: c => esc(c.phone || c.code), openOnFocus: false, onPick: c => { cust = c; $('#wc', sh).value = c.name; $('#wp', sh).value = c.phone || ''; } });
    $('#wc', sh).oninput = () => { if (cust && $('#wc', sh).value !== cust.name) cust = null; };
    picker($('#wpr', sh), { list: () => S.products.filter(p => p.kind !== 'dichvu'), text: p => p.name, keys: p => p.code, sub: p => esc(p.code) + (p.warranty_months ? ` · BH ${p.warranty_months} tháng` : ''), openOnFocus: false, onPick: p => { prod = p; $('#wpr', sh).value = p.name; } });
    $('#wpr', sh).oninput = () => { if (prod && $('#wpr', sh).value !== prod.name) prod = null; };
  }
  $('#wok', sh).onclick = async e => {
    const g = id => { const x = $(id, sh); return x ? x.value.trim() : undefined; };
    const p = isNew ? { customer_id: cust ? cust.id : null, customer_name: g('#wc'), phone: g('#wp'), product_id: prod ? prod.id : null, product_name: g('#wpr'), serial: g('#ws'), invoice_code: r.invoice_code || '', sold_at: r.sold_at || null, warranty_end: r.warranty_end || null } : { id: r.id, status: r.status };
    Object.assign(p, { issue: g('#wi'), accessories: g('#wa'), technician: g('#wt'), expected_at: g('#we') || '', fee: parseMoney(g('#wfee')), note: g('#wn') });
    if (!p.issue) { $('#werr', sh).textContent = 'Nhập tình trạng lỗi'; return; }
    busy(e.target, true);
    try { const res = await rpc('bh_warranty_save', { p }); closeModal(); toast(isNew ? `Đã tiếp nhận – phiếu ${res.code}` : 'Đã lưu'); after && after();
      if (isNew && confirm('In phiếu tiếp nhận cho khách?')) { const row = ok(await sb.from('bh_warranty_claims').select('*').eq('id', res.id).single()); printClaim(row); } }
    catch (er) { $('#werr', sh).textContent = er.message; busy(e.target, false); }
  };
}

export const printClaim = r => printDoc({ title: r.status === 'da_tra' ? 'PHIẾU TRẢ BẢO HÀNH, SỬA CHỮA' : 'PHIẾU TIẾP NHẬN BẢO HÀNH, SỬA CHỮA', code: r.code, date: r.created_at,
  meta: [['Khách hàng', esc(r.customer_name)], r.phone && ['Điện thoại', esc(r.phone)], ['Hàng hóa', esc(r.product_name)], r.serial && ['Serial/IMEI', esc(r.serial)], r.invoice_code && ['Hóa đơn mua', esc(r.invoice_code)],
    ['Bảo hành', r.in_warranty ? 'Còn bảo hành' + (r.warranty_end ? ' (đến ' + dmy(r.warranty_end) + ')' : '') : 'Sửa chữa dịch vụ'], r.accessories && ['Phụ kiện kèm theo', esc(r.accessories)],
    r.expected_at && ['Hẹn trả', dmy(r.expected_at)], r.result && ['Kết quả xử lý', esc(r.result)]],
  cols: [{ t: 'Tình trạng lỗi / yêu cầu', r: x => esc(x.issue) }], items: [r],
  totals: [['Phí sửa chữa', money(r.fee), 1], r.status === 'da_tra' ? ['Đã thanh toán', money(r.paid)] : null], note: r.note, signs: ['Khách hàng', 'Nhân viên tiếp nhận'] });
