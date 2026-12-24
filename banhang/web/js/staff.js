// Nhân viên: Danh sách nhân viên, Ca làm việc, Chấm công, Bảng lương
import { branchName, S, sb, ok, rpc, api, $, $$, esc, money, qtyF, parseMoney, isAdmin, ROLES, PERMS, PERM_GROUPS, CS_PERMS, CS_SCOPES, permOf, METHODS, nameOf, toast, fail, openModal, closeModal, modalHead, confirmBox, table, loadStaff, dt, ymd, range, busy, badge, icon, listPage, detailTabs, kvGrid, TIME_FILTER, moneyInputs, exportXlsx, startOf, endOf } from './core.js';
import { noPerm } from './goods.js';

const HR = {};
const SAL_TYPE = { ca: 'Theo ca', ngay: 'Theo ngày công', gio: 'Theo giờ', thang: 'Cố định hàng tháng' };
const TS_ST = { du: ['Đi làm', 'green'], muon: ['Đi muộn', 'amber'], vang: ['Nghỉ không phép', 'red'], phep: ['Nghỉ có phép', ''] };
const tz = d => new Date(d).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

// ======================= DANH SÁCH NHÂN VIÊN =======================
// Hồ sơ nhân viên như KiotViet
function profileForm(el, s, after) {
  const v = s.profile || {}, f = (k, l, t = 'text', ph = '') => `<label class="f"><span>${l}</span><input name="${k}" type="${t}" value="${esc(v[k] || '')}" placeholder="${esc(ph)}"></label>`;
  el.innerHTML = `<form class="fgrid" id="pff">${f('code', 'Mã nhân viên', 'text', 'Tự động nếu để trống')}${f('title', 'Chức danh', 'text', 'Thu ngân, bán hàng, kho…')}${f('phone', 'Số điện thoại', 'tel')}${f('email', 'Email', 'email')}
    ${f('birthday', 'Ngày sinh', 'date')}<label class="f"><span>Giới tính</span><select name="gender"><option value="">—</option>${['Nam', 'Nữ'].map(g => `<option${v.gender === g ? ' selected' : ''}>${g}</option>`).join('')}</select></label>
    ${f('id_no', 'Số CMND/CCCD')}${f('start_date', 'Ngày bắt đầu làm việc', 'date')}<label class="f span2"><span>Địa chỉ</span><input name="address" value="${esc(v.address || '')}"></label>
    <label class="f span2"><span>Ghi chú</span><textarea name="note" rows="2">${esc(v.note || '')}</textarea></label><p class="err span2" id="pferr"></p><div class="mfoot span2"><button class="btn pri">Lưu hồ sơ</button></div></form>`;
  $('#pff', el).onsubmit = async e => {
    e.preventDefault(); const fm = e.target, pf = Object.fromEntries(['code', 'title', 'phone', 'email', 'birthday', 'gender', 'id_no', 'start_date', 'address', 'note'].map(k => [k, fm.elements[k].value.trim()]));
    try { s.profile = await rpc('bh_staff_profile_save', { p_username: s.username, p_profile: pf }); toast('Đã lưu hồ sơ ' + s.profile.code); profileForm(el, s, after); } catch (er) { $('#pferr', el).textContent = er.message; }
  };
}
// Doanh số của nhân viên: tháng này, tháng trước, hóa đơn gần đây
async function staffSales(el, s) {
  const [mf, mt] = range('month'), [lf] = range('lastmonth');
  const inv = ok(await sb.from('bh_invoices').select('id,code,created_at,customer_name,total,status').eq('staff', s.username).gte('created_at', startOf(lf)).lt('created_at', endOf(mt)).order('created_at', { ascending: false }).limit(2000));
  const done = inv.filter(i => i.status === 'done'), thisM = done.filter(i => i.created_at >= startOf(mf)), lastM = done.filter(i => i.created_at < startOf(mf));
  const sum = l => l.reduce((a, i) => a + (+i.total || 0), 0);
  el.innerHTML = `<div class="kpis"><div class="kpi main"><span>Doanh thu tháng này</span><b>${money(sum(thisM))}</b><small>${thisM.length} hóa đơn</small></div><div class="kpi"><span>Tháng trước</span><b>${money(sum(lastM))}</b><small>${lastM.length} hóa đơn</small></div><div class="kpi"><span>TB / hóa đơn (tháng này)</span><b>${money(thisM.length ? Math.round(sum(thisM) / thisM.length) : 0)}</b></div></div>
    <h3>Hóa đơn gần đây</h3>${table(inv.slice(0, 30), [{ t: 'Mã hóa đơn', r: i => `<b>${esc(i.code)}</b>` }, { t: 'Thời gian', r: i => dt(i.created_at) }, { t: 'Khách hàng', r: i => esc(i.customer_name || 'Khách lẻ') }, { t: 'Tổng tiền', n: 1, r: i => money(i.total) }, { t: 'Trạng thái', r: i => i.status === 'done' ? badge('Hoàn thành', 'green') : badge('Đã hủy', 'red') }], { empty: 'Chưa có hóa đơn trong 2 tháng gần đây' }).html}`;
}
// Tạm ứng lương: phiếu chi "Tạm ứng lương", phiếu thu "Thu hồi tạm ứng"; số còn nợ tự trừ khi làm bảng lương
async function staffAdvance(el, s) {
  const [bal, cash] = await Promise.all([rpc('bh_staff_advances'), sb.from('bh_cash').select('*').eq('ref', 'NV:' + s.username).order('created_at', { ascending: false }).limit(200).then(ok)]);
  const owe = +(bal || {})[s.username] || 0;
  el.innerHTML = `<div class="debtsum"><div><span>Tạm ứng còn nợ</span><b class="${owe > 0 ? 'red' : ''}">${money(owe)}</b></div></div>
    <div class="row" style="gap:6px;margin:8px 0"><button class="btn ol" id="adv1">+ Tạm ứng lương</button><button class="btn ol" id="adv2"${owe > 0 ? '' : ' disabled'}>Thu hồi tạm ứng</button></div>
    ${table(cash, [{ t: 'Mã phiếu', r: c => `<b>${esc(c.code)}</b>` }, { t: 'Thời gian', r: c => dt(c.created_at) }, { t: 'Loại', r: c => esc(c.category) }, { t: 'Phương thức', r: c => METHODS[c.method] || '' }, { t: 'Ghi chú', r: c => esc(c.note || '') }, { t: 'Trạng thái', r: c => c.status === 'done' ? badge('Đã thanh toán', 'green') : badge('Đã hủy', 'red') }, { t: 'Giá trị', n: 1, r: c => `<span class="${c.kind === 'chi' ? 'red' : 'green'}">${c.kind === 'chi' ? '+' : '−'}${money(c.amount)}</span>` }], { empty: 'Chưa tạm ứng lần nào' }).html}
    <p class="mute small">Khi tạo bảng lương, số tạm ứng còn nợ sẽ tự điền vào cột “Trừ tạm ứng” (sửa được trước khi chốt).</p>`;
  const form = kind => {
    const sh = openModal(`${modalHead(kind === 'tam_ung' ? 'Tạm ứng lương' : 'Thu hồi tạm ứng', esc(s.name))}<label class="f"><span>Số tiền</span><input class="money" id="ava" value="${kind === 'thu_hoi' ? money(owe) : ''}" inputmode="numeric"></label>
      <label class="f"><span>Phương thức</span><select id="avm">${Object.entries(METHODS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label><label class="f"><span>Ghi chú</span><input id="avn"></label>
      <p class="mute small">Sẽ tạo ${kind === 'tam_ung' ? 'phiếu chi' : 'phiếu thu'} trong sổ quỹ (không tính vào kết quả kinh doanh).</p><p class="err" id="averr"></p><div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="avok">Lưu</button></div>`);
    moneyInputs(sh);
    $('#avok', sh).onclick = async e => { busy(e.target, true); try { const r = await rpc('bh_staff_advance', { p: { username: s.username, kind, amount: parseMoney($('#ava', sh).value), method: $('#avm', sh).value, note: $('#avn', sh).value } }); closeModal(); toast('Đã tạo phiếu ' + r.code); staffAdvance(el, s); } catch (er) { $('#averr', sh).textContent = er.message; busy(e.target, false); } };
  };
  $('#adv1', el).onclick = () => form('tam_ung'); $('#adv2', el).onclick = () => form('thu_hoi');
}

