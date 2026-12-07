

/**
 * KU ECE Question Bank — Core App Logic
 * Features:
 *  - Debounced exact-match search by course code or name
 *  - Subject / Session / Exam Type (Term | CT) filtering
 *  - Section A, Section B, and Full Paper PDF download via jsPDF
 *  - CT download: subjectwise+sessionwise with Sec A+B merged
 *  - Modal full-paper viewer
 *  - Toast notifications
 */

// ─── State ───────────────────────────────────────────────────
const State = {
  filters: {
    search: '',
    subject: '',
    session: '',
    examType: '',   // 'Term' | 'CT' | ''
  },
  allPapers: [],
  filteredPapers: [],
  searchTimeout: null,
};

// ─── DOM Refs ─────────────────────────────────────────────────
const DOM = {
  searchInput: () => document.getElementById('searchInput'),
  subjectFilter: () => document.getElementById('subjectFilter'),
  sessionFilter: () => document.getElementById('sessionFilter'),
  typeChips: () => document.querySelectorAll('.type-chip'),
  papersGrid: () => document.getElementById('papersGrid'),
  resultsCount: () => document.getElementById('resultsCount'),
  clearBtn: () => document.getElementById('clearFiltersBtn'),
  totalPapers: () => document.getElementById('statTotalPapers'),
  totalSubjects: () => document.getElementById('statTotalSubjects'),
  navUploadBtn: () => document.getElementById('navUploadBtn'),
  navLoginBtn: () => document.getElementById('navLoginBtn'),
  navLogoutBtn: () => document.getElementById('navLogoutBtn'),
  toastContainer: () => document.getElementById('toastContainer'),
};

// ─── Init ─────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  // Show skeleton loaders while data loads
  const grid = DOM.papersGrid();

  try {
    // Wait for Firebase module to expose FirebaseDB
    // (firebase.js is type=module so may load async)
    let attempts = 0;
    while (!window.FirebaseDB && attempts < 30) {
      await new Promise(r => setTimeout(r, 100));
      attempts++;
    }

    if (!window.FirebaseDB) {
      console.error('Firebase not loaded. Falling back to static data.');
      fallbackToStaticData();
      return;
    }

    State.allPapers = sortPapers(await window.FirebaseDB.getAllPapers());
  } catch (err) {
    console.error('Error loading from Firestore:', err);
    fallbackToStaticData();
    return;
  }

  State.filteredPapers = [...State.allPapers];
  populateFilters();
  updateStats();
  renderPapers();
  bindEvents();
  restoreFiltersFromURL();

  // Sync auth UI using Firebase Auth state
  if (window.FirebaseAuth) {
    window.FirebaseAuth.onAuthChange(user => {
      const uploadBtn = DOM.navUploadBtn();
      const loginBtn = DOM.navLoginBtn();
      const logoutBtn = DOM.navLogoutBtn();
      if (user) {
        if (uploadBtn) uploadBtn.style.display = '';
        if (loginBtn) loginBtn.style.display = 'none';
        if (logoutBtn) logoutBtn.style.display = '';
      } else {
        if (uploadBtn) uploadBtn.style.display = 'none';
        if (loginBtn) loginBtn.style.display = '';
        if (logoutBtn) logoutBtn.style.display = 'none';
      }
    });
  }
});

