// In phiếu: nhập hàng, trả hàng, trả hàng nhập, kiểm kho, xuất hủy, đặt hàng nhập, chuyển hàng, mua dịch vụ, hóa đơn A4, đối soát công nợ
import { S, $, esc, money, qtyF, dt, nameOf, printHtml, imgUrl, branchName, METHODS } from './core.js';

const paper = () => S.shop.docPaper || 'A4';
// Phiếu chung: tiêu đề, mã, thông tin, bảng hàng, tổng, chữ ký
export function printDoc(cfg) {
  if (cfg.docx) return import('./docx.js').then(x => x.downloadDocx(cfg, cfg.fileName));
  const { title, code, date, meta = [], items = [], cols = [], totals = [], note = '', signs = ['Người lập phiếu'] } = cfg;
  const sh = S.shop, small = /mm$/.test(paper());
  const br = S.multi ? S.branches.find(b => b.id === S.branch) : null;
  const head = `<table style="border:0"><tr><td style="border:0;width:60%">${sh.logo && sh.printLogo !== false && !small ? `<img src="${imgUrl(sh.logo)}" alt="" style="max-height:48px;margin:0 0 4px">` : ''}<div class="b">${esc(sh.name || 'Cửa hàng')}</div>
    ${br ? `<div class="s">${esc(br.name)}${br.address ? ' – ' + esc(br.address) : ''}</div>` : sh.address ? `<div class="s">${esc(sh.address)}</div>` : ''}${(br && br.phone) || sh.phone ? `<div class="s">ĐT: ${esc((br && br.phone) || sh.phone)}</div>` : ''}</td>
    <td style="border:0" class="r s">Mã phiếu: <b>${esc(code || '')}</b><br>${esc(date ? dt(date) : new Date().toLocaleString('vi-VN'))}</td></tr></table>`;
  const body = `${small ? `<h1>${esc(sh.name || '')}</h1>` : head}
    <div class="c b big" style="margin:${small ? 6 : 14}px 0 4px">${esc(title)}</div>${small ? `<div class="c s">${esc(code || '')} – ${esc(date ? dt(date) : '')}</div>` : ''}
    <table style="margin:8px 0">${meta.filter(Boolean).map(([k, v]) => `<tr><td style="border:0;width:${small ? 40 : 28}%">${esc(k)}:</td><td style="border:0"><b>${v}</b></td></tr>`).join('')}</table>
    <table><thead><tr><th>#</th>${cols.map(c => `<th${c.n ? ' class="r"' : ''}>${esc(c.t)}</th>`).join('')}</tr></thead><tbody>
    ${items.map((it, i) => `<tr><td>${i + 1}</td>${cols.map(c => `<td${c.n ? ' class="r"' : ''}>${c.r(it)}</td>`).join('')}</tr>`).join('')}</tbody></table>
    ${totals.length ? `<table style="margin-top:8px">${totals.filter(Boolean).map(([k, v, b]) => `<tr${b ? ' class="b"' : ''}><td style="border:0" class="r">${esc(k)}</td><td style="border:0;width:30%" class="r">${v}</td></tr>`).join('')}</table>` : ''}
    ${note ? `<p class="s">Ghi chú: ${esc(note)}</p>` : ''}
    ${!small && signs.length ? `<table style="margin-top:28px"><tr>${signs.map(s => `<td style="border:0;text-align:center" class="b">${esc(s)}<div class="s" style="font-weight:400">(Ký, ghi rõ họ tên)</div><div style="height:60px"></div></td>`).join('')}</tr></table>` : ''}`;
  printHtml(body, { size: paper() });
}
// Gắn nút In vào khung chi tiết
export function addPrint(box, fn, label = 'In') {
  let a = $('.dact', box); if (!a) { a = document.createElement('div'); a.className = 'dact'; box.appendChild(a); }
  const b = document.createElement('button'); b.className = 'btn'; b.type = 'button'; b.innerHTML = `<svg class="ic"><use href="#i-print"/></svg> ${label}`; b.onclick = fn; a.prepend(b);
}
const q = n => qtyF(n), m = n => money(n);

