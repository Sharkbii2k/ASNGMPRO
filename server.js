require('dotenv').config();
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const JSZip = require('jszip');
const XLSX = require('xlsx');
const {
  initStorage,
  getPackingData,
  addSingle,
  updateSingle,
  deleteSingle,
  addPair,
  updatePair,
  deletePair,
  addHistory,
  getHistory,
  normalizeRev,
  normalizeItem
} = require('./src/storage');
const { parsePdf, renderPdfPageToPng } = require('./src/pdf');
const { createExcelBuffer } = require('./src/excel');

const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });
const PORT = process.env.PORT || 3000;
const outputDir = path.join(__dirname, 'output');
const tempDir = path.join(__dirname, 'temp');
if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });
if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/downloads', express.static(outputDir));

function safeFileName(value) {
  return String(value || 'file').replace(/[^a-zA-Z0-9_-]+/g, '_');
}

function buildPublicUrl(fileName) {
  const base = process.env.BASE_URL || `http://localhost:${PORT}`;
  return `${base.replace(/\/$/, '')}/downloads/${fileName}`;
}

async function processPdfFiles(files) {
  const docs = [];
  for (const file of files) {
    const doc = await parsePdf(file.buffer, file.originalname);
    docs.push({ ...doc, originalName: file.originalname });
  }
  return docs;
}

app.get('/api/health', async (req, res) => {
  const packing = await getPackingData();
  res.json({ ok: true, singles: packing.singles.length, pairs: packing.pairs.length });
});

app.get('/api/packing', async (req, res) => {
  res.json(await getPackingData());
});

app.post('/api/packing/single', async (req, res) => {
  const result = await addSingle(req.body);
  res.json({ ok: true, data: result });
});

app.put('/api/packing/single/:id', async (req, res) => {
  const result = await updateSingle(req.params.id, req.body);
  if (!result) return res.status(404).json({ ok: false, error: 'Không tìm thấy mã đơn' });
  res.json({ ok: true, data: result });
});

app.delete('/api/packing/single/:id', async (req, res) => {
  await deleteSingle(req.params.id);
  res.json({ ok: true });
});

app.post('/api/packing/pair', async (req, res) => {
  const result = await addPair(req.body);
  res.json({ ok: true, data: result });
});

app.put('/api/packing/pair/:id', async (req, res) => {
  const result = await updatePair(req.params.id, req.body);
  if (!result) return res.status(404).json({ ok: false, error: 'Không tìm thấy mã đôi' });
  res.json({ ok: true, data: result });
});

app.delete('/api/packing/pair/:id', async (req, res) => {
  await deletePair(req.params.id);
  res.json({ ok: true });
});

app.post('/api/packing/import/single', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ ok: false, error: 'Thiếu file Excel' });
  const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
  let count = 0;
  for (const row of rows) {
    const item = row.item || row.Item || row['ITEM'] || row['Item'];
    const rev = row.rev || row.Rev || row['REV'];
    const packing = row.packing || row.Packing || row['PACKING'];
    if (!item || !rev || !packing) continue;
    await addSingle({ item: normalizeItem(item), rev: normalizeRev(rev), packing: Number(packing) });
    count += 1;
  }
  res.json({ ok: true, imported: count });
});

app.post('/api/packing/import/pair', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ ok: false, error: 'Thiếu file Excel' });
  const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
  let count = 0;
  for (const row of rows) {
    const item1 = row.item1 || row.Item1 || row['ITEM1'] || row['Item 1'];
    const rev1 = row.rev1 || row.Rev1 || row['REV1'] || row['Rev 1'];
    const item2 = row.item2 || row.Item2 || row['ITEM2'] || row['Item 2'];
    const rev2 = row.rev2 || row.Rev2 || row['REV2'] || row['Rev 2'];
    const packing = row.packing || row.Packing || row['PACKING'];
    if (!item1 || !rev1 || !item2 || !rev2 || !packing) continue;
    await addPair({ item1, rev1, item2, rev2, packing: Number(packing) });
    count += 1;
  }
  res.json({ ok: true, imported: count });
});

app.post('/api/pdf-to-img', upload.array('files', 50), async (req, res) => {
  try {
    const files = req.files || [];
    if (!files.length) return res.status(400).json({ ok: false, error: 'Chưa có file PDF' });

    const zip = new JSZip();
    const summary = { CPT: 0, OP: 0, GP: 0, UNKNOWN: 0 };

    for (const file of files) {
      const doc = await parsePdf(file.buffer, file.originalname);
      const folder = zip.folder(doc.group === 'UNKNOWN' ? 'GP' : doc.group);
      const imageBuffer = await renderPdfPageToPng(file.buffer, 1, 2.8);
      const imageName = `${safeFileName(doc.asnNo || file.originalname.replace(/\.pdf$/i, ''))}.png`;
      folder.file(imageName, imageBuffer);
      summary[doc.group] = (summary[doc.group] || 0) + 1;
    }

    const fileName = `asn_images_${Date.now()}.zip`;
    const fullPath = path.join(outputDir, fileName);
    const content = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    fs.writeFileSync(fullPath, content);

    await addHistory({
      type: 'PDF_TO_IMG',
      fileName,
      summary: `CPT: ${summary.CPT}, OP: ${summary.OP}, GP: ${summary.GP}`
    });

    res.json({ ok: true, fileName, downloadUrl: buildPublicUrl(fileName), summary });
  } catch (error) {
    console.error(error);
    res.status(500).json({ ok: false, error: error.message || 'Lỗi xử lý PDF to IMG' });
  }
});

app.post('/api/pdf-to-excel', upload.array('files', 50), async (req, res) => {
  try {
    const files = req.files || [];
    if (!files.length) return res.status(400).json({ ok: false, error: 'Chưa có file PDF' });
    const docs = await processPdfFiles(files);
    const packingData = await getPackingData();
    const buffer = await createExcelBuffer(docs, packingData);
    const fileName = `asn_excel_${Date.now()}.xlsx`;
    const fullPath = path.join(outputDir, fileName);
    fs.writeFileSync(fullPath, Buffer.from(buffer));

    await addHistory({
      type: 'PDF_TO_EXCEL',
      fileName,
      summary: `${docs.length} PDF | CPT ${docs.filter((d) => d.group === 'CPT').length} | OP ${docs.filter((d) => d.group === 'OP').length} | GP ${docs.filter((d) => d.group === 'GP').length}`
    });

    res.json({ ok: true, fileName, downloadUrl: buildPublicUrl(fileName) });
  } catch (error) {
    console.error(error);
    res.status(500).json({ ok: false, error: error.message || 'Lỗi xử lý PDF to EXCEL' });
  }
});

app.get('/api/history', async (req, res) => {
  res.json({ ok: true, history: await getHistory() });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

initStorage().finally(() => {
  app.listen(PORT, () => {
    console.log(`ASN Tool GM running on port ${PORT}`);
  });
});
