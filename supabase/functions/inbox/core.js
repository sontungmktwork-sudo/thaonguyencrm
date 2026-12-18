// Thảo Nguyên Inbox – máy chủ (Supabase Edge Function "inbox").
// Một hàm, nhiều đường dẫn:
//   POST /inbox                    : app web gọi (gửi tin, trả lời/ẩn bình luận, kết nối kênh, nhân viên…)
//   GET/POST /inbox/webhook/facebook: Facebook Fanpage + Instagram gửi tin nhắn, bình luận
//   POST /inbox/webhook/zalo       : Zalo OA gửi tin nhắn
//   GET  /inbox/zalo/callback      : chủ OA cấp quyền xong, Zalo chuyển về đây
//   POST /inbox/cron               : pg_cron gọi 6 giờ/lần để làm mới mã Zalo
import { fb, ig, zalo, ApiError, setEnv } from './platforms.js';
import { findPhones, normPhone, fillTpl, pick, safeId, b64url, randStr, sha256, sha256Hex, hmacHex, safeEqual, now } from './util.js';

const EMAIL_DOMAIN = 'thaonguyen-inbox.app';
export const emailOf = u => `${u}@${EMAIL_DOMAIN}`;

export function makeHandler({ createClient, env }) {
  setEnv(env);
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });
  // Khóa ứng dụng Facebook/Zalo: lấy từ biến môi trường, hoặc do Chủ nhập trong app (bảng secrets, dòng '_app')
  const APP_KEYS = ['FB_APP_ID', 'FB_APP_SECRET', 'ZALO_APP_ID', 'ZALO_APP_SECRET', 'ZALO_OA_SECRET', 'ZALO_VERIFY', 'RELAY_URL'];
  let KEYS = {}, keysAt = 0;
  async function loadKeys(force) {
    if (!force && keysAt > now() - 60e3) return;
    try { const r = await db.from('secrets').select('data').eq('channel_id', '_app').maybeSingle(); KEYS = (r.data && r.data.data) || {}; keysAt = now(); } catch (e) { /* giữ bản cũ */ }
  }
  const E = k => env(k) || (APP_KEYS.includes(k) ? String(KEYS[k] || '') : '') || '';
  const fbSecret = () => E('FB_APP_SECRET');
  const verifyToken = () => E('FB_VERIFY_TOKEN') || 'thaonguyen-verify';
  const appUrl = () => E('APP_URL').replace(/\/$/, '');
  const tokenOf = ch => (ch && ch.secret && ch.secret.token) || '';
  const log = (...a) => console.log(...a);

  // ---------- truy cập dữ liệu ----------
  const must = r => { if (r.error) throw new Error(r.error.message); return r.data; };
  const cache = new Map();
  async function channel(id) {
    const c = cache.get(id);
    if (c && c.t > now() - 60e3) return c.v;
    const [ch, sec] = await Promise.all([db.from('channels').select('*').eq('id', id).maybeSingle(), db.from('secrets').select('data').eq('channel_id', id).maybeSingle()]);
    const v = ch.data ? { ...ch.data, secret: sec.data ? sec.data.data : null } : null;
    cache.set(id, { t: now(), v });
    return v;
  }
  const clearCache = id => id ? cache.delete(id) : cache.clear();
  function convIdOf(chId, kind, custId, postId) { return safeId(kind === 'cmt' ? `${chId}_c_${postId}_${custId}` : `${chId}_${custId}`); }
  async function ingest({ channel: ch, kind, customer, msg, post }) {
    const convId = convIdOf(ch.id, kind, customer.id, post && post.id);
    const p = { convId, msgId: safeId(msg.id), kind, channel: { id: ch.id, platform: ch.platform, name: ch.name }, customer, msg, post: post || null, phones: msg.fromPage ? [] : findPhones(msg.text) };
    return must(await db.rpc('ingest', { p }));
  }
  const setConv = async (id, patch) => must(await db.from('conversations').update(patch).eq('id', id));
  async function markComment(commentId, patch) {
    const idx = (await db.from('cmt_index').select('conv_id,msg_id').eq('comment_id', commentId).maybeSingle()).data;
    if (!idx) return false;
    await db.from('messages').update(patch).eq('conv_id', idx.conv_id).eq('id', idx.msg_id);
    return true;
  }
  async function convOfComment(commentId) {
    const idx = (await db.from('cmt_index').select('conv_id').eq('comment_id', commentId).maybeSingle()).data;
    return idx ? idx.conv_id : null;
  }
  async function logEvent(type, d = {}) {
    try { await db.from('events').insert({ type, channel_id: d.channelId || null, conv_id: d.convId || null, comment_id: d.commentId || null, err: d.err || null, at: now() }); } catch (e) { /* bỏ qua */ }
  }

  // ============================================================
  // Facebook + Instagram
  // ============================================================
  async function fbWebhook(req, url) {
    if (req.method === 'GET') {
      const q = url.searchParams;
      if (q.get('hub.mode') === 'subscribe' && q.get('hub.verify_token') === verifyToken()) return new Response(q.get('hub.challenge') || '', { status: 200 });
      return new Response('Sai mã xác minh', { status: 403 });
    }
    const raw = await req.text();
    if (fbSecret()) {
      const sig = req.headers.get('x-hub-signature-256') || '';
      if (!safeEqual(sig, 'sha256=' + await hmacHex(fbSecret(), raw))) { log('Sai chữ ký webhook Facebook'); return new Response('bad signature', { status: 401 }); }
    }
    let body = {}; try { body = JSON.parse(raw); } catch (e) { /* bỏ qua */ }
    try {
      for (const entry of body.entry || []) {
        if (body.object === 'page') await handlePageEntry(entry);
        else if (body.object === 'instagram') await handleIgEntry(entry);
      }
    } catch (e) { log('Xử lý webhook lỗi', e); }
    return new Response('EVENT_RECEIVED');
  }
  async function handlePageEntry(entry) {
    const ch = await channel('fb_' + entry.id);
    if (!ch || ch.on === false || ch.removed) return;
    for (const m of entry.messaging || []) await handleMessaging(ch, m);
    for (const c of entry.changes || []) {
      if (c.field !== 'feed' || !c.value || c.value.item !== 'comment') continue;
      const v = c.value;
      if (v.verb === 'remove') { await markComment(v.comment_id, { deleted: true }); continue; }
      if (v.verb === 'hide' || v.verb === 'unhide') { await markComment(v.comment_id, { hidden: v.verb === 'hide' }); continue; }
      if (v.verb === 'edited') { await markComment(v.comment_id, { text: v.message || '', edited: true }); continue; }
      if (v.verb !== 'add' || !v.from) continue;
      await handleComment(ch, {
        commentId: v.comment_id, parentId: v.parent_id && v.parent_id !== v.post_id ? v.parent_id : null, postId: v.post_id,
        text: v.message || '', from: { id: v.from.id, name: v.from.name }, at: (v.created_time || now() / 1000) * 1000,
        attachments: v.photo ? [{ type: 'image', url: v.photo }] : [], fromPage: v.from.id === ch.page_id
      });
    }
  }
  async function handleIgEntry(entry) {
    const ch = await channel('ig_' + entry.id);
    if (!ch || ch.on === false || ch.removed) return;
    for (const m of entry.messaging || []) await handleMessaging(ch, m);
    for (const c of entry.changes || []) {
      if (c.field !== 'comments' || !c.value) continue;
      const v = c.value;
      await handleComment(ch, {
        commentId: v.id, parentId: v.parent_id || null, postId: v.media && v.media.id, text: v.text || '',
        from: { id: v.from && v.from.id, name: v.from && (v.from.username || v.from.name) }, at: now(), attachments: [],
        fromPage: v.from && v.from.id === ch.ig_id
      });
    }
  }
  async function handleMessaging(ch, m) {
    if (!m.message && !m.postback) return;
    if (m.message && m.message.is_deleted) return;
    const echo = !!(m.message && m.message.is_echo);
    const custId = echo ? m.recipient.id : m.sender.id;
    if (!custId) return;
    const text = m.message ? (m.message.text || '') : '[Bấm nút] ' + (m.postback.title || '');
    const attachments = ((m.message && m.message.attachments) || []).map(a => ({ type: a.type, url: (a.payload && a.payload.url) || '' })).filter(a => a.url || a.type);
    const r = await ingest({ channel: ch, kind: 'msg', customer: { id: custId }, msg: { id: (m.message && m.message.mid) || ('pb_' + m.timestamp + '_' + custId), text, attachments, at: m.timestamp || now(), fromPage: echo, by: echo ? 'fanpage' : null } });
    if (r.dup) return;
    if (r.isNew) await fillProfile(ch, custId, r.convId);
    const s = ch.settings || {};
    if (!echo && r.isNew && s.welcomeOn && s.welcome) {
      await sendOut(ch, custId, fillTpl(pick(s.welcome), { page: ch.name }), 'auto').catch(e => logEvent('auto_err', { channelId: ch.id, convId: r.convId, err: 'Tự chào: ' + e.message }));
    }
  }
  async function handleComment(ch, c) {
    const isIg = ch.platform === 'ig';
    if (c.fromPage) {
      const convId = c.parentId && await convOfComment(c.parentId);
      if (!convId) return;
      const conv = (await db.from('conversations').select('customer,post').eq('id', convId).maybeSingle()).data;
      if (!conv) return;
      await ingest({ channel: ch, kind: 'cmt', customer: conv.customer, post: conv.post, msg: { id: c.commentId, text: c.text, at: c.at, fromPage: true, by: 'fanpage', commentId: c.commentId, parentId: c.parentId } });
      return;
    }
    const post = await postInfo(ch, c.postId);
    const s = ch.settings || {};
    const phones = findPhones(c.text);
    const willHide = !!((s.hidePhone && phones.length > 0) || s.hideAll);
    const r = await ingest({ channel: ch, kind: 'cmt', customer: { id: c.from.id, name: c.from.name }, post, msg: { id: c.commentId, text: c.text, at: c.at, attachments: c.attachments, commentId: c.commentId, parentId: c.parentId, hidden: willHide } });
    if (r.dup) return;
    const tok = tokenOf(ch), sec = fbSecret(), api = isIg ? ig : fb, ctx = { name: c.from.name, page: ch.name };
    if (willHide) {
      await api.hideComment(c.commentId, tok, true, sec)
        .then(() => logEvent('hide', { channelId: ch.id, convId: r.convId, commentId: c.commentId }))
        .catch(e => { markComment(c.commentId, { hidden: false }); return logEvent('auto_err', { channelId: ch.id, convId: r.convId, err: 'Ẩn bình luận: ' + e.message }); });
    }
    if (!r.isNew) return; // chỉ tự trả lời bình luận ĐẦU TIÊN của mỗi người trên mỗi bài
    if (s.cmtReplyOn && s.cmtReply) {
      const text = fillTpl(pick(s.cmtReply), ctx);
      await api.replyComment(c.commentId, tok, text, sec)
        .then(j => ingest({ channel: ch, kind: 'cmt', customer: { id: c.from.id }, post, msg: { id: j.id || 'auto_' + c.commentId, text, fromPage: true, by: 'auto', auto: 'cmtReply', commentId: j.id, parentId: c.commentId } }))
        .catch(e => logEvent('auto_err', { channelId: ch.id, convId: r.convId, err: 'Trả lời bình luận: ' + e.message }));
    }
    if (s.privateOn && s.privateMsg) {
      const text = fillTpl(pick(s.privateMsg), ctx);
      await api.privateReply(ch.page_id, tok, c.commentId, text, sec)
        .then(async j => {
          await db.from('conversations').update({ private_replied: true }).eq('id', r.convId);
          if (j.recipient_id) await ingest({ channel: ch, kind: 'msg', customer: { id: j.recipient_id, name: c.from.name }, msg: { id: j.message_id || 'pr_' + c.commentId, text, fromPage: true, by: 'auto', auto: 'private' } });
        })
        .catch(e => logEvent('auto_err', { channelId: ch.id, convId: r.convId, err: 'Nhắn riêng: ' + e.message }));
    }
  }
  async function postInfo(ch, postId) {
    if (!postId) return { id: 'unknown' };
    const old = (await db.from('posts').select('*').eq('id', postId).maybeSingle()).data;
    if (old) return old;
    let info = { link: '', text: '', picture: '' };
    try {
      if (ch.platform === 'ig') { const j = await ig.media(postId, tokenOf(ch), fbSecret()); info = { link: j.permalink || '', text: j.caption || '', picture: j.thumbnail_url || j.media_url || '' }; }
      else { const j = await fb.post(postId, tokenOf(ch), fbSecret()); info = { link: j.permalink_url || '', text: j.message || '', picture: j.full_picture || '' }; }
    } catch (e) { log('Không lấy được bài viết ' + postId + ': ' + e.message); }
    info.text = String(info.text).slice(0, 500);
    await db.from('posts').upsert({ id: postId, ...info, channel_id: ch.id, at: now() });
    return { id: postId, ...info };
  }
  async function fillProfile(ch, custId, convId) {
    try {
      let name = '', avatar = '';
      if (ch.platform === 'fb') { const j = await fb.profile(custId, tokenOf(ch), fbSecret()); name = j.name || [j.last_name, j.first_name].filter(Boolean).join(' '); avatar = j.profile_pic || ''; }
      if (ch.platform === 'ig') { const j = await ig.profile(custId, tokenOf(ch), fbSecret()); name = j.name || j.username || ''; avatar = j.profile_pic || ''; }
      if (ch.platform === 'zalo') { const j = await zalo.profile(await zaloAccess(ch), custId); name = (j.data && j.data.display_name) || ''; avatar = (j.data && (j.data.avatar || (j.data.avatars && j.data.avatars['240']))) || ''; }
      if (name) await db.from('conversations').update({ customer: { id: custId, name, avatar } }).eq('id', convId);
    } catch (e) { log('Không lấy được hồ sơ khách: ' + e.message); }
  }
  async function sendOut(ch, custId, text, by, image) {
    let id;
    if (ch.platform === 'fb') { const j = image ? await fb.sendImage(ch.page_id, tokenOf(ch), custId, image, fbSecret()) : await fb.sendText(ch.page_id, tokenOf(ch), custId, text, fbSecret()); id = j.message_id; }
    else if (ch.platform === 'ig') { const j = await ig.sendText(ch.page_id, tokenOf(ch), custId, text, fbSecret()); id = j.message_id; }
    else if (ch.platform === 'zalo') { const tk = await zaloAccess(ch); const j = image ? await zalo.sendImage(tk, custId, image) : await zalo.sendText(tk, custId, text); id = j.data && j.data.message_id; }
    await ingest({ channel: ch, kind: 'msg', customer: { id: custId }, msg: { id: id || ('out_' + now()), text: image ? '' : text, attachments: image ? [{ type: 'image', url: image }] : [], fromPage: true, by, auto: by === 'auto' ? 'welcome' : undefined } });
    return id;
  }

  // ============================================================
  // Zalo OA
  // ============================================================
  async function zaloWebhook(req) {
    if (req.method !== 'POST') return new Response('ok');
    const raw = await req.text();
    let b = {}; try { b = JSON.parse(raw); } catch (e) { return new Response('ok'); }
    const oaSecret = E('ZALO_OA_SECRET');
    if (oaSecret) {
      const mac = 'mac=' + await sha256Hex(String(b.app_id || E('ZALO_APP_ID')) + raw + String(b.timestamp) + oaSecret);
      if (!safeEqual(req.headers.get('x-zevent-signature') || '', mac)) { log('Sai chữ ký webhook Zalo'); return new Response('bad signature', { status: 401 }); }
    }
    try { await handleZalo(b); } catch (e) { log('Zalo webhook lỗi', e); }
    return new Response('ok');
  }
  async function handleZalo(b) {
    const ev = String(b.event_name || '');
    const fromOa = ev.startsWith('oa_send_');
    const userEv = ev.startsWith('user_send_') || ev === 'follow' || ev === 'user_submit_info';
    if (!fromOa && !userEv) return;
    const oaId = fromOa ? b.sender && b.sender.id : (b.recipient && b.recipient.id) || b.oa_id;
    const custId = fromOa ? b.recipient && b.recipient.id : (b.sender && b.sender.id) || (b.follower && b.follower.id);
    const ch = await channel('zalo_' + oaId);
    if (!ch || ch.on === false || ch.removed || !custId) return;
    const m = b.message || {};
    let text = m.text || '';
    if (ev === 'follow') text = '[Khách vừa quan tâm OA]';
    if (ev === 'user_send_sticker') text = '[Nhãn dán]';
    if (ev === 'user_send_location') text = '[Vị trí]';
    if (ev === 'user_submit_info' && b.info) text = '[Gửi thông tin] ' + [b.info.name, b.info.phone, b.info.address].filter(Boolean).join(' · ');
    const attachments = (m.attachments || []).map(a => ({ type: a.type === 'photo' || a.type === 'image' ? 'image' : a.type, url: (a.payload && (a.payload.url || a.payload.thumbnail)) || '' }));
    const r = await ingest({ channel: ch, kind: 'msg', customer: { id: custId }, msg: { id: m.msg_id || ('z_' + b.timestamp + '_' + custId), text, attachments, at: Number(b.timestamp) || now(), fromPage: fromOa, by: fromOa ? 'zalo-oa' : null } });
    if (r.dup) return;
    if (r.isNew) await fillProfile(ch, custId, r.convId);
    const s = ch.settings || {};
    if (!fromOa && r.isNew && s.welcomeOn && s.welcome) {
      await sendOut(ch, custId, fillTpl(pick(s.welcome), { page: ch.name }), 'auto').catch(e => logEvent('auto_err', { channelId: ch.id, convId: r.convId, err: 'Tự chào: ' + e.message }));
    }
  }
  // Mã truy cập Zalo hết hạn sau ~25 giờ: tự làm mới khi sắp hết
  async function zaloAccess(ch) {
    const s = ch.secret || {};
    if (s.token && s.exp > now() + 5 * 60e3) return s.token;
    if (!s.refresh) throw new ApiError('Zalo OA chưa kết nối hoặc đã mất quyền. Vào Cài đặt → Kết nối lại Zalo OA.');
    const j = await zalo.refresh(E('ZALO_APP_ID'), E('ZALO_APP_SECRET'), s.refresh);
    const sec = { ...s, token: j.access_token, refresh: j.refresh_token || s.refresh, exp: now() + Number(j.expires_in || 90000) * 1000, at: now() };
    await db.from('secrets').upsert({ channel_id: ch.id, data: sec });
    ch.secret = sec; clearCache(ch.id);
    return sec.token;
  }
  async function zaloCallback(url) {
    const back = q => Response.redirect(appUrl() + '/#caidat?' + q, 302);
    try {
      const code = url.searchParams.get('code'), state = url.searchParams.get('state'), oaIdQ = url.searchParams.get('oa_id');
      if (!code || !state) return back('zalo=loi&msg=' + encodeURIComponent('Thiếu mã cấp quyền'));
      const p = (await db.from('pending').select('*').eq('state', state).maybeSingle()).data;
      if (!p || p.at < now() - 15 * 60e3) return back('zalo=loi&msg=' + encodeURIComponent('Phiên kết nối đã hết hạn, thử lại'));
      await db.from('pending').delete().eq('state', state);
      const j = await zalo.exchangeCode(E('ZALO_APP_ID'), E('ZALO_APP_SECRET'), code, p.verifier);
      let info = {};
      try { info = (await zalo.oaInfo(j.access_token)).data || {}; } catch (e) { log('Không lấy được thông tin OA: ' + e.message); }
      const oaId = String(info.oa_id || oaIdQ || 'oa'), id = 'zalo_' + oaId;
      must(await db.from('secrets').upsert({ channel_id: id, data: { token: j.access_token, refresh: j.refresh_token, exp: now() + Number(j.expires_in || 90000) * 1000, at: now() } }));
      must(await db.from('channels').upsert({ id, platform: 'zalo', oa_id: oaId, name: info.name || 'Zalo OA', avatar: info.avatar || '', on: true, removed: false, connected_at: now(), connected_by: p.by_user, error: null }));
      clearCache(id);
      return back('zalo=ok');
    } catch (e) { log(e); return back('zalo=loi&msg=' + encodeURIComponent(e.message)); }
  }
  async function cron(req) {
    if (!E('CRON_SECRET') || !safeEqual(req.headers.get('x-cron-secret') || '', E('CRON_SECRET'))) return new Response('forbidden', { status: 403 });
    const L = (await db.from('channels').select('id').eq('platform', 'zalo').eq('removed', false)).data || [];
    for (const d of L) {
      try { const ch = await channel(d.id); if (ch.secret && ch.secret.exp < now() + 8 * 3600e3) { ch.secret.exp = 0; await zaloAccess(ch); await db.from('channels').update({ error: null }).eq('id', d.id); } }
      catch (e) { log('Làm mới token Zalo lỗi ' + d.id, e); await db.from('channels').update({ error: e.message }).eq('id', d.id); }
    }
    await db.from('pending').delete().lt('at', now() - 3600e3);
    return new Response('ok');
  }

  // ============================================================
  // API cho app web
  // ============================================================
  class HttpErr extends Error { constructor(status, msg) { super(msg); this.status = status; } }
  async function staffOf(req) {
    const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (!jwt) throw new HttpErr(401, 'Chưa đăng nhập');
    const { data, error } = await db.auth.getUser(jwt);
    if (error || !data || !data.user) throw new HttpErr(401, 'Chưa đăng nhập');
    const st = (await db.from('staff').select('*').eq('user_id', data.user.id).maybeSingle()).data;
    if (!st || !st.active) throw new HttpErr(403, 'Tài khoản không có quyền');
    const admin = ['owner', 'admin'].includes(st.role), P = st.perms || {};
    return {
      u: st.username, role: st.role, admin, uid: data.user.id,
      can: k => admin || (P[k] !== undefined ? P[k] === true : PERM_DEF[k] === true),
      sees: a => admin || (P.scope === 'mine' ? a === st.username : P.scope === 'free' ? !a || a === st.username : true)
    };
  }
  // Hội thoại nhân viên không được thấy thì coi như không tồn tại
  async function getConvFor(id, me) {
    const c = await getConv(id);
    if (!me.sees(c.assignee)) throw new HttpErr(404, 'Không thấy hội thoại');
    return c;
  }
  const need = (me, k, msg) => { if (!me.can(k)) throw new HttpErr(403, msg || 'Bạn chưa được cấp quyền làm việc này'); };
  async function getConv(id) {
    const c = (await db.from('conversations').select('*').eq('id', String(id || '')).maybeSingle()).data;
    if (!c) throw new HttpErr(404, 'Không thấy hội thoại');
    return c;
  }
  async function needChannel(id) {
    const ch = await channel(id);
    if (!ch || !ch.secret || ch.removed) throw new HttpErr(412, 'Kênh này chưa kết nối hoặc đã bị gỡ');
    return ch;
  }
  const adminOnly = me => { if (!me.admin) throw new HttpErr(403, 'Chỉ chủ / quản lý được làm việc này'); };
  const USER_RE = /^[a-z0-9_.]{3,30}$/;

  const PUBLIC = {
    // Lần đầu: tạo tài khoản chủ khi app chưa có ai
    async status() { const n = (await db.from('staff').select('username', { count: 'exact', head: true }).eq('role', 'owner')).count || 0; return { hasOwner: n > 0, fbAppId: E('FB_APP_ID') }; },
    async setup({ username, password, name }) {
      const u = String(username || '').trim().toLowerCase();
      if (!USER_RE.test(u)) throw new HttpErr(400, 'Tên đăng nhập 3–30 ký tự: chữ thường không dấu, số, _ hoặc .');
      if (String(password || '').length < 6) throw new HttpErr(400, 'Mật khẩu ít nhất 6 ký tự');
      const n = (await db.from('staff').select('username', { count: 'exact', head: true }).eq('role', 'owner')).count || 0;
      if (n > 0) throw new HttpErr(409, 'App này đã có tài khoản chủ. Hãy nhờ chủ tạo tài khoản cho bạn.');
      const { data, error } = await db.auth.admin.createUser({ email: emailOf(u), password, email_confirm: true });
      if (error) throw new HttpErr(400, error.message);
      const ins = await db.from('staff').insert({ username: u, user_id: data.user.id, name: String(name || u).trim(), role: 'owner' });
      if (ins.error) { await db.auth.admin.deleteUser(data.user.id); throw new HttpErr(409, 'Không tạo được tài khoản chủ: ' + ins.error.message); }
      await db.from('settings').upsert({ key: 'inbox', value: { tags: DEF_TAGS, quick: DEF_QUICK, autoAssign: false, agents: [], rr: 0 } });
      return { ok: true };
    }
  };
  const ACTIONS = {
    async send({ convId, text, image }, me) {
      const conv = await getConvFor(convId, me);
      if (conv.kind !== 'msg') throw new HttpErr(412, 'Đây là hội thoại bình luận: dùng Trả lời bình luận hoặc Nhắn riêng');
      const ch = await needChannel(conv.channel_id);
      if (!text && !image) throw new HttpErr(400, 'Chưa nhập nội dung');
      const id = await sendOut(ch, conv.customer.id, String(text || '').slice(0, 2000), me.u, image);
      await setConv(convId, { unread: 0, need_reply: false });
      return { id };
    },
    async replyComment({ convId, commentId, text }, me) {
      const conv = await getConvFor(convId, me), ch = await needChannel(conv.channel_id);
      const cid = commentId || conv.last_comment_id;
      const j = await (ch.platform === 'ig' ? ig : fb).replyComment(cid, tokenOf(ch), String(text).slice(0, 2000), fbSecret());
      await ingest({ channel: ch, kind: 'cmt', customer: conv.customer, post: conv.post, msg: { id: j.id || 'r_' + now(), text, fromPage: true, by: me.u, commentId: j.id, parentId: cid } });
      await setConv(convId, { unread: 0 });
      return { id: j.id };
    },
    async privateReply({ convId, commentId, text }, me) {
      const conv = await getConvFor(convId, me), ch = await needChannel(conv.channel_id);
      const cid = commentId || conv.last_comment_id;
      const j = await (ch.platform === 'ig' ? ig : fb).privateReply(ch.page_id, tokenOf(ch), cid, String(text).slice(0, 2000), fbSecret());
      await setConv(convId, { private_replied: true, unread: 0 });
      let msgConv = null;
      if (j.recipient_id) {
        const r = await ingest({ channel: ch, kind: 'msg', customer: { id: j.recipient_id, name: conv.customer.name, avatar: conv.customer.avatar }, msg: { id: j.message_id || 'pr_' + cid, text, fromPage: true, by: me.u } });
        msgConv = r.convId;
      }
      return { msgConv };
    },
    async hideComment({ convId, commentId, hide }, me) {
      need(me, 'comment', 'Bạn chưa được cấp quyền ẩn/hiện bình luận');
      const conv = await getConvFor(convId, me), ch = await needChannel(conv.channel_id);
      await (ch.platform === 'ig' ? ig : fb).hideComment(commentId, tokenOf(ch), !!hide, fbSecret());
      await markComment(commentId, { hidden: !!hide });
      return { ok: true };
    },
    async likeComment({ convId, commentId }, me) {
      need(me, 'comment', 'Bạn chưa được cấp quyền thích bình luận');
      const conv = await getConvFor(convId, me), ch = await needChannel(conv.channel_id);
      if (ch.platform !== 'fb') throw new HttpErr(412, 'Instagram không hỗ trợ thích bình luận qua API');
      await fb.likeComment(commentId, tokenOf(ch), fbSecret());
      await markComment(commentId, { liked: true });
      return { ok: true };
    },
    async deleteComment({ convId, commentId }, me) {
      adminOnly(me);
      const conv = await getConv(convId), ch = await needChannel(conv.channel_id);
      await (ch.platform === 'ig' ? ig : fb).deleteComment(commentId, tokenOf(ch), fbSecret());
      await markComment(commentId, { deleted: true });
      return { ok: true };
    },
    async connectFb({ userToken, only }, me) {
      adminOnly(me);
      if (!E('FB_APP_ID') || !fbSecret()) throw new HttpErr(412, 'Máy chủ chưa cấu hình FB_APP_ID / FB_APP_SECRET');
      const ll = await fb.exchangeToken(E('FB_APP_ID'), fbSecret(), userToken);
      const pages = await fb.pages(ll.access_token, fbSecret());
      const out = [];
      for (const p of pages) {
        if (only && only.length && !only.includes(p.id)) continue;
        const row = { id: p.id, name: p.name, ok: true };
        try { await fb.subscribe(p.id, p.access_token, fbSecret()); } catch (e) { row.ok = false; row.err = e.message; }
        const fid = 'fb_' + p.id;
        must(await db.from('secrets').upsert({ channel_id: fid, data: { token: p.access_token, at: now(), by: me.u } }));
        must(await db.from('channels').upsert({ id: fid, platform: 'fb', page_id: p.id, name: p.name, avatar: (p.picture && p.picture.data && p.picture.data.url) || '', on: true, removed: false, connected_at: now(), connected_by: me.u, error: row.err || null }));
        clearCache(fid);
        const iga = p.instagram_business_account;
        if (iga && iga.id) {
          const iid = 'ig_' + iga.id;
          must(await db.from('secrets').upsert({ channel_id: iid, data: { token: p.access_token, at: now(), by: me.u } }));
          must(await db.from('channels').upsert({ id: iid, platform: 'ig', ig_id: iga.id, page_id: p.id, name: iga.username || iga.name || 'Instagram', avatar: iga.profile_picture_url || '', on: true, removed: false, connected_at: now(), connected_by: me.u, error: null }));
          clearCache(iid); row.ig = iga.username || iga.id;
        }
        out.push(row);
      }
      return { pages: out };
    },
    async zaloConnectUrl(_, me) {
      adminOnly(me);
      if (!E('ZALO_APP_ID')) throw new HttpErr(412, 'Máy chủ chưa cấu hình ZALO_APP_ID');
      const verifier = randStr(48), state = randStr(16);
      must(await db.from('pending').insert({ state, verifier, by_user: me.u, at: now() }));
      // Có trạm trung chuyển (Vercel) thì dùng địa chỉ đó, cho khớp tên miền đã xác thực với Zalo
      const cbUrl = E('RELAY_URL') ? E('RELAY_URL').replace(/\/$/, '') + '/zalo/callback' : E('SUPABASE_URL').replace(/\/$/, '') + '/functions/v1/inbox/zalo/callback';
      return { url: zalo.permissionUrl(E('ZALO_APP_ID'), cbUrl, b64url(await sha256(verifier)), state) };
    },
    // Chủ nhập khóa ứng dụng Facebook/Zalo ngay trong app (khỏi vào Supabase)
    async appKeysStatus(_, me) {
      adminOnly(me); await loadKeys(true);
      return Object.fromEntries(APP_KEYS.map(k => [k, { set: !!E(k), fromEnv: !!env(k), hint: (k.endsWith('_ID') || k === 'ZALO_VERIFY' || k === 'RELAY_URL') && E(k) ? E(k) : '' }]));
    },
    async saveAppKeys({ keys }, me) {
      if (me.role !== 'owner') throw new HttpErr(403, 'Chỉ tài khoản Chủ được nhập khóa ứng dụng');
      await loadKeys(true);
      const v = { ...KEYS };
      for (const k of APP_KEYS) {
        const x = keys && keys[k];
        if (x === null) delete v[k];
        else if (typeof x === 'string' && x.trim()) v[k] = x.trim().slice(0, 500);
      }
      must(await db.from('secrets').upsert({ channel_id: '_app', data: v }));
      await loadKeys(true);
      return { ok: true };
    },
    async removeChannel({ channelId }, me) {
      if (me.role !== 'owner') throw new HttpErr(403, 'Chỉ chủ được gỡ kênh');
      if (!/^(fb|ig|zalo)_/.test(String(channelId || ''))) throw new HttpErr(400, 'Kênh không hợp lệ');
      await db.from('secrets').delete().eq('channel_id', channelId);
      must(await db.from('channels').update({ on: false, removed: true, removed_at: now() }).eq('id', channelId));
      clearCache(channelId);
      return { ok: true };
    },
    // ----- Nhân viên -----
    async saveStaff({ username, password, name, role, active, perms }, me) {
      adminOnly(me);
      const u = String(username || '').trim().toLowerCase();
      if (!USER_RE.test(u)) throw new HttpErr(400, 'Tên đăng nhập 3–30 ký tự: chữ thường không dấu, số, _ hoặc .');
      const r = role === 'admin' ? 'admin' : 'staff';
      if (r === 'admin' && me.role !== 'owner') throw new HttpErr(403, 'Chỉ chủ được đặt vai trò Quản lý');
      const old = (await db.from('staff').select('*').eq('username', u).maybeSingle()).data;
      if (old && old.role === 'owner') throw new HttpErr(403, 'Không sửa được tài khoản chủ');
      if (old && old.role === 'admin' && me.role !== 'owner') throw new HttpErr(403, 'Chỉ chủ được sửa tài khoản Quản lý');
      if (!old) {
        if (String(password || '').length < 6) throw new HttpErr(400, 'Mật khẩu ít nhất 6 ký tự');
        const { data, error } = await db.auth.admin.createUser({ email: emailOf(u), password, email_confirm: true });
        if (error) throw new HttpErr(400, /already/i.test(error.message) ? 'Tên đăng nhập này đã có tài khoản.' : error.message);
        must(await db.from('staff').insert({ username: u, user_id: data.user.id, name: String(name || u).trim(), role: r, active: true, perms: cleanPerms(perms) }));
        return { ok: true, created: true };
      }
      if (password) { const { error } = await db.auth.admin.updateUserById(old.user_id, { password }); if (error) throw new HttpErr(400, error.message); }
      const patch = { name: String(name || old.name).trim(), role: r, active: active !== false };
      if (perms) patch.perms = cleanPerms(perms);
      must(await db.from('staff').update(patch).eq('username', u));
      // Khóa tài khoản → bỏ khỏi vòng tự chia hội thoại
      if (patch.active === false) {
        const cfg = (await db.from('settings').select('value').eq('key', 'inbox').maybeSingle()).data;
        const v = (cfg && cfg.value) || {};
        if ((v.agents || []).includes(u)) await db.from('settings').update({ value: { ...v, agents: v.agents.filter(x => x !== u) } }).eq('key', 'inbox');
      }
      return { ok: true };
    },
    // ----- Tải hội thoại cũ (trước lúc kết nối) -----
    // Mỗi lần gọi lấy 1 phần; app gọi lặp với cursor tới khi done. Tin trùng tự bỏ qua.
    async syncHistory({ channelId, cursor }, me) {
      adminOnly(me);
      const ch = await needChannel(channelId), seen = new Set();
      let msgs = 0, next = null;
      const put = async (cust, m) => {
        const r = await ingest({ channel: ch, kind: 'msg', customer: cust, msg: m });
        seen.add(r.convId); if (!r.dup) msgs++;
        if (r.isNew && !cust.avatar) await fillProfile(ch, cust.id, r.convId);
      };
      if (ch.platform === 'fb' || ch.platform === 'ig') {
        const selfId = ch.platform === 'ig' ? ch.ig_id : ch.page_id;
        const j = await fb.conversations(ch.page_id, tokenOf(ch), ch.platform === 'ig' ? 'instagram' : 'messenger', cursor || null, fbSecret());
        for (const cv of j.data || []) {
          const ps = (cv.participants && cv.participants.data) || [], cu = ps.find(p => p.id !== selfId);
          if (!cu || !cu.id) continue;
          const L = ((cv.messages && cv.messages.data) || []).slice().reverse();
          for (const m of L) {
            const fp = !!(m.from && m.from.id === selfId);
            const att = ((m.attachments && m.attachments.data) || []).map(a => ({ type: /^image/.test(a.mime_type || '') || a.image_data ? 'image' : 'file', url: (a.image_data && a.image_data.url) || a.file_url || '' }));
            await put({ id: cu.id, name: cu.name || cu.username || '' }, { id: m.id, text: m.message || '', attachments: att, at: Date.parse(m.created_time) || now(), fromPage: fp, by: fp ? 'fanpage' : null });
          }
        }
        next = (j.paging && j.paging.next && j.paging.cursors && j.paging.cursors.after) || null;
      } else if (ch.platform === 'zalo') {
        const tk = await zaloAccess(ch), off = Math.max(0, Number(cursor) || 0), oa = String(ch.oa_id);
        const items = ((await zalo.recentChats(tk, off, 10)).data) || [];
        const users = new Map();
        for (const x of items) {
          const fp = String(x.from_id) === oa, uid = String(fp ? x.to_id : x.from_id);
          if (uid && uid !== 'undefined' && !users.has(uid)) users.set(uid, { id: uid, name: (fp ? x.to_display_name : x.from_display_name) || '', avatar: (fp ? x.to_avatar : x.from_avatar) || '' });
        }
        for (const u of users.values()) {
          let L = [];
          for (let o = 0; o < 50; o += 10) {
            const d = ((await zalo.conversation(tk, u.id, o, 10).catch(() => null)) || {}).data || [];
            L.push(...d); if (d.length < 10) break;
          }
          if (!L.length) L = items.filter(x => String(x.from_id) === u.id || String(x.to_id) === u.id);
          L.sort((a, b) => Number(a.time) - Number(b.time));
          for (const m of L) {
            const fp = String(m.from_id) === oa, img = /photo|image/.test(m.type || '') ? (m.url || m.thumb || '') : '';
            await put(u, { id: String(m.message_id || m.msg_id || ('zh_' + m.time + '_' + u.id)), text: typeof m.message === 'string' ? m.message : '', attachments: img ? [{ type: 'image', url: img }] : [],
              at: Number(m.time) || now(), fromPage: fp, by: fp ? 'zalo-oa' : null });
          }
        }
        next = items.length >= 10 && off < 990 ? off + 10 : null;
      } else throw new HttpErr(400, 'Kênh này không hỗ trợ tải hội thoại cũ');
      // Tin cũ không tính là chưa đọc
      if (seen.size) await db.from('conversations').update({ unread: 0 }).in('id', [...seen]);
      return { convs: seen.size, msgs, next, done: !next };
    },
    // ----- Khách hàng -----
    // Lấy người quan tâm Zalo OA vào danh sách khách (mỗi lần 50 người; app gọi lặp tới khi hết)
    async zaloFollowers({ channelId, offset }, me) {
      need(me, 'custImport', 'Bạn chưa được cấp quyền nhập khách hàng');
      const ch = await needChannel(channelId);
      if (ch.platform !== 'zalo') throw new HttpErr(400, 'Kênh này không phải Zalo OA');
      const tk = await zaloAccess(ch), off = Math.max(0, Number(offset) || 0);
      const j = await zalo.followers(tk, off, 50);
      const d = j.data || {}, users = d.users || d.followers || [];
      let added = 0, updated = 0, failed = 0;
      for (let i = 0; i < users.length; i += 10) {
        await Promise.all(users.slice(i, i + 10).map(async x => {
          const uid = String(x.user_id || x.id || '');
          if (!uid) return;
          try {
            const p = (await zalo.profile(tk, uid)).data || {}, si = p.shared_info || {};
            const r = await upsertCustomer({
              name: si.name || p.display_name || '', phone: normPhone(si.phone || '') || null, address: [si.address, si.district, si.city].filter(Boolean).join(', '),
              avatar: p.avatar || (p.avatars && p.avatars['240']) || '', zalo_uid: uid, zalo_channel: ch.id, source: 'zalo_oa'
            }, me.u);
            r === 'added' ? added++ : updated++;
          } catch (e) { failed++; log('Không lấy được người quan tâm ' + uid + ': ' + e.message); }
        }));
      }
      const total = Number(d.total) || 0, next = off + users.length;
      return { total, next, done: !users.length || next >= total, added, updated, failed };
    },
    // Mở (hoặc tạo) hội thoại tin nhắn với một khách trong danh sách
    async openChat({ customerId }, me) {
      need(me, 'customers');
      const cu = (await db.from('customers').select('*').eq('id', String(customerId || '')).maybeSingle()).data;
      if (!cu || !me.sees(cu.assignee)) throw new HttpErr(404, 'Không thấy khách hàng');
      if (cu.conv_ids && cu.conv_ids.length) {
        const L = (await db.from('conversations').select('id,kind,assignee,updated_at').in('id', cu.conv_ids)).data || [];
        const ok = L.filter(c => me.sees(c.assignee)).sort((a, b) => (b.kind === 'msg') - (a.kind === 'msg') || b.updated_at - a.updated_at);
        if (ok.length && (ok[0].kind === 'msg' || !cu.zalo_uid)) return { convId: ok[0].id };
      }
      if (!cu.zalo_uid || !cu.zalo_channel) throw new HttpErr(412, 'Khách này chưa nhắn với Fanpage/Zalo OA nào nên chưa nhắn được từ app. Hãy gửi lời mời để khách nhắn cho trang trước.');
      const ch = await needChannel(cu.zalo_channel);
      const id = convIdOf(ch.id, 'msg', cu.zalo_uid), t = now();
      const ex = (await db.from('conversations').select('id').eq('id', id).maybeSingle()).data;
      if (!ex) must(await db.from('conversations').insert({ id, channel_id: ch.id, platform: 'zalo', page_name: ch.name, kind: 'msg', created_at: t, updated_at: t,
        customer: { id: cu.zalo_uid, name: cu.name || 'Khách Zalo', avatar: cu.avatar || '' }, customer_name: cu.name || '', customer_phone: cu.phone || '',
        phones: cu.phone ? [cu.phone] : [], has_phone: !!cu.phone, address: cu.address || '', assignee: cu.assignee || null, last: { text: '', at: t } }));
      if (!(cu.conv_ids || []).includes(id)) must(await db.from('customers').update({ conv_ids: [...(cu.conv_ids || []), id] }).eq('id', cu.id));
      return { convId: id };
    }
  };

  // Thêm/gộp 1 khách: tìm theo Zalo rồi theo SĐT; chỉ điền vào ô còn trống
  async function upsertCustomer(c, by) {
    let old = null;
    if (c.zalo_uid) old = (await db.from('customers').select('*').eq('zalo_channel', c.zalo_channel).eq('zalo_uid', c.zalo_uid).maybeSingle()).data;
    if (!old && c.phone) old = (await db.from('customers').select('*').eq('phone', c.phone).maybeSingle()).data;
    if (!old) { must(await db.from('customers').insert({ ...c, created_by: by, updated_at: now() })); return 'added'; }
    const patch = {};
    for (const k of ['name', 'phone', 'address', 'avatar', 'zalo_uid', 'zalo_channel']) if (c[k] && !old[k] || (k === 'name' && c.name && /^Khách /.test(old.name || ''))) patch[k] = c[k];
    if (patch.phone) { const dup = (await db.from('customers').select('id').eq('phone', patch.phone).maybeSingle()).data; if (dup) delete patch.phone; }
    if (Object.keys(patch).length) must(await db.from('customers').update({ ...patch, updated_at: now(), updated_by: by }).eq('id', old.id));
    return 'updated';
  }
  const PERM_KEYS = ['phone', 'order', 'assign', 'comment', 'report', 'customers', 'custEdit', 'custImport', 'custExport'];
  function cleanPerms(p) {
    const o = {}; p = p || {};
    PERM_KEYS.forEach(k => { if (p[k] !== undefined) o[k] = p[k] === true; });
    o.scope = ['all', 'free', 'mine'].includes(p.scope) ? p.scope : 'all';
    return o;
  }

  const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS' };
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });
  async function api(req) {
    let body = {}; try { body = await req.json(); } catch (e) { /* trống */ }
    try {
      if (PUBLIC[body.action]) return json(await PUBLIC[body.action](body));
      const fn = ACTIONS[body.action];
      if (!fn) throw new HttpErr(400, 'Không rõ thao tác');
      const me = await staffOf(req);
      return json(await fn(body, me));
    } catch (e) {
      if (!(e instanceof HttpErr)) log(body.action, e.raw || e);
      return json({ error: e.message || 'Lỗi không xác định' }, e instanceof HttpErr ? e.status : 500);
    }
  }

  return async function handler(req) {
    const url = new URL(req.url);
    const path = url.pathname.replace(/^.*?\/inbox(?=\/|$)/, '') || '/';
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    await loadKeys();
    if (path.startsWith('/webhook/facebook')) return fbWebhook(req, url);
    if (path.startsWith('/webhook/zalo')) return zaloWebhook(req);
    if (path.startsWith('/zalo/callback')) return zaloCallback(url);
    if (path.startsWith('/cron')) return cron(req);
    if (path.startsWith('/config')) return json({ key: E('SUPABASE_ANON_KEY'), fbAppId: E('FB_APP_ID'), relay: E('RELAY_URL') });
    // Xác thực tên miền của Zalo: file zalo_verifier<MÃ>.html hoặc thẻ meta ở trang gốc
    const zv = path.match(/zalo_?verifier([A-Za-z0-9_-]+)\.html$/i);
    if (req.method === 'GET' && (zv || path === '/' || path === '')) {
      const code = zv ? zv[1] : E('ZALO_VERIFY');
      if (code) return new Response(`<!DOCTYPE html><html lang="en"><head><meta name="zalo-platform-site-verification" content="${code.replace(/[^A-Za-z0-9_-]/g, '')}" /><meta property="zalo-platform-site-verification" content="${code.replace(/[^A-Za-z0-9_-]/g, '')}" /></head><body>There Is No Limit To What You Can Accomplish Using Zalo!</body></html>`, { headers: { ...CORS, 'Content-Type': 'text/html; charset=utf-8' } });
    }
    if (req.method === 'POST') return api(req);
    return new Response('Thảo Nguyên Inbox', { headers: CORS });
  };
}

// Quyền mặc định của Nhân viên (giống hàm perm() trong cơ sở dữ liệu)
const PERM_DEF = { phone: true, order: true, assign: true, comment: true, report: true, customers: true, custEdit: true, custImport: false, custExport: false };
const DEF_TAGS = [{ name: 'Hỏi giá', color: '#2563eb' }, { name: 'Đã chốt', color: '#16a34a' }, { name: 'Chờ tư vấn', color: '#d97706' }, { name: 'Khách sỉ', color: '#7c3aed' }, { name: 'Bom hàng', color: '#dc2626' }];
const DEF_QUICK = [
  { key: 'chao', text: 'Dạ em chào anh/chị {ten} ạ. Em có thể giúp gì cho anh/chị ạ?' },
  { key: 'gia', text: 'Dạ sản phẩm này bên em đang có giá ưu đãi ạ. Anh/chị cho em xin số điện thoại để em tư vấn chi tiết nhé!' },
  { key: 'sdt', text: 'Anh/chị để lại số điện thoại giúp em, bên em gọi tư vấn ngay ạ.' },
  { key: 'camon', text: 'Em cảm ơn anh/chị {ten} đã tin tưởng ủng hộ shop ạ ❤️' }
];