export const printPurchase = (r, items, o = {}) => printDoc({ ...o, title: 'PHIẾU NHẬP HÀNG', code: r.code, date: r.created_at,
  meta: [['Nhà cung cấp', esc(r.supplier_name)], ['Người nhập', esc(nameOf(r.staff))], ['Phương thức', METHODS[r.method] || '']],
  cols: [{ t: 'Mã hàng', r: i => esc(i.code || '') }, { t: 'Tên hàng', r: i => esc(i.name) }, { t: 'ĐVT', r: i => esc(i.unit || '') }, { t: 'SL', n: 1, r: i => q(i.qty) }, { t: 'Đơn giá', n: 1, r: i => m(i.cost) }, { t: 'Thành tiền', n: 1, r: i => m(Math.round(i.cost * i.qty)) }], items,
  totals: [['Tổng tiền hàng', m(r.subtotal)], r.discount ? ['Giảm giá', m(r.discount)] : null, ['Cần trả NCC', m(r.total), 1], ...(r.old_debt != null ? [['Nợ cũ', m(r.old_debt)], ['Tổng cộng', m(r.old_debt + r.total), 1], ['Đã thanh toán', m(r.paid)], ['Còn lại', m(r.old_debt + r.total - r.paid), 1]] : [['Đã trả NCC', m(r.paid)], r.total - r.paid > 0 ? ['Còn nợ NCC', m(r.total - r.paid)] : null])],
  note: r.note, signs: ['Người giao hàng', 'Thủ kho', 'Người lập phiếu'] });

export const printReturn = r => printDoc({ title: 'PHIẾU TRẢ HÀNG', code: r.code, date: r.created_at,
  meta: [['Khách hàng', esc(r.customer_name)], ['Hóa đơn gốc', r.invoice_code ? esc(r.invoice_code) : 'Trả nhanh (không theo hóa đơn)'], ['Người nhận trả', esc(nameOf(r.staff))]],
  cols: [{ t: 'Tên hàng', r: i => esc(i.name) }, { t: 'SL', n: 1, r: i => q(i.qty) }, { t: 'Giá trả', n: 1, r: i => m(i.price) }, { t: 'Thành tiền', n: 1, r: i => m(Math.round(i.price * i.qty)) }], items: r.items || [],
  totals: [r.fee ? ['Phí trả hàng', m(r.fee)] : null, ['Cần trả khách', m(r.total), 1], ['Đã trả khách', m(r.refund)], r.total > r.refund ? ['Trừ vào công nợ', m(r.total - r.refund)] : null], note: r.note, signs: ['Khách hàng', 'Người lập phiếu'] });

export const printPurchaseReturn = r => printDoc({ title: 'PHIẾU TRẢ HÀNG NHẬP', code: r.code, date: r.created_at,
  meta: [['Nhà cung cấp', esc(r.supplier_name)], ['Người tạo', esc(nameOf(r.staff))]],
  cols: [{ t: 'Mã hàng', r: i => esc(i.code || '') }, { t: 'Tên hàng', r: i => esc(i.name) }, { t: 'SL', n: 1, r: i => q(i.qty) }, { t: 'Giá trả', n: 1, r: i => m(i.price) }, { t: 'Thành tiền', n: 1, r: i => m(Math.round(i.price * i.qty)) }], items: r.items || [],
  totals: [['Tổng giá trị trả', m(r.total), 1], ['NCC đã hoàn', m(r.received || 0)]], note: r.note, signs: ['Nhà cung cấp', 'Thủ kho', 'Người lập phiếu'] });

export const printCheck = c => printDoc({ title: 'PHIẾU KIỂM KHO', code: c.code, date: c.created_at, meta: [['Người kiểm', esc(nameOf(c.staff))]],
  cols: [{ t: 'Mã hàng', r: i => esc(i.code || '') }, { t: 'Tên hàng', r: i => esc(i.name) }, { t: 'Tồn kho', n: 1, r: i => q(i.before) }, { t: 'Thực tế', n: 1, r: i => q(i.actual) }, { t: 'Lệch', n: 1, r: i => q(i.diff) }], items: c.items || [],
  totals: [['Tổng SL lệch', q(c.diff_qty), 1], S.me && (S.me.role !== 'staff' || (S.me.perms || {}).gia_von) ? ['Giá trị lệch', m(c.diff_value)] : null], note: c.note, signs: ['Người kiểm', 'Quản lý'] });

