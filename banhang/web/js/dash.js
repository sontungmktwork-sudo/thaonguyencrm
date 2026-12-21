// Tổng quan (kiểu KiotViet) + Sổ quỹ
import { S, sb, ok, rpc, $, $$, esc, money, qtyF, parseMoney, can, METHODS, FUNDS, printHtml, nameOf, toast, fail, openModal, closeModal, modalHead, confirmBox, dt, shortD, barChart, exportXlsx, busy, badge, icon, listPage, kvGrid, TIME_FILTER, startOf, endOf, short } from './core.js';
import { noPerm } from './goods.js';

const D = { mode: 'd30', by: 'day', top: 'rev' };
export async function pageDashboard(m) {
  if (!can('baocao')) {
    m.innerHTML = `<div class="page"><div class="card center-t hero"><h2>Xin chào, ${esc(S.me.name)}</h2><p>Chúc bạn một ca bán hàng thuận lợi.</p><a class="btn pri xl" href="#/banhang">${icon('cart')} Bán hàng</a></div></div>`;
    return;
  }
  m.innerHTML = `<div class="page dash"><div class="dgrid"><div class="dmain" id="dmain"><div class="center"><div class="spin"></div></div></div><aside class="dside card" id="dside"></aside></div></div>`;
  let d;
  try { d = await rpc('bh_dashboard', { p_days: 60 }); } catch (e) { $('#dmain').innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
  const t = d.today, net = t.revenue - t.returns;
  const pct = d.yesterday.revenue ? Math.round((net - d.yesterday.revenue) / Math.abs(d.yesterday.revenue) * 100) : null;
  $('#dmain').innerHTML = `
    <section class="card"><h2 class="cap">Kết quả bán hàng hôm nay</h2>
      <div class="kres">
        <div class="kr"><span class="kri blue">${icon('receipt')}</span><div><small>${t.count} Hóa đơn</small><b>${money(t.revenue)}</b><span class="mute small">Doanh thu</span></div></div>
        <div class="kr"><span class="kri amber">${icon('undo')}</span><div><small>${t.returnCount} phiếu</small><b>${money(t.returns)}</b><span class="mute small">Trả hàng</span></div></div>
        <div class="kr"><span class="kri ${pct == null || pct >= 0 ? 'green' : 'red'}">${icon(pct == null || pct >= 0 ? 'up' : 'down')}</span><div><small>So với hôm qua</small><b class="${pct == null || pct >= 0 ? 'green' : 'red'}">${pct == null ? '—' : (pct >= 0 ? '+' : '') + pct + '%'}</b><span class="mute small">Hôm qua ${money(d.yesterday.revenue)}</span></div></div>
        ${d.gv ? `<div class="kr"><span class="kri teal">${icon('wallet')}</span><div><small>Lợi nhuận gộp</small><b>${money(t.profit)}</b><span class="mute small">Doanh thu − giá vốn</span></div></div>` : ''}
      </div></section>
    <section class="card"><div class="chead"><h2 class="cap">Doanh thu thuần <span class="pri-t" id="dsum"></span></h2>
      <div class="row"><div class="chips" id="dby"><button class="chip" data-b="day">Theo ngày</button><button class="chip" data-b="dow">Theo thứ</button></div><select id="dmode"><option value="h">Hôm nay</option><option value="d7">7 ngày qua</option><option value="month">Tháng này</option><option value="d30">30 ngày qua</option></select></div></div>
      <div id="dchart"></div><details class="tblv"><summary>Xem dạng bảng</summary><div id="dtbl"></div></details></section>
    <section class="card"><div class="chead"><h2 class="cap">Top 10 hàng bán chạy <span class="mute">30 ngày qua</span></h2><select id="dtop"><option value="rev">Theo doanh thu thuần</option><option value="qty">Theo số lượng</option></select></div><div id="dtopc"></div></section>`;
  $('#dside').innerHTML = `<h2 class="cap">Các hoạt động gần đây</h2>${d.recent.length ? `<div class="acts">${d.recent.map(a => `<div class="act"><span class="aic ${a.k}">${icon(a.k === 'ban' ? 'cart' : a.k === 'tra' ? 'undo' : 'truck')}</span><div><a href="#/${a.k === 'ban' ? 'hoadon' : a.k === 'tra' ? 'trahang' : 'nhaphang'}"><b>${esc(nameOf(a.staff))}</b></a> vừa ${a.k === 'ban' ? 'bán đơn hàng' : a.k === 'tra' ? 'nhận trả hàng' : 'nhập hàng'} với giá trị <b>${money(a.total)}</b><div class="mute small">${dt(a.t)} · ${esc(a.code)}</div></div></div>`).join('')}</div>` : '<p class="mute">Chưa có hoạt động.</p>'}
    <h2 class="cap mt">Cần chú ý</h2><div class="mini">
      <a class="mrow" href="#/hanghoa?f=low"><span>Hàng dưới định mức tồn</span><b class="${d.lowCount ? 'red' : ''}">${d.lowCount}</b></a>
      <a class="mrow" href="#/khachhang"><span>Khách đang nợ</span><b class="amber">${money(d.receivable)}</b></a>
      <a class="mrow" href="#/nhacungcap"><span>Nợ nhà cung cấp</span><b class="red">${money(d.payable)}</b></a>
      ${d.cash ? Object.entries(METHODS).map(([k, l]) => `<a class="mrow" href="#/soquy"><span>Quỹ ${l.toLowerCase()}</span><b>${money((d.cash || {})[k] || 0)}</b></a>`).join('') : ''}</div>`;
  const dows = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'CN'];
  const draw = () => {
    $('#dmode').value = D.mode; $$('#dby .chip').forEach(b => b.classList.toggle('on', b.dataset.b === D.by)); $('#dby').hidden = D.mode === 'h';
    let data;
    if (D.mode === 'h') data = d.hours.filter(x => x.h >= 6 && x.h <= 23).map(x => ({ l: x.h + 'h', full: `${x.h}:00 – ${x.h}:59`, v: x.rev, sub: x.cnt + ' hóa đơn' }));
    else {
      const first = D.mode === 'month' ? new Date().toISOString().slice(0, 8) + '01' : null;
      const src = D.mode === 'd7' ? d.days.slice(-7) : D.mode === 'month' ? d.days.filter(x => x.d >= first) : d.days.slice(-30);
      if (D.by === 'dow') { const agg = dows.map((l, i) => ({ l, full: l, v: 0, c: 0 })); src.forEach(x => { const i = (new Date(x.d + 'T00:00:00').getDay() + 6) % 7; agg[i].v += x.rev; agg[i].c += x.cnt; }); data = agg.map(a => ({ ...a, sub: a.c + ' hóa đơn' })); }
      else data = src.map(x => ({ l: shortD(x.d), full: 'Ngày ' + shortD(x.d), v: x.rev, sub: x.cnt + ' hóa đơn' }));
    }
    $('#dsum').textContent = money(data.reduce((s, x) => s + x.v, 0));
    barChart($('#dchart'), data, { h: 260 });
    $('#dtbl').innerHTML = `<div class="tw"><table class="dt"><thead><tr><th>Thời gian</th><th class="n">Hóa đơn</th><th class="n">Doanh thu thuần</th></tr></thead><tbody>${data.map(x => `<tr><td>${esc(x.full)}</td><td class="n">${esc(x.sub.split(' ')[0])}</td><td class="n">${money(x.v)}</td></tr>`).join('')}</tbody></table></div>`;
  };
  const drawTop = () => {
    const rows = [...d.top].sort((a, b) => D.top === 'qty' ? b.qty - a.qty : b.rev - a.rev).slice(0, 10), key = D.top === 'qty' ? 'qty' : 'rev', max = Math.max(1, ...rows.map(r => r[key]));
    $('#dtop').value = D.top;
    $('#dtopc').innerHTML = rows.length ? `<div class="topb">${rows.map(r => `<div class="tb"><span class="tbl" title="${esc(r.name)}">${esc(r.name)}</span><div class="tbt"><i style="width:${Math.max(2, r[key] / max * 100)}%"></i></div><b>${key === 'qty' ? qtyF(r.qty) : short(r.rev)}</b></div>`).join('')}</div>` : '<p class="mute">Chưa có dữ liệu bán hàng.</p>';
  };
  $('#dmode').onchange = e => { D.mode = e.target.value; draw(); };
  $$('#dby .chip').forEach(b => b.onclick = () => { D.by = b.dataset.b; draw(); });
  $('#dtop').onchange = e => { D.top = e.target.value; drawTop(); };
  draw(); drawTop();
  const onResize = () => { if (!$('#dchart')) return window.removeEventListener('resize', onResize); clearTimeout(onResize.t); onResize.t = setTimeout(draw, 200); };
  window.addEventListener('resize', onResize);
}

