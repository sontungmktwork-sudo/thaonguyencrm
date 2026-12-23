// Lưu sẵn ứng dụng để mở được khi mất mạng.
// File của ứng dụng: lấy bản mới qua mạng trước, mất mạng thì dùng bản đã lưu.
// Thư viện trên CDN (có số phiên bản cố định): dùng bản đã lưu trước.
const CACHE = 'tnbh-app-v20';
const APP = ['./', 'index.html', 'style.css', 'manifest.json', 'logo-mark.png', 'favicon.png', 'icon-192.png', 'khach.html',
  'js/main.js', 'js/core.js', 'js/pos.js', 'js/goods.js', 'js/trans.js', 'js/partners.js', 'js/promo.js', 'js/report.js', 'js/dash.js', 'js/staff.js', 'js/online.js',
  'js/buy.js', 'js/branch.js', 'js/extra.js', 'js/more3.js', 'js/print.js', 'js/warranty.js', 'js/debt.js', 'js/batch5.js', 'js/care.js', 'js/backupdir.js', 'js/docx.js'];
const CDN = ['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/dist/umd/supabase.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all([...APP, ...CDN].map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => null)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('tnbh-app-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const u = new URL(req.url);
  const cdn = u.hostname === 'cdn.jsdelivr.net' || u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com';
  if (cdn) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => { if (res.ok || res.type === 'opaque') { const cp = res.clone(); caches.open(CACHE).then(c => c.put(req, cp)); } return res; })));
    return;
  }
  if (u.origin !== self.location.origin || u.pathname.endsWith('/sw.js')) return;   // dữ liệu (Supabase) luôn đi qua mạng
  e.respondWith(fetch(req).then(res => { if (res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(req, cp)); } return res; })
    .catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
