const { createCanvas } = require('@napi-rs/canvas');
const pdfjsLib = require('pdfjs-dist/legacy/build/pdf.mjs');

function normalizeText(text) {
  return String(text || '').replace(/\uFF1A/g, ':').replace(/[ \t]+/g, ' ').replace(/\r/g, '').trim();
}

async function loadPdf(buffer) {
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer), useSystemFonts: true });
  return loadingTask.promise;
}

async function extractPageText(page) {
  const textContent = await page.getTextContent();
  const items = textContent.items.map((item) => ({
    str: item.str,
    x: item.transform[4],
    y: item.transform[5]
  }));

  const grouped = new Map();
  for (const item of items) {
    const yKey = Math.round(item.y * 10) / 10;
    if (!grouped.has(yKey)) grouped.set(yKey, []);
    grouped.get(yKey).push(item);
  }

  const lines = Array.from(grouped.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([, row]) => row.sort((a, b) => a.x - b.x).map((x) => x.str).join(' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  return { text: lines.join('\n'), lines };
}

function extractFirst(pattern, text) {
  const match = text.match(pattern);
  return match ? match[1].trim() : '';
}

function classifyGroup(text) {
  const upper = text.toUpperCase();
  if (/\bC2[- ]?\d+/i.test(upper)) return 'CPT';
  if (/\bC1[- ]?\d+/i.test(upper)) return 'OP';
  if (/\bD2\s*JOB\b/i.test(upper) || /\bGP\s*JOB\b/i.test(upper)) return 'GP';
  return 'UNKNOWN';
}

function parseRows(text) {
  const upperLines = text.split('\n').map((line) => normalizeText(line));
  const rows = [];
  const rowRegex = /^(\d+)\s+(\S+)\s+(\d{9})\s+(\d{2})\s+(\d+)\s+PC\s+([\d.]+)\s+([^\n]+?)\s+So:\s*([^\n]+?)\s+(C\d[- ]?\d+|D2\s*JOB|GP\s*JOB)$/i;

  for (const line of upperLines) {
    const compact = line.replace(/\s+/g, ' ').trim();
    const match = compact.match(rowRegex);
    if (match) {
      rows.push({
        seq: Number(match[1]),
        poNo: match[2],
        itemNo: match[3],
        rev: match[4],
        qty: Number(match[5]),
        packingSpec: match[7].trim(),
        lineNo: match[9].trim().replace(/\s+/g, ' ')
      });
      continue;
    }

    const fallback = compact.match(/(\d{9})\s+(\d{2})\s+(\d+)\s+PC.*?(C\d[- ]?\d+|D2\s*JOB|GP\s*JOB)$/i);
    if (fallback) {
      rows.push({
        seq: rows.length + 1,
        poNo: '',
        itemNo: fallback[1],
        rev: fallback[2],
        qty: Number(fallback[3]),
        packingSpec: '',
        lineNo: fallback[4].trim().replace(/\s+/g, ' ')
      });
    }
  }

  return rows;
}

function mergeRows(rows) {
  const map = new Map();
  for (const row of rows) {
    const key = `${row.itemNo}__${row.rev}`;
    if (!map.has(key)) {
      map.set(key, { ...row });
    } else {
      const current = map.get(key);
      current.qty += row.qty;
      current.lineNo = current.lineNo || row.lineNo;
      if (!current.packingSpec && row.packingSpec) current.packingSpec = row.packingSpec;
    }
  }
  return Array.from(map.values());
}

async function parsePdf(buffer, originalName) {
  const pdf = await loadPdf(buffer);
  const allLines = [];
  for (let i = 1; i <= pdf.numPages; i += 1) {
    const page = await pdf.getPage(i);
    const pageText = await extractPageText(page);
    allLines.push(...pageText.lines);
  }
  const text = allLines.join('\n');
  const asnNo = extractFirst(/ASN No:\s*([A-Z0-9-]+)/i, text) || originalName.replace(/\.pdf$/i, '');
  const eta = extractFirst(/ETA:\s*([0-9]{4}-[0-9]{2}-[0-9]{2}\s+[0-9]{2}:[0-9]{2})/i, text);
  const etd = extractFirst(/ETD:\s*([0-9]{4}-[0-9]{2}-[0-9]{2}\s+[0-9]{2}:[0-9]{2})/i, text);
  const rows = mergeRows(parseRows(text));
  const group = classifyGroup(text || rows.map((r) => r.lineNo).join(' '));
  return {
    asnNo,
    eta,
    etd,
    group,
    text,
    rows,
    pageCount: pdf.numPages
  };
}

async function renderPdfPageToPng(buffer, pageNumber = 1, scale = 2.8) {
  const pdf = await loadPdf(buffer);
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  const ctx = canvas.getContext('2d');

  await page.render({
    canvasContext: ctx,
    viewport,
    canvas
  }).promise;

  return canvas.toBuffer('image/png');
}

module.exports = {
  parsePdf,
  renderPdfPageToPng,
  classifyGroup
};
