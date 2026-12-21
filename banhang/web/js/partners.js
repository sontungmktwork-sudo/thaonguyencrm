// Đối tác: Khách hàng, Nhà cung cấp, Đối tác giao hàng
import { S, sb, ok, rpc, $, $$, esc, money, can, isAdmin, METHODS, toast, fail, openModal, closeModal, modalHead, confirmBox, table, loadCustomers, loadSuppliers, dt, dOnly, exportXlsx, readXlsx, parseMoney, busy, badge, stBadge, icon, listPage, detailTabs, kvGrid, DST } from './core.js';
import { noPerm } from './goods.js';
import { invoiceDetail, purchaseDetail } from './trans.js';

const uniqGroups = rows => [...new Set(rows.map(r => r.grp).filter(Boolean))].sort();
const KHs = {}, NCCs = {}, DTs = {};

export async function pagePartners(m, type) {
  const isK = type === 'kh';
  if (!isK && !can('nhap') && !can('khach')) return noPerm(m);
  const rows0 = isK ? await loadCustomers() : await loadSuppliers();
  const pbs = isK ? ok(await sb.from('bh_pricebooks').select('*').order('name')) : [];
  const canEdit = isK ? can('khach') : (can('nhap') || can('khach'));
  const label = isK ? 'Khách hàng' : 'Nhà cung cấp';
  listPage(m, {
    title: label, state: isK ? KHs : NCCs, placeholder: `Theo mã, tên, số điện thoại`,
    filters: [{ k: 'grp', t: isK ? 'Nhóm khách hàng' : 'Nhóm nhà cung cấp', type: 'radio', def: '', server: false, options: [['', 'Tất cả các nhóm'], ...uniqGroups(rows0).map(g => [g, g])] },
      { k: 'debt', t: isK ? 'Nợ hiện tại' : 'Nợ cần trả hiện tại', type: 'radio', def: '', server: false, options: [['', 'Tất cả'], ['yes', 'Đang có nợ'], ['no', 'Không có nợ']] }],
    actions: `${canEdit ? `<button class="btn pri" id="cadd">+ ${isK ? 'Khách hàng' : 'Nhà cung cấp'}</button><button class="btn" id="cimp">${icon('upload')} Import</button>` : ''}<button class="btn" id="cexp">${icon('download')} Xuất file</button>`,
    load: async () => isK ? S.customers : S.suppliers,
    keys: r => [r.name, r.phone, r.code],
    filter: (rows, st) => rows.filter(r => (!st.grp || r.grp === st.grp) && (st.debt !== 'yes' || r.debt > 0) && (st.debt !== 'no' || r.debt <= 0)),
    cols: () => [{ t: isK ? 'Mã khách hàng' : 'Mã nhà cung cấp', r: r => esc(r.code) }, { t: 'Tên', r: r => `<b>${esc(r.name)}</b>` }, { t: 'Điện thoại', r: r => esc(r.phone) }, ...(isK ? [{ t: 'Nhóm', r: r => esc(r.grp) }] : []), { t: isK ? 'Nợ hiện tại' : 'Nợ cần trả hiện tại', n: 1, r: r => `<span class="${r.debt > 0 ? 'red' : ''}">${money(r.debt)}</span>` }, { t: isK ? 'Tổng bán' : 'Tổng mua', n: 1, r: r => money(isK ? r.total_spent : r.total_bought) }],
    foot: l => ['', `${l.length} ${label.toLowerCase()}`, '', ...(isK ? [''] : []), money(l.reduce((s, r) => s + r.debt, 0)), money(l.reduce((s, r) => s + (isK ? r.total_spent : r.total_bought), 0))],
    empty: rows0.length ? 'Không tìm thấy' : `Chưa có ${label.toLowerCase()}`,
    detail: (r, box, reload) => partnerDetail(type, r, box, async () => { isK ? await loadCustomers() : await loadSuppliers(); reload(); }, pbs),
    bind: (root, api) => {
      const after = async () => { isK ? await loadCustomers() : await loadSuppliers(); api.reload(); };
      const a = $('#cadd', root); if (a) a.onclick = () => partnerForm(type, null, after, pbs);
      const im = $('#cimp', root); if (im) im.onclick = () => importPartners(type, after);
      $('#cexp', root).onclick = () => exportXlsx(isK ? 'khach-hang' : 'nha-cung-cap', api.rows().map(r => ({ 'Mã': r.code, 'Tên': r.name, 'Điện thoại': r.phone, 'Nhóm': r.grp, 'Email': r.email, 'Địa chỉ': r.address, 'Nợ hiện tại': r.debt, [isK ? 'Tổng bán' : 'Tổng mua']: isK ? r.total_spent : r.total_bought, 'Ghi chú': r.note })));
    }
  });
}
async function partnerDetail(type, r, box, after, pbs) {
  const isK = type === 'kh', canEdit = isK ? can('khach') : (can('nhap') || can('khach'));
  await detailTabs(box, {
    title: `${esc(r.name)} <span class="mute">${esc(r.code)}</span>`,
    tabs: [
      ['info', 'Thông tin', el => { el.innerHTML = kvGrid([[isK ? 'Mã khách hàng' : 'Mã nhà cung cấp', esc(r.code)], ['Tên', esc(r.name)], ['Điện thoại', esc(r.phone || '—')], ['Email', esc(r.email || '—')], ['Nhóm', esc(r.grp || '—')], isK && ['Ngày sinh', r.birthday ? dOnly(r.birthday) : '—'], isK && ['Giới tính', esc(r.gender || '—')], isK && ['Bảng giá', esc((pbs.find(b => b.id === r.pricebook_id) || {}).name || 'Bảng giá chung')], ['Địa chỉ', esc(r.address || '—')], ['Ghi chú', esc(r.note || '—')], ['Nợ hiện tại', `<span class="${r.debt > 0 ? 'red' : ''}">${money(r.debt)}</span>`], [isK ? 'Tổng bán' : 'Tổng mua', money(isK ? r.total_spent : r.total_bought)]]); }],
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
      ...(can('quy') ? [['debt', isK ? 'Nợ cần thu từ khách' : 'Nợ cần trả NCC', async el => {
        const c = ok(await sb.from('bh_cash').select('*').eq('partner_type', type).eq('partner_id', r.id).order('created_at', { ascending: false }).limit(300));
        el.innerHTML = table(c, [{ t: 'Mã phiếu', r: x => `<b>${esc(x.code)}</b>` }, { t: 'Thời gian', r: x => dt(x.created_at) }, { t: 'Loại', r: x => esc(x.category) }, { t: 'Chứng từ', r: x => esc(x.ref) }, { t: 'Giá trị', n: 1, r: x => `<span class="${x.kind === 'thu' ? 'green' : 'red'}">${money(x.amount)}</span>` }, { t: '', r: x => x.status === 'done' ? '' : badge('Đã hủy', 'red') }], { empty: 'Chưa có thanh toán' }).html;
      }]] : [])
    ],
    actions: `${isAdmin() ? '<button class="btn danger ghost" data-a="del">Xóa</button>' : ''}${can('quy') && r.debt > 0 ? `<button class="btn" data-a="pay">${isK ? 'Thanh toán (thu nợ)' : 'Thanh toán (trả nợ)'}</button>` : ''}${canEdit ? '<button class="btn pri" data-a="edit">Cập nhật</button>' : ''}`,
    bind: el => {
      const b = a => $(`.dact [data-a=${a}]`, el);
      const e = b('edit'); if (e) e.onclick = () => partnerForm(type, r, after, pbs);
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
export function partnerForm(type, r, after, pbs = []) {
  const isK = type === 'kh', isNew = !r || !r.id, tbl = isK ? 'bh_customers' : 'bh_suppliers';
  r = r || {};
  const groups = uniqGroups(isK ? S.customers : S.suppliers);
  const sh = openModal(`${modalHead(isNew ? (isK ? 'Thêm khách hàng' : 'Thêm nhà cung cấp') : 'Sửa ' + esc(r.name))}
    <form class="fgrid" id="cform"><label class="f"><span>${isK ? 'Mã khách hàng' : 'Mã nhà cung cấp'}</span><input name="code" value="${esc(r.code || '')}" placeholder="Mã mặc định"></label>
    <label class="f"><span>Tên *</span><input name="name" value="${esc(r.name || '')}" required></label>
    <label class="f"><span>Điện thoại</span><input name="phone" inputmode="tel" value="${esc(r.phone || '')}"></label>
    <label class="f"><span>Email</span><input name="email" type="email" value="${esc(r.email || '')}"></label>
    ${isK ? `<label class="f"><span>Ngày sinh</span><input name="birthday" type="date" value="${esc(r.birthday || '')}"></label><label class="f"><span>Giới tính</span><select name="gender">${['', 'Nam', 'Nữ'].map(g => `<option${(r.gender || '') === g ? ' selected' : ''}>${g}</option>`).join('')}</select></label>` : ''}
    <label class="f"><span>Nhóm</span><input name="grp" list="grpl" value="${esc(r.grp || '')}" placeholder="Chọn hoặc gõ nhóm mới"><datalist id="grpl">${groups.map(g => `<option value="${esc(g)}">`).join('')}</datalist></label>
    ${isK ? `<label class="f"><span>Bảng giá áp dụng</span><select name="pb"><option value="">Bảng giá chung</option>${pbs.map(b => `<option value="${b.id}"${r.pricebook_id === b.id ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>` : ''}
    <label class="f span2"><span>Địa chỉ</span><input name="address" value="${esc(r.address || '')}"></label>
    ${isNew ? `<label class="f"><span>${isK ? 'Nợ cũ của khách (nếu có)' : 'Cửa hàng đang nợ (nếu có)'}</span><input name="debt" class="money" placeholder="0"></label>` : ''}
    <label class="f span2"><span>Ghi chú</span><input name="note" value="${esc(r.note || '')}"></label><p class="err span2" id="cerr"></p></form>
    <div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="csave">Lưu</button></div>`, { wide: true });
  $('#csave', sh).onclick = async e => {
    const f = $('#cform', sh), g = n => f.elements[n] ? f.elements[n].value.trim() : undefined;
    if (!g('name')) { $('#cerr', sh).textContent = 'Nhập tên'; return; }
    busy(e.target, true);
    try {
      const row = { name: g('name'), phone: g('phone'), email: g('email'), grp: g('grp'), address: g('address'), note: g('note') };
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
        actions: `${isAdmin() ? '<button class="btn danger ghost" data-a="del">Xóa</button>' : ''}<button class="btn pri" data-a="edit">Cập nhật</button>`,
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
