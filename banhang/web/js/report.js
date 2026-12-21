// Báo cáo + Cài đặt (cửa hàng, nhân viên, mật khẩu)
import { S, sb, ok, rpc, api, $, $$, esc, money, qtyF, can, isAdmin, ROLES, PERMS, METHODS, nameOf, toast, fail, openModal, closeModal, modalHead, confirmBox, table, range, rangeBox, bindRange, shortD, barChart, exportXlsx, busy, badge, icon, loadStaff, loadShop, emailOf, parseMoney } from './core.js';

const head = (title, actions = '') => `<div class="phead"><h1>${title}</h1><div class="pact">${actions}</div></div>`;
const RV = { tab: 'ban', rk: 'month', from: range('month')[0], to: range('month')[1] };
const TABS = [['ban', 'Bán hàng'], ['loinhuan', 'Lợi nhuận'], ['hang', 'Hàng hóa'], ['nv', 'Nhân viên'], ['kh', 'Khách hàng'], ['tc', 'Thu chi'], ['kho', 'Tồn kho']];

export async function renderReport(m) {
  if (!can('baocao')) { m.innerHTML = `<div class="page"><div class="card center-t"><h2>Bạn chưa có quyền xem báo cáo</h2></div></div>`; return; }
  const tabs = TABS.filter(t => t[0] !== 'loinhuan' || can('gia_von'));
  m.innerHTML = `<div class="page">${head('Báo cáo', `${rangeBox(RV)}<button class="btn" id="rx">${icon('download')} Xuất Excel</button>`)}
    <div class="tabs scroll">${tabs.map(([k, l]) => `<button class="tab${RV.tab === k ? ' on' : ''}" data-t="${k}">${l}</button>`).join('')}</div><div id="rbody"><div class="center"><div class="spin"></div></div></div></div>`;
  $$('.tab', m).forEach(b => b.onclick = () => { RV.tab = b.dataset.t; $$('.tab', m).forEach(x => x.classList.toggle('on', x === b)); draw(); });
  bindRange(m, RV, load);
  let R, X = [];
  $('#rx').onclick = () => X.length ? exportXlsx('bao-cao-' + RV.tab + '-' + RV.from + '_' + RV.to, X) : toast('Không có dữ liệu để xuất', true);
  async function load() {
    $('#rbody').innerHTML = '<div class="center"><div class="spin"></div></div>';
    try { R = await rpc('bh_report', { p_from: RV.from, p_to: RV.to }); draw(); } catch (e) { $('#rbody').innerHTML = `<p class="err">${esc(e.message)}</p>`; }
  }
  function draw() {
    if (!R) return;
    const b = $('#rbody'), s = R.sum, gv = R.gv;
    let html = '', tb, after;
    if (RV.tab === 'ban') {
      html = `<div class="kpis"><div class="kpi main"><span>Doanh thu thuần</span><b>${money(s.net)}</b><small>Đã trừ trả hàng</small></div><div class="kpi"><span>Số hóa đơn</span><b>${s.count}</b></div><div class="kpi"><span>Giảm giá</span><b>${money(s.discount)}</b></div><div class="kpi"><span>Trả hàng</span><b>${money(s.returns)}</b></div><div class="kpi"><span>Khách còn nợ</span><b class="red">${money(s.debt)}</b></div></div>
        <div class="card"><div class="chead"><h2>Doanh thu thuần theo ngày</h2></div><div id="rchart"></div></div>`;
      const rows = R.byDay;
      tb = table(rows, [{ t: 'Ngày', r: x => shortD(x.d) + '/' + x.d.slice(0, 4) }, { t: 'Hóa đơn', n: 1, r: x => x.cnt }, { t: 'Doanh thu', n: 1, r: x => money(x.rev) }, { t: 'Trả hàng', n: 1, r: x => money(x.ret) }, { t: 'Doanh thu thuần', n: 1, r: x => `<b>${money(x.rev - x.ret)}</b>` }],
        { foot: ['Tổng', s.count, money(s.revenue), money(s.returns), money(s.net)], limit: 400 });
      X = rows.map(x => ({ 'Ngày': x.d, 'Số hóa đơn': x.cnt, 'Doanh thu': x.rev, 'Trả hàng': x.ret, 'Doanh thu thuần': x.rev - x.ret }));
      after = () => barChart($('#rchart'), rows.map(x => ({ l: shortD(x.d), full: 'Ngày ' + shortD(x.d), v: x.rev - x.ret, sub: x.cnt + ' hóa đơn' })));
    } else if (RV.tab === 'loinhuan') {
      const p = s.net - s.cost;
      html = `<div class="kpis"><div class="kpi"><span>Doanh thu thuần</span><b>${money(s.net)}</b></div><div class="kpi"><span>Giá vốn hàng bán</span><b>${money(s.cost)}</b></div><div class="kpi main"><span>Lợi nhuận gộp</span><b>${money(p)}</b><small>${s.net ? Math.round(p / s.net * 100) + '% doanh thu' : ''}</small></div>
        <div class="kpi"><span>Chi phí khác (sổ quỹ)</span><b>${money(otherCost(R))}</b><small>Không tính nhập hàng, trả hàng</small></div><div class="kpi"><span>Lợi nhuận ước tính</span><b class="${p - otherCost(R) < 0 ? 'red' : 'green'}">${money(p - otherCost(R))}</b></div></div>`;
      const rows = R.byDay.filter(x => x.rev || x.ret);
      tb = table(rows, [{ t: 'Ngày', r: x => shortD(x.d) }, { t: 'Doanh thu thuần', n: 1, r: x => money(x.rev - x.ret) }, { t: 'Giá vốn', n: 1, r: x => money(x.cost) }, { t: 'Lợi nhuận gộp', n: 1, r: x => `<b>${money(x.rev - x.ret - x.cost)}</b>` }],
        { foot: ['Tổng', money(s.net), money(s.cost), money(p)], empty: 'Chưa có bán hàng trong kỳ' });
      X = rows.map(x => ({ 'Ngày': x.d, 'Doanh thu thuần': x.rev - x.ret, 'Giá vốn': x.cost, 'Lợi nhuận gộp': x.rev - x.ret - x.cost }));
    } else if (RV.tab === 'hang') {
      const rows = R.byProduct;
      tb = table(rows, [{ t: 'Mã', r: x => esc(x.code || '') }, { t: 'Hàng hóa', r: x => esc(x.name) }, { t: 'SL bán', n: 1, r: x => qtyF(x.qty) + ' ' + esc(x.unit || '') }, { t: 'Doanh thu', n: 1, r: x => money(x.rev) },
        ...(gv ? [{ t: 'Giá vốn', n: 1, r: x => money(x.cost) }, { t: 'Lợi nhuận', n: 1, r: x => `<b>${money(x.rev - x.cost)}</b>` }] : [])],
        { empty: 'Chưa bán hàng trong kỳ', foot: ['', `${rows.length} mặt hàng`, qtyF(rows.reduce((a, x) => a + +x.qty, 0)), money(rows.reduce((a, x) => a + x.rev, 0)), ...(gv ? [money(rows.reduce((a, x) => a + x.cost, 0)), money(rows.reduce((a, x) => a + x.rev - x.cost, 0))] : [])] });
      html = `<p class="mute small">Doanh thu theo hàng chưa trừ giảm giá trên toàn hóa đơn.</p>`;
      X = rows.map(x => ({ 'Mã hàng': x.code, 'Tên hàng': x.name, 'Đơn vị': x.unit, 'SL bán': +x.qty, 'Doanh thu': x.rev, ...(gv ? { 'Giá vốn': x.cost, 'Lợi nhuận': x.rev - x.cost } : {}) }));
    } else if (RV.tab === 'nv') {
      const rows = R.byStaff;
      tb = table(rows, [{ t: 'Nhân viên', r: x => esc(x.name) }, { t: 'Số hóa đơn', n: 1, r: x => x.cnt }, { t: 'Doanh thu', n: 1, r: x => `<b>${money(x.rev)}</b>` }, { t: 'TB / hóa đơn', n: 1, r: x => money(x.rev / Math.max(1, x.cnt)) }], { empty: 'Chưa bán hàng trong kỳ' });
      X = rows.map(x => ({ 'Nhân viên': x.name, 'Số hóa đơn': x.cnt, 'Doanh thu': x.rev }));
    } else if (RV.tab === 'kh') {
      const rows = R.byCustomer;
      html = '<p class="mute small">Top 50 khách mua nhiều nhất (không tính khách lẻ).</p>';
      tb = table(rows, [{ t: 'Khách hàng', r: x => esc(x.name) }, { t: 'Số lần mua', n: 1, r: x => x.cnt }, { t: 'Tiền mua', n: 1, r: x => `<b>${money(x.rev)}</b>` }, { t: 'Nợ phát sinh', n: 1, r: x => money(x.debt) }], { empty: 'Chưa có khách quen mua trong kỳ' });
      X = rows.map(x => ({ 'Khách hàng': x.name, 'Số lần mua': x.cnt, 'Tiền mua': x.rev, 'Nợ phát sinh': x.debt }));
    } else if (RV.tab === 'tc') {
      const cat = R.cashCat || [], thu = cat.filter(x => x.kind === 'thu'), chi = cat.filter(x => x.kind === 'chi');
      html = `<div class="kpis">${R.byMethod.map(x => `<div class="kpi"><span>${METHODS[x.method] || x.method}</span><b>${money(x.thu - x.chi)}</b><small>Thu ${money(x.thu)} · Chi ${money(x.chi)}</small></div>`).join('') || '<p class="mute">Chưa có thu chi trong kỳ.</p>'}<div class="kpi"><span>Tiền nhập hàng trong kỳ</span><b>${money(R.purchases)}</b></div></div>`;
      if (R.cashCat) {
        tb = table([...thu, ...chi], [{ t: 'Loại', r: x => x.kind === 'thu' ? badge('Thu', 'green') : badge('Chi', 'red') }, { t: 'Nội dung', r: x => esc(x.category) }, { t: 'Số phiếu', n: 1, r: x => x.cnt }, { t: 'Số tiền', n: 1, r: x => `<b>${money(x.amt)}</b>` }], { empty: 'Chưa có phiếu thu/chi' });
        X = cat.map(x => ({ 'Loại': x.kind === 'thu' ? 'Thu' : 'Chi', 'Nội dung': x.category, 'Số phiếu': x.cnt, 'Số tiền': x.amt }));
      } else X = [];
    } else if (RV.tab === 'kho') {
      const k = R.stock;
      html = `<div class="kpis"><div class="kpi"><span>Số mặt hàng</span><b>${k.items}</b></div><div class="kpi"><span>Tổng số lượng tồn</span><b>${qtyF(k.qty)}</b></div>${gv ? `<div class="kpi main"><span>Giá trị tồn theo giá vốn</span><b>${money(k.value)}</b></div>` : ''}<div class="kpi"><span>Giá trị tồn theo giá bán</span><b>${money(k.retail)}</b></div></div>
        <p class="mute small">Tồn kho tính tại thời điểm hiện tại. Xem chi tiết từng mặt hàng ở mục <a href="#/hanghoa">Hàng hóa</a>.</p>`;
      X = [{ 'Số mặt hàng': k.items, 'Tổng tồn': +k.qty, ...(gv ? { 'Giá trị vốn': k.value } : {}), 'Giá trị bán': k.retail }];
    }
    b.innerHTML = html + (tb ? `<div class="card flush">${tb.html}</div>` : '');
    if (after) after();
  }
  load();
}
const otherCost = R => (R.cashCat || []).filter(x => x.kind === 'chi' && !['Chi tiền nhập hàng', 'Trả nợ nhà cung cấp', 'Trả tiền khách trả hàng'].includes(x.category)).reduce((s, x) => s + x.amt, 0)
  - (R.cashCat || []).filter(x => x.kind === 'thu' && !['Thu tiền bán hàng', 'Thu nợ khách hàng', 'Góp vốn'].includes(x.category)).reduce((s, x) => s + x.amt, 0);

