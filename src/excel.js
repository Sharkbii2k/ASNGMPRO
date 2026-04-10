const ExcelJS = require('exceljs');

const GROUPS = ['CPT', 'OP', 'GP'];

function addSheetBase(workbook, name) {
  const ws = workbook.addWorksheet(name, {
    views: [{ state: 'frozen', ySplit: 1 }],
    pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1 }
  });
  ws.columns = [
    { header: 'STT', key: 'stt', width: 8 },
    { header: 'Item No', key: 'itemNo', width: 18 },
    { header: 'Rev', key: 'rev', width: 10 },
    { header: 'Qty', key: 'qty', width: 12 },
    { header: 'Packing', key: 'packing', width: 12 },
    { header: 'Số thùng', key: 'cartons', width: 14 },
    { header: 'Lẻ', key: 'loose', width: 12 },
    { header: 'Line No', key: 'lineNo', width: 16 }
  ];
  return ws;
}

function styleTableHeader(row) {
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1D3557' }
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF9BB1D1' } },
      left: { style: 'thin', color: { argb: 'FF9BB1D1' } },
      bottom: { style: 'thin', color: { argb: 'FF9BB1D1' } },
      right: { style: 'thin', color: { argb: 'FF9BB1D1' } }
    };
  });
}

function styleDataRow(row, isAlt = false) {
  row.height = 22;
  row.eachCell((cell, colNumber) => {
    cell.alignment = { horizontal: colNumber === 2 || colNumber === 8 ? 'left' : 'center', vertical: 'middle' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFD1D9E6' } },
      left: { style: 'thin', color: { argb: 'FFD1D9E6' } },
      bottom: { style: 'thin', color: { argb: 'FFD1D9E6' } },
      right: { style: 'thin', color: { argb: 'FFD1D9E6' } }
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: isAlt ? 'FFF6F8FC' : 'FFFFFFFF' }
    };
  });
}

function buildPackingMaps(packingData) {
  const singleMap = new Map();
  const pairMap = new Map();
  for (const single of packingData.singles || []) {
    singleMap.set(`${single.item}__${String(single.rev).padStart(2, '0')}`, Number(single.packing));
  }
  for (const pair of packingData.pairs || []) {
    const key1 = `${pair.item1}__${String(pair.rev1).padStart(2, '0')}__${pair.item2}__${String(pair.rev2).padStart(2, '0')}`;
    const key2 = `${pair.item2}__${String(pair.rev2).padStart(2, '0')}__${pair.item1}__${String(pair.rev1).padStart(2, '0')}`;
    pairMap.set(key1, Number(pair.packing));
    pairMap.set(key2, Number(pair.packing));
  }
  return { singleMap, pairMap };
}

function applyPacking(rows, packingData) {
  const { singleMap, pairMap } = buildPackingMaps(packingData);
  const prepared = rows.map((row) => ({ ...row, packing: '', cartons: 0, loose: 0, pairId: '' }));

  const used = new Set();
  for (let i = 0; i < prepared.length; i += 1) {
    if (used.has(i)) continue;
    const a = prepared[i];
    for (let j = i + 1; j < prepared.length; j += 1) {
      if (used.has(j)) continue;
      const b = prepared[j];
      const key = `${a.itemNo}__${a.rev}__${b.itemNo}__${b.rev}`;
      if (pairMap.has(key)) {
        const packing = Number(pairMap.get(key));
        a.packing = packing;
        b.packing = packing;
        a.cartons = Math.floor(a.qty / packing);
        b.cartons = Math.floor(b.qty / packing);
        a.loose = a.qty % packing;
        b.loose = b.qty % packing;
        const pairId = `${a.itemNo}-${a.rev}__${b.itemNo}-${b.rev}`;
        a.pairId = pairId;
        b.pairId = pairId;
        used.add(i);
        used.add(j);
        break;
      }
    }
  }

  for (let i = 0; i < prepared.length; i += 1) {
    const row = prepared[i];
    if (row.packing) continue;
    const packing = Number(singleMap.get(`${row.itemNo}__${row.rev}`) || 0);
    row.packing = packing || '';
    if (packing > 0) {
      row.cartons = Math.floor(row.qty / packing);
      row.loose = row.qty % packing;
    }
  }

  let totalCartonsEven = 0;
  let totalLooseCartons = 0;
  const countedPairs = new Set();

  for (const row of prepared) {
    totalCartonsEven += Number(row.cartons || 0);
    if (row.pairId) {
      if (countedPairs.has(row.pairId)) continue;
      countedPairs.add(row.pairId);
      const pairRows = prepared.filter((x) => x.pairId === row.pairId);
      if (pairRows.some((x) => Number(x.loose || 0) > 0)) totalLooseCartons += 1;
    } else if (Number(row.loose || 0) > 0) {
      totalLooseCartons += 1;
    }
  }

  return {
    rows: prepared,
    totals: {
      evenCartons: totalCartonsEven,
      looseCartons: totalLooseCartons,
      totalCartons: totalCartonsEven + totalLooseCartons
    }
  };
}

