// Nhiều chi nhánh: chuyển hàng, thiết lập chi nhánh, tồn theo chi nhánh
import { S, sb, ok, rpc, $, $$, esc, money, qtyF, can, exportXlsx, icon, scanCode, isAdmin, nameOf, toast, fail, openModal, closeModal, modalHead, confirmBox, dt, busy, badge, listPage, kvGrid, TIME_FILTER, startOf, endOf, table, loadBranches, branchName, myBranches, loadProducts } from './core.js';
import { addPrint, printTransfer } from './print.js';
import { docEditor, noPerm, baseQ } from './goods.js';

const TST = { tam: ['Phiếu tạm', ''], dang_chuyen: ['Đang chuyển', 'amber'], da_nhan: ['Đã nhận', 'green'], huy: ['Đã hủy', 'red'] };
const CH = {};
export async function pageTransfers(m, qs) {
  if (!can('chuyenhang')) return noPerm(m);
  await loadBranches();
  if (S.branches.filter(b => b.active).length < 2) {
    m.innerHTML = `<div class="page"><div class="card emptyst"><b>Cần ít nhất 2 chi nhánh</b><p>Vào Thiết lập → Chi nhánh để thêm chi nhánh mới, sau đó quay lại đây để chuyển hàng.</p>${isAdmin() ? '<a class="btn pri" href="#/caidat" id="gocn" style="margin-top:14px">Thêm chi nhánh</a>' : ''}</div></div>`;
    const g = $('#gocn'); if (g) g.onclick = () => sessionStorage.setItem('tnbh-set-tab', 'cn');
    return;
  }
  if (qs.get('new')) return transferEditor(m);
  const gv = can('gia_von');
  listPage(m, {
    title: 'Chuyển hàng', key: 'chuyenhang', state: CH, placeholder: 'Theo mã phiếu, tên hàng',
    filters: [{ ...TIME_FILTER, def: 'month' },
      { k: 'dir', t: 'Loại phiếu', type: 'checks', def: ['di', 'den'], options: [['di', 'Chuyển đi'], ['den', 'Nhận về']] },
      { k: 'st', t: 'Trạng thái', type: 'checks', def: ['tam', 'dang_chuyen', 'da_nhan'], options: Object.entries(TST).map(([k, v]) => [k, v[0]]) },
      { k: 'ob', t: 'Chi nhánh chuyển/nhận', type: 'select', def: '', server: false, options: [['', 'Tất cả'], ...S.branches.filter(b => b.id !== S.branch).map(b => [String(b.id), b.name])] },
      { k: 'lech', t: 'Nhận hàng', type: 'pills', def: '', server: false, options: [['', 'Tất cả'], ['1', 'Nhận lệch'], ['0', 'Nhận đủ']] }],
    actions: `<a class="btn pri" href="#/chuyenhang?new=1">+ Chuyển hàng</a><button class="btn ol" id="chx">${icon('download')} Xuất file</button>`,
    load: async st => ok(await sb.from('bh_transfers').select('*').or(`from_branch.eq.${S.branch},to_branch.eq.${S.branch}`).gte('created_at', startOf(st.from)).lt('created_at', endOf(st.to)).order('created_at', { ascending: false }).limit(1000)),
    keys: r => [r.code, r.note, ...(r.items || []).map(i => i.name + ' ' + i.code)],
    filter: (rows, st) => rows.filter(r => st.st.includes(r.status) && ((st.dir.includes('di') && r.from_branch === S.branch) || (st.dir.includes('den') && r.to_branch === S.branch))
      && (!st.ob || String(r.from_branch) === st.ob || String(r.to_branch) === st.ob) && (!st.lech || (r.status === 'da_nhan' && (st.lech === '1') === (+r.recv_qty !== +r.total_qty)))),
    bind: (root, api) => { $('#chx', root).onclick = () => exportXlsx('chuyen-hang', api.list().map(r => ({ 'Mã chuyển hàng': r.code, 'Ngày tạo': dt(r.created_at), 'Ngày chuyển': r.sent_at ? dt(r.sent_at) : '', 'Ngày nhận': r.recv_at ? dt(r.recv_at) : '', 'Từ chi nhánh': branchName(r.from_branch), 'Tới chi nhánh': branchName(r.to_branch), 'SL chuyển': +r.total_qty, 'SL nhận': r.status === 'da_nhan' ? +r.recv_qty : '', ...(gv ? { 'Giá trị chuyển': r.total_value } : {}), 'Người tạo': nameOf(r.staff), 'Ghi chú': r.note || '', 'Trạng thái': TST[r.status][0] }))); },
    cols: () => [{ t: 'Mã chuyển hàng', r: r => `<b>${esc(r.code)}</b>` }, { t: 'Ngày chuyển', r: r => r.sent_at ? dt(r.sent_at) : '<span class="mute">Chưa chuyển</span>' }, { t: 'Ngày nhận', r: r => r.recv_at ? dt(r.recv_at) : '' },
      { t: 'Từ chi nhánh', r: r => esc(branchName(r.from_branch)) }, { t: 'Tới chi nhánh', r: r => esc(branchName(r.to_branch)) },
      { t: 'SL chuyển', n: 1, sum: r => +r.total_qty, r: r => qtyF(r.total_qty), f: qtyF }, { t: 'SL nhận', n: 1, r: r => r.status === 'da_nhan' ? `${qtyF(r.recv_qty)}${+r.recv_qty !== +r.total_qty ? ' <span class="red">≠</span>' : ''}` : '' }, { t: 'Người tạo', hide: 1, r: r => esc(nameOf(r.staff)) }, { t: 'Ghi chú', hide: 1, r: r => esc(r.note || '') }, gv && { t: 'Giá trị chuyển', n: 1, sum: r => r.total_value, r: r => money(r.total_value) },
      { t: 'Trạng thái', r: r => badge(...TST[r.status]) }].filter(Boolean),
    empty: 'Chưa có phiếu chuyển hàng. Bấm "+ Chuyển hàng" để chuyển hàng từ chi nhánh này sang chi nhánh khác.',
    detail: (r, box, reload) => {
      setTimeout(() => addPrint(box, () => printTransfer(r)), 0);
      const canRecv = r.status === 'dang_chuyen' && r.to_branch === S.branch, mine = r.from_branch === S.branch;
      box.innerHTML = `<div class="dtitle">${esc(r.code)} ${badge(...TST[r.status])}</div>
        ${kvGrid([['Từ chi nhánh', esc(branchName(r.from_branch))], ['Tới chi nhánh', esc(branchName(r.to_branch))], ['Người tạo', esc(nameOf(r.staff))], ['Ngày tạo', dt(r.created_at)], r.sent_at && ['Ngày chuyển', dt(r.sent_at)], r.recv_at && ['Người nhận', esc(nameOf(r.recv_staff)) + ' · ' + dt(r.recv_at)]])}
        ${table(r.items, [{ t: 'Mã hàng', k: 'code' }, { t: 'Tên hàng', r: i => `${esc(i.name)}${i.serials && i.serials.length ? `<div class="mute small">Serial: ${esc(i.serials.join(', '))}</div>` : ''}` }, { t: 'SL chuyển', n: 1, r: i => qtyF(i.qty) }, r.status === 'da_nhan' && { t: 'SL nhận', n: 1, r: i => `${qtyF(i.recv)}${+i.recv !== +i.qty ? ` <span class="red">(lệch ${qtyF(i.recv - i.qty)})</span>` : ''}` }, gv && { t: 'Giá trị', n: 1, r: i => money(Math.round(i.qty * i.cost)) }].filter(Boolean)).html}
        <div class="totals"><div><span>Tổng SL chuyển</span><b>${qtyF(r.total_qty)}</b></div>${r.status === 'da_nhan' ? `<div><span>Tổng SL nhận</span><b>${qtyF(r.recv_qty)}</b></div>${+r.recv_qty !== +r.total_qty ? `<div><span>Lệch</span><b class="red">${qtyF(r.recv_qty - r.total_qty)}</b></div>` : ''}` : ''}${gv ? `<div class="big"><span>Giá trị chuyển</span><b>${money(r.total_value)}</b></div>` : ''}</div>
        ${r.note ? `<p class="note">Ghi chú: ${esc(r.note)}</p>` : ''}${r.recv_note ? `<p class="note">Ghi chú nhận: ${esc(r.recv_note)}</p>` : ''}
        <div class="dact"><button class="btn" id="txf">${icon('download')} Xuất file</button>${r.from_branch === S.branch ? '<button class="btn" id="tcp">Sao chép</button>' : ''}${r.status === 'tam' && mine ? '<button class="btn" id="tedit">Mở phiếu</button><button class="btn pri" id="tsend">Chuyển hàng</button>' : ''}${canRecv ? '<button class="btn pri" id="trecv">Nhận hàng</button>' : ''}
          ${(r.status === 'tam' && mine) || (r.status === 'dang_chuyen' && (mine || isAdmin())) ? '<button class="btn danger ghost" id="tx">Hủy phiếu</button>' : ''}</div>`;
      const on = (id, fn) => { const b = $(id, box); if (b) b.onclick = fn; };
      on('#tedit', () => { CH.edit = r; location.hash = '#/chuyenhang?new=1'; });
      on('#txf', () => exportXlsx('chuyen-hang-' + r.code, r.items.map(i => ({ 'Mã hàng': i.code, 'Tên hàng': i.name, 'SL chuyển': +i.qty, 'SL nhận': r.status === 'da_nhan' ? +i.recv : '', ...(gv ? { 'Giá chuyển': i.cost, 'Giá trị': Math.round(i.qty * i.cost) } : {}), 'Serial': (i.serials || []).join(', ') }))));
      on('#tcp', () => { CH.copy = { to_branch: r.to_branch, note: '', items: r.items.map(i => ({ product_id: i.product_id, qty: +i.qty })) }; location.hash = '#/chuyenhang?new=1'; });
      on('#tsend', async e => { busy(e.target, true); try { await rpc('bh_transfer_save', { p: { id: r.id, to_branch: r.to_branch, items: r.items, note: r.note, send: true } }); toast('Đã chuyển hàng đi'); S.loaded.p = 0; reload(); } catch (er) { fail(er); busy(e.target, false); } });
      on('#trecv', () => receiveBox(r, reload));
      on('#tx', async () => {
        if (!await confirmBox(`Hủy phiếu <b>${esc(r.code)}</b>?${r.status === 'dang_chuyen' ? ' Hàng sẽ được trả lại kho chi nhánh chuyển.' : ''}`, 'Hủy phiếu')) return;
        try { await rpc('bh_transfer_cancel', { p_id: r.id }); toast('Đã hủy phiếu'); S.loaded.p = 0; reload(); } catch (er) { fail(er); }
      });
    }
  });
}

