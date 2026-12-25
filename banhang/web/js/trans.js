// Giao dịch: Đặt hàng, Hóa đơn, Trả hàng, Nhập hàng, Trả hàng nhập, Vận đơn
import {
  S, sb, ok, rpc, $, $$, esc, money, qtyF, parseMoney, parseQty, can, METHODS, nameOf, toast, fail, openModal, closeModal, modalHead, confirmBox,
  table, picker, ensure, loadProducts, loadCustomers, loadSuppliers, dt, exportXlsx, printHtml, receiptHtml, busy, badge, stBadge, icon,
  listPage, detailTabs, kvGrid, modalBox, TIME_FILTER, startOf, endOf, DST, OST, match, inTime, methodName,
  qtyArrows, withOldDebt, moneyInputs, isAdmin, range
, qrUrl
} from './core.js';
import { addPrint, printReturn, printPurchaseReturn, printPurchase, printInvoiceA4, printDoc } from './print.js';
import { docEditor, noPerm, pickSerials, printLabels, baseQ, baseP, unitNote } from './goods.js';
import { loadToPOS } from './pos.js';
import { PO_PRE } from './promo.js';

const METHOD_OPTS = [['', 'Tất cả'], ...Object.entries(METHODS)];
const staffOpts = () => [['', 'Tất cả'], ...S.staff.map(s => [s.username, s.name])];
const sumBy = (l, f) => l.reduce((s, r) => s + (+f(r) || 0), 0);
const methodSel = (id, v = 'tien_mat') => `<select id="${id}">${Object.entries(METHODS).map(([k, l]) => `<option value="${k}"${k === v ? ' selected' : ''}>${l}</option>`).join('')}</select>`;

