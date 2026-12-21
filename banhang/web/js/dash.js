// Tổng quan (kiểu KiotViet) + Sổ quỹ
import { S, sb, ok, rpc, $, $$, esc, money, qtyF, parseMoney, can, METHODS, nameOf, toast, fail, openModal, closeModal, modalHead, confirmBox, dt, shortD, barChart, exportXlsx, busy, badge, icon, listPage, kvGrid, TIME_FILTER, startOf, endOf, short } from './core.js';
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
export async function pageCash(m) {
  if (!can('quy')) return noPerm(m);
  let open = 0;
  listPage(m, {
    title: 'Sổ quỹ', state: QV, placeholder: 'Theo mã phiếu, nội dung, người nộp/nhận',
    filters: [{ k: 'method', t: 'Quỹ tiền', type: 'radio', def: '', options: [['', 'Tổng quỹ'], ...Object.entries(METHODS).map(([k, l]) => [k, 'Quỹ ' + l.toLowerCase()])] }, { ...TIME_FILTER, def: 'month' },
      { k: 'kind', t: 'Loại chứng từ', type: 'checks', def: ['thu', 'chi'], server: false, options: [['thu', 'Phiếu thu'], ['chi', 'Phiếu chi']] },
      { k: 'st', t: 'Trạng thái', type: 'checks', def: ['done'], server: false, options: [['done', 'Đã thanh toán'], ['cancelled', 'Đã hủy']] },
      { k: 'pt', t: 'Đối tượng nộp/nhận', type: 'select', def: '', server: false, options: [['', 'Tất cả'], ['kh', 'Khách hàng'], ['ncc', 'Nhà cung cấp'], ['nv', 'Nhân viên'], ['dtgh', 'Đối tác giao hàng'], ['khac', 'Khác']] }],
    actions: `<button class="btn pri" id="qthu">+ Lập phiếu thu</button><button class="btn pri" id="qchi">+ Lập phiếu chi</button><button class="btn" id="qx">${icon('download')} Xuất file</button>`,
    load: async st => {
      let q = sb.from('bh_cash').select('*').gte('created_at', startOf(st.from)).lt('created_at', endOf(st.to)).order('created_at', { ascending: false }).limit(5000);
      if (st.method) q = q.eq('method', st.method);
      const [rows, o] = await Promise.all([q.then(ok), rpc('bh_cash_sum', { p_before: startOf(st.from), p_method: st.method || null })]); open = o || 0; return rows;
    },
    keys: r => [r.code, r.category, r.partner_name, r.ref, r.note],
    filter: (rows, st) => rows.filter(r => st.kind.includes(r.kind) && st.st.includes(r.status) && (!st.pt || r.partner_type === st.pt)),
    top: `<div class="kpis cash" id="qsum"></div>`,
    cols: () => [{ t: 'Mã phiếu', r: r => `<b>${esc(r.code)}</b>` }, { t: 'Thời gian', r: r => dt(r.created_at) }, { t: 'Loại thu chi', r: r => esc(r.category) }, { t: 'Người nộp/nhận', r: r => esc(r.partner_name) }, { t: 'Giá trị', n: 1, r: r => `<span class="${r.status !== 'done' ? 'strike mute' : r.kind === 'thu' ? 'green' : 'red'}">${r.kind === 'thu' ? '' : '-'}${money(r.amount)}</span>` }],
    empty: 'Không có phiếu thu/chi trong thời gian này',
    after: (el, view, a) => {
      const rows = a.rows().filter(r => r.status === 'done'), thu = rows.filter(r => r.kind === 'thu').reduce((s, r) => s + r.amount, 0), chi = rows.filter(r => r.kind === 'chi').reduce((s, r) => s + r.amount, 0);
      $('#qsum', m).innerHTML = `<div class="kpi"><span>Quỹ đầu kỳ</span><b>${money(open)}</b></div><div class="kpi"><span>Tổng thu</span><b class="green">${money(thu)}</b></div><div class="kpi"><span>Tổng chi</span><b class="red">-${money(chi)}</b></div><div class="kpi main"><span>Tồn quỹ</span><b>${money(open + thu - chi)}</b></div>`;
    },
    detail: (r, box, reload) => {
      const canCancel = r.status === 'done' && (!r.auto || ['Thu nợ khách hàng', 'Trả nợ nhà cung cấp', 'Trả lương nhân viên'].includes(r.category));
      box.innerHTML = `<div class="dtitle">${r.kind === 'thu' ? 'Phiếu thu' : 'Phiếu chi'} ${esc(r.code)} ${r.status === 'done' ? badge('Đã thanh toán', 'green') : badge('Đã hủy', 'red')}</div>${kvGrid([['Mã phiếu', esc(r.code)], ['Thời gian', dt(r.created_at)], ['Loại thu chi', esc(r.category)], [r.kind === 'thu' ? 'Người nộp' : 'Người nhận', esc(r.partner_name || '—')], ['Giá trị', `<b class="${r.kind === 'thu' ? 'green' : 'red'}">${money(r.amount)}</b>`], ['Phương thức', METHODS[r.method] || ''], ['Người tạo', esc(nameOf(r.staff))], ['Chứng từ', esc(r.ref || '—')], ['Ghi chú', esc(r.note || '—')]])}
        ${r.auto && !canCancel && r.status === 'done' ? `<p class="mute small">Phiếu tạo tự động từ ${esc(r.ref)}. Muốn hủy, hãy hủy chứng từ đó.</p>` : ''}${canCancel ? '<div class="dact"><button class="btn danger ghost" id="cx">Hủy phiếu</button></div>' : ''}`;
      const x = $('#cx', box); if (x) x.onclick = async () => { if (!await confirmBox(`Hủy phiếu <b>${esc(r.code)}</b>?`, 'Hủy phiếu')) return; try { await rpc('bh_cash_cancel', { p_id: r.id }); toast('Đã hủy ' + r.code); reload(); } catch (e) { fail(e); } };
    },
    bind: (root, a) => {
      $('#qthu', root).onclick = () => cashForm('thu', a.reload);
      $('#qchi', root).onclick = () => cashForm('chi', a.reload);
      $('#qx', root).onclick = () => exportXlsx('so-quy', a.rows().map(r => ({ 'Mã phiếu': r.code, 'Thời gian': dt(r.created_at), 'Loại': r.kind === 'thu' ? 'Thu' : 'Chi', 'Loại thu chi': r.category, 'Người nộp/nhận': r.partner_name, 'Chứng từ': r.ref, 'Phương thức': METHODS[r.method], 'Giá trị': r.kind === 'thu' ? r.amount : -r.amount, 'Người tạo': nameOf(r.staff), 'Trạng thái': r.status === 'done' ? 'Đã thanh toán' : 'Đã hủy', 'Ghi chú': r.note })));
    }
  });
}
function cashForm(kind, after) {
  const sh = openModal(`${modalHead(kind === 'thu' ? 'Lập phiếu thu' : 'Lập phiếu chi')}
    <div class="fgrid"><label class="f"><span>Loại ${kind === 'thu' ? 'thu' : 'chi'}</span><input id="cc" list="ccl" placeholder="Chọn hoặc gõ"><datalist id="ccl">${CATS[kind].map(c => `<option value="${c}">`).join('')}</datalist></label>
    <label class="f"><span>Giá trị *</span><input class="money" id="ca" placeholder="0"></label>
    <label class="f"><span>${kind === 'thu' ? 'Người nộp' : 'Người nhận'}</span><input id="cp"></label>
    <label class="f"><span>Phương thức</span><select id="cm">${Object.entries(METHODS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
    <label class="f span2"><span>Ghi chú</span><input id="cn"></label></div><p class="err" id="cerr"></p>
    <div class="mfoot"><button class="btn" data-close>Bỏ qua</button><button class="btn pri" id="cok">Lưu</button></div>`, { wide: true });
  $('#cok', sh).onclick = async e => {
    busy(e.target, true);
    try { const r = await rpc('bh_cash_add', { p: { kind, amount: parseMoney($('#ca', sh).value), category: $('#cc', sh).value, partner_name: $('#cp', sh).value, method: $('#cm', sh).value, note: $('#cn', sh).value } }); closeModal(); toast('Đã lập ' + r.code); after(); }
    catch (er) { $('#cerr', sh).textContent = er.message; busy(e.target, false); }
  };
}
