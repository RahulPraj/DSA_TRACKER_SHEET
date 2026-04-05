/* ═══════════════════════════════════════════════
   DSA Tracker — app.js
   • localStorage persistence (survives offline)
   • File / image attach (base64 in storage)
   • Notion link embed
   • Excel export (SheetJS)
   • JSON backup + restore
   • Service Worker registration for full offline
═══════════════════════════════════════════════ */

const STORE_KEY = 'dsa_tracker_v3';
const THEME_KEY = 'dsa_tracker_theme';

let rows      = JSON.parse(localStorage.getItem(STORE_KEY) || '[]');
let nextId    = rows.length ? Math.max(...rows.map(r => r.id)) + 1 : 1;
let diffSel   = 'easy';
let editId    = null;
let openSolId = null;

// Temp file holders while modal is open
let pendingSolFile  = null; // { name, size, type, data(base64) }
let pendingHintFile = null;

/* ─── Helpers ──────────────────────────────── */
const today   = () => new Date().toISOString().slice(0, 10);
const persist = () => localStorage.setItem(STORE_KEY, JSON.stringify(rows));
const cap     = s  => s.charAt(0).toUpperCase() + s.slice(1);
const esc     = s  => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const fmtDate = d  => { if (!d) return '—'; const [y,m,day]=d.split('-'); return `${day}/${m}/${y.slice(2)}`; };
const fmtSize = b  => b > 1048576 ? (b/1048576).toFixed(1)+' MB' : b > 1024 ? (b/1024).toFixed(0)+' KB' : b+' B';

function fileIcon(type='') {
  if (type.startsWith('image/')) return '🖼️';
  if (type === 'application/pdf') return '📄';
  if (type.includes('zip') || type.includes('compressed')) return '🗜️';
  return '📎';
}

/* ─── Theme ────────────────────────────────── */
(function initTheme() {
  if (localStorage.getItem(THEME_KEY) === 'light') {
    document.body.classList.add('light');
    document.getElementById('theme-icon').textContent = '☀️';
  }
})();

function toggleTheme() {
  const isLight = document.body.classList.toggle('light');
  localStorage.setItem(THEME_KEY, isLight ? 'light' : 'dark');
  document.getElementById('theme-icon').textContent = isLight ? '☀️' : '🌙';
}

/* ─── Offline detection ────────────────────── */
function updateOnlineStatus() {
  const pill = document.getElementById('offline-pill');
  pill.style.display = navigator.onLine ? 'none' : 'flex';
}
window.addEventListener('online',  updateOnlineStatus);
window.addEventListener('offline', updateOnlineStatus);
updateOnlineStatus();

/* ─── Service Worker ───────────────────────── */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

/* ─── Streak ───────────────────────────────── */
function calcStreak() {
  const doneDates = [...new Set(rows.filter(r => r.done).map(r => r.date))].sort().reverse();
  if (!doneDates.length) return 0;
  let streak = 0;
  const cursor = new Date(); cursor.setHours(0,0,0,0);
  for (let i = 0; i < 365; i++) {
    const s = cursor.toISOString().slice(0,10);
    if (doneDates.includes(s)) { streak++; cursor.setDate(cursor.getDate()-1); }
    else if (i === 0) { cursor.setDate(cursor.getDate()-1); }
    else break;
  }
  return streak;
}

/* ─── Diff picker ──────────────────────────── */
function pickDiff(d) {
  diffSel = d;
  document.querySelectorAll('.dp').forEach(el => {
    el.classList.remove('active-easy','active-med','active-hard');
    const map = { easy:'active-easy', medium:'active-med', hard:'active-hard' };
    if (el.dataset.d === d) el.classList.add(map[d]);
  });
}

/* ─── File reading ─────────────────────────── */
function readFileAsBase64(file) {
  return new Promise((res, rej) => {
    const reader = new FileReader();
    reader.onload  = e => res(e.target.result); // full data-url
    reader.onerror = rej;
    reader.readAsDataURL(file);
  });
}