// ======================= SỔ QUỸ =======================
const QV = {};
const CATS = { thu: ['Thu khác', 'Góp vốn', 'Thu từ nhân viên', 'Bán phế liệu', 'Thu nhập khác'], chi: ['Tiền điện', 'Tiền nước', 'Tiền mặt bằng', 'Lương nhân viên', 'Chi phí vận chuyển', 'Mua đồ dùng', 'Chi phí marketing', 'Chi khác'] };
const FUND_LABEL = { tien_mat: 'Sổ quỹ tiền mặt', ngan_hang: 'Sổ quỹ ngân hàng', vi: 'Sổ quỹ ví điện tử', '': 'Tổng quỹ' };
const PT = { kh: 'Khách hàng', ncc: 'Nhà cung cấp', nv: 'Nhân viên', dtgh: 'Đối tác giao hàng', khac: 'Khác' };
export async function pageCash(m) {
  if (!can('quy')) return noPerm(m);
  if (QV.fund === undefined) QV.fund = 'tien_mat';
  let open = 0, cats = [];
  try { cats = [...new Set(ok(await sb.from('bh_cash').select('category').limit(5000)).map(x => x.category))].sort(); } catch (e) { /* bỏ qua */ }
  listPage(m, {
    title: FUND_LABEL[QV.fund], key: 'soquy', state: QV, placeholder: 'Theo mã phiếu',
    filters: [{ k: 'fund', t: 'Quỹ tiền', type: 'radio', def: 'tien_mat', server: true, options: [['tien_mat', 'Tiền mặt'], ['ngan_hang', 'Ngân hàng'], ['vi', 'Ví điện tử'], ['', 'Tổng quỹ']] }, { ...TIME_FILTER, def: 'month' },
      { k: 'kind', t: 'Loại chứng từ', type: 'checks', def: [], options: [['thu', 'Phiếu thu'], ['chi', 'Phiếu chi']] },
      { k: 'cat', t: 'Loại thu chi', type: 'select', def: '', options: [['', 'Chọn loại thu chi'], ...cats.map(c => [c, c])] },
      { k: 'st', t: 'Trạng thái', type: 'checks', def: ['done'], options: [['done', 'Đã thanh toán'], ['cancelled', 'Đã hủy']] },
      { k: 'acc', t: 'Hạch toán kết quả kinh doanh', type: 'pills', def: '', options: [['', 'Tất cả'], ['1', 'Có'], ['0', 'Không']] },
      { k: 'by', t: 'Người tạo', type: 'select', def: '', options: [['', 'Chọn người tạo'], ...S.staff.map(x => [x.username, x.name])] },
      { k: 'pt', t: 'Đối tượng nộp/nhận', type: 'select', def: '', options: [['', 'Chọn đối tượng'], ...Object.entries(PT)] }],
    actions: `<button class="btn ol" id="qthu">+ Phiếu thu</button><button class="btn ol" id="qchi">+ Phiếu chi</button><button class="btn ol" id="qx">${icon('download')} Xuất file</button>`,
    top: `<div class="card fundsum" id="qsum"></div>`,
    load: async st => {
      const ms = st.fund ? FUNDS[st.fund] : null;
      let q = sb.from('bh_cash').select('*').gte('created_at', startOf(st.from)).lt('created_at', endOf(st.to)).order('created_at', { ascending: false }).limit(5000);
      if (ms) q = q.in('method', ms);
      const sums = ms ? ms.map(x => rpc('bh_cash_sum', { p_before: startOf(st.from), p_method: x })) : [rpc('bh_cash_sum', { p_before: startOf(st.from), p_method: null })];
      const [rows, ...os] = await Promise.all([q.then(ok), ...sums]); open = os.reduce((s, x) => s + (x || 0), 0);
      const h = $('.lsh h1', m), h2 = $('.lmt', m); if (h) h.textContent = FUND_LABEL[st.fund]; if (h2) h2.textContent = FUND_LABEL[st.fund];
      return rows;
    },
    keys: r => [r.code, r.category, r.partner_name, r.ref, r.note],
    filter: (rows, st) => rows.filter(r => (!st.kind.length || st.kind.includes(r.kind)) && st.st.includes(r.status) && (!st.pt || r.partner_type === st.pt) && (!st.cat || r.category === st.cat) && (!st.by || r.staff === st.by) && (st.acc === '' || String(+r.accounting) === st.acc)),
    cols: () => [{ t: 'Mã phiếu', r: r => esc(r.code) }, { t: 'Thời gian', r: r => dt(r.created_at) }, { t: 'Loại thu chi', r: r => esc(r.category) }, { t: 'Người nộp/nhận', r: r => esc(r.partner_name) }, { t: 'Phương thức', hide: 1, r: r => METHODS[r.method] || '' }, { t: 'Chứng từ', hide: 1, r: r => esc(r.ref) },
      { t: 'Giá trị', n: 1, r: r => `<span class="${r.status !== 'done' ? 'strike mute' : r.kind === 'thu' ? 'blue' : 'red'}">${r.kind === 'thu' ? '' : '-'}${money(r.amount)}</span>` }],
    empty: 'Không tìm thấy giao dịch nào phù hợp',
    after: (el, view, a) => {
      const rows = a.rows().filter(r => r.status === 'done'), thu = rows.filter(r => r.kind === 'thu').reduce((s, r) => s + r.amount, 0), chi = rows.filter(r => r.kind === 'chi').reduce((s, r) => s + r.amount, 0);
      $('#qsum', m).innerHTML = `<div class="fs"><span>Quỹ đầu kỳ</span><b>${money(open)}</b></div><div class="fs"><span>Tổng thu</span><b class="blue">${money(thu)}</b></div><div class="fs"><span>Tổng chi</span><b class="red">${chi ? '-' : ''}${money(chi)}</b></div><div class="fs"><span>Tồn quỹ</span><b class="green">${money(open + thu - chi)}</b></div>`;
    },
    detail: (r, box, reload) => {
      const canCancel = r.status === 'done' && (!r.auto || ['Thu nợ khách hàng', 'Trả nợ nhà cung cấp', 'Trả lương nhân viên'].includes(r.category));
      box.innerHTML = `<div class="dtitle">${r.kind === 'thu' ? 'Phiếu thu' : 'Phiếu chi'} ${esc(r.code)} ${r.status === 'done' ? badge('Đã thanh toán', 'green') : badge('Đã hủy', 'red')}</div>${kvGrid([['Mã phiếu', esc(r.code)], ['Thời gian', dt(r.created_at)], ['Loại thu chi', esc(r.category)], [r.kind === 'thu' ? 'Người nộp' : 'Người nhận', esc(r.partner_name || '—')], ['Đối tượng', PT[r.partner_type] || 'Khác'], ['Giá trị', `<b class="${r.kind === 'thu' ? 'blue' : 'red'}">${money(r.amount)}</b>`], ['Phương thức', METHODS[r.method] || ''], ['Hạch toán KQKD', r.accounting ? 'Có' : 'Không'], ['Người tạo', esc(nameOf(r.staff))], ['Chứng từ', esc(r.ref || '—')], ['Ghi chú', esc(r.note || '—')]])}
        ${r.auto && !canCancel && r.status === 'done' ? `<p class="mute small">Phiếu tạo tự động từ ${esc(r.ref)}. Muốn hủy, hãy hủy chứng từ đó.</p>` : ''}<div class="dact"><button class="btn ol" id="cpr">${icon('print')} In</button>${canCancel ? '<button class="btn danger ghost" id="cx">Hủy phiếu</button>' : ''}</div>`;
      $('#cpr', box).onclick = () => printHtml(`<h1>${esc(S.shop.name || '')}</h1><div class="c b big">${r.kind === 'thu' ? 'PHIẾU THU' : 'PHIẾU CHI'}</div><div class="c s">Số: ${esc(r.code)} – ${dt(r.created_at)}</div><div class="line"></div><table><tr><td>${r.kind === 'thu' ? 'Người nộp' : 'Người nhận'}</td><td class="r">${esc(r.partner_name || '')}</td></tr><tr><td>Lý do</td><td class="r">${esc(r.category)}</td></tr><tr><td>Hình thức</td><td class="r">${METHODS[r.method] || ''}</td></tr><tr class="b big"><td>Số tiền</td><td class="r">${money(r.amount)}</td></tr></table>${r.note ? `<div class="s">Ghi chú: ${esc(r.note)}</div>` : ''}<div class="line"></div><table><tr><td class="c">Người lập</td><td class="c">${r.kind === 'thu' ? 'Người nộp' : 'Người nhận'}</td></tr><tr><td class="c s">${esc(nameOf(r.staff))}</td><td></td></tr></table>`, { size: S.shop.paper || '80mm' });
      const x = $('#cx', box); if (x) x.onclick = async () => { if (!await confirmBox(`Hủy phiếu <b>${esc(r.code)}</b>?`, 'Hủy phiếu')) return; try { await rpc('bh_cash_cancel', { p_id: r.id }); toast('Đã hủy ' + r.code); reload(); } catch (e) { fail(e); } };
    },
    bind: (root, a) => {
      $('#qthu', root).onclick = () => cashForm('thu', a.reload);
      $('#qchi', root).onclick = () => cashForm('chi', a.reload);
      $('#qx', root).onclick = () => exportXlsx('so-quy', a.list().map(r => ({ 'Mã phiếu': r.code, 'Thời gian': dt(r.created_at), 'Loại': r.kind === 'thu' ? 'Thu' : 'Chi', 'Loại thu chi': r.category, 'Người nộp/nhận': r.partner_name, 'Chứng từ': r.ref, 'Phương thức': METHODS[r.method], 'Giá trị': r.kind === 'thu' ? r.amount : -r.amount, 'Người tạo': nameOf(r.staff), 'Trạng thái': r.status === 'done' ? 'Đã thanh toán' : 'Đã hủy', 'Ghi chú': r.note })));
    }
  });
}
function cashForm(kind, after) {
  const sh = openModal(`${modalHead(kind === 'thu' ? 'Lập phiếu thu' : 'Lập phiếu chi')}
    <div class="fgrid"><label class="f"><span>Loại ${kind === 'thu' ? 'thu' : 'chi'}</span><input id="cc" list="ccl" placeholder="Chọn hoặc gõ"><datalist id="ccl">${CATS[kind].map(c => `<option value="${c}">`).join('')}</datalist></label>
    <label class="f"><span>Giá trị *</span><input class="money" id="ca" placeholder="0"></label>
    <label class="f"><span>${kind === 'thu' ? 'Người nộp' : 'Người nhận'}</span><input id="cp"></label>
    <label class="f"><span>Phương thức</span><select id="cm">${Object.entries(METHODS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
    <label class="f"><span>Đối tượng ${kind === 'thu' ? 'nộp' : 'nhận'}</span><select id="cpt">${Object.entries(PT).map(([k, l]) => `<option value="${k}"${k === 'khac' ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="chk"><input type="checkbox" id="cac" checked> Hạch toán vào kết quả kinh doanh</label>
    <label class="f span2"><span>Ghi chú</span><input id="cn"></label></div><p class="err" id="cerr"></p>
    <div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="cok">Lưu</button></div>`, { wide: true });
  $('#cok', sh).onclick = async e => {
    busy(e.target, true);
    try { const r = await rpc('bh_cash_add', { p: { kind, amount: parseMoney($('#ca', sh).value), category: $('#cc', sh).value, partner_name: $('#cp', sh).value, partner_type: $('#cpt', sh).value, accounting: $('#cac', sh).checked, method: $('#cm', sh).value, note: $('#cn', sh).value } }); closeModal(); toast('Đã lập ' + r.code); after(); }
    catch (er) { $('#cerr', sh).textContent = er.message; busy(e.target, false); }
  };
}
