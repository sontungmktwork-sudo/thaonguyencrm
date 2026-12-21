// Đối tác: Khách hàng, Nhà cung cấp, Đối tác giao hàng
import { S, sb, ok, rpc, $, $$, esc, money, qtyF, can, isAdmin, METHODS, toast, fail, openModal, closeModal, modalHead, confirmBox, table, loadCustomers, loadSuppliers, dt, dOnly, exportXlsx, readXlsx, parseMoney, busy, badge, stBadge, icon, listPage, detailTabs, kvGrid, DST, inTime, inRange, match, emptyState , tierOf } from './core.js';
import { noPerm } from './goods.js';
import { invoiceDetail, purchaseDetail } from './trans.js';

const uniqGroups = rows => [...new Set(rows.map(r => r.grp).filter(Boolean))].sort();
const KHs = {}, NCCs = {}, DTs = {};
const MONTHS = [['', 'Toàn thời gian'], ['this', 'Tháng này'], ...Array.from({ length: 12 }, (_, i) => [String(i + 1), 'Tháng ' + (i + 1)])];

export async function pagePartners(m, type) {
  const isK = type === 'kh';
  if (!isK && !can('nhap') && !can('khach')) return noPerm(m);
  const rows0 = isK ? await loadCustomers() : await loadSuppliers();
  const pbs = isK ? ok(await sb.from('bh_pricebooks').select('*').order('name')) : [];
  const groups = isK ? ok(await sb.from('bh_customer_groups').select('*').order('name')).map(g => g.name) : [];
  const allGroups = [...new Set([...groups, ...uniqGroups(rows0)])].sort();
  const canEdit = isK ? can('khach') : (can('nhap') || can('khach'));
  const label = isK ? 'Khách hàng' : 'Nhà cung cấp';
  const after = async () => { isK ? await loadCustomers() : await loadSuppliers(); api.reload(); };
  const filters = isK ? [
    { k: 'grp', t: 'Nhóm khách hàng', type: 'select', def: '', options: [['', 'Tất cả các nhóm'], ...allGroups.map(g => [g, g])], link: canEdit ? { t: 'Tạo mới', fn: () => { location.hash = '#/nhomkhachhang'; } } : null },
    { k: 'created', t: 'Ngày tạo', type: 'time', def: 'all' },
    { k: 'by', t: 'Người tạo', type: 'select', def: '', options: [['', 'Chọn người tạo'], ['online', 'Khách đặt online'], ...S.staff.map(x => [x.username, x.name])] },
    { k: 'kind', t: 'Loại khách hàng', type: 'pills', def: '', options: [['', 'Tất cả'], ['canhan', 'Cá nhân'], ['congty', 'Công ty']] },
    { k: 'gender', t: 'Giới tính', type: 'pills', def: '', options: [['', 'Tất cả'], ['Nam', 'Nam'], ['Nữ', 'Nữ']] },
    { k: 'bday', t: 'Sinh nhật', type: 'select', def: '', options: MONTHS },
    { k: 'last', t: 'Ngày giao dịch cuối', type: 'time', def: 'all' },
    { k: 'total', t: 'Tổng bán', type: 'range', def: null, sub: 'Giá trị' },
    { k: 'debt', t: 'Nợ hiện tại', type: 'range', def: null }]
  : [{ k: 'grp', t: 'Nhóm nhà cung cấp', type: 'select', def: '', options: [['', 'Tất cả các nhóm'], ...uniqGroups(rows0).map(g => [g, g])] },
    { k: 'total', t: 'Tổng mua', type: 'range', def: null, sub: 'Giá trị' },
    { k: 'debt', t: 'Nợ hiện tại', type: 'range', def: null },
    { k: 'act', t: 'Trạng thái', type: 'pills', def: '1', options: [['', 'Tất cả'], ['1', 'Đang hoạt động'], ['0', 'Ngừng hoạt động']] }];
  const api = listPage(m, {
    title: label, key: type, state: isK ? KHs : NCCs, placeholder: 'Theo mã, tên, số điện thoại', filters,
    actions: `${canEdit ? `<button class="btn ol" id="cadd">+ ${label}</button><button class="btn ol" id="cimp">${icon('upload')} Import file</button>` : ''}<button class="btn ol" id="cexp">${icon('download')} Xuất file</button>`,
    load: async () => isK ? S.customers : S.suppliers,
    keys: r => [r.name, r.phone, r.code],
    filter: (rows, st) => rows.filter(r => (!st.grp || r.grp === st.grp) && inRange(r.debt, st.debt) && inRange(isK ? r.total_gross : r.total_bought, st.total)
      && (isK ? (inTime(r.created_at, st.created) && (!st.by || r.created_by === st.by) && (!st.kind || (r.kind || 'canhan') === st.kind) && (!st.gender || r.gender === st.gender) && inTime(r.last_tx_at, st.last)
        && (!st.bday || (r.birthday && +r.birthday.slice(5, 7) === (st.bday === 'this' ? new Date().getMonth() + 1 : +st.bday)))) : (st.act === '' || String(+(r.active !== false)) === st.act))),
    bulk: canEdit ? [...(isK ? [{ t: 'Gửi tin chăm sóc', fn: rows => { CARE.ids = rows.map(r => r.id); location.hash = '#/chamsoc'; } }] : []), ...(isAdmin() ? [{ t: 'Xóa', danger: 1, fn: async rows => { if (!await confirmBox(`Xóa <b>${rows.length}</b> ${label.toLowerCase()} đã chọn?`, 'Xóa')) return; ok(await sb.from(isK ? 'bh_customers' : 'bh_suppliers').delete().in('id', rows.map(r => r.id))); toast('Đã xóa'); after(); } }] : [])] : null,
    cols: () => isK ? [{ t: 'Mã khách hàng', r: r => esc(r.code) }, { t: 'Tên khách hàng', r: r => { const tr = tierOf(r); return esc(r.name) + (tr ? ` <span class="bdg tier">${esc(tr.name)}</span>` : ''); } }, { t: 'Điện thoại', r: r => esc(r.phone) }, { t: 'Nhóm khách hàng', hide: 1, r: r => esc(r.grp) }, { t: 'Email', hide: 1, r: r => esc(r.email) }, { t: 'Địa chỉ', hide: 1, r: r => esc(r.address) },
      { t: 'Nợ hiện tại', n: 1, r: r => money(r.debt) }, { t: 'Tổng bán', n: 1, r: r => money(r.total_gross) }, { t: 'Tổng bán trừ trả hàng', n: 1, r: r => money(r.total_spent) }, { t: 'Ngày giao dịch cuối', hide: 1, r: r => r.last_tx_at ? dt(r.last_tx_at) : '' }, { t: 'Điểm hiện tại', n: 1, hide: 1, r: r => qtyF(r.points || 0) }]
      : [{ t: 'Mã nhà cung cấp', r: r => esc(r.code) }, { t: 'Tên nhà cung cấp', r: r => esc(r.name) }, { t: 'Điện thoại', r: r => esc(r.phone) }, { t: 'Email', r: r => esc(r.email) }, { t: 'Nợ cần trả hiện tại', n: 1, r: r => money(r.debt) }, { t: 'Tổng mua', n: 1, r: r => money(r.total_bought) }],
    foot: l => isK ? ['', '', '', '', '', '', money(l.reduce((s, r) => s + r.debt, 0)), money(l.reduce((s, r) => s + r.total_gross, 0)), money(l.reduce((s, r) => s + r.total_spent, 0)), '', qtyF(l.reduce((s, r) => s + +(r.points || 0), 0))] : ['', '', '', '', money(l.reduce((s, r) => s + r.debt, 0)), money(l.reduce((s, r) => s + r.total_bought, 0))],
    emptyTitle: `Chưa có ${label.toLowerCase()}`, empty: rows0.length ? '' : `Bấm “+ ${label}” hoặc “Import file” để thêm.`,
    detail: (r, box) => partnerDetail(type, r, box, after, pbs),
    bind: root => {
      const a = $('#cadd', root); if (a) a.onclick = () => partnerForm(type, null, after, pbs, allGroups);
      const im = $('#cimp', root); if (im) im.onclick = () => importPartners(type, after);
      $('#cexp', root).onclick = () => exportXlsx(isK ? 'khach-hang' : 'nha-cung-cap', api.list().map(r => ({ 'Mã': r.code, 'Tên': r.name, 'Điện thoại': r.phone, 'Nhóm': r.grp, 'Email': r.email, 'Địa chỉ': r.address, 'Nợ hiện tại': r.debt, [isK ? 'Tổng bán' : 'Tổng mua']: isK ? r.total_gross : r.total_bought, ...(isK ? { 'Tổng bán trừ trả hàng': r.total_spent } : {}), 'Ghi chú': r.note })));
    }
  });
}
async function partnerDetail(type, r, box, after, pbs) {
  const isK = type === 'kh', canEdit = isK ? can('khach') : (can('nhap') || can('khach'));
  await detailTabs(box, {
    title: `${esc(r.name)} <span class="mute">${esc(r.code)}</span>`,
    tabs: [
      ['info', 'Thông tin', el => { el.innerHTML = kvGrid([[isK ? 'Mã khách hàng' : 'Mã nhà cung cấp', esc(r.code)], ['Tên', esc(r.name)], isK && ['Loại khách', r.kind === 'congty' ? 'Công ty' : 'Cá nhân'], isK && r.debt_limit != null && ['Hạn mức nợ', money(r.debt_limit)], (r.company || r.tax_code) && ['Công ty / MST', esc([r.company, r.tax_code].filter(Boolean).join(' – '))], isK && ['Ngày giao dịch cuối', r.last_tx_at ? dt(r.last_tx_at) : '—'], isK && ['Điểm hiện tại', qtyF(r.points || 0)], ['Điện thoại', esc(r.phone || '—')], ['Email', esc(r.email || '—')], ['Nhóm', esc(r.grp || '—')], isK && ['Ngày sinh', r.birthday ? dOnly(r.birthday) : '—'], isK && ['Giới tính', esc(r.gender || '—')], isK && ['Bảng giá', esc((pbs.find(b => b.id === r.pricebook_id) || {}).name || 'Bảng giá chung')], ['Địa chỉ', esc(r.address || '—')], ['Ghi chú', esc(r.note || '—')], ['Nợ hiện tại', `<span class="${r.debt > 0 ? 'red' : ''}">${money(r.debt)}</span>`], [isK ? 'Tổng bán' : 'Tổng mua', money(isK ? r.total_gross : r.total_bought)], isK && ['Tổng bán trừ trả hàng', money(r.total_spent)]]); }],
      ['hist', isK ? 'Lịch sử bán/trả hàng' : 'Lịch sử nhập/trả hàng', async el => {
        let rows;
        if (isK) {
          const [a, b] = await Promise.all([sb.from('bh_invoices').select('*').eq('customer_id', r.id).order('created_at', { ascending: false }).limit(200).then(ok), sb.from('bh_returns').select('*').eq('customer_id', r.id).order('created_at', { ascending: false }).limit(100).then(ok)]);
          rows = [...a.map(x => ({ ...x, k: 'Bán hàng' })), ...b.map(x => ({ ...x, k: 'Trả hàng', status: 'done' }))];
        } else {
          const [a, b] = await Promise.all([sb.from('bh_purchases').select('*').eq('supplier_id', r.id).order('created_at', { ascending: false }).limit(200).then(ok), sb.from('bh_purchase_returns').select('*').eq('supplier_id', r.id).order('created_at', { ascending: false }).limit(100).then(ok)]);
          rows = [...a.map(x => ({ ...x, k: 'Nhập hàng' })), ...b.map(x => ({ ...x, k: 'Trả hàng nhập' }))];
        }
        rows.sort((x, y) => x.created_at < y.created_at ? 1 : -1);
        const tb = table(rows, [{ t: 'Mã chứng từ', r: x => `<b>${esc(x.code)}</b>` }, { t: 'Thời gian', r: x => dt(x.created_at) }, { t: 'Loại', r: x => x.k }, { t: 'Người tạo', r: x => esc((S.staff.find(s => s.username === x.staff) || {}).name || x.staff) }, { t: 'Tổng cộng', n: 1, r: x => money(x.total) }, { t: 'Trạng thái', r: x => stBadge(x.status) }],
          { empty: 'Chưa có giao dịch', onRow: x => { if (x.k === 'Bán hàng') invoiceDetail(x.id, null, after); else if (x.k === 'Nhập hàng') purchaseDetail(x, null, after); } });
        el.innerHTML = tb.html; tb.bind(el);
      }],
      ...(isK ? [['pts', 'Lịch sử tích điểm', async el => {
        const mv = ok(await sb.from('bh_point_moves').select('*').eq('customer_id', r.id).order('created_at', { ascending: false }).limit(200));
        el.innerHTML = `<p>Điểm hiện tại: <b>${qtyF(r.points || 0)}</b> ${isAdmin() ? '<button class="btn sm ol" id="padj">Điều chỉnh điểm</button>' : ''}</p>` + table(mv, [{ t: 'Thời gian', r: x => dt(x.created_at) }, { t: 'Chứng từ', k: 'ref' }, { t: 'Nội dung', k: 'note' }, { t: 'Điểm', n: 1, r: x => `<span class="${x.change < 0 ? 'red' : 'green'}">${x.change > 0 ? '+' : ''}${qtyF(x.change)}</span>` }, { t: 'Sau giao dịch', n: 1, r: x => qtyF(x.after) }], { empty: 'Chưa có lịch sử điểm' }).html;
        const a = $('#padj', el); if (a) a.onclick = () => import('./promo.js').then(x => x.adjustPoints(r, after));
      }]] : []),
      ...(can('congno') ? [['debt', isK ? 'Nợ cần thu từ khách' : 'Nợ cần trả NCC', async el => {
        const c = ok(await sb.from('bh_cash').select('*').eq('partner_type', type).eq('partner_id', r.id).order('created_at', { ascending: false }).limit(300));
        el.innerHTML = table(c, [{ t: 'Mã phiếu', r: x => `<b>${esc(x.code)}</b>` }, { t: 'Thời gian', r: x => dt(x.created_at) }, { t: 'Loại', r: x => esc(x.category) }, { t: 'Chứng từ', r: x => esc(x.ref) }, { t: 'Giá trị', n: 1, r: x => `<span class="${x.kind === 'thu' ? 'green' : 'red'}">${money(x.amount)}</span>` }, { t: '', r: x => x.status === 'done' ? '' : badge('Đã hủy', 'red') }], { empty: 'Chưa có thanh toán' }).html;
      }]] : [])
    ],
    actions: `${isK && r.phone ? `<a class="btn ol" href="https://zalo.me/${esc(String(r.phone).replace(/\D/g, ''))}" target="_blank" rel="noopener">Nhắn Zalo</a>` : ''}${isAdmin() ? '<button class="btn danger ghost" data-a="del">Xóa</button>' : ''}${can('quy') && r.debt > 0 ? `<button class="btn" data-a="pay">${isK ? 'Thanh toán (thu nợ)' : 'Thanh toán (trả nợ)'}</button>` : ''}${canEdit ? '<button class="btn pri" data-a="edit">Cập nhật</button>' : ''}`,
    bind: el => {
      const b = a => $(`.dact [data-a=${a}]`, el);
      const e = b('edit'); if (e) e.onclick = () => partnerForm(type, r, after, pbs);
      const cs = b('care'); if (cs) cs.onclick = () => { CARE.ids = [r.id]; location.hash = '#/chamsoc'; };
      const d = b('del'); if (d) d.onclick = async () => { if (!await confirmBox(`Xóa <b>${esc(r.name)}</b>? Hóa đơn, phiếu cũ vẫn giữ tên.`, 'Xóa')) return; try { ok(await sb.from(isK ? 'bh_customers' : 'bh_suppliers').delete().eq('id', r.id)); toast('Đã xóa'); after(); } catch (er) { fail(er); } };
      const p = b('pay'); if (p) p.onclick = () => payDebt(type, r, after);
    }
  });
}
export function payDebt(type, r, after) {
  const isK = type === 'kh';
  const sh = openModal(`${modalHead(isK ? 'Thu nợ khách hàng' : 'Trả nợ nhà cung cấp', esc(r.name) + ' · nợ hiện tại ' + money(r.debt))}
    <label class="f"><span>${isK ? 'Thu từ khách' : 'Trả cho NCC'}</span><input class="money" id="dam" value="${money(r.debt)}"></label>
    <label class="f"><span>Phương thức</span><select id="dme">${Object.entries(METHODS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
    <label class="f"><span>Ghi chú</span><input id="dno"></label><p class="err" id="derr"></p>
    <div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="dok">Tạo phiếu ${isK ? 'thu' : 'chi'}</button></div>`);
  $('#dok', sh).onclick = async e => { busy(e.target, true); try { const x = await rpc('bh_pay_debt', { p: { type, id: r.id, amount: parseMoney($('#dam', sh).value), method: $('#dme', sh).value, note: $('#dno', sh).value } }); closeModal(); toast('Đã tạo phiếu ' + x.code); after(); } catch (er) { $('#derr', sh).textContent = er.message; busy(e.target, false); } };
}
export function partnerForm(type, r, after, pbs = [], groupList = null) {
  const isK = type === 'kh', isNew = !r || !r.id, tbl = isK ? 'bh_customers' : 'bh_suppliers';
  r = r || {};
  const groups = groupList || uniqGroups(isK ? S.customers : S.suppliers);
  const sh = openModal(`${modalHead(isNew ? (isK ? 'Thêm khách hàng' : 'Thêm nhà cung cấp') : 'Sửa ' + esc(r.name))}
    <form class="fgrid" id="cform">${isK ? `<div class="f span2"><span>Loại khách</span><div class="pills" id="ckind">${[['canhan', 'Cá nhân'], ['congty', 'Công ty']].map(([k, l]) => `<button type="button" class="pill${(r.kind || 'canhan') === k ? ' on' : ''}" data-v="${k}">${l}</button>`).join('')}</div></div>` : ''}<label class="f"><span>${isK ? 'Mã khách hàng' : 'Mã nhà cung cấp'}</span><input name="code" value="${esc(r.code || '')}" placeholder="Mã mặc định"></label>
    <label class="f"><span>Tên *</span><input name="name" value="${esc(r.name || '')}" required></label>
    <label class="f"><span>Điện thoại</span><input name="phone" inputmode="tel" value="${esc(r.phone || '')}"></label>
    <label class="f"><span>Email</span><input name="email" type="email" value="${esc(r.email || '')}"></label>
    ${isK ? `<label class="f"><span>Ngày sinh</span><input name="birthday" type="date" value="${esc(r.birthday || '')}"></label><label class="f"><span>Giới tính</span><select name="gender">${['', 'Nam', 'Nữ'].map(g => `<option${(r.gender || '') === g ? ' selected' : ''}>${g}</option>`).join('')}</select></label>` : ''}
    <label class="f"><span>Nhóm</span><input name="grp" list="grpl" value="${esc(r.grp || '')}" placeholder="Chọn hoặc gõ nhóm mới"><datalist id="grpl">${groups.map(g => `<option value="${esc(g)}">`).join('')}</datalist></label>
    ${isK ? `<label class="f"><span>Bảng giá áp dụng</span><select name="pb"><option value="">Bảng giá chung</option>${pbs.map(b => `<option value="${b.id}"${r.pricebook_id === b.id ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>` : ''}
    <label class="f span2"><span>Địa chỉ</span><input name="address" value="${esc(r.address || '')}"></label>
    <label class="f"><span>Tên công ty</span><input name="company" value="${esc(r.company || '')}"></label><label class="f"><span>Mã số thuế</span><input name="tax" value="${esc(r.tax_code || '')}"></label>
    ${isK && isAdmin() ? `<label class="f"><span>Hạn mức nợ <span class="mute small">(để trống = không giới hạn)</span></span><input name="dlim" class="money" value="${r.debt_limit != null ? money(r.debt_limit) : ''}" placeholder="Không giới hạn"></label>` : ''}
    ${!isK && !isNew ? `<label class="chk span2"><input type="checkbox" name="active" ${r.active !== false ? 'checked' : ''}> Đang hoạt động</label>` : ''}
    ${isNew ? `<label class="f"><span>${isK ? 'Nợ cũ của khách (nếu có)' : 'Cửa hàng đang nợ (nếu có)'}</span><input name="debt" class="money" placeholder="0"></label>` : ''}
    <label class="f span2"><span>Ghi chú</span><input name="note" value="${esc(r.note || '')}"></label><p class="err span2" id="cerr"></p></form>
    <div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="csave">Lưu</button></div>`, { wide: true });
  $$('#ckind .pill', sh).forEach(b => b.onclick = () => $$('#ckind .pill', sh).forEach(x => x.classList.toggle('on', x === b)));
  $('#csave', sh).onclick = async e => {
    const f = $('#cform', sh), g = n => f.elements[n] ? f.elements[n].value.trim() : undefined;
    if (!g('name')) { $('#cerr', sh).textContent = 'Nhập tên'; return; }
    busy(e.target, true);
    try {
      const row = { name: g('name'), phone: g('phone'), email: g('email'), grp: g('grp'), address: g('address'), note: g('note'), company: g('company'), tax_code: g('tax') };
      if (isK) row.kind = ($('#ckind .pill.on', sh) || {}).dataset ? $('#ckind .pill.on', sh).dataset.v : 'canhan';
      if (!isK && !isNew) row.active = f.elements.active.checked;
      if (isK && isAdmin()) row.debt_limit = g('dlim') ? parseMoney(g('dlim')) : null;
      if (isK) { row.birthday = g('birthday') || null; row.gender = g('gender'); row.pricebook_id = g('pb') ? +g('pb') : null; }
      if (g('code')) row.code = g('code').toUpperCase();
      let res;
      if (isNew) { row.debt = parseMoney(g('debt')); res = ok(await sb.from(tbl).insert(row).select().single()); (isK ? S.customers : S.suppliers).push(res); }
      else res = ok(await sb.from(tbl).update(row).eq('id', r.id).select().single());
      closeModal(); toast('Đã lưu'); after && after(res);
    } catch (er) { $('#cerr', sh).textContent = er.message; busy(e.target, false); }
  };
}
function importPartners(type, after) {
  const isK = type === 'kh', tbl = isK ? 'bh_customers' : 'bh_suppliers';
  const sh = openModal(`${modalHead(isK ? 'Nhập khách hàng từ file' : 'Nhập nhà cung cấp từ file')}
    <p>Các cột: <b>Tên</b>, Điện thoại, Địa chỉ, Nhóm, Email, Mã, Công nợ, Ghi chú. Trùng số điện thoại sẽ bỏ qua.</p>
    <button class="btn" id="itpl">${icon('download')} Tải về file mẫu</button><label class="drop"><input type="file" id="ifile" accept=".xlsx,.xls,.csv"><span>Chọn file dữ liệu</span></label><div id="ires"></div>`);
  $('#itpl', sh).onclick = () => exportXlsx('mau-' + (isK ? 'khach-hang' : 'nha-cung-cap'), [{ 'Mã': '', 'Tên': 'Nguyễn Văn A', 'Điện thoại': '0901234567', 'Địa chỉ': 'Hà Nội', 'Nhóm': 'Khách lẻ', 'Email': '', 'Công nợ': 0, 'Ghi chú': '' }]);
  $('#ifile', sh).onchange = async e => {
    const f = e.target.files[0]; if (!f) return; const res = $('#ires', sh); res.innerHTML = '<div class="center"><div class="spin"></div></div>';
    try {
      const rows = await readXlsx(f), have = new Set((isK ? S.customers : S.suppliers).map(x => x.phone).filter(Boolean));
      const pick = (r, ...ks) => { for (const k of ks) { const key = Object.keys(r).find(x => x.trim().toLowerCase() === k); if (key !== undefined && r[key] !== '') return String(r[key]).trim(); } return ''; };
      const ins = []; let skip = 0;
      rows.forEach(r => { const name = pick(r, 'tên', 'tên khách hàng', 'tên nhà cung cấp', 'name', 'họ tên'); const phone = pick(r, 'điện thoại', 'số điện thoại', 'sđt', 'phone'); if (!name || (phone && have.has(phone))) { skip++; return; } have.add(phone); const x = { name, phone, address: pick(r, 'địa chỉ', 'address'), grp: pick(r, 'nhóm', 'nhóm khách hàng'), email: pick(r, 'email'), note: pick(r, 'ghi chú', 'note'), debt: parseMoney(pick(r, 'công nợ', 'nợ', 'nợ hiện tại')) }; const code = pick(r, 'mã', 'mã khách hàng', 'mã nhà cung cấp', 'code'); if (code) x.code = code.toUpperCase(); ins.push(x); });
      for (let i = 0; i < ins.length; i += 300) ok(await sb.from(tbl).insert(ins.slice(i, i + 300)));
      res.innerHTML = `<p class="okmsg">Đã thêm <b>${ins.length}</b>${skip ? `, bỏ qua ${skip} dòng (thiếu tên hoặc trùng số điện thoại)` : ''}.</p>`; after();
    } catch (er) { res.innerHTML = `<p class="err">${esc(er.message)}</p>`; }
  };
}

// ======================= ĐỐI TÁC GIAO HÀNG =======================
export async function pageShippers(m) {
  let ships = ok(await sb.from('bh_shippers').select('*').order('name'));
  listPage(m, {
    title: 'Đối tác giao hàng', state: DTs, placeholder: 'Theo mã, tên, số điện thoại',
    filters: [{ k: 'debt', t: 'Thu hộ chưa nhận', type: 'radio', def: '', server: false, options: [['', 'Tất cả'], ['yes', 'Còn tiền thu hộ']] }],
    actions: `<button class="btn pri" id="sadd">+ Đối tác giao hàng</button>`,
    load: async () => (ships = ok(await sb.from('bh_shippers').select('*').order('name'))),
    keys: r => [r.name, r.phone, r.code], filter: (rows, st) => rows.filter(r => st.debt !== 'yes' || r.debt > 0),
    cols: () => [{ t: 'Mã đối tác', k: 'code' }, { t: 'Tên đối tác', r: r => `<b>${esc(r.name)}</b>` }, { t: 'Điện thoại', k: 'phone' }, { t: 'Tiền thu hộ đang giữ', n: 1, r: r => `<span class="${r.debt > 0 ? 'amber' : ''}">${money(r.debt)}</span>` }],
    empty: 'Chưa có đối tác giao hàng (vd: Giao Hàng Tiết Kiệm, Viettel Post, shipper riêng…)',
    detail: async (r, box, reload) => {
      await detailTabs(box, {
        title: esc(r.name),
        tabs: [['info', 'Thông tin', el => { el.innerHTML = kvGrid([['Mã', esc(r.code)], ['Điện thoại', esc(r.phone || '—')], ['Địa chỉ', esc(r.address || '—')], ['Ghi chú', esc(r.note || '—')], ['Tiền thu hộ đang giữ', money(r.debt)]]); }],
          ['vd', 'Vận đơn', async el => { const v = ok(await sb.from('bh_invoices').select('*').eq('shipper_id', r.id).order('created_at', { ascending: false }).limit(200)); el.innerHTML = table(v, [{ t: 'Mã vận đơn', r: x => `<b>${esc(x.code)}</b>` }, { t: 'Thời gian', r: x => dt(x.created_at) }, { t: 'Người nhận', r: x => esc((x.delivery || {}).receiver || x.customer_name) }, { t: 'Phí giao', n: 1, r: x => money(x.ship_fee) }, { t: 'Thu hộ', n: 1, r: x => money(x.cod) }, { t: 'Trạng thái', r: x => badge(...(DST[x.delivery_status] || ['—', ''])) }], { empty: 'Chưa có vận đơn' }).html; }]],
        actions: `${isK && r.phone ? `<a class="btn ol" href="https://zalo.me/${esc(String(r.phone).replace(/\D/g, ''))}" target="_blank" rel="noopener">Nhắn Zalo</a>` : ''}${isAdmin() ? '<button class="btn danger ghost" data-a="del">Xóa</button>' : ''}<button class="btn pri" data-a="edit">Cập nhật</button>`,
        bind: el => {
          $('.dact [data-a=edit]', el).onclick = () => shipperForm(r, reload);
          const d = $('.dact [data-a=del]', el); if (d) d.onclick = async () => { if (!await confirmBox(`Xóa đối tác <b>${esc(r.name)}</b>?`, 'Xóa')) return; try { ok(await sb.from('bh_shippers').delete().eq('id', r.id)); toast('Đã xóa'); reload(); } catch (e) { fail(e); } };
        }
      });
    },
    bind: (root, api) => { $('#sadd', root).onclick = () => shipperForm(null, api.reload); }
  });
}
export function shipperForm(r, after) {
  r = r || {};
  const sh = openModal(`${modalHead(r.id ? 'Sửa đối tác giao hàng' : 'Thêm đối tác giao hàng')}<form id="sf"><label class="f"><span>Tên đối tác *</span><input name="name" value="${esc(r.name || '')}"></label><label class="f"><span>Điện thoại</span><input name="phone" value="${esc(r.phone || '')}"></label><label class="f"><span>Địa chỉ</span><input name="address" value="${esc(r.address || '')}"></label><label class="f"><span>Ghi chú</span><input name="note" value="${esc(r.note || '')}"></label><p class="err" id="serr"></p></form><div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="sok">Lưu</button></div>`);
  $('#sok', sh).onclick = async e => {
    const f = $('#sf', sh), row = { name: f.elements.name.value.trim(), phone: f.elements.phone.value.trim(), address: f.elements.address.value.trim(), note: f.elements.note.value.trim() };
    if (!row.name) { $('#serr', sh).textContent = 'Nhập tên đối tác'; return; }
    busy(e.target, true);
    try { const res = r.id ? ok(await sb.from('bh_shippers').update(row).eq('id', r.id).select().single()) : ok(await sb.from('bh_shippers').insert(row).select().single()); closeModal(); toast('Đã lưu'); after && after(res); } catch (er) { $('#serr', sh).textContent = er.message; busy(e.target, false); }
  };
}

// ======================= NHÓM KHÁCH HÀNG =======================
export async function pageCustomerGroups(m) {
  await loadCustomers();
  const draw = async () => {
    const gs = ok(await sb.from('bh_customer_groups').select('*').order('name'));
    const names = [...new Set([...gs.map(g => g.name), ...uniqGroups(S.customers)])].sort();
    const rows = names.map(n => ({ name: n, g: gs.find(x => x.name === n), cnt: S.customers.filter(c => c.grp === n).length, total: S.customers.filter(c => c.grp === n).reduce((s, c) => s + c.total_spent, 0) }));
    const tb = table(rows, [{ t: 'Tên nhóm', r: x => `<b>${esc(x.name)}</b>` }, { t: 'Ghi chú', r: x => esc((x.g || {}).note || '') }, { t: 'Số khách hàng', n: 1, r: x => x.cnt }, { t: 'Tổng bán', n: 1, r: x => money(x.total) }], { empty: 'Chưa có nhóm khách hàng', onRow: x => groupForm(x, draw) });
    $('#cgl').innerHTML = rows.length ? tb.html : emptyState('Chưa có nhóm khách hàng', 'Tạo nhóm để phân loại khách: khách sỉ, khách VIP, quán cà phê…'); tb.bind($('#cgl'));
  };
  m.innerHTML = `<div class="page"><div class="phead"><h1>Nhóm khách hàng</h1><div class="pact">${can('khach') ? '<button class="btn ol" id="cgadd">+ Nhóm khách hàng</button>' : ''}<a class="btn ol" href="#/khachhang">Danh sách khách hàng</a></div></div><div class="card flush" id="cgl"></div></div>`;
  const a = $('#cgadd'); if (a) a.onclick = () => groupForm(null, draw);
  draw();
}
function groupForm(x, after) {
  const g = x && x.g, old = x ? x.name : '';
  const sh = openModal(`${modalHead(x ? 'Sửa nhóm khách hàng' : 'Thêm nhóm khách hàng')}<label class="f"><span>Tên nhóm</span><input id="gn" value="${esc(old)}"></label><label class="f"><span>Ghi chú</span><input id="gnote" value="${esc((g || {}).note || '')}"></label><p class="err" id="gerr"></p>
    <div class="mfoot">${x ? '<button class="btn danger ghost" id="gdel">Xóa nhóm</button>' : ''}<button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="gok">Lưu</button></div>`);
  $('#gok', sh).onclick = async () => {
    const n = $('#gn', sh).value.trim(); if (!n) { $('#gerr', sh).textContent = 'Nhập tên nhóm'; return; }
    try {
      if (g) ok(await sb.from('bh_customer_groups').update({ name: n, note: $('#gnote', sh).value.trim() }).eq('id', g.id)); else ok(await sb.from('bh_customer_groups').upsert({ name: n, note: $('#gnote', sh).value.trim() }, { onConflict: 'name' }));
      if (old && old !== n) ok(await sb.from('bh_customers').update({ grp: n }).eq('grp', old));
      closeModal(); toast('Đã lưu'); await loadCustomers(); after();
    } catch (e) { $('#gerr', sh).textContent = e.message; }
  };
  const d = $('#gdel', sh); if (d) d.onclick = async () => { if (!await confirmBox(`Xóa nhóm <b>${esc(old)}</b>? Khách trong nhóm vẫn còn, chỉ không thuộc nhóm nào.`, 'Xóa')) return; try { if (g) ok(await sb.from('bh_customer_groups').delete().eq('id', g.id)); ok(await sb.from('bh_customers').update({ grp: '' }).eq('grp', old)); closeModal(); await loadCustomers(); after(); } catch (e) { fail(e); } };
}

// ======================= GỬI TIN CHĂM SÓC KHÁCH HÀNG =======================
export const CARE = { ids: null };
export async function pageCare(m) {
  await loadCustomers();
  const camps = ok(await sb.from('bh_campaigns').select('*').order('created_at', { ascending: false }).limit(50));
  if (CARE.ids) { const ids = CARE.ids; CARE.ids = null; return careEditor(m, { name: '', message: 'Chào {ten}, cửa hàng ' + (S.shop.name || '') + ' có ưu đãi mới dành cho anh/chị…', filter: { ids } }); }
  m.innerHTML = `<div class="page"><div class="care-hero"><div><h1>Gửi tin nhắn chăm sóc khách hàng</h1><p class="mute">Nhắc khách quay lại, báo hàng mới, chúc mừng sinh nhật… Soạn 1 lần, mở Zalo của từng khách để gửi.</p>
    <ul class="care-li"><li>${icon('up')} Nhắc khách quay lại, tăng doanh thu</li><li>${icon('users')} Lọc khách theo nhóm, sinh nhật, lâu chưa mua, đang nợ</li><li>${icon('chat')} Tin nhắn tự điền tên từng khách</li></ul>
    <button class="btn pri xl" id="cnew">Tạo đợt gửi tin →</button></div></div>
    <div class="card flush"><div class="chead pad"><h2>Các đợt gửi tin</h2></div>${table(camps, [{ t: 'Tên đợt', r: c => `<b>${esc(c.name)}</b>` }, { t: 'Ngày tạo', r: c => dt(c.created_at) }, { t: 'Đã gửi', n: 1, r: c => c.sent.length }], { empty: 'Chưa có đợt gửi tin', onRow: c => careEditor(m, c) }).html}</div>
    <p class="mute small">Tin được gửi bằng Zalo của chính anh/chị (mở Zalo trên máy, dán tin và bấm gửi). Gửi tin tự động hàng loạt cần tài khoản Zalo OA (Official Account) có phí.</p></div>`;
  const tb = table(camps, [{ t: '' }], { onRow: c => careEditor(m, c) }); tb.bind($('.card.flush', m));
  $('#cnew').onclick = () => careEditor(m, { name: 'Đợt gửi ' + new Date().toLocaleDateString('vi-VN'), message: 'Chào {ten}, cửa hàng ' + (S.shop.name || '') + ' có hàng mới về, mời anh/chị ghé xem ạ!', filter: {} });
}
async function careEditor(m, c) {
  const f = c.filter || {};
  const groups = uniqGroups(S.customers);
  const pick = () => S.customers.filter(x => x.phone && (f.ids ? f.ids.includes(x.id) : (!f.grp || x.grp === f.grp) && (!f.bday || (x.birthday && +x.birthday.slice(5, 7) === new Date().getMonth() + 1))
    && (!f.idle || !x.last_tx_at || Date.now() - new Date(x.last_tx_at) > f.idle * 864e5) && (!f.debt || x.debt > 0)));
  const sent = new Set(c.sent || []);
  m.innerHTML = `<div class="page"><div class="phead"><h1><a href="#/chamsoc" class="back">‹</a> ${c.id ? esc(c.name) : 'Tạo đợt gửi tin'}</h1></div>
    <div class="grid2 wide-l"><div class="card"><h2>Danh sách khách nhận tin <span class="mute" id="ccnt"></span></h2><div id="clist"></div></div>
    <div class="card"><label class="f"><span>Tên đợt gửi</span><input id="cn" value="${esc(c.name)}"></label>
      ${f.ids ? `<p class="mute small">Gửi cho ${f.ids.length} khách đã chọn.</p>` : `<label class="f"><span>Nhóm khách hàng</span><select id="cg"><option value="">Tất cả</option>${groups.map(g => `<option${f.grp === g ? ' selected' : ''}>${esc(g)}</option>`).join('')}</select></label>
      <label class="chk"><input type="checkbox" id="cb"${f.bday ? ' checked' : ''}> Sinh nhật trong tháng này</label>
      <label class="f"><span>Lâu chưa mua (ngày)</span><input id="ci" inputmode="numeric" value="${f.idle || ''}" placeholder="vd: 30"></label>
      <label class="chk"><input type="checkbox" id="cd"${f.debt ? ' checked' : ''}> Đang nợ cửa hàng</label>`}
      <label class="f"><span>Nội dung tin (dùng {ten} để tự điền tên khách, {no} để điền số nợ)</span><textarea id="cm" rows="6">${esc(c.message)}</textarea></label>
      <div class="mfoot"><button class="btn pri" id="csv">Lưu đợt gửi</button></div></div></div></div>`;
  const draw = () => {
    const l = pick(); $('#ccnt').textContent = `(${l.length} khách · đã gửi ${l.filter(x => sent.has(x.id)).length})`;
    const msg = x => $('#cm').value.replace(/\{ten\}/g, x.name).replace(/\{no\}/g, money(x.debt));
    $('#clist').innerHTML = l.length ? `<div class="tw"><table class="dt"><thead><tr><th>Khách hàng</th><th>Điện thoại</th><th></th></tr></thead><tbody>${l.map(x => `<tr class="${sent.has(x.id) ? 'done' : ''}"><td><b>${esc(x.name)}</b>${sent.has(x.id) ? ' <span class="bdg green">Đã gửi</span>' : ''}</td><td>${esc(x.phone)}</td><td class="n"><button class="btn sm ol" data-copy="${x.id}">Chép tin</button> <a class="btn sm pri" target="_blank" rel="noopener" data-z="${x.id}" href="https://zalo.me/${esc(String(x.phone).replace(/\D/g, ''))}">Mở Zalo</a></td></tr>`).join('')}</tbody></table></div>` : emptyState('Không có khách phù hợp', 'Chỉ khách có số điện thoại mới gửi được.');
    $$('[data-copy]').forEach(b => b.onclick = async () => { const x = l.find(y => y.id === +b.dataset.copy); try { await navigator.clipboard.writeText(msg(x)); toast('Đã chép tin cho ' + x.name); } catch (e) { prompt('Chép tin này:', msg(x)); } });
    $$('[data-z]').forEach(a => a.addEventListener('click', async () => { const x = l.find(y => y.id === +a.dataset.z); try { await navigator.clipboard.writeText(msg(x)); } catch (e) { /* bỏ qua */ } sent.add(x.id); toast('Đã chép tin – dán vào Zalo và gửi'); if (c.id) await sb.from('bh_campaigns').update({ sent: [...sent] }).eq('id', c.id); draw(); }));
  };
  const rd = () => { if (!f.ids) { f.grp = $('#cg').value; f.bday = $('#cb').checked; f.idle = parseInt($('#ci').value) || 0; f.debt = $('#cd').checked; } draw(); };
  $$('#cg,#cb,#ci,#cd,#cm').forEach(i => i && i.addEventListener('input', rd));
  $('#csv').onclick = async () => { try { const row = { name: $('#cn').value.trim() || 'Đợt gửi tin', message: $('#cm').value, filter: f, sent: [...sent] }; if (c.id) ok(await sb.from('bh_campaigns').update(row).eq('id', c.id)); else c.id = ok(await sb.from('bh_campaigns').insert({ ...row, staff: S.me.username }).select().single()).id; toast('Đã lưu đợt gửi'); } catch (e) { fail(e); } };
  draw();
}
