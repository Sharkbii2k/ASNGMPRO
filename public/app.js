const tabButtons = document.querySelectorAll('.tab-btn');
const tabPanels = document.querySelectorAll('.tab-panel');

for (const btn of tabButtons) {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
}

function switchTab(name) {
  tabButtons.forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  tabPanels.forEach((p) => p.classList.toggle('active', p.id === `tab-${name}`));
  if (name === 'packing') loadPacking();
  if (name === 'history') loadHistory();
}

function renderResult(el, html) {
  el.innerHTML = html;
}

async function handlePdfToImg() {
  const files = document.getElementById('imgFiles').files;
  const result = document.getElementById('imgResult');
  if (!files.length) return renderResult(result, 'Chưa chọn file PDF.');
  const formData = new FormData();
  [...files].forEach((file) => formData.append('files', file));
  renderResult(result, 'Đang xử lý tuần tự từng file để phù hợp Render Free...');
  const res = await fetch('/api/pdf-to-img', { method: 'POST', body: formData });
  const data = await res.json();
  if (!data.ok) return renderResult(result, data.error || 'Có lỗi xảy ra.');
  renderResult(result, `
    <p class="status-ok">Đã tạo ZIP thành công.</p>
    <p>CPT: ${data.summary.CPT || 0} | OP: ${data.summary.OP || 0} | GP: ${data.summary.GP || 0}</p>
    <a href="${data.downloadUrl}" target="_blank">Tải file ZIP</a>
  `);
}

async function handlePdfToExcel() {
  const files = document.getElementById('excelFiles').files;
  const result = document.getElementById('excelResult');
  if (!files.length) return renderResult(result, 'Chưa chọn file PDF.');
  const formData = new FormData();
  [...files].forEach((file) => formData.append('files', file));
  renderResult(result, 'Đang đọc PDF, gộp mã trùng và tính packing...');
  const res = await fetch('/api/pdf-to-excel', { method: 'POST', body: formData });
  const data = await res.json();
  if (!data.ok) return renderResult(result, data.error || 'Có lỗi xảy ra.');
  renderResult(result, `
    <p class="status-ok">Đã tạo Excel thành công.</p>
    <a href="${data.downloadUrl}" target="_blank">Tải file Excel</a>
  `);
}

async function loadPacking() {
  const res = await fetch('/api/packing');
  const data = await res.json();
  renderSingleTable(data.singles || []);
  renderPairTable(data.pairs || []);
}

function renderSingleTable(rows) {
  const table = document.getElementById('singleTable');
  table.innerHTML = `
    <thead><tr><th>STT</th><th>Item</th><th>Rev</th><th>Packing</th><th>Thao tác</th></tr></thead>
    <tbody>
      ${rows.map((r, i) => `
        <tr>
          <td>${i + 1}</td>
          <td>${r.item}</td>
          <td>${r.rev}</td>
          <td>${r.packing}</td>
          <td>
            <button class="ghost-btn" onclick='editSingle(${JSON.stringify(r).replace(/'/g, "&#39;")})'>Sửa</button>
            <button class="danger-btn" onclick='removeSingle("${r._id || r.id}")'>Xóa</button>
          </td>
        </tr>
      `).join('') || '<tr><td colspan="5">Chưa có dữ liệu</td></tr>'}
    </tbody>
  `;
}

function renderPairTable(rows) {
  const table = document.getElementById('pairTable');
  table.innerHTML = `
    <thead><tr><th>STT</th><th>Item 1</th><th>Rev 1</th><th>Item 2</th><th>Rev 2</th><th>Packing</th><th>Thao tác</th></tr></thead>
    <tbody>
      ${rows.map((r, i) => `
        <tr>
          <td>${i + 1}</td>
          <td>${r.item1}</td>
          <td>${r.rev1}</td>
          <td>${r.item2}</td>
          <td>${r.rev2}</td>
          <td>${r.packing}</td>
          <td>
            <button class="ghost-btn" onclick='editPair(${JSON.stringify(r).replace(/'/g, "&#39;")})'>Sửa</button>
            <button class="danger-btn" onclick='removePair("${r._id || r.id}")'>Xóa</button>
          </td>
        </tr>
      `).join('') || '<tr><td colspan="7">Chưa có dữ liệu</td></tr>'}
    </tbody>
  `;
}