function showFilePreview(containerId, fileObj, onRemove) {
  const el = document.getElementById(containerId);
  if (!fileObj) { el.style.display = 'none'; return; }
  el.style.display = 'flex';
  el.innerHTML = `
    <span class="file-preview-icon">${fileIcon(fileObj.type)}</span>
    <span class="file-preview-name">${esc(fileObj.name)}</span>
    <span class="file-preview-size">${fmtSize(fileObj.size)}</span>
    <button class="file-remove-btn" onclick="(${onRemove.toString()})()">Remove</button>
  `;
}

/* ─── Drop zone events ─────────────────────── */
function onDragOver(e) {
  e.preventDefault();
  e.currentTarget.classList.add('drag-over');
}

async function onDrop(e, kind) {
  e.preventDefault();
  e.currentTarget.classList.remove('drag-over');
  const file = e.dataTransfer.files[0];
  if (!file) return;
  await processFile(file, kind);
}

async function onFileChange(e, kind) {
  const file = e.target.files[0];
  if (!file) return;
  await processFile(file, kind);
  e.target.value = '';
}

async function processFile(file, kind) {
  try {
    const data = await readFileAsBase64(file);
    const obj  = { name: file.name, size: file.size, type: file.type, data };
    if (kind === 'sol') {
      pendingSolFile = obj;
      showFilePreview('sol-file-preview', obj, () => { pendingSolFile = null; showFilePreview('sol-file-preview', null); document.getElementById('sol-drop-text').textContent = 'Click or drag & drop any file'; });
      document.getElementById('sol-drop-text').textContent = file.name;
    } else {
      pendingHintFile = obj;
      showFilePreview('hint-file-preview', obj, () => { pendingHintFile = null; showFilePreview('hint-file-preview', null); document.getElementById('hint-drop-text').textContent = 'Click or drag & drop an image or file'; });
      document.getElementById('hint-drop-text').textContent = file.name;
    }
  } catch(err) {
    alert('Could not read file. It may be too large for browser storage.');
  }
}

/* ─── Modal open/close ─────────────────────── */
function openModal() {
  editId = null; diffSel = 'easy';
  pendingSolFile = null; pendingHintFile = null;
  document.getElementById('f-date').value  = today();
  document.getElementById('f-name').value  = '';
  document.getElementById('f-plat').value  = 'LeetCode';
  document.getElementById('f-link').value  = '';
  document.getElementById('f-sol').value   = '';
  document.getElementById('f-notion').value= '';
  document.getElementById('f-hint').value  = '';
  document.getElementById('m-title').textContent = 'Add question';
  document.getElementById('sol-file-preview').style.display  = 'none';
  document.getElementById('hint-file-preview').style.display = 'none';
  document.getElementById('sol-drop-text').textContent  = 'Click or drag & drop any file';
  document.getElementById('hint-drop-text').textContent = 'Click or drag & drop an image or file';
  pickDiff('easy');
  document.getElementById('modal-overlay').classList.add('open');
  setTimeout(() => document.getElementById('f-name').focus(), 80);
}

function closeModal() {
  document.getElementById('modal-overlay').classList.remove('open');
}

/* ─── Save row ─────────────────────────────── */
function saveRow() {
  const name = document.getElementById('f-name').value.trim();
  if (!name) { document.getElementById('f-name').focus(); return; }

  const data = {
    date:     document.getElementById('f-date').value,
    name,
    diff:     diffSel,
    platform: document.getElementById('f-plat').value,
    link:     document.getElementById('f-link').value.trim(),
    sol:      document.getElementById('f-sol').value.trim(),
    notion:   document.getElementById('f-notion').value.trim(),
    hint:     document.getElementById('f-hint').value.trim(),
    solFile:  pendingSolFile  || null,
    hintFile: pendingHintFile || null,
  };

  if (editId !== null) {
    const idx = rows.findIndex(r => r.id === editId);
    if (idx !== -1) {
      const prev = rows[idx];
      rows[idx] = {
        ...prev, ...data,
        done: prev.done,
        // keep old files if no new one provided
        solFile:  pendingSolFile  !== null ? pendingSolFile  : prev.solFile  || null,
        hintFile: pendingHintFile !== null ? pendingHintFile : prev.hintFile || null,
      };
    }
  } else {
    rows.unshift({ id: nextId++, done: false, ...data });
  }

  persist(); closeModal(); render();
}

/* ─── Row actions ──────────────────────────── */
function toggleDone(id) {
  const r = rows.find(r => r.id === id);
  if (r) { r.done = !r.done; persist(); render(); }
}

