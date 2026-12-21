// Nhân viên: Danh sách nhân viên, Ca làm việc, Chấm công, Bảng lương
import { S, sb, ok, rpc, api, $, $$, esc, money, qtyF, parseMoney, isAdmin, ROLES, PERMS, METHODS, nameOf, toast, fail, openModal, closeModal, modalHead, confirmBox, table, loadStaff, dt, ymd, range, busy, badge, icon, listPage, detailTabs, kvGrid, TIME_FILTER, moneyInputs } from './core.js';
import { noPerm } from './goods.js';

const SAL_TYPE = { ca: 'Theo ca', ngay: 'Theo ngày công', gio: 'Theo giờ', thang: 'Cố định hàng tháng' };
const TS_ST = { du: ['Đi làm', 'green'], muon: ['Đi muộn', 'amber'], vang: ['Nghỉ không phép', 'red'], phep: ['Nghỉ có phép', ''] };
const tz = d => new Date(d).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

// ======================= DANH SÁCH NHÂN VIÊN =======================
const NV = {};
export async function pageStaff(m) {
  if (!isAdmin()) return noPerm(m);
  let sal = [];
  listPage(m, {
    title: 'Nhân viên', state: NV, placeholder: 'Theo tên, tên đăng nhập',
    filters: [{ k: 'st', t: 'Trạng thái nhân viên', type: 'radio', def: '1', server: false, options: [['1', 'Đang làm việc'], ['0', 'Đã nghỉ'], ['', 'Tất cả']] }],
    actions: `<button class="btn pri" id="sadd">+ Nhân viên</button>`,
    load: async () => { await loadStaff(); sal = ok(await sb.from('bh_salary').select('*')); return S.staff; },
    keys: s => [s.name, s.username], filter: (rows, st) => rows.filter(s => !st.st || String(+s.active) === st.st),
    cols: () => [{ t: 'Tên đăng nhập', r: s => esc(s.username) }, { t: 'Tên nhân viên', r: s => `<b>${esc(s.name)}</b>${s.username === S.me.username ? ' ' + badge('Bạn') : ''}` }, { t: 'Vai trò', r: s => ROLES[s.role] }, { t: 'Lương', r: s => { const x = sal.find(y => y.username === s.username); return x ? `${SAL_TYPE[x.type]}: ${money(x.rate)}` : '<span class="mute">Chưa thiết lập</span>'; } }, { t: 'Trạng thái', r: s => s.active ? badge('Đang làm việc', 'green') : badge('Đã nghỉ', 'red') }],
    detail: (s, box, reload) => detailTabs(box, {
      title: `${esc(s.name)} <span class="mute">${esc(s.username)}</span>`,
      tabs: [
        ['info', 'Thông tin', el => { el.innerHTML = kvGrid([['Tên đăng nhập', esc(s.username)], ['Tên nhân viên', esc(s.name)], ['Vai trò', ROLES[s.role]], ['Ngày tạo', dt(s.created_at)], ['Trạng thái', s.active ? 'Đang làm việc' : 'Đã nghỉ']]) + (s.role === 'staff' ? `<h3>Quyền</h3><div class="permlist">${PERMS.map(([k, l, d]) => { const v = (s.perms || {})[k] === undefined ? d : s.perms[k]; return `<span class="${v ? 'green' : 'mute'}">${v ? '✓' : '✕'} ${l}</span>`; }).join('')}</div>` : '<p class="mute">Toàn quyền.</p>'); }],
        ['sal', 'Thiết lập lương', el => salaryForm(el, s, sal.find(y => y.username === s.username), reload)],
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
export function staffForm(s, after) {
  const isNew = !s, isOwner = s && s.role === 'owner';
  const perms = (s && s.perms) || {};
  const pv = k => perms[k] === undefined ? (PERMS.find(p => p[0] === k) || [])[2] : perms[k];
  const sh = openModal(`${modalHead(isNew ? 'Thêm nhân viên' : 'Cập nhật nhân viên', isNew ? '' : esc(s.username))}
    <form id="stf" class="fgrid"><label class="f"><span>Tên nhân viên *</span><input name="name" value="${esc(s ? s.name : '')}" required></label>
    <label class="f"><span>Tên đăng nhập *</span><input name="username" value="${esc(s ? s.username : '')}" ${isNew ? '' : 'readonly'} autocapitalize="none" placeholder="vd: lan.thungan" required></label>
    <label class="f"><span>${isNew ? 'Mật khẩu *' : 'Đặt mật khẩu mới'}</span><input name="password" type="text" autocomplete="off" placeholder="${isNew ? 'Ít nhất 6 ký tự' : 'Để trống nếu không đổi'}"></label>
    ${isOwner ? '' : `<label class="f"><span>Vai trò</span><select name="role"><option value="staff">Nhân viên</option>${S.me.role === 'owner' ? `<option value="admin"${s && s.role === 'admin' ? ' selected' : ''}>Quản lý (toàn quyền, trừ sửa chủ)</option>` : ''}</select></label>`}
    ${isOwner ? '' : `<div class="span2 perms" id="perms"${s && s.role === 'admin' ? ' hidden' : ''}><h3>Phân quyền</h3>${PERMS.map(([k, l]) => `<label class="chk"><input type="checkbox" name="p_${k}" ${pv(k) ? 'checked' : ''}> ${l}</label>`).join('')}</div>`}
    <p class="err span2" id="sterr"></p></form>
    <div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="stsave">Lưu</button></div>`, { wide: true });
  const rs = $('[name=role]', sh); if (rs) rs.onchange = () => { $('#perms', sh).hidden = rs.value === 'admin'; };
  $('#stsave', sh).onclick = async e => {
    const f = $('#stf', sh), p = {}; PERMS.forEach(([k]) => { const c = f.elements['p_' + k]; if (c) p[k] = c.checked; });
    const d = { username: f.elements.username.value.trim().toLowerCase(), name: f.elements.name.value.trim(), password: f.elements.password.value, role: rs ? rs.value : 'owner', perms: p, active: s ? s.active : true };
    if (!d.name || !d.username) { $('#sterr', sh).textContent = 'Nhập tên và tên đăng nhập'; return; }
    busy(e.target, true);
    try { await api('saveStaff', d); closeModal(); toast(isNew ? `Đã tạo tài khoản ${d.username}` : 'Đã lưu'); after(); } catch (er) { $('#sterr', sh).textContent = er.message; busy(e.target, false); }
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
  m.innerHTML = `<div class="page"><div class="phead"><h1>Bảng chấm công</h1><div class="pact"><button class="btn icon" id="wprev">‹</button><b>${days[0].toLocaleDateString('vi-VN')} – ${days[6].toLocaleDateString('vi-VN')}</b><button class="btn icon" id="wnext">›</button><button class="btn" id="wnow">Tuần này</button></div></div>
    <div class="legend">${Object.values(TS_ST).map(([l, c]) => `<span class="bdg ${c}">${l}</span>`).join('')}${isAdmin() ? '<span class="mute small">Bấm vào ô để chấm công cho nhân viên</span>' : ''}</div>
    <div class="card flush"><div class="tw"><table class="dt tsg"><thead><tr><th>Nhân viên</th>${days.map((d, i) => `<th class="${ymd(d) === today ? 'today' : ''}">${DOW[i]}<div class="small mute">${d.getDate()}/${d.getMonth() + 1}</div></th>`).join('')}<th class="n">Số công</th></tr></thead><tbody>
    ${people.map(p => { const mine = ts.filter(t => t.username === p.username); return `<tr><td><b>${esc(p.name)}</b></td>${days.map(d => { const ds = ymd(d), cell = mine.filter(t => t.work_date === ds); return `<td class="tsc${isAdmin() ? ' click' : ''}" data-u="${p.username}" data-d="${ds}">${cell.map(t => `<div class="tsi ${TS_ST[t.status][1]}">${esc((shifts.find(s => s.id === t.shift_id) || {}).name || TS_ST[t.status][0])}<small>${t.check_in ? tz(t.check_in) : ''}${t.check_out ? ' – ' + tz(t.check_out) : ''}</small></div>`).join('') || (isAdmin() ? '<span class="tsadd">+</span>' : '')}</td>`; }).join('')}<td class="n"><b>${mine.filter(t => ['du', 'muon'].includes(t.status)).length}</b></td></tr>`; }).join('')}
    </tbody></table></div></div></div>`;
  $('#wprev').onclick = () => { CC.start.setDate(CC.start.getDate() - 7); pageTimesheet(m); };
  $('#wnext').onclick = () => { CC.start.setDate(CC.start.getDate() + 7); pageTimesheet(m); };
  $('#wnow').onclick = () => { CC.start = monday(new Date()); pageTimesheet(m); };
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
function calcRow(x) {
  const base = x.type === 'ca' ? x.rate * x.shifts : x.type === 'ngay' ? x.rate * x.days : x.type === 'gio' ? Math.round(x.rate * x.hours) : x.rate;
  const commission = Math.round(x.revenue * x.commission / 100);
  return { username: x.username, name: x.name, type: x.type, rate: x.rate, shifts: x.shifts, days: x.days, hours: x.hours, late: x.late, absent: x.absent, revenue: x.revenue, base, commission, allowance: x.allowance, bonus: 0, deduct: 0, total: base + commission + x.allowance, paid: 0 };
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
    try { const rows = (await rpc('bh_payroll_calc', { p_from: f, p_to: t })).map(calcRow); const r = await rpc('bh_payroll_save', { p: { name: `Bảng lương ${f.split('-').reverse().join('/')} – ${t.split('-').reverse().join('/')}`, period_from: f, period_to: t, rows, status: 'tam' } }); closeModal(); toast('Đã tạo ' + r.code); after(); }
    catch (er) { $('#perr', sh).textContent = er.message; busy(e.target, false); }
  };
}
async function payrollDetail(r, box, after) {
  const draft = r.status === 'tam';
  box.innerHTML = `<div class="dtitle">${esc(r.code)} · ${esc(r.name)} ${badge(...PST[r.status])}</div>
    <div class="tw"><table class="dt"><thead><tr><th>Nhân viên</th><th>Lương</th><th class="n">Công / giờ</th><th class="n">Lương chính</th><th class="n">Hoa hồng</th><th class="n">Phụ cấp</th><th class="n">Thưởng</th><th class="n">Giảm trừ</th><th class="n">Tổng lương</th><th class="n">Đã trả</th><th></th></tr></thead><tbody>
    ${r.rows.map((x, i) => `<tr><td><b>${esc(x.name)}</b>${x.late ? `<div class="amber small">${x.late} lần đi muộn</div>` : ''}</td><td class="small">${SAL_TYPE[x.type]}<br>${money(x.rate)}</td><td class="n">${x.shifts} ca · ${x.days} ngày<br><span class="mute small">${qtyF(x.hours)} giờ</span></td><td class="n">${money(x.base)}</td><td class="n">${money(x.commission)}<div class="mute small">DT ${money(x.revenue)}</div></td><td class="n">${money(x.allowance)}</td>
      <td class="n">${draft ? `<input class="sm money pb" data-i="${i}" value="${money(x.bonus || 0)}">` : money(x.bonus || 0)}</td><td class="n">${draft ? `<input class="sm money pd" data-i="${i}" value="${money(x.deduct || 0)}">` : money(x.deduct || 0)}</td>
      <td class="n"><b class="ptot">${money(x.total)}</b></td><td class="n">${money(x.paid || 0)}</td><td>${r.status === 'chot' && (x.paid || 0) < x.total ? `<button class="btn sm" data-pay="${i}">Trả lương</button>` : ''}</td></tr>`).join('')}
    </tbody><tfoot><tr><td colspan="8">Tổng cộng</td><td class="n" id="pgt">${money(r.total)}</td><td class="n">${money(r.paid)}</td><td></td></tr></tfoot></table></div>
    ${draft ? '<div class="dact"><button class="btn danger ghost" id="phuy">Hủy bảng lương</button><button class="btn" id="psave">Lưu tạm</button><button class="btn pri" id="pchot">Chốt lương</button></div>' : ''}`;
  moneyInputs(box);
  const rows = r.rows.map(x => ({ ...x }));
  const recalc = () => { rows.forEach((x, i) => { x.bonus = parseMoney($(`.pb[data-i="${i}"]`, box).value); x.deduct = parseMoney($(`.pd[data-i="${i}"]`, box).value); x.total = x.base + x.commission + x.allowance + x.bonus - x.deduct; $$('.ptot', box)[i].textContent = money(x.total); }); $('#pgt', box).textContent = money(rows.reduce((s, x) => s + x.total, 0)); };
  $$('.pb,.pd', box).forEach(i => i.addEventListener('input', recalc));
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
