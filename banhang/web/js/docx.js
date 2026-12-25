// Tạo file Word (.docx) cho phiếu / hóa đơn – cùng nội dung với bản in (font Times New Roman, có bảng hàng, nợ cũ, chữ ký).
// Không cần thư viện riêng: dùng bộ nén zip có sẵn trong thư viện Excel (SheetJS CFB).
import { S, loadScript, XLSX_URL } from './core.js';

const x = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// HTML nhỏ trong ô (b, div, br) → văn bản thuần, giữ xuống dòng
const txt = h => { const d = document.createElement('div'); d.innerHTML = String(h ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/div>\s*<div/gi, '</div>\n<div'); return d.textContent.replace(/\u00a0/g, ' ').trim(); };
const run = (t, { b, sz, i } = {}) => String(t).split('\n').map((line, k) => `${k ? '<w:r><w:br/></w:r>' : ''}<w:r><w:rPr>${b ? '<w:b/>' : ''}${i ? '<w:i/>' : ''}${sz ? `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>` : ''}</w:rPr><w:t xml:space="preserve">${x(line)}</w:t></w:r>`).join('');
const para = (t, { align, b, sz, i, after = 60 } = {}) => `<w:p><w:pPr><w:spacing w:before="0" w:after="${after}"/>${align ? `<w:jc w:val="${align}"/>` : ''}</w:pPr>${run(t, { b, sz, i })}</w:p>`;
const cell = (t, { w, align, b, fill, borders = true } = {}) => `<w:tc><w:tcPr>${w ? `<w:tcW w:w="${w}" w:type="dxa"/>` : ''}${fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : ''}${borders ? '' : '<w:tcBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/></w:tcBorders>'}</w:tcPr>${para(t, { align, b, after: 0 })}</w:tc>`;
const table = (rows, { widths, borders = true } = {}) => `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/>${borders ? '<w:tblBorders><w:top w:val="single" w:sz="4" w:color="000000"/><w:left w:val="single" w:sz="4" w:color="000000"/><w:bottom w:val="single" w:sz="4" w:color="000000"/><w:right w:val="single" w:sz="4" w:color="000000"/><w:insideH w:val="single" w:sz="4" w:color="000000"/><w:insideV w:val="single" w:sz="4" w:color="000000"/></w:tblBorders>' : ''}<w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>
  <w:tblGrid>${(widths || rows[0].map(() => Math.floor(9600 / rows[0].length))).map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>
  ${rows.map(r => `<w:tr>${r.map((c, k) => typeof c === 'object' && c !== null ? cell(c.t, { w: widths && widths[k], borders, ...c }) : cell(c, { w: widths && widths[k], borders })).join('')}</w:tr>`).join('')}</w:tbl>`;

// cfg giống printDoc: {title, code, date, meta:[[k,v]], cols:[{t,n,r}], items, totals:[[k,v,bold]], note, signs}
export async function downloadDocx(cfg, fileName) {
  await loadScript(XLSX_URL);
  const sh = S.shop || {}, br = S.multi ? (S.branches || []).find(b => b.id === S.branch) : null;
  const fmtDate = d => d ? new Date(d).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
  const head = table([[{ t: [sh.name || 'Cửa hàng', br ? br.name + (br.address ? ' – ' + br.address : '') : sh.address || '', (br && br.phone) || sh.phone ? 'ĐT: ' + ((br && br.phone) || sh.phone) : ''].filter(Boolean).join('\n'), b: false },
    { t: `Mã phiếu: ${cfg.code || ''}\n${fmtDate(cfg.date) || new Date().toLocaleString('vi-VN')}`, align: 'right' }]], { widths: [5800, 3800], borders: false });
  const meta = (cfg.meta || []).filter(Boolean);
  const cols = cfg.cols || [];
  const widths = (() => { const n = cols.length + 1, name = cols.findIndex(c => /Tên/.test(c.t)); const base = Math.floor(9600 / (n + 1)); return [500, ...cols.map((c, k) => k === name ? 9600 - 500 - base * (n - 2) : base)].map(w => Math.max(400, w)); })();
  const itemRows = [[{ t: '#', b: true, fill: 'E8EEF7', align: 'center' }, ...cols.map(c => ({ t: c.t, b: true, fill: 'E8EEF7', align: c.n ? 'right' : 'left' }))],
    ...(cfg.items || []).map((it, i) => [{ t: String(i + 1), align: 'center' }, ...cols.map(c => ({ t: txt(c.r(it)), align: c.n ? 'right' : 'left' }))])];
  const totals = (cfg.totals || []).filter(Boolean);
  const body = [
    head,
    para(cfg.title || '', { align: 'center', b: true, sz: 32, after: 120 }),
    meta.length ? table(meta.map(([k, v]) => [k + ':', { t: txt(v), b: true }]), { widths: [2600, 7000], borders: false }) : '',
    para('', { after: 60 }),
    table(itemRows, { widths }),
    totals.length ? para('', { after: 60 }) + table(totals.map(([k, v, b]) => [{ t: k, align: 'right', b: !!b }, { t: txt(v), align: 'right', b: !!b }]), { widths: [6600, 3000] }) : '',
    cfg.note ? para('Ghi chú: ' + cfg.note, { i: true }) : '',
    (cfg.signs || []).length ? para('', { after: 240 }) + table([cfg.signs.map(s => ({ t: s + '\n(Ký, ghi rõ họ tên)\n\n\n', align: 'center', b: true }))], { borders: false }) : ''
  ].join('');
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1100" w:header="500" w:footer="500" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`;
  const ctypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
  const drels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  const enc = new TextEncoder(), CFB = window.XLSX.CFB, z = CFB.utils.cfb_new();
  [['[Content_Types].xml', ctypes], ['_rels/.rels', rels], ['word/document.xml', doc], ['word/styles.xml', styles], ['word/_rels/document.xml.rels', drels]].forEach(([p, c]) => CFB.utils.cfb_add(z, '/' + p, enc.encode(c)));
  const bytes = CFB.write(z, { fileType: 'zip', type: 'array' });
  const blob = new Blob([new Uint8Array(bytes)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (fileName || cfg.code || 'phieu') + '.docx'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
