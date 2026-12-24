// Website bán hàng công khai: khách xem hàng và đặt hàng (không cần đăng nhập)
const URL0 = 'https://nwaptvcdiuiginzsbfxn.supabase.co';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => new Intl.NumberFormat('en-US').format(Math.round(n || 0)) + ' đ';
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').toLowerCase();
let KEY = '', D = null, cat = '', cart = {};
try { cart = JSON.parse(localStorage.getItem('tnbh-shop-cart') || '{}'); } catch (e) { cart = {}; }
const saveCart = () => { try { localStorage.setItem('tnbh-shop-cart', JSON.stringify(cart)); } catch (e) { /* bỏ qua */ } };
async function rpc(fn, body = {}) {
  const r = await fetch(`${URL0}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message || 'Có lỗi, vui lòng thử lại');
  return j;
}
const img = p => p ? (p.startsWith('http') ? p : `${URL0}/storage/v1/object/public/bh-images/${p}`) : '';
function draw() {
  const q = norm($('#q').value), items = D.products.filter(p => (!cat || String(p.category_id) === cat) && (!q || norm(p.name).includes(q)) && (p.available || !(D.online || {}).hideOut));
  $('#cats').innerHTML = [['', 'Tất cả'], ...D.cats.map(c => [String(c.id), c.name])].map(([k, l]) => `<button class="cat${cat === k ? ' on' : ''}" data-c="${k}">${esc(l)}</button>`).join('');
  document.querySelectorAll('.cat').forEach(b => b.onclick = () => { cat = b.dataset.c; draw(); });
  $('#grid').innerHTML = items.length ? items.map(p => `<div class="pc"><div class="im" ${p.image ? `style="background-image:url('${esc(img(p.image))}')"` : ''}>${p.image ? '' : '🛍'}</div><div class="bd"><span class="nm">${esc(p.name)}</span><span class="pr">${money(p.price)}${p.unit ? ` <small style="color:#6b7785;font-weight:400">/ ${esc(p.unit)}</small>` : ''}</span>${p.note ? `<span class="ds">${esc(p.note)}</span>` : ''}
    ${cart[p.id] ? `<div class="qty"><button data-d="-1" data-id="${p.id}">−</button><b>${cart[p.id]}</b><button data-d="1" data-id="${p.id}">+</button></div>` : `<button class="add" data-id="${p.id}"${p.available ? '' : ' disabled'}>${p.available ? 'Thêm vào giỏ' : 'Tạm hết hàng'}</button>`}</div></div>`).join('') : '<div class="empty">Không tìm thấy sản phẩm.</div>';
  document.querySelectorAll('.add').forEach(b => b.onclick = () => { cart[b.dataset.id] = 1; saveCart(); draw(); });
  document.querySelectorAll('.qty button').forEach(b => b.onclick = () => { const id = b.dataset.id; cart[id] = (cart[id] || 0) + +b.dataset.d; if (cart[id] <= 0) delete cart[id]; saveCart(); draw(); });
  const lines = Object.entries(cart).map(([id, q]) => ({ p: D.products.find(x => String(x.id) === id), q })).filter(x => x.p);
  $('#bar').hidden = !lines.length; $('#bc').textContent = lines.reduce((s, x) => s + x.q, 0) + ' món'; $('#bt').textContent = money(lines.reduce((s, x) => s + x.p.price * x.q, 0));
}
function checkout() {
  const lines = Object.entries(cart).map(([id, q]) => ({ p: D.products.find(x => String(x.id) === id), q })).filter(x => x.p);
  const m = document.createElement('div'); m.className = 'modal';
  let saved = {}; try { saved = JSON.parse(localStorage.getItem('tnbh-shop-me') || '{}'); } catch (e) { saved = {}; }
  m.innerHTML = `<div class="sheet"><h2>Đơn hàng của bạn <button class="x" id="cx">×</button></h2>${lines.map(x => `<div class="ci"><div class="grow"><b>${esc(x.p.name)}</b><div class="note">${x.q} × ${money(x.p.price)}</div></div><b>${money(x.q * x.p.price)}</b></div>`).join('')}
    ${(() => { const o = D.online || {}, sub = lines.reduce((s, x) => s + x.q * x.p.price, 0), fee = o.ship_fee && !(o.free_from && sub >= o.free_from) ? +o.ship_fee : 0;
      return `<div class="tot"><span>Tạm tính</span><span>${money(sub)}</span></div>${o.ship_fee ? `<div class="tot"><span>Phí giao hàng${o.free_from ? ` <small style="font-weight:400">(miễn phí từ ${money(o.free_from)})</small>` : ''}</span><span>${fee ? money(fee) : 'Miễn phí'}</span></div><div class="tot"><span>Tổng cộng</span><span>${money(sub + fee)}</span></div>` : ''}${o.min_total && sub < o.min_total ? `<p class="err">Đơn tối thiểu ${money(o.min_total)} – thêm ${money(o.min_total - sub)} nữa nhé.</p>` : ''}`; })()}
    <label class="f"><span>Họ tên *</span><input id="on" value="${esc(saved.name || '')}" autocomplete="name"></label><label class="f"><span>Số điện thoại *</span><input id="op" value="${esc(saved.phone || '')}" inputmode="tel" autocomplete="tel"></label>
    <label class="f"><span>Địa chỉ nhận hàng</span><input id="oa" value="${esc(saved.address || '')}" autocomplete="street-address"></label><label class="f"><span>Ghi chú</span><textarea id="ono" rows="2"></textarea></label>
    ${(D.online || {}).note ? `<p class="note">${esc(D.online.note)}</p>` : ''}<p class="err" id="oerr"></p><button class="btn" id="ook">Gửi đơn đặt hàng</button><p class="note" style="text-align:center">Cửa hàng sẽ gọi điện xác nhận đơn${(D.online || {}).ship_fee ? '' : ' và phí giao hàng'}.</p></div>`;
  document.body.appendChild(m);
  m.querySelector('#cx').onclick = () => m.remove(); m.onclick = e => { if (e.target === m) m.remove(); };
  m.querySelector('#ook').onclick = async e => {
    const b = { name: m.querySelector('#on').value.trim(), phone: m.querySelector('#op').value.trim(), address: m.querySelector('#oa').value.trim(), note: m.querySelector('#ono').value.trim() };
    if (!b.name || !b.phone) { m.querySelector('#oerr').textContent = 'Vui lòng nhập họ tên và số điện thoại'; return; }
    e.target.disabled = true;
    try {
      const r = await rpc('bh_public_order', { p: { ...b, items: lines.map(x => ({ product_id: x.p.id, qty: x.q })) } });
      try { localStorage.setItem('tnbh-shop-me', JSON.stringify({ name: b.name, phone: b.phone, address: b.address })); } catch (er) { /* bỏ qua */ }
      cart = {}; saveCart(); draw();
      m.querySelector('.sheet').innerHTML = `<div class="done"><b>Đặt hàng thành công!</b><p>Mã đơn: <b>${esc(r.code)}</b> · ${money(r.total)}</p><p class="note">Cửa hàng sẽ liên hệ ${esc(b.phone)} để xác nhận.${(D.online || {}).zalo ? `\nZalo / điện thoại cửa hàng: ${esc(D.online.zalo)}` : ''}</p><button class="btn" id="cx2">Tiếp tục mua</button></div>`;
      m.querySelector('#cx2').onclick = () => m.remove();
    } catch (er) { m.querySelector('#oerr').textContent = er.message; e.target.disabled = false; }
  };
}
(async () => {
  try {
    KEY = (await fetch(`${URL0}/functions/v1/banhang/config`).then(r => r.json())).key;
    D = await rpc('bh_public_shop');
    if (D.closed) { $('#sn').textContent = 'Cửa hàng tạm ngưng bán online'; $('main').innerHTML = '<div class="empty">Vui lòng quay lại sau.</div>'; return; }
    document.title = (D.shop || {}).name || 'Cửa hàng';
    $('#sn').textContent = (D.shop || {}).name || 'Cửa hàng'; $('#si').textContent = [(D.shop || {}).address, (D.online || {}).zalo || (D.shop || {}).phone].filter(Boolean).join(' · ');
    if ((D.online || {}).banner) { $('#ban').textContent = D.online.banner; $('#ban').hidden = false; }
    $('#q').oninput = draw; $('#open').onclick = checkout; draw();
    document.body.insertAdjacentHTML('beforeend', '<footer>Đặt hàng trực tuyến</footer>');
  } catch (e) { $('#sn').textContent = 'Không tải được cửa hàng'; $('main').innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
})();