function cycleDiff(id) {
  const r = rows.find(r => r.id === id); if (!r) return;
  const o = ['easy','medium','hard'];
  r.diff = o[(o.indexOf(r.diff)+1)%3];
  persist(); render();
}

function editRow(id) {
  const r = rows.find(r => r.id === id); if (!r) return;
  editId = id; diffSel = r.diff;
  pendingSolFile  = null;
  pendingHintFile = null;
  document.getElementById('f-date').value   = r.date;
  document.getElementById('f-name').value   = r.name;
  document.getElementById('f-plat').value   = r.platform;
  document.getElementById('f-link').value   = r.link    || '';
  document.getElementById('f-sol').value    = r.sol     || '';
  document.getElementById('f-notion').value = r.notion  || '';
  document.getElementById('f-hint').value   = r.hint    || '';
  document.getElementById('m-title').textContent = 'Edit question';
  // show existing files
  if (r.solFile) {
    showFilePreview('sol-file-preview', r.solFile, () => { pendingSolFile = {_remove:true}; showFilePreview('sol-file-preview', null); document.getElementById('sol-drop-text').textContent = 'Click or drag & drop any file'; });
    document.getElementById('sol-drop-text').textContent = r.solFile.name;
  } else {
    document.getElementById('sol-file-preview').style.display = 'none';
    document.getElementById('sol-drop-text').textContent = 'Click or drag & drop any file';
  }
  if (r.hintFile) {
    showFilePreview('hint-file-preview', r.hintFile, () => { pendingHintFile = {_remove:true}; showFilePreview('hint-file-preview', null); document.getElementById('hint-drop-text').textContent = 'Click or drag & drop an image or file'; });
    document.getElementById('hint-drop-text').textContent = r.hintFile.name;
  } else {
    document.getElementById('hint-file-preview').style.display = 'none';
    document.getElementById('hint-drop-text').textContent = 'Click or drag & drop an image or file';
  }
  pickDiff(r.diff);
  document.getElementById('modal-overlay').classList.add('open');
}

function delRow(id) {
  if (!confirm('Delete this question? This cannot be undone.')) return;
  if (openSolId === id) closeSol();
  rows = rows.filter(r => r.id !== id);
  persist(); render();
}

/* ─── Solution viewer ──────────────────────── */
function showSol(id) {
  const r = rows.find(r => r.id === id); if (!r) return;
  openSolId = id;
  document.getElementById('sp-title').textContent = r.name + ' — viewer';
  document.getElementById('sp-meta').innerHTML =
    `<span><strong>${fmtDate(r.date)}</strong></span>
     <span><strong>${cap(r.diff)}</strong></span>
     <span><strong>${esc(r.platform)}</strong></span>`;

  // Code
  const codeWrap = document.getElementById('sp-code-wrap');
  if (r.sol) {
    document.getElementById('sp-code').textContent = r.sol;
    codeWrap.style.display = 'block';
  } else {
    codeWrap.style.display = 'none';
  }

  // Solution file
  const solFileWrap = document.getElementById('sp-sol-file-wrap');
  if (r.solFile && !r.solFile._remove) {
    solFileWrap.style.display = 'block';
    document.getElementById('sp-sol-file-content').innerHTML = renderAttachedFile(r.solFile);
  } else {
    solFileWrap.style.display = 'none';
  }

  // Notion
  const notionWrap = document.getElementById('sp-notion-wrap');
  if (r.notion) {
    notionWrap.style.display = 'block';
    const link = document.getElementById('sp-notion-link');
    link.href = r.notion;
    document.getElementById('sp-notion-url').textContent = r.notion;
  } else {
    notionWrap.style.display = 'none';
  }

  // Hint text
  const hintEl = document.getElementById('sp-hint');
  if (r.hint) { hintEl.textContent = '💡 ' + r.hint; hintEl.style.display = 'block'; }
  else { hintEl.style.display = 'none'; }

  // Hint file
  const hintFileWrap = document.getElementById('sp-hint-file-wrap');
  if (r.hintFile && !r.hintFile._remove) {
    hintFileWrap.style.display = 'block';
    document.getElementById('sp-hint-file-content').innerHTML = renderAttachedFile(r.hintFile);
  } else {
    hintFileWrap.style.display = 'none';
  }

  const card = document.getElementById('sol-card');
  card.style.display = 'block';
  setTimeout(() => card.scrollIntoView({ behavior:'smooth', block:'nearest' }), 50);
}

