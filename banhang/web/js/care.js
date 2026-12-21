// Chăm sóc khách hàng: hộp thư Facebook Fanpage / Instagram / Zalo OA ngay trong phần mềm bán hàng.
// Dữ liệu dùng chung với Thảo Nguyên Inbox (bảng conversations, messages, customers, settings 'inbox').
// Quyền: Chủ / Quản lý đủ quyền; nhân viên cần quyền "cs" và các quyền cs_* (đặt ở Nhân viên → Phân quyền).
import { SUPABASE_URL, S, sb, ok, $, $$, esc, money, can, isAdmin, toast, fail, openModal, closeModal, modalHead, confirmBox, busy, table, icon, readXlsx, exportXlsx, tierOf, ensure, loadCustomers } from './core.js';

// ---------- tiện ích ----------
const camel = o => { if (!o) return o; const r = {}; for (const k in o) r[k.replace(/_([a-z])/g, (m, c) => c.toUpperCase())] = o[k]; return r; };
const snake = o => { const r = {}; for (const k in o) r[k.replace(/[A-Z]/g, c => '_' + c.toLowerCase())] = o[k]; return r; };
const uniq = a => [...new Set(a.filter(Boolean))];
const now = () => Date.now(), DAY = 864e5;
export async function inboxApi(action, data = {}) {
  const { data: r, error } = await sb.functions.invoke('inbox', { body: { action, ...data } });
  if (error) { let msg = error.message; try { const j = await error.context.json(); msg = j.error || msg; } catch (e) { /* giữ nguyên */ } throw new Error(msg || 'Lỗi máy chủ'); }
  return r;
}
const updConv = (id, patch) => sb.from('conversations').update(snake(patch)).eq('id', id).then(ok);
export const normPhone = p => { let s = String(p || '').replace(/[^\d+]/g, ''); if (s.startsWith('+84')) s = '0' + s.slice(3); else if (s.startsWith('84') && s.length >= 11) s = '0' + s.slice(2); s = s.replace(/\D/g, ''); if (s.length === 9) s = '0' + s; return s; };
const timeShort = t => { if (!t) return ''; const d = new Date(t), n = new Date(); if (d.toDateString() === n.toDateString()) return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }); if (now() - t < 6 * DAY) return ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][d.getDay()]; return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }); };
const fmtT = t => t ? new Date(t).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: '2-digit' }) : '';
const dateVN = t => t ? new Date(t).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
const toDateInput = t => { if (!t) return ''; const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const fromDateInput = v => { if (!v) return null; const [y, mo, d] = v.split('-').map(Number); return new Date(y, mo - 1, d, 9).getTime(); };
const endOfToday = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return d.getTime(); };
const initials = n => String(n || '?').trim().split(/\s+/).slice(-2).map(w => w[0]).join('').toUpperCase();
const avColor = s => ['#02829b', '#2563eb', '#7c3aed', '#b7791f', '#0f766e', '#db2777'][[...String(s || '')].reduce((a, c) => a + c.charCodeAt(0), 0) % 6];
const PLAT = { fb: ['Facebook', '#1877f2', 'f'], ig: ['Instagram', '#d62976', 'ig'], zalo: ['Zalo', '#0068ff', 'Z'], manual: ['Nhập tay', '#64748b', '✎'] };
// Loại kênh nhập tay: [tên, màu, chữ trên huy hiệu, mô tả]
const MTYPES = {
  website: ['Khách từ website', '#0f766e', 'W', 'Khách điền form trên website tự vào đây (có mã nhúng form), hoặc nhân viên nhập tay.'],
  seeding: ['Khách seeding', '#b7791f', 'S', 'Khách tìm được từ hội nhóm, bài đăng, bình luận seeding.'],
  zalo_personal: ['Zalo cá nhân', '#0068ff', 'z', 'Khách nhắn qua Zalo cá nhân của shop / nhân viên.'],
  fb_personal: ['Facebook cá nhân', '#1877f2', 'fb', 'Khách nhắn qua Facebook cá nhân, không phải Fanpage.'],
  hotline: ['Hotline / gọi điện', '#dc2626', '☎', 'Khách gọi điện, để lại số qua hotline.'],
  shop: ['Khách đến cửa hàng', '#7c3aed', '⌂', 'Khách ghé cửa hàng cần chăm sóc lại.'],
  other: ['Nguồn khác', '#64748b', '✎', 'TikTok, Shopee, giới thiệu, sự kiện…']
};
const mtypeOf = ch => MTYPES[(ch && ch.settings && ch.settings.type) || 'other'] || MTYPES.other;
const isManual = c => c && c.platform === 'manual';
const platName = x => !x ? '' : x.platform === 'manual' ? mtypeOf(x.settings ? x : C.channels[x.channelId])[0] : (PLAT[x.platform] || [''])[0];
const platBadge = (p, chId) => { let x = PLAT[p] || ['?', '#888', '?']; if (p === 'manual') { const t = mtypeOf(C.channels[chId]); x = [t[0], t[1], t[2]]; } return `<span class="cspb" style="background:${x[1]}" title="${x[0]}">${x[2]}</span>`; };
const DEF_TAGS = [{ name: 'Hỏi giá', color: '#2563eb' }, { name: 'Đã chốt', color: '#16a34a' }, { name: 'Chờ tư vấn', color: '#d97706' }, { name: 'Khách sỉ', color: '#7c3aed' }, { name: 'Bom hàng', color: '#dc2626' }];
const DEF_QUICK = [{ key: 'chao', text: 'Dạ em chào anh/chị {ten} ạ. Em có thể giúp gì cho anh/chị ạ?' }];
const PHONE_RE = /(?:\+?84|0)(?:[\s.\-]?\d){9}(?!\d)/g;
const maskP = p => p ? '•••••' + String(p).replace(/\D/g, '').slice(-3) : '';
const showP = p => can('cs_phone') ? p : maskP(p);
const maskText = t => can('cs_phone') ? String(t == null ? '' : t) : String(t == null ? '' : t).replace(PHONE_RE, maskP);
const opt = (v, l, cur) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`;

// ---------- trạng thái ----------
const C = { convs: [], channels: {}, cfg: {}, crmStaff: [], cur: null, msgs: [], f: { tab: 'all', ch: '', tag: '', q: '' }, lim: 300, mode: 'reply', replyTo: null, sending: false, seen: new Set(), rt: null, convRt: null, started: false, cust: [], custTab: 'care', custQ: '', custLim: 300 };
const inbox = () => C.cfg || {};
const tags = () => inbox().tags || DEF_TAGS;
const quick = () => inbox().quick || DEF_QUICK;
const tagColor = n => (tags().find(t => t.name === n) || {}).color || '#64748b';
const careDays = () => Number(inbox().careDays) || 30;
const fill = (t, c) => String(t).replace(/\{ten\}/g, String((c && c.customer && c.customer.name) || 'anh/chị').trim().split(/\s+/).pop()).replace(/\{hoten\}/g, (c && c.customer && c.customer.name) || 'anh/chị');
const me = () => S.me.username;
// Người nhận việc: nhân viên bán hàng có quyền chăm sóc + tài khoản Inbox cũ
const agents = () => uniq([...S.staff.filter(s => s.active && (['owner', 'admin'].includes(s.role) || (s.perms || {}).cs === true)).map(s => s.username), ...C.crmStaff.filter(s => s.active).map(s => s.username)]);
const nameOf = u => !u ? '—' : u === 'auto' ? 'Tự động' : u === 'fanpage' ? 'Trang (ngoài app)' : u === 'zalo-oa' ? 'OA (ngoài app)' : ((S.staff.find(s => s.username === u) || C.crmStaff.find(s => s.username === u)) || {}).name || u;
const scopeOK = c => { if (isAdmin()) return true; const sc = (S.me.perms || {}).cs_scope || 'all'; return sc === 'mine' ? c.assignee === me() : sc === 'free' ? !c.assignee || c.assignee === me() : true; };
const convShown = c => { const ch = C.channels[c.channelId]; return !(ch && ch.removed) && scopeOK(c); };
function avatar(c, size = '') {
  const n = (c.customer && c.customer.name) || '?', url = c.customer && c.customer.avatar;
  return `<div class="csav ${size}" style="background:${avColor(n)}">${url ? `<img src="${esc(url)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}<span>${esc(initials(n))}</span>${platBadge(c.platform, c.channelId)}</div>`;
}
let actx;
function ding() { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = 880; g.gain.value = 0.08; o.connect(g); g.connect(actx.destination); o.start(); g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + 0.35); o.stop(actx.currentTime + 0.36); } catch (e) { /* bỏ qua */ } }

// ---------- tải dữ liệu + cập nhật tức thì ----------
async function loadCfg() { const r = await sb.from('settings').select('value').eq('key', 'inbox').maybeSingle(); C.cfg = (r.data && r.data.value) || {}; }
async function loadChannels() { const r = await sb.from('channels').select('*'); C.channels = {}; (r.data || []).map(camel).forEach(c => { C.channels[c.id] = c; }); }
async function loadCrmStaff() { const r = await sb.from('staff').select('username,name,role,active'); C.crmStaff = r.data || []; }
async function loadConvs() {
  const r = await sb.from('conversations').select('*').order('updated_at', { ascending: false }).limit(C.lim);
  if (r.error) return toast('Không tải được hội thoại: ' + r.error.message, true);
  C.convs = r.data.map(camel).filter(convShown); afterConvs();
}
async function saveInbox(patch) { const v = { ...inbox(), ...patch }; ok(await sb.from('settings').upsert({ key: 'inbox', value: v })); C.cfg = v; }
function onConvChange(pl) {
  if (pl.eventType === 'DELETE') { C.convs = C.convs.filter(x => x.id !== (pl.old || {}).id); return afterConvs(); }
  const c = camel(pl.new), i = C.convs.findIndex(x => x.id === c.id);
  if (!convShown(c)) { if (i >= 0) C.convs.splice(i, 1); return afterConvs(); }
  if (i >= 0) C.convs[i] = c; else C.convs.push(c);
  C.convs.sort((a, b) => b.updatedAt - a.updatedAt);
  if (c.last && !c.last.fromPage && c.last.at > now() - 60e3 && !C.seen.has(c.id + c.last.at)) {
    C.seen.add(c.id + c.last.at);
    if (!c.assignee || c.assignee === me()) {
      ding();
      if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
        try { const n = new Notification((c.customer && c.customer.name) || 'Tin mới', { body: maskText(c.last.text), icon: 'icon-192.png', tag: c.id }); n.onclick = () => { window.focus(); location.hash = '#/hopthu?c=' + encodeURIComponent(c.id); n.close(); }; } catch (e) { /* bỏ qua */ }
      }
    }
  }
  afterConvs();
}
function afterConvs() {
  const unread = C.convs.filter(c => (c.unread || 0) > 0).length;
  $$('.csbadge').forEach(b => { b.textContent = unread > 99 ? '99+' : unread; b.hidden = !unread; });
  if ($('#csitems')) { renderList(); const c = curConv(); if (c) { renderHead(c); renderSide(c); } }
}
// Gọi khi vào app: theo dõi tin mới để hiện số chưa đọc trên menu, kêu "ting"
export async function startCare() {
  if (C.started || !can('cs')) return; C.started = true;
  try { await Promise.all([loadCfg(), loadChannels(), loadCrmStaff()]); await loadConvs(); } catch (e) { console.error(e); }
  C.rt = sb.channel('cskh')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, onConvChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'channels' }, () => loadChannels().then(afterConvs))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'settings' }, () => loadCfg().then(afterConvs))
    .subscribe(st => { if (st === 'SUBSCRIBED' && C.rtReady) loadConvs(); if (st === 'SUBSCRIBED') C.rtReady = true; });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && C.started) loadConvs(); });
}

