// Công nợ khách hàng / nhà cung cấp: tuổi nợ, đối soát, in biên bản
import { S, rpc, $, $$, esc, money, can, toast, fail, openModal, modalHead, dt, busy, table, ensure, range, exportXlsx, badge } from './core.js';
import { noPerm } from './goods.js';
import { payDebt } from './partners.js';
import { printDebtStatement } from './print.js';

const CN = { kh: { q: '', b: '' }, ncc: { q: '', b: '' } };
const dmy = s => s ? new Date(s).toLocaleDateString('vi-VN') : '';
export async function pageDebt(m, qs) {
  const type = qs && qs.get('t') === 'ncc' ? 'ncc' : 'kh', isK = type === 'kh';
  if (!can('congno') && !can(isK ? 'khach' : 'nhap')) return noPerm(m);
  m.innerHTML = '<div class="page"><div class="center"><div class="spin"></div></div></div>';
  await ensure(isK ? 'c' : 's');
  let rows;
  try { rows = await rpc('bh_debt_aging', { p_type: type }); } catch (e) { m.innerHTML = `<div class="page"><p class="err">${esc(e.message)}</p></div>`; return; }
  const st = CN[type];
  const draw = () => {
    const l = rows.filter(r => (!st.q || (r.name + ' ' + (r.phone || '') + ' ' + r.code).toLowerCase().includes(st.q.toLowerCase()))
      && (st.b === '' || (st.b === 'over' ? r.over > 0 : st.b === 'd60' ? r.d60 + r.d90 + r.over > 0 : st.b === 'limit' ? r.limit != null && r.debt > r.limit : true)))
      .sort((a, b) => b.debt - a.debt);
    const pos = rows.filter(r => r.debt > 0), sum = k => pos.reduce((s, r) => s + (+r[k] || 0), 0);
    m.innerHTML = `<div class="page"><div class="phead"><h1>Công nợ ${isK ? 'khách hàng' : 'nhà cung cấp'}</h1><div class="pact"><a class="btn ol" href="#/congno?t=${isK ? 'ncc' : 'kh'}">Xem công nợ ${isK ? 'nhà cung cấp' : 'khách hàng'}</a><button class="btn ol" id="cnx">Xuất file</button></div></div>
      <div class="kpis"><div class="kpi main"><span>${isK ? 'Khách đang nợ' : 'Cửa hàng đang nợ'}</span><b>${money(sum('debt'))}</b><small>${pos.length} ${isK ? 'khách' : 'nhà cung cấp'}</small></div>
        <div class="kpi"><span>Dưới 30 ngày</span><b>${money(sum('d30'))}</b></div><div class="kpi"><span>31 – 60 ngày</span><b class="amber">${money(sum('d60'))}</b></div><div class="kpi"><span>61 – 90 ngày</span><b class="amber">${money(sum('d90'))}</b></div><div class="kpi"><span>Trên 90 ngày</span><b class="red">${money(sum('over'))}</b></div></div>
      <div class="card"><div class="row wrap"><div class="srch grow"><svg class="ic"><use href="#i-search"/></svg><input id="cnq" placeholder="Tìm theo tên, mã, số điện thoại" value="${esc(st.q)}"></div>
        <div class="pills" id="cnb">${[['', 'Tất cả'], ['d60', 'Nợ trên 30 ngày'], ['over', 'Nợ trên 90 ngày'], ...(isK ? [['limit', 'Vượt hạn mức']] : [])].map(([k, t]) => `<button class="pill${st.b === k ? ' on' : ''}" data-b="${k}">${t}</button>`).join('')}</div></div></div>
      <div class="card flush" id="cnt"></div></div>`;
    const tb = table(l, [{ t: isK ? 'Khách hàng' : 'Nhà cung cấp', r: r => `<b>${esc(r.name)}</b><div class="mute small">${esc(r.code)}${r.phone ? ' · ' + esc(r.phone) : ''}</div>` },
      { t: 'Nợ hiện tại', n: 1, r: r => `<b class="${r.debt > 0 ? 'red' : 'green'}">${money(r.debt)}</b>${r.limit != null ? `<div class="mute small">Hạn mức ${money(r.limit)}${r.debt > r.limit ? ' ' + badge('Vượt', 'red') : ''}</div>` : ''}` },
      { t: '≤ 30 ngày', n: 1, r: r => r.d30 ? money(r.d30) : '' }, { t: '31–60', n: 1, r: r => r.d60 ? money(r.d60) : '' }, { t: '61–90', n: 1, r: r => r.d90 ? money(r.d90) : '' }, { t: '> 90 ngày', n: 1, r: r => r.over ? `<span class="red">${money(r.over)}</span>` : '' },
      { t: 'Lần trả gần nhất', r: r => r.last_pay ? dmy(r.last_pay) : '<span class="mute">Chưa trả</span>' },
      { t: '', r: r => `<div class="row nowrap"><button class="btn sm" data-ds="${r.id}">Đối soát</button>${r.debt > 0 && can('congno') ? `<button class="btn sm pri" data-pay="${r.id}">${isK ? 'Thu nợ' : 'Trả nợ'}</button>` : ''}</div>` }],
      { empty: isK ? 'Không có khách nào đang nợ' : 'Cửa hàng không nợ nhà cung cấp nào', limit: 2000 });
    $('#cnt').innerHTML = tb.html;
    $('#cnq').oninput = e => { st.q = e.target.value; const pos2 = e.target.selectionStart; draw(); const i = $('#cnq'); i.focus(); i.setSelectionRange(pos2, pos2); };
    $$('#cnb .pill').forEach(b => b.onclick = () => { st.b = b.dataset.b; draw(); });
    $('#cnx').onclick = () => exportXlsx('cong-no-' + type, l.map(r => ({ 'Mã': r.code, 'Tên': r.name, 'Điện thoại': r.phone, 'Nợ hiện tại': r.debt, '≤30 ngày': r.d30, '31-60': r.d60, '61-90': r.d90, '>90 ngày': r.over, 'Lần trả gần nhất': r.last_pay ? dmy(r.last_pay) : '' })));
    $$('[data-ds]').forEach(b => b.onclick = () => statement(type, rows.find(r => r.id === +b.dataset.ds)));
    $$('[data-pay]').forEach(b => b.onclick = () => { const rr = rows.find(r => r.id === +b.dataset.pay); const full = (isK ? S.customers : S.suppliers).find(x => x.id === rr.id) || rr; payDebt(type, { ...full, debt: rr.debt }, () => pageDebt(m, qs)); });
  };
  draw();
}

