// Thảo Nguyên Bán Hàng – máy chủ nhỏ (Supabase Edge Function "banhang")
// Lo tài khoản (tạo tài khoản chủ lần đầu, chủ/quản lý tạo – sửa – khóa nhân viên) và sao lưu tự động mỗi đêm.
// Mọi việc bán hàng, kho, quỹ chạy thẳng trong cơ sở dữ liệu (các hàm bh_*).
import { createClient } from 'npm:@supabase/supabase-js@2';

const DOMAIN = 'tn-banhang.app';
const emailOf = (u: string) => `${u}@${DOMAIN}`;
const USER_RE = /^[a-z0-9_.]{3,30}$/;
// Quyền bán hàng (quyền con chưa đặt thì theo quyền cha – xem bh_perm_parent) + quyền Chăm sóc khách hàng (tiền tố cs_)
const PERM_KEYS = ['ban', 'dathang', 'sua_gia', 'huy', 'tra', 'lichsu', 'giao', 'baohanh', 'chotca', 'khach', 'khuyenmai', 'hang', 'kiemkho', 'xuathuy', 'chuyenhang', 'sanxuat', 'gia_von',
  'nhap', 'muadichvu', 'quy', 'congno', 'baocao',
  'cs', 'cs_reply', 'cs_phone', 'cs_assign', 'cs_comment', 'cs_order', 'cs_customers', 'cs_custEdit', 'cs_custImport', 'cs_custExport', 'cs_report'];
const SCOPES = ['all', 'free', 'mine'];
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });
class HttpErr extends Error { constructor(public status: number, msg: string) { super(msg); } }

const env = (k: string) => Deno.env.get(k) || '';
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });
const must = (r: any) => { if (r.error) throw new HttpErr(400, r.error.message); return r.data; };
const ownerCount = async () => (await db.from('bh_staff').select('username', { count: 'exact', head: true }).eq('role', 'owner')).count || 0;

function cleanPerms(p: any) {
  const o: Record<string, boolean | string> = {}; p = p || {};
  PERM_KEYS.forEach(k => { if (p[k] !== undefined) o[k] = p[k] === true; });
  if (SCOPES.includes(p.cs_scope)) o.cs_scope = p.cs_scope;
  return o;
}

const PUBLIC: Record<string, (b: any) => Promise<unknown>> = {
  async status() { return { hasOwner: (await ownerCount()) > 0 }; },
  async setup({ username, password, name, shop }) {
    const u = String(username || '').trim().toLowerCase();
    if (!USER_RE.test(u)) throw new HttpErr(400, 'Tên đăng nhập 3–30 ký tự: chữ thường không dấu, số, _ hoặc .');
    if (String(password || '').length < 6) throw new HttpErr(400, 'Mật khẩu ít nhất 6 ký tự');
    if ((await ownerCount()) > 0) throw new HttpErr(409, 'Phần mềm đã có tài khoản chủ. Hãy nhờ chủ tạo tài khoản cho bạn.');
    const { data, error } = await db.auth.admin.createUser({ email: emailOf(u), password, email_confirm: true });
    if (error) throw new HttpErr(400, error.message.includes('already') ? 'Tên đăng nhập đã có người dùng' : error.message);
    const ins = await db.from('bh_staff').insert({ username: u, user_id: data.user.id, name: String(name || u).trim().slice(0, 80), role: 'owner' });
    if (ins.error) { await db.auth.admin.deleteUser(data.user.id); throw new HttpErr(409, 'Không tạo được tài khoản chủ: ' + ins.error.message); }
    await db.from('bh_settings').upsert({ key: 'shop', value: { name: String(shop || 'Cửa hàng của tôi').slice(0, 120), allowNegative: true } });
    return { ok: true };
  }
};