// ======================= HỘI THOẠI =======================
const curConv = () => C.convs.find(x => x.id === C.cur);
export async function pageInbox(m, qs) {
  if (!can('cs')) return noCs(m);
  if (!C.started) await startCare();
  const id = qs && qs.get('c');
  if (!$('.csw', m)) {
    C.cur = null; stopConv();
    m.innerHTML = `<div class="csw${id ? ' open' : ''}">
      <section class="cslist"><div class="cshead"><div class="row"><h1 class="grow">Hội thoại</h1><button class="btn sm" id="csadd" title="Thêm khách từ website, seeding, Zalo cá nhân…" hidden>+ Thêm khách</button><select id="csch" class="sm"></select></div>
        <div class="srch">${icon('search')}<input id="csq" placeholder="Tìm tên, SĐT, nội dung…" value="${esc(C.f.q)}"></div>
        <div class="cstabs" id="cstabs"></div><select id="cstag" class="sm"></select></div><div class="csitems" id="csitems"></div></section>
      <section class="cschat" id="cschat"><div class="csempty">${icon('chat')}<p>Chọn một hội thoại để bắt đầu</p></div></section>
      <aside class="csside" id="csside"></aside></div>`;
    let t; $('#csq').oninput = e => { clearTimeout(t); t = setTimeout(() => { C.f.q = e.target.value; renderList(); }, 150); };
    $('#csch').onchange = e => { C.f.ch = e.target.value; renderList(); };
    $('#cstag').onchange = e => { C.f.tag = e.target.value; renderList(); };
    $('#csadd').onclick = () => addLeadForm();
    $('#csitems').onclick = e => { const r = e.target.closest('[data-cid]'); if (r) location.hash = '#/hopthu?c=' + encodeURIComponent(r.dataset.cid); if (e.target.id === 'csmore') { C.lim += 300; loadConvs(); } };
  }
  renderList();
  const ab = $('#csadd'); if (ab) ab.hidden = !manualChans().length || !(can('cs_reply') || can('cs_custEdit'));
  $('.csw', m).classList.toggle('open', !!id);
  if (id && id !== C.cur) openConv(id);
  if (!id && C.cur) { C.cur = null; stopConv(); $('#cschat').innerHTML = `<div class="csempty">${icon('chat')}<p>Chọn một hội thoại để bắt đầu</p></div>`; $('#csside').innerHTML = ''; }
}
const manualChans = () => Object.values(C.channels).filter(ch => ch.platform === 'manual' && !ch.removed && ch.on !== false);
// Nhân viên thêm 1 khách vào kênh nhập tay (website, seeding, Zalo cá nhân…)
export function addLeadForm(chId) {
  const L = manualChans();
  if (!L.length) return toast(isAdmin() ? 'Chưa có kênh nhập tay. Vào Cài đặt chăm sóc → + Thêm kênh.' : 'Chưa có kênh nhập tay. Nhờ chủ cửa hàng thêm kênh ở Cài đặt chăm sóc.', true);
  const sh = openModal(`${modalHead('Thêm khách cần chăm sóc')}<form id="ldf" class="mbody">
    <label class="f"><span>Kênh / nguồn khách</span><select name="ch">${L.map(ch => `<option value="${esc(ch.id)}"${ch.id === chId ? ' selected' : ''}>${esc(mtypeOf(ch)[0])} · ${esc(ch.name)}</option>`).join('')}</select></label>
    <div class="fgrid"><label class="f"><span>Tên khách</span><input name="name" maxlength="120" autocomplete="off"></label><label class="f"><span>Số điện thoại</span><input name="phone" inputmode="tel" maxlength="20" autocomplete="off"></label></div>
    <label class="f"><span>Địa chỉ</span><input name="address" maxlength="300"></label>
    <label class="f"><span>Nhu cầu / nội dung khách hỏi</span><textarea name="text" rows="3" maxlength="2000" placeholder="VD: hỏi giá sỉ siro, xin báo giá 10 thùng…"></textarea></label>
    ${can('cs_assign') ? `<label class="f"><span>Giao cho</span><select name="assignee"><option value="">Tôi</option>${agents().filter(u => u !== me()).map(u => `<option value="${esc(u)}">${esc(nameOf(u))}</option>`).join('')}</select></label>` : ''}
    <p class="small mute">Cùng kênh mà trùng số điện thoại thì ghi tiếp vào hội thoại cũ của khách.</p>
    <div class="mfoot"><button type="button" class="btn" data-close>Hủy</button><button class="btn pri">Thêm khách</button></div></form>`);
  $('#ldf', sh).onsubmit = async e => {
    e.preventDefault(); const f = e.target, b = $('.btn.pri', f);
    if (!f.name.value.trim() && !f.phone.value.trim()) return toast('Nhập tên hoặc số điện thoại khách', true);
    busy(b, true);
    try {
      const { data, error } = await sb.rpc('crm_lead_add', { p: { channel_id: f.ch.value, name: f.name.value.trim(), phone: f.phone.value.trim(), address: f.address.value.trim(), text: f.text.value.trim(), assignee: (f.assignee && f.assignee.value) || '' } });
      if (error) throw new Error(error.message);
      closeModal(); toast('Đã thêm khách'); await loadConvs(); location.hash = '#/hopthu?c=' + encodeURIComponent(data);
    } catch (er) { fail(er); busy(b, false); }
  };
}
const noCs = m => { m.innerHTML = `<div class="page"><div class="card center-t hero"><h2>Bạn chưa được vào mục Chăm sóc khách hàng</h2><p class="mute">Nhờ chủ cửa hàng bật quyền ở Nhân viên → Phân quyền → Chăm sóc khách hàng.</p></div></div>`; };
function filtered() {
  const f = C.f, q = f.q.trim().toLowerCase(), qp = normPhone(q);
  return C.convs.filter(c => {
    if (f.ch && c.channelId !== f.ch) return false;
    if (f.tag && !(c.tags || []).includes(f.tag)) return false;
    if (f.tab === 'unread' && !(c.unread > 0)) return false;
    if (f.tab === 'msg' && c.kind !== 'msg') return false;
    if (f.tab === 'cmt' && c.kind !== 'cmt') return false;
    if (f.tab === 'phone' && !c.hasPhone) return false;
    if (f.tab === 'noreply' && !c.needReply) return false;
    if (f.tab === 'mine' && c.assignee !== me()) return false;
    if (q) {
      const hay = [c.customer && c.customer.name, maskText(c.last && c.last.text), can('cs_phone') ? (c.phones || []).join(' ') + ' ' + (c.customerPhone || '') : '', c.note].join(' ').toLowerCase();
      if (!hay.includes(q) && !(can('cs_phone') && qp.length >= 4 && (c.phones || []).concat(c.customerPhone || []).some(p => p.includes(qp)))) return false;
    }
    return true;
  });
}
function renderList() {
  const box = $('#csitems'); if (!box) return;
  const chs = Object.values(C.channels).filter(c => !c.removed);
  $('#csch').innerHTML = '<option value="">Mọi kênh</option>' + chs.map(c => opt(c.id, platName(c) + ' · ' + c.name, C.f.ch)).join('');
  $('#cstag').innerHTML = '<option value="">Mọi thẻ</option>' + tags().map(t => opt(t.name, t.name, C.f.tag)).join('');
  const cnt = k => C.convs.filter(c => k === 'unread' ? c.unread > 0 : k === 'noreply' ? c.needReply : k === 'mine' ? c.assignee === me() : true).length;
  $('#cstabs').innerHTML = [['all', 'Tất cả'], ['unread', 'Chưa đọc', cnt('unread')], ['noreply', 'Chưa trả lời', cnt('noreply')], ['msg', 'Tin nhắn'], ['cmt', 'Bình luận'], ['phone', 'Có SĐT'], ['mine', 'Của tôi', cnt('mine')]]
    .map(([k, l, n]) => `<button class="pill${C.f.tab === k ? ' on' : ''}" data-tab="${k}">${l}${n ? ` <b>${n}</b>` : ''}</button>`).join('');
  $('#cstabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { C.f.tab = b.dataset.tab; renderList(); } };
  const L = filtered();
  box.innerHTML = L.length ? L.map(c => `<div class="csi${c.id === C.cur ? ' on' : ''}${c.unread > 0 ? ' unread' : ''}" data-cid="${esc(c.id)}">${avatar(c)}
      <div class="csb"><div class="r1"><b>${esc((c.customer && c.customer.name) || 'Khách')}</b><span class="mute small">${timeShort(c.updatedAt)}</span></div>
        <div class="r2"><span class="pv">${c.kind === 'cmt' ? '💬 ' : ''}${c.last && c.last.fromPage ? '<i>Bạn: </i>' : ''}${esc(maskText((c.last && c.last.text) || ''))}</span>${c.unread > 0 ? `<b class="ub">${c.unread}</b>` : ''}</div>
        <div class="r3">${c.hasPhone ? `<span class="ph">☎ ${esc(showP((c.phones || [])[0] || ''))}</span>` : ''}${(c.tags || []).map(t => `<span class="cstg" style="--c:${tagColor(t)}">${esc(t)}</span>`).join('')}${c.assignee ? `<span class="as">${esc(nameOf(c.assignee))}</span>` : ''}</div></div></div>`).join('')
    + (C.convs.length >= C.lim ? '<button class="btn sm" id="csmore" style="margin:10px auto;display:block">Tải thêm</button>' : '')
    : `<div class="csempty sm">${chs.length ? 'Không có hội thoại nào khớp bộ lọc.' : `Chưa có kênh nào được kết nối.${isAdmin() ? ' Vào <a href="#/caidatcs">Cài đặt chăm sóc</a> để kết nối Fanpage.' : ' Nhờ chủ cửa hàng kết nối Fanpage.'}`}</div>`;
}
function stopConv() { if (C.convRt) { sb.removeChannel(C.convRt); C.convRt = null; } }
function openConv(id) {
  C.cur = id; C.msgs = []; C.mode = 'reply'; C.replyTo = null;
  stopConv();
  const c = curConv();
  $('#cschat').innerHTML = `<header class="cshd" id="cshd"></header><div class="csmsgs" id="csmsgs"><div class="center"><div class="spin"></div></div></div><div class="cscomp" id="cscomp"></div>`;
  const mount = x => { renderHead(x); renderSide(x); renderComposer(x); };
  if (c) mount(c); else sb.from('conversations').select('*').eq('id', id).maybeSingle().then(r => { if (r.data) { const x = camel(r.data); C.convs.push(x); mount(x); } else $('#csmsgs').innerHTML = '<p class="mute center-t">Không thấy hội thoại (có thể bạn không được xem).</p>'; });
  const loadMsgs = async () => { const r = await sb.from('messages').select('*').eq('conv_id', id).order('at', { ascending: false }).limit(200); if (C.cur === id && r.data) { C.msgs = r.data.map(camel).reverse(); renderMsgs(); } };
  C.convRt = sb.channel('csconv-' + id)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: 'conv_id=eq.' + id }, pl => {
      const mm = camel(pl.new); if (!mm || !mm.id) return; const i = C.msgs.findIndex(x => x.id === mm.id);
      if (i >= 0) C.msgs[i] = mm; else C.msgs.push(mm); C.msgs.sort((a, b) => a.at - b.at); renderMsgs();
    })
    .subscribe(st => { if (st === 'SUBSCRIBED') loadMsgs(); });
  loadMsgs();
  if (c && c.unread > 0) updConv(id, { unread: 0, readAt: now(), readBy: me() }).catch(() => {});
  renderList();
}
function renderHead(c) {
  const h = $('#cshd'); if (!h) return;
  if (c.unread > 0 && !document.hidden) updConv(c.id, { unread: 0, readAt: now(), readBy: me() }).catch(() => {});
  const canA = can('cs_assign');
  h.innerHTML = `<a href="#/hopthu" class="btn icon csback" title="Quay lại">‹</a>${avatar(c, 'sm')}
    <div class="grow csn"><b>${esc((c.customer && c.customer.name) || 'Khách')}</b><div class="small mute">${platName(c)} · ${esc(c.pageName || '')} · ${c.kind === 'cmt' ? 'Bình luận' : 'Tin nhắn'}</div></div>
    <select id="csasg" class="sm" title="Người phụ trách"${!canA && c.assignee && c.assignee !== me() ? ' disabled' : ''}><option value="">Chưa giao</option>${(canA ? agents() : uniq([me(), c.assignee])).map(u => opt(u, nameOf(u), c.assignee || '')).join('')}</select>
    <button class="btn sm" id="csdone" title="Đánh dấu đã xử lý">${c.needReply ? '✓ Xong' : 'Đã xong'}</button><button class="btn sm csinfo" id="csinfo">Thông tin</button>`;
  $('#csasg').onchange = e => updConv(c.id, { assignee: e.target.value || null }).then(() => toast('Đã giao hội thoại'), er => fail(er));
  $('#csdone').onclick = () => updConv(c.id, { needReply: false, unread: 0 }).catch(fail);
  $('#csinfo').onclick = () => $('.csw').classList.toggle('side');
}
function renderMsgs() {
  const box = $('#csmsgs'), c = curConv(); if (!box) return;
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80 || !box.dataset.ready;
  let html = '';
  if (c && c.kind === 'cmt' && c.post) html += `<div class="cspost">${c.post.picture ? `<img src="${esc(c.post.picture)}" alt="" referrerpolicy="no-referrer">` : ''}<div><div class="small mute">Bài viết</div><div>${esc(c.post.text || '(không có nội dung)')}</div>${c.post.link ? `<a href="${esc(c.post.link)}" target="_blank" rel="noopener" class="small">Mở bài viết ↗</a>` : ''}</div></div>`;
  let lastDay = '';
  for (const mm of C.msgs) {
    const day = new Date(mm.at).toLocaleDateString('vi-VN'); if (day !== lastDay) { html += `<div class="csday">${day}</div>`; lastDay = day; }
    const mine = mm.sender === 'page';
    const att = (mm.attachments || []).map(a => a.type === 'image' && a.url ? `<a href="${esc(a.url)}" target="_blank" rel="noopener"><img class="csimg" src="${esc(a.url)}" alt="" referrerpolicy="no-referrer"></a>` : a.url ? `<a href="${esc(a.url)}" target="_blank" rel="noopener">📎 ${esc(a.type || 'Tệp')}</a>` : `<span>[${esc(a.type || 'đính kèm')}]</span>`).join('');
    const act = c && c.kind === 'cmt' && mm.commentId && !mine && !mm.deleted ? `<div class="csact">
        ${can('cs_reply') ? `<button data-act="reply" data-cm="${esc(mm.commentId)}">Trả lời</button>${c.platform !== 'zalo' ? `<button data-act="private" data-cm="${esc(mm.commentId)}">Nhắn riêng</button>` : ''}` : ''}
        ${can('cs_comment') ? `<button data-act="${mm.hidden ? 'unhide' : 'hide'}" data-cm="${esc(mm.commentId)}">${mm.hidden ? 'Hiện' : 'Ẩn'}</button>` : ''}
        ${c.platform === 'fb' && can('cs_comment') ? `<button data-act="like" data-cm="${esc(mm.commentId)}">${mm.liked ? '♥ Đã thích' : 'Thích'}</button>` : ''}
        ${isAdmin() ? `<button data-act="del" data-cm="${esc(mm.commentId)}" class="red">Xóa</button>` : ''}</div>` : '';
    html += `<div class="csm ${mine ? 'out' : 'in'}${mm.hidden ? ' hid' : ''}${mm.deleted ? ' del' : ''}"><div class="bub">${mm.hidden ? '<span class="flag">Đã ẩn</span>' : ''}${mm.deleted ? '<span class="flag">Đã xóa</span>' : ''}${esc(maskText(mm.text)).replace(/\n/g, '<br>')}${att}</div>
      <div class="meta">${mine ? esc(nameOf(mm.byUser)) + (mm.auto ? ' · ⚡' : '') + ' · ' : ''}${fmtT(mm.at)}</div>${act}</div>`;
  }
  box.innerHTML = html || '<p class="mute center-t">Chưa có tin nhắn.</p>';
  box.dataset.ready = 1; if (atBottom) box.scrollTop = box.scrollHeight;
  box.onclick = async e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const cm = b.dataset.cm, a = b.dataset.act;
    if (a === 'reply' || a === 'private') { C.mode = a; C.replyTo = cm; renderComposer(curConv()); const t = $('#cstext'); if (t) t.focus(); return; }
    b.disabled = true;
    try {
      if (a === 'hide' || a === 'unhide') { await inboxApi('hideComment', { convId: C.cur, commentId: cm, hide: a === 'hide' }); toast(a === 'hide' ? 'Đã ẩn bình luận' : 'Đã hiện bình luận'); }
      if (a === 'like') { await inboxApi('likeComment', { convId: C.cur, commentId: cm }); toast('Đã thích'); }
      if (a === 'del') { if (!await confirmBox('Xóa hẳn bình luận này trên Facebook?', 'Xóa')) { b.disabled = false; return; } await inboxApi('deleteComment', { convId: C.cur, commentId: cm }); toast('Đã xóa'); }
    } catch (er) { fail(er); b.disabled = false; }
  };
}
// Khách ở kênh nhập tay không nhắn qua app được: ghi lại việc đã chăm sóc (đã gọi, đã nhắn Zalo…)
function manualComposer(box, c) {
  const ph = (c.phones && c.phones[0]) || c.customerPhone || '';
  box.innerHTML = `<div class="small mute" style="margin-bottom:6px">Khách từ <b>${esc(platName(c))}</b>: liên hệ khách ngoài app${ph && can('cs_phone') ? ` (<a href="tel:${esc(ph)}">gọi ${esc(ph)}</a> · <a href="https://zalo.me/${esc(ph)}" target="_blank" rel="noopener">mở Zalo</a>)` : ''}, rồi ghi lại kết quả chăm sóc ở đây.</div>
    <div class="csq">${['Đã gọi, khách chưa nghe máy', 'Đã tư vấn, khách hẹn lại', 'Đã gửi báo giá qua Zalo', 'Khách đã chốt đơn'].map(t => `<button data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div>
    <div class="csrow"><textarea id="cstext" rows="1" placeholder="Ghi chú chăm sóc: đã gọi, khách hẹn thứ 2…"></textarea><button class="btn pri" id="cssend">Lưu ghi chú</button></div>`;
  const ta = $('#cstext');
  $('.csq', box).onclick = e => { const b = e.target.closest('[data-t]'); if (b) { ta.value = b.dataset.t; ta.focus(); } };
  ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); save(); } };
  $('#cssend').onclick = save;
  async function save() {
    const text = ta.value.trim(); if (!text || C.sending) return;
    C.sending = true; $('#cssend').disabled = true;
    try { const { error } = await sb.rpc('crm_note_add', { p_conv: c.id, p_text: text }); if (error) throw new Error(error.message); ta.value = ''; toast('Đã lưu ghi chú'); } catch (er) { fail(er); }
    C.sending = false; const b = $('#cssend'); if (b) b.disabled = false;
  }
}
function renderComposer(c) {
  const box = $('#cscomp'); if (!box || !c) return;
  if (!can('cs_reply')) { box.innerHTML = '<p class="mute small center-t">Bạn chỉ được xem, chưa được cấp quyền trả lời khách.</p>'; return; }
  if (isManual(c)) return manualComposer(box, c);
  const isCmt = c.kind === 'cmt'; if (isCmt && C.mode !== 'private') C.mode = 'reply';
  const win = c.kind === 'msg' && c.lastCustomerAt ? now() - c.lastCustomerAt : 0;
  const warn = c.kind === 'msg' && c.platform !== 'zalo' && win > 24 * 3600e3 ? 'Đã quá 24 giờ từ tin cuối của khách: Facebook có thể chặn tin nhắn này.'
    : c.platform === 'zalo' && win > 7 * DAY ? 'Đã quá 7 ngày từ lần tương tác cuối: Zalo không cho nhắn tiếp.' : '';
  box.innerHTML = `${isCmt ? `<div class="csmode"><button class="pill${C.mode === 'reply' ? ' on' : ''}" data-mode="reply">Trả lời bình luận</button>${c.platform !== 'zalo' ? `<button class="pill${C.mode === 'private' ? ' on' : ''}" data-mode="private">Nhắn riêng (Messenger)</button>` : ''}
      <span class="small mute">${C.replyTo ? '→ bình luận đã chọn <a href="#" id="csclr">bỏ chọn</a>' : '→ bình luận mới nhất'}</span></div>` : ''}
    ${warn ? `<div class="warnline">⚠ ${warn}</div>` : ''}
    <div class="csq">${quick().map((q, i) => `<button data-q="${i}" title="${esc(q.text)}">/${esc(q.key)}</button>`).join('')}</div>
    <div class="csrow"><textarea id="cstext" rows="1" placeholder="${isCmt ? (C.mode === 'private' ? 'Nhắn riêng vào Messenger của khách…' : 'Trả lời công khai dưới bình luận…') : 'Nhập tin nhắn… (gõ / để chọn mẫu)'}"></textarea><button class="btn pri" id="cssend">Gửi</button></div>
    <div class="csqpop" id="csqpop" hidden></div>`;
  const ta = $('#cstext'), pop = $('#csqpop');
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(160, ta.scrollHeight) + 'px'; };
  $$('[data-mode]', box).forEach(b => b.onclick = () => { C.mode = b.dataset.mode; renderComposer(curConv()); $('#cstext').focus(); });
  const clr = $('#csclr'); if (clr) clr.onclick = e => { e.preventDefault(); C.replyTo = null; renderComposer(curConv()); };
  $('.csq', box).onclick = e => { const b = e.target.closest('[data-q]'); if (b) { ta.value = fill(quick()[+b.dataset.q].text, curConv()); ta.focus(); grow(); } };
  ta.oninput = () => {
    grow(); const mm = ta.value.match(/^\/(\S*)$/); if (!mm) { pop.hidden = true; return; }
    const L = quick().filter(q => q.key.startsWith(mm[1]) || q.text.toLowerCase().includes(mm[1].toLowerCase()));
    pop.innerHTML = L.map((q, i) => `<button data-k="${esc(q.key)}" class="${i === 0 ? 'on' : ''}"><b>/${esc(q.key)}</b> ${esc(q.text.slice(0, 80))}</button>`).join('') || '<div class="small mute" style="padding:8px">Không có mẫu</div>';
    pop.hidden = false;
  };
  pop.onclick = e => { const b = e.target.closest('[data-k]'); if (b) { ta.value = fill(quick().find(q => q.key === b.dataset.k).text, curConv()); pop.hidden = true; ta.focus(); grow(); } };
  ta.onkeydown = e => {
    if (!pop.hidden && (e.key === 'Enter' || e.key === 'Tab')) { const b = pop.querySelector('.on'); if (b) { e.preventDefault(); b.click(); return; } }
    if (e.key === 'Escape') pop.hidden = true;
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
  };
  $('#cssend').onclick = send;
  async function send() {
    const text = ta.value.trim(), c2 = curConv(); if (!text || C.sending || !c2) return;
    C.sending = true; $('#cssend').disabled = true;
    try {
      if (c2.kind === 'msg') await inboxApi('send', { convId: c2.id, text });
      else if (C.mode === 'private') { await inboxApi('privateReply', { convId: c2.id, commentId: C.replyTo, text }); toast('Đã nhắn riêng. Hội thoại Messenger đã được tạo ở mục Tin nhắn.'); }
      else await inboxApi('replyComment', { convId: c2.id, commentId: C.replyTo, text });
      ta.value = ''; grow(); C.replyTo = null; if (c2.kind === 'cmt') renderComposer(c2);
    } catch (er) { fail(er); }
    C.sending = false; const sb2 = $('#cssend'); if (sb2) sb2.disabled = false;
  }
}
// Cột phải: khách, SĐT, thẻ, thông tin giao hàng, liên kết khách bán hàng + lên đơn
function posCustomerOf(c) {
  const phones = uniq([c.customerPhone, ...(c.phones || [])].map(normPhone));
  return phones.length ? S.customers.find(x => phones.includes(normPhone(x.phone))) : null;
}
function renderSide(c) {
  const box = $('#csside'); if (!box) return;
  if (box.contains(document.activeElement) && document.activeElement.matches('input,textarea')) return;
  const phones = uniq([c.customerPhone, ...(c.phones || [])]), canP = can('cs_phone'), pc = posCustomerOf(c), tr = pc ? tierOf(pc) : null;
  box.innerHTML = `<button class="btn sm csclose">← Quay lại chat</button>
    <div class="cssb center-t">${avatar(c, 'lg')}<h3>${esc(c.customerName || (c.customer && c.customer.name) || 'Khách')}</h3><div class="small mute">${platName(c)} · ${esc(c.pageName || '')}</div><div class="small mute">Bắt đầu ${fmtT(c.createdAt)}</div></div>
    <div class="cssb"><h4>Số điện thoại</h4>${phones.length ? phones.map(p => canP ? `<div class="csph"><a href="tel:${esc(p)}">☎ ${esc(p)}</a><button class="lnk" data-copy="${esc(p)}">Sao chép</button></div>` : `<div class="csph"><span>☎ ${esc(maskP(p))}</span><span class="small mute">ẩn số</span></div>`).join('') : '<p class="small mute">Chưa có. Số khách gửi trong tin nhắn/bình luận sẽ tự hiện ở đây.</p>'}</div>
    <div class="cssb"><h4>Khách trong phần mềm bán hàng</h4>${pc ? `<p><b>${esc(pc.name)}</b> ${tr ? `<span class="bdg tier">${esc(tr.name)}</span>` : ''}<br><span class="small">Đã mua ${money(pc.total_spent || 0)}${pc.debt ? ` · <span class="red">nợ ${money(pc.debt)}</span>` : ''}${pc.points ? ` · ${pc.points} điểm` : ''}</span></p>` : '<p class="small mute">Chưa có khách nào trùng số điện thoại. Khi lên đơn, phần mềm tự tạo khách mới.</p>'}
      ${can('cs_order') && can('ban') ? '<button class="btn pri wide" id="csorder">Lên đơn bán hàng</button>' : ''}</div>
    <div class="cssb"><h4>Thẻ</h4><div class="cstags">${tags().map(t => `<button class="cstg${(c.tags || []).includes(t.name) ? ' on' : ''}" style="--c:${t.color}" data-tag="${esc(t.name)}">${esc(t.name)}</button>`).join('')}</div></div>
    <div class="cssb"><h4>Thông tin giao hàng</h4>
      <input id="csname" placeholder="Họ tên" value="${esc(c.customerName || (c.customer && c.customer.name) || '')}">
      ${canP ? `<input id="csphone" placeholder="Số điện thoại" inputmode="tel" value="${esc(c.customerPhone || phones[0] || '')}">` : ''}
      <textarea id="csaddr" rows="2" placeholder="Địa chỉ giao hàng">${esc(c.address || '')}</textarea>
      <textarea id="csnote" rows="2" placeholder="Ghi chú nội bộ (khách không thấy)">${esc(c.note || '')}</textarea>
      <button class="btn sm" id="cssave">Lưu thông tin</button></div>`;
  $('.csclose', box).onclick = () => $('.csw').classList.remove('side');
  $$('[data-copy]', box).forEach(b => b.onclick = () => navigator.clipboard.writeText(b.dataset.copy).then(() => toast('Đã sao chép')));
  $$('[data-tag]', box).forEach(b => b.onclick = () => { const t = b.dataset.tag, L = c.tags || []; updConv(c.id, { tags: L.includes(t) ? L.filter(x => x !== t) : L.concat(t) }).catch(fail); });
  const info = () => { const ph = canP ? normPhone($('#csphone', box).value) : ''; return { customerName: $('#csname', box).value.trim(), ...(canP ? { customerPhone: ph } : {}), address: $('#csaddr', box).value.trim(), note: $('#csnote', box).value.trim(), ...(ph ? { hasPhone: true, phones: uniq([...(c.phones || []), ph]) } : {}) }; };
  $('#cssave', box).onclick = () => updConv(c.id, info()).then(() => toast('Đã lưu')).catch(fail);
  const ob = $('#csorder', box); if (ob) ob.onclick = async e => {
    busy(e.target, true);
    try {
      const d = info(); await updConv(c.id, d).catch(() => {});
      const phone = d.customerPhone || normPhone(phones[0] || ''), name = d.customerName || (c.customer && c.customer.name) || 'Khách';
      let cu = posCustomerOf({ ...c, customerPhone: phone });
      if (!cu && (phone || name)) {
        const r = await sb.from('bh_customers').insert({ name, phone: phone || '', address: d.address || '', note: 'Từ ' + (platName(c)) + ' – ' + (c.pageName || '') }).select().single();
        if (!r.error) { cu = r.data; S.customers.push(cu); }
      }
      sessionStorage.setItem('tnbh-pos-pre', JSON.stringify({ customer: cu ? cu.id : null, note: `Đơn từ ${platName(c)} (${c.pageName || ''}) – ${name}`, receiver: name, phone, address: d.address || '' }));
      location.hash = '#/banhang';
    } catch (er) { fail(er); busy(e.target, false); }
  };
}

// ======================= KHÁCH CẦN CHĂM SÓC =======================
function careOf(c) {
  const r = [], eod = endOfToday(), last = c.lastContactAt || c.createdAt || now(), gap = Math.floor((now() - last) / DAY), later = c.nextCareAt && c.nextCareAt > eod;
  if (c.nextCareAt && c.nextCareAt <= eod) r.push(['due', 'Đến hẹn ' + dateVN(c.nextCareAt)]);
  if (!later && gap >= careDays()) r.push(['stale', gap + ' ngày chưa liên hệ']);
  if (!later && !c.orderCount && (c.convIds || []).length && gap >= 1) r.push(['nobuy', 'Hỏi nhưng chưa mua']);
  return r;
}
async function loadCareCustomers() { const r = await sb.from('customers').select('*').order('created_at', { ascending: false }).limit(10000); if (r.error) throw new Error(r.error.message); C.cust = r.data.map(camel); }
export async function pageCareCustomers(m) {
  if (!can('cs_customers')) return noCs(m);
  if (!C.started) await startCare();
  m.innerHTML = `<div class="page"><div class="phead"><h1>Khách cần chăm sóc <span class="mute" id="cucnt"></span></h1><div class="pact">
      ${can('cs_custEdit') ? '<button class="btn ol" id="cunew">+ Thêm khách</button>' : ''}${can('cs_custImport') ? '<button class="btn ol" id="cuimp">Tải file lên</button><input type="file" id="cuimpf" accept=".xlsx,.xls,.csv" hidden>' : ''}
      <button class="btn ol" id="cusync" title="Gom khách từ các hội thoại và cập nhật số đơn">Cập nhật từ hội thoại</button>${can('cs_custExport') && can('cs_phone') ? '<button class="btn ol" id="cuexp">Xuất file</button>' : ''}</div></div>
    <div class="card"><div class="row wrap"><div class="srch grow">${icon('search')}<input id="cuq" placeholder="Tìm tên, SĐT, địa chỉ, ghi chú…" value="${esc(C.custQ)}"></div></div><div class="pills mt" id="cutabs"></div></div>
    <div class="card flush" id="culist"><div class="center"><div class="spin"></div></div></div></div>`;
  let t; $('#cuq').oninput = e => { clearTimeout(t); t = setTimeout(() => { C.custQ = e.target.value; drawCust(); }, 150); };
  const nb = $('#cunew'); if (nb) nb.onclick = () => custForm(null);
  const ib = $('#cuimp'); if (ib) { ib.onclick = () => $('#cuimpf').click(); $('#cuimpf').onchange = e => importCust(e.target.files[0]).finally(() => { e.target.value = ''; }); }
  const eb = $('#cuexp'); if (eb) eb.onclick = () => exportXlsx('khach-cham-soc', C.cust.map(c => ({ 'Họ tên': c.name, 'Số điện thoại': c.phone, 'Địa chỉ': c.address, 'Ghi chú': c.note, 'Thẻ': (c.tags || []).join(', '), 'Phụ trách': nameOf(c.assignee), 'Số đơn': c.orderCount || 0, 'Liên hệ gần nhất': fmtT(c.lastContactAt), 'Hẹn chăm sóc': dateVN(c.nextCareAt) })));
  $('#cusync').onclick = async e => { busy(e.target, true); const r = await sb.rpc('sync_customers', { full_scan: true }); busy(e.target, false); if (r.error) return fail(r.error); toast(r.data ? `Đã thêm ${r.data} khách mới từ hội thoại` : 'Danh sách khách đã cập nhật'); await loadCareCustomers(); drawCust(); };
  $('#culist').onclick = e => { if (e.target.id === 'cumore') { C.custLim += 300; drawCust(); return; } const r = e.target.closest('[data-cu]'); if (r) custForm(C.cust.find(c => c.id === r.dataset.cu)); };
  try { await loadCareCustomers(); drawCust(); sb.rpc('sync_customers', { full_scan: false }).then(() => loadCareCustomers().then(drawCust)).catch(() => {}); } catch (e) { $('#culist').innerHTML = `<p class="err pad">${esc(e.message)}</p>`; }
}
function drawCust() {
  if (!$('#culist')) return;
  const q = C.custQ.trim().toLowerCase(), qp = normPhone(q);
  const base = C.cust.filter(c => !q || [c.name, c.address, c.note, c.careNote, can('cs_phone') ? c.phone : ''].join(' ').toLowerCase().includes(q) || (can('cs_phone') && qp.length >= 4 && (c.phone || '').includes(qp))).map(c => ({ c, r: careOf(c) }));
  const has = k => x => x.r.some(y => y[0] === k);
  const T = [['care', 'Cần chăm sóc', x => x.r.length], ['due', 'Đến hẹn', has('due')], ['stale', 'Lâu chưa liên hệ', has('stale')], ['nobuy', 'Hỏi chưa mua', has('nobuy')], ['buyer', 'Đã mua', x => x.c.orderCount > 0], ['mine', 'Của tôi', x => x.c.assignee === me()], ['all', 'Tất cả', () => true]];
  $('#cutabs').innerHTML = T.map(([k, l, f]) => `<button class="pill${C.custTab === k ? ' on' : ''}" data-s="${k}">${l} <b>${base.filter(f).length}</b></button>`).join('');
  $('#cutabs').onclick = e => { const b = e.target.closest('[data-s]'); if (b) { C.custTab = b.dataset.s; C.custLim = 300; drawCust(); } };
  $('#cucnt').textContent = '(' + C.cust.length + ')';
  const L = base.filter(T.find(x => x[0] === C.custTab)[2]);
  const rank = x => x.r.some(y => y[0] === 'due') ? 0 : x.r.some(y => y[0] === 'stale') ? 1 : 2;
  L.sort((a, b) => ['care', 'due', 'stale', 'nobuy'].includes(C.custTab) ? rank(a) - rank(b) || (a.c.lastContactAt || a.c.createdAt || 0) - (b.c.lastContactAt || b.c.createdAt || 0) : (b.c.lastContactAt || b.c.createdAt || 0) - (a.c.lastContactAt || a.c.createdAt || 0));
  const RC = { due: '#dc2626', stale: '#d97706', nobuy: '#7c3aed' };
  $('#culist').innerHTML = L.length ? L.slice(0, C.custLim).map(({ c, r }) => `<div class="csi cu" data-cu="${esc(c.id)}"><div class="csav" style="background:${avColor(c.name || c.id)}"><span>${esc(initials(c.name || '?'))}</span></div>
      <div class="csb"><div class="r1"><b>${esc(c.name || 'Khách chưa có tên')}</b><span class="mute small">${c.lastContactAt ? timeShort(c.lastContactAt) : ''}</span></div>
        <div class="r3">${c.phone ? `<span class="ph">☎ ${esc(showP(c.phone))}</span>` : ''}${r.map(([k, l]) => `<span class="cstg on" style="--c:${RC[k]}">${esc(l)}</span>`).join('')}${(c.tags || []).map(x => `<span class="cstg" style="--c:${tagColor(x)}">${esc(x)}</span>`).join('')}
          ${c.orderCount ? `<span class="cstg" style="--c:#16a34a">${c.orderCount} đơn · ${money(c.totalSpent)}</span>` : ''}${c.assignee ? `<span class="as">${esc(nameOf(c.assignee))}</span>` : ''}</div>
        ${c.careNote ? `<div class="small mute">📝 ${esc(c.careNote)}</div>` : ''}</div></div>`).join('') + (L.length > C.custLim ? '<button class="btn sm" id="cumore" style="margin:10px auto;display:block">Xem thêm</button>' : '')
    : `<div class="csempty sm">${C.cust.length ? (C.custTab === 'care' ? 'Không có khách nào cần chăm sóc lúc này.' : 'Không có khách nào khớp.') : 'Chưa có khách. Khách nhắn qua Fanpage sẽ tự vào đây.'}</div>`;
}
function custForm(c) {
  const isNew = !c; c = c || { tags: [], careLog: [] };
  const canE = can('cs_custEdit'), canP = can('cs_phone'), r = isNew ? [] : careOf(c), canA = can('cs_assign');
  const sh = openModal(`${modalHead(isNew ? 'Thêm khách hàng' : esc(c.name || 'Khách hàng'), r.map(x => x[1]).join(' · '))}
    <form id="cuf" class="fgrid">
      <label class="f"><span>Họ tên</span><input name="name" value="${esc(c.name || '')}"${canE ? '' : ' disabled'}></label>
      <label class="f"><span>Số điện thoại</span>${canP || isNew ? `<input name="phone" inputmode="tel" value="${esc(c.phone || '')}"${canE ? '' : ' disabled'}>` : `<input value="${esc(maskP(c.phone))}" disabled>`}</label>
      <label class="f span2"><span>Địa chỉ</span><input name="address" value="${esc(c.address || '')}"${canE ? '' : ' disabled'}></label>
      <label class="f span2"><span>Ghi chú</span><textarea name="note" rows="2"${canE ? '' : ' disabled'}>${esc(c.note || '')}</textarea></label>
      <div class="f span2"><span>Thẻ</span><div class="cstags" id="cutags">${uniq([...tags().map(t => t.name), ...(c.tags || [])]).map(t => `<button type="button" class="cstg${(c.tags || []).includes(t) ? ' on' : ''}" style="--c:${tagColor(t)}" data-t="${esc(t)}"${canE ? '' : ' disabled'}>${esc(t)}</button>`).join('')}</div></div>
      <label class="f"><span>Người phụ trách</span><select name="assignee"${canE && (canA || !c.assignee || c.assignee === me()) ? '' : ' disabled'}><option value="">Chưa giao</option>${(canA ? agents() : uniq([me(), c.assignee])).map(u => opt(u, nameOf(u), c.assignee || '')).join('')}</select></label>
      <label class="f"><span>Hẹn chăm sóc ngày</span><input name="nextCare" type="date" value="${toDateInput(c.nextCareAt)}"${canE ? '' : ' disabled'}></label>
      ${canE ? `<div class="span2 pills">${[[1, 'Mai'], [3, '3 ngày'], [7, '1 tuần'], [30, '1 tháng']].map(([d, l]) => `<button type="button" class="pill" data-d="${d}">${l}</button>`).join('')}</div>` : ''}
      <label class="f span2"><span>Việc cần làm lần tới</span><input name="careNote" placeholder="VD: gọi hỏi đã dùng hết hàng chưa, báo hàng mới…" value="${esc(c.careNote || '')}"${canE ? '' : ' disabled'}></label>
      <p class="err span2" id="cuerr"></p></form>
    ${!isNew ? `<p class="small">${c.orderCount ? `<b>${c.orderCount} đơn</b> · ${money(c.totalSpent)} · mua gần nhất ${dateVN(c.lastOrderAt)}` : 'Chưa mua lần nào'} · Liên hệ gần nhất: ${c.lastContactAt ? fmtT(c.lastContactAt) : 'chưa có'}</p>
      <h3>Lịch sử chăm sóc</h3>${(c.careLog || []).slice().reverse().slice(0, 20).map(x => `<div class="small">${fmtT(x.at)} · <b>${esc(nameOf(x.by))}</b>${x.note ? ': ' + esc(x.note) : ''}</div>`).join('') || '<p class="small mute">Chưa có.</p>'}` : ''}
    <div class="mfoot">${!isNew && isAdmin() ? '<button class="btn danger ghost" id="cudel">Xóa</button>' : ''}${!isNew ? '<button class="btn" id="cuchat">Nhắn tin</button>' : ''}${!isNew && canE ? '<button class="btn" id="cudone">✓ Đã chăm sóc</button>' : ''}${canE ? `<button class="btn pri" id="cuok">${isNew ? 'Thêm khách' : 'Lưu'}</button>` : '<button class="btn" data-close>Đóng</button>'}</div>`, { wide: true });
  const f = $('#cuf', sh); let tg = [...(c.tags || [])];
  $('#cutags', sh).onclick = e => { const b = e.target.closest('[data-t]'); if (!b || !canE) return; const t = b.dataset.t; tg = tg.includes(t) ? tg.filter(x => x !== t) : tg.concat(t); b.classList.toggle('on'); };
  $$('[data-d]', sh).forEach(b => b.onclick = () => { f.elements.nextCare.value = toDateInput(now() + Number(b.dataset.d) * DAY); });
  const data = () => { const g = n => f.elements[n] ? f.elements[n].value.trim() : undefined; const d = { name: g('name'), address: g('address'), note: g('note'), tags: tg, nextCareAt: fromDateInput(g('nextCare')), careNote: g('careNote'), updatedAt: now(), updatedBy: me() };
    if (f.elements.phone && !f.elements.phone.disabled) d.phone = normPhone(g('phone')) || null; if (!f.elements.assignee.disabled) d.assignee = g('assignee') || null; return d; };
  const err = msg => { $('#cuerr', sh).textContent = /customers_phone_key|duplicate/.test(msg) ? 'Số điện thoại này đã có ở một khách khác.' : msg; };
  const okb = $('#cuok', sh); if (okb) okb.onclick = async () => {
    const d = data(); if (!d.name && !d.phone) return err('Nhập ít nhất họ tên hoặc số điện thoại.');
    try { if (isNew) ok(await sb.from('customers').insert(snake({ ...d, source: 'manual', createdBy: me(), lastContactAt: null }))); else ok(await sb.from('customers').update(snake(d)).eq('id', c.id)); closeModal(); toast(isNew ? 'Đã thêm khách' : 'Đã lưu'); await loadCareCustomers(); drawCust(); } catch (er) { err(er.message); }
  };
  const done = $('#cudone', sh); if (done) done.onclick = async () => {
    const note = prompt('Đã chăm sóc khách này. Ghi lại nội dung (không bắt buộc):', f.elements.careNote.value || ''); if (note === null) return;
    const d = data(), t = now(); if (d.nextCareAt && d.nextCareAt <= endOfToday()) d.nextCareAt = null;
    Object.assign(d, { lastContactAt: t, careNote: d.nextCareAt ? d.careNote : '', careLog: [...(c.careLog || []), { at: t, by: me(), note: note.trim() }].slice(-100) });
    try { ok(await sb.from('customers').update(snake(d)).eq('id', c.id)); closeModal(); toast('Đã ghi chăm sóc'); await loadCareCustomers(); drawCust(); } catch (er) { err(er.message); }
  };
  const chat = $('#cuchat', sh); if (chat) chat.onclick = async e => { busy(e.target, true); try { const r = await inboxApi('openChat', { customerId: c.id }); closeModal(); await loadConvs(); location.hash = '#/hopthu?c=' + encodeURIComponent(r.convId); } catch (er) { err(er.message); busy(e.target, false); } };
  const del = $('#cudel', sh); if (del) del.onclick = async () => { if (!await confirmBox('Xóa khách ' + esc(c.name || '') + ' khỏi danh sách? (Hội thoại vẫn giữ)', 'Xóa')) return; try { ok(await sb.from('customers').delete().eq('id', c.id)); toast('Đã xóa'); await loadCareCustomers(); drawCust(); } catch (er) { fail(er); } };
}
async function importCust(file) {
  if (!file) return;
  try {
    const rows = await readXlsx(file), have = new Set(C.cust.map(c => c.phone).filter(Boolean));
    const pick = (r, ...ks) => { for (const k of ks) for (const kk of Object.keys(r)) if (kk.trim().toLowerCase() === k.toLowerCase() && String(r[kk]).trim()) return String(r[kk]).trim(); return ''; };
    const L = rows.map(r => ({ name: pick(r, 'Họ tên', 'Tên', 'Tên khách hàng', 'name'), phone: normPhone(pick(r, 'Số điện thoại', 'Điện thoại', 'SĐT', 'phone')), address: pick(r, 'Địa chỉ', 'address'), note: pick(r, 'Ghi chú', 'note') }))
      .filter(x => (x.name || x.phone) && !(x.phone && have.has(x.phone)));
    let n = 0; for (let i = 0; i < L.length; i += 200) { ok(await sb.from('customers').insert(L.slice(i, i + 200).map(x => snake({ ...x, phone: x.phone || null, source: 'file', createdBy: me(), tags: [], careLog: [] })))); n += Math.min(200, L.length - i); }
    toast(`Đã thêm ${n} khách${rows.length - n ? ` (bỏ qua ${rows.length - n} dòng trùng số hoặc trống)` : ''}`); await loadCareCustomers(); drawCust();
  } catch (e) { fail(e); }
}

// ======================= BÁO CÁO CHĂM SÓC =======================
export async function pageCareReport(m) {
  if (!can('cs_report')) return noCs(m);
  if (!C.started) await startCare();
  C.rp = C.rp || 7;
  const d0 = new Date(); d0.setHours(0, 0, 0, 0); const from = d0.getTime() - (C.rp - 1) * DAY;
  m.innerHTML = `<div class="page"><div class="phead"><h1>Báo cáo chăm sóc khách hàng</h1><div class="pills">${[[1, 'Hôm nay'], [7, '7 ngày'], [30, '30 ngày']].map(([k, l]) => `<button class="pill${C.rp === k ? ' on' : ''}" data-r="${k}">${l}</button>`).join('')}</div></div><div id="crout"><div class="center"><div class="spin"></div></div></div></div>`;
  $$('[data-r]', m).forEach(b => b.onclick = () => { C.rp = +b.dataset.r; pageCareReport(m); });
  try {
    const lateMin = Number(inbox().lateMin) || 15;
    const [cq, rep] = await Promise.all([sb.from('conversations').select('channel_id,kind,has_phone,created_at').gte('created_at', from).limit(5000).then(ok), sb.rpc('staff_report', { p_from: from, p_late_min: lateMin }).then(ok)]);
    const Cv = cq.map(camel), byCh = {}; Cv.forEach(c => { const x = byCh[c.channelId] = byCh[c.channelId] || { msg: 0, cmt: 0, phone: 0 }; x[c.kind === 'cmt' ? 'cmt' : 'msg']++; if (c.hasPhone) x.phone++; });
    const phones = Cv.filter(c => c.hasPhone).length, L = ((rep || {}).rows || []).filter(x => x.msgs || x.replied || x.late || x.waiting || x.care || x.customers || x.orders);
    const mins = v => v == null ? '—' : v < 60 ? v + ' phút' : (v / 60).toFixed(1).replace('.0', '') + ' giờ', tot = k => L.reduce((a, x) => a + (x[k] || 0), 0);
    const nm = u => !u ? 'Chưa giao' : u === 'fanpage' || u === 'zalo-oa' ? 'Trả lời ngoài app' : nameOf(u);
    $('#crout').innerHTML = `<div class="kpis"><div class="kpi"><span>Hội thoại mới</span><b>${Cv.length}</b></div><div class="kpi"><span>Khách để lại SĐT</span><b>${phones}</b><small>${Cv.length ? Math.round(phones * 100 / Cv.length) : 0}%</small></div>
        <div class="kpi"><span>Lượt khách được trả lời</span><b>${tot('replied')}</b></div><div class="kpi"><span>Trả lời trễ (quá ${lateMin} phút)</span><b class="${tot('late') ? 'red' : ''}">${tot('late')}</b></div><div class="kpi"><span>Khách đang chờ</span><b class="${tot('waiting') ? 'red' : ''}">${tot('waiting')}</b></div></div>
      <div class="card flush"><div class="chead pad"><h2>Theo kênh</h2></div>${table(Object.entries(byCh), [{ t: 'Kênh', r: ([k]) => { const ch = C.channels[k] || {}; return `<span class="cspb st" style="background:${(PLAT[ch.platform] || ['', '#888'])[1]}">${(PLAT[ch.platform] || ['', '', '?'])[2]}</span> ` + esc(ch.name || k); } }, { t: 'Tin nhắn', n: 1, r: ([, x]) => x.msg }, { t: 'Bình luận', n: 1, r: ([, x]) => x.cmt }, { t: 'Có SĐT', n: 1, r: ([, x]) => x.phone }], { empty: 'Chưa có dữ liệu' }).html}</div>
      <div class="card flush"><div class="chead pad"><h2>Chăm khách & trễ khách theo nhân viên</h2></div>${table(L, [{ t: 'Nhân viên', r: x => `<b>${esc(nm(x.u))}</b>` }, { t: 'Tin đã gửi', n: 1, k: 'msgs' }, { t: 'Hội thoại đã trả lời', n: 1, k: 'convs' }, { t: 'Phản hồi trung bình', n: 1, r: x => mins(x.avgMin) },
        { t: 'Trả lời trễ', n: 1, r: x => x.late ? `<b class="red">${x.late}</b>` : '0' }, { t: 'Đang chờ quá hạn', n: 1, r: x => x.waiting ? `<b class="red">${x.waiting}</b>` : '0' }, { t: 'Lần chăm sóc', n: 1, k: 'care' }, { t: 'Khách phụ trách', n: 1, k: 'customers' }, { t: 'Quá hẹn chăm sóc', n: 1, r: x => x.overdue ? `<b class="red">${x.overdue}</b>` : '0' }, { t: 'Lâu chưa liên hệ', n: 1, k: 'stale' }],
        { empty: 'Chưa có dữ liệu trong khoảng này' }).html}<p class="mute small pad">Một lượt là lúc khách nhắn tới khi nhân viên trả lời (tin tự động không tính). Trả lời quá ${lateMin} phút là trễ.</p></div>`;
  } catch (e) { $('#crout').innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}

// ======================= CÀI ĐẶT CHĂM SÓC (chủ / quản lý) =======================
export async function pageCareSettings(m, qs) {
  if (!isAdmin()) return noCs(m);
  if (!C.started) await startCare();
  await Promise.all([loadCfg(), loadChannels()]);
  if (qs && qs.get('zalo')) { qs.get('zalo') === 'ok' ? toast('Đã kết nối Zalo OA') : toast('Kết nối Zalo chưa được: ' + (qs.get('msg') || ''), 9000); history.replaceState(null, '', '#/caidatcs'); }
  const chs = Object.values(C.channels).filter(c => !c.removed), ag = inbox().agents || [];
  m.innerHTML = `<div class="page narrow"><div class="phead"><h1>Cài đặt chăm sóc khách hàng</h1></div>
    <div class="card"><div class="row"><h2 class="grow">Kênh chăm sóc (${chs.length})</h2><button class="btn pri" id="chAdd">+ Thêm kênh</button></div>
      <div id="chList">${chs.map(chRow).join('') || '<p class="mute">Chưa có kênh nào. Bấm <b>+ Thêm kênh</b> để thêm Fanpage, Zalo OA, khách từ website, khách seeding…</p>'}</div></div>
    <div class="card"><h2>Tự chia hội thoại mới</h2><label class="chk"><input type="checkbox" id="aaOn"${inbox().autoAssign ? ' checked' : ''}> Tự giao hội thoại mới lần lượt cho các nhân viên được chọn</label>
      <div class="pills mt">${agents().map(u => `<label class="pill"><input type="checkbox" data-ag="${esc(u)}"${ag.includes(u) ? ' checked' : ''}> ${esc(nameOf(u))}</label>`).join('') || '<span class="mute small">Chưa có nhân viên nào có quyền Chăm sóc khách hàng.</span>'}</div>
      <p class="small mute">Chỉ hiện nhân viên đã được bật quyền "Chăm sóc khách hàng" ở Nhân viên → Phân quyền.</p><div class="mfoot"><button class="btn pri" id="aaSave">Lưu</button></div></div>
    <div class="card"><h2>Thẻ hội thoại</h2><p class="small mute">Mỗi dòng 1 thẻ: <code>Tên thẻ | #màu</code></p><textarea id="tagsTa" rows="6">${esc(tags().map(t => t.name + ' | ' + t.color).join('\n'))}</textarea><div class="mfoot"><button class="btn pri" id="tagsSave">Lưu thẻ</button></div></div>
    <div class="card"><h2>Mẫu trả lời nhanh</h2><p class="small mute">Mỗi mẫu 1 dòng: <code>từ khóa | nội dung</code>. Trong ô chat gõ <b>/từ khóa</b>. Dùng <code>{ten}</code>, <code>{hoten}</code> để tự điền tên khách.</p><textarea id="quickTa" rows="7">${esc(quick().map(q => q.key + ' | ' + q.text).join('\n'))}</textarea><div class="mfoot"><button class="btn pri" id="quickSave">Lưu mẫu</button></div></div>
    <div class="card"><h2>Mốc chăm sóc</h2><div class="fgrid"><label class="f"><span>Khách lâu chưa liên hệ sau (ngày)</span><input id="cdays" inputmode="numeric" value="${careDays()}"></label><label class="f"><span>Trả lời trễ khi quá (phút)</span><input id="lmin" inputmode="numeric" value="${Number(inbox().lateMin) || 15}"></label></div><div class="mfoot"><button class="btn pri" id="mcSave">Lưu</button></div></div>
    <div class="card"><h2>Thông báo trên máy này</h2><p class="small mute">Bật để máy kêu và hiện thông báo khi có tin nhắn mới (lúc phần mềm đang mở).</p><button class="btn" id="noti">Bật thông báo</button></div></div>`;
  const saved = () => toast('Đã lưu');
  $('#chAdd').onclick = () => addChannelMenu(m);
  $('#chList').onclick = e => { const b = e.target.closest('[data-cha]'); if (b) chAction(m, b.dataset.cha, b.dataset.id, b); };
  $('#aaSave').onclick = () => saveInbox({ autoAssign: $('#aaOn').checked, agents: $$('[data-ag]:checked', m).map(x => x.dataset.ag) }).then(saved, fail);
  $('#tagsSave').onclick = () => { const L = $('#tagsTa').value.split('\n').map(l => l.split('|').map(s => s.trim())).filter(x => x[0]).map(([name, color]) => ({ name, color: /^#[0-9a-f]{3,6}$/i.test(color || '') ? color : '#64748b' })); saveInbox({ tags: L }).then(saved, fail); };
  $('#quickSave').onclick = () => { const L = $('#quickTa').value.split('\n').map(l => { const i = l.indexOf('|'); return i < 0 ? null : { key: l.slice(0, i).trim().replace(/^\//, '').replace(/\s+/g, ''), text: l.slice(i + 1).trim() }; }).filter(x => x && x.key && x.text); saveInbox({ quick: L }).then(saved, fail); };
  $('#mcSave').onclick = () => saveInbox({ careDays: Math.max(1, parseInt($('#cdays').value) || 30), lateMin: Math.max(1, Math.min(1440, parseInt($('#lmin').value) || 15)) }).then(saved, fail);
  $('#noti').onclick = () => { if (!('Notification' in window)) return toast('Trình duyệt này không hỗ trợ thông báo', true); Notification.requestPermission().then(p => toast(p === 'granted' ? 'Đã bật thông báo' : 'Bạn chưa cho phép thông báo', p !== 'granted')); };
}

// ======================= THÊM KÊNH =======================
const isOwner = () => S.me && S.me.role === 'owner';
function chRow(ch) {
  const man = ch.platform === 'manual', t = man ? mtypeOf(ch) : null;
  const acts = man ? `${ch.settings && ch.settings.type === 'website' ? '<button class="btn sm" data-cha="embed" data-id="' + esc(ch.id) + '">Mã nhúng form</button>' : ''}<button class="btn sm" data-cha="lead" data-id="${esc(ch.id)}">+ Khách</button><button class="btn sm" data-cha="rename" data-id="${esc(ch.id)}">Đổi tên</button><button class="btn sm" data-cha="toggle" data-id="${esc(ch.id)}">${ch.on === false ? 'Bật' : 'Tắt'}</button><button class="btn sm" data-cha="del" data-id="${esc(ch.id)}">Gỡ</button>`
    : `${ch.platform === 'zalo' ? `<button class="btn sm" data-cha="zalo" data-id="${esc(ch.id)}">Kết nối lại</button>` : ''}<button class="btn sm" data-cha="sync" data-id="${esc(ch.id)}">Tải hội thoại cũ</button>${isOwner() ? `<button class="btn sm" data-cha="unlink" data-id="${esc(ch.id)}">Gỡ</button>` : ''}`;
  return `<div class="cschrow">${platBadge(ch.platform, ch.id)}<div class="grow"><b>${esc(ch.name)}</b><div class="small mute">${esc(man ? t[0] : platName(ch))} · thêm ${fmtT(ch.connectedAt)}${ch.connectedBy ? ' bởi ' + esc(nameOf(ch.connectedBy)) : ''}${ch.on === false ? ' · <b>đang tắt</b>' : ''}</div>${ch.error ? `<div class="small red">${esc(ch.error)}</div>` : ''}</div><div class="chacts">${acts}</div></div>`;
}
function addChannelMenu(m) {
  const sh = openModal(`${modalHead('Thêm kênh chăm sóc')}<div class="mbody">
    <p class="small mute">Kênh kết nối tự động: tin nhắn khách tự về đây, nhân viên trả lời ngay trong phần mềm.</p>
    <div class="chpick">
      <button class="chopt" data-k="fb">${platBadge('fb')}<b>Fanpage Facebook + Instagram</b><span>Đăng nhập Facebook, chọn Fanpage cần chăm sóc. Instagram gắn với Fanpage cũng tự thêm.</span></button>
      <button class="chopt" data-k="zalo">${platBadge('zalo')}<b>Zalo Official Account (OA)</b><span>Cần Zalo OA đã xác thực và ứng dụng Zalo của shop.</span></button>
    </div>
    <p class="small mute mt">Kênh nhập tay: nhân viên tự thêm khách và ghi lại việc chăm sóc (kênh Website còn nhận khách tự động từ form).</p>
    <div class="chpick">${Object.entries(MTYPES).map(([k, t]) => `<button class="chopt" data-k="m:${k}"><span class="cspb" style="background:${t[1]}">${t[2]}</span><b>${esc(t[0])}</b><span>${esc(t[3])}</span></button>`).join('')}</div></div>`, { wide: true });
  $$('.chopt', sh).forEach(b => b.onclick = () => {
    const k = b.dataset.k;
    if (k === 'fb') { closeModal(); connectFacebook(m); }
    else if (k === 'zalo') { closeModal(); connectZalo(); }
    else { closeModal(); manualChannelForm(m, k.slice(2)); }
  });
}
function manualChannelForm(m, type) {
  const t = MTYPES[type];
  const sh = openModal(`${modalHead('Thêm kênh: ' + t[0])}<form id="mcf" class="mbody">
    <label class="f"><span>Tên kênh (để nhân viên nhận ra)</span><input name="name" maxlength="80" required value="${esc(t[0])}" placeholder="VD: Website thaonguyen.vn, Seeding nhóm Pha chế…"></label>
    <p class="small mute">${esc(t[3])}</p>
    <div class="mfoot"><button type="button" class="btn" data-close>Hủy</button><button class="btn pri">Thêm kênh</button></div></form>`);
  $('#mcf', sh).onsubmit = async e => {
    e.preventDefault(); const b = $('.btn.pri', e.target); busy(b, true);
    try {
      const { data, error } = await sb.rpc('crm_channel_add', { p: { name: e.target.name.value.trim(), type } });
      if (error) throw new Error(error.message);
      closeModal(); toast('Đã thêm kênh'); await loadChannels(); await pageCareSettings(m);
      if (type === 'website') embedCode(data.id);
    } catch (er) { fail(er); busy(b, false); }
  };
}
async function chAction(m, a, id, btn) {
  const ch = C.channels[id]; if (!ch) return;
  try {
    if (a === 'lead') return addLeadForm(id);
    if (a === 'embed') return embedCode(id);
    if (a === 'zalo') return connectZalo();
    if (a === 'rename') {
      const sh = openModal(`${modalHead('Đổi tên kênh')}<form id="rnf" class="mbody"><label class="f"><span>Tên kênh</span><input name="name" maxlength="80" required value="${esc(ch.name)}"></label><div class="mfoot"><button type="button" class="btn" data-close>Hủy</button><button class="btn pri">Lưu</button></div></form>`);
      $('#rnf', sh).onsubmit = async e => { e.preventDefault(); const { error } = await sb.rpc('crm_channel_set', { p: { id, name: e.target.name.value.trim() } }); if (error) return fail(new Error(error.message)); closeModal(); toast('Đã lưu'); await loadChannels(); pageCareSettings(m); };
      return;
    }
    if (a === 'toggle') { const { error } = await sb.rpc('crm_channel_set', { p: { id, on: ch.on === false } }); if (error) throw new Error(error.message); }
    if (a === 'del') {
      if (!await confirmBox(`Gỡ kênh "${ch.name}"? Hội thoại cũ vẫn giữ để tra lại, nhưng không thêm khách mới vào kênh này được nữa.`, 'Gỡ kênh')) return;
      const { error } = await sb.rpc('crm_channel_set', { p: { id, removed: true, on: false } }); if (error) throw new Error(error.message);
    }
    if (a === 'unlink') {
      if (!await confirmBox(`Gỡ kết nối "${ch.name}"? Phần mềm sẽ không nhận tin mới từ kênh này nữa (hội thoại cũ vẫn giữ).`, 'Gỡ kết nối')) return;
      await inboxApi('removeChannel', { channelId: id });
    }
    if (a === 'sync') {
      busy(btn, true); let cursor = null, convs = 0, msgs = 0;
      for (let i = 0; i < 50; i++) { const r = await inboxApi('syncHistory', { channelId: id, cursor }); convs += r.convs; msgs += r.msgs; btn.textContent = `Đang tải… ${convs} hội thoại`; if (r.done) break; cursor = r.next; }
      toast(`Đã tải ${convs} hội thoại, ${msgs} tin mới`); await loadConvs();
    }
    await loadChannels(); pageCareSettings(m);
  } catch (er) { fail(er); if (btn) busy(btn, false); }
}
// Mã nhúng form "Để lại thông tin" cho website: dán vào trang web, khách điền là tự vào hộp thư
async function embedCode(id) {
  let key; try { const { data, error } = await sb.rpc('crm_channel_key', { p_id: id }); if (error) throw new Error(error.message); key = data; } catch (er) { return fail(er); }
  if (!key) return toast('Kênh này chưa có mã. Hãy gỡ và thêm lại kênh Website.', true);
  const url = SUPABASE_URL;
  const ep = `${url.replace(/\/$/, '')}/functions/v1/inbox/lead/${encodeURIComponent(id)}`;
  const html = `<!-- Form nhận khách – Thảo Nguyên -->
<form id="tn-lead" style="max-width:420px;display:grid;gap:8px;font-family:sans-serif">
  <input name="name" placeholder="Họ tên" required style="padding:10px;border:1px solid #ccc;border-radius:8px">
  <input name="phone" placeholder="Số điện thoại" required inputmode="tel" style="padding:10px;border:1px solid #ccc;border-radius:8px">
  <textarea name="message" placeholder="Bạn cần tư vấn gì?" rows="3" style="padding:10px;border:1px solid #ccc;border-radius:8px"></textarea>
  <input name="website" tabindex="-1" autocomplete="off" style="display:none">
  <button style="padding:12px;border:0;border-radius:8px;background:#02829b;color:#fff;font-weight:700">Gửi thông tin</button>
  <div class="tn-msg" style="font-size:14px"></div>
</form>
<script>
document.getElementById('tn-lead').addEventListener('submit', function (e) {
  e.preventDefault(); var f = e.target, m = f.querySelector('.tn-msg'), d = Object.fromEntries(new FormData(f));
  d.key = '${key}'; d.page = location.href; m.textContent = 'Đang gửi…';
  fetch('${ep}', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) })
    .then(function (r) { return r.json(); }).then(function (j) { m.textContent = j.error || j.message; if (!j.error) f.reset(); })
    .catch(function () { m.textContent = 'Không gửi được, vui lòng thử lại.'; });
});
</script>`;
  const sh = openModal(`${modalHead('Mã nhúng form cho website')}<div class="mbody">
    <p class="small">Dán đoạn mã dưới đây vào trang web (chỗ muốn hiện form). Khách điền <b>họ tên + số điện thoại</b> là tự hiện trong <b>Hội thoại</b>, tự chia cho nhân viên như tin Facebook.</p>
    <textarea id="emb" rows="12" readonly style="font-family:monospace;font-size:11px">${esc(html)}</textarea>
    <details class="mt"><summary class="small">Dùng form có sẵn (Ladipage, WordPress…)?</summary><p class="small mute">Cho form gửi (POST) tới địa chỉ:<br><code style="word-break:break-all">${esc(ep)}</code><br>với các trường <code>name</code>, <code>phone</code>, <code>message</code>, <code>key</code> = <code>${esc(key)}</code>.</p></details>
    <div class="mfoot"><button class="btn pri" id="embCopy">Chép mã</button></div></div>`, { wide: true });
  $('#embCopy', sh).onclick = () => { const ta = $('#emb', sh); ta.select(); (navigator.clipboard ? navigator.clipboard.writeText(ta.value) : Promise.reject()).then(() => toast('Đã chép mã'), () => { document.execCommand('copy'); toast('Đã chép mã'); }); };
}
// ---------- Fanpage Facebook ----------
let SRV = null;
async function srvConfig() { if (SRV) return SRV; try { const url = SUPABASE_URL.replace(/\/$/, ''); SRV = await (await fetch(url + '/functions/v1/inbox/config')).json(); } catch (e) { SRV = {}; } return SRV; }
function loadFbSdk(appId) {
  return new Promise((res, rej) => {
    if (window.FB) return res(window.FB);
    window.fbAsyncInit = () => { window.FB.init({ appId, cookie: false, xfbml: false, version: 'v21.0' }); res(window.FB); };
    const s = document.createElement('script'); s.src = 'https://connect.facebook.net/vi_VN/sdk.js'; s.async = true; s.onerror = () => rej(new Error('Không tải được Facebook (kiểm tra mạng)'));
    document.head.appendChild(s);
  });
}
async function connectFacebook(m) {
  const cfg = await srvConfig();
  if (!cfg.fbAppId) return appKeysForm('fb');
  try {
    const FB = await loadFbSdk(cfg.fbAppId);
    FB.login(resp => {
      if (!resp.authResponse) return toast('Bạn chưa cấp quyền Facebook', true);
      toast('Đang kết nối các Fanpage…', 10000);
      inboxApi('connectFb', { userToken: resp.authResponse.accessToken }).then(async r => {
        await loadChannels(); pageCareSettings(m);
        const L = r.pages || [];
        openModal(`${modalHead('Đã kết nối ' + L.length + ' Fanpage')}<div class="mbody"><ul>${L.map(p => `<li><b>${esc(p.name)}</b>${p.ig ? ' + Instagram @' + esc(p.ig) : ''} ${p.ok ? '✅' : '<span class="red">⚠ ' + esc(p.err || '') + '</span>'}</li>`).join('') || '<li>Không có Fanpage nào. Khi Facebook hỏi, hãy chọn các Fanpage cần chăm sóc.</li>'}</ul>
          <p class="small mute">Bấm "Tải hội thoại cũ" ở từng Fanpage để lấy tin nhắn trước đây.</p></div>`);
      }).catch(fail);
    }, cfg.fbConfig ? { config_id: cfg.fbConfig } : { scope: 'pages_show_list,pages_messaging,pages_manage_metadata,pages_read_engagement,pages_manage_engagement,pages_read_user_content,instagram_basic,instagram_manage_messages,instagram_manage_comments,business_management', return_scopes: true });
  } catch (e) { fail(e); }
}
// ---------- Zalo OA ----------
async function connectZalo() {
  const cfg = await srvConfig();
  if (!cfg.zalo) return appKeysForm('zalo');
  try { const r = await inboxApi('zaloConnectUrl', { from: 'pos' }); location.href = r.url; } catch (e) { fail(e); }
}
// ---------- Khóa ứng dụng (chỉ Chủ nhập, ô trống = giữ nguyên) ----------
const AKEYS = {
  fb: [['FB_APP_ID', 'App ID'], ['FB_APP_SECRET', 'App Secret'], ['FB_LOGIN_CONFIG', 'Mã cấu hình đăng nhập (Configuration ID) – không bắt buộc']],
  zalo: [['ZALO_APP_ID', 'Zalo – App ID'], ['ZALO_APP_SECRET', 'Zalo – Khóa bí mật của ứng dụng'], ['ZALO_OA_SECRET', 'Zalo – OA Secret Key (kiểm tra webhook)'], ['ZALO_VERIFY', 'Mã xác thực tên miền (không bắt buộc)'], ['RELAY_URL', 'Địa chỉ trạm trung chuyển (không bắt buộc)']]
};
async function appKeysForm(kind) {
  if (!isOwner()) return toast('Chưa cài ứng dụng ' + (kind === 'fb' ? 'Facebook' : 'Zalo') + '. Nhờ tài khoản Chủ vào đây để cài.', true);
  let st = {}; try { st = await inboxApi('appKeysStatus'); } catch (e) { return fail(e); }
  const base = SUPABASE_URL.replace(/\/$/, '') + '/functions/v1/inbox';
  const guide = kind === 'fb'
    ? `<ol class="small"><li>Vào <b>developers.facebook.com</b> → ứng dụng của shop → Cài đặt → Cơ bản: chép <b>App ID</b> và <b>App Secret</b> vào ô dưới.</li><li>Ở <b>Đăng nhập bằng Facebook → Cài đặt</b>, thêm tên miền <code>banhangthaonguyen.web.app</code> vào "Tên miền được phép cho SDK JavaScript".</li><li>Webhook (Messenger → Cài đặt): địa chỉ <code style="word-break:break-all">${esc(base)}/webhook/facebook</code>.</li></ol>`
    : `<ol class="small"><li>Cần <b>Zalo OA đã xác thực</b>. Vào <b>developers.zalo.me</b> → tạo ứng dụng → liên kết với OA.</li><li>Chép <b>App ID</b>, <b>Khóa bí mật</b> (Secret Key) và <b>OA Secret Key</b> (mục Webhook) vào ô dưới.</li><li>Ở mục <b>Official Account → Callback URL</b>, điền: <code style="word-break:break-all">${esc(base)}/zalo/callback</code></li><li>Ở mục <b>Webhook</b>, điền: <code style="word-break:break-all">${esc(base)}/webhook/zalo</code> và bật các sự kiện "người dùng gửi tin nhắn", "OA gửi tin nhắn".</li><li>Nếu Zalo bắt xác thực tên miền mà không xác thực được, nhắn em để làm trạm trung chuyển.</li></ol>`;
  const sh = openModal(`${modalHead('Cài ứng dụng ' + (kind === 'fb' ? 'Facebook' : 'Zalo'))}<form id="akf" class="mbody" autocomplete="off">${guide}
    ${AKEYS[kind].map(([k, l]) => `<label class="f"><span>${esc(l)} ${st[k] && st[k].set ? '<b class="green">✓ đã nhập</b>' : '<b class="red">chưa có</b>'}</span><input name="${k}" ${/SECRET/.test(k) ? 'type="password"' : ''} placeholder="${st[k] && st[k].set ? (esc(st[k].hint) || 'Để trống = giữ nguyên') : ''}" autocomplete="new-password"></label>`).join('')}
    <p class="small mute">Khóa được cất trên máy chủ, nhân viên không xem được. Ô để trống = giữ nguyên khóa cũ.</p>
    <div class="mfoot"><button type="button" class="btn" data-close>Đóng</button><button class="btn pri">Lưu khóa</button></div></form>`, { wide: true });
  $('#akf', sh).onsubmit = async e => {
    e.preventDefault(); const b = $('.btn.pri', e.target); busy(b, true);
    const keys = {}; AKEYS[kind].forEach(([k]) => { const v = e.target[k].value.trim(); if (v) keys[k] = v; });
    try { await inboxApi('saveAppKeys', { keys }); SRV = null; closeModal(); toast('Đã lưu khóa. Bấm + Thêm kênh để kết nối.'); } catch (er) { fail(er); busy(b, false); }
  };
}
