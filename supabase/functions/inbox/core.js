// Thảo Nguyên Inbox – máy chủ (Supabase Edge Function "inbox").
//   POST /inbox        : app web gọi (gửi tin, trả lời bình luận, nhân viên, khách hàng…)
//   GET  /inbox/config : khóa công khai cho app web
// (Phần kết nối Facebook/Zalo – webhook, cấp quyền, khóa ứng dụng – đã được gỡ để làm lại.)
import { fb, ig, zalo, ApiError, setEnv } from './platforms.js';
import { findPhones, safeId, now } from './util.js';

const EMAIL_DOMAIN = 'thaonguyen-inbox.app';
export const emailOf = u => `${u}@${EMAIL_DOMAIN}`;

export function makeHandler({ createClient, env }) {
  setEnv(env);
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });
  const E = k => env(k) || '';
  const fbSecret = () => E('FB_APP_SECRET');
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

  async function sendOut(ch, custId, text, by, image) {
    let id;
    if (ch.platform === 'fb') { const j = image ? await fb.sendImage(ch.page_id, tokenOf(ch), custId, image, fbSecret()) : await fb.sendText(ch.page_id, tokenOf(ch), custId, text, fbSecret()); id = j.message_id; }
    else if (ch.platform === 'ig') { const j = await ig.sendText(ch.page_id, tokenOf(ch), custId, text, fbSecret()); id = j.message_id; }
    else if (ch.platform === 'zalo') { const tk = await zaloAccess(ch); const j = image ? await zalo.sendImage(tk, custId, image) : await zalo.sendText(tk, custId, text); id = j.data && j.data.message_id; }
    await ingest({ channel: ch, kind: 'msg', customer: { id: custId }, msg: { id: id || ('out_' + now()), text: image ? '' : text, attachments: image ? [{ type: 'image', url: image }] : [], fromPage: true, by, auto: by === 'auto' ? 'welcome' : undefined } });
    return id;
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
    async status() { const n = (await db.from('staff').select('username', { count: 'exact', head: true }).eq('role', 'owner')).count || 0; return { hasOwner: n > 0 }; },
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
    // Mở (hoặc tạo) hội thoại tin nhắn với một khách trong danh sách
    async openChat({ customerId }, me) {
      need(me, 'customers');
      const cu = (await db.from('customers').select('*').eq('id', String(customerId || '')).maybeSingle()).data;
      if (!cu || !me.sees(cu.assignee)) throw new HttpErr(404, 'Không thấy khách hàng');
      if (cu.conv_ids && cu.conv_ids.length) {
        const L = (await db.from('conversations').select('id,kind,assignee,updated_at').in('id', cu.conv_ids)).data || [];
        const ok = L.filter(c => me.sees(c.assignee)).sort((a, b) => (b.kind === 'msg') - (a.kind === 'msg') || b.updated_at - a.updated_at);
        if (ok.length) return { convId: ok[0].id };
      }
      throw new HttpErr(412, 'Khách này chưa có hội thoại trong app nên chưa nhắn được từ đây.');
    }
  };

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
    if (path.startsWith('/config')) return json({ key: E('SUPABASE_ANON_KEY') });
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