function fallbackToStaticData() {
  // If Firebase fails, show empty state with a message
  const grid = DOM.papersGrid();
  if (grid) {
    grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:3rem;color:var(--text-muted);">
      <p style="font-size:1.1rem;">⚠️ Could not connect to database. Please check your internet connection.</p>
    </div>`;
  }
}


// ─── Populate filter dropdowns ────────────────────────────────
function populateFilters() {
  const subjectEl = DOM.subjectFilter();
  const sessionEl = DOM.sessionFilter();

  const subjects = [...new Set(State.allPapers.map(p => p.subject).filter(Boolean))].sort();
  subjects.forEach(subj => {
    const opt = document.createElement('option');
    opt.value = subj;
    opt.textContent = subj;
    subjectEl.appendChild(opt);
  });

  const sessions = [...new Set(State.allPapers.map(p => p.session).filter(Boolean))].sort().reverse();
  sessions.forEach(sess => {
    const opt = document.createElement('option');
    opt.value = sess;
    opt.textContent = sess;
    sessionEl.appendChild(opt);
  });
}

// ─── Update header stats ──────────────────────────────────────
function updateStats() {
  const totalPapers = State.allPapers.length;
  const subjects = new Set(State.allPapers.map(p => p.subject).filter(Boolean)).size;

  const s = { totalPapers, subjects };

  const animate = (el, val) => {
    if (!el) return;
    let start = 0;
    const step = Math.ceil(val / 30) || 1;
    const timer = setInterval(() => {
      start += step;
      if (start >= val) { el.textContent = val; clearInterval(timer); }
      else el.textContent = start;
    }, 30);
  };
  animate(DOM.totalPapers(), s.totalPapers);
  animate(DOM.totalSubjects(), s.subjects);
}

// ─── Render papers grid ───────────────────────────────────────
function renderPapers() {
  const grid = DOM.papersGrid();
  if (!grid) return;

  const papers = State.filteredPapers;

  if (papers.length === 0) {
    grid.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">📂</div>
        <h3>No question papers found</h3>
        <p>Try adjusting your search or filters to find what you're looking for.</p>
      </div>`;
    updateResultsCount(0);
    return;
  }

  grid.innerHTML = papers.map((p, i) => buildCardHTML(p, i)).join('');
  updateResultsCount(papers.length);

  // Re-render MathJax if loaded
  if (window.MathJax) {
    MathJax.typesetPromise([grid]).catch(err => console.error(err));
  }
}

// ─── Build card HTML ──────────────────────────────────────────
function buildCardHTML(paper, index) {
  const examBadgeClass = paper.examType === 'Term' ? '' : 'sessional';
  // Show only the "main" question openers (num starts with a digit: "1. (a)", "2. (a)", …)
  const mainQsA = (paper.secA || []).filter(q => /^\d/.test(q.num));
  const previewA = mainQsA.slice(0, 4);
  const moreA = mainQsA.length - previewA.length;

  const mainQsB = (paper.secB || []).filter(q => /^\d/.test(q.num));
  const previewB = mainQsB.slice(0, 4);
  const moreB = mainQsB.length - previewB.length;

  const secAHTML = previewA.map(q => `
    <li class="q-item">
      <span class="q-num">${escHtml(q.num)}</span>
      <span class="q-text">${escHtml(truncate(q.text, 110))}</span>
      ${q.marks ? `<span class="q-marks">${String(q.marks).padStart(2, '0')}</span>` : ''}
    </li>`).join('');

  const secBHTML = previewB.map(q => `
    <li class="q-item">
      <span class="q-num">${escHtml(q.num)}</span>
      <span class="q-text">${escHtml(truncate(q.text, 110))}</span>
      ${q.marks ? `<span class="q-marks">${String(q.marks).padStart(2, '0')}</span>` : ''}
    </li>`).join('');

  // Determine download button layout based on exam type
  const downloadButtons = `<button class="btn btn-sm btn-download-a ripple" onclick="downloadSection('${paper.id}','A')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
        Sec A
      </button>
      <button class="btn btn-sm btn-download-b ripple" onclick="downloadSection('${paper.id}','B')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
        Sec B
      </button>
      <button class="btn btn-sm btn-download-full ripple" onclick="downloadSection('${paper.id}','Full')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
        Full
      </button>
      <button class="btn btn-sm btn-view-full ripple" onclick="openModal('${paper.id}')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
        View
      </button>`;

  return `
  <article class="paper-card" style="animation-delay:${index * 60}ms" data-id="${paper.id}">
    <div class="card-header">
      <div class="card-meta-row">
        
        ${paper.code ? `<span class="badge badge-code">${escHtml(paper.code)}</span>` : ''}
        <span class="badge badge-subject">${escHtml(paper.subject)}</span>
      </div>
      <div class="card-meta-row" style="margin-bottom:0; gap:6px; margin-top:4px;">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--text-muted); flex-shrink:0"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
        <span style="font-size:12px; color:var(--text-muted);">Session: ${escHtml(paper.session)}</span>
        ${paper.duration ? `<span style="font-size:12px; color:var(--text-muted); margin-left:8px;">• ${escHtml(paper.duration)}</span>` : ''}
        ${(paper.totalMarks || paper.fullMarks) ? `<span style="font-size:12px; color:var(--text-muted); margin-left:8px;">• ${(paper.totalMarks || paper.fullMarks)} Marks</span>` : ''}
      </div>
    </div>
    <div class="card-footer">
      ${downloadButtons}
    </div>
  </article>`;
}