const NV = {};
export async function pageStaff(m) {
  if (!isAdmin()) return noPerm(m);
  let sal = [];
  listPage(m, {
    title: 'Nhân viên', state: NV, placeholder: 'Theo tên, tên đăng nhập',
    filters: [{ k: 'st', t: 'Trạng thái nhân viên', type: 'radio', def: '1', server: false, options: [['1', 'Đang làm việc'], ['0', 'Đã nghỉ'], ['', 'Tất cả']] }],
    actions: `<button class="btn pri" id="sadd">+ Nhân viên</button>`,
    load: async () => { await loadStaff(); sal = ok(await sb.from('bh_salary').select('*')); return S.staff; },
    keys: s => [s.name, s.username, (s.profile || {}).code, (s.profile || {}).phone], filter: (rows, st) => rows.filter(s => !st.st || String(+s.active) === st.st),
    cols: () => [{ t: 'Mã nhân viên', r: s => esc((s.profile || {}).code || '') }, { t: 'Tên đăng nhập', r: s => esc(s.username) }, { t: 'Tên nhân viên', r: s => `<b>${esc(s.name)}</b>${s.username === S.me.username ? ' ' + badge('Bạn') : ''}` }, { t: 'Điện thoại', r: s => esc((s.profile || {}).phone || '') }, { t: 'Chức danh', hide: 1, r: s => esc((s.profile || {}).title || '') }, { t: 'Vai trò', r: s => ROLES[s.role] }, { t: 'Chi nhánh', r: s => s.role === 'owner' || s.role === 'admin' ? '<span class="mute">Mọi chi nhánh</span>' : s.branches && s.branches.length ? esc(s.branches.map(branchName).filter(Boolean).join(', ')) : '<span class="mute">Mọi chi nhánh</span>' }, { t: 'Lương', r: s => { const x = sal.find(y => y.username === s.username); return x ? `${SAL_TYPE[x.type]}: ${money(x.rate)}` : '<span class="mute">Chưa thiết lập</span>'; } }, { t: 'Trạng thái', r: s => s.active ? badge('Đang làm việc', 'green') : badge('Đã nghỉ', 'red') }],
    detail: (s, box, reload) => detailTabs(box, {
      title: `${esc(s.name)} <span class="mute">${esc(s.username)}</span>`,
      tabs: [
        ['info', 'Thông tin', el => { el.innerHTML = kvGrid([['Tên đăng nhập', esc(s.username)], ['Tên nhân viên', esc(s.name)], ['Vai trò', ROLES[s.role]], ['Ngày tạo', dt(s.created_at)], ['Trạng thái', s.active ? 'Đang làm việc' : 'Đã nghỉ']]) + (s.role === 'staff' ? permSummary(s.perms) : '<p class="mute">Toàn quyền (bán hàng và chăm sóc khách hàng).</p>'); }],
        ['hoso', 'Hồ sơ', el => profileForm(el, s, reload)],
        ['sal', 'Thiết lập lương', el => salaryForm(el, s, sal.find(y => y.username === s.username), reload)],
        ['sales', 'Bán hàng', el => staffSales(el, s)],
        ['adv', 'Nợ & tạm ứng', el => staffAdvance(el, s)],
        ['ts', 'Chấm công gần đây', async el => { const t = ok(await sb.from('bh_timesheets').select('*').eq('username', s.username).order('work_date', { ascending: false }).limit(60)); el.innerHTML = table(t, [{ t: 'Ngày', r: x => x.work_date.split('-').reverse().join('/') }, { t: 'Vào', r: x => x.check_in ? tz(x.check_in) : '—' }, { t: 'Ra', r: x => x.check_out ? tz(x.check_out) : '—' }, { t: 'Trạng thái', r: x => badge(...TS_ST[x.status]) }], { empty: 'Chưa có dữ liệu chấm công' }).html; }]
      ],
      actions: `${s.role !== 'owner' && s.username !== S.me.username ? `<button class="btn ${s.active ? 'danger ghost' : ''}" data-a="lock">${s.active ? 'Ngừng làm việc (khóa)' : 'Cho làm việc lại'}</button>` : ''}<button class="btn pri" data-a="edit">Cập nhật</button>`,
      bind: el => {
        $('.dact [data-a=edit]', el).onclick = () => staffForm(s, reload);
        const l = $('.dact [data-a=lock]', el); if (l) l.onclick = async () => { if (s.active && !await confirmBox(`Khóa tài khoản <b>${esc(s.name)}</b>? Người này sẽ không đăng nhập được nữa.`, 'Khóa')) return; try { await api('saveStaff', { username: s.username, name: s.name, role: s.role, perms: s.perms, active: !s.active, password: '' }); toast(s.active ? 'Đã khóa' : 'Đã mở khóa'); reload(); } catch (e) { fail(e); } };
      }
    }),
    bind: (root, a) => { $('#sadd', root).onclick = () => staffForm(null, a.reload); }
  });
}
function salaryForm(el, s, x, after) {
  x = x || { type: 'ca', rate: 0, commission: 0, allowance: 0 };
  el.innerHTML = `<form class="fgrid" id="salf"><label class="f"><span>Loại lương</span><select name="type">${Object.entries(SAL_TYPE).map(([k, l]) => `<option value="${k}"${x.type === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="f"><span>Mức lương (mỗi ca / ngày / giờ / tháng)</span><input class="money" name="rate" value="${money(x.rate)}"></label>
    <label class="f"><span>Hoa hồng (% doanh thu bán được)</span><input name="com" value="${x.commission}" inputmode="decimal"></label>
    <label class="f"><span>Phụ cấp cố định mỗi kỳ</span><input class="money" name="alw" value="${money(x.allowance)}"></label>
    <div class="span2 mfoot"><button class="btn pri">Lưu thiết lập lương</button></div></form>`;
  moneyInputs(el);
  $('#salf', el).onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    try { ok(await sb.from('bh_salary').upsert({ username: s.username, type: f.elements.type.value, rate: parseMoney(f.elements.rate.value), commission: Math.min(100, Math.max(0, parseFloat(String(f.elements.com.value).replace(',', '.')) || 0)), allowance: parseMoney(f.elements.alw.value) })); toast('Đã lưu thiết lập lương'); after(); } catch (er) { fail(er); }
  };
}
// Tóm tắt quyền của nhân viên theo nhóm
export function permSummary(perms) {
  const row = (k, l) => { const v = permOf(perms, k); return `<span class="${v ? 'green' : 'mute'}">${v ? '✓' : '✕'} ${l}</span>`; };
  return PERM_GROUPS.map(([g, L]) => `<h3>${g}</h3><div class="permlist">${L.map(([k, l]) => row(k, l)).join('')}</div>`).join('')
    + `<h3>Chăm sóc khách hàng</h3>${permOf(perms, 'cs') ? `<p class="small">Phạm vi: <b>${(CS_SCOPES.find(x => x[0] === ((perms || {}).cs_scope || 'all')) || [])[1]}</b></p><div class="permlist">${CS_PERMS.map(([k, l]) => row(k, l)).join('')}</div>` : '<p class="mute">Không được vào mục Chăm sóc khách hàng.</p>'}`;
}
export function staffForm(s, after) {
  const isNew = !s, isOwner = s && s.role === 'owner';
  const perms = (s && s.perms) || {};
  const pv = k => permOf(perms, k);
  const sh = openModal(`${modalHead(isNew ? 'Thêm nhân viên' : 'Cập nhật nhân viên', isNew ? '' : esc(s.username))}
    <form id="stf" class="fgrid"><label class="f"><span>Tên nhân viên *</span><input name="name" value="${esc(s ? s.name : '')}" required></label>
    <label class="f"><span>Tên đăng nhập *</span><input name="username" value="${esc(s ? s.username : '')}" ${isNew ? '' : 'readonly'} autocapitalize="none" placeholder="vd: lan.thungan" required></label>
    <label class="f"><span>${isNew ? 'Mật khẩu *' : 'Đặt mật khẩu mới'}</span><input name="password" type="text" autocomplete="off" placeholder="${isNew ? 'Ít nhất 6 ký tự' : 'Để trống nếu không đổi'}"></label>
    ${isOwner ? '' : `<label class="f"><span>Vai trò</span><select name="role"><option value="staff">Nhân viên</option>${S.me.role === 'owner' ? `<option value="admin"${s && s.role === 'admin' ? ' selected' : ''}>Quản lý (toàn quyền, trừ sửa chủ)</option>` : ''}</select></label>`}
    ${isOwner ? '' : `<div class="span2 perms" id="perms"${s && s.role === 'admin' ? ' hidden' : ''}><h3>Phân quyền</h3><p class="mute small">Tích chọn từng việc nhân viên được làm. Quản lý luôn có toàn quyền.</p>
      <div class="pgrid">${PERM_GROUPS.map(([g, L], gi) => `<fieldset class="pgrp"><legend><label class="chk"><input type="checkbox" class="pall" data-g="${gi}"> <b>${g}</b></label></legend>
        ${L.map(([k, l, , par]) => `<label class="chk${par ? ' sub' : ''}"><input type="checkbox" name="p_${k}" data-g="${gi}" ${pv(k) ? 'checked' : ''}> ${l}</label>`).join('')}</fieldset>`).join('')}
      <fieldset class="pgrp cs"><legend><label class="chk"><input type="checkbox" name="p_cs" ${pv('cs') ? 'checked' : ''}> <b>Chăm sóc khách hàng (Facebook, Zalo)</b></label></legend>
        <label class="f"><span>Phạm vi hội thoại</span><select name="p_cs_scope">${CS_SCOPES.map(([k, l]) => `<option value="${k}"${(perms.cs_scope || 'all') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        ${CS_PERMS.map(([k, l]) => `<label class="chk sub"><input type="checkbox" name="p_${k}" class="csub" ${pv(k) ? 'checked' : ''}> ${l}</label>`).join('')}</fieldset></div></div>`}
    ${isOwner || !S.branches || !S.branches.filter(b => b.active).length ? '' : `<div class="span2 sbr" id="sbr"><h3>Chi nhánh làm việc</h3><p class="mute small">Tích chi nhánh nhân viên này được làm việc (bán hàng, xem tồn kho, sổ quỹ…). Không tích gì = được làm ở mọi chi nhánh.</p>
      <div class="pills">${S.branches.filter(b => b.active).map(b => `<label class="pill"><input type="checkbox" name="br" value="${b.id}"${s && s.branches && s.branches.includes(b.id) ? ' checked' : ''}> ${esc(b.name)}</label>`).join('')}</div></div>`}
    <p class="err span2" id="sterr"></p></form>
    <div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="stsave">Lưu</button></div>`, { wide: true });
  const rs = $('[name=role]', sh); if (rs) rs.onchange = () => { $('#perms', sh).hidden = rs.value === 'admin'; };
  // Chọn cả nhóm; nhóm Chăm sóc khách hàng chỉ bật được khi tích ô chính
  const syncAll = () => $$('.pall', sh).forEach(a => { const L = $$(`input[name^=p_][data-g="${a.dataset.g}"]`, sh); a.checked = L.every(x => x.checked); a.indeterminate = !a.checked && L.some(x => x.checked); });
  $$('.pall', sh).forEach(a => a.onchange = () => { $$(`input[name^=p_][data-g="${a.dataset.g}"]`, sh).forEach(x => { x.checked = a.checked; }); syncAll(); });
  $$('input[name^=p_][data-g]', sh).forEach(x => x.addEventListener('change', syncAll));
  const csm = $('[name=p_cs]', sh), csOn = () => { if (!csm) return; $$('.csub, [name=p_cs_scope]', sh).forEach(x => { x.disabled = !csm.checked; }); $('.pgrp.cs', sh).classList.toggle('off', !csm.checked); };
  if (csm) csm.onchange = csOn; csOn(); syncAll();
  $('#stsave', sh).onclick = async e => {
    const f = $('#stf', sh), p = {}; PERMS.forEach(([k]) => { const c = f.elements['p_' + k]; if (c) p[k] = c.checked; });
    if (f.elements.p_cs_scope) p.cs_scope = f.elements.p_cs_scope.value;
    const d = { username: f.elements.username.value.trim().toLowerCase(), name: f.elements.name.value.trim(), password: f.elements.password.value, role: rs ? rs.value : 'owner', perms: p, active: s ? s.active : true };
    if (!d.name || !d.username) { $('#sterr', sh).textContent = 'Nhập tên và tên đăng nhập'; return; }
    busy(e.target, true);
    const brs = $$('[name=br]', sh); const brIds = brs.filter(x => x.checked).map(x => +x.value);
    const brChanged = brs.length && JSON.stringify(brIds) !== JSON.stringify((s && s.branches) || []);
    try { await api('saveStaff', d); if (brChanged && rs) { await rpc('bh_staff_branches', { p_user: d.username, p_ids: brIds.length ? brIds : null }); } closeModal(); toast(isNew ? `Đã tạo tài khoản ${d.username}` : 'Đã lưu'); after(); } catch (er) { $('#sterr', sh).textContent = er.message; busy(e.target, false); }
  };
}

// ======================= CA LÀM VIỆC =======================
export async function pageShifts(m) {
  if (!isAdmin()) return noPerm(m);
  const load = async () => {
    const rows = ok(await sb.from('bh_shifts').select('*').order('start_time'));
    const tb = table(rows, [{ t: 'Tên ca', r: x => `<b>${esc(x.name)}</b>` }, { t: 'Giờ bắt đầu', r: x => x.start_time.slice(0, 5) }, { t: 'Giờ kết thúc', r: x => x.end_time.slice(0, 5) }, { t: 'Trạng thái', r: x => x.active ? badge('Đang áp dụng', 'green') : badge('Ngừng áp dụng') }], { empty: 'Chưa có ca làm việc. Bấm “+ Ca làm việc”.', onRow: x => shiftForm(x, load) });
    $('#shl').innerHTML = tb.html; tb.bind($('#shl'));
  };
  m.innerHTML = `<div class="page"><div class="phead"><h1>Ca làm việc</h1><div class="pact"><button class="btn pri" id="shadd">+ Ca làm việc</button></div></div><p class="mute">Nhân viên vào ca muộn quá 10 phút so với giờ bắt đầu sẽ được đánh dấu “Đi muộn”.</p><div class="card flush" id="shl"></div></div>`;
  $('#shadd').onclick = () => shiftForm(null, load);
  load();
}
function shiftForm(x, after) {
  x = x || { name: '', start_time: '08:00', end_time: '17:00', active: true };
  const sh = openModal(`${modalHead(x.id ? 'Sửa ca làm việc' : 'Thêm ca làm việc')}<label class="f"><span>Tên ca</span><input id="sn" value="${esc(x.name)}" placeholder="vd: Ca sáng"></label><div class="row"><label class="f grow"><span>Giờ bắt đầu</span><input type="time" id="ss" value="${x.start_time.slice(0, 5)}"></label><label class="f grow"><span>Giờ kết thúc</span><input type="time" id="se" value="${x.end_time.slice(0, 5)}"></label></div><label class="chk"><input type="checkbox" id="sa" ${x.active ? 'checked' : ''}> Đang áp dụng</label><p class="err" id="serr"></p>
    <div class="mfoot">${x.id ? '<button class="btn danger ghost" id="sdel">Xóa</button>' : ''}<button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="sok">Lưu</button></div>`);
  $('#sok', sh).onclick = async () => { const row = { name: $('#sn', sh).value.trim(), start_time: $('#ss', sh).value, end_time: $('#se', sh).value, active: $('#sa', sh).checked }; if (!row.name) { $('#serr', sh).textContent = 'Nhập tên ca'; return; } try { if (x.id) ok(await sb.from('bh_shifts').update(row).eq('id', x.id)); else ok(await sb.from('bh_shifts').insert(row)); closeModal(); toast('Đã lưu'); after(); } catch (e) { $('#serr', sh).textContent = e.message; } };
  const d = $('#sdel', sh); if (d) d.onclick = async () => { try { ok(await sb.from('bh_shifts').delete().eq('id', x.id)); closeModal(); after(); } catch (e) { fail(e); } };
}

// ======================= CHẤM CÔNG =======================
const CC = { start: null };
const monday = d => { const x = new Date(d); const w = (x.getDay() + 6) % 7; x.setDate(x.getDate() - w); x.setHours(0, 0, 0, 0); return x; };
export async function pageTimesheet(m) {
  if (!CC.start) CC.start = monday(new Date());
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(CC.start); d.setDate(d.getDate() + i); return d; });
  const from = ymd(days[0]), to = ymd(days[6]);
  const [shifts, ts] = await Promise.all([sb.from('bh_shifts').select('*').order('start_time').then(ok), sb.from('bh_timesheets').select('*').gte('work_date', from).lte('work_date', to).then(ok)]);
  const people = isAdmin() ? S.staff.filter(s => s.active) : S.staff.filter(s => s.username === S.me.username);
  const DOW = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'], today = ymd(new Date());
  m.innerHTML = `<div class="page"><div class="phead"><h1>Bảng chấm công</h1><div class="pact"><button class="btn icon" id="wprev">‹</button><b>${days[0].toLocaleDateString('vi-VN')} – ${days[6].toLocaleDateString('vi-VN')}</b><button class="btn icon" id="wnext">›</button><button class="btn" id="wnow">Tuần này</button><button class="btn ol" id="wxf">${icon('download')} Xuất file</button></div></div>
    <div class="legend">${Object.values(TS_ST).map(([l, c]) => `<span class="bdg ${c}">${l}</span>`).join('')}${isAdmin() ? '<span class="mute small">Bấm vào ô để chấm công cho nhân viên</span>' : ''}</div>
    <div class="card flush"><div class="tw"><table class="dt tsg"><thead><tr><th>Nhân viên</th>${days.map((d, i) => `<th class="${ymd(d) === today ? 'today' : ''}">${DOW[i]}<div class="small mute">${d.getDate()}/${d.getMonth() + 1}</div></th>`).join('')}<th class="n">Số công</th></tr></thead><tbody>
    ${people.map(p => { const mine = ts.filter(t => t.username === p.username); return `<tr><td><b>${esc(p.name)}</b></td>${days.map(d => { const ds = ymd(d), cell = mine.filter(t => t.work_date === ds); return `<td class="tsc${isAdmin() ? ' click' : ''}" data-u="${p.username}" data-d="${ds}">${cell.map(t => `<div class="tsi ${TS_ST[t.status][1]}">${esc((shifts.find(s => s.id === t.shift_id) || {}).name || TS_ST[t.status][0])}<small>${t.check_in ? tz(t.check_in) : ''}${t.check_out ? ' – ' + tz(t.check_out) : ''}</small></div>`).join('') || (isAdmin() ? '<span class="tsadd">+</span>' : '')}</td>`; }).join('')}<td class="n"><b>${mine.filter(t => ['du', 'muon'].includes(t.status)).length}</b></td></tr>`; }).join('')}
    </tbody></table></div></div></div>`;
  $('#wprev').onclick = () => { CC.start.setDate(CC.start.getDate() - 7); pageTimesheet(m); };
  $('#wnext').onclick = () => { CC.start.setDate(CC.start.getDate() + 7); pageTimesheet(m); };
  $('#wnow').onclick = () => { CC.start = monday(new Date()); pageTimesheet(m); };
  $('#wxf').onclick = () => exportXlsx('cham-cong-' + from + '_' + to, people.map(p => { const mine = ts.filter(t => t.username === p.username), row = { 'Nhân viên': p.name, 'Mã NV': (p.profile || {}).code || '' };
    days.forEach((d, i) => { const ds = ymd(d); row[DOW[i] + ' ' + d.getDate() + '/' + (d.getMonth() + 1)] = mine.filter(t => t.work_date === ds).map(t => `${(shifts.find(x => x.id === t.shift_id) || {}).name || ''} ${TS_ST[t.status][0]}${t.check_in ? ' ' + tz(t.check_in) : ''}${t.check_out ? '-' + tz(t.check_out) : ''}`.trim()).join('; '); });
    row['Đi làm'] = mine.filter(t => t.status === 'du').length; row['Đi muộn'] = mine.filter(t => t.status === 'muon').length; row['Nghỉ có phép'] = mine.filter(t => t.status === 'phep').length; row['Nghỉ không phép'] = mine.filter(t => t.status === 'vang').length; return row; }));
  if (isAdmin()) $$('.tsc').forEach(td => td.onclick = () => tsForm(td.dataset.u, td.dataset.d, ts.filter(t => t.username === td.dataset.u && t.work_date === td.dataset.d), shifts, () => pageTimesheet(m)));
}
function tsForm(u, d, list, shifts, after) {
  const t = list[0] || {}, hm = x => x ? tz(x) : '';
  const sh = openModal(`${modalHead('Chấm công', esc(nameOf(u)) + ' · ' + d.split('-').reverse().join('/'))}
    ${list.length > 1 ? `<p class="mute small">Ngày này có ${list.length} lượt chấm công, đang sửa lượt đầu.</p>` : ''}
    <label class="f"><span>Ca làm việc</span><select id="tsh"><option value="">Không theo ca</option>${shifts.map(s => `<option value="${s.id}"${t.shift_id === s.id ? ' selected' : ''}>${esc(s.name)} (${s.start_time.slice(0, 5)}–${s.end_time.slice(0, 5)})</option>`).join('')}</select></label>
    <label class="f"><span>Trạng thái</span><select id="tst">${Object.entries(TS_ST).map(([k, v]) => `<option value="${k}"${(t.status || 'du') === k ? ' selected' : ''}>${v[0]}</option>`).join('')}</select></label>
    <div class="row"><label class="f grow"><span>Giờ vào</span><input type="time" id="tin" value="${hm(t.check_in)}"></label><label class="f grow"><span>Giờ ra</span><input type="time" id="tout" value="${hm(t.check_out)}"></label></div>
    <label class="f"><span>Ghi chú</span><input id="tno" value="${esc(t.note || '')}"></label><p class="err" id="terr"></p>
    <div class="mfoot">${t.id ? '<button class="btn danger ghost" id="tdel">Xóa</button>' : ''}<button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="tok">Lưu</button></div>`);
  const at = v => v ? new Date(d + 'T' + v + ':00').toISOString() : null;
  $('#tok', sh).onclick = async () => {
    const row = { username: u, work_date: d, shift_id: $('#tsh', sh).value ? +$('#tsh', sh).value : null, status: $('#tst', sh).value, check_in: at($('#tin', sh).value), check_out: at($('#tout', sh).value), note: $('#tno', sh).value };
    try { if (t.id) ok(await sb.from('bh_timesheets').update(row).eq('id', t.id)); else ok(await sb.from('bh_timesheets').insert(row)); closeModal(); toast('Đã lưu'); after(); } catch (e) { $('#terr', sh).textContent = /duplicate/.test(e.message) ? 'Nhân viên đã có chấm công ca này trong ngày' : e.message; }
  };
  const del = $('#tdel', sh); if (del) del.onclick = async () => { try { ok(await sb.from('bh_timesheets').delete().eq('id', t.id)); closeModal(); after(); } catch (e) { fail(e); } };
}
// Nút chấm công nhanh cho người đang đăng nhập (ở thanh trên cùng)
export async function clockBox() {
  const today = ymd(new Date());
  const [shifts, mine] = await Promise.all([sb.from('bh_shifts').select('*').eq('active', true).order('start_time').then(ok), sb.from('bh_timesheets').select('*').eq('username', S.me.username).eq('work_date', today).then(ok)]);
  const open = mine.find(t => t.check_in && !t.check_out);
  const sh = openModal(`${modalHead('Chấm công hôm nay', esc(S.me.name) + ' · ' + new Date().toLocaleDateString('vi-VN'))}
    ${mine.length ? table(mine, [{ t: 'Ca', r: t => esc((shifts.find(s => s.id === t.shift_id) || {}).name || '—') }, { t: 'Vào', r: t => t.check_in ? tz(t.check_in) : '—' }, { t: 'Ra', r: t => t.check_out ? tz(t.check_out) : '—' }, { t: '', r: t => badge(...TS_ST[t.status]) }]).html : '<p class="mute">Hôm nay bạn chưa chấm công.</p>'}
    ${open ? `<button class="btn pri xl wide" id="cout">Ra ca (${new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })})</button>` : `${shifts.length ? `<label class="f"><span>Chọn ca</span><select id="csh">${shifts.map(s => `<option value="${s.id}">${esc(s.name)} (${s.start_time.slice(0, 5)}–${s.end_time.slice(0, 5)})</option>`).join('')}</select></label>` : ''}<button class="btn pri xl wide" id="cin">Vào ca (${new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })})</button>`}<p class="err" id="cerr"></p>`);
  const go = async (k, s) => { try { await rpc('bh_clock', { p_kind: k, p_shift: s }); closeModal(); toast(k === 'in' ? 'Đã vào ca' : 'Đã ra ca'); } catch (e) { $('#cerr', sh).textContent = e.message; } };
  const i = $('#cin', sh); if (i) i.onclick = () => go('in', $('#csh', sh) ? +$('#csh', sh).value : null);
  const o = $('#cout', sh); if (o) o.onclick = () => go('out', null);
}