// ======================= CÀI ĐẶT =======================
const CV = { tab: 'shop' };
export async function renderSettings(m) {
  const tabs = [['shop', 'Cửa hàng'], ['staff', 'Nhân viên'], ['me', 'Tài khoản của tôi']].filter(t => t[0] === 'me' || isAdmin());
  if (!tabs.find(t => t[0] === CV.tab)) CV.tab = 'me';
  m.innerHTML = `<div class="page">${head('Cài đặt')}<div class="tabs">${tabs.map(([k, l]) => `<button class="tab${CV.tab === k ? ' on' : ''}" data-t="${k}">${l}</button>`).join('')}</div><div id="sbody"></div></div>`;
  $$('.tab', m).forEach(b => b.onclick = () => { CV.tab = b.dataset.t; renderSettings(m); });
  const b = $('#sbody');
  if (CV.tab === 'shop') {
    const sh = S.shop, bk = sh.bank || {};
    b.innerHTML = `<form class="card fgrid" id="shf">
      <h2 class="span2">Thông tin in trên hóa đơn</h2>
      <label class="f span2"><span>Tên cửa hàng</span><input name="name" value="${esc(sh.name || '')}"></label>
      <label class="f"><span>Địa chỉ</span><input name="address" value="${esc(sh.address || '')}"></label>
      <label class="f"><span>Điện thoại</span><input name="phone" value="${esc(sh.phone || '')}"></label>
      <label class="f span2"><span>Lời chào cuối hóa đơn</span><input name="footer" value="${esc(sh.footer || 'Cảm ơn quý khách, hẹn gặp lại!')}"></label>
      <label class="f"><span>Khổ giấy in</span><select name="paper">${[['80mm', 'Máy in nhiệt 80mm'], ['58mm', 'Máy in nhiệt 58mm'], ['A5', 'Giấy A5'], ['A4', 'Giấy A4']].map(([k, l]) => `<option value="${k}"${(sh.paper || '80mm') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="chk"><input type="checkbox" name="neg" ${sh.allowNegative !== false ? 'checked' : ''}> Cho phép bán khi hết hàng (tồn âm)</label>
      <h2 class="span2">Tài khoản nhận chuyển khoản (hiện mã QR)</h2>
      <label class="f"><span>Ngân hàng</span><select name="bin"><option value="">— Chọn ngân hàng —</option>${BANKS.map(([c, n]) => `<option value="${c}"${bk.bin === c ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="f"><span>Số tài khoản</span><input name="acc" value="${esc(bk.acc || '')}" inputmode="numeric"></label>
      <label class="f span2"><span>Tên chủ tài khoản</span><input name="accname" value="${esc(bk.name || '')}" placeholder="VIET HOA KHONG DAU"></label>
      <p class="mute small span2">Khi khách chọn Chuyển khoản, màn hình bán hàng và hóa đơn in sẽ có mã QR đúng số tiền.</p>
      <div class="span2 mfoot"><button class="btn pri" id="shs">Lưu cài đặt</button></div></form>`;
    $('#shf').onsubmit = async e => {
      e.preventDefault(); const f = e.target, g = n => f.elements[n].value.trim();
      const v = { ...S.shop, name: g('name'), address: g('address'), phone: g('phone'), footer: g('footer'), paper: g('paper'), allowNegative: f.elements.neg.checked, bank: { bin: g('bin'), acc: g('acc'), name: g('accname').toUpperCase() } };
      busy($('#shs'), true);
      try { ok(await sb.from('bh_settings').upsert({ key: 'shop', value: v })); await loadShop(); toast('Đã lưu cài đặt'); document.title = (S.shop.name || 'Bán hàng'); $('.brand b') && ($('.brand b').textContent = S.shop.name || 'Thảo Nguyên Bán Hàng'); } catch (er) { fail(er); }
      busy($('#shs'), false);
    };
  } else if (CV.tab === 'staff') {
    await loadStaff();
    const tb = table(S.staff, [{ t: 'Tên', r: s => `<b>${esc(s.name)}</b>${s.username === S.me.username ? ' ' + badge('Bạn') : ''}` }, { t: 'Tên đăng nhập', r: s => esc(s.username) }, { t: 'Vai trò', r: s => ROLES[s.role] }, { t: 'Trạng thái', r: s => s.active ? badge('Đang dùng', 'green') : badge('Đã khóa', 'red') }],
      { onRow: s => staffForm(s, () => renderSettings(m)) });
    b.innerHTML = `<div class="card"><div class="chead"><div><h2>Nhân viên</h2><p class="mute small">Mỗi nhân viên có tên đăng nhập và mật khẩu riêng. Bấm vào một người để sửa quyền, đổi mật khẩu hoặc khóa.</p></div><button class="btn pri" id="sadd">+ Thêm nhân viên</button></div></div><div class="card flush">${tb.html}</div>`;
    tb.bind(b); $('#sadd').onclick = () => staffForm(null, () => renderSettings(m));
  } else {
    b.innerHTML = `<div class="card"><div class="kv"><span>Họ tên</span><b>${esc(S.me.name)}</b><span>Tên đăng nhập</span><b>${esc(S.me.username)}</b><span>Vai trò</span><b>${ROLES[S.me.role]}</b></div></div>
      <form class="card" id="pwf"><h2>Đổi mật khẩu</h2><label class="f"><span>Mật khẩu hiện tại</span><input type="password" name="o" required autocomplete="current-password"></label>
      <label class="f"><span>Mật khẩu mới</span><input type="password" name="n" required minlength="6" autocomplete="new-password"></label><p class="err" id="pwe"></p>
      <div class="mfoot"><button class="btn pri">Đổi mật khẩu</button></div></form>
      <div class="card"><button class="btn danger" id="lout">Đăng xuất</button></div>`;
    $('#pwf').onsubmit = async e => {
      e.preventDefault(); const f = e.target;
      try {
        const a = await sb.auth.signInWithPassword({ email: emailOf(S.me.username), password: f.elements.o.value }); if (a.error) throw new Error('Mật khẩu hiện tại không đúng');
        const r = await sb.auth.updateUser({ password: f.elements.n.value }); if (r.error) throw new Error(r.error.message);
        f.reset(); toast('Đã đổi mật khẩu');
      } catch (er) { $('#pwe').textContent = er.message; }
    };
    $('#lout').onclick = async () => { await sb.auth.signOut(); location.hash = ''; location.reload(); };
  }
}
function staffForm(s, after) {
  const isNew = !s, isOwner = s && s.role === 'owner';
  const perms = (s && s.perms) || {};
  const pv = k => perms[k] === undefined ? (PERMS.find(p => p[0] === k) || [])[2] : perms[k];
  const sh = openModal(`${modalHead(isNew ? 'Thêm nhân viên' : esc(s.name), isNew ? '' : esc(s.username))}
    <form id="stf" class="fgrid"><label class="f"><span>Họ tên *</span><input name="name" value="${esc(s ? s.name : '')}" required></label>
    <label class="f"><span>Tên đăng nhập *</span><input name="username" value="${esc(s ? s.username : '')}" ${isNew ? '' : 'readonly'} autocapitalize="none" placeholder="vd: lan.thu.ngan" required></label>
    <label class="f"><span>${isNew ? 'Mật khẩu *' : 'Đặt mật khẩu mới'}</span><input name="password" type="text" autocomplete="off" placeholder="${isNew ? 'Ít nhất 6 ký tự' : 'Để trống nếu không đổi'}"></label>
    ${isOwner ? '' : `<label class="f"><span>Vai trò</span><select name="role"><option value="staff">Nhân viên</option>${S.me.role === 'owner' ? `<option value="admin"${s && s.role === 'admin' ? ' selected' : ''}>Quản lý (toàn quyền, trừ sửa chủ)</option>` : ''}</select></label>`}
    ${isOwner ? '' : `<div class="span2 perms" id="perms"${s && s.role === 'admin' ? ' hidden' : ''}><h3>Quyền của nhân viên</h3>${PERMS.map(([k, l]) => `<label class="chk"><input type="checkbox" name="p_${k}" ${pv(k) ? 'checked' : ''}> ${l}</label>`).join('')}</div>`}
    <p class="err span2" id="sterr"></p></form>
    <div class="mfoot">${!isNew && !isOwner && s.username !== S.me.username ? `<button class="btn ${s.active ? 'danger ghost' : ''}" id="stlock">${s.active ? 'Khóa tài khoản' : 'Mở khóa'}</button>` : ''}<button class="btn" data-close>Thôi</button><button class="btn pri" id="stsave">Lưu</button></div>`, { wide: true });
  const rs = $('[name=role]', sh); if (rs) rs.onchange = () => { $('#perms', sh).hidden = rs.value === 'admin'; };
  const collect = active => {
    const f = $('#stf', sh), p = {};
    PERMS.forEach(([k]) => { const c = f.elements['p_' + k]; if (c) p[k] = c.checked; });
    return { username: f.elements.username.value.trim().toLowerCase(), name: f.elements.name.value.trim(), password: f.elements.password.value, role: rs ? rs.value : 'owner', perms: p, active };
  };
  $('#stsave', sh).onclick = async e => {
    const d = collect(s ? s.active : true);
    if (!d.name || !d.username) { $('#sterr', sh).textContent = 'Nhập họ tên và tên đăng nhập'; return; }
    busy(e.target, true);
    try { await api('saveStaff', d); closeModal(); toast(isNew ? `Đã tạo tài khoản ${d.username}` : 'Đã lưu'); after(); } catch (er) { $('#sterr', sh).textContent = er.message; busy(e.target, false); }
  };
  const lk = $('#stlock', sh); if (lk) lk.onclick = async () => {
    if (s.active && !await confirmBox(`Khóa tài khoản <b>${esc(s.name)}</b>? Người này sẽ không đăng nhập được nữa.`, 'Khóa')) return;
    try { await api('saveStaff', { ...collect(!s.active), password: '' }); closeModal(); toast(s.active ? 'Đã khóa' : 'Đã mở khóa'); after(); } catch (er) { fail(er); }
  };
}

// Mã ngân hàng (VietQR)
const BANKS = [['970436', 'Vietcombank'], ['970415', 'VietinBank'], ['970418', 'BIDV'], ['970405', 'Agribank'], ['970422', 'MB Bank'], ['970407', 'Techcombank'], ['970416', 'ACB'], ['970432', 'VPBank'], ['970423', 'TPBank'], ['970403', 'Sacombank'], ['970437', 'HDBank'], ['970441', 'VIB'], ['970443', 'SHB'], ['970431', 'Eximbank'], ['970426', 'MSB'], ['970448', 'OCB'], ['970440', 'SeABank'], ['970454', 'Viet Capital Bank'], ['970429', 'SCB'], ['970409', 'Bac A Bank'], ['970452', 'KienlongBank'], ['970428', 'Nam A Bank'], ['970400', 'Saigonbank'], ['970412', 'PVcomBank'], ['970419', 'NCB'], ['970427', 'VietABank'], ['970433', 'VietBank'], ['970430', 'PGBank'], ['970425', 'ABBANK'], ['970406', 'DongA Bank'], ['970449', 'LPBank'], ['970438', 'BaoViet Bank'], ['970414', 'Oceanbank'], ['970424', 'Shinhan Bank'], ['970458', 'UOB'], ['546034', 'CAKE by VPBank'], ['546035', 'Ubank by VPBank'], ['963388', 'Timo'], ['971005', 'Viettel Money'], ['971011', 'VNPT Money']];
export { parseMoney };