function renderAttachedFile(f) {
  if (!f || f._remove) return '';
  if (f.type && f.type.startsWith('image/')) {
    return `<img class="hint-img" src="${f.data}" alt="${esc(f.name)}" onclick="openLightbox('${f.data.replace(/'/g,"\\'")}')">`;
  }
  // downloadable file card
  return `
    <div class="attached-file">
      <div class="attached-file-icon">${fileIcon(f.type)}</div>
      <div class="attached-file-info">
        <div class="attached-file-name">${esc(f.name)}</div>
        <div class="attached-file-size">${fmtSize(f.size)}</div>
      </div>
      <a class="attached-file-dl" href="${f.data}" download="${esc(f.name)}">Download</a>
    </div>`;
}

function closeSol() {
  openSolId = null;
  document.getElementById('sol-card').style.display = 'none';
}

/* ─── Lightbox ─────────────────────────────── */
function openLightbox(src) {
  document.getElementById('lightbox-img').src = src;
  document.getElementById('lightbox').classList.add('open');
}
function closeLightbox() {
  document.getElementById('lightbox').classList.remove('open');
}

/* ─── Excel export ─────────────────────────── */
function exportExcel() {
  if (!rows.length) { alert('No questions to export yet!'); return; }
  const data = rows.map((r,i) => ({
    '#':           i+1,
    'Date':        r.date,
    'Question':    r.name,
    'Difficulty':  cap(r.diff),
    'Status':      r.done ? 'Done' : 'Pending',
    'Platform':    r.platform,
    'Code Link':   r.link    || '',
    'Notion Link': r.notion  || '',
    'Solution':    r.sol     || '',
    'Hint/Notes':  r.hint    || '',
    'Has Sol File': r.solFile  && !r.solFile._remove  ? r.solFile.name  : '',
    'Has Hint File':r.hintFile && !r.hintFile._remove ? r.hintFile.name : '',
  }));
  const ws = XLSX.utils.json_to_sheet(data);
  ws['!cols'] = [
    {wch:5},{wch:12},{wch:38},{wch:12},{wch:10},{wch:14},
    {wch:40},{wch:40},{wch:60},{wch:40},{wch:20},{wch:20}
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'DSA Questions');

  const summary = [
    ['DSA Tracker Export',''],
    ['Export Date', new Date().toLocaleDateString()],
    ['',''],
    ['Total Questions', rows.length],
    ['Total Solved',    rows.filter(r=>r.done).length],
    ['Pending',         rows.filter(r=>!r.done).length],
    ['',''],
    ['Easy Solved',   rows.filter(r=>r.diff==='easy'  &&r.done).length],
    ['Medium Solved', rows.filter(r=>r.diff==='medium'&&r.done).length],
    ['Hard Solved',   rows.filter(r=>r.diff==='hard'  &&r.done).length],
    ['',''],
    ['Current Streak', calcStreak()+' days'],
  ];
  const ws2 = XLSX.utils.aoa_to_sheet(summary);
  ws2['!cols'] = [{wch:22},{wch:20}];
  XLSX.utils.book_append_sheet(wb, ws2, 'Summary');
  XLSX.writeFile(wb, `DSA_Tracker_${today()}.xlsx`);
}