// ======================= BẢNG LƯƠNG =======================
const BL = {};
const PST = { tam: ['Tạm tính', 'amber'], chot: ['Đã chốt lương', 'green'], huy: ['Đã hủy', 'red'] };
export async function pagePayroll(m) {
  if (!isAdmin()) return noPerm(m);
  listPage(m, {
    title: 'Bảng lương', state: BL, placeholder: 'Theo mã, tên bảng lương',
    filters: [{ k: 'st', t: 'Trạng thái', type: 'checks', def: ['tam', 'chot'], server: false, options: Object.entries(PST).map(([k, v]) => [k, v[0]]) }],
    actions: `<button class="btn pri" id="bnew">+ Bảng tính lương</button>`,
    load: async () => ok(await sb.from('bh_payrolls').select('*').order('created_at', { ascending: false }).limit(500)),
    keys: r => [r.code, r.name], filter: (rows, st) => rows.filter(r => st.st.includes(r.status)),
    cols: () => [{ t: 'Mã', r: r => `<b>${esc(r.code)}</b>` }, { t: 'Tên', r: r => esc(r.name) }, { t: 'Kỳ làm việc', r: r => `${r.period_from.split('-').reverse().join('/')} – ${r.period_to.split('-').reverse().join('/')}` }, { t: 'Tổng lương', n: 1, r: r => money(r.total) }, { t: 'Đã trả', n: 1, r: r => money(r.paid) }, { t: 'Còn cần trả', n: 1, r: r => money(r.total - r.paid) }, { t: 'Trạng thái', r: r => badge(...PST[r.status]) }],
    empty: 'Chưa có bảng lương',
    detail: (r, box, reload) => payrollDetail(r, box, reload),
    bind: (root, a) => { $('#bnew', root).onclick = () => newPayroll(a.reload); }
  });
}
function calcRow(x, adv = {}) {
  const base = x.type === 'ca' ? x.rate * x.shifts : x.type === 'ngay' ? x.rate * x.days : x.type === 'gio' ? Math.round(x.rate * x.hours) : x.rate;
  const commission = x.table_commission != null && HR.useTable !== false ? x.table_commission : Math.round(x.revenue * x.commission / 100);
  return { username: x.username, name: x.name, type: x.type, rate: x.rate, shifts: x.shifts, days: x.days, hours: x.hours, late: x.late, absent: x.absent, revenue: x.revenue, base, commission, allowance: x.allowance, bonus: 0, deduct: 0, adv: Math.max(0, Math.min(+adv[x.username] || 0, base + commission + x.allowance)), paid: 0 };
}
function newPayroll(after) {
  const [mf, mt] = range('month'), [lf, lt] = range('lastmonth');
  const sh = openModal(`${modalHead('Thêm bảng tính lương')}<label class="f"><span>Kỳ làm việc</span><select id="pk"><option value="m">Tháng này (${mf.split('-').reverse().join('/')} – ${mt.split('-').reverse().join('/')})</option><option value="l">Tháng trước (${lf.split('-').reverse().join('/')} – ${lt.split('-').reverse().join('/')})</option><option value="c">Tùy chọn</option></select></label>
    <div class="row" id="pc" hidden><input type="date" id="pf" value="${mf}"><input type="date" id="pt" value="${mt}"></div><p class="mute small">Lương tính theo bảng chấm công, thiết lập lương của từng nhân viên và doanh thu họ bán được (hoa hồng).</p><p class="err" id="perr"></p>
    <div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="pok">Tính lương</button></div>`);
  $('#pk', sh).onchange = e => { $('#pc', sh).hidden = e.target.value !== 'c'; };
  $('#pok', sh).onclick = async e => {
    const k = $('#pk', sh).value, [f, t] = k === 'm' ? [mf, mt] : k === 'l' ? [lf, lt] : [$('#pf', sh).value, $('#pt', sh).value];
    busy(e.target, true);
    let ADV = {}; try { ADV = await rpc('bh_staff_advances') || {}; } catch (er2) { /* bỏ qua */ }
    try { HR.useTable = (((ok(await sb.from('bh_settings').select('value').eq('key', 'hr').maybeSingle()) || {}).value) || {}).useCommissionTable; const rows = (await rpc('bh_payroll_calc', { p_from: f, p_to: t })).map(x => { const r = calcRow(x, ADV); r.total = r.base + r.commission + r.allowance - r.adv; return r; }); const r = await rpc('bh_payroll_save', { p: { name: `Bảng lương ${f.split('-').reverse().join('/')} – ${t.split('-').reverse().join('/')}`, period_from: f, period_to: t, rows, status: 'tam' } }); closeModal(); toast('Đã tạo ' + r.code); after(); }
    catch (er) { $('#perr', sh).textContent = er.message; busy(e.target, false); }
  };
}
async function payrollDetail(r, box, after) {
  const draft = r.status === 'tam';
  box.innerHTML = `<div class="dtitle">${esc(r.code)} · ${esc(r.name)} ${badge(...PST[r.status])}</div>
    <div class="tw"><table class="dt"><thead><tr><th>Nhân viên</th><th>Lương</th><th class="n">Công / giờ</th><th class="n">Lương chính</th><th class="n">Hoa hồng</th><th class="n">Phụ cấp</th><th class="n">Thưởng</th><th class="n">Giảm trừ</th><th class="n">Trừ tạm ứng</th><th class="n">Tổng lương</th><th class="n">Đã trả</th><th></th></tr></thead><tbody>
    ${r.rows.map((x, i) => `<tr><td><b>${esc(x.name)}</b>${x.late ? `<div class="amber small">${x.late} lần đi muộn</div>` : ''}</td><td class="small">${SAL_TYPE[x.type]}<br>${money(x.rate)}</td><td class="n">${x.shifts} ca · ${x.days} ngày<br><span class="mute small">${qtyF(x.hours)} giờ</span></td><td class="n">${money(x.base)}</td><td class="n">${money(x.commission)}<div class="mute small">DT ${money(x.revenue)}</div></td><td class="n">${money(x.allowance)}</td>
      <td class="n">${draft ? `<input class="sm money pb" data-i="${i}" value="${money(x.bonus || 0)}">` : money(x.bonus || 0)}</td><td class="n">${draft ? `<input class="sm money pd" data-i="${i}" value="${money(x.deduct || 0)}">` : money(x.deduct || 0)}</td><td class="n">${draft ? `<input class="sm money pa" data-i="${i}" value="${money(x.adv || 0)}">` : money(x.adv || 0)}</td>
      <td class="n"><b class="ptot">${money(x.total)}</b></td><td class="n">${money(x.paid || 0)}</td><td>${r.status === 'chot' && (x.paid || 0) < x.total ? `<button class="btn sm" data-pay="${i}">Trả lương</button>` : ''}</td></tr>`).join('')}
    </tbody><tfoot><tr><td colspan="9">Tổng cộng</td><td class="n" id="pgt">${money(r.total)}</td><td class="n">${money(r.paid)}</td><td></td></tr></tfoot></table></div>
    ${draft ? '<div class="dact"><button class="btn danger ghost" id="phuy">Hủy bảng lương</button><button class="btn" id="psave">Lưu tạm</button><button class="btn pri" id="pchot">Chốt lương</button></div>' : ''}`;
  moneyInputs(box);
  const rows = r.rows.map(x => ({ ...x }));
  const recalc = () => { rows.forEach((x, i) => { x.bonus = parseMoney($(`.pb[data-i="${i}"]`, box).value); x.deduct = parseMoney($(`.pd[data-i="${i}"]`, box).value); x.adv = parseMoney($(`.pa[data-i="${i}"]`, box).value); x.total = x.base + x.commission + x.allowance + x.bonus - x.deduct - x.adv; $$('.ptot', box)[i].textContent = money(x.total); }); $('#pgt', box).textContent = money(rows.reduce((s, x) => s + x.total, 0)); };
  $$('.pb,.pd,.pa', box).forEach(i => i.addEventListener('input', recalc));
  const save = async status => { try { await rpc('bh_payroll_save', { p: { id: r.id, rows, status } }); toast(status === 'chot' ? 'Đã chốt lương' : status === 'huy' ? 'Đã hủy' : 'Đã lưu'); after(); } catch (e) { fail(e); } };
  if (draft) {
    $('#psave', box).onclick = () => save('tam');
    $('#pchot', box).onclick = async () => { if (await confirmBox('Chốt bảng lương? Sau khi chốt sẽ không sửa được nữa, có thể bấm “Trả lương” cho từng người.', 'Chốt lương', false)) save('chot'); };
    $('#phuy', box).onclick = async () => { if (await confirmBox('Hủy bảng lương này?', 'Hủy')) save('huy'); };
  }
  $$('[data-pay]', box).forEach(b => b.onclick = () => {
    const x = r.rows[+b.dataset.pay];
    const sh = openModal(`${modalHead('Trả lương', esc(x.name))}<label class="f"><span>Số tiền</span><input class="money" id="pa" value="${money(x.total - (x.paid || 0))}"></label><label class="f"><span>Phương thức</span><select id="pm">${Object.entries(METHODS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label><p class="mute small">Sẽ tạo phiếu chi “Trả lương nhân viên” trong Sổ quỹ.</p><p class="err" id="perr"></p><div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="pok">Trả lương</button></div>`);
    $('#pok', sh).onclick = async () => { try { const c = await rpc('bh_payroll_pay', { p_id: r.id, p_username: x.username, p_amount: parseMoney($('#pa', sh).value), p_method: $('#pm', sh).value }); closeModal(); toast('Đã tạo phiếu chi ' + c.code); after(); } catch (e) { $('#perr', sh).textContent = e.message; } };
  });
}
void TIME_FILTER; void icon; void detailTabs;