// ─── Sorting Helper ──────────────────────────────────────────
function sortPapers(papers) {
  return [...papers].sort((a, b) => {
    const subA = (a.subject || '').trim().toLowerCase();
    const subB = (b.subject || '').trim().toLowerCase();
    const subComp = subA.localeCompare(subB);
    if (subComp !== 0) return subComp;
    // Newest session first (e.g. "2024-2025" before "2023-2024")
    const sessA = (a.session || '').trim();
    const sessB = (b.session || '').trim();
    return sessB.localeCompare(sessA);
  });
}

// ─── Filter Logic ─────────────────────────────────────────────
function applyFilters() {
  let result = [...State.allPapers];
  const criteria = State.filters;

  if (criteria.search) {
    const q = criteria.search.toLowerCase();
    result = result.filter(p =>
      (p.subject || '').toLowerCase().includes(q) ||
      (p.session || '').toLowerCase().includes(q) ||
      (p.code || '').toLowerCase().includes(q)
    );
  }
  if (criteria.subject && criteria.subject !== 'all') {
    result = result.filter(p => p.subject === criteria.subject);
  }
  if (criteria.session && criteria.session !== 'all') {
    result = result.filter(p => p.session === criteria.session);
  }
  if (criteria.examType && criteria.examType !== 'all') {
    result = result.filter(p => p.examType === criteria.examType);
  }

  State.filteredPapers = sortPapers(result);
  renderPapers();
  pushFiltersToURL();
}

// ─── Bind Events ──────────────────────────────────────────────
function bindEvents() {
  // Debounced search — exact match on code or name
  const searchInput = DOM.searchInput();
  if (searchInput) {
    searchInput.addEventListener('input', e => {
      clearTimeout(State.searchTimeout);
      State.searchTimeout = setTimeout(() => {
        State.filters.search = e.target.value.trim();
        applyFilters();
      }, 350); // 350ms debounce
    });
  }

  // Subject dropdown
  const subjectFilter = DOM.subjectFilter();
  if (subjectFilter) {
    subjectFilter.addEventListener('change', e => {
      State.filters.subject = e.target.value;
      applyFilters();
    });
  }

  // Session dropdown
  const sessionFilter = DOM.sessionFilter();
  if (sessionFilter) {
    sessionFilter.addEventListener('change', e => {
      State.filters.session = e.target.value;
      applyFilters();
    });
  }

  // Exam type chips (Term / CT)
  document.querySelectorAll('.type-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const val = chip.dataset.type;
      if (State.filters.examType === val) {
        State.filters.examType = ''; // toggle off
        chip.classList.remove('active');
        chip.setAttribute('aria-pressed', 'false');
      } else {
        State.filters.examType = val;
        document.querySelectorAll('.type-chip').forEach(c => {
          c.classList.remove('active');
          c.setAttribute('aria-pressed', 'false');
        });
        chip.classList.add('active');
        chip.setAttribute('aria-pressed', 'true');
      }
      applyFilters();
    });
  });

  // Clear filters
  const clearBtn = DOM.clearBtn();
  if (clearBtn) {
    clearBtn.addEventListener('click', clearFilters);
  }

  // Auth nav buttons
  const uploadBtn = DOM.navUploadBtn();
  if (uploadBtn) uploadBtn.addEventListener('click', () => { window.location.href = 'admin.html'; });

  const loginBtn = DOM.navLoginBtn();
  if (loginBtn) loginBtn.addEventListener('click', () => { window.location.href = 'login.html'; });

  const logoutBtn = DOM.navLogoutBtn();
  if (logoutBtn) logoutBtn.addEventListener('click', () => {
    Auth.logout();
    syncAuthUI();
    showToast('Logged out successfully.', 'info');
  });
}

