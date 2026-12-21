// Đợt 2: Hạn sử dụng (lô), Serial/IMEI, hạng thành viên
import { S, sb, ok, rpc, $, $$, esc, money, qtyF, parseMoney, can, isAdmin, toast, fail, openModal, closeModal, modalHead, confirmBox, dt, busy, badge, listPage, table, loadProducts, branchName, exportXlsx, moneyInputs, loadShop, tierOf } from './core.js';
import { noPerm } from './goods.js';

const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
export const daysTo = e => e ? Math.round((new Date(e + 'T00:00:00') - today()) / 864e5) : null;
export const dmy = e => { if (!e) return ''; const [y, m, d] = String(e).slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
const expBadge = e => { const n = daysTo(e); if (n == null) return '<span class="mute">Không có hạn</span>'; if (n < 0) return badge('Hết hạn ' + -n + ' ngày', 'red'); if (n <= 30) return badge('Còn ' + n + ' ngày', 'amber'); return badge('Còn ' + n + ' ngày', 'green'); };

// ======================= HẠN SỬ DỤNG =======================
const HS = {};
export async function pageExpiry(m) {
  if (!can('hang')) return noPerm(m);
  await loadProducts();
  const pm = new Map(S.products.map(p => [p.id, p])), gv = can('gia_von');
  listPage(m, {
    title: 'Hạn sử dụng', key: 'hansudung', state: HS, branch: true, placeholder: 'Theo tên hàng, mã hàng, số lô',
    filters: [{ k: 'exp', t: 'Hạn sử dụng', type: 'radio', def: '30', options: [['het', 'Đã hết hạn'], ['30', 'Hết hạn trong 30 ngày tới'], ['90', 'Hết hạn trong 90 ngày tới'], ['all', 'Tất cả lô còn hàng']] }],
    load: async () => ok(await sb.from('bh_lots').select('*').gt('stock', 0).order('expiry', { ascending: true, nullsFirst: false }).limit(5000)).map(l => ({ ...l, p: pm.get(l.product_id) || { name: '?', code: '' } })),
    keys: l => [l.p.name, l.p.code, l.lot_no],
    filter: (rows, st) => rows.filter(l => { const n = daysTo(l.expiry); return st.exp === 'all' || (st.exp === 'het' ? n != null && n < 0 : n != null && n <= +st.exp); }),
    cols: () => [{ t: 'Mã hàng', r: l => esc(l.p.code) }, { t: 'Tên hàng', r: l => `<b>${esc(l.p.name)}</b>` }, { t: 'Số lô', r: l => esc(l.lot_no || '(không số lô)') }, { t: 'Hạn sử dụng', r: l => dmy(l.expiry) },
      S.multi && { t: 'Chi nhánh', r: l => esc(branchName(l.branch_id)) }, { t: 'Tồn', n: 1, sum: l => +l.stock, f: qtyF, r: l => qtyF(l.stock) }, gv && { t: 'Giá trị tồn', n: 1, sum: l => Math.round(l.stock * l.p.cost), r: l => money(Math.round(l.stock * l.p.cost)) },
      { t: 'Tình trạng', r: l => expBadge(l.expiry) }].filter(Boolean),
    actions: `<button class="btn ol" id="hsx">Xuất file</button>`,
    bind: (root, api) => { const b = $('#hsx', root); if (b) b.onclick = () => exportXlsx('han-su-dung', api.list().map(l => ({ 'Mã hàng': l.p.code, 'Tên hàng': l.p.name, 'Số lô': l.lot_no, 'Hạn sử dụng': dmy(l.expiry), 'Tồn': +l.stock }))); },
    empty: 'Không có lô hàng nào trong mục này. Bật "Quản lý theo lô, hạn sử dụng" trong thông tin hàng hóa, rồi nhập số lô + hạn dùng khi nhập hàng.'
  });
}
export async function lotsHtml(p) {
  let q = sb.from('bh_lots').select('*').eq('product_id', p.id).neq('stock', 0); if (S.multi) q = q.eq('branch_id', S.branch);
  const rows = ok(await q.order('expiry', { ascending: true, nullsFirst: false }));
  return table(rows, [{ t: 'Số lô', r: l => `<b>${esc(l.lot_no || '(không số lô)')}</b>` }, { t: 'Hạn sử dụng', r: l => dmy(l.expiry) }, { t: 'Tồn', n: 1, r: l => qtyF(l.stock) }, { t: 'Tình trạng', r: l => expBadge(l.expiry) }],
    { empty: 'Chưa có lô nào. Khi nhập hàng, điền số lô và hạn sử dụng ở từng dòng.' }).html
    + '<p class="mute small">Khi bán, phần mềm tự trừ lô có hạn sử dụng gần nhất trước.</p>';
}

// ======================= SERIAL / IMEI =======================
const SST = { ton: ['Trong kho', 'green'], da_ban: ['Đã bán', 'blue'], dang_chuyen: ['Đang chuyển', 'amber'], huy: ['Đã hủy', 'red'], tra_ncc: ['Trả NCC', 'red'] };
const SR = {};
export async function pageSerials(m) {
  if (!can('hang') && !can('ban')) return noPerm(m);
  await loadProducts();
  const pm = new Map(S.products.map(p => [p.id, p]));
  listPage(m, {
    title: 'Serial/IMEI', key: 'serial', state: SR, placeholder: 'Tìm Serial/IMEI, tên hàng, mã hóa đơn',
    filters: [{ k: 'st', t: 'Trạng thái', type: 'checks', def: ['ton', 'da_ban', 'dang_chuyen'], options: Object.entries(SST).map(([k, v]) => [k, v[0]]) }],
    load: async () => ok(await sb.from('bh_serials').select('*').order('updated_at', { ascending: false }).limit(5000)).map(r => ({ ...r, p: pm.get(r.product_id) || { name: '?', code: '' } })),
    keys: r => [r.serial, r.p.name, r.p.code, r.invoice_code, r.purchase_code],
    filter: (rows, st) => rows.filter(r => st.st.includes(r.status)),
    cols: () => [{ t: 'Serial/IMEI', r: r => `<b>${esc(r.serial)}</b>` }, { t: 'Hàng hóa', r: r => `${esc(r.p.name)} <span class="mute small">${esc(r.p.code)}</span>` }, { t: 'Trạng thái', r: r => badge(...SST[r.status]) },
      S.multi && { t: 'Chi nhánh', r: r => esc(branchName(r.branch_id)) }, { t: 'Phiếu nhập', r: r => esc(r.purchase_code) }, { t: 'Hóa đơn bán', r: r => esc(r.invoice_code) }, { t: 'Cập nhật', r: r => dt(r.updated_at) }].filter(Boolean),
    empty: 'Chưa có Serial/IMEI. Bật "Quản lý Serial/IMEI" trong thông tin hàng hóa, rồi nhập từng mã khi nhập hàng.',
    detail: async (r, box, reload) => {
      let inv = null; if (r.invoice_code) inv = ok(await sb.from('bh_invoices').select('code,created_at,customer_name,staff').eq('code', r.invoice_code).maybeSingle());
      let pu = null; if (r.purchase_code) pu = ok(await sb.from('bh_purchases').select('code,created_at,supplier_name').eq('code', r.purchase_code).maybeSingle());
      const days = inv ? Math.floor((Date.now() - new Date(inv.created_at)) / 864e5) : null;
      box.innerHTML = `<div class="dtitle">${esc(r.serial)} ${badge(...SST[r.status])}</div>
        <div class="kvg"><div><span>Hàng hóa</span><b>${esc(r.p.name)}</b></div>${pu ? `<div><span>Nhập từ</span><b>${esc(pu.supplier_name)} · ${esc(pu.code)} · ${dt(pu.created_at)}</b></div>` : ''}
        ${inv ? `<div><span>Bán cho</span><b>${esc(inv.customer_name)} · ${esc(inv.code)} · ${dt(inv.created_at)}</b></div><div><span>Đã bán được</span><b>${days} ngày</b></div>${r.p.warranty_months ? (() => { const e = new Date(inv.created_at); e.setMonth(e.getMonth() + r.p.warranty_months); const okW = e >= new Date(); return `<div><span>Hạn bảo hành</span><b>${e.toLocaleDateString('vi-VN')} ${okW ? badge('Còn bảo hành', 'green') : badge('Hết bảo hành', 'red')}</b></div>`; })() : ''}` : ''}${r.note ? `<div><span>Ghi chú</span><b>${esc(r.note)}</b></div>` : ''}</div>
        ${isAdmin() && ['ton', 'huy', 'tra_ncc'].includes(r.status) ? `<div class="dact">${r.status !== 'ton' ? '<button class="btn" data-s="ton">Về trong kho</button>' : ''}${r.status !== 'huy' ? '<button class="btn" data-s="huy">Đánh dấu đã hủy</button>' : ''}${r.status !== 'tra_ncc' ? '<button class="btn" data-s="tra_ncc">Đánh dấu trả NCC</button>' : ''}</div>` : ''}`;
      $$('[data-s]', box).forEach(b => b.onclick = async () => {
        const note = b.dataset.s === 'ton' ? '' : (prompt('Ghi chú (không bắt buộc):') || '');
        try { await rpc('bh_serial_set', { p_id: r.id, p_status: b.dataset.s, p_note: note }); toast('Đã cập nhật'); reload(); } catch (e) { fail(e); }
      });
    }
  });
}
export async function serialsHtml(p) {
  let q = sb.from('bh_serials').select('*').eq('product_id', p.id).in('status', ['ton', 'dang_chuyen']); if (S.multi) q = q.eq('branch_id', S.branch);
  const rows = ok(await q.order('serial').limit(1000));
  return table(rows, [{ t: 'Serial/IMEI', r: r => `<b>${esc(r.serial)}</b>` }, { t: 'Trạng thái', r: r => badge(...SST[r.status]) }, { t: 'Phiếu nhập', k: 'purchase_code' }, { t: 'Ngày nhập', r: r => dt(r.created_at) }],
    { empty: 'Không còn Serial/IMEI nào trong kho' }).html + `<p class="mute small">Còn ${rows.length} mã trong kho. Tra cứu mã đã bán ở Hàng hóa → Serial/IMEI.</p>`;
}

// ======================= HẠNG THÀNH VIÊN =======================
export async function tierSettings(el) {
  await loadShop();
  const cur = S.tiers || { enabled: false, list: [] };
  let list = (cur.list && cur.list.length ? cur.list : [{ name: 'Thành viên', min: 0, pct: 0, mult: 1 }, { name: 'Bạc', min: 5000000, pct: 2, mult: 1 }, { name: 'Vàng', min: 20000000, pct: 5, mult: 1.5 }, { name: 'Kim cương', min: 50000000, pct: 8, mult: 2 }]).map(x => ({ ...x }));
  const draw = () => {
    el.innerHTML = `<form class="card" id="tf"><div class="chead"><h2>Hạng thành viên</h2></div>
      <label class="chk"><input type="checkbox" name="en" ${cur.enabled ? 'checked' : ''}> <b>Bật hạng thành viên</b> – xếp hạng tự động theo tổng tiền khách đã mua</label>
      <div class="tw mt"><table class="dt"><thead><tr><th>Tên hạng</th><th class="n">Tổng mua từ (VND)</th><th class="n">Giảm giá (%)</th><th class="n">Nhân điểm (x)</th><th></th></tr></thead><tbody>
      ${list.map((t, k) => `<tr><td><input class="sm" data-k="${k}" data-f="name" value="${esc(t.name)}"></td><td class="n"><input class="sm money" data-k="${k}" data-f="min" value="${money(t.min || 0)}"></td>
        <td class="n"><input class="sm" data-k="${k}" data-f="pct" inputmode="decimal" value="${t.pct || 0}"></td><td class="n"><input class="sm" data-k="${k}" data-f="mult" inputmode="decimal" value="${t.mult || 1}"></td><td><button type="button" class="cx" data-x="${k}">×</button></td></tr>`).join('')}
      </tbody></table></div><button type="button" class="lnk" id="tadd">+ Thêm hạng</button>
      <p class="mute small">Khi bán cho khách có tên, phần mềm tự giảm theo % của hạng (cộng thêm sau khuyến mại) và nhân điểm tích lũy. Vd: khách đã mua tổng 25 triệu → hạng Vàng, giảm 5% và tích điểm x1.5.</p>
      <div class="mfoot"><button class="btn pri">Lưu</button></div></form>`;
    moneyInputs(el);
    $$('#tf input[data-f]', el).forEach(i => i.onchange = () => { const t = list[+i.dataset.k], f = i.dataset.f; t[f] = f === 'name' ? i.value.trim() : f === 'min' ? parseMoney(i.value) : Math.max(0, parseFloat(String(i.value).replace(',', '.')) || 0); });
    $$('#tf [data-x]', el).forEach(b => b.onclick = () => { list.splice(+b.dataset.x, 1); draw(); });
    $('#tadd', el).onclick = () => { list.push({ name: '', min: 0, pct: 0, mult: 1 }); draw(); };
    $('#tf', el).onsubmit = async e => {
      e.preventDefault(); const btn = $('.btn.pri', e.target); busy(btn, true);
      $$('#tf input[data-f]', el).forEach(i => i.onchange());
      const clean = list.filter(t => t.name).map(t => ({ name: t.name.slice(0, 40), min: Math.max(0, t.min || 0), pct: Math.min(100, t.pct || 0), mult: Math.min(10, t.mult || 1) })).sort((a, b) => a.min - b.min);
      try { ok(await sb.from('bh_settings').upsert({ key: 'tiers', value: { enabled: e.target.elements.en.checked, list: clean } })); cur.enabled = e.target.elements.en.checked; list = clean; await loadShop(); toast('Đã lưu hạng thành viên'); draw(); }
      catch (er) { fail(er); busy(btn, false); }
    };
  };
  draw();
}
export const tierBadge = c => { const t = tierOf(c); return t ? `<span class="bdg tier">${esc(t.name)}</span>` : ''; };