// ======================= LỊCH LÀM VIỆC =======================
const LV = { start: null };
export async function pageSchedule(m) {
  if (!LV.start) LV.start = monday(new Date());
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(LV.start); d.setDate(d.getDate() + i); return d; });
  const from = ymd(days[0]), to = ymd(days[6]);
  const [shifts, sch] = await Promise.all([sb.from('bh_shifts').select('*').eq('active', true).order('start_time').then(ok), sb.from('bh_schedules').select('*').gte('work_date', from).lte('work_date', to).then(ok)]);
  const people = isAdmin() ? S.staff.filter(s => s.active) : S.staff.filter(s => s.username === S.me.username);
  const DOW = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'], today = ymd(new Date());
  m.innerHTML = `<div class="page"><div class="phead"><h1>Lịch làm việc</h1><div class="pact"><button class="btn icon" id="wprev">‹</button><b>${days[0].toLocaleDateString('vi-VN')} – ${days[6].toLocaleDateString('vi-VN')}</b><button class="btn icon" id="wnext">›</button><button class="btn ol" id="wnow">Tuần này</button>${isAdmin() ? '<button class="btn ol" id="wcopy">Sao chép lịch tuần trước</button><a class="btn ol" href="#/calamviec">Ca làm việc</a>' : ''}</div></div>
    ${shifts.length ? '' : `<div class="note">Chưa có ca làm việc. ${isAdmin() ? '<a href="#/calamviec">Tạo ca làm việc</a> trước khi xếp lịch.' : ''}</div>`}
    <div class="card flush"><div class="tw"><table class="dt tsg"><thead><tr><th>Nhân viên</th>${days.map((d, i) => `<th class="${ymd(d) === today ? 'today' : ''}">${DOW[i]}<div class="small mute">${d.getDate()}/${d.getMonth() + 1}</div></th>`).join('')}<th class="n">Số ca</th></tr></thead><tbody>
    ${people.map(p => { const mine = sch.filter(t => t.username === p.username); return `<tr><td><b>${esc(p.name)}</b></td>${days.map(d => { const ds = ymd(d), cell = mine.filter(t => t.work_date === ds); return `<td class="tsc${isAdmin() ? ' click' : ''}" data-u="${p.username}" data-d="${ds}">${cell.map(t => { const s = shifts.find(x => x.id === t.shift_id) || {}; return `<div class="tsi blue">${esc(s.name || '?')}<small>${(s.start_time || '').slice(0, 5)}–${(s.end_time || '').slice(0, 5)}</small></div>`; }).join('') || (isAdmin() ? '<span class="tsadd">+</span>' : '')}</td>`; }).join('')}<td class="n"><b>${mine.length}</b></td></tr>`; }).join('')}
    </tbody></table></div></div></div>`;
  $('#wprev').onclick = () => { LV.start.setDate(LV.start.getDate() - 7); pageSchedule(m); };
  $('#wnext').onclick = () => { LV.start.setDate(LV.start.getDate() + 7); pageSchedule(m); };
  $('#wnow').onclick = () => { LV.start = monday(new Date()); pageSchedule(m); };
  if (!isAdmin()) return;
  $('#wcopy').onclick = async () => {
    const pf = new Date(LV.start); pf.setDate(pf.getDate() - 7); const pt = new Date(LV.start); pt.setDate(pt.getDate() - 1);
    const prev = ok(await sb.from('bh_schedules').select('*').gte('work_date', ymd(pf)).lte('work_date', ymd(pt)));
    if (!prev.length) return toast('Tuần trước chưa có lịch', true);
    const rows = prev.map(x => { const d = new Date(x.work_date + 'T00:00:00'); d.setDate(d.getDate() + 7); return { username: x.username, shift_id: x.shift_id, work_date: ymd(d) }; });
    try { ok(await sb.from('bh_schedules').upsert(rows, { onConflict: 'username,work_date,shift_id', ignoreDuplicates: true })); toast('Đã sao chép ' + rows.length + ' ca'); pageSchedule(m); } catch (e) { fail(e); }
  };
  $$('.tsc').forEach(td => td.onclick = () => {
    const u = td.dataset.u, d = td.dataset.d, cur = sch.filter(t => t.username === u && t.work_date === d).map(t => t.shift_id);
    const sh = openModal(`${modalHead('Xếp ca', esc(nameOf(u)) + ' · ' + d.split('-').reverse().join('/'))}${shifts.map(s => `<label class="chk"><input type="checkbox" value="${s.id}"${cur.includes(s.id) ? ' checked' : ''}> ${esc(s.name)} (${s.start_time.slice(0, 5)}–${s.end_time.slice(0, 5)})</label>`).join('') || '<p class="mute">Chưa có ca làm việc.</p>'}
      <label class="chk"><input type="checkbox" id="rep"> Lặp lại cho cả tuần này</label><div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="sok">Lưu</button></div>`);
    $('#sok', sh).onclick = async () => {
      const ids = $$('input[value]', sh).filter(i => i.checked && i.value).map(i => +i.value), dates = $('#rep', sh).checked ? days.map(ymd) : [d];
      try {
        for (const ds of dates) { ok(await sb.from('bh_schedules').delete().eq('username', u).eq('work_date', ds)); if (ids.length) ok(await sb.from('bh_schedules').insert(ids.map(id => ({ username: u, work_date: ds, shift_id: id })))); }
        closeModal(); toast('Đã lưu lịch'); pageSchedule(m);
      } catch (e) { fail(e); }
    };
  });
}