function receiveBox(r, reload) {
  const rv = r.items.map(i => +i.qty); let f = 'all';
  const F = [['all', 'Tất cả', () => true], ['khop', 'Khớp', k => rv[k] === +r.items[k].qty], ['lech', 'Lệch', k => rv[k] !== +r.items[k].qty]];
  const sh = openModal(`${modalHead('Nhận hàng ' + esc(r.code), 'Từ ' + esc(branchName(r.from_branch)))}
    <div class="row"><div class="srch grow">${icon('search')}<input id="rsq" placeholder="Quét mã vạch hoặc gõ mã hàng rồi Enter để cộng 1 vào SL nhận"></div><button class="btn icon" id="rscan" title="Quét mã">${icon('scan')}</button></div>
    <div class="row" style="margin:6px 0"><div class="dtabs grow" id="rtabs" style="margin:0"></div><button class="btn sm" id="rfull">Nhận đủ tất cả</button><button class="btn sm" id="rzero">Đặt SL nhận về 0</button></div>
    <div class="tw" id="rtw"></div><div id="rsum" class="totals"></div>
    <label class="f"><span>Ghi chú</span><input id="rn" placeholder="Vd: thiếu 1 thùng do vỡ"></label>
    <div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="rok">Nhận hàng</button></div>`, { wide: true });
  const draw = () => {
    $('#rtabs', sh).innerHTML = F.map(([k, t, fn]) => `<button class="dtab${f === k ? ' on' : ''}" data-f="${k}">${t} (${r.items.filter((_, i) => fn(i)).length})</button>`).join('');
    $$('#rtabs .dtab', sh).forEach(b => b.onclick = () => { f = b.dataset.f; draw(); });
    const fn = F.find(x => x[0] === f)[2];
    $('#rtw', sh).innerHTML = `<table class="dt"><thead><tr><th>Hàng hóa</th><th class="n">SL chuyển</th><th class="n">SL nhận</th><th class="n">Lệch</th></tr></thead><tbody>
    ${r.items.map((i, k) => fn(k) ? `<tr><td>${esc(i.name)}<div class="mute small">${esc(i.code)}</div></td><td class="n">${qtyF(i.qty)}</td><td class="n"><input class="sm" inputmode="decimal" data-k="${k}" value="${String(rv[k])}"></td><td class="n ${rv[k] < i.qty ? 'red' : rv[k] > i.qty ? 'green' : ''}">${rv[k] === +i.qty ? '' : qtyF(rv[k] - i.qty)}</td></tr>` : '').join('')}</tbody></table>`;
    $$('#rtw input', sh).forEach(x => x.onchange = () => { rv[+x.dataset.k] = Math.max(0, parseFloat(String(x.value).replace(',', '.')) || 0); draw(); });
    const tq = r.items.reduce((s, i) => s + +i.qty, 0), tr = rv.reduce((s, v) => s + v, 0);
    $('#rsum', sh).innerHTML = `<div><span>Tổng SL chuyển</span><b>${qtyF(tq)}</b></div><div class="big"><span>Tổng SL nhận</span><b>${qtyF(tr)}</b></div>${tr !== tq ? `<div><span>Lệch</span><b class="red">${qtyF(tr - tq)}</b></div>` : ''}`;
  };
  const hit = v => { v = String(v || '').trim(); if (!v) return; const k = r.items.findIndex(i => { const p = S.products.find(x => x.id === i.product_id) || {}; return i.code === v.toUpperCase() || (p.barcode && p.barcode === v); }); if (k < 0) return toast('Hàng mã ' + v + ' không có trong phiếu chuyển', true); rv[k] = hit.used[k] ? rv[k] + 1 : 1; hit.used[k] = 1; draw(); };
  hit.used = {};
  $('#rsq', sh).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); hit(e.target.value); e.target.value = ''; } };
  $('#rscan', sh).onclick = async () => { const c = await scanCode(); if (c) hit(c); };
  $('#rfull', sh).onclick = () => { r.items.forEach((i, k) => { rv[k] = +i.qty; }); draw(); };
  $('#rzero', sh).onclick = () => { rv.fill(0); hit.used = {}; draw(); };
  draw();
  $('#rok', sh).onclick = async e => {
    const items = r.items.map((i, k) => ({ product_id: i.product_id, recv: rv[k] }));
    const diff = r.items.filter((i, k) => rv[k] !== +i.qty).length;
    if (diff && !await confirmBox(`Có <b>${diff}</b> mặt hàng nhận lệch so với số chuyển. Vẫn nhận hàng?`, 'Nhận hàng', false)) return;
    busy(e.target, true);
    try { await rpc('bh_transfer_receive', { p: { id: r.id, items, note: $('#rn', sh).value.trim() } }); closeModal(); toast('Đã nhận hàng vào kho'); S.loaded.p = 0; reload(); } catch (er) { fail(er); busy(e.target, false); }
  };
}

