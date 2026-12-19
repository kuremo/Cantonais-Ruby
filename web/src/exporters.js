import { makeZip } from "./zip.js";
import { formatReading } from "./romanize.js";
import { COLORS_LIGHT, COLORS_DARK } from "./translate.js";

const colorOf = (t, opts) => (opts.colors && t.color >= 0 ? (opts.dark ? COLORS_DARK : COLORS_LIGHT)[t.color] : null);
const glossLine = (words) => (words || []).filter((w) => w.gloss);

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const CJK_FONTS = "'Noto Sans TC','Noto Sans HK','Microsoft JhengHei','PingFang HK','PMingLiU',sans-serif";

/** HTML avec <ruby> — utilisé pour « Copier pour Word » et l'export HTML. */
export function toRubyHtml(lines, opts) {
  const { mode, baseSize = 24, rubyRatio = 0.5, words = [], translate = false } = opts;
  const glossPt = Math.max(8, Math.round(baseSize * 0.55));
  const gStyle = `margin:0 0 ${Math.round(baseSize * 0.6)}pt 0;font-size:${glossPt}pt;font-family:Arial,sans-serif;font-style:italic;`;
  const rubyPt = Math.max(6, Math.round(baseSize * rubyRatio));
  const pStyle = `margin:0 0 ${Math.round(baseSize * 0.4)}pt 0;line-height:${Math.round(baseSize * 2.1)}pt;font-size:${baseSize}pt;font-family:${CJK_FONTS};`;
  const body = lines
    .map((tokens, li) => {
      if (!tokens.length) return `<p style="${pStyle}">&nbsp;</p>`;
      const inner = tokens
        .map((t) => {
          const r = formatReading(t.reading, mode);
          const c = colorOf(t, opts);
          const base = c ? `<span style="color:${c}">${esc(t.ch)}</span>` : esc(t.ch);
          if (!r) return t.ch === " " ? "&nbsp;" : base;
          return `<ruby>${base}<rp>(</rp><rt style="font-size:${rubyPt}pt;font-family:Arial,sans-serif;">${esc(r)}</rt><rp>)</rp></ruby>`;
        })
        .join("");
      let html = `<p style="${pStyle}">${inner}</p>`;
      const gl = translate ? glossLine(words[li]) : [];
      if (gl.length) {
        html += `<p style="${gStyle}">` + gl.map((w) => {
          const c = opts.colors ? (opts.dark ? COLORS_DARK : COLORS_LIGHT)[w.color] : null;
          return c ? `<span style="color:${c}">${esc(w.gloss)}</span>` : esc(w.gloss);
        }).join(" · ") + "</p>";
      }
      return html;
    })
    .join("\n");
  return body;
}

export function toHtmlDocument(lines, opts) {
  return `<!DOCTYPE html>
<html lang="yue-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>JyutpingRuby</title>
<style>
body{font-family:${CJK_FONTS};padding:16px;max-width:900px;margin:auto}
ruby{ruby-position:over;ruby-align:center}
rt{color:#555}
</style>
</head>
<body>
${toRubyHtml(lines, opts)}
</body>
</html>`;
}

/** Texte brut avec lectures entre parenthèses (repli du presse-papiers). */
export function toPlainText(lines, mode, words = null) {
  return lines
    .map((tokens, li) => {
      let s = tokens.map((t) => (t.reading ? `${t.ch}(${formatReading(t.reading, mode)})` : t.ch)).join("");
      const gl = words ? glossLine(words[li]) : [];
      if (gl.length) s += "\n→ " + gl.map((w) => w.gloss).join(" · ");
      return s;
    })
    .join("\n");
}

