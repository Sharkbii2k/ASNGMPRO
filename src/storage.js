const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

const dataDir = path.join(__dirname, '..', 'data');
const fallbackPath = path.join(dataDir, 'packing.json');

if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
if (!fs.existsSync(fallbackPath)) {
  fs.writeFileSync(
    fallbackPath,
    JSON.stringify({ singles: [], pairs: [], history: [] }, null, 2),
    'utf8'
  );
}

let useMongo = false;
let SingleModel = null;
let PairModel = null;
let HistoryModel = null;

async function initStorage() {
  const uri = process.env.MONGODB_URI;
  if (!uri) return { mode: 'json' };
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });

    const singleSchema = new mongoose.Schema(
      {
        item: { type: String, required: true, index: true },
        rev: { type: String, required: true },
        packing: { type: Number, required: true, min: 1 }
      },
      { timestamps: true }
    );
    singleSchema.index({ item: 1, rev: 1 }, { unique: true });

    const pairSchema = new mongoose.Schema(
      {
        item1: { type: String, required: true },
        rev1: { type: String, required: true },
        item2: { type: String, required: true },
        rev2: { type: String, required: true },
        packing: { type: Number, required: true, min: 1 }
      },
      { timestamps: true }
    );
    pairSchema.index({ item1: 1, rev1: 1, item2: 1, rev2: 1 }, { unique: true });

    const historySchema = new mongoose.Schema(
      {
        type: { type: String, required: true },
        fileName: { type: String, required: true },
        summary: { type: String, default: '' },
        createdAt: { type: Date, default: Date.now }
      },
      { versionKey: false }
    );

    SingleModel = mongoose.models.PackingSingle || mongoose.model('PackingSingle', singleSchema);
    PairModel = mongoose.models.PackingPair || mongoose.model('PackingPair', pairSchema);
    HistoryModel = mongoose.models.ProcessHistory || mongoose.model('ProcessHistory', historySchema);
    useMongo = true;
    return { mode: 'mongo' };
  } catch (error) {
    console.error('MongoDB unavailable, fallback to JSON storage:', error.message);
    useMongo = false;
    return { mode: 'json', error: error.message };
  }
}

function readFallback() {
  return JSON.parse(fs.readFileSync(fallbackPath, 'utf8'));
}

function writeFallback(data) {
  fs.writeFileSync(fallbackPath, JSON.stringify(data, null, 2), 'utf8');
}

function normalizeRev(rev) {
  return String(rev || '').trim().padStart(2, '0');
}

function normalizeItem(item) {
  return String(item || '').trim();
}

async function getPackingData() {
  if (useMongo) {
    const [singles, pairs] = await Promise.all([
      SingleModel.find().sort({ item: 1, rev: 1 }).lean(),
      PairModel.find().sort({ item1: 1, rev1: 1 }).lean()
    ]);
    return { singles, pairs };
  }
  const data = readFallback();
  return { singles: data.singles, pairs: data.pairs };
}

async function addSingle(entry) {
  const payload = {
    item: normalizeItem(entry.item),
    rev: normalizeRev(entry.rev),
    packing: Number(entry.packing)
  };
  if (useMongo) {
    const result = await SingleModel.findOneAndUpdate(
      { item: payload.item, rev: payload.rev },
      payload,
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
    return result;
  }
  const data = readFallback();
  const idx = data.singles.findIndex((x) => x.item === payload.item && x.rev === payload.rev);
  if (idx >= 0) data.singles[idx] = { ...data.singles[idx], ...payload };
  else data.singles.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), ...payload });
  writeFallback(data);
  return payload;
}

async function updateSingle(id, entry) {
  const payload = {
    item: normalizeItem(entry.item),
    rev: normalizeRev(entry.rev),
    packing: Number(entry.packing)
  };
  if (useMongo) {
    return SingleModel.findByIdAndUpdate(id, payload, { new: true }).lean();
  }
  const data = readFallback();
  const idx = data.singles.findIndex((x) => x.id === id);
  if (idx < 0) return null;
  data.singles[idx] = { ...data.singles[idx], ...payload };
  writeFallback(data);
  return data.singles[idx];
}

async function deleteSingle(id) {
  if (useMongo) {
    await SingleModel.findByIdAndDelete(id);
    return true;
  }
  const data = readFallback();
  data.singles = data.singles.filter((x) => x.id !== id);
  writeFallback(data);
  return true;
}

async function addPair(entry) {
  const payload = {
    item1: normalizeItem(entry.item1),
    rev1: normalizeRev(entry.rev1),
    item2: normalizeItem(entry.item2),
    rev2: normalizeRev(entry.rev2),
    packing: Number(entry.packing)
  };
  if (useMongo) {
    const result = await PairModel.findOneAndUpdate(
      { item1: payload.item1, rev1: payload.rev1, item2: payload.item2, rev2: payload.rev2 },
      payload,
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
    return result;
  }
  const data = readFallback();
  const idx = data.pairs.findIndex((x) => x.item1 === payload.item1 && x.rev1 === payload.rev1 && x.item2 === payload.item2 && x.rev2 === payload.rev2);
  if (idx >= 0) data.pairs[idx] = { ...data.pairs[idx], ...payload };
  else data.pairs.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), ...payload });
  writeFallback(data);
  return payload;
}

async function updatePair(id, entry) {
  const payload = {
    item1: normalizeItem(entry.item1),
    rev1: normalizeRev(entry.rev1),
    item2: normalizeItem(entry.item2),
    rev2: normalizeRev(entry.rev2),
    packing: Number(entry.packing)
  };
  if (useMongo) {
    return PairModel.findByIdAndUpdate(id, payload, { new: true }).lean();
  }
  const data = readFallback();
  const idx = data.pairs.findIndex((x) => x.id === id);
  if (idx < 0) return null;
  data.pairs[idx] = { ...data.pairs[idx], ...payload };
  writeFallback(data);
  return data.pairs[idx];
}

async function deletePair(id) {
  if (useMongo) {
    await PairModel.findByIdAndDelete(id);
    return true;
  }
  const data = readFallback();
  data.pairs = data.pairs.filter((x) => x.id !== id);
  writeFallback(data);
  return true;
}

async function addHistory(entry) {
  const payload = {
    type: String(entry.type || ''),
    fileName: String(entry.fileName || ''),
    summary: String(entry.summary || ''),
    createdAt: new Date()
  };
  if (useMongo) {
    await HistoryModel.create(payload);
    return;
  }
  const data = readFallback();
  data.history.unshift({ id: Date.now().toString(36), ...payload });
  data.history = data.history.slice(0, 100);
  writeFallback(data);
}

async function getHistory() {
  if (useMongo) {
    return HistoryModel.find().sort({ createdAt: -1 }).limit(100).lean();
  }
  return readFallback().history || [];
}

module.exports = {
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
};