// ======================= HÓA ĐƠN =======================
const HD = {};
const custCode = id => (S.customers.find(c => c.id === id) || {}).code || '';
// Lấy dòng hàng của nhiều hóa đơn (chia nhỏ để không quá dài)
async function itemsOf(ids) { const out = []; for (let i = 0; i < ids.length; i += 200) out.push(...ok(await sb.from('bh_invoice_items').select('*').in('invoice_id', ids.slice(i, i + 200)).order('id'))); return out; }
// Xuất file chi tiết: mỗi dòng là một mặt hàng trong hóa đơn (như KiotViet)
async function exportInvoiceDetails(rows) {
  if (!rows.length) return toast('Không có hóa đơn để xuất', true);
  if (rows.length > 3000) return toast('Nhiều hơn 3000 hóa đơn, hãy lọc thời gian ngắn hơn', true);
  try {
    const items = await itemsOf(rows.map(r => r.id)), by = new Map(rows.map(r => [r.id, r]));
    exportXlsx('chi-tiet-hoa-don', items.filter(i => by.has(i.invoice_id)).map(i => { const r = by.get(i.invoice_id); return { 'Mã hóa đơn': r.code, 'Thời gian': dt(r.created_at), 'Mã KH': custCode(r.customer_id), 'Khách hàng': r.customer_name, 'Người bán': nameOf(r.staff), 'Trạng thái': r.status === 'done' ? 'Hoàn thành' : 'Đã hủy', 'Mã hàng': i.code, 'Tên hàng': i.name, 'ĐVT': i.unit || '', 'Số lượng': +i.qty, 'Đơn giá': i.price, 'Giảm giá': i.discount || 0, 'Giá bán': i.price - (i.discount || 0), 'Thành tiền': Math.round((i.price - (i.discount || 0)) * i.qty), 'Ghi chú': i.note || '' }; }));
  } catch (e) { fail(e); }
}
// In nhiều hóa đơn cùng lúc (mỗi hóa đơn một trang)
async function printInvoices(rows) {
  if (!rows.length) return toast('Chọn hóa đơn để in', true);
  if (rows.length > 100) return toast('In tối đa 100 hóa đơn mỗi lần', true);
  try { const items = await itemsOf(rows.map(r => r.id)); printHtml(rows.map((r, k) => `<div${k < rows.length - 1 ? ' style="page-break-after:always;break-after:page"' : ''}>${receiptHtml(r, items.filter(i => i.invoice_id === r.id))}</div>`).join(''), { size: S.shop.paper || '80mm' }); } catch (e) { fail(e); }
}
export async function pageInvoices(m) {
  await ensure('c');
  listPage(m, { branch: true,
    title: 'Hóa đơn', key: 'hoadon', state: HD, placeholder: 'Theo mã hóa đơn',
    filters: [{ ...TIME_FILTER, def: 'month' },
      { k: 'st', t: 'Trạng thái', type: 'tags', def: ['done'], options: [['done', 'Hoàn thành'], ['cancelled', 'Đã hủy']] },
      { k: 'kind', t: 'Loại hóa đơn', type: 'pills', def: '', options: [['', 'Tất cả'], ['thuong', 'Bán thường'], ['giao', 'Bán giao hàng'], ['no', 'Còn nợ']] },
      { k: 'method', t: 'Phương thức thanh toán', type: 'select', def: '', options: [['', 'Chọn phương thức thanh toán'], ...Object.entries(METHODS)] },
      { k: 'staff', t: 'Người bán', type: 'select', def: '', options: [['', 'Chọn người bán'], ...S.staff.map(x => [x.username, x.name])] },
      { k: 'ret', t: 'Trả hàng', type: 'pills', def: '', options: [['', 'Tất cả'], ['co', 'Có trả hàng'], ['khong', 'Không trả hàng']] },
      { k: 'cust', t: 'Khách hàng', type: 'text', def: '', placeholder: 'Theo mã, tên, số điện thoại' }],
    actions: `<a class="btn ol" href="#/banhang">+ Tạo mới</a><button class="btn ol" id="hx">${icon('download')} Xuất file</button><button class="btn ol" id="hxd">${icon('download')} Xuất file chi tiết</button>`,
    load: async st => ok(await sb.from('bh_invoices').select('*').gte('created_at', startOf(st.from)).lt('created_at', endOf(st.to)).order('created_at', { ascending: false }).limit(5000)),
    keys: r => [r.code, r.note],
    filter: (rows, st) => rows.filter(r => st.st.includes(r.status) && (!st.method || r.method === st.method) && (!st.staff || r.staff === st.staff) && (!st.ret || (st.ret === 'co') === (+r.returned > 0))
      && (st.kind !== 'thuong' || !r.delivery) && (st.kind !== 'giao' || r.delivery) && (st.kind !== 'no' || (r.status === 'done' && r.total - r.paid - (r.cod_collected ? 0 : r.cod) > 0))
      && (!st.cust || match(st.cust, r.customer_name, custCode(r.customer_id), (S.customers.find(c => c.id === r.customer_id) || {}).phone || ''))),
    star: null, bulk: [{ t: 'In hóa đơn', fn: rows => printInvoices(rows) }, { t: 'Xuất file chi tiết', fn: rows => exportInvoiceDetails(rows) }, { t: 'Xuất file đã chọn', fn: rows => exportXlsx('hoa-don-da-chon', rows.map(r => ({ 'Mã hóa đơn': r.code, 'Thời gian': dt(r.created_at), 'Khách hàng': r.customer_name, 'Khách cần trả': r.total, 'Khách đã trả': r.paid }))) }],
    cols: () => [{ t: 'Mã hóa đơn', r: r => esc(r.code) }, { t: 'Thời gian', r: r => dt(r.created_at) }, { t: 'Mã KH', r: r => esc(custCode(r.customer_id)) }, { t: 'Khách hàng', r: r => esc(r.customer_name) },
      { t: 'Tổng tiền hàng', n: 1, r: r => money(r.subtotal) }, { t: 'Giảm giá', n: 1, r: r => money(r.discount) }, { t: 'Phí giao hàng', n: 1, hide: 1, r: r => money(r.ship_fee) }, { t: 'Khách cần trả', n: 1, r: r => money(r.total) }, { t: 'Khách đã trả', n: 1, r: r => money(r.paid) }, { t: 'Còn nợ', n: 1, r: r => { const o = r.status === 'done' ? r.total - r.paid - (r.cod_collected ? 0 : r.cod || 0) : 0; return o > 0 ? `<b class="red">${money(o)}</b>` : '<span class="mute">0</span>'; } },
      { t: 'Người bán', hide: 1, r: r => esc(nameOf(r.staff)) }, { t: 'Trạng thái', r: r => stBadge(r.status) + (r.delivery ? ' ' + badge((DST[r.delivery_status] || ['Giao hàng'])[0], (DST[r.delivery_status] || [])[1]) : '') }],
    foot: l => { const d = l.filter(r => r.status === 'done'); return ['', '', '', '', money(sumBy(d, r => r.subtotal)), money(sumBy(d, r => r.discount)), money(sumBy(d, r => r.ship_fee)), money(sumBy(d, r => r.total)), money(sumBy(d, r => r.paid)), money(sumBy(d, r => Math.max(0, r.total - r.paid - (r.cod_collected ? 0 : r.cod || 0)))), '', '']; },
    empty: can('lichsu') ? 'Không tìm thấy hóa đơn nào phù hợp trong thời gian này.' : 'Không có hóa đơn. Tài khoản của bạn chỉ xem được hóa đơn trong hôm nay.',
    detail: (r, box, reload) => invoiceDetail(r.id, box, reload),
    bind: (root, api) => { $('#hxd', root).onclick = () => exportInvoiceDetails(api.list()); $('#hx', root).onclick = () => exportXlsx('danh-sach-hoa-don', api.list().map(r => ({ 'Mã hóa đơn': r.code, 'Thời gian': dt(r.created_at), 'Mã KH': custCode(r.customer_id), 'Khách hàng': r.customer_name, 'Tổng tiền hàng': r.subtotal, 'Giảm giá': r.discount, 'Phí giao hàng': r.ship_fee, 'Khách cần trả': r.total, 'Khách đã trả': r.paid, 'Thu hộ (COD)': r.cod, 'Phương thức': METHODS[r.method], 'Người bán': nameOf(r.staff), 'Trạng thái': r.status === 'done' ? 'Hoàn thành' : 'Đã hủy', 'Ghi chú': r.note }))); }
  });
}
export async function invoiceDetail(id, box, after) {
  if (!box) box = modalBox('Chi tiết hóa đơn');
  if (!window.__pbs) window.__pbs = await sb.from('bh_pricebooks').select('id,name').then(x => x.data || []).catch(() => []);
  const inv = ok(await sb.from('bh_invoices').select('*').eq('id', id).single());
  const items = ok(await sb.from('bh_invoice_items').select('*').eq('invoice_id', id).order('id'));
  try { await ensure('p'); } catch (e) { /* bỏ qua */ }
  const dl = inv.delivery || null, owe = inv.total - inv.paid - (inv.cod_collected ? 0 : inv.cod || 0);
  const canEd = inv.status === 'done' && (isAdmin() || can('huy'));
  const localDT = v => { const d = new Date(v), z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`; };
  await detailTabs(box, {
    title: `${esc(inv.code)} ${stBadge(inv.status)}`,
    tabs: [
      ['info', 'Thông tin', el => {
        const cu = inv.customer_id ? S.customers.find(c => c.id === inv.customer_id) : null;
        const pbName = inv.pricebook_id ? ((window.__pbs || []).find(b => b.id === inv.pricebook_id) || {}).name || 'Bảng giá riêng' : 'Bảng giá chung';
        const brName = S.multi ? ((S.branches || []).find(b => b.id === inv.branch_id) || {}).name || '' : '';
        el.innerHTML = `<div class="ivh"><div class="ivt">${cu ? `<b class="lnk ivcu" title="Xem khách hàng">${esc((cu.code ? cu.code + ' - ' : '') + inv.customer_name)} ↗</b>` : `<b>${esc(inv.customer_name || 'Khách lẻ')}</b>`}<span class="ivcode">${esc(inv.code)}</span>${stBadge(inv.status)}<span class="grow"></span>${brName ? `<span class="mute">${esc(brName)}</span>` : ''}</div>
          <div class="ivm"><div><span>Người tạo:</span><b>${esc(nameOf(inv.staff))}</b></div><div><span>Người bán:</span>${canEd ? `<select id="ivst" class="sm">${S.staff.filter(x => x.active || x.username === inv.staff).map(x => `<option value="${esc(x.username)}"${x.username === inv.staff ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : `<b>${esc(nameOf(inv.staff))}</b>`}</div><div><span>Ngày bán:</span>${canEd ? `<input type="datetime-local" id="ivat" class="sm" value="${localDT(inv.created_at)}">` : `<b>${dt(inv.created_at)}</b>`}</div>
            <div><span>Kênh bán:</span><b>${inv.order_id ? 'Từ đặt hàng' : dl ? 'Bán giao hàng' : 'Bán trực tiếp'}</b></div><div><span>Bảng giá:</span><b>${esc(pbName)}</b></div><div><span>Phương thức:</span><b>${methodName(inv.method)}</b></div>
            ${dl ? `<div><span>Người nhận:</span><b>${esc([dl.receiver, dl.phone].filter(Boolean).join(' – ') || '—')}</b></div><div><span>Địa chỉ giao:</span><b>${esc(dl.address || '—')}</b></div><div><span>Trạng thái giao:</span><b>${esc((DST[inv.delivery_status] || [''])[0])}</b></div>` : ''}</div></div>`
          + table(items, [{ t: 'Mã hàng', r: i => esc(i.code || '') }, { t: 'Tên hàng', r: i => esc(i.name) + (i.gift ? ' <span class="bdg green">Tặng</span>' : '') + (i.unit && i.rate > 1 ? ` <span class="mute small">(${esc(i.unit)})</span>` : '') + (i.serials && i.serials.length ? `<div class="mute small">Serial: ${esc(i.serials.join(', '))}</div>` : '') }, { t: 'Số lượng', n: 1, r: i => qtyF(i.qty) + (i.returned_qty ? `<div class="amber small">đã trả ${qtyF(i.returned_qty)}</div>` : '') }, { t: 'Đơn giá', n: 1, r: i => money(i.price) }, { t: 'Giảm giá', n: 1, r: i => money(i.discount) }, { t: 'Giá bán', n: 1, r: i => money(i.price - i.discount) }, { t: 'Thành tiền', n: 1, r: i => money((i.price - i.discount) * i.qty) }]).html
          + `<div class="totals"><div><span>Tổng tiền hàng (${qtyF(sumBy(items, i => i.qty))})</span><b>${money(inv.subtotal)}</b></div><div><span>Giảm giá hóa đơn</span><b>${money(inv.discount - (inv.promo_discount || 0) - (inv.voucher_discount || 0) - (inv.points_discount || 0))}</b></div>
            ${inv.promo_discount ? `<div class="green"><span>Khuyến mại</span><b>−${money(inv.promo_discount)}</b></div>` : ''}${inv.voucher_discount ? `<div class="green"><span>Voucher ${esc(inv.voucher_code)}</span><b>−${money(inv.voucher_discount)}</b></div>` : ''}${inv.points_discount ? `<div class="green"><span>Đổi ${qtyF(inv.points_used)} điểm</span><b>−${money(inv.points_discount)}</b></div>` : ''}
            ${(inv.surcharges || []).map(x => `<div><span>${esc(x.name)}</span><b>${money(x.amount)}</b></div>`).join('')}${inv.ship_fee ? `<div><span>Phí giao hàng</span><b>${money(inv.ship_fee)}</b></div>` : ''}
            <div class="big"><span>Khách cần trả</span><b>${money(inv.total)}</b></div><div><span>Khách đã trả</span><b>${money(inv.paid)}</b></div>${(inv.payments || []).length > 1 ? inv.payments.map(x => `<div class="mute"><span>· ${METHODS[x.method] || x.method}</span><b>${money(x.amount)}</b></div>`).join('') : ''}${inv.points_earned ? `<div class="mute"><span>Điểm tích lũy</span><b>+${qtyF(inv.points_earned)}</b></div>` : ''}${inv.cod && !inv.cod_collected ? `<div class="amber"><span>Thu hộ (COD) chưa nhận</span><b>${money(inv.cod)}</b></div>` : ''}
            ${owe > 0 && inv.status === 'done' ? `<div class="red"><span>Còn nợ</span><b>${money(owe)}</b></div>` : ''}${inv.returned ? `<div class="amber"><span>Đã trả hàng</span><b>${money(inv.returned)}</b></div>` : ''}${can('gia_von') ? `<div class="mute"><span>Lợi nhuận gộp</span><b>${money(inv.total - inv.ship_fee - inv.cost_total)}</b></div>` : ''}</div>`;
        const tt = $('.totals', el); if (tt) { const w = document.createElement('div'); w.className = 'ivfoot'; tt.parentNode.insertBefore(w, tt); w.innerHTML = canEd ? `<textarea class="ivnote" id="ivnote" placeholder="Ghi chú…" maxlength="1000">${esc(inv.note || '')}</textarea>` : `<div class="ivnote">${inv.note ? esc(inv.note) : '<span class="mute">Ghi chú…</span>'}</div>`; w.appendChild(tt); }
        const cl = $('.ivcu', el); if (cl) cl.onclick = () => import('./partners.js').then(x => x.customerCard(inv.customer_id, 'info'));
      }],
      ['pay', 'Lịch sử thanh toán', async el => {
        const c = can('quy') || can('baocao') ? ok(await sb.from('bh_cash').select('*').or(`ref.eq.${inv.code},ref.like."*→ ${inv.code}"`).order('created_at')) : [];
        el.innerHTML = table(c, [{ t: 'Mã phiếu', r: x => `<b>${esc(x.code)}</b>` }, { t: 'Thời gian', r: x => dt(x.created_at) }, { t: 'Người tạo', r: x => esc(nameOf(x.staff)) }, { t: 'Phương thức', r: x => METHODS[x.method] || '' }, { t: 'Nội dung', r: x => esc(x.category) }, { t: 'Tiền', n: 1, r: x => `<span class="${x.kind === 'thu' ? 'green' : 'red'}">${money(x.amount)}</span>` }, { t: '', r: x => x.status === 'done' ? '' : badge('Đã hủy', 'red') }], { empty: 'Chưa có phiếu thanh toán' }).html;
      }]
    ],
    actions: `<button class="btn" data-a="print">${icon('print')} In</button><button class="btn" data-a="a4">In khổ A4</button>${items.some(i => +((S.products.find(x => x.id === i.product_id) || {}).warranty_months) > 0) ? '<button class="btn" data-a="wcard">Phiếu bảo hành</button>' : ''}<button class="btn" data-a="docx">${icon('download')} File Word</button>${can('ban') ? '<button class="btn" data-a="copy">Sao chép</button>' : ''}${canEd && can('ban') && !inv.returned ? '<button class="btn pri" data-a="edit">✎ Chỉnh sửa</button>' : ''}${canEd ? '<button class="btn" data-a="save">💾 Lưu</button>' : ''}<button class="btn" data-a="qr">${icon('qr')} Tạo QR</button>${inv.status === 'done' && can('tra') ? '<button class="btn" data-a="ret">Trả hàng</button>' : ''}${inv.status === 'done' && can('huy') && !inv.returned ? '<button class="btn danger ghost" data-a="cancel">Hủy hóa đơn</button>' : ''}`,
    bind: el => {
      const b = a => $(`.dact [data-a=${a}]`, el);
      const full = async () => { const cu = S.customers.find(x => x.id === inv.customer_id); return withOldDebt({ ...inv, customer_phone: cu ? cu.phone : '' }, 'kh'); };
      b('a4').onclick = async () => printInvoiceA4(await full(), items);
      b('docx').onclick = async () => { try { await printInvoiceA4(await full(), items, { docx: true, fileName: 'Hoa-don-' + inv.code }); } catch (e) { fail(e); } };
      const cp = b('copy'); if (cp) cp.onclick = () => copyInvoice(inv, items);
      const ed = b('edit'); if (ed) ed.onclick = () => copyInvoice(inv, items, true);
      const sv = b('save'); if (sv) sv.onclick = async () => {
        const st = $('#ivst', el), at = $('#ivat', el), nt = $('#ivnote', el);
        busy(sv, true);
        try { await rpc('bh_invoice_update', { p_id: inv.id, p: { staff: st ? st.value : inv.staff, created_at: at && at.value ? new Date(at.value).toISOString() : inv.created_at, note: nt ? nt.value.trim() : inv.note } }); toast('Đã lưu hóa đơn ' + inv.code); after && after(); } catch (e) { fail(e); }
        busy(sv, false);
      };
      b('qr').onclick = () => invoiceQr(inv, owe);
      const wc = b('wcard'); if (wc) wc.onclick = async () => (await import('./warranty.js')).printWarrantyCard(inv, items);
      b('print').onclick = async () => printHtml(receiptHtml(await full(), items), { size: S.shop.paper || '80mm', copies: S.shop.copies || 1 });
      const c = b('cancel'); if (c) c.onclick = async () => {
        if (!await confirmBox(`Hủy hóa đơn <b>${esc(inv.code)}</b>? Hàng được cộng lại vào kho, các phiếu thu và công nợ của hóa đơn bị hủy theo.`, 'Hủy hóa đơn')) return;
        try { await rpc('bh_cancel_invoice', { p_id: inv.id }); toast('Đã hủy ' + inv.code); loadProducts(); loadCustomers(); closeIfModal(el); after && after(); } catch (e) { fail(e); }
      };
      const rt = b('ret'); if (rt) rt.onclick = () => { sessionStorage.setItem('tnbh-pos-ret', String(inv.id)); while (document.querySelector('.modal')) closeModal(); location.hash = '#/banhang'; };
    }
  });
}
const closeIfModal = el => { if (el.closest('.modal')) closeModal(); };
// Sao chép hóa đơn: mở màn hình bán hàng với đúng khách, hàng, số lượng, giá như hóa đơn cũ
function copyInvoice(inv, items, edit = false) {
  const L = items.filter(i => i.product_id && !i.gift).map(i => ({ product_id: i.product_id, qty: +i.qty, price: +i.price, discount: +(i.discount || 0), unit_id: i.unit_id || null, unit: i.unit, rate: +(i.rate || 1), note: i.note || '' }));
  if (!L.length) return toast('Hóa đơn không có hàng để sao chép', true);
  // Chỉnh sửa: mở hóa đơn ở màn hình bán hàng; khi thanh toán, ghi đè vào chính hóa đơn cũ (giữ mã, ngày bán, người bán)
  sessionStorage.setItem('tnbh-pos-pre', JSON.stringify({ customer: inv.customer_id || null, note: edit ? (inv.note || '') : 'Sao chép từ ' + inv.code, items: L, ...(edit ? { replace: { id: inv.id, code: inv.code, paid: inv.paid } } : {}) }));
  while (document.querySelector('.modal')) closeModal();
  location.hash = '#/banhang'; toast(edit ? 'Đang sửa ' + inv.code + ' – sửa xong bấm Thanh toán để lưu (giữ nguyên mã hóa đơn)' : 'Đã sao chép ' + inv.code + ' sang đơn mới', 5000);
}
// Mã QR chuyển khoản cho hóa đơn (số tiền còn phải trả, nội dung = mã hóa đơn)
function invoiceQr(inv, owe) {
  const b = S.shop.bank || {};
  if (!b.bin || !b.acc) return toast('Chưa cài tài khoản ngân hàng: vào Thiết lập → Mẫu in & thanh toán để nhập.', true);
  const amt0 = owe > 0 ? owe : inv.total;
  const sh = openModal(`${modalHead('Mã QR chuyển khoản', esc(inv.code) + ' · ' + esc(inv.customer_name || 'Khách lẻ'))}<div class="qrbox">
    <img id="qimg" alt="Mã QR" src="${qrUrl(amt0, inv.code)}"><div class="qrinfo"><div><span>Ngân hàng</span><b id="qbank">${esc(b.bin)}</b></div><div><span>Số tài khoản</span><b>${esc(b.acc)}</b></div><div><span>Chủ tài khoản</span><b>${esc(b.name || '')}</b></div>
    <label class="f"><span>Số tiền</span><input class="money" id="qamt" value="${money(amt0)}"></label><div><span>Nội dung</span><b>${esc(inv.code)}</b></div>
    <p class="mute small">${owe > 0 ? 'Mặc định là số tiền khách còn nợ của hóa đơn.' : 'Hóa đơn đã thanh toán đủ, mặc định là tổng hóa đơn.'} Khách quét bằng ứng dụng ngân hàng.</p></div></div>
    <div class="mfoot"><button class="btn" data-close>Đóng</button><button class="btn pri" id="qprint">${icon('print')} In mã QR</button></div>`, { wide: true });
  moneyInputs(sh);
  import('./report.js').then(x => { const n = (x.BANKS.find(k => k[0] === b.bin) || [])[1]; if (n && $('#qbank', sh)) $('#qbank', sh).textContent = n; }).catch(() => {});
  const amt = () => parseMoney($('#qamt', sh).value);
  $('#qamt', sh).onchange = () => { $('#qimg', sh).src = qrUrl(amt(), inv.code); };
  $('#qprint', sh).onclick = () => printHtml(`<h1>${esc(S.shop.name || '')}</h1><div class="c b">QUÉT MÃ ĐỂ THANH TOÁN</div><div class="c s">${esc(inv.code)}</div><img src="${qrUrl(amt(), inv.code)}" style="max-width:220px"><div class="c b big">${money(amt())} đ</div><div class="c s">${esc(b.acc)} – ${esc(b.name || '')}</div>`, { size: S.shop.paper || '80mm' });
}
function returnForm(inv, items, after) {
  const left = items.filter(i => i.qty - i.returned_qty > 0);
  if (!left.length) return toast('Hóa đơn đã trả hết hàng', true);
  const NEW = [];
  const sh = openModal(`${modalHead('Trả hàng / Đổi hàng · ' + esc(inv.code), esc(inv.customer_name))}
    <h3>Hàng khách trả</h3>
    <div class="tw"><table class="dt"><thead><tr><th>Hàng hóa</th><th class="n">Đã mua</th><th class="n">SL trả</th><th class="n">Giá trả</th></tr></thead><tbody>
    ${left.map(i => `<tr><td>${esc(i.name)}<div class="mute small">${esc(i.code || '')}</div>${i.serials && i.serials.length ? `<div class="rser" data-id="${i.id}"></div>` : ''}</td><td class="n">${qtyF(i.qty - i.returned_qty)}</td><td class="n"><input class="rq sm qs" data-id="${i.id}" data-max="${i.qty - i.returned_qty}" data-p="${i.price - (i.discount || 0)}" value="0" inputmode="decimal"${i.serials && i.serials.length ? ' readonly title="Chọn Serial bên trái"' : ''}></td><td class="n">${money(i.price - i.discount)}</td></tr>`).join('')}
    </tbody></table></div><button class="lnk" id="rall">Trả tất cả</button>
    ${can('ban') ? `<h3 class="mt">Hàng đổi <span class="mute small">(khách lấy hàng mới – không bắt buộc)</span></h3>
    <div class="srch">${icon('search')}<input id="xq" placeholder="Tìm hàng đổi theo tên, mã, mã vạch"></div><div id="xitems"></div>` : ''}
    <div class="totals"><div><span>Tiền hàng trả</span><b id="rtot">0</b></div><div id="xrow" hidden><span>Tiền hàng đổi <span class="mute small">(tạm tính, chưa gồm khuyến mại)</span></span><b id="xtot">0</b></div><div class="big netbox refund" id="nrow"><span id="nlbl">Cần trả khách</span><b id="ntot">0</b></div></div>
    ${inv.customer_id ? `<div id="refwrap"><label class="f"><span>Tiền trả khách</span><input class="money" id="rref" placeholder="Để trống = trả đủ"></label><p class="mute small">Phần không trả tiền sẽ trừ vào công nợ của khách.</p></div>` : ''}
    <label class="f"><span>Phương thức</span>${methodSel('rm')}</label><label class="f"><span>Ghi chú</span><input id="rn"></label><p class="err" id="rerr"></p>
    <div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="rok">Trả hàng</button></div>`, { wide: true });
  const ratio = inv.subtotal ? (inv.total - (inv.ship_fee || 0) - (inv.surcharge || 0)) / inv.subtotal : 1;
  const SER = {};   // item_id -> serial đã chọn trả
  const retVal = () => Math.round($$('.rq', sh).reduce((s, i) => s + Math.min(parseQty(i.value), +i.dataset.max) * +i.dataset.p, 0) * ratio);
  const newVal = () => NEW.reduce((s, n) => s + n.p.price * n.qty, 0);
  const upd = () => {
    const r = retVal(), x = newVal(), net = x - r;
    $('#rtot', sh).textContent = money(r); $('#xtot', sh).textContent = money(x); $('#xrow', sh).hidden = !NEW.length;
    $('#nlbl', sh).textContent = NEW.length ? (net > 0 ? 'Khách cần trả thêm' : net === 0 ? 'Không chênh lệch' : 'Cần trả lại khách') : 'Cần trả lại khách';
    $('#nrow', sh).className = 'big netbox ' + (NEW.length && net > 0 ? 'pay' : 'refund'); $('#ntot', sh).textContent = money(Math.abs(NEW.length ? net : r));
    const rw = $('#refwrap', sh); if (rw) rw.hidden = !!NEW.length;
    $('#rok', sh).textContent = NEW.length ? (net > 0 ? `Đổi hàng – thu thêm ${money(net)}` : 'Đổi hàng') : 'Trả hàng';
  };
  // serial cần trả: chỉ các mã của hóa đơn còn ở trạng thái đã bán
  (async () => {
    const boxes = $$('.rser', sh); if (!boxes.length) return;
    const sold = ok(await sb.from('bh_serials').select('serial,product_id').eq('invoice_code', inv.code).eq('status', 'da_ban'));
    boxes.forEach(b => {
      const it = left.find(i => String(i.id) === b.dataset.id), list = (it.serials || []).filter(s => sold.some(x => x.serial === s && x.product_id === it.product_id));
      SER[it.id] = new Set();
      b.innerHTML = list.length ? list.map(s => `<label class="chk sm"><input type="checkbox" value="${esc(s)}"> ${esc(s)}</label>`).join('') : '<span class="mute small">Không còn Serial để trả</span>';
      $$('input', b).forEach(c => c.onchange = () => { if (c.checked) SER[it.id].add(c.value); else SER[it.id].delete(c.value); $(`.rq[data-id="${it.id}"]`, sh).value = SER[it.id].size; upd(); });
    });
  })().catch(fail);
  $$('.rq', sh).forEach(i => { i.oninput = upd; i.onfocus = () => i.select(); });
  qtyArrows(sh);
  $('#rall', sh).onclick = () => { $$('.rq', sh).forEach(i => { if (i.readOnly) { const b = $(`.rser[data-id="${i.dataset.id}"]`, sh); $$('input', b).forEach(c => { c.checked = true; c.onchange(); }); } else i.value = qtyF(+i.dataset.max); }); upd(); };
  const drawNew = () => {
    const el = $('#xitems', sh); if (!el) return;
    el.innerHTML = NEW.length ? `<div class="tw"><table class="dt"><tbody>${NEW.map((n, k) => `<tr><td>${esc(n.p.name)}<div class="mute small">${esc(n.p.code)}${n.serials ? ' · Serial: ' + esc(n.serials.join(', ')) : ''}</div></td>
      <td class="n"><input class="sm xqv" data-k="${k}" value="${qtyF(n.qty)}" inputmode="decimal"${n.serials ? ' readonly' : ''}></td><td class="n">${money(n.p.price)}</td><td class="n"><b>${money(n.p.price * n.qty)}</b></td><td><button class="cx" data-k="${k}">×</button></td></tr>`).join('')}</tbody></table></div>` : '';
    $$('.xqv', el).forEach(i => i.onchange = () => { const v = parseQty(i.value); if (v > 0) NEW[+i.dataset.k].qty = v; else NEW.splice(+i.dataset.k, 1); drawNew(); });
    $$('.cx', el).forEach(b => b.onclick = () => { NEW.splice(+b.dataset.k, 1); drawNew(); });
    upd();
  };
  const xq = $('#xq', sh);
  if (xq) picker(xq, { list: () => S.products.filter(p => p.active && p.sell_direct !== false && p.kind !== 'combo'), text: p => p.name, keys: p => p.code + ' ' + (p.barcode || ''), sub: p => `${esc(p.code)} · ${money(p.price)} · tồn ${qtyF(p.stock)}`,
    onPick: async p => {
      xq.value = '';
      if (p.track_serial) { const r = await pickSerials(p, []); if (!r || !r.length) return; NEW.push({ p, qty: r.length, serials: r }); }
      else { const e = NEW.find(n => n.p.id === p.id); if (e) e.qty++; else NEW.push({ p, qty: 1 }); }
      drawNew();
    } });
  $('#rok', sh).onclick = async e => {
    const its = $$('.rq', sh).map(i => ({ item_id: +i.dataset.id, qty: parseQty(i.value), serials: SER[+i.dataset.id] ? [...SER[+i.dataset.id]] : undefined })).filter(x => x.qty > 0);
    if (!its.length) { $('#rerr', sh).textContent = 'Nhập số lượng trả'; return; }
    const rf = $('#rref', sh); busy(e.target, true);
    try {
      if (NEW.length) {
        const r = await rpc('bh_exchange', { p: { ret: { invoice_id: inv.id, items: its, method: $('#rm', sh).value, note: $('#rn', sh).value }, sale: { items: NEW.map(n => ({ product_id: n.p.id, qty: n.qty, serials: n.serials })) } } });
        closeModal();
        toast(`Đã đổi hàng: trả ${r.return.code}, hóa đơn mới ${r.sale.code} – ${r.net >= 0 ? 'khách trả thêm ' + money(r.net) : 'trả lại khách ' + money(-r.net)}`);
      } else {
        const r = await rpc('bh_return', { p: { invoice_id: inv.id, items: its, refund: rf && rf.value.trim() !== '' ? parseMoney(rf.value) : null, method: $('#rm', sh).value, note: $('#rn', sh).value } });
        closeModal(); toast(`Đã tạo phiếu trả ${r.code}`);
      }
      loadProducts(); loadCustomers(); after && after();
    } catch (er) { $('#rerr', sh).textContent = er.message; busy(e.target, false); }
  };
  upd();
}

// ======================= TRẢ HÀNG =======================
const TH = {};
// Mở danh sách Trả hàng, lọc sẵn theo mã phiếu (bấm mã TH trong sổ nợ khách)
export function openReturn(code) { const [f, t] = range('all'); Object.assign(TH, { q: code, rk: 'all', from: f, to: t }); closeModal(); location.hash = '#/trahang'; }
export async function pageReturns(m) {
  listPage(m, { branch: true,
    title: 'Trả hàng', state: TH, placeholder: 'Theo mã phiếu trả, mã hóa đơn, khách hàng',
    filters: [{ ...TIME_FILTER, def: 'month' }, { k: 'staff', t: 'Người nhận trả', type: 'select', def: '', server: false, options: staffOpts() }],
    actions: can('tra') ? `<button class="btn ol" id="tnew">+ Trả theo hóa đơn</button><button class="btn pri" id="tquick">⚡ Trả nhanh</button>` : '',
    load: async st => ok(await sb.from('bh_returns').select('*').gte('created_at', startOf(st.from)).lt('created_at', endOf(st.to)).order('created_at', { ascending: false }).limit(3000)),
    keys: r => [r.code, r.invoice_code, r.customer_name], filter: (rows, st) => rows.filter(r => !st.staff || r.staff === st.staff),
    cols: () => [{ t: 'Mã trả hàng', r: r => `<b>${esc(r.code)}</b>` }, { t: 'Người bán', r: r => esc(nameOf(r.staff)) }, { t: 'Thời gian', r: r => dt(r.created_at) }, { t: 'Khách hàng', r: r => esc(r.customer_name) }, { t: 'Cần trả khách', n: 1, r: r => money(r.total) }, { t: 'Đã trả khách', n: 1, r: r => money(r.refund) }, { t: 'Trạng thái', r: () => badge('Đã trả', 'green') }],
    foot: l => ['', '', '', '', money(sumBy(l, r => r.total)), money(sumBy(l, r => r.refund)), ''],
    empty: 'Chưa có phiếu trả hàng',
    detail: (r, box) => { setTimeout(() => addPrint(box, () => printReturn(r)), 0); box.innerHTML = `<div class="dtitle">${esc(r.code)}</div>${kvGrid([['Mã trả hàng', esc(r.code)], ['Hóa đơn gốc', r.invoice_code ? esc(r.invoice_code) : '<span class="bdg">Trả nhanh</span>'], ['Thời gian', dt(r.created_at)], ['Khách hàng', esc(r.customer_name)], ['Người nhận trả', esc(nameOf(r.staff))], ['Phương thức', METHODS[r.method] || ''], ['Ghi chú', esc(r.note || '—')]])}${table(r.items, [{ t: 'Tên hàng', k: 'name' }, { t: 'Số lượng', n: 1, r: i => qtyF(i.qty) }, { t: 'Giá trả', n: 1, r: i => money(i.price) }, { t: 'Thành tiền', n: 1, r: i => money(i.price * i.qty) }]).html}<div class="totals"><div class="big"><span>Cần trả khách</span><b>${money(r.total)}</b></div><div><span>Đã trả khách</span><b>${money(r.refund)}</b></div></div>`; },
    bind: (root, api) => { const go = k => { sessionStorage.setItem('tnbh-pos-ret', k); location.hash = '#/banhang'; }; const n = $('#tnew', root); if (n) n.onclick = () => go('pick'); const q = $('#tquick', root); if (q) q.onclick = () => go('quick'); }
  });
}
// Trả nhanh: khách mang hàng trả, không cần tìm hóa đơn. Có thể đổi luôn sang hàng mới (khách trả thêm / nhận lại phần chênh).
async function quickReturnForm(after) {
  await ensure('p', 'c');
  const RET = [], NEW = []; let cust = null;
  const sh = openModal(`${modalHead('⚡ Trả nhanh (không cần hóa đơn)')}
    <div class="qrgrid"><div>
      <label class="f"><span>Khách hàng <span class="mute small">(không bắt buộc)</span></span><div class="srch">${icon('user')}<input id="qcu" placeholder="Tìm khách theo tên, SĐT – để trống = khách lẻ"></div><div id="qcus" class="small mt"></div></label>
      <h3 class="mt">1. Hàng khách trả</h3><div class="srch">${icon('search')}<input id="qrq" placeholder="Tìm hàng trả theo tên, mã, mã vạch"></div><div id="qrl"></div>
      ${can('ban') ? `<h3 class="mt">2. Hàng đổi <span class="mute small">(khách lấy hàng mới – không bắt buộc)</span></h3><div class="srch">${icon('search')}<input id="qxq" placeholder="Tìm hàng đổi theo tên, mã, mã vạch"></div><div id="qxl"></div>` : ''}
    </div><div class="qrside">
      <div class="totals"><div><span>Tiền hàng trả</span><b id="qrt">0</b></div><div id="qxr" hidden><span>Tiền hàng đổi</span><b id="qxt">0</b></div></div>
      <div class="netbox" id="qnet"><span id="qnl">Cần trả lại khách</span><b id="qnv">0</b></div>
      <div id="qref" hidden><label class="f"><span>Tiền trả khách</span><input class="money" id="qrf" placeholder="Để trống = trả đủ"></label><p class="mute small">Phần không trả tiền sẽ trừ vào công nợ của khách.</p></div>
      <label class="f"><span>Phương thức</span>${methodSel('qrm')}</label><label class="f"><span>Ghi chú</span><input id="qrn"></label><p class="err" id="qerr"></p>
      <div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="qok">Trả hàng</button></div></div></div>`, { wide: true });
  const sumOf = L => L.reduce((s, x) => s + Math.round(x.price * x.qty), 0);
  const upd = () => {
    const r = sumOf(RET), x = sumOf(NEW), net = x - r, xchg = NEW.length > 0;
    $('#qrt', sh).textContent = money(r); $('#qxt', sh).textContent = money(x); $('#qxr', sh).hidden = !xchg;
    const pay = xchg && net > 0, box = $('#qnet', sh);
    box.className = 'netbox ' + (pay ? 'pay' : 'refund');
    $('#qnl', sh).textContent = pay ? 'Khách cần trả thêm' : (xchg && net === 0 ? 'Không chênh lệch' : 'Cần trả lại khách');
    $('#qnv', sh).textContent = money(Math.abs(xchg ? net : r));
    $('#qref', sh).hidden = !(cust && !xchg);
    $('#qok', sh).textContent = xchg ? (pay ? `Đổi hàng – thu thêm ${money(net)}` : 'Đổi hàng') : 'Trả hàng';
  };
  const drawList = (L, boxId) => {
    const el = $('#' + boxId, sh); if (!el) return;
    el.innerHTML = L.length ? `<div class="tw"><table class="dt"><thead><tr><th>Hàng hóa</th><th class="n">SL</th><th class="n">${boxId === 'qrl' ? 'Giá trả' : 'Giá bán'}</th><th class="n">Thành tiền</th><th></th></tr></thead><tbody>${L.map((n, k) => `<tr><td>${esc(n.p.name)}<div class="mute small">${esc(n.p.code)}</div></td>
      <td class="n"><input class="sm qs qq" data-k="${k}" value="${qtyF(n.qty)}" inputmode="decimal"></td><td class="n"><input class="sm money qp" data-k="${k}" value="${money(n.price)}"></td><td class="n"><b>${money(Math.round(n.price * n.qty))}</b></td><td><button class="cx" data-k="${k}">×</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="mute small">Chưa có hàng.</p>';
    moneyInputs(el); qtyArrows(el);
    $$('.qq', el).forEach(i => i.onchange = () => { const v = parseQty(i.value); if (v > 0) L[+i.dataset.k].qty = v; else L.splice(+i.dataset.k, 1); drawList(L, boxId); });
    $$('.qp', el).forEach(i => i.onchange = () => { L[+i.dataset.k].price = parseMoney(i.value); drawList(L, boxId); });
    $$('.cx', el).forEach(b => b.onclick = () => { L.splice(+b.dataset.k, 1); drawList(L, boxId); });
    upd();
  };
  const prods = () => S.products.filter(p => p.active && p.kind !== 'combo' && !p.track_serial);
  const addTo = (L, boxId) => p => { const e = L.find(n => n.p.id === p.id); if (e) e.qty++; else L.push({ p, qty: 1, price: p.price }); drawList(L, boxId); };
  picker($('#qrq', sh), { list: prods, text: p => p.name, keys: p => p.code + ' ' + (p.barcode || ''), sub: p => `${esc(p.code)} · ${money(p.price)}`, onPick: p => { $('#qrq', sh).value = ''; addTo(RET, 'qrl')(p); } });
  const xq = $('#qxq', sh); if (xq) picker(xq, { list: () => prods().filter(p => p.sell_direct !== false), text: p => p.name, keys: p => p.code + ' ' + (p.barcode || ''), sub: p => `${esc(p.code)} · ${money(p.price)} · tồn ${qtyF(p.stock)}`, onPick: p => { xq.value = ''; addTo(NEW, 'qxl')(p); } });
  const drawCust = () => { $('#qcus', sh).innerHTML = cust ? `Khách: <b>${esc(cust.name)}</b> ${esc(cust.phone || '')}${cust.debt ? ` · đang nợ <span class="red">${money(cust.debt)}</span>` : ''} <a href="#" id="qcx">bỏ chọn</a>` : '<span class="mute">Khách lẻ</span>'; const x = $('#qcx', sh); if (x) x.onclick = e => { e.preventDefault(); cust = null; drawCust(); upd(); }; };
  picker($('#qcu', sh), { list: () => S.customers, text: c => c.name, keys: c => (c.phone || '') + ' ' + (c.code || ''), sub: c => esc([c.code, c.phone].filter(Boolean).join(' · ')), onPick: c => { cust = c; $('#qcu', sh).value = ''; drawCust(); upd(); } });
  drawCust(); drawList(RET, 'qrl'); drawList(NEW, 'qxl');
  $('#qok', sh).onclick = async e => {
    if (!RET.length) { $('#qerr', sh).textContent = 'Chọn hàng khách trả'; return; }
    busy(e.target, true);
    const rf = $('#qrf', sh), p = { customer_id: cust ? cust.id : null, items: RET.map(n => ({ product_id: n.p.id, qty: n.qty, price: n.price })), method: $('#qrm', sh).value, note: $('#qrn', sh).value,
      refund: cust && !NEW.length && rf.value.trim() !== '' ? parseMoney(rf.value) : null, ...(NEW.length ? { sale: { items: NEW.map(n => ({ product_id: n.p.id, qty: n.qty, price: n.price })) } } : {}) };
    try {
      const r = await rpc('bh_quick_return', { p });
      closeModal();
      toast(NEW.length ? `Đã đổi hàng: trả ${r.return.code}, hóa đơn mới ${r.sale.code} – ${r.net >= 0 ? 'khách trả thêm ' + money(r.net) : 'trả lại khách ' + money(-r.net)}` : `Đã tạo phiếu trả ${r.code} – trả khách ${money(r.refund)}`, 6000);
      loadProducts(); loadCustomers(); after && after();
    } catch (er) { $('#qerr', sh).textContent = er.message; busy(e.target, false); }
  };
}
function pickInvoiceToReturn(after) {
  const sh = openModal(`${modalHead('Chọn hóa đơn trả hàng')}<div class="srch">${icon('search')}<input id="iq" placeholder="Nhập mã hóa đơn hoặc tên khách"></div><div id="ilist" class="mt"></div>`, { wide: true });
  let t;
  const go = async () => {
    const v = $('#iq', sh).value.trim(); if (!v) { $('#ilist', sh).innerHTML = ''; return; }
    const rows = ok(await sb.from('bh_invoices').select('*').eq('status', 'done').or(`code.ilike.%${v.replace(/[,()%]/g, '')}%,customer_name.ilike.%${v.replace(/[,()%]/g, '')}%`).order('created_at', { ascending: false }).limit(30));
    const tb = table(rows, [{ t: 'Mã hóa đơn', r: r => `<b>${esc(r.code)}</b>` }, { t: 'Thời gian', r: r => dt(r.created_at) }, { t: 'Khách hàng', r: r => esc(r.customer_name) }, { t: 'Tổng', n: 1, r: r => money(r.total) }], { empty: 'Không tìm thấy hóa đơn', onRow: async r => { closeModal(); const items = ok(await sb.from('bh_invoice_items').select('*').eq('invoice_id', r.id).order('id')); returnForm(r, items, after); } });
    $('#ilist', sh).innerHTML = tb.html; tb.bind($('#ilist', sh));
  };
  $('#iq', sh).oninput = () => { clearTimeout(t); t = setTimeout(go, 300); };
}

// ======================= ĐẶT HÀNG =======================
const DH = {};
export async function pageOrders(m) {
  await ensure('c');
  const ships = ok(await sb.from('bh_shippers').select('*').order('name'));
  listPage(m, { branch: true,
    title: 'Đặt hàng', key: 'dathang', state: DH, placeholder: 'Theo mã phiếu đặt',
    filters: [{ ...TIME_FILTER, def: 'month' }, { k: 'st', t: 'Trạng thái', type: 'tags', def: ['tam', 'xac_nhan', 'hoan_thanh'], options: Object.entries(OST).map(([k, v]) => [k, v[0]]) },
      { k: 'src', t: 'Nguồn đơn', type: 'pills', def: '', options: [['', 'Tất cả'], ['pos', 'Tại cửa hàng'], ['online', 'Website']] },
      { k: 'sh', t: 'Đối tác giao hàng', type: 'select', def: '', options: [['', 'Chọn đối tác giao hàng'], ...ships.map(x => [String(x.id), x.name])] },
      { k: 'area', t: 'Khu vực giao hàng', type: 'text', def: '', placeholder: 'Tỉnh/TP – Quận/Huyện' },
      { k: 'method', t: 'Phương thức thanh toán', type: 'select', def: '', options: [['', 'Chọn phương thức thanh toán'], ...Object.entries(METHODS)] },
      { k: 'staff', t: 'Người tạo', type: 'select', def: '', options: [['', 'Chọn người tạo'], ['online', 'Khách đặt online'], ...S.staff.map(x => [x.username, x.name])] }],
    actions: `<button class="btn ol" id="onew">+ Đặt hàng</button><button class="btn ol" id="omerge">${icon('copy')} Gộp đơn</button><button class="btn ol" id="ox">${icon('download')} Xuất file</button>`,
    load: async st => ok(await sb.from('bh_orders').select('*').gte('created_at', startOf(st.from)).lt('created_at', endOf(st.to)).order('created_at', { ascending: false }).limit(3000)),
    keys: r => [r.code, r.note],
    filter: (rows, st) => rows.filter(r => st.st.includes(r.status) && (!st.src || r.source === st.src) && (!st.sh || String((r.delivery || {}).shipper_id || '') === st.sh)
      && (!st.area || match(st.area, (r.delivery || {}).address || '')) && (!st.method || r.method === st.method) && (!st.staff || r.staff === st.staff)),
    bulk: [{ t: 'Gộp đơn', fn: (rows, a) => mergeOrders(rows, a.reload) }],
    cols: () => [{ t: 'Mã đặt hàng', r: r => esc(r.code) + (r.source === 'online' ? ' <span class="bdg blue">Web</span>' : '') }, { t: 'Thời gian', r: r => dt(r.created_at) }, { t: 'Mã KH', r: r => esc(custCode(r.customer_id)) }, { t: 'Khách hàng', r: r => esc(r.customer_name) }, { t: 'Điện thoại', hide: 1, r: r => esc(r.customer_phone || (r.delivery || {}).phone || '') }, { t: 'Địa chỉ giao', hide: 1, r: r => esc((r.delivery || {}).address || '') }, { t: 'Ghi chú', hide: 1, r: r => esc(r.note || '') },
      { t: 'Khách cần trả', n: 1, r: r => money(r.total) }, { t: 'Khách đã trả', n: 1, r: r => money(r.deposit) }, { t: 'Còn phải thu', n: 1, r: r => ['tam', 'xac_nhan'].includes(r.status) && r.total > r.deposit ? `<span class="amber">${money(r.total - r.deposit)}</span>` : '' }, { t: 'Trạng thái', r: r => badge(OST[r.status][0], OST[r.status][1]) }],
    foot: l => ['', '', '', '', '', '', '', money(sumBy(l, r => r.total)), money(sumBy(l, r => r.deposit)), money(sumBy(l.filter(r => ['tam', 'xac_nhan'].includes(r.status)), r => Math.max(0, r.total - r.deposit))), ''],
    empty: 'Không tìm thấy giao dịch nào phù hợp trong thời gian này.',
    detail: (o, box, reload) => orderDetail(o, box, reload),
    bind: (root, api) => {
      $('#onew', root).onclick = () => { loadToPOS({ asOrder: true }); location.hash = '#/banhang'; };
      $('#omerge', root).onclick = () => { const r = api.selected(); if (r.length < 2) return toast('Đánh dấu ô chọn ở ít nhất 2 phiếu đặt hàng cùng khách để gộp', true); mergeOrders(r, api.reload); };
      $('#ox', root).onclick = () => exportXlsx('dat-hang', api.list().map(r => ({ 'Mã đặt hàng': r.code, 'Thời gian': dt(r.created_at), 'Khách hàng': r.customer_name, 'Điện thoại': r.customer_phone, 'Khách cần trả': r.total, 'Khách đã trả': r.deposit, 'Trạng thái': OST[r.status][0], 'Nguồn': r.source === 'online' ? 'Website' : 'Tại cửa hàng', 'Ghi chú': r.note })));
    }
  });
}
async function mergeOrders(rows, after) {
  if (rows.length < 2) return toast('Chọn ít nhất 2 phiếu đặt hàng', true);
  if (!await confirmBox(`Gộp <b>${rows.length}</b> phiếu đặt hàng (${rows.map(r => esc(r.code)).join(', ')}) thành 1 phiếu mới?`, 'Gộp đơn', false)) return;
  try { const r = await rpc('bh_order_merge', { p_ids: rows.map(x => x.id) }); toast('Đã gộp thành ' + r.code); after(); } catch (e) { fail(e); }
}
export const printOrder = (o, items) => printDoc({ title: 'PHIẾU ĐẶT HÀNG', code: o.code, date: o.created_at,
  meta: [['Khách hàng', esc(o.customer_name || 'Khách lẻ')], (o.customer_phone || (o.delivery || {}).phone) ? ['Điện thoại', esc(o.customer_phone || o.delivery.phone)] : null, (o.delivery || {}).address ? ['Giao đến', esc([o.delivery.receiver, o.delivery.address].filter(Boolean).join(' – '))] : null, ['Người tạo', esc(nameOf(o.staff))]].filter(Boolean),
  cols: [{ t: 'Mã hàng', r: i => esc(i.code || '') }, { t: 'Tên hàng', r: i => esc(i.name) }, { t: 'ĐVT', r: i => esc(i.unit || '') }, { t: 'SL', n: 1, r: i => qtyF(i.qty) }, { t: 'Đơn giá', n: 1, r: i => money(i.price - (i.discount || 0)) }, { t: 'Thành tiền', n: 1, r: i => money(Math.round((i.price - (i.discount || 0)) * i.qty)) }], items,
  totals: [['Tổng tiền hàng', money(o.subtotal)], o.discount ? ['Giảm giá', money(o.discount)] : null, o.ship_fee ? ['Phí giao hàng', money(o.ship_fee)] : null, ['Khách cần trả', money(o.total), 1], ['Đã đặt cọc', money(o.deposit)], ['Còn phải thu', money(Math.max(0, o.total - o.deposit)), 1]].filter(Boolean), note: o.note, signs: ['Khách hàng', 'Người lập phiếu'] });
export async function orderDetail(o, box, after) {
  if (!box) box = modalBox('Phiếu đặt hàng');
  const items = ok(await sb.from('bh_order_items').select('*').eq('order_id', o.id).order('id'));
  const open = ['tam', 'xac_nhan'].includes(o.status), dl = o.delivery, rest = Math.max(0, o.total - o.deposit);
  await detailTabs(box, {
    title: `${esc(o.code)} ${badge(OST[o.status][0], OST[o.status][1])}${o.source === 'online' ? ' <span class="bdg blue">Web</span>' : ''}`,
    tabs: [['info', 'Thông tin', el => {
      el.innerHTML = kvGrid([['Mã đặt hàng', esc(o.code)], ['Thời gian', dt(o.created_at)], ['Khách hàng', esc(o.customer_name)], (o.customer_phone || (dl || {}).phone) && ['Điện thoại', esc(o.customer_phone || dl.phone)], ['Người tạo', esc(nameOf(o.staff))], o.invoice_code && ['Hóa đơn', esc(o.invoice_code)], dl && ['Giao đến', esc([dl.receiver, dl.phone, dl.address].filter(Boolean).join(' – '))], ['Ghi chú', esc(o.note || '—')]])
        + table(items, [{ t: 'Mã hàng', r: i => esc(i.code || '') }, { t: 'Tên hàng', k: 'name' }, { t: 'Số lượng', n: 1, r: i => qtyF(i.qty) }, { t: 'Đơn giá', n: 1, r: i => money(i.price) }, { t: 'Giảm giá', n: 1, r: i => money(i.discount) }, { t: 'Thành tiền', n: 1, r: i => money((i.price - i.discount) * i.qty) }]).html
        + `<div class="totals"><div><span>Tổng tiền hàng</span><b>${money(o.subtotal)}</b></div><div><span>Giảm giá</span><b>${money(o.discount)}</b></div>${o.ship_fee ? `<div><span>Phí giao hàng</span><b>${money(o.ship_fee)}</b></div>` : ''}<div class="big"><span>Khách cần trả</span><b>${money(o.total)}</b></div><div><span>Khách đã trả (cọc)</span><b>${money(o.deposit)}</b></div>${open && rest ? `<div><span>Còn phải thu</span><b class="amber">${money(rest)}</b></div>` : ''}</div>`;
    }], ['pay', 'Lịch sử thanh toán', async el => {
      const l = ok(await sb.from('bh_cash').select('*').eq('ref', o.code).order('created_at'));
      el.innerHTML = table(l, [{ t: 'Mã phiếu', r: c => `<b>${esc(c.code)}</b>` }, { t: 'Thời gian', r: c => dt(c.created_at) }, { t: 'Loại', r: c => esc(c.category) }, { t: 'Người tạo', r: c => esc(nameOf(c.staff)) }, { t: 'Phương thức', r: c => esc(methodName(c.method)) }, { t: 'Trạng thái', r: c => stBadge(c.status === 'cancelled' ? 'cancelled' : 'done') }, { t: 'Giá trị', n: 1, r: c => `<span class="${c.kind === 'thu' ? 'green' : 'red'}">${c.kind === 'thu' ? '' : '-'}${money(c.amount)}</span>` }], { empty: 'Khách chưa đặt cọc' }).html;
    }]],
    actions: `<button class="btn" data-a="pr">${icon('print')} In</button><button class="btn" data-a="cp">Sao chép</button>` + (open ? `${rest > 0 ? '<button class="btn" data-a="pay">Thu thêm cọc</button>' : ''}<button class="btn danger ghost" data-a="huy">Hủy</button>${o.status === 'tam' ? '<button class="btn" data-a="xn">Xác nhận</button>' : ''}<button class="btn" data-a="edit">Sửa</button><button class="btn pri" data-a="inv">Tạo hóa đơn</button>` : ''),
    bind: el => {
      const b = a => $(`.dact [data-a=${a}]`, el);
      b('pr').onclick = () => printOrder(o, items);
      b('cp').onclick = () => { closeIfModal(el); loadToPOS({ order: o, items, asOrder: true, copy: true }); location.hash = '#/banhang'; };
      if (!open) return;
      const pb = b('pay'); if (pb) pb.onclick = () => {
        const sh = openModal(`${modalHead('Thu thêm tiền cọc', esc(o.code) + ' · ' + esc(o.customer_name))}<div class="sumrow"><span>Khách cần trả</span><b>${money(o.total)}</b></div><div class="sumrow"><span>Đã đặt cọc</span><b>${money(o.deposit)}</b></div><div class="sumrow big"><span>Còn phải thu</span><b class="amber">${money(rest)}</b></div>
          <label class="f"><span>Số tiền thu</span><input class="money" id="opa" value="${money(rest)}" inputmode="numeric"></label><label class="f"><span>Phương thức</span>${methodSel('opm', 'tien_mat')}</label><label class="f"><span>Ghi chú</span><input id="opn"></label><p class="err" id="operr"></p>
          <div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="opok">Tạo phiếu thu</button></div>`);
        moneyInputs(sh);
        $('#opok', sh).onclick = async e => { busy(e.target, true); try { const x = await rpc('bh_order_pay', { p: { id: o.id, amount: parseMoney($('#opa', sh).value), method: $('#opm', sh).value, note: $('#opn', sh).value } }); closeModal(); toast('Đã tạo phiếu thu ' + x.code); closeIfModal(el); after && after(); } catch (er) { $('#operr', sh).textContent = er.message; busy(e.target, false); } };
      };
      b('huy').onclick = async () => { if (!await confirmBox(`Hủy phiếu đặt <b>${esc(o.code)}</b>?${o.deposit ? ` Tiền cọc ${money(o.deposit)} sẽ được lập phiếu chi trả lại khách.` : ''}`, 'Hủy phiếu')) return; try { await rpc('bh_order_status', { p_id: o.id, p_status: 'huy' }); toast('Đã hủy ' + o.code); closeIfModal(el); after && after(); } catch (e) { fail(e); } };
      const x = b('xn'); if (x) x.onclick = async () => { try { await rpc('bh_order_status', { p_id: o.id, p_status: 'xac_nhan' }); toast('Đã xác nhận'); closeIfModal(el); after && after(); } catch (e) { fail(e); } };
      const go = asOrder => { closeIfModal(el); loadToPOS({ order: o, items, asOrder }); location.hash = '#/banhang'; };
      b('edit').onclick = () => go(true); b('inv').onclick = () => go(false);
    }
  });
}

// In nhãn giao hàng (khổ in hóa đơn): người nhận, điện thoại, địa chỉ, tiền thu hộ, hàng trong đơn
export async function printShipLabels(rows) {
  if (!rows.length) return toast('Chọn vận đơn để in nhãn', true);
  let items = [];
  try { const ids = rows.map(r => r.id); for (let i = 0; i < ids.length; i += 200) items.push(...ok(await sb.from('bh_invoice_items').select('invoice_id,name,qty,unit').in('invoice_id', ids.slice(i, i + 200)))); } catch (e) { items = []; }
  const sh = S.shop || {};
  const one = r => { const d = r.delivery || {}, its = items.filter(i => i.invoice_id === r.id);
    return `<div style="page-break-after:always;padding:2mm 0"><div class="c b">${esc(sh.name || '')}</div><div class="c s">${esc(sh.phone || '')}${sh.address ? ' · ' + esc(sh.address) : ''}</div><div class="line"></div>
      <div class="s">Mã vận đơn: <b>${esc(r.code)}</b> · ${dt(r.created_at)}</div><div style="margin:4px 0"><div>Người nhận: <b>${esc(d.receiver || r.customer_name || '')}</b></div><div>Điện thoại: <b>${esc(d.phone || '')}</b></div><div>Địa chỉ: ${esc(d.address || '')}</div></div>
      ${its.length ? `<div class="line"></div><table>${its.map(i => `<tr><td>${esc(i.name)}</td><td class="r">${qtyF(i.qty)}${i.unit ? ' ' + esc(i.unit) : ''}</td></tr>`).join('')}</table>` : ''}
      <div class="line"></div><div class="c b big">THU HỘ: ${money(r.cod || 0)} đ</div>${d.note ? `<div class="s">Ghi chú: ${esc(d.note)}</div>` : ''}${r.note ? `<div class="s">${esc(r.note)}</div>` : ''}</div>`; };
  printHtml(rows.map(one).join(''), { size: S.shop.paper || '80mm' });
}
// ======================= VẬN ĐƠN =======================
const VD = {};
export async function pageDeliveries(m) {
  await ensure('c');
  const ships = ok(await sb.from('bh_shippers').select('*').order('name'));
  listPage(m, { branch: true,
    title: 'Vận đơn', key: 'vandon', state: VD, placeholder: 'Theo mã vận đơn, người nhận, số điện thoại',
    filters: [{ k: 'st', t: 'Trạng thái giao hàng', type: 'tags', def: ['cho_lay', 'dang_giao', 'thanh_cong'], placeholder: 'Chọn trạng thái', options: Object.entries(DST).map(([k, v]) => [k, v[0]]) },
      { k: 'sh', t: 'Đối tác giao hàng', type: 'select', def: '', options: [['', 'Chọn đối tác giao hàng'], ['0', 'Tự giao'], ...ships.map(s => [String(s.id), s.name])] },
      { ...TIME_FILTER, t: 'Thời gian tạo', def: 'month' }, { k: 'done', t: 'Thời gian hoàn thành', type: 'time', def: 'all' },
      { k: 'area', t: 'Khu vực giao hàng', type: 'text', def: '', placeholder: 'Tỉnh/TP – Quận/Huyện' },
      { k: 'cod', t: 'Thu hộ tiền (COD)', type: 'pills', def: '', options: [['', 'Tất cả'], ['co', 'Có'], ['khong', 'Không']] }],
    actions: `<button class="btn ol" id="vx">${icon('download')} Xuất file</button>`,
    load: async st => ok(await sb.from('bh_invoices').select('*').not('delivery', 'is', null).gte('created_at', startOf(st.from)).lt('created_at', endOf(st.to)).order('created_at', { ascending: false }).limit(3000)),
    keys: r => [r.code, r.customer_name, (r.delivery || {}).receiver, (r.delivery || {}).phone],
    filter: (rows, st) => rows.filter(r => st.st.includes(r.delivery_status) && (!st.sh || String(r.shipper_id || 0) === st.sh) && (st.cod !== 'co' || r.cod > 0) && (st.cod !== 'khong' || !r.cod)
      && (!st.area || match(st.area, (r.delivery || {}).address || '')) && (st.done.rk === 'all' && !st.done.custom || (r.delivery_status === 'thanh_cong' && inTime(r.delivery_at, st.done)))),
    cols: () => [{ t: 'Mã vận đơn', r: r => esc(r.code) }, { t: 'Mã KH', r: r => esc(custCode(r.customer_id)) }, { t: 'Khách hàng', r: r => esc((r.delivery || {}).receiver || r.customer_name) + `<div class="mute small">${esc((r.delivery || {}).phone || '')}</div>` }, { t: 'Đối tác giao hàng', r: r => esc((ships.find(s => s.id === r.shipper_id) || {}).name || 'Tự giao') },
      { t: 'Phí giao', n: 1, hide: 1, r: r => money(r.ship_fee) }, { t: 'Thu hộ (COD)', n: 1, r: r => money(r.cod) + (r.cod && r.cod_collected ? '<div class="green small">đã nhận</div>' : '') }, { t: 'Trạng thái giao', r: r => badge(...(DST[r.delivery_status] || ['—', ''])) }, { t: 'Thời gian giao hàng', r: r => r.delivery_at ? dt(r.delivery_at) : '---' }],
    empty: 'Không tìm thấy vận đơn nào phù hợp trong thời gian này.',
    bulk: [{ t: 'In nhãn giao hàng', fn: rows => printShipLabels(rows) }],
    detail: (r, box, reload) => deliveryDetail(r, box, reload, ships),
    bind: (root, api) => { $('#vx', root).onclick = () => exportXlsx('van-don', api.list().map(r => ({ 'Mã vận đơn': r.code, 'Thời gian tạo': dt(r.created_at), 'Người nhận': (r.delivery || {}).receiver || r.customer_name, 'Điện thoại': (r.delivery || {}).phone, 'Địa chỉ': (r.delivery || {}).address, 'Đối tác': (ships.find(s => s.id === r.shipper_id) || {}).name || 'Tự giao', 'Phí giao': r.ship_fee, 'Thu hộ': r.cod, 'Trạng thái': (DST[r.delivery_status] || [''])[0] }))); }
  });
}
function deliveryDetail(r, box, reload, ships) {
  const d = r.delivery || {}, live = r.status === 'done';
  box.innerHTML = `<div class="dtitle">${esc(r.code)} ${badge(...(DST[r.delivery_status] || ['—', '']))}</div>${kvGrid([['Người nhận', esc(d.receiver || r.customer_name)], ['Điện thoại', esc(d.phone || '—')], ['Địa chỉ', esc(d.address || '—')], ['Đối tác giao', esc((ships.find(s => s.id === r.shipper_id) || {}).name || 'Tự giao')], ['Phí giao hàng', money(r.ship_fee)], ['Tổng hóa đơn', money(r.total)], ['Thu hộ (COD)', money(r.cod) + (r.cod_collected ? ' – đã nhận' : '')], ['Ghi chú giao', esc(d.note || '—')]])}
    <div class="dact">${live && r.delivery_status === 'cho_lay' ? '<button class="btn ol" data-s="dang_giao">Đang giao</button>' : ''}${live && ['cho_lay', 'dang_giao'].includes(r.delivery_status) ? '<button class="btn ol" data-s="thanh_cong">Giao thành công</button><button class="btn danger ghost" data-s="chuyen_hoan">Chuyển hoàn</button>' : ''}
    ${live && r.cod > 0 && !r.cod_collected && can('quy') ? '<button class="btn pri" id="vcod">Đã nhận tiền thu hộ</button>' : ''}<button class="btn ol" id="vlbl">${icon('print')} In nhãn giao hàng</button><button class="btn ol" id="vinv">Xem hóa đơn</button></div>`;
  $$('[data-s]', box).forEach(b => b.onclick = async () => {
    if (b.dataset.s === 'chuyen_hoan' && !await confirmBox('Chuyển hoàn: hóa đơn sẽ bị hủy, hàng được cộng lại vào kho.', 'Chuyển hoàn')) return;
    try { await rpc('bh_delivery_status', { p_id: r.id, p_status: b.dataset.s }); toast('Đã cập nhật'); if (b.dataset.s === 'chuyen_hoan') loadProducts(); reload(); } catch (e) { fail(e); }
  });
  const c = $('#vcod', box); if (c) c.onclick = () => {
    const sh = openModal(`${modalHead('Nhận tiền thu hộ', esc(r.code) + ' · ' + money(r.cod))}<label class="f"><span>Nhận bằng</span>${methodSel('cm', 'chuyen_khoan')}</label><div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="cok">Xác nhận</button></div>`);
    $('#cok', sh).onclick = async () => { try { const x = await rpc('bh_cod_collect', { p_id: r.id, p_method: $('#cm', sh).value }); closeModal(); toast('Đã lập phiếu thu ' + x.code); reload(); } catch (e) { fail(e); } };
  };
  $('#vinv', box).onclick = () => invoiceDetail(r.id, null, reload);
  $('#vlbl', box).onclick = () => printShipLabels([r]);
}
// ======================= QUẢN LÝ GIAO HÀNG =======================
export async function pageDeliveryBoard(m) {
  m.innerHTML = `<div class="page"><div class="phead"><h1>Quản lý giao hàng</h1><div class="pact"><a class="btn ol" href="#/vandon">Xem tất cả vận đơn</a><a class="btn ol" href="#/doitacgiaohang">Đối tác giao hàng</a></div></div><div id="qgh"><div class="center"><div class="spin"></div></div></div></div>`;
  const [rows, ships] = await Promise.all([sb.from('bh_invoices').select('*').not('delivery', 'is', null).gte('created_at', new Date(Date.now() - 90 * 864e5).toISOString()).order('created_at', { ascending: false }).limit(3000).then(ok), sb.from('bh_shippers').select('*').order('name').then(ok)]);
  const live = rows.filter(r => r.status === 'done' || r.delivery_status === 'chuyen_hoan');
  const cnt = k => live.filter(r => r.delivery_status === k).length;
  const codWait = live.filter(r => r.status === 'done' && r.cod > 0 && !r.cod_collected);
  const board = ['cho_lay', 'dang_giao'];
  $('#qgh').innerHTML = `<div class="kpis">${Object.entries(DST).filter(([k]) => k !== 'da_huy').map(([k, [l]]) => `<a class="kpi" href="#/vandon"><span>${l}</span><b>${cnt(k)}</b></a>`).join('')}<div class="kpi main"><span>Tiền thu hộ chưa nhận</span><b>${money(sumBy(codWait, r => r.cod))}</b><small>${codWait.length} vận đơn</small></div></div>
    <div class="grid2">${board.map(k => `<div class="card flush"><div class="chead pad"><h2>${DST[k][0]} (${cnt(k)})</h2></div><div class="qlist" data-k="${k}">${live.filter(r => r.delivery_status === k).slice(0, 50).map(r => `<div class="qrow"><div class="grow"><b>${esc(r.code)}</b> · ${esc((r.delivery || {}).receiver || r.customer_name)} <span class="mute small">${esc((r.delivery || {}).phone || '')}</span><div class="mute small">${esc((r.delivery || {}).address || '')} · ${esc((ships.find(s => s.id === r.shipper_id) || {}).name || 'Tự giao')} · COD ${money(r.cod)}</div></div>
      ${k === 'cho_lay' ? `<button class="btn sm ol" data-id="${r.id}" data-s="dang_giao">Đang giao</button>` : ''}<button class="btn sm pri" data-id="${r.id}" data-s="thanh_cong">Đã giao</button></div>`).join('') || '<p class="mute pad">Không có vận đơn.</p>'}</div></div>`).join('')}
    <div class="card flush span2"><div class="chead pad"><h2>Thu hộ theo đối tác</h2></div>${table(ships.filter(s => s.debt > 0), [{ t: 'Đối tác', r: s => esc(s.name) }, { t: 'Điện thoại', k: 'phone' }, { t: 'Đang giữ tiền thu hộ', n: 1, r: s => `<b class="amber">${money(s.debt)}</b>` }], { empty: 'Không có đối tác nào đang giữ tiền thu hộ' }).html}</div></div>`;
  $$('[data-s]', m).forEach(b => b.onclick = async () => { try { await rpc('bh_delivery_status', { p_id: +b.dataset.id, p_status: b.dataset.s }); toast('Đã cập nhật'); pageDeliveryBoard(m); } catch (e) { fail(e); } });
}

// ======================= NHẬP HÀNG =======================
const NH = {};
const PST = { draft: ['Phiếu tạm', 'amber'], done: ['Đã nhập hàng', 'green'], cancelled: ['Đã hủy', 'red'] };
const pBadge = s => badge(...(PST[s] || PST.done));
const draftRowP = d => ({ id: 'd' + d.id, draft: d, code: d.code, created_at: d.updated_at, staff: d.staff, branch_id: d.branch_id, supplier_id: (d.data || {}).sup || null, supplier_name: (d.summary || {}).supplier_name || '', subtotal: (d.summary || {}).total || 0, discount: 0, total: (d.summary || {}).total || 0, paid: 0, status: 'draft', note: (d.data || {}).note || '' });
export async function pagePurchases(m, qs) {
  if (!can('nhap')) return noPerm(m);
  if (qs.get('new') || qs.get('draft')) return purchaseEditor(m, qs.get('draft'));
  await ensure('s');
  listPage(m, { branch: true,
    title: 'Nhập hàng', state: NH, placeholder: 'Theo mã phiếu nhập, nhà cung cấp, ghi chú',
    filters: [{ ...TIME_FILTER, def: 'month' }, { k: 'st', t: 'Trạng thái', type: 'checks', def: ['draft', 'done'], server: false, options: [['draft', 'Phiếu tạm'], ['done', 'Đã nhập hàng'], ['cancelled', 'Đã hủy']] },
      { k: 'sup', t: 'Nhà cung cấp', type: 'select', def: '', server: false, options: [['', 'Tất cả'], ...S.suppliers.map(x => [String(x.id), x.name])] },
      { k: 'owe', t: 'Công nợ', type: 'pills', def: '', server: false, options: [['', 'Tất cả'], ['1', 'Còn nợ NCC'], ['0', 'Đã trả đủ']] },
      { k: 'staff', t: 'Người nhập', type: 'select', def: '', server: false, options: staffOpts() }],
    actions: `<a class="btn pri" href="#/nhaphang?new=1">+ Nhập hàng</a><button class="btn ol" id="nx">${icon('download')} Xuất file</button>`,
    load: async st => {
      const [a, d] = await Promise.all([sb.from('bh_purchases').select('*').gte('created_at', startOf(st.from)).lt('created_at', endOf(st.to)).order('created_at', { ascending: false }).limit(3000).then(ok), sb.from('bh_drafts').select('*').eq('kind', 'nhap').order('updated_at', { ascending: false }).limit(300).then(ok)]);
      return [...d.map(draftRowP), ...a];
    },
    keys: r => [r.code, r.supplier_name, r.note],
    filter: (rows, st) => rows.filter(r => st.st.includes(r.status) && (!st.staff || r.staff === st.staff) && (!st.sup || String(r.supplier_id) === st.sup) && (st.owe === '' || st.owe == null || r.status === 'draft' || (st.owe === '1') === (r.total > r.paid))),
    cols: () => [{ t: 'Mã nhập hàng', r: r => `<b>${esc(r.code)}</b>` }, { t: 'Thời gian', r: r => dt(r.created_at) }, { t: 'Nhà cung cấp', r: r => esc(r.supplier_name) }, { t: 'Cần trả NCC', n: 1, r: r => money(r.total) }, { t: 'Đã trả NCC', n: 1, r: r => r.status === 'draft' ? '' : money(r.paid) }, { t: 'Còn nợ', n: 1, r: r => r.status === 'done' && r.total > r.paid ? `<span class="red">${money(r.total - r.paid)}</span>` : '' }, { t: 'Người nhập', hide: 1, r: r => esc(nameOf(r.staff)) }, { t: 'Ghi chú', hide: 1, r: r => esc(r.note || '') }, { t: 'Trạng thái', r: r => pBadge(r.status) }],
    foot: l => { const d = l.filter(r => r.status === 'done'); return ['', '', '', money(sumBy(d, r => r.total)), money(sumBy(d, r => r.paid)), money(sumBy(d, r => r.total - r.paid)), '', '', '']; },
    empty: 'Chưa có phiếu nhập hàng',
    detail: (r, box, reload) => r.status === 'draft' ? purchaseDraftDetail(r, box, reload) : purchaseDetail(r, box, reload),
    bind: (root, api) => { $('#nx', root).onclick = () => exportXlsx('nhap-hang', api.list().map(r => ({ 'Mã nhập hàng': r.code, 'Thời gian': dt(r.created_at), 'Nhà cung cấp': r.supplier_name, 'Tổng tiền hàng': r.subtotal, 'Giảm giá': r.discount, 'Cần trả NCC': r.total, 'Đã trả NCC': r.paid, 'Còn nợ': r.status === 'done' ? r.total - r.paid : 0, 'Người nhập': nameOf(r.staff), 'Ghi chú': r.note || '', 'Trạng thái': PST[r.status][0] }))); }
  });
}
// Phiếu tạm: xem hàng, Mở phiếu để nhập tiếp, Xóa
async function purchaseDraftDetail(r, box, after) {
  await ensure('p');
  const d = r.draft, items = (d.data.items || []).map(i => ({ ...i, p: S.products.find(x => x.id === i.product_id) || { name: '(hàng đã xóa)', code: '' } }));
  box.innerHTML = `<div class="dtitle">${esc(r.code)} ${pBadge('draft')}</div>${kvGrid([['Mã nhập hàng', esc(r.code)], ['Cập nhật', dt(d.updated_at)], ['Nhà cung cấp', esc(r.supplier_name || '—')], ['Người tạo', esc(nameOf(d.staff))], ['Ghi chú', esc(r.note || '—')]])}
    ${table(items, [{ t: 'Mã hàng', r: i => esc(i.p.code) }, { t: 'Tên hàng', r: i => esc(i.p.name) + (i.note ? `<div class="mute small">${esc(i.note)}</div>` : '') }, { t: 'Số lượng', n: 1, r: i => qtyF(i.qty) }, { t: 'Đơn giá', n: 1, r: i => money(i.cost) }, { t: 'Giảm giá', n: 1, r: i => i.disc ? money(i.disc) : '' }, { t: 'Thành tiền', n: 1, r: i => money(Math.max(0, i.cost - (i.disc || 0)) * i.qty) }]).html}
    <div class="totals"><div class="big"><span>Cần trả NCC</span><b>${money(r.total)}</b></div></div>
    <div class="dact"><button class="btn pri" id="dop">✎ Mở phiếu</button><button class="btn danger ghost" id="ddel">Xóa phiếu tạm</button></div>`;
  $('#dop', box).onclick = () => { closeIfModal(box); location.hash = '#/nhaphang?draft=' + d.id; };
  $('#ddel', box).onclick = async () => { if (!await confirmBox(`Xóa phiếu tạm <b>${esc(r.code)}</b>?`, 'Xóa')) return; try { await rpc('bh_draft_delete', { p_id: d.id }); toast('Đã xóa phiếu tạm'); after && after(); } catch (e) { fail(e); } };
}
export async function purchaseDetail(r, box, after) {
  if (!box) box = modalBox('Phiếu nhập hàng');
  const items = ok(await sb.from('bh_purchase_items').select('*').eq('purchase_id', r.id).order('id'));
  const owe = r.total - r.paid;
  await detailTabs(box, {
    title: `${esc(r.code)} ${pBadge(r.status)}`,
    tabs: [['info', 'Thông tin', el => {
      el.innerHTML = kvGrid([['Mã nhập hàng', esc(r.code)], ['Thời gian', dt(r.created_at)], ['Nhà cung cấp', esc(r.supplier_name)], ['Người nhập', esc(nameOf(r.staff))], ['Ghi chú', esc(r.note || '—')]])
        + table(items, [{ t: 'Mã hàng', r: i => esc(i.code || '') }, { t: 'Tên hàng', r: i => esc(i.name) + (i.note ? `<div class="mute small">${esc(i.note)}</div>` : '') }, { t: 'Số lượng', n: 1, r: i => qtyF(i.qty) }, { t: 'Đơn giá', n: 1, r: i => money(i.price ?? i.cost) }, { t: 'Giảm giá', n: 1, r: i => i.discount ? money(i.discount) : '' }, { t: 'Giá nhập', n: 1, r: i => money(i.cost) }, { t: 'Thành tiền', n: 1, r: i => money(i.cost * i.qty) }]).html
        + `<div class="totals"><div><span>Tổng số lượng</span><b>${qtyF(sumBy(items, i => +i.qty))}</b></div><div><span>Tổng tiền hàng</span><b>${money(r.subtotal)}</b></div><div><span>Giảm giá</span><b>${money(r.discount)}</b></div><div class="big"><span>Cần trả NCC</span><b>${money(r.total)}</b></div><div><span>Đã trả NCC</span><b>${money(r.paid)}</b></div>${r.status === 'done' && owe > 0 ? `<div><span>Còn nợ</span><b class="red">${money(owe)}</b></div>` : ''}</div>`;
    }], ['pay', 'Lịch sử thanh toán', async el => {
      const l = ok(await sb.from('bh_cash').select('*').eq('ref', r.code).order('created_at'));
      el.innerHTML = table(l, [{ t: 'Mã phiếu', r: c => `<b>${esc(c.code)}</b>` }, { t: 'Thời gian', r: c => dt(c.created_at) }, { t: 'Người tạo', r: c => esc(nameOf(c.staff)) }, { t: 'Phương thức', r: c => esc(methodName(c.method)) }, { t: 'Trạng thái', r: c => stBadge(c.status === 'cancelled' ? 'cancelled' : 'done') }, { t: 'Tiền chi', n: 1, r: c => money(c.amount) }], { empty: 'Chưa trả tiền cho phiếu này' }).html;
    }]],
    actions: `<button class="btn" data-a="pr">${icon('print')} In</button><button class="btn" data-a="prw">${icon('download')} File Word</button><button class="btn" data-a="xf">${icon('download')} Xuất file</button><button class="btn" data-a="lbl">${icon('print')} In tem mã</button><button class="btn" data-a="cp">Sao chép</button>` + (r.status === 'done' ? `${owe > 0 ? `<button class="btn pri" data-a="pay">Thanh toán</button>` : ''}<button class="btn" data-a="thn">Trả hàng nhập</button><button class="btn danger ghost" data-a="huy">Hủy</button>` : ''),
    bind: el => {
      $('.dact [data-a=pr]', el).onclick = async () => printPurchase(await withOldDebt({ ...r }, 'ncc'), items);
      const pw = $('.dact [data-a=prw]', el); if (pw) pw.onclick = async () => { try { await printPurchase(await withOldDebt({ ...r }, 'ncc'), items, { docx: true, fileName: 'Phieu-nhap-' + r.code }); } catch (e) { fail(e); } };
      $('.dact [data-a=xf]', el).onclick = () => exportXlsx('phieu-nhap-' + r.code, items.map(i => ({ 'Mã hàng': i.code, 'Tên hàng': i.name, 'Đơn vị': i.unit || '', 'Số lượng': +i.qty, 'Đơn giá': i.price ?? i.cost, 'Giảm giá': i.discount || 0, 'Giá nhập': i.cost, 'Thành tiền': i.cost * i.qty, 'Ghi chú': i.note || '' })));
      $('.dact [data-a=lbl]', el).onclick = async () => { await ensure('p'); const q = {}; items.forEach(i => { if (i.product_id) q[i.product_id] = (q[i.product_id] || 0) + +i.qty; }); printLabels(Object.keys(q).map(id => S.products.find(p => p.id === +id)).filter(Boolean), p => q[p.id]); };
      $('.dact [data-a=cp]', el).onclick = () => { closeIfModal(el); PRE.copy = { sup: r.supplier_id, note: '', items: items.filter(i => i.product_id).map(i => ({ product_id: i.product_id, qty: +i.qty, cost: i.price ?? i.cost, disc: i.discount || 0, note: i.note || '' })) }; location.hash = '#/nhaphang?new=1'; };
      if (r.status !== 'done') return;
      const pb = $('.dact [data-a=pay]', el); if (pb) pb.onclick = () => purchasePay(r, () => { closeIfModal(el); after && after(); });
      $('.dact [data-a=huy]', el).onclick = async () => { if (!await confirmBox(`Hủy phiếu <b>${esc(r.code)}</b>? Tồn kho bị trừ lại, phiếu chi và công nợ của phiếu bị hủy.`, 'Hủy phiếu')) return; try { await rpc('bh_cancel_purchase', { p_id: r.id }); toast('Đã hủy ' + r.code); loadProducts(); loadSuppliers(); closeIfModal(el); after && after(); } catch (e) { fail(e); } };
      $('.dact [data-a=thn]', el).onclick = () => { closeIfModal(el); PRE.thn = { sup: r.supplier_id, items: items }; location.hash = '#/trahangnhap?new=1'; };
    }
  });
}
// Trả thêm tiền cho phiếu nhập còn nợ (tạo phiếu chi, trừ công nợ NCC)
function purchasePay(r, after) {
  const owe = r.total - r.paid;
  const sh = openModal(`${modalHead('Thanh toán phiếu nhập', esc(r.code) + ' · ' + esc(r.supplier_name))}
    <div class="sumrow"><span>Cần trả NCC</span><b>${money(r.total)}</b></div><div class="sumrow"><span>Đã trả</span><b>${money(r.paid)}</b></div><div class="sumrow big"><span>Còn nợ</span><b class="red">${money(owe)}</b></div>
    <label class="f"><span>Tiền trả</span><input class="money" id="ppa" value="${money(owe)}" inputmode="numeric"></label>
    <label class="f"><span>Phương thức</span><select id="ppm">${Object.entries(METHODS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
    <label class="f"><span>Ghi chú</span><input id="ppn"></label><p class="err" id="pperr"></p>
    <div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="ppok">Tạo phiếu chi</button></div>`);
  moneyInputs(sh);
  $('#ppok', sh).onclick = async e => { busy(e.target, true); try { const x = await rpc('bh_purchase_pay', { p: { id: r.id, amount: parseMoney($('#ppa', sh).value), method: $('#ppm', sh).value, note: $('#ppn', sh).value } }); closeModal(); toast('Đã tạo phiếu chi ' + x.code); loadSuppliers(); after(); } catch (er) { $('#pperr', sh).textContent = er.message; busy(e.target, false); } };
}
const PRE = {};
export function supplierBox(D, redraw) {
  const s = D.sup ? S.suppliers.find(x => x.id === D.sup) : null;
  return s ? `<div class="custsel"><div><b>${esc(s.name)}</b><div class="mute small">${esc(s.phone || s.code)}${s.debt ? ` · nợ ${money(s.debt)}` : ''}</div></div><button class="x" id="nsx">×</button></div>` : `<div class="row"><div class="srch grow">${icon('search')}<input id="nsq" placeholder="Tìm nhà cung cấp"></div><button class="btn icon" id="nsadd" title="Thêm">+</button></div>`;
}
export function bindSupplier(el, D, redraw) {
  const x = $('#nsx', el); if (x) { x.onclick = () => { D.sup = null; redraw(); }; return; }
  picker($('#nsq', el), { list: () => S.suppliers, text: s => s.name, keys: s => s.phone + ' ' + s.code, sub: s => esc(s.phone || s.code), extra: '+ Thêm nhà cung cấp mới', onExtra: v => quickSupplier(v, r => { D.sup = r.id; redraw(); }), onPick: s => { D.sup = s.id; redraw(); } });
  $('#nsadd', el).onclick = () => quickSupplier('', r => { D.sup = r.id; redraw(); });
}
function quickSupplier(name, cb) {
  const sh = openModal(`${modalHead('Thêm nhà cung cấp')}<label class="f"><span>Tên nhà cung cấp</span><input id="sn" value="${esc(name)}"></label><label class="f"><span>Điện thoại</span><input id="sp" inputmode="tel"></label><p class="err" id="serr"></p><div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="sok">Lưu</button></div>`);
  $('#sok', sh).onclick = async () => { const n = $('#sn', sh).value.trim(); if (!n) return; try { const r = ok(await sb.from('bh_suppliers').insert({ name: n, phone: $('#sp', sh).value.trim() }).select().single()); S.suppliers.push(r); closeModal(); cb(r); } catch (e) { $('#serr', sh).textContent = e.message; } };
}
async function purchaseEditor(m, draftId) {
  await ensure('s', 'p');
  const net = i => Math.max(0, (i.cost || 0) - (i.disc || 0));
  const tot = D => { const sub = D.items.reduce((s, i) => s + Math.round(net(i) * i.qty), 0); const d = Math.min(D.discount || 0, sub); const t = sub - d; return { sub, d, t, paid: D.paid == null ? t : Math.min(D.paid, t), qty: D.items.reduce((s, i) => s + (+i.qty || 0), 0) }; };
  const init = { items: [], method: 'tien_mat' };
  const fromData = dd => {
    init.sup = dd.sup || null; init.discount = dd.discount || 0; init.paid = dd.paid == null ? null : dd.paid; init.method = dd.method || 'tien_mat'; init.note = dd.note || '';
    if (dd.po_id) init.po = { id: dd.po_id, code: dd.po_code || '' };
    (dd.items || []).forEach(i => { const p = S.products.find(x => x.id === i.product_id); if (p) init.items.push({ p, qty: +i.qty || 1, cost: i.cost == null ? p.cost : +i.cost, disc: +i.disc || 0, note: i.note || '', lot: i.lot, serials: i.serials, rate: +i.rate || 1, uname: i.uname || p.unit || '' }); });
  };
  if (draftId) {
    const d = ok(await sb.from('bh_drafts').select('*').eq('id', +draftId).eq('kind', 'nhap').maybeSingle());
    if (!d) { toast('Phiếu tạm không còn (có thể đã hoàn thành)', true); location.hash = '#/nhaphang'; return; }
    init.draft = { id: d.id, code: d.code }; fromData(d.data || {});
  } else if (PRE.copy) { fromData(PRE.copy); PRE.copy = null; }
  else if (PO_PRE.po) { const po = PO_PRE.po; PO_PRE.po = null; init.po = po; init.sup = po.supplier_id; init.note = 'Từ ' + po.code; init.discount = po.discount || 0; po.items.forEach(i => { const p = S.products.find(x => x.id === i.product_id); if (p) init.items.push({ p, qty: +i.qty, cost: +i.cost, disc: +i.disc || 0, note: i.note || '' }); }); }
  const dataOf = D => ({ sup: D.sup || null, discount: D.discount || 0, paid: D.paid == null ? null : D.paid, method: D.method, note: D.note || '', po_id: D.po ? D.po.id : null, po_code: D.po ? D.po.code : null,
    items: D.items.map(i => ({ product_id: i.p.id, qty: i.qty, cost: i.cost, disc: i.disc || 0, note: i.note || '', rate: i.rate, uname: i.uname, lot: i.lot, serials: i.serials })) });
  docEditor(m, {
    title: init.draft ? `Nhập hàng · ${esc(init.draft.code)} ${pBadge('draft')}` : init.po ? 'Nhập hàng từ ' + esc(init.po.code) : 'Nhập hàng', back: '#/nhaphang', init,
    cols: [{ k: 'qty', t: 'Số lượng', type: 'qty' }, { k: 'cost', t: 'Đơn giá', type: 'money', def: p => p.cost }, { k: 'disc', t: 'Giảm giá', type: 'money', def: () => 0 }],
    line: it => net(it) * it.qty, lineSet: (it, total, q) => { it.cost = Math.round(total / q) + (it.disc || 0); }, extra: { lot: true, serial: 'type', note: true },
    side: D => { const t = tot(D); return `<div class="sumrow"><span>Mã phiếu nhập</span><b>${D.draft ? esc(D.draft.code) : '<span class="mute">Mã phiếu tự động</span>'}</b></div>
      <div class="sumrow"><span>Trạng thái</span><b>Phiếu tạm</b></div><div class="sumrow"><span>Người nhập</span><b>${esc(S.me.name)}</b></div>
      <div class="f"><span class="lbl">Nhà cung cấp</span>${supplierBox(D)}</div>
      <div class="sumrow"><span>Tổng tiền hàng <span class="cnt">${qtyF(t.qty)}</span></span><b>${money(t.sub)}</b></div><div class="sumrow"><span>Giảm giá</span><input class="money" id="nd" value="${D.discount ? money(D.discount) : ''}" placeholder="0"></div>
      <div class="sumrow big"><span>Cần trả nhà cung cấp</span><b class="pri-t">${money(t.t)}</b></div><div class="sumrow"><span>Tiền trả nhà cung cấp</span><input class="money paid" id="np" value="${money(t.paid)}"></div>
      <div class="meth">${Object.entries(METHODS).map(([k, l]) => `<button class="chip${D.method === k ? ' on' : ''}" data-m="${k}">${l}</button>`).join('')}</div>
      ${t.t > t.paid ? `<div class="sumrow red"><span>Tính vào công nợ</span><b>${money(t.t - t.paid)}</b></div>` : ''}
      <label class="f"><span>Ghi chú</span><textarea id="nn" rows="2">${esc(D.note || '')}</textarea></label><p class="err" id="nerr"></p>
      <div class="btn2"><button class="btn xl" id="nsave"${D.items.length ? '' : ' disabled'}>Lưu tạm</button><button class="btn pri xl" id="nok"${D.items.length ? '' : ' disabled'}>Hoàn thành</button></div>`; },
    bindSide: (el, D, redraw) => {
      bindSupplier(el, D, redraw);
      $('#nd', el).onchange = e => { D.discount = parseMoney(e.target.value); D.paid = null; redraw(); };
      $('#np', el).onchange = e => { D.paid = parseMoney(e.target.value); redraw(); };
      $('#nn', el).onchange = e => { D.note = e.target.value; };
      $$('.meth .chip', el).forEach(b => b.onclick = () => { D.method = b.dataset.m; redraw(); });
      $('#nsave', el).onclick = async e => {
        busy(e.target, true);
        try { const t = tot(D), s = D.sup ? S.suppliers.find(x => x.id === D.sup) : null; const r = await rpc('bh_draft_save', { p: { id: D.draft ? D.draft.id : null, kind: 'nhap', data: dataOf(D), summary: { supplier_name: s ? s.name : '', total: t.t, qty: t.qty } } }); toast('Đã lưu tạm ' + r.code); location.hash = '#/nhaphang'; }
        catch (er) { $('#nerr', el).textContent = er.message; busy(e.target, false); }
      };
      $('#nok', el).onclick = async e => {
        const t = tot(D); if (t.paid < t.t && !D.sup) { $('#nerr', el).textContent = 'Chọn nhà cung cấp để ghi nợ phần chưa trả'; return; }
        busy(e.target, true);
        try { const r = await rpc('bh_purchase', { p: { draft_id: D.draft ? D.draft.id : null, supplier_id: D.sup, items: D.items.map(i => ({ product_id: i.p.id, qty: baseQ(i, 'qty'), price: baseP(i, i.cost), discount: baseP(i, i.disc || 0), note: unitNote(i, 'qty', i.note), lot: i.p.track_lot && i.lot && i.lot.lot_no ? i.lot : undefined, serials: i.p.track_serial ? (i.serials || []) : undefined })), discount: D.discount || 0, paid: t.paid, method: D.method, note: D.note || '', po_id: D.po ? D.po.id : null } }); toast('Đã nhập hàng ' + r.code); await Promise.all([loadProducts(), loadSuppliers()]); location.hash = '#/nhaphang'; }
        catch (er) { $('#nerr', el).textContent = er.message; busy(e.target, false); }
      };
    }
  });
}

// ======================= TRẢ HÀNG NHẬP =======================
const TN = {};
export async function pagePurchaseReturns(m, qs) {
  if (!can('nhap')) return noPerm(m);
  if (qs.get('new')) return purchaseReturnEditor(m);
  listPage(m, { branch: true,
    title: 'Trả hàng nhập', state: TN, placeholder: 'Theo mã phiếu, nhà cung cấp',
    filters: [{ ...TIME_FILTER, def: 'month' }, { k: 'st', t: 'Trạng thái', type: 'checks', def: ['done'], server: false, options: [['done', 'Đã trả hàng'], ['cancelled', 'Đã hủy']] }],
    actions: `<a class="btn ol" href="#/trahangnhap?new=1">+ Trả hàng nhập</a>`,
    load: async st => ok(await sb.from('bh_purchase_returns').select('*').gte('created_at', startOf(st.from)).lt('created_at', endOf(st.to)).order('created_at', { ascending: false }).limit(3000)),
    keys: r => [r.code, r.supplier_name], filter: (rows, st) => rows.filter(r => st.st.includes(r.status)),
    cols: () => [{ t: 'Mã trả hàng nhập', r: r => `<b>${esc(r.code)}</b>` }, { t: 'Thời gian', r: r => dt(r.created_at) }, { t: 'Nhà cung cấp', r: r => esc(r.supplier_name) }, { t: 'Tổng tiền hàng', n: 1, r: r => money(r.total) }, { t: 'NCC đã trả', n: 1, r: r => money(r.received) }, { t: 'Trạng thái', r: r => r.status === 'done' ? badge('Đã trả hàng', 'green') : badge('Đã hủy', 'red') }],
    foot: l => { const d = l.filter(r => r.status === 'done'); return ['', '', '', money(sumBy(d, r => r.total)), money(sumBy(d, r => r.received)), '']; },
    empty: 'Chưa có phiếu trả hàng nhập',
    detail: (r, box, reload) => {
      setTimeout(() => addPrint(box, () => printPurchaseReturn(r)), 0); 
      box.innerHTML = `<div class="dtitle">${esc(r.code)}</div>${kvGrid([['Nhà cung cấp', esc(r.supplier_name)], ['Thời gian', dt(r.created_at)], ['Người tạo', esc(nameOf(r.staff))], ['Ghi chú', esc(r.note || '—')]])}${table(r.items, [{ t: 'Mã hàng', k: 'code' }, { t: 'Tên hàng', k: 'name' }, { t: 'Số lượng', n: 1, r: i => qtyF(i.qty) }, { t: 'Giá trả', n: 1, r: i => money(i.price) }, { t: 'Thành tiền', n: 1, r: i => money(i.price * i.qty) }]).html}
        <div class="totals"><div class="big"><span>Tổng</span><b>${money(r.total)}</b></div><div><span>NCC đã trả</span><b>${money(r.received)}</b></div></div>${r.status === 'done' ? '<div class="dact"><button class="btn danger ghost" id="tx">Hủy phiếu</button></div>' : ''}`;
      const x = $('#tx', box); if (x) x.onclick = async () => { if (!await confirmBox(`Hủy phiếu <b>${esc(r.code)}</b>? Hàng được cộng lại vào kho.`, 'Hủy phiếu')) return; try { await rpc('bh_cancel_purchase_return', { p_id: r.id }); toast('Đã hủy'); loadProducts(); loadSuppliers(); reload(); } catch (e) { fail(e); } };
    }
  });
}
async function purchaseReturnEditor(m) {
  await ensure('s', 'p');
  const init = { items: [], method: 'tien_mat' };
  if (PRE.thn) { init.sup = PRE.thn.sup; PRE.thn.items.forEach(i => { const p = S.products.find(x => x.id === i.product_id); if (p) init.items.push({ p, qty: +i.qty, price: i.cost }); }); PRE.thn = null; }
  const tot = D => D.items.reduce((s, i) => s + Math.round(i.price * i.qty), 0);
  docEditor(m, {
    title: 'Trả hàng nhập', back: '#/trahangnhap', init, filterP: p => p.track_stock,
    cols: [{ k: 'qty', t: 'SL trả', type: 'qty' }, { k: 'price', t: 'Giá trả', type: 'money', def: p => p.cost }], line: it => it.price * it.qty,
    side: D => `<div class="f"><span class="lbl">Nhà cung cấp</span>${supplierBox(D)}</div><div class="sumrow big"><span>Tổng tiền hàng trả</span><b class="pri-t">${money(tot(D))}</b></div>
      <div class="sumrow"><span>NCC cần trả lại</span><input class="money paid" id="tr" value="${money(D.rec == null ? tot(D) : D.rec)}"></div><div class="meth">${Object.entries(METHODS).map(([k, l]) => `<button class="chip${D.method === k ? ' on' : ''}" data-m="${k}">${l}</button>`).join('')}</div>
      <p class="mute small">Phần NCC chưa trả lại sẽ trừ vào công nợ cửa hàng đang nợ NCC.</p><label class="f"><span>Ghi chú</span><textarea id="tnn" rows="2">${esc(D.note || '')}</textarea></label><p class="err" id="terr"></p>
      <button class="btn pri xl wide" id="tok"${D.items.length ? '' : ' disabled'}>Trả hàng</button>`,
    bindSide: (el, D, redraw) => {
      bindSupplier(el, D, redraw);
      $('#tr', el).onchange = e => { D.rec = parseMoney(e.target.value); redraw(); };
      $('#tnn', el).onchange = e => { D.note = e.target.value; };
      $$('.meth .chip', el).forEach(b => b.onclick = () => { D.method = b.dataset.m; redraw(); });
      $('#tok', el).onclick = async e => { busy(e.target, true); try { const r = await rpc('bh_purchase_return', { p: { supplier_id: D.sup, items: D.items.map(i => ({ product_id: i.p.id, qty: baseQ(i, 'qty'), price: baseP(i, i.price) })), received: D.rec == null ? tot(D) : D.rec, method: D.method, note: D.note || '' } }); toast('Đã trả hàng nhập ' + r.code); await Promise.all([loadProducts(), loadSuppliers()]); location.hash = '#/trahangnhap'; } catch (er) { $('#terr', el).textContent = er.message; busy(e.target, false); } };
    }
  });
}
