// Báo cáo (bộ lọc bên trái kiểu KiotViet) + Thiết lập cửa hàng, tài khoản
import { confirmBox, moneyInputs, parseMoney, S, sb, ok, rpc, $, $$, esc, money, qtyF, can, isAdmin, ROLES, METHODS, nameOf, toast, fail, table, range, shortD, barChart, hbars, exportXlsx, busy, badge, icon, loadShop, emailOf, dt, DST, norm, printHtml, receiptHtml, imgUrl, uploadImage, branchName, loadCats, catName } from './core.js';

const RV = { sub: {}, kind: 'cuoingay', rk: 'today', from: range('today')[0], to: range('today')[1], view: 'table', staff: '', method: '', cust: '' };
const KINDS = [['cuoingay', 'Cuối ngày'], ['banhang', 'Bán hàng'], ['dathang', 'Đặt hàng'], ['hanghoa', 'Hàng hóa'], ['khachhang', 'Khách hàng'], ['nhacungcap', 'Nhà cung cấp'], ['nhanvien', 'Nhân viên'], ['kenhban', 'Kênh bán hàng'], ['taichinh', 'Tài chính'], ['loinhuan', 'Lợi nhuận'], ['tonkho', 'Tồn kho'], ['xnt', 'Xuất nhập tồn']];
let XNT = {}, DRP = {};
const MK = { khoi_tao: 'Tồn ban đầu', ban: 'Bán hàng', huy_ban: 'Hủy hóa đơn', sua_ban: 'Sửa hóa đơn', tra: 'Khách trả hàng', nhap: 'Nhập hàng', huy_nhap: 'Hủy phiếu nhập', kiem: 'Kiểm kho', tra_ncc: 'Trả hàng nhập', huy_tra_ncc: 'Hủy trả hàng nhập', xuat_huy: 'Xuất hủy', huy_xuat_huy: 'Hủy xuất hủy', xuat_noibo: 'Xuất dùng nội bộ', chuyen_di: 'Chuyển hàng đi', chuyen_den: 'Nhận hàng chuyển đến', huy_chuyen: 'Hủy chuyển hàng' };
const TIMES = [['today', 'Hôm nay'], ['yesterday', 'Hôm qua'], ['week', 'Tuần này'], ['lastweek', 'Tuần trước'], ['7d', '7 ngày qua'], ['month', 'Tháng này'], ['lastmonth', 'Tháng trước'], ['30d', '30 ngày qua'], ['quarter', 'Quý này'], ['lastquarter', 'Quý trước'], ['year', 'Năm nay'], ['lastyear', 'Năm trước'], ['custom', 'Tùy chỉnh']];
const sumBy = (l, f) => l.reduce((s, r) => s + (+f(r) || 0), 0);