// Biên bản đối soát công nợ trong kỳ
export function statement(type, r) {
  const isK = type === 'kh';
  let [from, to] = range('month');
  const sh = openModal(`${modalHead('Đối soát công nợ', esc(r.name))}
    <div class="row wrap"><label class="f"><span>Từ ngày</span><input type="date" id="sf" value="${from}"></label><label class="f"><span>Đến ngày</span><input type="date" id="st" value="${to}"></label>
      <div class="pills" style="align-self:flex-end">${[['month', 'Tháng này'], ['lastmonth', 'Tháng trước'], ['quarter', 'Quý này'], ['year', 'Năm nay']].map(([k, l]) => `<button class="pill" data-r="${k}">${l}</button>`).join('')}</div></div>
    <div id="sbody" class="mt"></div>
    <div class="mfoot"><button class="btn" data-close>Đóng</button><button class="btn" id="sx">Xuất file</button><button class="btn pri" id="sp">In biên bản</button></div>`, { wide: true });
  let data = null;
  const load = async () => {
    from = $('#sf', sh).value; to = $('#st', sh).value; if (from > to) [from, to] = [to, from];
    $('#sbody', sh).innerHTML = '<div class="center"><div class="spin"></div></div>';
    try {
      const d = await rpc('bh_debt_ledger', { p_type: type, p_id: r.id, p_from: from, p_to: to });
      let bal = d.open; const rows = d.rows.map(x => { bal += x.delta; return { t: x.t, code: x.code, kind: x.kind, inc: x.delta > 0 ? x.delta : 0, dec: x.delta < 0 ? -x.delta : 0, bal }; });
      data = { ...d, rows };
      $('#sbody', sh).innerHTML = `<div class="kpis"><div class="kpi"><span>Nợ đầu kỳ</span><b>${money(d.open)}</b></div><div class="kpi"><span>Phát sinh tăng</span><b class="red">${money(rows.reduce((s, x) => s + x.inc, 0))}</b></div><div class="kpi"><span>Phát sinh giảm</span><b class="green">${money(rows.reduce((s, x) => s + x.dec, 0))}</b></div><div class="kpi main"><span>Nợ cuối kỳ</span><b>${money(d.close)}</b></div></div>`
        + table(rows, [{ t: 'Thời gian', r: x => dt(x.t) }, { t: 'Chứng từ', r: x => `<b>${esc(x.code)}</b>` }, { t: 'Nội dung', r: x => esc(x.kind) }, { t: 'Tăng', n: 1, r: x => x.inc ? `<span class="red">${money(x.inc)}</span>` : '' }, { t: 'Giảm', n: 1, r: x => x.dec ? `<span class="green">${money(x.dec)}</span>` : '' }, { t: 'Dư nợ', n: 1, r: x => `<b>${money(x.bal)}</b>` }],
          { empty: 'Không có phát sinh trong kỳ', limit: 3000 }).html;
    } catch (e) { $('#sbody', sh).innerHTML = `<p class="err">${esc(e.message)}</p>`; }
  };
  $('#sf', sh).onchange = load; $('#st', sh).onchange = load;
  $$('[data-r]', sh).forEach(b => b.onclick = () => { const [a, z] = range(b.dataset.r); $('#sf', sh).value = a; $('#st', sh).value = z; load(); });
  $('#sp', sh).onclick = () => { if (!data) return; printDebtStatement({ who: r.name, kind: type, phone: r.phone, from, to, open: data.open, rows: data.rows, close: data.close }); };
  $('#sx', sh).onclick = () => { if (!data) return; exportXlsx('doi-soat-' + (r.code || r.id), [{ 'Thời gian': 'Nợ đầu kỳ', 'Dư nợ': data.open }, ...data.rows.map(x => ({ 'Thời gian': dt(x.t), 'Chứng từ': x.code, 'Nội dung': x.kind, 'Tăng': x.inc, 'Giảm': x.dec, 'Dư nợ': x.bal })), { 'Thời gian': 'Nợ cuối kỳ', 'Dư nợ': data.close }]); };
  load();
}