// ---------- Sao lưu tự động ----------
// Xuất mọi bảng dữ liệu thành 1 file JSON nén gzip, cất ở kho riêng "backups", giữ 30 ngày.
const KEEP_DAYS = 30;
async function makeBackup(kind: string, by: string | null) {
  const tables: string[] = must(await db.rpc('bh_backup_tables')) || [];
  const data: Record<string, unknown[]> = {}, counts: Record<string, number> = {};
  for (const t of tables) { const rows = must(await db.rpc('bh_backup_dump', { t })) || []; data[t] = rows; counts[t] = rows.length; }
  const at = new Date();
  const text = JSON.stringify({ app: 'Thảo Nguyên Bán Hàng', version: 1, at: at.toISOString(), kind, tables: data });
  const gz = new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  const vn = new Date(at.getTime() + 7 * 3600e3).toISOString().replace(/[-:]/g, '').slice(0, 13).replace('T', '-');
  const path = `${kind}/sao-luu-${vn}${kind === 'manual' ? '-' + crypto.randomUUID().slice(0, 4) : ''}.json.gz`;
  const up = await db.storage.from('backups').upload(path, gz, { contentType: 'application/gzip', upsert: true });
  if (up.error) throw new HttpErr(500, 'Không cất được bản sao lưu: ' + up.error.message);
  // Kiểm tra lại: tải file vừa cất, giải nén, đếm dòng phải khớp
  const dl = await db.storage.from('backups').download(path);
  if (dl.error) throw new HttpErr(500, 'Không đọc lại được bản sao lưu: ' + dl.error.message);
  const back = JSON.parse(await new Response(dl.data.stream().pipeThrough(new DecompressionStream('gzip'))).text());
  const okAll = tables.every(t => Array.isArray(back.tables[t]) && back.tables[t].length === counts[t]);
  if (!okAll) throw new HttpErr(500, 'Bản sao lưu đọc lại không khớp số dòng');
  must(await db.from('bh_backups').upsert({ path, at: at.toISOString(), kind, size: gz.length, rows: counts, by_user: by }, { onConflict: 'path' }));
  // Xóa bản cũ quá 30 ngày (luôn giữ ít nhất 7 bản gần nhất)
  const old = must(await db.from('bh_backups').select('id,path').lt('at', new Date(Date.now() - KEEP_DAYS * 864e5).toISOString()).order('at', { ascending: true })) || [];
  const total = (await db.from('bh_backups').select('id', { count: 'exact', head: true })).count || 0;
  const del = old.slice(0, Math.max(0, total - 7));
  if (del.length) { await db.storage.from('backups').remove(del.map((x: any) => x.path)); await db.from('bh_backups').delete().in('id', del.map((x: any) => x.id)); }
  return { path, size: gz.length, tables: tables.length, rows: Object.values(counts).reduce((s, n) => s + n, 0), verified: true };
}
async function cronBackup(req: Request) {
  const key = req.headers.get('x-backup-key') || '';
  const row = must(await db.from('bh_sys').select('v').eq('k', 'backup_key').maybeSingle());
  if (!row || !key || key.length !== row.v.length || key !== row.v) return json({ error: 'forbidden' }, 403);
  try { return json(await makeBackup('auto', null)); } catch (e: any) { console.log('backup', e); return json({ error: e.message }, 500); }
}
const ownerOnly = (me: any) => { if (!['owner', 'admin'].includes(me.role)) throw new HttpErr(403, 'Chỉ chủ / quản lý được dùng sao lưu'); };

