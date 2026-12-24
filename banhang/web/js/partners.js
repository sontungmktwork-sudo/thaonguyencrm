// Đối tác: Khách hàng, Nhà cung cấp, Đối tác giao hàng
import { modalBox, moneyInputs, norm, S, sb, ok, rpc, $, $$, esc, money, qtyF, can, isAdmin, METHODS, toast, fail, openModal, closeModal, modalHead, confirmBox, table, loadCustomers, loadSuppliers, dt, dOnly, exportXlsx, readXlsx, parseMoney, busy, badge, stBadge, icon, listPage, detailTabs, kvGrid, DST, inTime, inRange, match, emptyState , tierOf } from './core.js';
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
      { t: 'Nợ cần thu hiện tại', n: 1, r: r => `<span class="${r.debt > 0 ? 'red b' : r.debt < 0 ? 'green' : 'mute'}">${money(r.debt)}</span>` }, { t: 'Tổng bán', n: 1, r: r => money(r.total_gross) }, { t: 'Tổng bán trừ trả hàng', n: 1, r: r => money(r.total_spent) }, { t: 'Ngày giao dịch cuối', hide: 1, r: r => r.last_tx_at ? dt(r.last_tx_at) : '' }, { t: 'Điểm hiện tại', n: 1, hide: 1, r: r => qtyF(r.points || 0) }]
      : [{ t: 'Mã nhà cung cấp', r: r => esc(r.code) }, { t: 'Tên nhà cung cấp', r: r => esc(r.name) }, { t: 'Điện thoại', r: r => esc(r.phone) }, { t: 'Email', r: r => esc(r.email) }, { t: 'Nợ cần trả hiện tại', n: 1, r: r => `<span class="${r.debt > 0 ? 'red b' : r.debt < 0 ? 'green' : 'mute'}">${money(r.debt)}</span>` }, { t: 'Tổng mua', n: 1, r: r => money(r.total_bought) }],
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
async function partnerDetail(type, r, box, after, pbs, start) {
  const isK = type === 'kh', canEdit = isK ? can('khach') : (can('nhap') || can('khach'));
  await detailTabs(box, { start,
    title: `${esc(r.name)} <span class="mute">${esc(r.code)}</span><div class="cdsum"><span>Nợ: <b class="${r.debt > 0 ? 'red' : ''}">${money(r.debt || 0)}</b></span><span>${isK ? 'Tổng bán trừ trả hàng' : 'Tổng mua'}: <b>${money(isK ? r.total_spent || 0 : r.total_bought || 0)}</b></span>${isK && r.phone ? `<span>ĐT: <b>${esc(r.phone)}</b></span>` : ''}</div>`,
    tabs: [
      ['info', 'Thông tin', el => { el.innerHTML = kvGrid([[isK ? 'Mã khách hàng' : 'Mã nhà cung cấp', esc(r.code)], ['Tên', esc(r.name)], isK && ['Loại khách', r.kind === 'congty' ? 'Công ty' : 'Cá nhân'], isK && r.debt_limit != null && ['Hạn mức nợ', money(r.debt_limit)], (r.company || r.tax_code) && ['Công ty / MST', esc([r.company, r.tax_code].filter(Boolean).join(' – '))], isK && ['Ngày giao dịch cuối', r.last_tx_at ? dt(r.last_tx_at) : '—'], isK && ['Điểm hiện tại', qtyF(r.points || 0)], ['Điện thoại', esc(r.phone || '—')], ['Email', esc(r.email || '—')], ['Nhóm', esc(r.grp || '—')], isK && ['Ngày sinh', r.birthday ? dOnly(r.birthday) : '—'], isK && ['Giới tính', esc(r.gender || '—')], isK && ['Bảng giá', esc((pbs.find(b => b.id === r.pricebook_id) || {}).name || 'Bảng giá chung')], ['Địa chỉ', esc(r.address || '—')], ['Ghi chú', esc(r.note || '—')], ['Nợ hiện tại', `<span class="${r.debt > 0 ? 'red' : ''}">${money(r.debt)}</span>`], [isK ? 'Tổng bán' : 'Tổng mua', money(isK ? r.total_gross : r.total_bought)], isK && ['Tổng bán trừ trả hàng', money(r.total_spent)]]); }],
      ...(isK ? [['einv', 'Thông tin xuất hóa đơn', el => {
        const v = r.invoice_info || {}, ro = canEdit ? '' : ' disabled';
        const f = (k, l, ph = '', val = v[k]) => `<label class="f"><span>${l}</span><input name="${k}" value="${esc(val || '')}" placeholder="${esc(ph)}"${ro}></label>`;
        el.innerHTML = `<form class="fgrid" id="einf"><div class="f span2"><span>Loại khách</span><div class="row"><label class="chk"><input type="radio" name="kind" value="canhan"${r.kind !== 'congty' ? ' checked' : ''}${ro}> Cá nhân / Hộ kinh doanh</label><label class="chk"><input type="radio" name="kind" value="congty"${r.kind === 'congty' ? ' checked' : ''}${ro}> Doanh nghiệp</label></div></div>
          ${f('buyer', 'Tên người mua', 'Nhập tên người mua')}${f('company', 'Tên đơn vị', 'Nhập tên đơn vị', r.company)}${f('tax_code', 'Mã số thuế', 'Nhập mã số thuế', r.tax_code)}${f('cccd', 'Số CMND/CCCD', 'Số CMND/CCCD người mua')}
          ${f('passport', 'Số hộ chiếu')}${f('email', 'Email', 'email@example.com')}${f('address', 'Địa chỉ')}${f('phone', 'Số điện thoại')}${f('province', 'Tỉnh/Thành phố')}${f('ward', 'Phường/Xã')}${f('bank', 'Tên ngân hàng')}${f('acc', 'STK ngân hàng')}
          ${canEdit ? '<div class="mfoot span2"><button class="btn pri">Lưu</button></div>' : ''}</form>`;
        const fm = $('#einf', el); fm.onsubmit = async e => {
          e.preventDefault(); const g = n => fm.elements[n].value.trim();
          const info = Object.fromEntries(['buyer', 'cccd', 'passport', 'email', 'address', 'phone', 'province', 'ward', 'bank', 'acc'].map(k => [k, g(k)]));
          try { const row = ok(await sb.from('bh_customers').update({ invoice_info: info, company: g('company'), tax_code: g('tax_code'), kind: fm.elements.kind.value }).eq('id', r.id).select().single()); Object.assign(r, row); const i = S.customers.findIndex(x => x.id === r.id); if (i >= 0) S.customers[i] = { ...S.customers[i], ...row }; toast('Đã lưu thông tin xuất hóa đơn'); } catch (er) { fail(er); }
        };
      }]] : []),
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
      ...(can('congno') || can(isK ? 'khach' : 'nhap') ? [['debt', isK ? 'Nợ cần thu từ khách' : 'Nợ cần trả NCC', async el => {
        // Sổ nợ như KiotViet: mỗi chứng từ làm tăng/giảm nợ, cột Dư nợ cộng dồn; dòng cuối là nợ cũ chuyển sang (số dư ban đầu, nhập từ KiotViet…)
        const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
        const d = await rpc('bh_debt_ledger', { p_type: type, p_id: r.id, p_from: '2000-01-01', p_to: today });
        let bal = d.open; const L = (d.rows || []).map(x => { bal += +x.delta; return { ...x, bal }; }).reverse();
        if (d.open) L.push({ t: null, code: '', kind: isK ? 'Nợ cũ chuyển sang (số dư ban đầu)' : 'Nợ cũ chuyển sang (số dư ban đầu)', delta: d.open, bal: d.open, open: true });
        const kindOf = x => x.open ? `<i>${esc(x.kind)}</i>` : esc(x.kind);
        const canAdj = can('congno') || isAdmin();
        el.innerHTML = `<div class="row dtool" style="justify-content:flex-end;gap:6px;margin-bottom:6px">${canAdj ? '<button class="btn sm ol" id="dadj">Điều chỉnh công nợ</button>' : ''}<button class="btn sm ol" id="dxf">${icon('download')} Xuất file công nợ</button></div><div class="debtsum"><div><span>${isK ? 'Nợ cần thu hiện tại' : 'Nợ cần trả hiện tại'}</span><b class="${d.now > 0 ? 'red' : ''}">${money(d.now)}</b></div>${d.open ? `<div><span>Nợ cũ chuyển sang</span><b>${money(d.open)}</b></div>` : ''}<div><span>Số chứng từ</span><b>${(d.rows || []).length}</b></div></div>`
          + table(L, [{ t: 'Mã phiếu', r: x => x.code ? `<b class="lnk">${esc(x.code)}</b>` : '' }, { t: 'Thời gian', r: x => x.t ? dt(x.t) : '' }, { t: 'Loại', r: kindOf },
            { t: 'Giá trị', n: 1, r: x => `<span class="${x.delta > 0 ? 'red' : 'green'}">${x.delta > 0 ? '+' : ''}${money(x.delta)}</span>` },
            { t: isK ? 'Dư nợ khách hàng' : 'Dư nợ cần trả', n: 1, r: x => `<b>${money(x.bal)}</b>` }], { empty: 'Chưa có công nợ' }).html
          + `<p class="mute small">Giá trị dương: làm tăng nợ (${isK ? 'bán chưa thu đủ' : 'nhập chưa trả đủ'}); âm: làm giảm nợ (${isK ? 'thu nợ, khách trả hàng' : 'trả nợ, trả hàng nhập'}).</p>`;
        $('#dxf', el).onclick = () => exportXlsx('cong-no-' + r.code, L.map(x => ({ 'Mã phiếu': x.code || '', 'Thời gian': x.t ? dt(x.t) : '', 'Loại': x.kind, 'Giá trị': x.delta, [isK ? 'Dư nợ khách hàng' : 'Dư nợ cần trả']: x.bal })));
        const ad = $('#dadj', el); if (ad) ad.onclick = () => debtAdjust(type, r, d.now, async () => { await (isK ? loadCustomers() : loadSuppliers()); const n = (isK ? S.customers : S.suppliers).find(x => x.id === r.id); if (n) Object.assign(r, n); after && after(); partnerDetail(type, r, box, after, pbs, 'debt'); });
        $$('b.lnk', el).forEach(b => b.onclick = async () => { const code = b.textContent; if (/^PN/.test(code)) { const x = ok(await sb.from('bh_purchases').select('*').eq('code', code).maybeSingle()); if (x) purchaseDetail(x, null, after); return; } if (/^HD/.test(code)) { const x = ok(await sb.from('bh_invoices').select('id').eq('code', code).maybeSingle()); if (x) invoiceDetail(x.id, null, after); else toast('Không mở được chứng từ (có thể bạn chỉ được xem trong hôm nay)', true); } });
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
// Thông tin + lịch sử mua của 1 khách, mở dạng hộp thoại (từ màn hình bán hàng)
export async function customerCard(id, start = 'info') {
  let r = S.customers.find(c => c.id === id);
  try { r = ok(await sb.from('bh_customers').select('*').eq('id', id).single()); } catch (e) { if (!r) return fail(e); }
  const pbs = await sb.from('bh_pricebooks').select('id,name').then(x => x.data || []).catch(() => []);
  const box = modalBox(esc(r.name), esc(r.code || ''));
  partnerDetail('kh', r, box, async () => { await loadCustomers(); }, pbs, start);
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
    ${isK && isAdmin() ? `<label class="f"><span>Hạn mức nợ <span class="mute small">(để trống = không giới hạn)</span></span><input name="dlim" class="money" value="${r.debt_limit != null ? money(r.debt_limit) : ''}" placeholder="Không giới hạn"></label><label class="f"><span>Số ngày được nợ <span class="mute small">(trống = theo thiết lập chung)</span></span><input name="ddays" inputmode="numeric" value="${r.debt_days != null ? r.debt_days : ''}" placeholder="vd: 30"></label>` : ''}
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
      if (isK && isAdmin()) { row.debt_limit = g('dlim') ? parseMoney(g('dlim')) : null; row.debt_days = String(g('ddays') || '').trim() === '' ? null : Math.max(0, parseInt(g('ddays')) || 0); }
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
  const isK = type === 'kh', tbl = isK ? 'bh_customers' : 'bh_suppliers', label = isK ? 'khách hàng' : 'nhà cung cấp';
  const sh = openModal(`${modalHead(isK ? 'Nhập khách hàng từ file' : 'Nhập nhà cung cấp từ file')}
    <p>Dùng được <b>file xuất từ KiotViet</b> (${isK ? 'Khách hàng' : 'Nhà cung cấp'} → Xuất file) hoặc file mẫu. Cần cột <b>Tên ${label}</b>; nên có Mã, Điện thoại, Địa chỉ, Nhóm, ${isK ? 'Nợ cần thu hiện tại, Tổng bán, Điểm' : 'Nợ cần trả hiện tại, Tổng mua'}.</p>
    <p class="mute small">Trùng <b>mã</b> (hoặc trùng số điện thoại): cập nhật tên, địa chỉ, nhóm… Công nợ${isK ? ', điểm' : ''} chỉ nhập cho ${label} mới (của người đã có thì đổi qua phiếu thu/chi).</p>
    <button class="btn" id="itpl">${icon('download')} Tải về file mẫu</button><label class="drop"><input type="file" id="ifile" accept=".xlsx,.xls,.csv"><span>Chọn file dữ liệu</span></label><div id="ires"></div>`, { wide: true });
  $('#itpl', sh).onclick = () => exportXlsx('mau-' + (isK ? 'khach-hang' : 'nha-cung-cap'), [isK
    ? { 'Mã khách hàng': '', 'Tên khách hàng': 'Nguyễn Văn A', 'Điện thoại': '0901234567', 'Địa chỉ': 'Hà Nội', 'Nhóm khách hàng': 'Khách lẻ', 'Email': '', 'Ngày sinh': '', 'Giới tính': '', 'Nợ cần thu hiện tại': 0, 'Ghi chú': '' }
    : { 'Mã nhà cung cấp': '', 'Tên nhà cung cấp': 'Công ty ABC', 'Điện thoại': '0901234567', 'Địa chỉ': 'Hà Nội', 'Nhóm nhà cung cấp': '', 'Email': '', 'Nợ cần trả hiện tại': 0, 'Ghi chú': '' }]);
  $('#ifile', sh).onchange = async e => {
    const f = e.target.files[0]; if (!f) return; const res = $('#ires', sh); res.innerHTML = '<div class="center"><div class="spin"></div></div>';
    let L;
    try { L = parsePartnerRows(await readXlsx(f), isK); } catch (er) { res.innerHTML = `<p class="err">Không đọc được file: ${esc(er.message)}</p>`; return; }
    if (!L.rows.length) { res.innerHTML = `<p class="err">File không có dòng nào (cần cột "Tên ${label}").</p>`; return; }
    const all = isK ? S.customers : S.suppliers;
    const byCode = new Map(all.filter(x => x.code).map(x => [String(x.code).toUpperCase(), x])), byPhone = new Map(all.filter(x => x.phone).map(x => [x.phone, x]));
    const oldOf = r => (r.code && byCode.get(r.code)) || (r.phone && byPhone.get(r.phone)) || null;
    const upd = L.rows.filter(oldOf), add = L.rows.length - upd.length;
    const debtSum = L.rows.filter(r => !oldOf(r)).reduce((s, r) => s + (r.debt || 0), 0);
    const groups = [...new Set(L.rows.map(r => r.grp).filter(Boolean))];
    res.innerHTML = `<div class="card soft mt"><b>File "${esc(f.name)}"</b>
      <ul class="small"><li><b>${L.rows.length}</b> ${label}: thêm mới <b>${add}</b>, cập nhật <b>${upd.length}</b> (trùng mã hoặc số điện thoại)</li>
      ${groups.length ? `<li>${groups.length} nhóm: ${esc(groups.slice(0, 6).join(', '))}${groups.length > 6 ? '…' : ''}</li>` : ''}
      <li>Tổng ${isK ? 'nợ cần thu' : 'nợ cần trả'} của ${label} mới: <b>${money(debtSum)}</b></li>
      ${L.bad ? `<li class="red">Bỏ qua ${L.bad} dòng thiếu tên</li>` : ''}</ul>
      ${table(L.rows.slice(0, 5), [{ t: 'Mã', r: r => esc(r.code || '(tự động)') }, { t: 'Tên', r: r => esc(r.name) }, { t: 'Điện thoại', r: r => esc(r.phone) }, { t: 'Nhóm', r: r => esc(r.grp) }, { t: isK ? 'Nợ cần thu' : 'Nợ cần trả', n: 1, r: r => money(r.debt) }, { t: isK ? 'Tổng bán' : 'Tổng mua', n: 1, r: r => money(r.total) }]).html}
      <div class="mfoot"><button class="btn pri" id="igo">Nhập ${L.rows.length} ${label}</button></div></div>`;
    $('#igo', sh).onclick = async ev => {
      const b = ev.target; busy(b, true);
      try {
        if (isK && groups.length) {
          const have = new Set(ok(await sb.from('bh_customer_groups').select('name')).map(g => g.name.toLowerCase()));
          const ng = groups.filter(g => !have.has(g.toLowerCase())).map(name => ({ name }));
          if (ng.length) ok(await sb.from('bh_customer_groups').insert(ng));
        }
        const base = r => { const o = { name: r.name, phone: r.phone, address: r.address, grp: r.grp, email: r.email, note: r.note, company: r.company, tax_code: r.tax }; if (isK) { o.gender = r.gender; o.kind = r.kind; if (r.birthday) o.birthday = r.birthday; } return o; };
        const ins = []; let nUpd = 0, nAdd = 0;
        for (const r of L.rows) {
          const old = oldOf(r);
          if (old) { ok(await sb.from(tbl).update(base(r)).eq('id', old.id)); nUpd++; if (nUpd % 20 === 0) b.textContent = `Đang cập nhật… ${nUpd}/${upd.length}`; }
          else { const o = { ...base(r), debt: r.debt }; if (r.code) o.code = r.code; if (isK) { o.total_spent = r.total; o.total_gross = r.gross || r.total; o.points = r.points; if (r.last) o.last_tx_at = r.last; } else o.total_bought = r.total; ins.push(o); }
        }
        for (let i = 0; i < ins.length; i += 200) { ok(await sb.from(tbl).insert(ins.slice(i, i + 200))); nAdd += Math.min(200, ins.length - i); b.textContent = `Đang thêm… ${nAdd}/${ins.length}`; }
        res.innerHTML = `<p class="okmsg">Xong: thêm mới <b>${nAdd}</b>, cập nhật <b>${nUpd}</b> ${label}${L.bad ? `, bỏ qua ${L.bad} dòng thiếu tên` : ''}.</p>`; after();
      } catch (er) { res.insertAdjacentHTML('beforeend', `<p class="err">Lỗi: ${esc(er.message)}. Phần đã nhập vẫn giữ; chọn lại file để nhập tiếp (người đã có sẽ chỉ cập nhật).</p>`); busy(b, false); b.textContent = 'Thử lại'; }
    };
  };
}
// Đọc dòng Excel → khách hàng / nhà cung cấp. Tên cột không phân biệt hoa thường, bỏ phần trong ngoặc
export function parsePartnerRows(rows, isK) {
  const hk = k => norm(String(k).replace(/\(.*?\)/g, '')).replace(/\s+/g, ' ');
  const get = (r, ...names) => { const ks = Object.keys(r).map(k => [hk(k), k]); for (const n of names.map(x => norm(x))) { const f = ks.find(([h, k]) => h === n && r[k] !== '' && r[k] != null); if (f) return r[f[1]]; } return ''; };
  const str = v => String(v ?? '').trim();
  const num = v => typeof v === 'number' ? v : parseMoney(String(v).split(/[.,]\d{1,2}$/)[0]) * (/^\s*-/.test(String(v)) ? -1 : 1);
  const phoneOf = v => { const p = str(v).split(/[,;/]|\s-\s/)[0].replace(/[^\d+]/g, ''); return p.startsWith('+84') ? '0' + p.slice(3) : p.startsWith('84') && p.length >= 11 ? '0' + p.slice(2) : p; };
  const dateOf = v => { if (v === '' || v == null) return null; if (typeof v === 'number') { const d = new Date(Math.round((v - 25569) * 864e5)); return isNaN(d) ? null : d.toISOString(); } const m = str(v).match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s+(\d{1,2}):(\d{2}))?/); if (m) return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)).toISOString(); const d = new Date(str(v)); return isNaN(d) ? null : d.toISOString(); };
  const out = []; let bad = 0;
  for (const r of rows) {
    const name = str(get(r, isK ? 'tên khách hàng' : 'tên nhà cung cấp', 'tên', 'họ tên', 'name')); if (!name) { bad++; continue; }
    const addr = [str(get(r, 'địa chỉ', 'address')), str(get(r, 'phường/xã', 'phường xã')), str(get(r, 'khu vực giao hàng', 'khu vực', 'tỉnh/thành phố'))].filter(Boolean);
    const g = norm(get(r, 'giới tính'));
    const bd = dateOf(get(r, 'ngày sinh'));
    out.push({
      name: name.slice(0, 200), code: str(get(r, isK ? 'mã khách hàng' : 'mã nhà cung cấp', 'mã', 'code')).toUpperCase().slice(0, 60), phone: phoneOf(get(r, 'điện thoại', 'số điện thoại', 'sđt', 'phone')),
      address: [...new Set(addr)].join(', ').slice(0, 300), grp: str(get(r, isK ? 'nhóm khách hàng' : 'nhóm nhà cung cấp', 'nhóm')).split('|')[0].trim(), email: str(get(r, 'email')),
      note: str(get(r, 'ghi chú', 'note')), company: str(get(r, 'công ty', 'tên công ty')), tax: str(get(r, 'mã số thuế', 'mst')),
      gender: g === 'nam' ? 'Nam' : g === 'nu' ? 'Nữ' : '', kind: /cong ty/.test(norm(get(r, 'loại khách', 'loại khách hàng'))) ? 'congty' : 'canhan',
      birthday: bd ? bd.slice(0, 10) : null,
      debt: num(get(r, isK ? 'nợ cần thu hiện tại' : 'nợ cần trả hiện tại', 'nợ hiện tại', 'công nợ', 'nợ')),
      total: num(get(r, isK ? 'tổng bán trừ trả hàng' : 'tổng mua trừ trả hàng', isK ? 'tổng bán' : 'tổng mua')), gross: isK ? num(get(r, 'tổng bán')) : 0,
      points: isK ? Math.round(num(get(r, 'điểm hiện tại', 'điểm'))) : 0, last: dateOf(get(r, 'ngày giao dịch cuối', 'giao dịch cuối'))
    });
  }
  return { rows: out, bad };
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
    const tb = table(rows, [{ t: 'Tên nhóm', r: x => `<b>${esc(x.name)}</b>` }, { t: 'Giảm giá', n: 1, r: x => (x.g || {}).discount_pct ? `<b class="green">${+x.g.discount_pct}%</b>` : '' }, { t: 'Tự động thêm khách', r: x => ruleText((x.g || {}).rule) }, { t: 'Ghi chú', r: x => esc((x.g || {}).note || '') }, { t: 'Số khách hàng', n: 1, r: x => x.cnt }, { t: 'Tổng bán', n: 1, r: x => money(x.total) }], { empty: 'Chưa có nhóm khách hàng', onRow: x => groupForm(x, draw) });
    $('#cgl').innerHTML = rows.length ? tb.html : emptyState('Chưa có nhóm khách hàng', 'Tạo nhóm để phân loại khách: khách sỉ, khách VIP, quán cà phê…'); tb.bind($('#cgl'));
  };
  m.innerHTML = `<div class="page"><div class="phead"><h1>Nhóm khách hàng</h1><div class="pact">${can('khach') ? '<button class="btn ol" id="cgrun" title="Thêm/bỏ khách theo điều kiện của các nhóm tự động">Cập nhật nhóm tự động</button><button class="btn ol" id="cgadd">+ Nhóm khách hàng</button>' : ''}<a class="btn ol" href="#/khachhang">Danh sách khách hàng</a></div></div><div class="card flush" id="cgl"></div></div>`;
  const a = $('#cgadd'); if (a) a.onclick = () => groupForm(null, draw);
  const ra = $('#cgrun'); if (ra) ra.onclick = async e => { busy(e.target, true); try { const r = await rpc('bh_groups_refresh_all'); toast(`Đã cập nhật: thêm ${r.added} khách, bỏ ${r.removed} khách`); await loadCustomers(); draw(); } catch (er) { fail(er); } busy(e.target, false); };
  draw();
}
const ruleText = r => { r = r || {}; if (!r.auto) return '<span class="mute">—</span>'; const c = [r.min_total ? `tổng mua từ ${money(r.min_total)}` : '', r.min_count ? `từ ${r.min_count} hóa đơn` : ''].filter(Boolean).join(' và ') || 'mọi khách'; return esc(c + (r.days ? ` trong ${r.days} ngày gần đây` : '')); };
function groupForm(x, after) {
  const g = x && x.g, old = x ? x.name : '', r = (g && g.rule) || {};
  const sh = openModal(`${modalHead(x ? 'Sửa nhóm khách hàng' : 'Thêm nhóm khách hàng')}
    <div class="fgrid"><label class="f"><span>Tên nhóm</span><input id="gn" value="${esc(old)}"></label><label class="f"><span>Giảm giá cho khách trong nhóm (%)</span><input id="gd" inputmode="decimal" value="${(g || {}).discount_pct ? +g.discount_pct : ''}" placeholder="0 = không giảm"></label>
    <label class="f span2"><span>Ghi chú</span><input id="gnote" value="${esc((g || {}).note || '')}"></label></div>
    <h3>Thêm khách vào nhóm theo điều kiện</h3><label class="chk"><input type="checkbox" id="ga"${r.auto ? ' checked' : ''}> Tự động thêm khách đủ điều kiện</label>
    <div class="fgrid" id="gaf"><label class="f"><span>Tổng mua (trừ trả hàng) từ</span><input class="money" id="gmt" value="${r.min_total ? money(r.min_total) : ''}" placeholder="vd: 10,000,000"></label><label class="f"><span>Số hóa đơn từ</span><input id="gmc" inputmode="numeric" value="${r.min_count || ''}" placeholder="vd: 5"></label>
      <label class="f"><span>Chỉ tính trong (ngày gần đây, 0 = toàn thời gian)</span><input id="gdd" inputmode="numeric" value="${r.days || ''}" placeholder="0"></label><div class="f"><span>&nbsp;</span><label class="chk"><input type="checkbox" id="grm"${r.remove ? ' checked' : ''}> Bỏ khách không còn đủ điều kiện ra khỏi nhóm</label><label class="chk"><input type="checkbox" id="gow"${r.overwrite ? ' checked' : ''}> Chuyển cả khách đang ở nhóm khác</label></div></div>
    <p class="mute small">Giảm giá nhóm được tính tự động ở màn hình bán hàng khi chọn khách trong nhóm (cộng sau các khuyến mại khác). Điều kiện được áp dụng khi bấm "Lưu và cập nhật" hoặc "Cập nhật nhóm tự động", và tự chạy mỗi ngày khi mở Tổng quan.</p>
    <p class="err" id="gerr"></p><div class="mfoot">${x ? '<button class="btn danger ghost" id="gdel">Xóa nhóm</button>' : ''}<button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="gok">Lưu và cập nhật</button></div>`, { wide: true });
  moneyInputs(sh);
  const tg = () => { $('#gaf', sh).style.opacity = $('#ga', sh).checked ? 1 : .45; }; $('#ga', sh).onchange = tg; tg();
  $('#gok', sh).onclick = async e => {
    const n = $('#gn', sh).value.trim(); if (!n) { $('#gerr', sh).textContent = 'Nhập tên nhóm'; return; }
    const row = { name: n, note: $('#gnote', sh).value.trim(), discount_pct: Math.min(100, Math.max(0, parseFloat(String($('#gd', sh).value).replace(',', '.')) || 0)),
      rule: { auto: $('#ga', sh).checked, min_total: parseMoney($('#gmt', sh).value), min_count: parseInt($('#gmc', sh).value) || 0, days: parseInt($('#gdd', sh).value) || 0, remove: $('#grm', sh).checked, overwrite: $('#gow', sh).checked } };
    busy(e.target, true);
    try {
      let gid;
      if (g) { ok(await sb.from('bh_customer_groups').update(row).eq('id', g.id)); gid = g.id; } else { if (n !== old && S.customers.some(c => c.grp === n) || n !== old && (await sb.from('bh_customer_groups').select('id').eq('name', n).then(r => (r.data || []).length))) throw new Error('Đã có nhóm tên ' + n); gid = ok(await sb.from('bh_customer_groups').insert(row).select().single()).id; }
      if (old && old !== n) ok(await sb.from('bh_customers').update({ grp: n }).eq('grp', old));
      let msg = 'Đã lưu nhóm';
      if (row.rule.auto) { const rr = await rpc('bh_group_refresh', { p_id: gid }); msg += ` – thêm ${rr.added} khách${rr.removed ? `, bỏ ${rr.removed} khách` : ''}`; }
      closeModal(); toast(msg); await loadCustomers(); after();
    } catch (er) { $('#gerr', sh).textContent = er.message; busy(e.target, false); }
  };
  const d = $('#gdel', sh); if (d) d.onclick = async () => { if (!await confirmBox(`Xóa nhóm <b>${esc(old)}</b>? Khách trong nhóm vẫn còn, chỉ không thuộc nhóm nào.`, 'Xóa')) return; try { if (g) ok(await sb.from('bh_customer_groups').delete().eq('id', g.id)); ok(await sb.from('bh_customers').update({ grp: '' }).eq('grp', old)); closeModal(); toast('Đã xóa'); await loadCustomers(); after(); } catch (e) { fail(e); } };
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

// Điều chỉnh công nợ (như KiotViet): nhập số nợ sau điều chỉnh, có ghi chú, lưu thành phiếu DCCN trong sổ nợ
function debtAdjust(type, r, cur, done) {
  const isK = type === 'kh';
  const sh = openModal(`${modalHead('Điều chỉnh công nợ', esc(r.name) + ' · ' + esc(r.code))}
    <div class="sumrow"><span>${isK ? 'Nợ cần thu hiện tại' : 'Nợ cần trả hiện tại'}</span><b>${money(cur)}</b></div>
    <label class="f"><span>Số nợ sau điều chỉnh</span><input class="money" id="dan" value="${money(cur)}" inputmode="numeric"></label>
    <div class="sumrow"><span>Chênh lệch</span><b id="dad">0</b></div>
    <label class="f"><span>Ghi chú</span><input id="dano" placeholder="Vd: đối chiếu công nợ cuối tháng"></label><p class="err" id="daerr"></p>
    <div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="daok">Cập nhật</button></div>`);
  const inp = $('#dan', sh);
  const neg = () => /^\s*-/.test(inp.value);
  const val = () => (neg() ? -1 : 1) * parseMoney(inp.value);
  const show = () => { const d = val() - cur; $('#dad', sh).innerHTML = `<span class="${d > 0 ? 'red' : d < 0 ? 'green' : ''}">${d > 0 ? '+' : ''}${money(d)}</span>`; };
  inp.oninput = show; inp.onfocus = () => setTimeout(() => inp.select(), 0); show();
  $('#daok', sh).onclick = async e => {
    busy(e.target, true);
    try { const x = await rpc('bh_debt_adjust', { p: { type, id: r.id, new_debt: val(), note: $('#dano', sh).value.trim() } }); closeModal(); toast('Đã điều chỉnh công nợ ' + x.code); done(); }
    catch (er) { $('#daerr', sh).textContent = er.message; busy(e.target, false); }
  };
}