async function transferEditor(m) {
  await loadProducts();
  const ed = CH.edit; CH.edit = null;
  const others = S.branches.filter(b => b.active && b.id !== S.branch);
  const init = { items: [], to: others[0] && others[0].id, note: '' };
  const cp = CH.copy; CH.copy = null;
  if (cp) { init.to = cp.to_branch; init.items = cp.items.map(i => ({ p: S.products.find(p => p.id === i.product_id), qty: +i.qty, serials: [] })).filter(i => i.p); }
  if (ed) { init.id = ed.id; init.to = ed.to_branch; init.note = ed.note; init.items = ed.items.map(i => ({ p: S.products.find(p => p.id === i.product_id), qty: +i.qty, serials: i.serials || [] })).filter(i => i.p); }
  const gv = can('gia_von');
  let dst = {}, redrawAll = null;
  const loadDst = async to => { try { dst = {}; if (to) ok(await sb.from('bh_branch_stock').select('product_id,stock').eq('branch_id', to)).forEach(x => { dst[x.product_id] = +x.stock; }); } catch (e) { /* bỏ qua */ } if (redrawAll) redrawAll(); };
  await loadDst(init.to);
  docEditor(m, {
    title: ed ? 'Sửa phiếu chuyển ' + esc(ed.code) : 'Chuyển hàng', back: '#/chuyenhang', init, filterP: p => p.track_stock && p.kind === 'hang',
    cols: [{ k: 'qty', t: 'SL chuyển', type: 'qty' }, { k: 'dst', t: 'Tồn CN nhận', type: 'show', show: it => `<span class="mute">${qtyF(dst[it.p.id] || 0)}</span>` }], line: gv ? it => it.p.cost * baseQ(it, 'qty') : null, extra: { serial: 'pick' },
    side: D => `<h2>Phiếu chuyển hàng</h2>
      ${kvGrid([['Từ chi nhánh', esc(branchName(S.branch))], ['Người tạo', esc(S.me.name)], ['Số mặt hàng', D.items.length], ['Tổng SL chuyển', qtyF(D.items.reduce((s, i) => s + baseQ(i, 'qty'), 0))], gv && ['Giá trị chuyển', money(D.items.reduce((s, i) => s + Math.round(i.p.cost * baseQ(i, 'qty')), 0))]])}
      <label class="f"><span>Tới chi nhánh</span><select id="tto">${others.map(b => `<option value="${b.id}"${D.to === b.id ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>
      <label class="f"><span>Ghi chú</span><textarea id="tn" rows="2">${esc(D.note || '')}</textarea></label>
      ${D.items.some(i => baseQ(i, 'qty') > i.p.stock) ? '<p class="warnline">Có hàng chuyển nhiều hơn tồn kho của chi nhánh này.</p>' : ''}<p class="err" id="terr"></p>
      <div class="row2"><button class="btn wide" id="tsave"${D.items.length ? '' : ' disabled'}>Lưu tạm</button><button class="btn pri wide" id="tok"${D.items.length ? '' : ' disabled'}>Hoàn thành</button></div>`,
    bindSide: (el, D, redraw) => {
      redrawAll = redraw;
      $('#tto', el).onchange = e => { D.to = +e.target.value; loadDst(D.to); }; $('#tn', el).onchange = e => { D.note = e.target.value; };
      const go = send => async e => {
        busy(e.target, true);
        try {
          const r = await rpc('bh_transfer_save', { p: { id: D.id, to_branch: +$('#tto', el).value, note: $('#tn', el).value, send, items: D.items.map(i => ({ product_id: i.p.id, qty: baseQ(i, 'qty'), serials: i.serials })) } });
          toast(send ? `Đã chuyển hàng – phiếu ${r.code}` : `Đã lưu tạm phiếu ${r.code}`); S.loaded.p = 0; location.hash = '#/chuyenhang';
        } catch (er) { $('#terr', el).textContent = er.message; busy(e.target, false); }
      };
      $('#tsave', el).onclick = go(false); $('#tok', el).onclick = go(true);
    }
  });
}

// ---------------- Thiết lập → Chi nhánh ----------------
export async function branchSettings(b) {
  await loadBranches();
  const draw = () => {
    const t1 = table(S.branches, [{ t: 'Tên chi nhánh', r: x => `<b>${esc(x.name)}</b>${x.id === S.branch ? ' ' + badge('Đang làm việc', 'blue') : ''}` }, { t: 'Địa chỉ', r: x => esc(x.address) }, { t: 'Điện thoại', r: x => esc(x.phone) }, { t: 'Trạng thái', r: x => x.active ? badge('Đang hoạt động', 'green') : badge('Ngừng hoạt động', 'red') }], { onRow: x => form(x) });
    const t2 = table(S.staff.filter(s => s.role !== 'owner' && s.active), [{ t: 'Nhân viên', r: s => `<b>${esc(s.name)}</b> <span class="mute small">${esc(s.username)}</span>` }, { t: 'Chi nhánh làm việc', r: s => s.branches && s.branches.length ? esc(s.branches.map(branchName).filter(Boolean).join(', ')) : '<span class="mute">Tất cả chi nhánh</span>' }], { onRow: s => staffForm(s), empty: 'Chưa có nhân viên (ngoài chủ cửa hàng)' });
    b.innerHTML = `<div class="card"><div class="chead"><h2>Chi nhánh</h2><button class="btn pri" id="bnew">+ Thêm chi nhánh</button></div>
      <p class="mute small">Mỗi chi nhánh có tồn kho, hóa đơn, sổ quỹ riêng. Khi có từ 2 chi nhánh, góc trên màn hình sẽ có ô chọn chi nhánh đang làm việc; báo cáo xem được từng chi nhánh hoặc tất cả.</p>
      <div id="bt1">${t1.html}</div></div>
      <div class="card"><h2>Nhân viên theo chi nhánh</h2><p class="mute small">Chọn chi nhánh mà mỗi nhân viên được làm việc. Không chọn gì = được làm ở mọi chi nhánh.</p>
      <div id="bt2">${t2.html}</div></div>`;
    t1.bind($('#bt1', b)); t2.bind($('#bt2', b));
    $('#bnew', b).onclick = () => form({});
  };
  const form = x => {
    const sh = openModal(`${modalHead(x.id ? 'Sửa chi nhánh' : 'Thêm chi nhánh')}<form class="fgrid" id="bf">
      <label class="f span2"><span>Tên chi nhánh</span><input name="name" required value="${esc(x.name || '')}" placeholder="Vd: Chi nhánh Hà Đông"></label>
      <label class="f span2"><span>Địa chỉ</span><input name="address" value="${esc(x.address || '')}"></label>
      <label class="f"><span>Điện thoại</span><input name="phone" inputmode="tel" value="${esc(x.phone || '')}"></label>
      ${x.id ? `<label class="chk"><input type="checkbox" name="active" ${x.active ? 'checked' : ''}> Đang hoạt động</label>` : ''}
      <p class="err span2" id="berr"></p><div class="mfoot span2"><button type="button" class="btn" data-close>Bỏ qua</button><button class="btn pri">Lưu</button></div></form>`);
    $('#bf', sh).onsubmit = async e => {
      e.preventDefault(); const f = e.target, btn = $('.btn.pri', f); busy(btn, true);
      try {
        await rpc('bh_branch_save', { p: { id: x.id || null, name: f.elements.name.value, address: f.elements.address.value, phone: f.elements.phone.value, active: x.id ? f.elements.active.checked : true } });
        const wasMulti = S.multi; await loadBranches(); closeModal(); toast('Đã lưu chi nhánh');
        if (wasMulti !== S.multi) { S.loaded.p = 0; location.reload(); return; }
        draw();
      } catch (er) { $('#berr', f).textContent = er.message; busy(btn, false); }
    };
  };
  const staffForm = s => {
    const act = S.branches.filter(x => x.active);
    const sh = openModal(`${modalHead('Chi nhánh làm việc', esc(s.name))}<div class="chks col">${act.map(x => `<label class="chk"><input type="checkbox" value="${x.id}" ${s.branches && s.branches.includes(x.id) ? 'checked' : ''}> ${esc(x.name)}</label>`).join('')}</div>
      <p class="mute small">Không chọn chi nhánh nào = được làm việc ở tất cả chi nhánh.</p><div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="sok">Lưu</button></div>`);
    $('#sok', sh).onclick = async e => {
      const ids = $$('input:checked', sh).map(i => +i.value); busy(e.target, true);
      try { await rpc('bh_staff_branches', { p_user: s.username, p_ids: ids.length ? ids : null }); s.branches = ids.length ? ids : null; closeModal(); toast('Đã lưu'); draw(); } catch (er) { fail(er); busy(e.target, false); }
    };
  };
  draw();
}

// Tồn kho theo từng chi nhánh (dùng trong chi tiết hàng hóa)
export async function branchStockHtml(p) {
  if (!S.multi) return '';
  const rows = ok(await sb.from('bh_branch_stock').select('branch_id,stock').eq('product_id', p.id));
  const m = new Map(rows.map(r => [r.branch_id, +r.stock]));
  const list = S.branches.filter(b => b.active || m.get(b.id));
  return `<div class="tw"><table class="dt"><thead><tr><th>Chi nhánh</th><th class="n">Tồn kho</th></tr></thead><tbody>${list.map(b => `<tr${b.id === S.branch ? ' class="on"' : ''}><td>${esc(b.name)}</td><td class="n">${qtyF(m.get(b.id) || 0)}</td></tr>`).join('')}
    <tr class="tsum"><td><b>Tổng</b></td><td class="n"><b>${qtyF(list.reduce((s, b) => s + (m.get(b.id) || 0), 0))}</b></td></tr></tbody></table></div>`;
}

// Ô chọn chi nhánh trên đầu trang (cạnh tên cửa hàng) – luôn hiện, kể cả khi mới có 1 chi nhánh
export function branchSwitcher() {
  const L = myBranches(); if (!L.length && !isAdmin()) return '';
  return `<div class="bsw"><button class="bswbtn" id="bswb" title="Chọn chi nhánh làm việc"><svg class="ic"><use href="#i-home"/></svg><span class="bswn">${esc(branchName(S.branch) || 'Chi nhánh')}</span><svg class="ic sm"><use href="#i-chev"/></svg></button>
    <div class="udrop bswd" hidden><div class="bswh">Chi nhánh làm việc</div>${L.map(b => `<a href="#" data-b="${b.id}"${b.id === S.branch ? ' class="on"' : ''}><b>${esc(b.name)}</b>${b.address ? `<span>${esc(b.address)}</span>` : ''}</a>`).join('')}
    ${isAdmin() ? `<div class="bswf"><button type="button" id="bswadd">+ Thêm chi nhánh</button><a href="#/caidat" id="bswman">Quản lý chi nhánh</a></div>` : ''}</div></div>`;
}
// Thêm chi nhánh nhanh từ ô chọn chi nhánh
export function quickBranchForm() {
  const sh = openModal(`${modalHead('Thêm chi nhánh')}<form class="fgrid" id="qbf">
    <label class="f span2"><span>Tên chi nhánh / cửa hàng</span><input name="name" required placeholder="Vd: Chi nhánh Hà Đông"></label>
    <label class="f span2"><span>Địa chỉ</span><input name="address"></label>
    <label class="f"><span>Điện thoại</span><input name="phone" inputmode="tel"></label>
    <p class="mute small span2">Chi nhánh mới có tồn kho, hóa đơn, sổ quỹ riêng (hàng hóa dùng chung, tồn ban đầu = 0). Muốn chuyển hàng sang thì dùng Hàng hóa → Chuyển hàng.</p>
    <p class="err span2" id="qberr"></p><div class="mfoot span2"><button type="button" class="btn" data-close>Bỏ qua</button><button class="btn pri">Thêm chi nhánh</button></div></form>`);
  $('#qbf', sh).onsubmit = async e => {
    e.preventDefault(); const f = e.target, btn = $('.btn.pri', f); busy(btn, true);
    try {
      await rpc('bh_branch_save', { p: { id: null, name: f.elements.name.value.trim(), address: f.elements.address.value.trim(), phone: f.elements.phone.value.trim(), active: true } });
      toast('Đã thêm chi nhánh'); S.loaded.p = 0; setTimeout(() => location.reload(), 500);
    } catch (er) { $('#qberr', f).textContent = er.message; busy(btn, false); }
  };
}
export function bindBranchSwitcher(onChange) {
  const btn = $('#bswb'); if (!btn) return;
  const d = $('.bswd');
  btn.onclick = e => { e.stopPropagation(); $$('.udrop, .ndrop').forEach(x => { if (x !== d) x.hidden = true; }); d.hidden = !d.hidden; };
  d.onclick = e => e.stopPropagation();
  const add = $('#bswadd'); if (add) add.onclick = () => { d.hidden = true; quickBranchForm(); };
  const man = $('#bswman'); if (man) man.onclick = () => { d.hidden = true; sessionStorage.setItem('tnbh-set-tab', 'cn'); if (location.hash === '#/caidat') onChange(); };
  document.addEventListener('click', () => { d.hidden = true; });
  $$('a[data-b]', d).forEach(a => a.onclick = async e => {
    e.preventDefault(); d.hidden = true; const id = +a.dataset.b; if (id === S.branch) return;
    try {
      await rpc('bh_set_branch', { p_id: id });
      S.branch = id; S.me.branch_id = id; S.rb = id; S.loaded.p = 0;
      $('.bswn').textContent = branchName(id); $$('a[data-b]', d).forEach(x => x.classList.toggle('on', +x.dataset.b === id));
      toast('Đang làm việc tại ' + branchName(id)); onChange();
    } catch (er) { fail(er); }
  });
}