async function createExcelBuffer(processedDocs, packingData) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'OpenAI';
  workbook.company = 'ASN Tool GM';
  workbook.created = new Date();

  const sheets = {};
  for (const name of GROUPS) sheets[name] = addSheetBase(workbook, name);

  for (const group of GROUPS) {
    const docs = processedDocs.filter((doc) => doc.group === group);
    const ws = sheets[group];
    let currentRow = 1;

    if (docs.length === 0) {
      ws.mergeCells(currentRow, 1, currentRow, 8);
      const cell = ws.getCell(currentRow, 1);
      cell.value = `Không có dữ liệu nhóm ${group}`;
      cell.font = { italic: true, size: 12, bold: true };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      currentRow += 2;
      continue;
    }

    for (const doc of docs) {
      const { rows, totals } = applyPacking(doc.rows, packingData);

      ws.mergeCells(currentRow, 1, currentRow, 8);
      const asnCell = ws.getCell(currentRow, 1);
      asnCell.value = `ASN No: ${doc.asnNo}`;
      asnCell.font = { bold: true, size: 14, color: { argb: 'FFD4AF37' } };
      asnCell.alignment = { horizontal: 'center', vertical: 'middle' };
      asnCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF111827' } };
      currentRow += 1;

      ws.mergeCells(currentRow, 1, currentRow, 8);
      const etaCell = ws.getCell(currentRow, 1);
      etaCell.value = `ETA: ${doc.eta || ''}`;
      etaCell.font = { bold: true, size: 12, color: { argb: 'FF1D3557' } };
      etaCell.alignment = { horizontal: 'left', vertical: 'middle' };
      etaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EEF9' } };
      currentRow += 1;

      const headerRow = ws.getRow(currentRow);
      headerRow.values = ['STT', 'Item No', 'Rev', 'Qty', 'Packing', 'Số thùng', 'Lẻ', 'Line No'];
      styleTableHeader(headerRow);
      currentRow += 1;

      rows.forEach((row, index) => {
        const excelRow = ws.getRow(currentRow);
        excelRow.values = [
          index + 1,
          row.itemNo,
          row.rev,
          row.qty,
          row.packing || '',
          row.cartons,
          row.loose,
          row.lineNo
        ];
        styleDataRow(excelRow, index % 2 === 0);
        currentRow += 1;
      });

      const totalLabels = [
        ['Tổng thùng chẵn', totals.evenCartons],
        ['Tổng thùng lẻ', totals.looseCartons],
        ['Tổng số thùng', totals.totalCartons]
      ];

      for (const [label, value] of totalLabels) {
        ws.mergeCells(currentRow, 1, currentRow, 5);
        const labelCell = ws.getCell(currentRow, 1);
        labelCell.value = label;
        labelCell.font = { bold: true };
        labelCell.alignment = { horizontal: 'right', vertical: 'middle' };
        labelCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F4F6' } };
        for (let c = 1; c <= 5; c += 1) {
          ws.getCell(currentRow, c).border = {
            top: { style: 'thin', color: { argb: 'FFD1D9E6' } },
            left: { style: 'thin', color: { argb: 'FFD1D9E6' } },
            bottom: { style: 'thin', color: { argb: 'FFD1D9E6' } },
            right: { style: 'thin', color: { argb: 'FFD1D9E6' } }
          };
        }
        const valueCell = ws.getCell(currentRow, 6);
        valueCell.value = value;
        valueCell.font = { bold: true, color: { argb: label === 'Tổng số thùng' ? 'FFD97706' : 'FF111827' } };
        valueCell.alignment = { horizontal: 'center', vertical: 'middle' };
        valueCell.border = {
          top: { style: 'thin', color: { argb: 'FFD1D9E6' } },
          left: { style: 'thin', color: { argb: 'FFD1D9E6' } },
          bottom: { style: 'thin', color: { argb: 'FFD1D9E6' } },
          right: { style: 'thin', color: { argb: 'FFD1D9E6' } }
        };
        currentRow += 1;
      }

      currentRow += 2;
    }
  }

  return workbook.xlsx.writeBuffer();
}

module.exports = {
  createExcelBuffer,
  applyPacking
};