/* ─── JSON backup / restore ────────────────── */
function backupJSON() {
  const blob = new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' });
  const a    = document.createElement('a');
  a.href     = URL.createObjectURL(blob);
  a.download = `DSA_Backup_${today()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function restoreJSON(e) {
  const file = e.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    try {
      const data = JSON.parse(ev.target.result);
      if (!Array.isArray(data)) throw new Error('Invalid format');
      if (!confirm(`This will restore ${data.length} questions and REPLACE your current data. Continue?`)) return;
      rows = data;
      nextId = rows.length ? Math.max(...rows.map(r => r.id)) + 1 : 1;
      persist();
      render();
      alert('✅ Restored successfully!');
    } catch {
      alert('❌ Invalid backup file. Please use a .json file from this app.');
    }
  };
  reader.readAsText(file);
  e.target.value = '';
}

/* ─── Render ───────────────────────────────── */
function render() {
  const q  = document.getElementById('srch').value.toLowerCase();
  const fd = document.getElementById('filt-diff').value;
  const fs = document.getElementById('filt-status').value;
  const fp = document.getElementById('filt-plat').value;
  const t  = today();

  const filtered = rows.filter(r => {
    if (q  && !r.name.toLowerCase().includes(q)) return false;
    if (fd !== 'all' && r.diff !== fd)            return false;
    if (fs === 'done'    && !r.done)              return false;
    if (fs === 'pending' &&  r.done)              return false;
    if (fp !== 'all' && r.platform !== fp)        return false;
    return true;
  });

  document.getElementById('s-total').textContent = rows.filter(r=>r.done).length;
  document.getElementById('s-today').textContent = rows.filter(r=>r.date===t).length;
  document.getElementById('s-easy').textContent  = rows.filter(r=>r.diff==='easy'  &&r.done).length;
  document.getElementById('s-med').textContent   = rows.filter(r=>r.diff==='medium'&&r.done).length;
  document.getElementById('s-hard').textContent  = rows.filter(r=>r.diff==='hard'  &&r.done).length;
  document.getElementById('s-pend').textContent  = rows.filter(r=>!r.done).length;
  document.getElementById('streak-num').textContent = calcStreak();

  const tbody = document.getElementById('tbody');
  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="10"><div class="empty-state">
      <div class="empty-icon">✏️</div>
      <div class="empty-title">${rows.length ? 'No matches found' : 'Start your DSA journey'}</div>
      <div class="empty-sub">${rows.length ? 'Try clearing the filters.' : 'Click "+ Add question" to log your first problem'}</div>
    </div></td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map((r,i) => {
    const hasSol    = r.sol || (r.solFile && !r.solFile._remove) || r.notion;
    const hasHintF  = r.hintFile && !r.hintFile._remove;
    const hintCell  = `${hasHintF ? '<span class="hint-has-file" title="Has attachment">📎</span>' : ''}${r.hint ? `<span title="${esc(r.hint)}">${esc(r.hint)}</span>` : '<span style="color:var(--text-3)">—</span>'}`;
    return `<tr>
      <td style="color:var(--text-3);font-family:'JetBrains Mono',monospace;font-size:12px">${i+1}</td>
      <td class="row-date">${r.date===t?'<span class="today-dot"></span>':''}${fmtDate(r.date)}</td>
      <td><div class="q-name" title="${esc(r.name)}">${esc(r.name)}</div></td>
      <td><span class="diff-badge diff-${r.diff}" onclick="cycleDiff(${r.id})" title="Click to cycle">${cap(r.diff)}</span></td>
      <td><div class="tog-wrap" onclick="toggleDone(${r.id})">
        <div class="tog-track ${r.done?'on':''}"><div class="tog-thumb"></div></div>
        <span class="tog-lbl">${r.done?'Done':'Pending'}</span>
      </div></td>
      <td><span class="plat-badge" title="${esc(r.platform)}">${esc(r.platform)}</span></td>
      <td>${r.link?`<a class="code-link" href="${esc(r.link)}" target="_blank" rel="noopener">Open ↗</a>`:'<span style="color:var(--text-3)">—</span>'}</td>
      <td>${hasSol?`<button class="view-sol-btn" onclick="showSol(${r.id})">View</button>`:'<span style="color:var(--text-3);font-size:12px">—</span>'}</td>
      <td><div class="hint-cell">${hintCell}</div></td>
      <td><div class="act-cell">
        <button class="act-btn" onclick="editRow(${r.id})">Edit</button>
        <button class="act-btn del" onclick="delRow(${r.id})">Del</button>
      </div></td>
    </tr>`;
  }).join('');
}

/* ─── Keyboard shortcuts ───────────────────── */
document.getElementById('modal-overlay').addEventListener('click', function(e) {
  if (e.target === this) closeModal();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { closeModal(); closeSol(); closeLightbox(); }
  if ((e.ctrlKey||e.metaKey) && e.key==='Enter') {
    if (document.getElementById('modal-overlay').classList.contains('open')) saveRow();
  }
});

/* ─── Boot ─────────────────────────────────── */
render();