export const printWriteoff = (w, nb) => printDoc({ title: nb ? 'PHIẾU XUẤT DÙNG NỘI BỘ' : 'PHIẾU XUẤT HỦY', code: w.code, date: w.created_at, meta: [['Lý do', esc(w.reason || '')], ['Người tạo', esc(nameOf(w.staff))]],
  cols: [{ t: 'Mã hàng', r: i => esc(i.code || '') }, { t: 'Tên hàng', r: i => esc(i.name) }, { t: 'SL', n: 1, r: i => q(i.qty) }], items: w.items || [],
  totals: [['Tổng số lượng', q((w.items || []).reduce((s, i) => s + +i.qty, 0)), 1]], note: w.note, signs: ['Người tạo', 'Quản lý'] });

export const printPO = r => printDoc({ title: 'PHIẾU ĐẶT HÀNG NHẬP', code: r.code, date: r.created_at,
  meta: [['Nhà cung cấp', esc(r.supplier_name || '—')], r.expected_at ? ['Ngày nhận dự kiến', esc(r.expected_at.split('-').reverse().join('/'))] : null, ['Người đặt', esc(nameOf(r.staff))]],
  cols: [{ t: 'Mã hàng', r: i => esc(i.code || '') }, { t: 'Tên hàng', r: i => esc(i.name) }, { t: 'ĐVT', r: i => esc(i.unit || '') }, { t: 'SL', n: 1, r: i => q(i.qty) }, { t: 'Đơn giá', n: 1, r: i => m(i.cost) }, { t: 'Giảm giá', n: 1, r: i => i.disc ? m(i.disc) : '' }, { t: 'Thành tiền', n: 1, r: i => m(Math.round(Math.max(0, i.cost - (i.disc || 0)) * i.qty)) }], items: r.items || [],
  totals: [r.discount ? ['Tổng tiền hàng', m(r.subtotal || r.total)] : null, r.discount ? ['Giảm giá', m(r.discount)] : null, ['Cần trả NCC', m(r.total), 1]].filter(Boolean), note: r.note, signs: ['Nhà cung cấp', 'Người đặt hàng'] });

export const printTransfer = r => printDoc({ title: 'PHIẾU CHUYỂN HÀNG', code: r.code, date: r.sent_at || r.created_at,
  meta: [['Từ chi nhánh', esc(branchName(r.from_branch))], ['Tới chi nhánh', esc(branchName(r.to_branch))], ['Người chuyển', esc(nameOf(r.staff))], r.recv_staff ? ['Người nhận', esc(nameOf(r.recv_staff))] : null],
  cols: [{ t: 'Mã hàng', r: i => esc(i.code || '') }, { t: 'Tên hàng', r: i => esc(i.name) + (i.serials && i.serials.length ? `<div class="s">SN: ${esc(i.serials.join(', '))}</div>` : '') }, { t: 'SL chuyển', n: 1, r: i => q(i.qty) }, { t: 'SL nhận', n: 1, r: i => r.status === 'da_nhan' ? q(i.recv) : '' }], items: r.items || [],
  totals: [['Tổng SL chuyển', q(r.total_qty), 1], r.status === 'da_nhan' ? ['Tổng SL nhận', q(r.recv_qty)] : null], note: r.note, signs: ['Người chuyển', 'Người vận chuyển', 'Người nhận'] });

export const printService = r => printDoc({ title: 'PHIẾU MUA DỊCH VỤ', code: r.code, date: r.created_at, meta: [['Nhà cung cấp', esc(r.supplier_name || '—')], ['Người tạo', esc(nameOf(r.staff))]],
  cols: [{ t: 'Dịch vụ', r: i => esc(i.name) }, { t: 'Số tiền', n: 1, r: i => m(i.amount) }], items: r.items || [],
  totals: [['Tổng tiền', m(r.total), 1], ['Đã trả', m(r.paid)]], note: r.note, signs: ['Nhà cung cấp', 'Người lập phiếu'] });