// ======================= BẢNG HOA HỒNG =======================
export async function pageCommission(m) {
  if (!isAdmin()) return noPerm(m);
  const [from, to] = range('month');
  const st = pageCommission.st = pageCommission.st || { from, to };
  const [tables, cats] = await Promise.all([sb.from('bh_commission_tables').select('*').order('created_at').then(ok), sb.from('bh_categories').select('*').order('name').then(ok)]);
  let rep = [];
  try { rep = await rpc('bh_commission_report', { p_from: st.from, p_to: st.to }); } catch (e) { /* bỏ qua */ }
  m.innerHTML = `<div class="page"><div class="phead"><h1>Bảng hoa hồng</h1><div class="pact"><button class="btn ol" id="cnew">+ Bảng hoa hồng</button></div></div>
    <div class="grid2"><div class="card flush"><div class="chead pad"><h2>Các bảng hoa hồng</h2></div><div id="ctl"></div></div>
    <div class="card flush"><div class="chead pad"><h2>Hoa hồng theo nhân viên</h2><div class="row"><input type="date" id="cf" value="${st.from}"><input type="date" id="ct" value="${st.to}"></div></div><div id="crl"></div></div></div>
    <p class="mute small">Hoa hồng tính trên doanh thu hàng bán (đã trừ hàng trả lại) của hóa đơn do nhân viên bán. Ưu tiên: theo từng hàng → theo nhóm hàng → áp dụng tất cả. Nhân viên có bảng hoa hồng sẽ dùng số này khi tính bảng lương.</p></div>`;
  const tb = table(tables, [{ t: 'Tên bảng', r: x => `<b>${esc(x.name)}</b>` }, { t: 'Số mức', n: 1, r: x => x.rules.length }, { t: 'Nhân viên áp dụng', r: x => esc(x.staff.map(nameOf).join(', ') || '—') }, { t: 'Trạng thái', r: x => x.active ? badge('Đang áp dụng', 'green') : badge('Ngừng') }], { empty: 'Chưa có bảng hoa hồng', onRow: x => commissionForm(x, cats, () => pageCommission(m)) });
  $('#ctl').innerHTML = tb.html; tb.bind($('#ctl'));
  $('#crl').innerHTML = table(rep, [{ t: 'Nhân viên', r: x => esc(x.name) }, { t: 'Bảng', r: x => esc(x.table_name) }, { t: 'Doanh thu', n: 1, r: x => money(x.revenue) }, { t: 'Hoa hồng', n: 1, r: x => `<b>${money(x.amount)}</b>` }], { empty: 'Chưa có dữ liệu' }).html;
  $('#cnew').onclick = () => commissionForm(null, cats, () => pageCommission(m));
  $$('#cf,#ct').forEach(i => i.onchange = () => { st.from = $('#cf').value; st.to = $('#ct').value; pageCommission(m); });
}
function commissionForm(x, cats, after) {
  x = x || { name: '', active: true, rules: [{ type: 'all', pct: 1 }], staff: [] };
  const rules = x.rules.map(r => ({ ...r }));
  const sh = openModal(`${modalHead(x.id ? 'Sửa bảng hoa hồng' : 'Thêm bảng hoa hồng')}<label class="f"><span>Tên bảng</span><input id="cn" value="${esc(x.name)}" placeholder="vd: Hoa hồng bán hàng"></label>
    <h3>Mức hoa hồng</h3><div id="crs"></div><button class="btn ol sm" id="cra">+ Thêm mức</button>
    <h3>Áp dụng cho nhân viên</h3><div class="permlist">${S.staff.filter(s => s.active).map(s => `<label class="chk"><input type="checkbox" class="cst" value="${s.username}"${x.staff.includes(s.username) ? ' checked' : ''}> ${esc(s.name)}</label>`).join('')}</div>
    <label class="chk"><input type="checkbox" id="cac"${x.active ? ' checked' : ''}> Đang áp dụng</label><p class="err" id="cerr"></p>
    <div class="mfoot">${x.id ? '<button class="btn danger ghost" id="cdel">Xóa</button>' : ''}<button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="cok">Lưu</button></div>`, { wide: true });
  const draw = () => {
    $('#crs', sh).innerHTML = `<table class="dt"><thead><tr><th>Áp dụng cho</th><th>Nhóm / hàng</th><th class="n">% doanh thu</th><th class="n">+ tiền / sản phẩm</th><th></th></tr></thead><tbody>${rules.map((r, i) => `<tr><td><select class="rt" data-i="${i}"><option value="all"${r.type === 'all' ? ' selected' : ''}>Tất cả hàng</option><option value="cat"${r.type === 'cat' ? ' selected' : ''}>Nhóm hàng</option><option value="product"${r.type === 'product' ? ' selected' : ''}>Từng hàng</option></select></td>
      <td>${r.type === 'cat' ? `<select class="ri" data-i="${i}">${cats.map(c => `<option value="${c.id}"${+r.id === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select>` : r.type === 'product' ? `<select class="ri" data-i="${i}">${S.products.map(p => `<option value="${p.id}"${+r.id === p.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select>` : '—'}</td>
      <td class="n"><input class="sm rp" data-i="${i}" value="${r.pct || 0}" inputmode="decimal"></td><td class="n"><input class="sm money rf" data-i="${i}" value="${money(r.fixed || 0)}"></td><td><button class="cx" data-x="${i}">×</button></td></tr>`).join('')}</tbody></table>`;
    moneyInputs($('#crs', sh));
    $$('.rt', sh).forEach(e => e.onchange = () => { const r = rules[+e.dataset.i]; r.type = e.value; r.id = r.type === 'cat' ? (cats[0] || {}).id : r.type === 'product' ? (S.products[0] || {}).id : null; draw(); });
    $$('.ri', sh).forEach(e => e.onchange = () => { rules[+e.dataset.i].id = +e.value; });
    $$('.rp', sh).forEach(e => e.onchange = () => { rules[+e.dataset.i].pct = parseFloat(e.value) || 0; });
    $$('.rf', sh).forEach(e => e.onchange = () => { rules[+e.dataset.i].fixed = parseMoney(e.value); });
    $$('[data-x]', sh).forEach(e => e.onclick = () => { rules.splice(+e.dataset.x, 1); draw(); });
  };
  draw();
  $('#cra', sh).onclick = () => { rules.push({ type: 'cat', id: (cats[0] || {}).id, pct: 1 }); draw(); };
  $('#cok', sh).onclick = async () => {
    const row = { name: $('#cn', sh).value.trim(), rules, staff: $$('.cst:checked', sh).map(i => i.value), active: $('#cac', sh).checked };
    if (!row.name) { $('#cerr', sh).textContent = 'Nhập tên bảng'; return; }
    try { if (x.id) ok(await sb.from('bh_commission_tables').update(row).eq('id', x.id)); else ok(await sb.from('bh_commission_tables').insert(row)); closeModal(); toast('Đã lưu'); after(); } catch (e) { $('#cerr', sh).textContent = e.message; }
  };
  const d = $('#cdel', sh); if (d) d.onclick = async () => { try { ok(await sb.from('bh_commission_tables').delete().eq('id', x.id)); closeModal(); after(); } catch (e) { fail(e); } };
}

// ======================= THIẾT LẬP NHÂN VIÊN =======================
export async function pageStaffSettings(m) {
  if (!isAdmin()) return noPerm(m);
  const cur = (ok(await sb.from('bh_settings').select('value').eq('key', 'hr').maybeSingle()) || {}).value || {};
  m.innerHTML = `<div class="page narrow"><div class="phead"><h1>Thiết lập nhân viên</h1></div>
    <form class="card" id="hrf"><h2>Chấm công</h2>
      <label class="chk"><input type="checkbox" name="self" ${cur.selfClock !== false ? 'checked' : ''}> Cho phép nhân viên tự chấm công vào/ra ca trên phần mềm</label>
      <label class="f"><span>Tính đi muộn khi vào ca sau giờ bắt đầu (phút)</span><input name="late" inputmode="numeric" value="${cur.lateMinutes ?? 10}"></label>
      <h2 class="mt">Tính lương</h2>
      <label class="chk"><input type="checkbox" name="usetable" ${cur.useCommissionTable !== false ? 'checked' : ''}> Dùng bảng hoa hồng (nếu nhân viên có) thay cho % hoa hồng trong thiết lập lương</label>
      <div class="mfoot"><button class="btn pri">Lưu</button></div></form>
    <div class="card"><h2>Liên kết nhanh</h2><div class="moregrid"><a href="#/nhanvien">${icon('users')}<span>Danh sách nhân viên</span></a><a href="#/calamviec">${icon('clock')}<span>Ca làm việc</span></a><a href="#/lichlamviec">${icon('cal')}<span>Lịch làm việc</span></a></div></div></div>`;
  $('#hrf').onsubmit = async e => { e.preventDefault(); const f = e.target; try { ok(await sb.from('bh_settings').upsert({ key: 'hr', value: { selfClock: f.elements.self.checked, lateMinutes: Math.max(0, parseInt(f.elements.late.value) || 0), useCommissionTable: f.elements.usetable.checked } })); toast('Đã lưu thiết lập'); } catch (er) { fail(er); } };
}