function clearFilters() {
  State.filters = { search: '', subject: '', session: '', examType: '' };
  const si = DOM.searchInput(); if (si) si.value = '';
  const sf = DOM.subjectFilter(); if (sf) sf.value = '';
  const ses = DOM.sessionFilter(); if (ses) ses.value = '';
  document.querySelectorAll('.type-chip').forEach(c => { c.classList.remove('active'); c.setAttribute('aria-pressed', 'false'); });
  applyFilters();
}

// ─── URL Filter Persistence ───────────────────────────────────
function pushFiltersToURL() {
  const params = new URLSearchParams();
  if (State.filters.search) params.set('q', State.filters.search);
  if (State.filters.subject) params.set('subject', State.filters.subject);
  if (State.filters.session) params.set('session', State.filters.session);
  if (State.filters.examType) params.set('type', State.filters.examType);
  const newURL = params.toString()
    ? `${location.pathname}?${params}`
    : location.pathname;
  try {
    history.replaceState(null, '', newURL);
  } catch (e) {
    // Ignore SecurityError when running from file:// protocol
  }
}

function restoreFiltersFromURL() {
  const params = new URLSearchParams(location.search);
  if (params.get('q')) { State.filters.search = params.get('q'); const si = DOM.searchInput(); if (si) si.value = State.filters.search; }
  if (params.get('subject')) { State.filters.subject = params.get('subject'); const sf = DOM.subjectFilter(); if (sf) sf.value = State.filters.subject; }
  if (params.get('session')) { State.filters.session = params.get('session'); const ses = DOM.sessionFilter(); if (ses) ses.value = State.filters.session; }
  if (params.get('type')) {
    State.filters.examType = params.get('type');
    document.querySelectorAll('.type-chip').forEach(c => {
      if (c.dataset.type === State.filters.examType) { c.classList.add('active'); c.setAttribute('aria-pressed', 'true'); }
      else c.setAttribute('aria-pressed', 'false');
    });
  }
  if (Object.values(State.filters).some(v => v)) applyFilters();
}

// ─── Results Count ────────────────────────────────────────────
function updateResultsCount(count) {
  const el = DOM.resultsCount();
  if (!el) return;
  const total = State.allPapers.length;
  if (count === 0) {
    el.innerHTML = `Showing <strong>0</strong> papers`;
  } else {
    el.innerHTML = count === total
      ? `Showing all <strong>${total}</strong> papers`
      : `Showing <strong>${count}</strong> of <strong>${total}</strong> papers`;
  }
}

// ─── Auth UI sync ─────────────────────────────────────────────
function syncAuthUI() {
  const isAuth = Auth && Auth.isAuthenticated();
  const uploadBtn = DOM.navUploadBtn();
  const loginBtn = DOM.navLoginBtn();
  const logoutBtn = DOM.navLogoutBtn();

  if (uploadBtn) uploadBtn.style.display = isAuth ? 'inline-flex' : 'none';
  if (logoutBtn) logoutBtn.style.display = isAuth ? 'inline-flex' : 'none';
  if (loginBtn) loginBtn.style.display = isAuth ? 'none' : 'inline-flex';
}