function openSingleModal() {
  document.getElementById('singleId').value = '';
  document.getElementById('singleItem').value = '';
  document.getElementById('singleRev').value = '';
  document.getElementById('singlePacking').value = '';
  document.getElementById('singleModal').classList.remove('hidden');
}
function closeSingleModal() { document.getElementById('singleModal').classList.add('hidden'); }
function editSingle(row) {
  openSingleModal();
  document.getElementById('singleId').value = row._id || row.id || '';
  document.getElementById('singleItem').value = row.item || '';
  document.getElementById('singleRev').value = row.rev || '';
  document.getElementById('singlePacking').value = row.packing || '';
}
async function submitSingle() {
  const id = document.getElementById('singleId').value;
  const payload = {
    item: document.getElementById('singleItem').value.trim(),
    rev: document.getElementById('singleRev').value.trim(),
    packing: Number(document.getElementById('singlePacking').value)
  };
  const url = id ? `/api/packing/single/${id}` : '/api/packing/single';
  const method = id ? 'PUT' : 'POST';
  await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  closeSingleModal();
  loadPacking();
}
async function removeSingle(id) {
  if (!confirm('Xóa mã đơn này?')) return;
  await fetch(`/api/packing/single/${id}`, { method: 'DELETE' });
  loadPacking();
}

function openPairModal() {
  document.getElementById('pairId').value = '';
  ['pairItem1','pairRev1','pairItem2','pairRev2','pairPacking'].forEach((id) => document.getElementById(id).value = '');
  document.getElementById('pairModal').classList.remove('hidden');
}
function closePairModal() { document.getElementById('pairModal').classList.add('hidden'); }
function editPair(row) {
  openPairModal();
  document.getElementById('pairId').value = row._id || row.id || '';
  document.getElementById('pairItem1').value = row.item1 || '';
  document.getElementById('pairRev1').value = row.rev1 || '';
  document.getElementById('pairItem2').value = row.item2 || '';
  document.getElementById('pairRev2').value = row.rev2 || '';
  document.getElementById('pairPacking').value = row.packing || '';
}
async function submitPair() {
  const id = document.getElementById('pairId').value;
  const payload = {
    item1: document.getElementById('pairItem1').value.trim(),
    rev1: document.getElementById('pairRev1').value.trim(),
    item2: document.getElementById('pairItem2').value.trim(),
    rev2: document.getElementById('pairRev2').value.trim(),
    packing: Number(document.getElementById('pairPacking').value)
  };
  const url = id ? `/api/packing/pair/${id}` : '/api/packing/pair';
  const method = id ? 'PUT' : 'POST';
  await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  closePairModal();
  loadPacking();
}
async function removePair(id) {
  if (!confirm('Xóa mã đôi này?')) return;
  await fetch(`/api/packing/pair/${id}`, { method: 'DELETE' });
  loadPacking();
}

async function importSingleExcel(event) {
  const file = event.target.files[0];
  if (!file) return;
  const fd = new FormData();
  fd.append('file', file);
  await fetch('/api/packing/import/single', { method: 'POST', body: fd });
  event.target.value = '';
  loadPacking();
}
async function importPairExcel(event) {
  const file = event.target.files[0];
  if (!file) return;
  const fd = new FormData();
  fd.append('file', file);
  await fetch('/api/packing/import/pair', { method: 'POST', body: fd });
  event.target.value = '';
  loadPacking();
}

async function loadHistory() {
  const res = await fetch('/api/history');
  const data = await res.json();
  const wrap = document.getElementById('historyList');
  wrap.innerHTML = (data.history || []).map((item) => `
    <div class="history-item">
      <strong>${item.type}</strong>
      <div>${item.fileName}</div>
      <small>${new Date(item.createdAt).toLocaleString('vi-VN')}</small>
      <div>${item.summary || ''}</div>
      <div><a href="/downloads/${item.fileName}" target="_blank">Tải lại</a></div>
    </div>
  `).join('') || '<div class="history-item">Chưa có lịch sử xử lý.</div>';
}

loadPacking();