export async function pageReport(m, qs) {
  if (!can('baocao')) { m.innerHTML = `<div class="page"><div class="card center-t"><h2>Bạn chưa có quyền xem báo cáo</h2></div></div>`; return; }
  if (qs && qs.get('t')) RV.kind = qs.get('t');
  const kinds = KINDS.filter(k => k[0] !== 'loinhuan' || can('gia_von'));
  try { await loadCats(); } catch (e) { /* bỏ qua */ }
  m.innerHTML = `<div class="lp"><aside class="lside"><div class="lsh"><h1 id="rh">Báo cáo</h1><button class="x lfclose">×</button></div><div class="fcard">
      <div class="fsec"><div class="fh"><h3>Kiểu hiển thị</h3></div><div class="pills" id="rview"><button class="pill${RV.view === 'table' ? ' on' : ''}" data-v="table">Báo cáo</button><button class="pill${RV.view === 'chart' ? ' on' : ''}" data-v="chart">Biểu đồ</button></div></div>
      <div class="fsec"><div class="fh"><h3>Loại báo cáo</h3></div><select id="rkind">${kinds.map(([k, l]) => `<option value="${k}"${RV.kind === k ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="fsec" id="rsubsec" hidden><div class="fh"><h3>Mối quan tâm</h3></div><div class="pills wrap" id="rsub"></div></div>
      ${S.multi ? `<div class="fsec"><div class="fh"><h3>Chi nhánh</h3></div><select id="rbr"><option value="">Tất cả chi nhánh</option>${S.branches.map(b => `<option value="${b.id}"${S.rb === b.id ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}</select></div>` : ''}
      <div class="fsec"><div class="fh"><h3>Thời gian</h3></div><select id="rtime">${TIMES.map(([k, l]) => `<option value="${k}"${RV.rk === k ? ' selected' : ''}>${l}</option>`).join('')}</select><div class="fcus"${RV.rk === 'custom' ? '' : ' hidden'}><input type="date" class="ffrom" value="${RV.from}"><input type="date" class="fto" value="${RV.to}"></div></div>
      <div class="fsec"><div class="fh"><h3>Khách hàng</h3></div><input id="rcust" placeholder="Theo tên khách hàng" value="${esc(RV.cust)}"></div>
      <div class="fsec"><div class="fh"><h3>Nhân viên</h3></div><select id="rstaff"><option value="">Chọn nhân viên</option>${S.staff.map(x => `<option value="${x.username}"${RV.staff === x.username ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
      <div class="fsec"><div class="fh"><h3>Phương thức thanh toán</h3></div><select id="rmethod"><option value="">Chọn phương thức thanh toán</option>${Object.entries(METHODS).map(([k, l]) => `<option value="${k}"${RV.method === k ? ' selected' : ''}>${l}</option>`).join('')}</select></div></div></aside>
    <div class="lov"></div><section class="lmain"><div class="ltool"><button class="btn ol lfbtn">${icon('filter')} Lọc</button><span class="grow"></span><div class="pact"><button class="btn ol" id="rp80" title="In báo cáo cuối ngày khổ giấy in hóa đơn">${icon('print')} In khổ 80mm</button><button class="btn ol" id="rprint">${icon('print')} In</button><button class="btn ol" id="rx">${icon('download')} Xuất file</button></div></div>
      <div class="rviewer"><div class="rpage" id="rpage"><div class="rmeta" id="rmeta"></div><h2 class="rtitle" id="rtitle"></h2><div class="rperiod" id="rperiod"></div><div id="rbody"><div class="center"><div class="spin"></div></div></div></div></div></section></div>`;
  const lp = $('.lp', m);
  $('.lfbtn', m).onclick = () => lp.classList.add('fopen'); $('.lfclose', m).onclick = () => lp.classList.remove('fopen'); $('.lov', m).onclick = () => lp.classList.remove('fopen');
  $$('#rview .pill', m).forEach(b => b.onclick = () => { RV.view = b.dataset.v; $$('#rview .pill', m).forEach(x => x.classList.toggle('on', x === b)); draw(); });
  $('#rkind', m).onchange = e => { RV.kind = e.target.value; draw(); };
  const rbr = $('#rbr', m); if (rbr) rbr.onchange = e => { S.rb = e.target.value ? +e.target.value : null; load(); };
  $('#rtime', m).onchange = e => { RV.rk = e.target.value; $('.fcus', m).hidden = RV.rk !== 'custom'; if (RV.rk !== 'custom') { [RV.from, RV.to] = range(RV.rk); load(); } };
  $$('.ffrom,.fto', m).forEach(i => i.onchange = () => { RV.from = $('.ffrom', m).value || RV.from; RV.to = $('.fto', m).value || RV.to; if (RV.from > RV.to) [RV.from, RV.to] = [RV.to, RV.from]; load(); });
  $('#rcust', m).oninput = e => { RV.cust = e.target.value; draw(); };
  $('#rstaff', m).onchange = e => { RV.staff = e.target.value; draw(); };
  $('#rmethod', m).onchange = e => { RV.method = e.target.value; draw(); };
  let R, R2, CASH = [], TXS = [], X = [];
  $('#rx', m).onclick = () => X.length ? exportXlsx('bao-cao-' + RV.kind + '-' + RV.from + '_' + RV.to, X) : toast('Không có dữ liệu để xuất', true);
  $('#rprint', m).onclick = () => printHtml($('#rpage', m).innerHTML, { size: 'A4' });
  // Báo cáo cuối ngày khổ 80mm (như KiotViet): Bán hàng – Thu chi – Hàng hóa – Tổng hợp
  $('#rp80', m).onclick = () => {
    if (!R) return;
    const tx = TXS.filter(t => (!RV.staff || t.staff === RV.staff) && (!RV.method || t.method === RV.method)), ban = tx.filter(t => t.k === 'ban'), tra = tx.filter(t => t.k === 'tra');
    const cash = CASH.filter(c => !RV.staff || c.staff === RV.staff), mk = Object.keys(METHODS);
    const row = (k, v, b) => `<tr${b ? ' class="b"' : ''}><td>${k}</td><td class="r">${v}</td></tr>`;
    const per = RV.from === RV.to ? RV.from.split('-').reverse().join('/') : `${RV.from.split('-').reverse().join('/')} – ${RV.to.split('-').reverse().join('/')}`;
    const thu = k => sumBy(cash.filter(c => c.kind === 'thu' && c.method === k), c => c.amount), chi = k => sumBy(cash.filter(c => c.kind === 'chi' && c.method === k), c => c.amount);
    const rev = sumBy(ban, t => t.rev), ret = -sumBy(tra, t => t.rev), other = sumBy(ban, t => t.other), paid = sumBy(ban, t => t.paid), need = sumBy(ban, t => t.total);
    const html = `<h1>${esc(S.shop.name || '')}</h1><div class="c b big">BÁO CÁO CUỐI NGÀY</div><div class="c s">${per}${S.multi ? ' · ' + esc(S.rb ? branchName(S.rb) : 'Tất cả chi nhánh') : ''}</div>
      <div class="c s">Nhân viên: ${RV.staff ? esc(nameOf(RV.staff)) : 'Tất cả'} · In lúc ${new Date().toLocaleString('vi-VN')}</div><div class="line"></div>
      <div class="b">BÁN HÀNG</div><table>${row('Số hóa đơn', ban.length)}${row('Doanh thu', money(rev))}${other ? row('Thu khác', money(other)) : ''}${row('Trả hàng (' + tra.length + ' phiếu)', money(Math.abs(ret)))}${row('Doanh thu thuần', money(rev - Math.abs(ret)), 1)}${row('Khách cần trả', money(need))}${row('Khách đã trả', money(paid))}${need > paid ? row('Bán nợ', money(need - paid)) : ''}</table>
      <div class="line"></div><div class="b">THU CHI THEO PHƯƠNG THỨC</div><table><tr><th>PT</th><th class="r">Thu</th><th class="r">Chi</th></tr>${mk.filter(k => thu(k) || chi(k)).map(k => `<tr><td>${METHODS[k]}</td><td class="r">${money(thu(k))}</td><td class="r">${money(chi(k))}</td></tr>`).join('') || '<tr><td colspan="3">Không có phiếu thu chi</td></tr>'}</table>
      ${cash.length ? `<table>${row('Tiền mặt thu − chi', money(thu('tien_mat') - chi('tien_mat')), 1)}</table>` : ''}
      <div class="line"></div><div class="b">HÀNG HÓA BÁN RA${RV.staff ? ' (tất cả nhân viên)' : ''}</div><table><tr><th>Hàng</th><th class="r">SL</th><th class="r">Doanh thu</th></tr>${(R.byProduct || []).map(x => `<tr><td>${esc(x.name)}</td><td class="r">${qtyF(x.qty)}</td><td class="r">${money(x.rev)}</td></tr>`).join('') || '<tr><td colspan="3">Chưa bán hàng</td></tr>'}</table>
      <div class="line"></div><div class="b">TỔNG HỢP</div><table>${row('Tổng thu', money(sumBy(cash.filter(c => c.kind === 'thu'), c => c.amount)))}${row('Tổng chi', money(sumBy(cash.filter(c => c.kind === 'chi'), c => c.amount)))}${row('Thu − chi', money(sumBy(cash, c => c.kind === 'thu' ? c.amount : -c.amount)), 1)}</table>
      <div class="line"></div><table><tr><td class="c">Người lập</td><td class="c">Người nhận</td></tr><tr><td class="c s" style="padding-top:28px">${esc(S.me.name)}</td><td></td></tr></table>`;
    printHtml(html, { size: S.shop.paper || '80mm' });
  };
  async function load() {
    $('#rbody').innerHTML = '<div class="center"><div class="spin"></div></div>';
    try {
      DRP = {};
      [R, R2, TXS, CASH] = await Promise.all([rpc('bh_report', { p_from: RV.from, p_to: RV.to }), rpc('bh_report2', { p_from: RV.from, p_to: RV.to }), rpc('bh_report_tx', { p_from: RV.from, p_to: RV.to }),
        can('quy') ? (S.multi && S.rb ? sb.from('bh_cash').select('*').eq('branch_id', S.rb) : sb.from('bh_cash').select('*')).eq('status', 'done').gte('created_at', new Date(RV.from + 'T00:00:00').toISOString()).lt('created_at', new Date(new Date(RV.to + 'T00:00:00').getTime() + 864e5).toISOString()).order('created_at').limit(5000).then(ok) : []]);
      draw();
    } catch (e) { $('#rbody').innerHTML = `<p class="err">${esc(e.message)}</p>`; }
  }
  function draw() {
    if (!R) return;
    const s = R.sum, gv = R.gv, period = RV.from === RV.to ? RV.from.split('-').reverse().join('/') : `${RV.from.split('-').reverse().join('/')} – ${RV.to.split('-').reverse().join('/')}`;
    const kl = esc((KINDS.find(k => k[0] === RV.kind) || [])[1]);
    $('#rh').textContent = 'Báo cáo ' + kl.toLowerCase(); $('#rtitle').textContent = 'Báo cáo ' + kl.toLowerCase();
    $('#rmeta').innerHTML = `<span>Ngày lập: ${new Date().toLocaleString('vi-VN')}</span><span>${esc(S.shop.name || '')}${S.multi ? ' – ' + esc(S.rb ? branchName(S.rb) : 'Tất cả chi nhánh') : ''}</span>`; $('#rperiod').textContent = (RV.from === RV.to ? 'Ngày ' : 'Từ ngày ') + period.replace(' – ', ' đến ngày ');
    const chart = RV.view === 'chart';
    let html = '', after = null; X = [];
    const card = (t, body) => `<div class="card"><h2 class="cap">${t}</h2>${body}</div>`;
    // "Mối quan tâm" giống KiotViet: mỗi loại báo cáo có nhiều góc nhìn
    const SUBS = { khachhang: [['ban', 'Bán hàng'], ['congno', 'Công nợ']], nhacungcap: [['nhap', 'Nhập hàng'], ['congno', 'Công nợ']], nhanvien: [['ban', 'Bán hàng'], ...(gv ? [['loinhuan', 'Lợi nhuận']] : [])], hanghoa: [['ban', 'Bán hàng'], ['nhom', 'Theo nhóm hàng']] };
    const subs = SUBS[RV.kind], sub = subs ? (subs.some(x => x[0] === RV.sub[RV.kind]) ? RV.sub[RV.kind] : subs[0][0]) : null;
    const ss = $('#rsubsec'); ss.hidden = !subs;
    if (subs) { $('#rsub').innerHTML = subs.map(([k, l]) => `<button class="pill${sub === k ? ' on' : ''}" data-s="${k}">${l}</button>`).join(''); $$('#rsub .pill').forEach(b => b.onclick = () => { RV.sub[RV.kind] = b.dataset.s; draw(); }); }
    if (subs && sub !== subs[0][0]) { const t = 'Báo cáo ' + kl.toLowerCase() + ' – ' + subs.find(x => x[0] === sub)[1].toLowerCase(); $('#rtitle').textContent = t; }
    const fc = r => !RV.cust || norm((r.name || r.who || '') + ' ' + (r.code || '') + ' ' + (r.phone || '')).includes(norm(RV.cust));
    if (sub === 'congno') {
      const type = RV.kind === 'khachhang' ? 'kh' : 'ncc', key = type + '|' + RV.from + '|' + RV.to;
      if (DRP.key !== key) {
        html = '<div class="center"><div class="spin"></div></div>';
        after = () => rpc('bh_debt_report', { p_type: type, p_from: RV.from, p_to: RV.to }).then(r => { DRP = { key, rows: r || [] }; draw(); }).catch(e => { $('#rbody').innerHTML = `<p class="err">${esc(e.message)}</p>`; });
      } else {
        const rows = DRP.rows.filter(fc), isK = type === 'kh', T = f => sumBy(rows, f);
        html = `<div class="kpis"><div class="kpi"><span>Nợ đầu kỳ</span><b>${money(T(r => r.open))}</b></div><div class="kpi"><span>${isK ? 'Ghi nợ (bán chưa thu)' : 'Ghi nợ (nhập chưa trả)'}</span><b class="red">${money(T(r => r.inc))}</b></div><div class="kpi"><span>${isK ? 'Ghi có (đã thu, trả hàng)' : 'Ghi có (đã trả, trả hàng)'}</span><b class="green">${money(T(r => r.dec))}</b></div><div class="kpi main"><span>Nợ cuối kỳ</span><b>${money(T(r => r.close))}</b></div></div>`
          + `<div class="card flush">${table(rows, [{ t: isK ? 'Mã khách hàng' : 'Mã NCC', r: r => esc(r.code) }, { t: isK ? 'Tên khách hàng' : 'Tên nhà cung cấp', r: r => esc(r.name) }, { t: 'Điện thoại', r: r => esc(r.phone || '') }, { t: 'Nợ đầu kỳ', n: 1, r: r => money(r.open) }, { t: 'Ghi nợ', n: 1, r: r => r.inc ? `<span class="red">${money(r.inc)}</span>` : '' }, { t: 'Ghi có', n: 1, r: r => r.dec ? `<span class="green">${money(r.dec)}</span>` : '' }, { t: 'Nợ cuối kỳ', n: 1, r: r => `<b>${money(r.close)}</b>` }],
            { empty: 'Không có công nợ trong kỳ', limit: 3000, foot: [`${rows.length} ${isK ? 'khách hàng' : 'nhà cung cấp'}`, '', '', money(T(r => r.open)), money(T(r => r.inc)), money(T(r => r.dec)), money(T(r => r.close))] }).html}</div>
            <p class="mute small">Ghi nợ: chứng từ làm tăng nợ trong kỳ. Ghi có: chứng từ làm giảm nợ (thanh toán, trả hàng, điều chỉnh giảm).</p>`;
        X = rows.map(r => ({ 'Mã': r.code, 'Tên': r.name, 'Điện thoại': r.phone || '', 'Nợ đầu kỳ': r.open, 'Ghi nợ': r.inc, 'Ghi có': r.dec, 'Nợ cuối kỳ': r.close }));
      }
    } else if (RV.kind === 'nhanvien' && sub === 'loinhuan') {
      const by = {}; TXS.filter(t => (!RV.staff || t.staff === RV.staff) && (!RV.method || t.method === RV.method)).forEach(t => { const k = t.staff || ''; const o = by[k] || (by[k] = { staff: k, cnt: 0, ret: 0, rev: 0, cost: 0 }); if (t.k === 'ban') o.cnt++; else o.ret++; o.rev += +t.rev || 0; o.cost += +t.cost || 0; });
      const rows = Object.values(by).sort((a, b) => (b.rev - b.cost) - (a.rev - a.cost)), T = f => sumBy(rows, f);
      html = chart ? hbars(rows.map(x => ({ l: nameOf(x.staff) || '—', v: x.rev - x.cost, sub: 'Doanh thu ' + money(x.rev) })))
        : `<div class="card flush">${table(rows, [{ t: 'Nhân viên', r: x => esc(nameOf(x.staff) || '—') }, { t: 'Số hóa đơn', n: 1, r: x => x.cnt }, { t: 'Số phiếu trả', n: 1, r: x => x.ret || '' }, { t: 'Doanh thu thuần', n: 1, r: x => money(x.rev) }, { t: 'Giá vốn', n: 1, r: x => money(x.cost) }, { t: 'Lợi nhuận gộp', n: 1, r: x => `<b class="${x.rev - x.cost < 0 ? 'red' : 'green'}">${money(x.rev - x.cost)}</b>` }, { t: 'Tỷ suất', n: 1, r: x => x.rev ? Math.round((x.rev - x.cost) / x.rev * 100) + '%' : '' }],
          { empty: 'Báo cáo không có dữ liệu', foot: ['Tổng', T(x => x.cnt), T(x => x.ret) || '', money(T(x => x.rev)), money(T(x => x.cost)), money(T(x => x.rev - x.cost)), ''] }).html}</div>`;
      X = rows.map(x => ({ 'Nhân viên': nameOf(x.staff), 'Số hóa đơn': x.cnt, 'Số phiếu trả': x.ret, 'Doanh thu thuần': x.rev, 'Giá vốn': x.cost, 'Lợi nhuận gộp': x.rev - x.cost }));
    } else if (RV.kind === 'hanghoa' && sub === 'nhom') {
      const pc = {}; S.products.forEach(p => { pc[p.code] = p.category_id; });
      const by = {}; R.byProduct.filter(fc).forEach(x => { const c = pc[x.code] || 0; const o = by[c] || (by[c] = { c, n: 0, qty: 0, rev: 0, cost: 0 }); o.n++; o.qty += +x.qty || 0; o.rev += +x.rev || 0; o.cost += +x.cost || 0; });
      const rows = Object.values(by).sort((a, b) => b.rev - a.rev), T = f => sumBy(rows, f), cn = x => x.c ? catName(x.c) || 'Nhóm đã xóa' : 'Chưa phân nhóm';
      html = chart ? hbars(rows.map(x => ({ l: cn(x), v: x.rev, sub: x.n + ' mặt hàng' })))
        : `<div class="card flush">${table(rows, [{ t: 'Nhóm hàng', r: x => esc(cn(x)) }, { t: 'Số mặt hàng bán', n: 1, r: x => x.n }, { t: 'SL bán', n: 1, r: x => qtyF(x.qty) }, { t: 'Doanh thu', n: 1, r: x => `<b>${money(x.rev)}</b>` }, { t: 'Tỷ trọng', n: 1, r: x => T(y => y.rev) ? Math.round(x.rev / T(y => y.rev) * 100) + '%' : '' }, ...(gv ? [{ t: 'Giá vốn', n: 1, r: x => money(x.cost) }, { t: 'Lợi nhuận', n: 1, r: x => money(x.rev - x.cost) }] : [])],
          { empty: 'Chưa bán hàng', foot: ['Tổng', T(x => x.n), qtyF(T(x => x.qty)), money(T(x => x.rev)), '100%', ...(gv ? [money(T(x => x.cost)), money(T(x => x.rev - x.cost))] : [])] }).html}</div>`;
      X = rows.map(x => ({ 'Nhóm hàng': cn(x), 'Số mặt hàng bán': x.n, 'SL bán': x.qty, 'Doanh thu': x.rev, ...(gv ? { 'Giá vốn': x.cost, 'Lợi nhuận': x.rev - x.cost } : {}) }));
    } else if (RV.kind === 'cuoingay') {
      const tx = TXS.filter(t => (!RV.staff || t.staff === RV.staff) && (!RV.method || t.method === RV.method) && (!RV.cust || norm(t.who).includes(norm(RV.cust))));
      const byM = Object.keys(METHODS).map(k => ({ k, thu: sumBy(CASH.filter(c => c.method === k && c.kind === 'thu'), c => c.amount), chi: sumBy(CASH.filter(c => c.method === k && c.kind === 'chi'), c => c.amount) })).filter(x => x.thu || x.chi);
      html = (chart ? `<div id="rchart"></div>` : table(tx, [{ t: 'Mã giao dịch', r: t => `<b>${esc(t.code)}</b>` }, { t: 'Thời gian', r: t => dt(t.t) }, { t: 'Khách hàng', r: t => esc(t.who) }, { t: 'SL', n: 1, r: t => qtyF(t.qty) }, { t: 'Doanh thu', n: 1, r: t => money(t.rev) }, { t: 'Thu khác', n: 1, r: t => money(t.other) }, { t: 'Phí trả hàng', n: 1, r: () => '0' }, { t: 'Thực thu', n: 1, r: t => `<b>${money(t.paid)}</b>` }],
          { empty: 'Báo cáo không có dữ liệu', limit: 2000, foot: [`${tx.length} giao dịch`, '', '', qtyF(sumBy(tx, t => t.qty)), money(sumBy(tx, t => t.rev)), money(sumBy(tx, t => t.other)), '0', money(sumBy(tx, t => t.paid))] }).html)
        + (can('quy') && byM.length ? `<h3>Thu chi theo phương thức</h3>${table(byM, [{ t: 'Phương thức', r: x => METHODS[x.k] }, { t: 'Tổng thu', n: 1, r: x => money(x.thu) }, { t: 'Tổng chi', n: 1, r: x => money(x.chi) }, { t: 'Thu − chi', n: 1, r: x => `<b>${money(x.thu - x.chi)}</b>` }]).html}` : '')
        + `<h3>Hàng hóa bán ra</h3>${table(R.byProduct, [{ t: 'Mã hàng', r: x => esc(x.code || '') }, { t: 'Tên hàng', r: x => esc(x.name) }, { t: 'SL', n: 1, r: x => qtyF(x.qty) }, { t: 'Doanh thu', n: 1, r: x => money(x.rev) }], { empty: 'Báo cáo không có dữ liệu' }).html}`;
      X = tx.map(t => ({ 'Mã giao dịch': t.code, 'Thời gian': dt(t.t), 'Khách hàng': t.who, 'Nhân viên': nameOf(t.staff), 'SL': +t.qty, 'Doanh thu': t.rev, 'Thu khác': t.other, 'Thực thu': t.paid }));
      if (chart) after = () => { const h = {}; tx.forEach(t => { const k = new Date(t.t).getHours(); h[k] = (h[k] || 0) + t.rev; }); barChart($('#rchart'), Array.from({ length: 18 }, (_, i) => ({ l: (i + 6) + 'h', full: (i + 6) + ':00', v: h[i + 6] || 0 }))); };
    } else if (RV.kind === 'banhang') {
      html = `<div class="kpis"><div class="kpi main"><span>Doanh thu thuần</span><b>${money(s.net)}</b></div><div class="kpi"><span>Số hóa đơn</span><b>${s.count}</b></div><div class="kpi"><span>Giá trị TB / hóa đơn</span><b>${money(s.revenue / Math.max(1, s.count))}</b></div><div class="kpi"><span>Trả hàng</span><b>${money(s.returns)}</b></div><div class="kpi"><span>Khách còn nợ</span><b class="red">${money(s.debt)}</b></div></div>
        <div id="rchart"></div>`
        + (chart ? '' : `<div class="card flush">${table(R.byDay, [{ t: 'Ngày', r: x => x.d.split('-').reverse().join('/') }, { t: 'Số hóa đơn', n: 1, r: x => x.cnt }, { t: 'Doanh thu', n: 1, r: x => money(x.rev) }, { t: 'Giá trị trả', n: 1, r: x => money(x.ret) }, { t: 'Doanh thu thuần', n: 1, r: x => `<b>${money(x.rev - x.ret)}</b>` }], { foot: ['Tổng', s.count, money(s.revenue), money(s.returns), money(s.net)], limit: 400 }).html}</div>`);
      X = R.byDay.map(x => ({ 'Ngày': x.d, 'Số hóa đơn': x.cnt, 'Doanh thu': x.rev, 'Trả hàng': x.ret, 'Doanh thu thuần': x.rev - x.ret }));
      after = () => barChart($('#rchart'), R.byDay.map(x => ({ l: shortD(x.d), full: 'Ngày ' + shortD(x.d), v: x.rev - x.ret, sub: x.cnt + ' hóa đơn' })));
    } else if (RV.kind === 'loinhuan') {
      const other = otherCost(R), p = s.net - s.cost;
      html = `<div class="kpis"><div class="kpi"><span>Doanh thu thuần</span><b>${money(s.net)}</b></div><div class="kpi"><span>Giá vốn hàng bán</span><b>${money(s.cost)}</b></div><div class="kpi main"><span>Lợi nhuận gộp</span><b>${money(p)}</b><small>${s.net ? Math.round(p / s.net * 100) + '% doanh thu' : ''}</small></div><div class="kpi"><span>Xuất hủy hàng</span><b>${money(R2.writeoff)}</b></div><div class="kpi"><span>Chi phí khác</span><b>${money(other)}</b><small>từ sổ quỹ</small></div><div class="kpi"><span>Lợi nhuận thuần</span><b class="${p - other - R2.writeoff < 0 ? 'red' : 'green'}">${money(p - other - R2.writeoff)}</b><small>ước tính</small></div></div>`
        + `<div class="pills mt" id="lnv"><button class="pill${RV.lnv !== 'day' ? ' on' : ''}" data-v="don">Lợi nhuận từng đơn</button><button class="pill${RV.lnv === 'day' ? ' on' : ''}" data-v="day">Theo ngày</button></div>`
        + (RV.lnv === 'day'
          ? `<div class="card flush">${table(R.byDay.filter(x => x.rev || x.ret), [{ t: 'Ngày', r: x => x.d.split('-').reverse().join('/') }, { t: 'Doanh thu thuần', n: 1, r: x => money(x.rev - x.ret) }, { t: 'Giá vốn', n: 1, r: x => money(x.cost) }, { t: 'Lợi nhuận gộp', n: 1, r: x => `<b>${money(x.rev - x.ret - x.cost)}</b>` }, { t: 'Tỷ suất', n: 1, r: x => x.rev - x.ret ? Math.round((x.rev - x.ret - x.cost) / (x.rev - x.ret) * 100) + '%' : '' }], { empty: 'Chưa có doanh thu trong kỳ' }).html}</div>`
          : (() => {
            const L = TXS.filter(t => (!RV.staff || t.staff === RV.staff) && (!RV.method || t.method === RV.method) && (!RV.cust || norm(t.who).includes(norm(RV.cust)))).slice().reverse();
            const pf = t => (t.rev || 0) - (t.cost || 0);
            return `<div class="card flush">${table(L, [{ t: 'Mã chứng từ', r: t => `<b>${esc(t.code)}</b>${t.k === 'tra' ? ' <span class="bdg amber">Trả hàng</span>' : ''}` }, { t: 'Thời gian', r: t => dt(t.t) }, { t: 'Khách hàng', r: t => esc(t.who || 'Khách lẻ') }, { t: 'Người bán', r: t => esc(nameOf(t.staff)) },
              { t: 'Doanh thu thuần', n: 1, r: t => money(t.rev) }, { t: 'Giá vốn', n: 1, r: t => money(t.cost || 0) }, { t: 'Lợi nhuận', n: 1, r: t => `<b class="${pf(t) < 0 ? 'red' : 'green'}">${money(pf(t))}</b>` }, { t: 'Tỷ suất', n: 1, r: t => t.rev ? Math.round(pf(t) / t.rev * 100) + '%' : '' }],
              { empty: 'Chưa có hóa đơn trong kỳ', foot: ['Tổng', `${L.filter(t => t.k === 'ban').length} hóa đơn`, '', '', money(sumBy(L, t => t.rev)), money(sumBy(L, t => t.cost || 0)), money(sumBy(L, pf)), ''] }).html}</div><p class="mute small">Doanh thu thuần từng đơn = tiền hàng sau giảm giá (chưa gồm phí giao hàng); phiếu trả hàng ghi âm.</p>`;
          })());
      X = RV.lnv === 'day' ? R.byDay.map(x => ({ 'Ngày': x.d, 'Doanh thu thuần': x.rev - x.ret, 'Giá vốn': x.cost, 'Lợi nhuận gộp': x.rev - x.ret - x.cost }))
        : TXS.slice().reverse().map(t => ({ 'Mã chứng từ': t.code, 'Loại': t.k === 'tra' ? 'Trả hàng' : 'Bán hàng', 'Thời gian': dt(t.t), 'Khách hàng': t.who, 'Doanh thu thuần': t.rev, 'Giá vốn': t.cost || 0, 'Lợi nhuận': (t.rev || 0) - (t.cost || 0) }));
    } else if (RV.kind === 'hanghoa') {
      const rows = R.byProduct;
      html = chart ? hbars(rows.slice(0, 20).map(x => ({ l: x.name, v: x.rev, sub: 'SL ' + qtyF(x.qty) }))) : `<div class="card flush">${table(rows, [{ t: 'Mã hàng', r: x => esc(x.code || '') }, { t: 'Tên hàng', r: x => esc(x.name) }, { t: 'SL bán', n: 1, r: x => qtyF(x.qty) + ' ' + esc(x.unit || '') }, { t: 'Doanh thu', n: 1, r: x => money(x.rev) }, ...(gv ? [{ t: 'Giá vốn', n: 1, r: x => money(x.cost) }, { t: 'Lợi nhuận', n: 1, r: x => `<b>${money(x.rev - x.cost)}</b>` }, { t: 'Tỷ suất', n: 1, r: x => x.rev ? Math.round((x.rev - x.cost) / x.rev * 100) + '%' : '' }] : [])],
        { empty: 'Chưa bán hàng', foot: ['', `${rows.length} mặt hàng`, qtyF(sumBy(rows, x => x.qty)), money(sumBy(rows, x => x.rev)), ...(gv ? [money(sumBy(rows, x => x.cost)), money(sumBy(rows, x => x.rev - x.cost)), ''] : [])] }).html}</div><p class="mute small">Doanh thu theo hàng chưa trừ giảm giá trên toàn hóa đơn.</p>`;
      X = rows.map(x => ({ 'Mã hàng': x.code, 'Tên hàng': x.name, 'Đơn vị': x.unit, 'SL bán': +x.qty, 'Doanh thu': x.rev, ...(gv ? { 'Giá vốn': x.cost, 'Lợi nhuận': x.rev - x.cost } : {}) }));
    } else if (RV.kind === 'khachhang') {
      const rows = R.byCustomer;
      html = chart ? hbars(rows.slice(0, 20).map(x => ({ l: x.name, v: x.rev }))) : `<div class="card flush">${table(rows, [{ t: 'Khách hàng', r: x => esc(x.name) }, { t: 'Số lần mua', n: 1, r: x => x.cnt }, { t: 'Doanh thu', n: 1, r: x => `<b>${money(x.rev)}</b>` }, { t: 'Nợ phát sinh', n: 1, r: x => money(x.debt) }], { empty: 'Chưa có khách quen mua trong kỳ', foot: ['Tổng', sumBy(rows, x => x.cnt), money(sumBy(rows, x => x.rev)), money(sumBy(rows, x => x.debt))] }).html}</div><p class="mute small">Top 50 khách mua nhiều nhất (không tính khách lẻ).</p>`;
      X = rows.map(x => ({ 'Khách hàng': x.name, 'Số lần mua': x.cnt, 'Doanh thu': x.rev, 'Nợ phát sinh': x.debt }));
    } else if (RV.kind === 'nhacungcap') {
      const rows = R2.bySupplier;
      html = `<div class="kpis"><div class="kpi main"><span>Tổng tiền nhập hàng</span><b>${money(R.purchases)}</b></div><div class="kpi"><span>Trả hàng nhập</span><b>${money(R2.supReturns)}</b></div></div><div class="card flush">${table(rows, [{ t: 'Nhà cung cấp', r: x => esc(x.name) }, { t: 'Số phiếu nhập', n: 1, r: x => x.cnt }, { t: 'Giá trị nhập', n: 1, r: x => `<b>${money(x.total)}</b>` }, { t: 'Nợ phát sinh', n: 1, r: x => money(x.debt) }], { empty: 'Chưa nhập hàng trong kỳ' }).html}</div>`;
      X = rows.map(x => ({ 'Nhà cung cấp': x.name, 'Số phiếu nhập': x.cnt, 'Giá trị nhập': x.total, 'Nợ phát sinh': x.debt }));
    } else if (RV.kind === 'nhanvien') {
      const rows = R.byStaff;
      html = chart ? hbars(rows.map(x => ({ l: x.name, v: x.rev, sub: x.cnt + ' hóa đơn' }))) : `<div class="card flush">${table(rows, [{ t: 'Nhân viên', r: x => esc(x.name) }, { t: 'Số hóa đơn', n: 1, r: x => x.cnt }, { t: 'Doanh thu', n: 1, r: x => `<b>${money(x.rev)}</b>` }, { t: 'TB / hóa đơn', n: 1, r: x => money(x.rev / Math.max(1, x.cnt)) }, { t: 'Tỷ trọng', n: 1, r: x => s.revenue ? Math.round(x.rev / s.revenue * 100) + '%' : '' }], { empty: 'Chưa bán hàng trong kỳ' }).html}</div>`;
      X = rows.map(x => ({ 'Nhân viên': x.name, 'Số hóa đơn': x.cnt, 'Doanh thu': x.rev }));
    } else if (RV.kind === 'kenhban') {
      const off = TXS.filter(t => t.k === 'ban');
      html = table([{ n: 'Bán tại cửa hàng', c: off.length, v: sumBy(off, t => t.rev) }, { n: 'Website (đơn online đã thành hóa đơn)', c: R2.orders.done, v: null }], [{ t: 'Kênh bán', k: 'n' }, { t: 'Số giao dịch', n: 1, r: x => x.c }, { t: 'Doanh thu', n: 1, r: x => x.v == null ? '—' : money(x.v) }]).html + '<p class="mute small">Đơn đặt trên website khi chuyển thành hóa đơn được tính vào doanh thu bán hàng.</p>';
    } else if (RV.kind === 'dathang') {
      const o = R2.orders;
      html = `<div class="kpis"><div class="kpi"><span>Phiếu đặt hàng trong kỳ</span><b>${o.count}</b><small>${o.done} đã thành hóa đơn</small></div><div class="kpi"><span>Giá trị đặt hàng</span><b>${money(o.value)}</b></div><div class="kpi"><span>Đang chờ xử lý</span><b class="amber">${o.open}</b></div></div>`
        + card('Vận đơn theo trạng thái', table(R2.delivery, [{ t: 'Trạng thái', r: x => badge(...(DST[x.st] || [x.st || '—', ''])) }, { t: 'Số vận đơn', n: 1, r: x => x.cnt }, { t: 'Giá trị', n: 1, r: x => money(x.total) }, { t: 'Thu hộ chưa nhận', n: 1, r: x => money(x.cod) }], { empty: 'Chưa có vận đơn' }).html)
        + card('Theo đối tác giao hàng', table(R2.byShipper, [{ t: 'Đối tác', r: x => esc(x.name) }, { t: 'Số vận đơn', n: 1, r: x => x.cnt }, { t: 'Phí giao hàng', n: 1, r: x => money(x.fee) }, { t: 'Thu hộ chưa nhận', n: 1, r: x => money(x.cod) }], { empty: 'Chưa có vận đơn' }).html);
      X = R2.byShipper.map(x => ({ 'Đối tác': x.name, 'Số vận đơn': x.cnt, 'Phí giao': x.fee, 'Thu hộ chưa nhận': x.cod }));
    } else if (RV.kind === 'taichinh') {
      const cat = R.cashCat || [], other = otherCost(R);
      html = `<div class="kpis">${R.byMethod.map(x => `<div class="kpi"><span>${METHODS[x.method] || x.method}</span><b>${money(x.thu - x.chi)}</b><small>Thu ${money(x.thu)} · Chi ${money(x.chi)}</small></div>`).join('')}<div class="kpi"><span>Chi phí hoạt động</span><b class="red">${money(other)}</b></div></div>`
        + card('Kết quả hoạt động kinh doanh', `<div class="pl">${[['Doanh thu bán hàng', s.gross], ['(−) Giảm giá', -s.discount], ['(−) Giá trị hàng trả', -s.returns], ['Doanh thu thuần', s.net, 1], ...(gv ? [['(−) Giá vốn hàng bán', -s.cost], ['Lợi nhuận gộp', s.net - s.cost, 1], ['(−) Xuất hủy hàng', -R2.writeoff], ['(−) Chi phí khác', -other], ['Lợi nhuận thuần', s.net - s.cost - R2.writeoff - other, 1]] : [])].map(([l, v, b]) => `<div class="plr${b ? ' b' : ''}"><span>${l}</span><span class="${v < 0 ? 'red' : ''}">${money(v)}</span></div>`).join('')}</div>`)
        + (R.cashCat ? card('Thu chi theo nội dung', table(cat, [{ t: 'Loại', r: x => x.kind === 'thu' ? badge('Thu', 'green') : badge('Chi', 'red') }, { t: 'Nội dung', r: x => esc(x.category) }, { t: 'Số phiếu', n: 1, r: x => x.cnt }, { t: 'Giá trị', n: 1, r: x => `<b>${money(x.amt)}</b>` }], { empty: 'Chưa có phiếu thu chi' }).html) : '');
      X = cat.map(x => ({ 'Loại': x.kind === 'thu' ? 'Thu' : 'Chi', 'Nội dung': x.category, 'Số phiếu': x.cnt, 'Giá trị': x.amt }));
    } else if (RV.kind === 'tonkho') {
      const k = R.stock, low = S.products.filter(p => p.active && p.track_stock && p.stock <= p.min_stock);
      html = `<div class="kpis"><div class="kpi"><span>Số mặt hàng</span><b>${k.items}</b></div><div class="kpi"><span>Tổng số lượng tồn</span><b>${qtyF(k.qty)}</b></div>${gv ? `<div class="kpi main"><span>Giá trị tồn (giá vốn)</span><b>${money(k.value)}</b></div>` : ''}<div class="kpi"><span>Giá trị tồn (giá bán)</span><b>${money(k.retail)}</b></div><div class="kpi"><span>Xuất hủy trong kỳ</span><b>${money(R2.writeoff)}</b></div></div>`
        + card('Hàng dưới định mức tồn', table(low, [{ t: 'Mã hàng', k: 'code' }, { t: 'Tên hàng', k: 'name' }, { t: 'Tồn kho', n: 1, r: p => `<span class="red">${qtyF(p.stock)}</span>` }, { t: 'Định mức', n: 1, r: p => qtyF(p.min_stock) }], { empty: 'Không có hàng dưới định mức' }).html);
      X = S.products.filter(p => p.track_stock).map(p => ({ 'Mã hàng': p.code, 'Tên hàng': p.name, 'Tồn kho': +p.stock, ...(gv ? { 'Giá vốn': p.cost, 'Giá trị tồn': p.cost * p.stock } : {}), 'Giá bán': p.price }));
    }
    else if (RV.kind === 'xnt') {
      const key = RV.from + '|' + RV.to + '|' + (S.multi ? S.rb : '');
      if (XNT.key !== key) {
        html = '<div class="center"><div class="spin"></div></div>';
        after = () => rpc('bh_stock_report', { p_from: RV.from, p_to: RV.to, p_branch: S.multi ? S.rb : null }).then(r => { XNT = { key, rows: r || [] }; draw(); }).catch(e => { $('#rbody').innerHTML = `<p class="err">${esc(e.message)}</p>`; });
      } else {
        const rows = XNT.rows.filter(r => !RV.cust || norm(r.name + ' ' + r.code).includes(norm(RV.cust))), c = r => +r.cost || 0;
        const tq = f => sumBy(rows, f);
        const cols = [{ t: 'Mã hàng', r: r => esc(r.code) }, { t: 'Tên hàng', r: r => esc(r.name) }, { t: 'ĐVT', r: r => esc(r.unit || '') },
          { t: 'Tồn đầu kỳ', n: 1, r: r => qtyF(r.open) }, gv && { t: 'Giá trị đầu kỳ', n: 1, r: r => money(Math.round(r.open * c(r))) },
          { t: 'SL nhập', n: 1, r: r => `<span class="green">${qtyF(r.qin)}</span>` }, gv && { t: 'Giá trị nhập', n: 1, r: r => money(Math.round(r.qin * c(r))) },
          { t: 'SL xuất', n: 1, r: r => `<span class="red">${qtyF(r.qout)}</span>` }, gv && { t: 'Giá trị xuất', n: 1, r: r => money(Math.round(r.qout * c(r))) },
          { t: 'Tồn cuối kỳ', n: 1, r: r => `<b>${qtyF(r.close)}</b>` }, gv && { t: 'Giá trị cuối kỳ', n: 1, r: r => `<b>${money(Math.round(r.close * c(r)))}</b>` }].filter(Boolean);
        const foot = [`${rows.length} mặt hàng`, '', '', qtyF(tq(r => r.open)), ...(gv ? [money(tq(r => Math.round(r.open * c(r))))] : []), qtyF(tq(r => r.qin)), ...(gv ? [money(tq(r => Math.round(r.qin * c(r))))] : []),
          qtyF(tq(r => r.qout)), ...(gv ? [money(tq(r => Math.round(r.qout * c(r))))] : []), qtyF(tq(r => r.close)), ...(gv ? [money(tq(r => Math.round(r.close * c(r))))] : [])];
        const kinds = {}; rows.forEach(r => Object.entries(r.kinds || {}).forEach(([k, v]) => { kinds[k] = (kinds[k] || 0) + +v; }));
        const kl = Object.entries(kinds).filter(([, v]) => v).sort((a, b) => b[1] - a[1]);
        html = `<div class="kpis"><div class="kpi"><span>Tồn đầu kỳ</span><b>${qtyF(tq(r => r.open))}</b></div><div class="kpi"><span>Nhập trong kỳ</span><b class="green">${qtyF(tq(r => r.qin))}</b></div><div class="kpi"><span>Xuất trong kỳ</span><b class="red">${qtyF(tq(r => r.qout))}</b></div><div class="kpi main"><span>Tồn cuối kỳ</span><b>${qtyF(tq(r => r.close))}</b>${gv ? `<small>Giá trị ${money(tq(r => Math.round(r.close * c(r))))}</small>` : ''}</div></div>`
          + card('Xuất – nhập – tồn theo hàng hóa', table(rows, cols, { empty: 'Không có biến động kho trong kỳ', limit: 3000, foot }).html + (gv ? '<p class="mute small">Giá trị tính theo giá vốn hiện tại.</p>' : ''))
          + (kl.length ? card('Theo loại giao dịch', table(kl, [{ t: 'Loại giao dịch', r: x => esc(MK[x[0]] || x[0]) }, { t: 'Số lượng', n: 1, r: x => `<span class="${x[1] < 0 ? 'red' : 'green'}">${x[1] > 0 ? '+' : ''}${qtyF(x[1])}</span>` }]).html) : '');
        X = rows.map(r => ({ 'Mã hàng': r.code, 'Tên hàng': r.name, 'ĐVT': r.unit, 'Tồn đầu kỳ': +r.open, 'SL nhập': +r.qin, 'SL xuất': +r.qout, 'Tồn cuối kỳ': +r.close, ...(gv ? { 'Giá vốn': c(r), 'Giá trị cuối kỳ': Math.round(r.close * c(r)) } : {}) }));
      }
    }
    $('#rbody').innerHTML = html; if (after) after();
    $$('#lnv [data-v]').forEach(b => b.onclick = () => { RV.lnv = b.dataset.v; draw(); });
  }
  load();
}
const otherCost = R => (R.cashCat || []).filter(x => x.kind === 'chi' && !['Chi tiền nhập hàng', 'Trả nợ nhà cung cấp', 'Trả tiền khách trả hàng', 'Trả lại tiền cọc'].includes(x.category)).reduce((s, x) => s + x.amt, 0)
  - (R.cashCat || []).filter(x => x.kind === 'thu' && !['Thu tiền bán hàng', 'Thu nợ khách hàng', 'Góp vốn', 'Thu tiền cọc đặt hàng', 'Thu tiền thu hộ (COD)', 'NCC hoàn tiền trả hàng'].includes(x.category)).reduce((s, x) => s + x.amt, 0);

// ======================= THIẾT LẬP =======================
const CV = { tab: 'shop' };
export async function pageSettings(m) {
  const want = sessionStorage.getItem('tnbh-set-tab'); if (want) { CV.tab = want; sessionStorage.removeItem('tnbh-set-tab'); }
  const tabs = [['shop', 'Thiết lập cửa hàng'], ['gd', 'Giao dịch & khóa sổ'], ['print', 'Mẫu in & thanh toán'], ['sur', 'Thu khác'], ['cn', 'Chi nhánh'], ['bk', 'Sao lưu dữ liệu'], ['me', 'Tài khoản của tôi']].filter(t => t[0] === 'me' || isAdmin());
  if (!tabs.find(t => t[0] === CV.tab)) CV.tab = 'me';
  m.innerHTML = `<div class="page"><div class="phead"><h1>Thiết lập</h1></div><div class="tabs">${tabs.map(([k, l]) => `<button class="tab${CV.tab === k ? ' on' : ''}" data-t="${k}">${l}</button>`).join('')}</div><div id="sbody"></div></div>`;
  $$('.tab', m).forEach(b => b.onclick = () => { CV.tab = b.dataset.t; pageSettings(m); });
  const b = $('#sbody'), sh = S.shop, bk = sh.bank || {};
  const saveShop = async (patch, btn) => { busy(btn, true); try { ok(await sb.from('bh_settings').upsert({ key: 'shop', value: { ...S.shop, ...patch } })); await loadShop(); toast('Đã lưu thiết lập'); document.title = S.shop.name || 'Bán hàng'; const bn = $('.brand b'); if (bn) bn.textContent = S.shop.name || 'Thảo Nguyên Bán Hàng'; } catch (er) { fail(er); } busy(btn, false); };
  if (CV.tab === 'shop') {
    b.innerHTML = `<form class="card fgrid" id="shf"><h2 class="span2">Thông tin cửa hàng</h2>
      <label class="f span2"><span>Tên cửa hàng</span><input name="name" value="${esc(sh.name || '')}"></label>
      <label class="f"><span>Địa chỉ</span><input name="address" value="${esc(sh.address || '')}"></label><label class="f"><span>Điện thoại</span><input name="phone" value="${esc(sh.phone || '')}"></label>
      <h2 class="span2">Bán hàng</h2>
      <label class="chk span2"><input type="checkbox" name="neg" ${sh.allowNegative !== false ? 'checked' : ''}> Cho phép bán hàng khi hết tồn kho</label>
      <label class="f"><span>Chế độ bán mặc định</span><select name="mode">${[['nhanh', 'Bán nhanh'], ['thuong', 'Bán thường'], ['giao', 'Bán giao hàng']].map(([k, l]) => `<option value="${k}"${(sh.posMode || 'nhanh') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      ${(() => { const sc = sh.scale || {}; return `<h2 class="span2">Cân điện tử</h2>
      <label class="chk span2"><input type="checkbox" name="sc_on" ${sc.enabled ? 'checked' : ''}> Đọc mã vạch in từ cân điện tử (hàng cân ký: rau, thịt, trái cây…)</label>
      <label class="f"><span>Đầu mã (prefix)</span><input name="sc_pre" value="${esc(sc.prefix || '20')}" inputmode="numeric"></label>
      <label class="f"><span>Mã vạch chứa</span><select name="sc_mode"><option value="weight"${sc.mode !== 'price' ? ' selected' : ''}>Khối lượng</option><option value="price"${sc.mode === 'price' ? ' selected' : ''}>Thành tiền</option></select></label>
      <label class="f"><span>Số chữ số mã hàng</span><input name="sc_cl" value="${sc.codeLen || 5}" inputmode="numeric"></label>
      <label class="f"><span>Số chữ số khối lượng / tiền</span><input name="sc_vl" value="${sc.valLen || 5}" inputmode="numeric"></label>
      <label class="f"><span>Đơn vị khối lượng trên mã</span><select name="sc_unit"><option value="3"${(sc.decimals ?? 3) == 3 ? ' selected' : ''}>Gam (→ kg)</option><option value="2"${sc.decimals == 2 ? ' selected' : ''}>10 gam</option><option value="0"${sc.decimals == 0 ? ' selected' : ''}>Kg</option></select></label>
      <p class="mute small span2">Mã cân dạng EAN-13: [đầu mã][mã hàng][khối lượng hoặc tiền][số kiểm tra]. Mã hàng trên cân = mã vạch của hàng trong phần mềm, hoặc phần số của mã hàng (vd SP000123 → 00123). Đơn vị tính của hàng nên để "kg".</p>`; })()}
      <div class="span2 mfoot"><button class="btn pri" id="shs">Lưu</button></div></form>`;
    $('#shf').onsubmit = e => { e.preventDefault(); const f = e.target; saveShop({ name: f.elements.name.value.trim(), address: f.elements.address.value.trim(), phone: f.elements.phone.value.trim(), allowNegative: f.elements.neg.checked, posMode: f.elements.mode.value,
      scale: { enabled: f.elements.sc_on.checked, prefix: f.elements.sc_pre.value.replace(/\D/g, '') || '20', mode: f.elements.sc_mode.value, codeLen: Math.max(3, Math.min(7, parseInt(f.elements.sc_cl.value) || 5)), valLen: Math.max(3, Math.min(7, parseInt(f.elements.sc_vl.value) || 5)), decimals: +f.elements.sc_unit.value } }, $('#shs')); };
  } else if (CV.tab === 'bk') {
    const { backupBox } = await import('./more3.js'); await backupBox(b);
  } else if (CV.tab === 'cn') {
    const { branchSettings } = await import('./branch.js'); await branchSettings(b);
  } else if (CV.tab === 'sur') {
    const { surchargeSettings } = await import('./promo.js'); await surchargeSettings(b);
  } else if (CV.tab === 'gd') {
    const lm = new Date(); lm.setDate(0); const lastMonthEnd = lm.toISOString().slice(0, 10);
    const yd = new Date(Date.now() - 864e5 + 7 * 3600e3).toISOString().slice(0, 10);
    b.innerHTML = `<form class="card fgrid" id="gdf"><h2 class="span2">Khóa sổ</h2>
      <p class="mute span2">Sau khi khóa sổ đến một ngày, <b>không ai</b> (kể cả chủ cửa hàng) thêm, sửa hay hủy được hóa đơn, trả hàng, nhập hàng, trả hàng nhập, phiếu thu chi, xuất hủy, kiểm kho có ngày từ ngày đó trở về trước. Dùng sau khi đã đối chiếu xong sổ sách, để số liệu cũ không bị thay đổi. Muốn sửa lại thì mở khóa (xóa ngày) ở đây.</p>
      <label class="f"><span>Khóa sổ đến hết ngày</span><input type="date" name="lock" value="${esc(sh.lockDate || '')}" max="${yd}"></label>
      <div class="f"><span>&nbsp;</span><div class="row"><button type="button" class="btn sm ol" id="glm">Hết tháng trước</button><button type="button" class="btn sm ol" id="gyd">Hết hôm qua</button><button type="button" class="btn sm ghost" id="gclr">Bỏ khóa sổ</button></div></div>
      ${sh.lockDate ? `<p class="span2"><span class="bdg amber">Đang khóa sổ đến hết ngày ${esc(sh.lockDate.split('-').reverse().join('/'))}</span></p>` : ''}
      <h2 class="span2">Bán hàng</h2>
      <label class="chk span2"><input type="checkbox" name="neg" ${sh.allowNegative !== false ? 'checked' : ''}> Cho phép bán hàng khi hết tồn kho</label>
      <label class="chk span2"><input type="checkbox" name="lowc" ${sh.warnBelowCost !== false ? 'checked' : ''}> Cảnh báo khi bán thấp hơn giá vốn</label>
      <h2 class="span2">Bảo hành</h2>
      <label class="f span2"><span>Điều kiện bảo hành in trên phiếu bảo hành</span><textarea name="wnote" rows="2" placeholder="Bảo hành theo tiêu chuẩn của nhà sản xuất…">${esc(sh.warrantyNote || '')}</textarea></label>
      <h2 class="span2">Công nợ khách hàng</h2>
      <label class="f"><span>Số ngày được nợ mặc định</span><input name="ddays" inputmode="numeric" value="${sh.debtDays || ''}" placeholder="vd: 30 (trống = không nhắc)"></label>
      <p class="mute small span2">Khách nợ lâu hơn số ngày này sẽ được nhắc ở Tổng quan và khi bán hàng cho khách đó. Từng khách có thể đặt số ngày riêng trong hồ sơ khách hàng.</p>
      <div class="mfoot span2"><button class="btn pri">Lưu</button></div></form>
      <form class="card" id="dlf"><h2>Giới hạn giảm giá của nhân viên</h2><p class="mute small">Mức giảm giá tay tối đa trên mỗi hóa đơn (gồm giảm giá từng dòng hàng, sửa giá thấp hơn và giảm giá hóa đơn; không tính khuyến mại tự động). Để trống = không giới hạn. Chủ cửa hàng và quản lý không bị giới hạn. Nhân viên phải có quyền "Sửa giá, giảm giá" thì mới giảm được.</p>
      <div class="tw"><table class="dt"><thead><tr><th>Nhân viên</th><th class="n">Tối đa (% hóa đơn)</th><th class="n">Tối đa (đồng / hóa đơn)</th></tr></thead><tbody id="dlb"><tr><td colspan="3" class="mute">Đang tải…</td></tr></tbody></table></div>
      <div class="mfoot"><button class="btn pri">Lưu giới hạn</button></div></form>`;
    (async () => {
      const lim = ((ok(await sb.from('bh_settings').select('value').eq('key', 'disc_limits').maybeSingle()) || {}).value) || {};
      const st = S.staff.filter(x => x.active && x.role === 'staff');
      $('#dlb').innerHTML = st.length ? st.map(x => `<tr><td><b>${esc(x.name)}</b> <span class="mute small">${esc(x.username)}${(x.perms || {}).sua_gia ? '' : ' · chưa có quyền giảm giá'}</span></td><td class="n"><input class="sm dlp" data-u="${esc(x.username)}" inputmode="decimal" style="width:90px" value="${(lim[x.username] || {}).pct || ''}" placeholder="—"></td><td class="n"><input class="sm money dla" data-u="${esc(x.username)}" inputmode="numeric" style="width:120px" value="${(lim[x.username] || {}).amt ? money(lim[x.username].amt) : ''}" placeholder="—"></td></tr>`).join('') : '<tr><td colspan="3" class="mute">Chưa có nhân viên (vai trò nhân viên)</td></tr>';
      moneyInputs($('#dlf'));
      $('#dlf').onsubmit = async e => { e.preventDefault(); const v = {};
        $$('.dlp').forEach(i => { const u = i.dataset.u, pc = Math.min(100, Math.max(0, parseFloat(String(i.value).replace(',', '.')) || 0)), am = parseMoney($(`.dla[data-u="${u}"]`).value); if (pc || am) v[u] = { pct: pc, amt: am }; });
        try { ok(await sb.from('bh_settings').upsert({ key: 'disc_limits', value: v })); toast('Đã lưu giới hạn giảm giá'); } catch (er) { fail(er); } };
    })().catch(fail);
    const f = $('#gdf');
    $('#glm').onclick = () => { f.elements.lock.value = lastMonthEnd; }; $('#gyd').onclick = () => { f.elements.lock.value = yd; }; $('#gclr').onclick = () => { f.elements.lock.value = ''; };
    f.onsubmit = async e => {
      e.preventDefault(); const lock = f.elements.lock.value;
      if (lock && lock > yd) return toast('Chỉ khóa sổ đến ngày hôm qua trở về trước', true);
      if (lock && lock !== (sh.lockDate || '') && !await confirmBox(`Khóa sổ đến hết ngày <b>${lock.split('-').reverse().join('/')}</b>? Chứng từ trong thời gian này sẽ không sửa, hủy được nữa.`, 'Khóa sổ', false)) return;
      await saveShop({ lockDate: lock || null, allowNegative: f.elements.neg.checked, warnBelowCost: f.elements.lowc.checked, debtDays: Math.max(0, parseInt(f.elements.ddays.value) || 0) || null, warrantyNote: f.elements.wnote.value.trim() }, $('.btn.pri', f)); pageSettings(m);
    };
  } else if (CV.tab === 'print') {
    b.innerHTML = `<form class="card fgrid" id="prf"><h2 class="span2">Mẫu in hóa đơn</h2>
      <label class="f"><span>Khổ giấy in</span><select name="paper">${[['80mm', 'Máy in nhiệt K80'], ['58mm', 'Máy in nhiệt K58'], ['A5', 'Khổ A5'], ['A4', 'Khổ A4']].map(([k, l]) => `<option value="${k}"${(sh.paper || '80mm') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="f"><span>Khổ in phiếu nhập, kiểm kho, chuyển hàng…</span><select name="docpaper">${[['A4', 'Khổ A4'], ['A5', 'Khổ A5'], ['80mm', 'Máy in nhiệt K80']].map(([k, l]) => `<option value="${k}"${(sh.docPaper || 'A4') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="f"><span>Số liên in mỗi hóa đơn</span><select name="copies">${[1, 2, 3].map(n => `<option value="${n}"${(+sh.copies || 1) === n ? ' selected' : ''}>${n} liên${n === 2 ? ' (1 cho khách, 1 cửa hàng giữ)' : ''}</option>`).join('')}</select></label>
      <label class="f"><span>Lời chào cuối hóa đơn</span><input name="footer" value="${esc(sh.footer || 'Cảm ơn quý khách, hẹn gặp lại!')}"></label>
      <label class="f span2"><span>Dòng thông tin thêm đầu hóa đơn (vd: website, fanpage)</span><input name="header" value="${esc(sh.header || '')}"></label>
      <div class="span2 chks"><label class="chk"><input type="checkbox" name="logo" ${sh.printLogo !== false ? 'checked' : ''}> In logo cửa hàng</label><label class="chk"><input type="checkbox" name="pdebt" ${sh.printDebt !== false ? 'checked' : ''}> In nợ cũ – đã thanh toán – còn lại (khách có tên, phiếu nhập)</label><label class="chk"><input type="checkbox" name="staff" ${sh.printStaff !== false ? 'checked' : ''}> In tên thu ngân</label><label class="chk"><input type="checkbox" name="qr" ${sh.printQr !== false ? 'checked' : ''}> In mã QR chuyển khoản</label></div>
      <div class="f span2"><span>Logo cửa hàng</span><div class="row"><label class="imgup sm">${sh.logo ? `<img src="${imgUrl(sh.logo)}" alt="">` : `<span>${icon('image')}</span>`}<input type="file" accept="image/*" id="lgf" hidden></label><span class="mute small">Ảnh vuông, nền trắng là đẹp nhất.</span></div></div>
      <div class="span2"><button type="button" class="btn ol" id="prv">${icon('print')} In thử</button></div>
      <div class="span2 prguide"><h2>Kết nối máy in</h2>
        <ol class="small">
          <li><b>Cắm máy in</b> (máy in nhiệt K80/K58 hoặc máy in A4/A5) vào máy tính bằng dây USB hoặc mạng LAN, bật nguồn.</li>
          <li><b>Cài driver</b> đi kèm máy in (đĩa hoặc tải trên trang của hãng: Xprinter, Epson, Antech…). Cài xong, máy in hiện trong <i>Cài đặt Windows → Bluetooth & thiết bị → Máy in & máy quét</i>.</li>
          <li>Trong mục đó, bấm vào máy in → <b>Đặt làm mặc định</b>. Với máy in nhiệt, vào <i>Tùy chọn in</i> chọn khổ giấy 80mm (hoặc 58mm) cho đúng giấy.</li>
          <li>Chọn <b>Khổ giấy in</b> ở trên cho đúng loại máy in rồi bấm <b>In thử</b>. Lần đầu, trong hộp thoại in chọn đúng máy in, <i>Lề: Không</i>, tắt <i>Đầu trang và chân trang</i> – trình duyệt sẽ nhớ cho lần sau.</li>
        </ol>
        <h3>In luôn, không hiện hộp thoại hỏi (máy tính Windows)</h3>
        <p class="small">Tải biểu tượng dưới đây về máy, để ra màn hình chính (Desktop), rồi <b>luôn mở phần mềm bán hàng bằng biểu tượng này</b>. Khi thanh toán, hóa đơn được in thẳng ra <b>máy in mặc định</b> mà không hỏi. Lần đầu mở cần đăng nhập lại 1 lần.</p>
        <div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn ol" data-kiosk="chrome">${icon('download')} Biểu tượng in nhanh – Google Chrome</button><button type="button" class="btn ol" data-kiosk="msedge">${icon('download')} Biểu tượng in nhanh – Microsoft Edge</button></div>
        <p class="mute small">Muốn in ra máy in khác thì đổi <b>máy in mặc định</b> của Windows. Trên điện thoại / máy tính bảng, hóa đơn in qua hộp thoại in của máy (máy in Wi-Fi hoặc máy in có ứng dụng in của hãng).</p></div>
      <h2 class="span2">Tài khoản ngân hàng (mã QR chuyển khoản)</h2>
      <label class="f"><span>Ngân hàng</span><select name="bin"><option value="">— Chọn ngân hàng —</option>${BANKS.map(([c, n]) => `<option value="${c}"${bk.bin === c ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="f"><span>Số tài khoản</span><input name="acc" value="${esc(bk.acc || '')}" inputmode="numeric"></label>
      <label class="f span2"><span>Tên chủ tài khoản</span><input name="accname" value="${esc(bk.name || '')}" placeholder="VIET HOA KHONG DAU"></label>
      <p class="mute small span2">Khi khách chọn Chuyển khoản, màn hình bán hàng và hóa đơn in có mã QR đúng số tiền.</p>
      <div class="span2 mfoot"><button class="btn pri" id="prs">Lưu</button></div></form>`;
    let logo = sh.logo || '';
    $('#lgf').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { logo = await uploadImage(f); $('.imgup.sm').innerHTML = `<img src="${imgUrl(logo)}" alt="">`; } catch (er) { fail(er); } };
    $$('[data-kiosk]').forEach(btn => btn.onclick = () => {
      const exe = btn.dataset.kiosk, url = location.origin + '/';
      const bat = ['@echo off', 'rem Mo phan mem ban hang Thao Nguyen - in hoa don thang ra may in mac dinh, khong hien hop thoai',
        `start "" ${exe} --kiosk-printing --user-data-dir="%LOCALAPPDATA%\\ThaoNguyenBanHang-${exe}" --app=${url}`, ''].join('\r\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bat], { type: 'application/octet-stream' })); a.download = 'Ban hang Thao Nguyen - in nhanh.bat'; document.body.appendChild(a); a.click(); a.remove();
      toast('Đã tải biểu tượng. Mở thư mục Tải về, kéo file ra màn hình chính rồi bấm đúp để mở.');
    });
    $('#prv').onclick = () => printHtml(receiptHtml({ code: 'HD000000', created_at: new Date().toISOString(), staff: S.me.username, customer_name: 'Khách lẻ', subtotal: 60000, discount: 0, total: 60000, paid: 60000, method: 'tien_mat', cod: 0, ship_fee: 0 }, [{ name: 'Hàng mẫu', qty: 2, price: 30000, discount: 0 }]), { size: $('[name=paper]').value, copies: +$('[name=copies]').value || 1 });
    $('#prf').onsubmit = e => { e.preventDefault(); const f = e.target, g = n => f.elements[n].value.trim(); saveShop({ paper: g('paper'), copies: +g('copies') || 1, docPaper: g('docpaper'), footer: g('footer'), header: g('header'), logo, printLogo: f.elements.logo.checked, printDebt: f.elements.pdebt.checked, printStaff: f.elements.staff.checked, printQr: f.elements.qr.checked, bank: { bin: g('bin'), acc: g('acc'), name: g('accname').toUpperCase() } }, $('#prs')); };
  } else {
    b.innerHTML = `<div class="card">${`<div class="kvg"><div><span>Họ tên</span><b>${esc(S.me.name)}</b></div><div><span>Tên đăng nhập</span><b>${esc(S.me.username)}</b></div><div><span>Vai trò</span><b>${ROLES[S.me.role]}</b></div></div>`}</div>
      <form class="card" id="pwf"><h2>Đổi mật khẩu</h2><label class="f"><span>Mật khẩu hiện tại</span><input type="password" name="o" required autocomplete="current-password"></label>
      <label class="f"><span>Mật khẩu mới</span><input type="password" name="n" required minlength="6" autocomplete="new-password"></label><p class="err" id="pwe"></p><div class="mfoot"><button class="btn pri">Đổi mật khẩu</button></div></form>
      <div class="card"><button class="btn danger" id="lout">Đăng xuất</button></div>`;
    $('#pwf').onsubmit = async e => {
      e.preventDefault(); const f = e.target;
      try { const a = await sb.auth.signInWithPassword({ email: emailOf(S.me.username), password: f.elements.o.value }); if (a.error) throw new Error('Mật khẩu hiện tại không đúng'); const r = await sb.auth.updateUser({ password: f.elements.n.value }); if (r.error) throw new Error(r.error.message); f.reset(); toast('Đã đổi mật khẩu'); } catch (er) { $('#pwe').textContent = er.message; }
    };
    $('#lout').onclick = async () => { await sb.auth.signOut(); location.hash = ''; location.reload(); };
  }
}
export const BANKS = [['970436', 'Vietcombank'], ['970415', 'VietinBank'], ['970418', 'BIDV'], ['970405', 'Agribank'], ['970422', 'MB Bank'], ['970407', 'Techcombank'], ['970416', 'ACB'], ['970432', 'VPBank'], ['970423', 'TPBank'], ['970403', 'Sacombank'], ['970437', 'HDBank'], ['970441', 'VIB'], ['970443', 'SHB'], ['970431', 'Eximbank'], ['970426', 'MSB'], ['970448', 'OCB'], ['970440', 'SeABank'], ['970454', 'Viet Capital Bank'], ['970429', 'SCB'], ['970409', 'Bac A Bank'], ['970452', 'KienlongBank'], ['970428', 'Nam A Bank'], ['970400', 'Saigonbank'], ['970412', 'PVcomBank'], ['970419', 'NCB'], ['970427', 'VietABank'], ['970433', 'VietBank'], ['970430', 'PGBank'], ['970425', 'ABBANK'], ['970406', 'DongA Bank'], ['970449', 'LPBank'], ['970438', 'BaoViet Bank'], ['970414', 'Oceanbank'], ['970424', 'Shinhan Bank'], ['970458', 'UOB'], ['546034', 'CAKE by VPBank'], ['546035', 'Ubank by VPBank'], ['963388', 'Timo'], ['971005', 'Viettel Money'], ['971011', 'VNPT Money']];
void nameOf;