export const printInvoiceA4 = (inv, items, o = {}) => printDoc({ ...o, title: 'HÓA ĐƠN BÁN HÀNG', code: inv.code, date: inv.created_at,
  meta: [['Khách hàng', esc(inv.customer_name)], inv.customer_phone ? ['Điện thoại', esc(inv.customer_phone)] : null, inv.delivery && inv.delivery.address ? ['Địa chỉ giao', esc(inv.delivery.address)] : null, ['Nhân viên bán', esc(nameOf(inv.staff))]],
  cols: [{ t: 'Mã hàng', r: i => esc(i.code || '') }, { t: 'Tên hàng', r: i => esc(i.name) + (i.gift ? ' (tặng)' : '') + (i.serials && i.serials.length ? `<div class="s">SN: ${esc(i.serials.join(', '))}</div>` : '') }, { t: 'ĐVT', r: i => esc(i.unit || '') }, { t: 'SL', n: 1, r: i => q(i.qty) }, { t: 'Đơn giá', n: 1, r: i => m(i.price - (i.discount || 0)) }, { t: 'Thành tiền', n: 1, r: i => m(Math.round((i.price - (i.discount || 0)) * i.qty)) }], items,
  totals: [['Tổng tiền hàng', m(inv.subtotal)], inv.discount ? ['Giảm giá', m(inv.discount)] : null, inv.surcharge ? ['Thu khác', m(inv.surcharge)] : null, inv.ship_fee ? ['Phí giao hàng', m(inv.ship_fee)] : null, ['Tổng thanh toán', m(inv.total), 1], ...(inv.old_debt != null ? [['Nợ cũ', m(inv.old_debt)], ['Tổng cộng', m(inv.old_debt + inv.total), 1], ['Đã thanh toán', m(inv.paid)], ['Còn lại', m(inv.old_debt + inv.total - inv.paid - (inv.cod || 0)), 1]] : [['Khách đã trả', m(inv.paid)], inv.total - inv.paid > 0 ? ['Còn nợ', m(inv.total - inv.paid)] : null])],
  note: inv.note, signs: ['Người mua hàng', 'Người bán hàng'] });

// Đối soát công nợ: rows = [{t, code, kind, inc, dec}]
export const printDebtStatement = ({ who, kind, phone, from, to, open, rows, close }) => printDoc({ title: 'BIÊN BẢN ĐỐI SOÁT CÔNG NỢ', code: '', date: null,
  meta: [[kind === 'kh' ? 'Khách hàng' : 'Nhà cung cấp', esc(who)], phone ? ['Điện thoại', esc(phone)] : null, ['Kỳ đối soát', `${esc(from.split('-').reverse().join('/'))} – ${esc(to.split('-').reverse().join('/'))}`], ['Nợ đầu kỳ', m(open)]],
  cols: [{ t: 'Thời gian', r: x => esc(dt(x.t)) }, { t: 'Chứng từ', r: x => esc(x.code) }, { t: 'Nội dung', r: x => esc(x.kind) }, { t: 'Phát sinh tăng', n: 1, r: x => x.inc ? m(x.inc) : '' }, { t: 'Phát sinh giảm', n: 1, r: x => x.dec ? m(x.dec) : '' }, { t: 'Dư nợ', n: 1, r: x => m(x.bal) }], items: rows,
  totals: [['Tổng phát sinh tăng', m(rows.reduce((s, x) => s + (x.inc || 0), 0))], ['Tổng phát sinh giảm', m(rows.reduce((s, x) => s + (x.dec || 0), 0))], ['Nợ cuối kỳ', m(close), 1]],
  signs: [kind === 'kh' ? 'Đại diện khách hàng' : 'Đại diện nhà cung cấp', 'Đại diện cửa hàng'] });