const ACTIONS: Record<string, (b: any, me: any) => Promise<unknown>> = {
  async backupNow(_b, me) { ownerOnly(me); return await makeBackup('manual', me.username); },
  async backupUrl({ id }, me) {
    ownerOnly(me);
    const b = must(await db.from('bh_backups').select('*').eq('id', Number(id) || 0).maybeSingle());
    if (!b) throw new HttpErr(404, 'Không thấy bản sao lưu');
    const r = await db.storage.from('backups').createSignedUrl(b.path, 120, { download: b.path.split('/').pop() });
    if (r.error) throw new HttpErr(500, r.error.message);
    await db.from('bh_backups').update({ downloaded_at: new Date().toISOString() }).eq('id', b.id);
    return { url: r.data.signedUrl };
  },
  async saveStaff({ username, password, name, role, active, perms }, me) {
    if (!['owner', 'admin'].includes(me.role)) throw new HttpErr(403, 'Chỉ chủ / quản lý được quản lý nhân viên');
    const u = String(username || '').trim().toLowerCase();
    if (!USER_RE.test(u)) throw new HttpErr(400, 'Tên đăng nhập 3–30 ký tự: chữ thường không dấu, số, _ hoặc .');
    const r = ['admin', 'staff'].includes(role) ? role : 'staff';
    if (r === 'admin' && me.role !== 'owner') throw new HttpErr(403, 'Chỉ chủ được tạo / sửa tài khoản Quản lý');
    const ex = must(await db.from('bh_staff').select('*').eq('username', u).maybeSingle());
    const pw = String(password || '');
    if (!ex) {
      if (pw.length < 6) throw new HttpErr(400, 'Mật khẩu ít nhất 6 ký tự');
      const { data, error } = await db.auth.admin.createUser({ email: emailOf(u), password: pw, email_confirm: true });
      if (error) throw new HttpErr(400, error.message.includes('already') ? 'Tên đăng nhập đã có người dùng' : error.message);
      const ins = await db.from('bh_staff').insert({ username: u, user_id: data.user.id, name: String(name || u).trim().slice(0, 80), role: r, perms: cleanPerms(perms), active: true });
      if (ins.error) { await db.auth.admin.deleteUser(data.user.id); throw new HttpErr(400, ins.error.message); }
      return { ok: true, created: true };
    }
    if (ex.role === 'owner') {
      if (me.username !== ex.username) throw new HttpErr(403, 'Không sửa được tài khoản chủ');
      must(await db.from('bh_staff').update({ name: String(name || ex.name).trim().slice(0, 80) }).eq('username', u));
    } else {
      if (ex.role === 'admin' && me.role !== 'owner') throw new HttpErr(403, 'Chỉ chủ được sửa tài khoản Quản lý');
      if (ex.username === me.username && active === false) throw new HttpErr(400, 'Không tự khóa chính mình được');
      must(await db.from('bh_staff').update({ name: String(name || ex.name).trim().slice(0, 80), role: r, perms: cleanPerms(perms), active: active !== false }).eq('username', u));
    }
    if (pw) {
      if (pw.length < 6) throw new HttpErr(400, 'Mật khẩu ít nhất 6 ký tự');
      const { error } = await db.auth.admin.updateUserById(ex.user_id, { password: pw });
      if (error) throw new HttpErr(400, error.message);
    }
    if (active === false && ex.user_id) await db.auth.admin.signOut?.(ex.user_id).catch(() => {});
    return { ok: true };
  }
};

async function staffOf(req: Request) {
  const tok = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const { data } = await db.auth.getUser(tok);
  if (!data || !data.user) throw new HttpErr(401, 'Hết phiên đăng nhập, hãy đăng nhập lại');
  const me = must(await db.from('bh_staff').select('*').eq('user_id', data.user.id).eq('active', true).maybeSingle());
  if (!me) throw new HttpErr(403, 'Tài khoản không có quyền hoặc đã bị khóa');
  return me;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const path = new URL(req.url).pathname.replace(/^.*?\/banhang(?=\/|$)/, '') || '/';
  if (path.startsWith('/config')) return json({ key: env('SUPABASE_ANON_KEY') });
  if (path.startsWith('/backup') && req.method === 'POST') return cronBackup(req);
  if (req.method !== 'POST') return new Response('Thảo Nguyên Bán Hàng', { headers: CORS });
  let body: any = {}; try { body = await req.json(); } catch (_) { /* trống */ }
  try {
    if (PUBLIC[body.action]) return json(await PUBLIC[body.action](body));
    const fn = ACTIONS[body.action];
    if (!fn) throw new HttpErr(400, 'Không rõ thao tác');
    return json(await fn(body, await staffOf(req)));
  } catch (e: any) {
    if (!(e instanceof HttpErr)) console.log(body.action, e);
    return json({ error: e.message || 'Lỗi không xác định' }, e instanceof HttpErr ? e.status : 500);
  }
});