// ─── MODAL ────────────────────────────────────────────────────
function openModal(paperId) {
  const paper = State.allPapers.find(p => p.id === paperId);
  if (!paper) return;

  const renderQ = q => `
    <div class="q-full-item">
      <span class="q-full-num">${escHtml(q.num)}</span>
      <div style="flex: 1;">
        <span>${renderQText(q.text)}</span>
        ${q.table ? `
        <table style="margin-top: 10px; width: 100%; border-collapse: collapse; text-align: center; border: 1px solid var(--border-mid); font-size: 13px;">
          <thead>
            <tr>${q.table.headers.map(h => `<th style="border: 1px solid var(--border-mid); padding: 6px; background: rgba(0,0,0,0.02);">${escHtml(h)}</th>`).join('')}</tr>
          </thead>
          <tbody>
            ${q.table.rows.map(r => `<tr>${r.map(c => `<td style="border: 1px solid var(--border-mid); padding: 6px;">${escHtml(c)}</td>`).join('')}</tr>`).join('')}
          </tbody>
        </table>` : ''}
        ${q.image ? `<div style="text-align: center; margin-top: 10px;"><img src="${q.image}" style="width: auto; max-width: 100%; height: auto; max-height: 250px; object-fit: contain;"></div>` : ''}
      </div>
      ${q.marks ? `<span class="q-full-marks" style="margin-left: 10px;">${String(q.marks).padStart(2, '0')}</span>` : ''}
    </div>`;

  const secAHTML = (paper.secA || []).map(renderQ).join('');
  const secBHTML = normalizeSecB(paper.secB || []).map(renderQ).join('');

  const examBadgeClass = '';

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'paperModal';
  overlay.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
      <div class="modal-header">
        <div>
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-bottom:6px;">
            
            ${paper.code ? `<span class="badge badge-code">${escHtml(paper.code)}</span>` : ''}
          </div>
          <h2 class="modal-title" id="modalTitle">${escHtml(paper.subject)}</h2>
          <p class="modal-subtitle">${paper.year ? escHtml(paper.year) + ' Year' : ''}${paper.term ? ', ' + escHtml(paper.term) + ' Term' : ''} &nbsp;•&nbsp; Session: ${escHtml(paper.session)}${(paper.totalMarks || paper.fullMarks) ? ' &nbsp;•&nbsp; ' + (paper.totalMarks || paper.fullMarks) + ' Marks' : ''}${paper.duration ? ' &nbsp;•&nbsp; ' + escHtml(paper.duration) : ''}</p>
        </div>
        <button onclick="closeModal()" aria-label="Close" style="
          position:absolute; top:16px; right:20px;
          width:36px; height:36px;
          border-radius:50%;
          border:1.5px solid var(--border-mid, #e2e8f0);
          background:rgba(255,255,255,0.9);
          cursor:pointer;
          display:flex; align-items:center; justify-content:center;
          font-size:20px; line-height:1;
          color:#64748b;
          transition:all 0.18s;
          box-shadow:0 2px 8px rgba(0,0,0,0.08);
        "
        onmouseover="this.style.background='#f1f5f9';this.style.color='#0f172a';this.style.borderColor='#94a3b8';"
        onmouseout="this.style.background='rgba(255,255,255,0.9)';this.style.color='#64748b';this.style.borderColor='var(--border-mid,#e2e8f0)';">
          &#x2715;
        </button>
      </div>
      <div class="modal-body">
        ${(paper.secA || []).length ? `
        <div class="paper-full-section">
          <div class="section-header">SECTION A</div>
          ${secAHTML}
        </div>` : ''}
        ${(paper.secB || []).length ? `
        <div class="paper-full-section section-b">
          <div class="section-header">SECTION B</div>
          ${secBHTML}
        </div>` : ''}
      </div>
    </div>`;

  document.body.appendChild(overlay);
  document.body.style.overflow = 'hidden';

  // Close on overlay click
  overlay.addEventListener('click', e => { if (e.target === overlay) closeModal(); });

  // Close on Escape
  document.addEventListener('keydown', escListener);

  if (window.MathJax) MathJax.typesetPromise([overlay]);
}

function escListener(e) {
  if (e.key === 'Escape') closeModal();
}

function closeModal() {
  const overlay = document.getElementById('paperModal');
  if (!overlay) return;
  overlay.classList.add('closing');
  const modal = overlay.querySelector('.modal');
  if (modal) modal.classList.add('closing');
  setTimeout(() => {
    overlay.remove();
    document.body.style.overflow = '';
    document.removeEventListener('keydown', escListener);
  }, 220);
}

// ─── PDF DOWNLOAD ─────────────────────────────────────────────
function downloadSection(paperId, section) {
  const paper = State.allPapers.find(p => p.id === paperId);
  if (!paper) return;
  openPrintWindow(paper, section);
}


/**
 * Open a printable browser window with Authentic Academic Exam Format.
 * - @page margin:0 suppresses the browser's auto timestamp & title headers/footers.
 * - Body left/right margins provide consistent side gutters on every page.
 * - Section B flows directly after Section A without forcing a page break.
 */
function openPrintWindow(paper, section) {
  const renderPrintQ = (q) => {
    let rawNum = (q.num || '').trim();
    let mainNum = '';
    let subNum = '';
    
    // Parse formats like "1.(a)", "1. (a)", "1(a)", "1", "(a)"
    const match = rawNum.match(/^(\d+[\.\)]?)?\s*(\([a-zA-Z0-9]+\))?$/);
    if (match) {
      mainNum = match[1] || '';
      subNum = match[2] || '';
    } else if (/^\([a-zA-Z0-9]+\)$/.test(rawNum)) {
      subNum = rawNum;
    } else {
      mainNum = rawNum; // fallback
    }
    
    // Ensure main number has a dot if it's just a digit
    if (mainNum && /^\d+$/.test(mainNum)) mainNum += '.';

    const tableHtml = q.table ? `
      <table>
        <thead><tr>${q.table.headers.map(h => `<th>${h}</th>`).join('')}</tr></thead>
        <tbody>${q.table.rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>
    ` : '';

    return `
    <div class="q-container">
      <div class="q-num-col">
        <div class="q-main-num">${escHtml(mainNum)}</div>
        <div class="q-sub-num">${escHtml(subNum)}</div>
      </div>
      <div class="q-content">
        <div>${renderQText(q.text || '')}</div>
        ${tableHtml}
        ${q.image ? `<div class="q-fig"><img src="${q.image}" /></div>` : ''}
      </div>
      <div class="q-marks">${String(q.marks).padStart(2, '0')}</div>
    </div>`;
  };

  let filenameTitle = `${paper.code ? paper.code + ' ' : ''}${paper.subject} (${paper.session || ''})`;
  if (section === 'A') filenameTitle += ' - Sec A';
  else if (section === 'B') filenameTitle += ' - Sec B';

  const secAHtml = (section === 'A' || section === 'Full') && (paper.secA || []).length ? `
    <div class="sec-title">Section A</div>
    <div class="sec-desc">There are Four questions in this section. Answer any Three questions.</div>
    ${(paper.secA || []).map(q => renderPrintQ(q)).join('')}
  ` : '';

  const secBHtml = (paper.secB || []).length && (section === 'Full' || section === 'B') ? `
    <div>
      <div class="sec-title">Section B</div>
      <div class="sec-desc">There are Four questions in this section. Answer any Three questions.</div>
      ${normalizeSecB(paper.secB || []).map(q => renderPrintQ(q)).join('')}
    </div>
  ` : '';

  const html = `<!DOCTYPE html>
<html>
<head>
  <title>${filenameTitle}</title>
  <style>
    /* @page margin applies uniformly to EVERY page — no hacks needed */
    @page { size: A4 portrait; margin: 20mm; }
    body { font-family: "Times New Roman", Times, serif; font-size: 14px; line-height: 1.3; color: #000; margin: 0; padding: 0; }
    *{color:#000 !important; -webkit-print-color-adjust:exact;}
    a{color:#000 !important; text-decoration:none !important;}
    .text-center { text-align: center; }
    .text-right { text-align: right; }
    .fw-bold { font-weight: bold; }
    .italic { font-style: italic; }
    .header { margin-bottom: 10px; }
    .line { margin: 5px 0; }
    .hr-line { border-top: 1.5px solid #000; margin: 15px 0; }
    table { width: 100%; border-collapse: collapse; margin: 10px auto; }
    th, td { border: 1px solid #000 !important; padding: 6px; text-align: center; font-size: 13px; color:#000 !important; }
    .q-container { display: flex; margin-bottom: 15px; page-break-inside: avoid; }
    .q-num-col { display: flex; width: 65px; flex-shrink: 0; font-weight: bold; color:#000 !important; }
    .q-main-num { width: 25px; }
    .q-sub-num { width: 40px; }
    .q-content { flex: 1; color:#000 !important; text-align: left; }
    .q-marks { font-weight: bold; margin-left: 10px; color:#000 !important; white-space:nowrap; }
    .q-fig { text-align: center; margin-top: 8px; }
    .q-fig img { width: auto; max-width: 95%; height: auto; max-height: 250px; object-fit: contain; display: block; margin: 0 auto; }
    .q-content svg, .q-content figure { display: block; margin: 10px auto; text-align: center; }
    .q-fig-caption, .q-content figcaption, .q-table-caption { text-align: center; font-size: 12px; font-style: italic; margin-top: 4px; color:#000 !important; }
    .sec-title { text-align: center; font-weight: bold; font-size: 15px; margin-top: 25px; margin-bottom: 5px; color:#000 !important; page-break-after: avoid; break-after: avoid; }
    .sec-desc { text-align: center; font-style: italic; font-size: 13px; margin-bottom: 15px; color:#000 !important; page-break-after: avoid; break-after: avoid; }
    mjx-container{color:#000 !important;}
  </style>
  <script>
    window.MathJax = {
      tex: { inlineMath: [['$', '$'], ['\\\\(', '\\\\)']], displayMath: [['$$', '$$'], ['\\\\[', '\\\\]']] },
      startup: {
        pageReady: () => {
          return MathJax.startup.defaultPageReady().then(() => {
            setTimeout(() => {
              const origTitle = window.parent.document.title;
              window.parent.document.title = document.title;
              window.onafterprint = () => {
                window.parent.document.title = origTitle;
              };
              window.print();
              window.parent.document.title = origTitle;
            }, 500);
          });
        }
      }
    };
  <\/script>
  <script src="https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-chtml.js" async><\/script>
</head>
<body>
  <div class="text-right" style="margin-bottom: 6px;">
    <div>Date: ${escHtml(formatDateDMY(paper.date || ''))}</div>
    <div>Time: 10:00 - 1:00</div>
  </div>

  <div class="header text-center fw-bold">
    <div style="margin-bottom: 6px;">
      <svg width="42" height="57" viewBox="0 0 90 122" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg" style="display:block;margin:0 auto;">
        <image href="data:image/png;base64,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" width="90" height="122" />
      </svg>
    </div>
    <div class="line">Electronics and Communication Engineering Discipline</div>
    <div class="line">${escHtml(paper.year || '4th')} Year, ${escHtml(paper.term || '1st')} Term Examination, Session: ${escHtml(paper.session)}</div>
    <div class="line" style="margin-top: 8px;">Course No: <span style="font-weight: normal;">${escHtml(paper.code || '')}</span></div>
    <div class="line">Course Title: <span style="font-weight: normal;">${escHtml(paper.subject || '')}</span></div>
  </div>
  <div style="display: flex; justify-content: space-between;" class="fw-bold">
    <div>Full Marks: ${paper.totalMarks || paper.fullMarks || 60}</div>
    <div>Time: ${escHtml(paper.duration || '03 Hours')}</div>
  </div>
  <div class="italic" style="margin-top: 10px; font-size: 13px;">
    <div>1. The figures in the margin indicate full marks. The questions are of equal value.</div>
    <div>2. Use separate sheet for each section.</div>
  </div>
  <div class="hr-line"></div>
  ${secAHtml}
  ${secBHtml}
</body>
</html>`;

  let printFrame = document.getElementById('hiddenPrintFrame');
  if (!printFrame) {
    printFrame = document.createElement('iframe');
    printFrame.id = 'hiddenPrintFrame';
    printFrame.style.position = 'fixed';
    printFrame.style.right = '0';
    printFrame.style.bottom = '0';
    printFrame.style.width = '0';
    printFrame.style.height = '0';
    printFrame.style.border = '0';
    document.body.appendChild(printFrame);
  }

  const doc = printFrame.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();
}


// ─── TOAST ────────────────────────────────────────────────────
function showToast(message, type = 'info') {
  const container = DOM.toastContainer();
  if (!container) return;

  const icons = { success: '✅', error: '❌', info: 'ℹ️', warning: '⚠️' };
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `<span class="toast-icon">${icons[type] || 'ℹ️'}</span><span>${message}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('toast-exit');
    toast.addEventListener('animationend', () => toast.remove(), { once: true });
    // Fallback: force-remove after animation duration + buffer
    setTimeout(() => { if (toast.parentNode) toast.remove(); }, 500);
  }, 3000);
}

// ─── Utilities ────────────────────────────────────────────────
function formatDateDMY(dateStr) {
  if (!dateStr) return '';
  // Handle ISO format yyyy-mm-dd
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    const [yyyy, mm, dd] = parts;
    return `${dd}/${mm}/${yyyy}`;
  }
  return dateStr; // return as-is if not in expected format
}
function escHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Renders question text safely: escapes ALL < > first, then restores known safe HTML tags,
// then converts newlines to <br>. This prevents math/code expressions like a<b && a>c
// or x<p && y>0 from being parsed as HTML tags while still allowing intentional HTML (tables, SVGs, sup, etc.)
function renderQText(raw) {
  if (!raw) return '';
  // 1. Escape ALL < and > so code/math like a<b && a>c is NEVER parsed as HTML
  let s = String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  // 2. Restore ONLY real HTML tags (tag alone, closing tag, or tag with valid key="value" attributes)
  s = s.replace(
    /&lt;(\/?(?:table|thead|tbody|tr|th|td|svg|g|rect|line|polyline|polygon|circle|ellipse|path|text|tspan|defs|div|span|img|sup|sub|br|p|strong|em|u|figure|figcaption|style|ul|ol|li|blockquote)(?:\s+[a-zA-Z_:][\w:.-]*(?:=(?:"[^"]*"|'[^']*'))?)*\s*\/?)&gt;/gi,
    '<$1>'
  );
  // 3. Newlines -> <br/>
  return s.replace(/\\n|\n/g, '<br/>');
}

function normalizeSecB(secB) {
  if (!Array.isArray(secB) || !secB.length) return secB;
  const firstNum = secB.map(q => String(q.num || '').trim()).find(n => /^\d/.test(n));
  if (!firstNum || !/^[1-4](?:\D|$)/.test(firstNum)) return secB;
  return secB.map(q => {
    const n = String(q.num || '').trim();
    const m = n.match(/^([1-4])(\D.*)$|^([1-4])$/);
    if (!m) return q;
    const digit = Number(m[1] || m[3]);
    const rest = m[2] || '';
    return { ...q, num: `${digit + 4}${rest}` };
  });
}

function truncate(str, len) {
  if (!str) return '';
  return str.length > len ? str.slice(0, len) + '…' : str;
}

// Expose globally for inline handlers
window.openModal = openModal;
window.closeModal = closeModal;
window.downloadSection = downloadSection;
window.showToast = showToast;
