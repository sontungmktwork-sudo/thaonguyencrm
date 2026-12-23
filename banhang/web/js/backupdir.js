// Tự lưu bản sao lưu về một thư mục trên máy tính (Chrome / Edge trên máy tính: File System Access API).
// Chủ chọn thư mục 1 lần; mỗi lần mở phần mềm (và 6 giờ/lần khi đang mở) máy tự tải các bản sao lưu mới vào thư mục đó.
import { S, sb, ok, api, isAdmin } from './core.js';

export const dirSupported = () => typeof window.showDirectoryPicker === 'function';
const DB = 'tnbh-local', ST = 'kv', KEY = 'backup-dir';
function idb() { return new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function kvGet(k) { const d = await idb(); return new Promise((res, rej) => { const q = d.transaction(ST).objectStore(ST).get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
async function kvSet(k, v) { const d = await idb(); return new Promise((res, rej) => { const t = d.transaction(ST, 'readwrite'); v === undefined ? t.objectStore(ST).delete(k) : t.objectStore(ST).put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); }

export async function getDir() { try { return dirSupported() ? await kvGet(KEY) : null; } catch (e) { return null; } }
export async function pickDir() {
  const h = await window.showDirectoryPicker({ id: 'tnbh-backup', mode: 'readwrite', startIn: 'documents' });
  await kvSet(KEY, h); return h;
}
export async function forgetDir() { await kvSet(KEY, undefined); try { localStorage.removeItem('tnbh-bkdir-at'); } catch (e) { /* bỏ qua */ } }
// 'granted' | 'prompt' | 'none'
export async function dirState() {
  const h = await getDir(); if (!h) return 'none';
  try { return await h.queryPermission({ mode: 'readwrite' }); } catch (e) { return 'prompt'; }
}
export async function allowDir() { const h = await getDir(); if (!h) return false; return (await h.requestPermission({ mode: 'readwrite' })) === 'granted'; }
const exists = async (dir, name) => { try { await dir.getFileHandle(name); return true; } catch (e) { return false; } };

// Tải các bản sao lưu chưa có trong thư mục (tối đa 7 bản gần nhất). Trả về số file đã lưu.
let running = null;
export function syncBackupDir() {
  if (running) return running;
  running = (async () => {
    if (!isAdmin() || !dirSupported()) return { saved: 0, skip: 'unsupported' };
    const h = await getDir(); if (!h) return { saved: 0, skip: 'nodir' };
    if ((await h.queryPermission({ mode: 'readwrite' })) !== 'granted') return { saved: 0, skip: 'perm' };
    const L = ok(await sb.from('bh_backups').select('id,path,at').order('at', { ascending: false }).limit(7));
    let saved = 0;
    for (const b of L.reverse()) {
      const name = b.path.split('/').pop();
      if (await exists(h, name)) continue;
      const { url } = await api('backupUrl', { id: b.id });
      const r = await fetch(url); if (!r.ok) throw new Error('Không tải được bản sao lưu (' + r.status + ')');
      const blob = await r.blob();
      const fh = await h.getFileHandle(name, { create: true }), w = await fh.createWritable();
      await w.write(blob); await w.close(); saved++;
    }
    try { localStorage.setItem('tnbh-bkdir-at', new Date().toISOString()); } catch (e) { /* bỏ qua */ }
    return { saved, dir: h.name };
  })().finally(() => { running = null; });
  return running;
}
// Gọi khi mở phần mềm: chạy ngầm, lỗi thì im lặng (chuông thông báo sẽ nhắc)
export function startBackupDir() {
  if (!isAdmin() || !dirSupported()) return;
  const run = () => syncBackupDir().catch(e => console.warn('Tự lưu sao lưu:', e.message));
  setTimeout(run, 8000); setInterval(run, 6 * 3600e3);
}