const xmlEsc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Génère un vrai .docx avec des rubis natifs Word (<w:ruby>). */
export function toDocx(lines, opts) {
  const { mode, baseSize = 24, rubyRatio = 0.5, words = [], translate = false } = opts;
  const hpsGloss = Math.max(16, Math.round(baseSize * 0.55 * 2));
  const hexOf = (c) => (c ? `<w:color w:val="${c.slice(1).toUpperCase()}"/>` : "");
  const hpsBase = Math.round(baseSize * 2); // demi-points
  const hpsRuby = Math.max(12, Math.round(baseSize * rubyRatio * 2));
  const hpsRaise = Math.round(hpsBase * 0.9) + Math.round(hpsRuby * 0.2);
  const fonts = `<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Microsoft JhengHei" w:cs="Arial"/>`;
  const baseRPr = (c) => `<w:rPr>${fonts}${hexOf(c)}<w:sz w:val="${hpsBase}"/><w:szCs w:val="${hpsBase}"/><w:lang w:eastAsia="zh-HK"/></w:rPr>`;
  const rubyRPr = `<w:rPr>${fonts}<w:sz w:val="${hpsRuby}"/><w:szCs w:val="${hpsRuby}"/></w:rPr>`;
  const plainRun = (s, c = null) => `<w:r>${baseRPr(c)}<w:t xml:space="preserve">${xmlEsc(s)}</w:t></w:r>`;

  const paras = lines
    .map((tokens, li) => {
      let out = "";
      let buf = "";
      for (const t of tokens) {
        const r = formatReading(t.reading, mode);
        const c = colorOf(t, opts);
        if (!r) {
          if (c) { if (buf) { out += plainRun(buf); buf = ""; } out += plainRun(t.ch, c); }
          else buf += t.ch;
          continue;
        }
        if (buf) { out += plainRun(buf); buf = ""; }
        out +=
          `<w:r><w:ruby><w:rubyPr><w:rubyAlign w:val="center"/><w:hps w:val="${hpsRuby}"/>` +
          `<w:hpsRaise w:val="${hpsRaise}"/><w:hpsBaseText w:val="${hpsBase}"/><w:lid w:val="zh-HK"/></w:rubyPr>` +
          `<w:rt><w:r>${rubyRPr}<w:t xml:space="preserve">\u2009${xmlEsc(r)}\u2009</w:t></w:r></w:rt>` +
          `<w:rubyBase><w:r>${baseRPr(c)}<w:t>${xmlEsc(t.ch)}</w:t></w:r></w:rubyBase></w:ruby></w:r>`;
      }
      if (buf) out += plainRun(buf);
      let p = `<w:p><w:pPr><w:spacing w:after="${translate ? 0 : 120}" w:line="${Math.round(hpsBase * 10 * 2.1)}" w:lineRule="atLeast"/></w:pPr>${out}</w:p>`;
      const gl = translate ? glossLine(words[li]) : [];
      if (gl.length) {
        const run = (text, c) => `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:i/>${hexOf(c)}<w:sz w:val="${hpsGloss}"/></w:rPr><w:t xml:space="preserve">${xmlEsc(text)}</w:t></w:r>`;
        p += `<w:p><w:pPr><w:spacing w:after="200"/></w:pPr>` + gl.map((w, k) =>
          (k ? run(" · ", null) : "") + run(w.gloss, opts.colors ? COLORS_LIGHT[w.color] : null)).join("") + `</w:p>`;
      }
      return p;
    })
    .join("");

  const W = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"`;
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document ${W}><w:body>${paras}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`;

  const files = [
    {
      name: "[Content_Types].xml",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    },
    {
      name: "_rels/.rels",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    },
    {
      name: "word/_rels/document.xml.rels",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    },
    {
      name: "word/styles.xml",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr>${fonts}<w:sz w:val="${hpsBase}"/><w:lang w:val="fr-FR" w:eastAsia="zh-HK"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`,
    },
    { name: "word/document.xml", data: document },
    {
      name: "docProps/core.xml",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>JyutpingRuby</dc:title><dc:creator>JyutpingRuby</dc:creator></cp:coreProperties>`,
    },
  ];
  return makeZip(files);
}

/** Dessine le texte annoté sur un canvas (export PNG). */
export function toCanvas(lines, opts, doc = document) {
  const { mode, baseSize = 24, rubyRatio = 0.5, dark = false, width = 1080, words = [], translate = false } = opts;
  const scale = 2;
  const basePx = Math.round(baseSize * 1.6);
  const rubyPx = Math.max(10, Math.round(basePx * rubyRatio));
  const pad = 40, gap = Math.round(basePx * 0.12);
  const lineH = Math.round(basePx * 1.25 + rubyPx * 1.4);
  const baseFont = `${basePx}px ${CJK_FONTS}`;
  const rubyFont = `${rubyPx}px Arial, sans-serif`;

  const measure = doc.createElement("canvas").getContext("2d");
  const cells = (tokens) =>
    tokens.map((t) => {
      const r = formatReading(t.reading, mode);
      measure.font = baseFont;
      const bw = measure.measureText(t.ch).width;
      measure.font = rubyFont;
      const rw = r ? measure.measureText(r).width : 0;
      return { ch: t.ch, r, c: colorOf(t, opts), w: Math.max(bw, rw) + (r ? gap : 0) };
    });

  // Retour à la ligne automatique
  const glossPx = Math.max(12, Math.round(basePx * 0.5));
  const glossFont = `italic ${glossPx}px Arial, sans-serif`;
  const glossH = Math.round(glossPx * 1.45);
  const rows = []; // { cells } ou { gloss: [{text, c}] }
  lines.forEach((tokens, li) => {
    const cs = cells(tokens);
    if (!cs.length) { rows.push({ cells: [] }); return; }
    let row = [], x = 0;
    for (const c of cs) {
      if (x + c.w > width - 2 * pad && row.length) { rows.push({ cells: row }); row = []; x = 0; }
      row.push(c); x += c.w;
    }
    rows.push({ cells: row });
    const gl = translate ? glossLine(words[li]) : [];
    if (gl.length) {
      measure.font = glossFont;
      let grow = [], gx = 0;
      gl.forEach((w, k) => {
        const text = (k ? " · " : "") + w.gloss;
        const tw = measure.measureText(text).width;
        if (gx + tw > width - 2 * pad && grow.length) { rows.push({ gloss: grow }); grow = []; gx = 0; }
        grow.push({ text: grow.length ? text : w.gloss, w: tw, c: opts.colors ? (dark ? COLORS_DARK : COLORS_LIGHT)[w.color] : null });
        gx += tw;
      });
      rows.push({ gloss: grow, last: true });
    }
  });
  const rowW = (r) => (r.cells || r.gloss).reduce((s, c) => s + c.w, 0);
  const rowH = (r) => (r.gloss ? glossH + (r.last ? Math.round(glossPx * 0.6) : 0) : lineH);

  const contentW = Math.max(200, ...rows.map(rowW));
  const outW = Math.min(width, Math.ceil(contentW + 2 * pad));
  const canvas = doc.createElement("canvas");
  const height = pad * 2 + rows.reduce((s, r) => s + rowH(r), 0);
  canvas.width = outW * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  ctx.fillStyle = dark ? "#121212" : "#ffffff";
  ctx.fillRect(0, 0, outW, height);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  let y = pad;
  rows.forEach((rowObj) => {
    if (rowObj.gloss) {
      ctx.textAlign = "left";
      ctx.font = glossFont;
      let gx = pad;
      for (const g of rowObj.gloss) {
        ctx.fillStyle = g.c || (dark ? "#cccccc" : "#444444");
        ctx.fillText(g.text, gx, y + glossPx);
        gx += g.w;
      }
      ctx.textAlign = "center";
      y += rowH(rowObj);
      return;
    }
    const row = rowObj.cells;
    const baseY = y + rubyPx * 1.3 + basePx;
    y += lineH;
    let x = pad;
    for (const c of row) {
      const cx = x + c.w / 2;
      ctx.font = baseFont;
      ctx.fillStyle = c.c || (dark ? "#f0f0f0" : "#111111");
      ctx.fillText(c.ch, cx, baseY);
      if (c.r) {
        ctx.font = rubyFont;
        ctx.fillStyle = dark ? "#ffb74d" : "#c0392b";
        ctx.fillText(c.r, cx, baseY - basePx - rubyPx * 0.25);
      }
      x += c.w;
    }
  });
  return canvas;
}
