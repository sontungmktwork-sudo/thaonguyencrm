// Mua hàng: Hóa đơn đầu vào, Mua dịch vụ
import { S, sb, ok, rpc, $, $$, esc, money, parseMoney, can, METHODS, nameOf, toast, fail, openModal, closeModal, modalHead, confirmBox, table, ensure, loadSuppliers, dt, exportXlsx, busy, badge, stBadge, icon, moneyInputs, listPage, kvGrid, TIME_FILTER, startOf, endOf } from './core.js';
import { addPrint, printService } from './print.js';
import { noPerm } from './goods.js';

const sumBy = (l, f) => l.reduce((s, r) => s + (+f(r) || 0), 0);
const supOpts = sel => `<option value="">— Chọn nhà cung cấp —</option>${S.suppliers.map(x => `<option value="${x.id}"${+sel === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}`;

// ======================= HÓA ĐƠN ĐẦU VÀO =======================
const HV = {};
export async function pageInputInvoices(m) {
  if (!can('muadichvu')) return noPerm(m);
  await ensure('s');
  listPage(m, { branch: true,
    title: 'Hóa đơn đầu vào', key: 'hddv', state: HV, placeholder: 'Theo số hóa đơn, nhà cung cấp, mã số thuế',
    filters: [{ ...TIME_FILTER, def: 'month' }, { k: 'sup', t: 'Nhà cung cấp', type: 'select', def: '', options: [['', 'Chọn nhà cung cấp'], ...S.suppliers.map(x => [String(x.id), x.name])] }, { k: 'st', t: 'Trạng thái', type: 'checks', def: ['done'], options: [['done', 'Đã ghi nhận'], ['cancelled', 'Đã hủy']] }],
    actions: `<button class="btn ol" id="iadd">+ Hóa đơn đầu vào</button><button class="btn ol" id="ix">${icon('download')} Xuất file</button>`,
    load: async st => ok(await sb.from('bh_input_invoices').select('*').gte('created_at', startOf(st.from)).lt('created_at', endOf(st.to)).order('created_at', { ascending: false }).limit(3000)),
    keys: r => [r.code, r.invoice_no, r.supplier_name, r.tax_code], filter: (rows, st) => rows.filter(r => st.st.includes(r.status) && (!st.sup || String(r.supplier_id) === st.sup)),
    cols: () => [{ t: 'Mã', k: 'code' }, { t: 'Ký hiệu', k: 'serial' }, { t: 'Số hóa đơn', r: r => `<b>${esc(r.invoice_no)}</b>` }, { t: 'Ngày hóa đơn', r: r => r.invoice_date ? r.invoice_date.split('-').reverse().join('/') : '' }, { t: 'Nhà cung cấp', r: r => esc(r.supplier_name) }, { t: 'Mã số thuế', k: 'tax_code' },
      { t: 'Tiền hàng', n: 1, r: r => money(r.amount) }, { t: 'Thuế GTGT', n: 1, r: r => money(r.vat) }, { t: 'Tổng tiền', n: 1, r: r => money(r.total) }, { t: 'Trạng thái', r: r => r.status === 'done' ? badge('Đã ghi nhận', 'green') : badge('Đã hủy', 'red') }],
    foot: l => { const d = l.filter(r => r.status === 'done'); return ['', '', '', '', '', '', money(sumBy(d, r => r.amount)), money(sumBy(d, r => r.vat)), money(sumBy(d, r => r.total)), '']; },
    emptyTitle: 'Chưa có hóa đơn đầu vào', empty: 'Lưu lại hóa đơn GTGT nhà cung cấp xuất cho cửa hàng để đối chiếu và tính thuế.',
    detail: (r, box, reload) => {
      box.innerHTML = `<div class="dtitle">Hóa đơn ${esc(r.serial)} ${esc(r.invoice_no)}</div>${kvGrid([['Nhà cung cấp', esc(r.supplier_name)], ['Mã số thuế', esc(r.tax_code || '—')], ['Ngày hóa đơn', r.invoice_date ? r.invoice_date.split('-').reverse().join('/') : '—'], ['Tiền hàng', money(r.amount)], ['Thuế suất', (+r.vat_rate) + '%'], ['Thuế GTGT', money(r.vat)], ['Tổng tiền', money(r.total)], ['Phiếu nhập liên quan', esc(r.purchase_code || '—')], ['Người tạo', esc(nameOf(r.staff))], ['Ghi chú', esc(r.note || '—')]])}
        ${r.status === 'done' ? '<div class="dact"><button class="btn danger ghost" id="ihuy">Hủy</button><button class="btn pri" id="iedit">Cập nhật</button></div>' : ''}`;
      const e = $('#iedit', box); if (e) e.onclick = () => inputForm(r, reload);
      const h = $('#ihuy', box); if (h) h.onclick = async () => { if (!await confirmBox('Hủy hóa đơn đầu vào này?', 'Hủy')) return; try { ok(await sb.from('bh_input_invoices').update({ status: 'cancelled' }).eq('id', r.id)); reload(); } catch (er) { fail(er); } };
    },
    bind: (root, a) => {
      $('#iadd', root).onclick = () => inputForm(null, a.reload);
      $('#ix', root).onclick = () => exportXlsx('hoa-don-dau-vao', a.list().map(r => ({ 'Ký hiệu': r.serial, 'Số hóa đơn': r.invoice_no, 'Ngày': r.invoice_date, 'Nhà cung cấp': r.supplier_name, 'Mã số thuế': r.tax_code, 'Tiền hàng': r.amount, 'Thuế suất (%)': +r.vat_rate, 'Thuế GTGT': r.vat, 'Tổng tiền': r.total })));
    }
  });
}
function inputForm(r, after) {
  r = r || { serial: '', invoice_no: '', invoice_date: new Date().toISOString().slice(0, 10), amount: 0, vat_rate: 10, vat: 0, total: 0, supplier_id: null, tax_code: '', purchase_code: '', note: '' };
  const sh = openModal(`${modalHead(r.id ? 'Sửa hóa đơn đầu vào' : 'Thêm hóa đơn đầu vào')}<div class="fgrid">
    <label class="f"><span>Nhà cung cấp</span><select id="isup">${supOpts(r.supplier_id)}</select></label><label class="f"><span>Mã số thuế người bán</span><input id="itax" value="${esc(r.tax_code)}"></label>
    <label class="f"><span>Ký hiệu hóa đơn</span><input id="iser" value="${esc(r.serial)}" placeholder="vd: 1C24TAA"></label><label class="f"><span>Số hóa đơn *</span><input id="ino" value="${esc(r.invoice_no)}"></label>
    <label class="f"><span>Ngày hóa đơn</span><input type="date" id="idate" value="${r.invoice_date || ''}"></label><label class="f"><span>Phiếu nhập liên quan (mã)</span><input id="ipn" value="${esc(r.purchase_code)}" placeholder="vd: PN000012"></label>
    <label class="f"><span>Tiền hàng (chưa thuế)</span><input class="money" id="iamt" value="${money(r.amount)}"></label><label class="f"><span>Thuế suất GTGT</span><select id="ivr">${[0, 5, 8, 10].map(v => `<option value="${v}"${+r.vat_rate === v ? ' selected' : ''}>${v}%</option>`).join('')}</select></label>
    <label class="f"><span>Tiền thuế GTGT</span><input class="money" id="ivat" value="${money(r.vat)}"></label><label class="f"><span>Tổng tiền thanh toán</span><input class="money" id="itot" value="${money(r.total)}" readonly></label>
    <label class="f span2"><span>Ghi chú</span><input id="inote" value="${esc(r.note)}"></label></div><p class="err" id="ierr"></p>
    <div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="iok">Lưu</button></div>`, { wide: true });
  const calc = (fromRate) => { const a = parseMoney($('#iamt', sh).value); if (fromRate) $('#ivat', sh).value = money(Math.round(a * +$('#ivr', sh).value / 100)); $('#itot', sh).value = money(a + parseMoney($('#ivat', sh).value)); };
  $('#iamt', sh).addEventListener('input', () => calc(true)); $('#ivr', sh).onchange = () => calc(true); $('#ivat', sh).addEventListener('input', () => calc(false));
  $('#isup', sh).onchange = e => { const s = S.suppliers.find(x => x.id === +e.target.value); if (s && s.tax_code && !$('#itax', sh).value) $('#itax', sh).value = s.tax_code; };
  $('#iok', sh).onclick = async e => {
    const s = S.suppliers.find(x => x.id === +$('#isup', sh).value), amt = parseMoney($('#iamt', sh).value), vat = parseMoney($('#ivat', sh).value);
    const row = { supplier_id: s ? s.id : null, supplier_name: s ? s.name : '', tax_code: $('#itax', sh).value.trim(), serial: $('#iser', sh).value.trim(), invoice_no: $('#ino', sh).value.trim(), invoice_date: $('#idate', sh).value || null, amount: amt, vat_rate: +$('#ivr', sh).value, vat, total: amt + vat, purchase_code: $('#ipn', sh).value.trim().toUpperCase(), note: $('#inote', sh).value.trim() };
    if (!row.invoice_no) { $('#ierr', sh).textContent = 'Nhập số hóa đơn'; return; }
    busy(e.target, true);
    try { if (r.id) ok(await sb.from('bh_input_invoices').update(row).eq('id', r.id)); else ok(await sb.from('bh_input_invoices').insert({ ...row, staff: S.me.username })); closeModal(); toast('Đã lưu hóa đơn đầu vào'); after(); } catch (er) { $('#ierr', sh).textContent = er.message; busy(e.target, false); }
  };
}

// ======================= MUA DỊCH VỤ =======================
const DV = {};
export async function pageServices(m) {
  if (!can('muadichvu')) return noPerm(m);
  await ensure('s');
  listPage(m, { branch: true,
    title: 'Mua dịch vụ', key: 'muadichvu', state: DV, placeholder: 'Theo mã phiếu, nhà cung cấp, dịch vụ',
    filters: [{ ...TIME_FILTER, def: 'month' }, { k: 'st', t: 'Trạng thái', type: 'checks', def: ['done'], options: [['done', 'Hoàn thành'], ['cancelled', 'Đã hủy']] }],
    actions: `<button class="btn ol" id="sadd">+ Mua dịch vụ</button>`,
    load: async st => ok(await sb.from('bh_services').select('*').gte('created_at', startOf(st.from)).lt('created_at', endOf(st.to)).order('created_at', { ascending: false }).limit(3000)),
    keys: r => [r.code, r.supplier_name, ...r.items.map(i => i.name)], filter: (rows, st) => rows.filter(r => st.st.includes(r.status)),
    cols: () => [{ t: 'Mã phiếu', k: 'code' }, { t: 'Thời gian', r: r => dt(r.created_at) }, { t: 'Nhà cung cấp', r: r => esc(r.supplier_name) }, { t: 'Dịch vụ', r: r => esc(r.items.map(i => i.name).join(', ')) }, { t: 'Tổng tiền', n: 1, r: r => money(r.total) }, { t: 'Đã trả', n: 1, r: r => money(r.paid) }, { t: 'Trạng thái', r: r => stBadge(r.status) }],
    foot: l => { const d = l.filter(r => r.status === 'done'); return ['', '', '', '', money(sumBy(d, r => r.total)), money(sumBy(d, r => r.paid)), '']; },
    emptyTitle: 'Chưa có phiếu mua dịch vụ', empty: 'Ghi lại các khoản mua dịch vụ: tiền điện, internet, thuê vận chuyển, sửa chữa… (không nhập kho). Số tiền được tính vào chi phí và công nợ nhà cung cấp.',
    detail: (r, box, reload) => {
      setTimeout(() => addPrint(box, () => printService(r)), 0);
      box.innerHTML = `<div class="dtitle">${esc(r.code)} ${stBadge(r.status)}</div>${kvGrid([['Nhà cung cấp', esc(r.supplier_name)], ['Thời gian', dt(r.created_at)], ['Người tạo', esc(nameOf(r.staff))], ['Phương thức', METHODS[r.method] || ''], ['Ghi chú', esc(r.note || '—')]])}
        ${table(r.items, [{ t: 'Dịch vụ', k: 'name' }, { t: 'Thành tiền', n: 1, r: i => money(i.amount) }]).html}<div class="totals"><div class="big"><span>Tổng tiền</span><b>${money(r.total)}</b></div><div><span>Đã trả</span><b>${money(r.paid)}</b></div>${r.total > r.paid ? `<div class="red"><span>Còn nợ</span><b>${money(r.total - r.paid)}</b></div>` : ''}</div>
        ${r.status === 'done' ? '<div class="dact"><button class="btn danger ghost" id="shuy">Hủy phiếu</button></div>' : ''}`;
      const h = $('#shuy', box); if (h) h.onclick = async () => { if (!await confirmBox(`Hủy phiếu <b>${esc(r.code)}</b>? Phiếu chi và công nợ của phiếu bị hủy theo.`, 'Hủy phiếu')) return; try { await rpc('bh_service_cancel', { p_id: r.id }); toast('Đã hủy'); loadSuppliers(); reload(); } catch (er) { fail(er); } };
    },
    bind: (root, a) => { $('#sadd', root).onclick = () => serviceForm(a.reload); }
  });
}
function serviceForm(after) {
  const items = [{ name: '', amount: 0 }];
  const sh = openModal(`${modalHead('Mua dịch vụ')}<label class="f"><span>Nhà cung cấp</span><select id="ssup">${supOpts(null)}</select></label><div id="sil"></div><button type="button" class="btn ol sm" id="sia">+ Thêm dịch vụ</button>
    <div class="sumrow big mt"><span>Tổng tiền</span><b class="pri-t" id="stot">0</b></div><div class="sumrow"><span>Tiền trả</span><input class="money paid" id="spaid" placeholder="Để trống = trả đủ"></div>
    <label class="f"><span>Phương thức</span><select id="smet">${Object.entries(METHODS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label><label class="f"><span>Ghi chú</span><input id="snote"></label><p class="err" id="serr"></p>
    <div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="sok">Hoàn thành</button></div>`, { wide: true });
  const draw = () => {
    $('#sil', sh).innerHTML = items.map((it, i) => `<div class="row mt"><input class="grow s_n" data-i="${i}" value="${esc(it.name)}" placeholder="Tên dịch vụ (vd: Tiền điện tháng 12)"><input class="money s_a" data-i="${i}" value="${it.amount ? money(it.amount) : ''}" placeholder="Số tiền" style="width:160px"><button type="button" class="cx" data-x="${i}">×</button></div>`).join('');
    moneyInputs($('#sil', sh));
    $$('.s_n', sh).forEach(x => x.oninput = () => { items[+x.dataset.i].name = x.value; });
    $$('.s_a', sh).forEach(x => x.addEventListener('input', () => { items[+x.dataset.i].amount = parseMoney(x.value); $('#stot', sh).textContent = money(sumBy(items, i => i.amount)); }));
    $$('[data-x]', sh).forEach(x => x.onclick = () => { items.splice(+x.dataset.x, 1); if (!items.length) items.push({ name: '', amount: 0 }); draw(); });
    $('#stot', sh).textContent = money(sumBy(items, i => i.amount));
  };
  draw(); moneyInputs(sh);
  $('#sia', sh).onclick = () => { items.push({ name: '', amount: 0 }); draw(); };
  $('#sok', sh).onclick = async e => {
    busy(e.target, true);
    try { const pd = $('#spaid', sh).value.trim(); const r = await rpc('bh_service_buy', { p: { supplier_id: $('#ssup', sh).value ? +$('#ssup', sh).value : null, items, paid: pd === '' ? null : parseMoney(pd), method: $('#smet', sh).value, note: $('#snote', sh).value } }); closeModal(); toast('Đã tạo phiếu ' + r.code); loadSuppliers(); after(); }
    catch (er) { $('#serr', sh).textContent = er.message; busy(e.target, false); }
  };
}
